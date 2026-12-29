/**
 * PSE Businesses — monitoring synchronisation engine.
 *
 * Reads authorised source data through a read-only guard and maintains a
 * structured monitoring copy in PSE's own Firestore. The source databases are
 * never written to.
 *
 * Design rules implemented here:
 *   • Incremental sync — each source collection keeps a cursor (updatedAt or
 *     createdAt) in `syncState`, so a scheduled run only reads new or changed
 *     documents. A dashboard visit never triggers a download: the interface
 *     reads the central snapshot only.
 *   • Duplicate prevention — every imported document gets the deterministic id
 *     `<business>__<collection>__<sourceDocId>`, and writes are merges, so the
 *     same source record can never be counted twice.
 *   • Source traceability — each record keeps the source business, project,
 *     collection, document id, original timestamps, currency and status.
 *   • Honest reporting — pending payments are never revenue, gross volume is
 *     never revenue, and wallet balances, payouts, driver/seller/creator
 *     earnings are always custody of other people's money.
 *
 * The engine takes its database handles as dependencies so it can be tested
 * without credentials (see functions/test/monitoring.test.js).
 */

const {
  BUSINESSES,
  BUSINESS_BY_SLUG,
  ENTITIES,
  NON_FINANCIAL_ENTITIES,
  classifyCollection,
  moneyRoleFor,
} = require('./registry');
const N = require('./normalize');

/** Central (PSE) reporting collections. */
const COL = {
  connections: 'businessConnections',
  metrics: 'businessMetrics',
  users: 'monitoredUsers',
  payments: 'paymentRecords',
  ledger: 'financialTransactions',
  revenue: 'revenueRecords',
  expenses: 'expenseRecords',
  subscriptions: 'monitoredSubscriptions',
  activity: 'activityRecords',
  catalogue: 'monitoredCatalogue',
  health: 'integrationHealth',
  jobs: 'syncJobs',
  state: 'syncState',
  audit: 'auditLogs',
  settings: 'settings',
};

const DEFAULTS = {
  pageSize: 200,
  maxPagesPerCollection: 8,
  initialPagesPerCollection: 3,
  maxMetricRows: 4000,
  staleMinutes: 45,
  // Collections are synced a few at a time rather than strictly one after
  // another: a first sync touches ~15 collections, and doing them serially
  // is what pushed manual refreshes past the callable time limit.
  syncConcurrency: 4,
};

function compact(value) {
  if (Array.isArray(value)) return value.map(compact);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      out[k] = compact(v);
    }
    return out;
  }
  return value;
}

function createEngine(deps) {
  const {
    central,
    sourceFor,
    now = () => new Date(),
    pageSize = DEFAULTS.pageSize,
    maxPagesPerCollection = DEFAULTS.maxPagesPerCollection,
    initialPagesPerCollection = DEFAULTS.initialPagesPerCollection,
    maxMetricRows = DEFAULTS.maxMetricRows,
    syncConcurrency = DEFAULTS.syncConcurrency,
    logger = console,
  } = deps;

  if (!central) throw new Error('createEngine requires a central Firestore handle');
  if (typeof sourceFor !== 'function') throw new Error('createEngine requires a sourceFor(business) provider');

  /* ------------------------------------------------------------- utilities */

  /**
   * Bookkeeping writes (sync job, connection status, health) must never turn
   * an otherwise completed sync into a thrown error: the imported records are
   * already stored, and a failed status write should be logged, not surfaced
   * to the administrator as a generic service failure.
   */
  async function bestEffort(label, write) {
    try {
      await write();
    } catch (err) {
      logger.warn?.(`[monitoring] ${label} write failed: ${err.message}`);
    }
  }

  async function writeBatchOps(ops) {
    if (!ops.length) return 0;
    const batch = central.batch();
    let count = 0;
    for (const op of ops) {
      batch.set(op.ref, compact(op.data), { merge: true });
      count += 1;
    }
    await batch.commit();
    ops.length = 0;
    return count;
  }

  async function safeCount(collectionRef, filters = []) {
    try {
      let query = collectionRef;
      for (const [field, op, value] of filters) query = query.where(field, op, value);
      const snap = await query.count().get();
      return Number(snap.data().count) || 0;
    } catch (err) {
      logger.warn?.(`[monitoring] count failed: ${err.message}`);
      return null;
    }
  }

  async function readAllRows(collectionName, slug, limit = maxMetricRows) {
    const out = [];
    try {
      const snap = await central
        .collection(collectionName)
        .where('sourceBusiness', '==', slug)
        .limit(limit)
        .get();
      snap.forEach((doc) => out.push({ id: doc.id, ...doc.data() }));
    } catch (err) {
      logger.warn?.(`[monitoring] read ${collectionName} failed: ${err.message}`);
    }
    return out;
  }

  /* --------------------------------------------------------------- currency */

  async function loadFx() {
    try {
      const snap = await central.collection(COL.settings).doc('exchangeRates').get();
      const data = snap.exists ? snap.data() : {};
      return {
        base: data.base || 'USD',
        rates: data.rates || {},
        updatedAt: N.toIso(data.updatedAt) || null,
      };
    } catch {
      return { base: 'USD', rates: {}, updatedAt: null };
    }
  }

  /** Convert using a recorded rate; never invents a rate. */
  function convertToUsd(amount, currency, fx) {
    if (amount === null || amount === undefined) return null;
    const code = String(currency || 'USD').toUpperCase();
    if (code === (fx.base || 'USD').toUpperCase()) return N.round2(amount);
    const entry = fx.rates[code];
    if (!entry) return null;
    const rate = typeof entry === 'number' ? entry : Number(entry.rate);
    if (!Number.isFinite(rate) || rate <= 0) return null;
    return N.round2(amount * rate);
  }

  function fxAsOf(currency, fx) {
    const code = String(currency || 'USD').toUpperCase();
    if (code === (fx.base || 'USD').toUpperCase()) return fx.updatedAt;
    const entry = fx.rates[code];
    if (!entry) return null;
    return (typeof entry === 'object' && N.toIso(entry.asOf)) || fx.updatedAt || null;
  }

  /* ------------------------------------------------------- connection state */

  async function ensureConnection(business) {
    const ref = central.collection(COL.connections).doc(business.slug);
    const snap = await ref.get();
    if (snap.exists) return { id: snap.id, ...snap.data() };
    const initial = {
      slug: business.slug,
      name: business.name,
      shortName: business.shortName,
      sector: business.sector,
      website: business.website,
      currency: business.currency,
      readOnly: true,
      status: 'awaiting-first-sync',
      createdAt: now().toISOString(),
      updatedAt: now().toISOString(),
      collections: [],
      totals: { users: 0, payments: 0, revenue: 0 },
    };
    await ref.set(compact(initial), { merge: true });
    return initial;
  }

  async function updateConnection(business, patch) {
    const ref = central.collection(COL.connections).doc(business.slug);
    await ref.set(compact({ ...patch, updatedAt: now().toISOString() }), { merge: true });
  }

  async function updateHealth(business, patch) {
    const ref = central.collection(COL.health).doc(business.slug);
    await ref.set(compact({ slug: business.slug, ...patch, updatedAt: now().toISOString() }), { merge: true });
  }

  /* ---------------------------------------------------------- source access */

  async function openSource(business) {
    let handle;
    try {
      handle = await sourceFor(business);
    } catch (err) {
      return { db: null, reason: err.message || 'Source connection failed.' };
    }
    if (!handle || !handle.db) {
      return { db: null, reason: (handle && handle.reason) || 'No read-only credential is configured for this business.' };
    }
    return { db: handle.db, reason: null };
  }

  async function listSourceCollections(db) {
    const refs = await db.listCollections();
    return refs.map((ref) => ref.id).sort();
  }

  /* -------------------------------------------------------------- mapping */

  function mappingFor(business, collectionName) {
    const explicit = business.collections[collectionName];
    if (explicit) {
      return {
        entity: explicit.entity,
        role: explicit.role,
        label: (business.labels && business.labels[collectionName]) || collectionName,
        mapped: true,
      };
    }
    const entity = classifyCollection(collectionName, business.hints || {});
    return {
      entity,
      role: undefined,
      label: (business.labels && business.labels[collectionName]) || collectionName,
      mapped: Boolean(entity),
    };
  }

  /* ----------------------------------------------------------- record routing */

  function buildRecords(business, collectionName, mapping, doc, syncedAt, context = {}) {
    const ctx = {
      slug: business.slug,
      name: business.name,
      projectId: business.projectId,
      currency: business.currency,
      syncedAt,
    };
    const entity = mapping.entity;
    const records = [];
    if (!entity) return records;

    // Presence documents are counted (currently online) rather than imported
    // as people, so no person is ever duplicated by a second collection.
    if (entity === ENTITIES.PRESENCE) return records;

    if (entity === ENTITIES.USERS) {
      records.push({
        collection: COL.users,
        data: N.buildUserRecord(ctx, collectionName, doc, { role: mapping.role }),
      });
      return records;
    }

    const hasPaymentSource = Boolean(context.hasPaymentSource);
    const ORDER_LIKE = new Set([
      ENTITIES.ORDERS,
      ENTITIES.RIDES,
      ENTITIES.DELIVERIES,
      ENTITIES.INVOICES,
    ]);
    const payment = (money) => {
      if (money.amount === null || money.amount === 0) return;
      records.push({ collection: COL.ledger, data: ledgerEntry(money) });
      records.push({ collection: COL.payments, data: money });
    };
    const ledgerOnly = (money) => {
      if (money.amount === null || money.amount === 0) return;
      records.push({ collection: COL.ledger, data: ledgerEntry(money) });
    };
    const commissionLedger = (money) => {
      if (!money.countsAsCompanyRevenue) return;
      records.push({
        collection: COL.ledger,
        data: {
          ...ledgerEntry(money, { entryType: 'companyRevenue' }),
          amount: money.companyRevenueAmount,
          grossAmount: money.amount,
        },
      });
    };
    const revenueFor = (money) => {
      if (!money.countsAsCompanyRevenue || money.companyRevenueAmount <= 0) return;
      records.push({
        collection: COL.revenue,
        data: {
          ...money,
          id: `rev_${money.id}`,
          revenueType: money.revenueType,
          amount: money.companyRevenueAmount,
          grossAmount: money.amount,
          grossCurrency: money.currency,
        },
      });
    };

    if (entity === ENTITIES.SUBSCRIPTIONS) {
      records.push({
        collection: COL.subscriptions,
        data: N.buildSubscriptionRecord(ctx, collectionName, doc),
      });
      const money = N.buildMoneyRecord(ctx, collectionName, doc, entity, 'grossVolume', business.revenuePolicy);
      if (money.commission > 0) {
        commissionLedger(money);
      } else if (!hasPaymentSource) {
        ledgerOnly(money);
        payment(money);
      }
      revenueFor(money);
      records.push({
        collection: COL.activity,
        data: N.buildActivityRecord(ctx, collectionName, doc, ENTITIES.SUBSCRIPTIONS),
      });
      return records;
    }

    if (entity === ENTITIES.WALLETS) {
      records.push({ collection: COL.ledger, data: walletSnapshot(ctx, collectionName, doc) });
      return records;
    }

    if (entity === ENTITIES.EXPENSES || entity === ENTITIES.USAGE) {
      records.push({
        collection: COL.expenses,
        data: N.buildExpenseRecord(ctx, collectionName, doc, entity),
      });
      return records;
    }

    if (entity === ENTITIES.CATALOGUE) {
      records.push({ collection: COL.catalogue, data: N.buildCatalogueRecord(ctx, collectionName, doc) });
      return records;
    }

    if (entity === ENTITIES.PROMOTIONS) {
      records.push({
        collection: COL.activity,
        data: N.buildActivityRecord(ctx, collectionName, doc, entity),
      });
      return records;
    }

    if (entity === ENTITIES.ACTIVITY) {
      records.push({
        collection: COL.activity,
        data: N.buildActivityRecord(ctx, collectionName, doc, entity),
      });
      return records;
    }

    // Remaining entities move money. Exactly one collection is the money
    // source per business (see hasPaymentSource), so the same transaction can
    // never be counted twice.
    const moneyRole = moneyRoleFor(entity, collectionName, mapping);
    const money = N.buildMoneyRecord(ctx, collectionName, doc, entity, moneyRole, business.revenuePolicy);

    if (entity === ENTITIES.PAYMENTS) {
      if (mapping.proofOnly) {
        // Payment proofs are evidence attached to a payment; the payment row
        // itself is the single accounting record for that money.
        records.push({
          collection: COL.activity,
          data: N.buildActivityRecord(ctx, collectionName, doc, entity),
        });
        return records;
      }
      payment(money);
      revenueFor(money);
      return records;
    }

    if (entity === ENTITIES.REFUNDS || entity === ENTITIES.WITHDRAWALS || entity === ENTITIES.PAYOUTS) {
      payment(money);
      records.push({
        collection: COL.activity,
        data: N.buildActivityRecord(ctx, collectionName, doc, entity),
      });
      return records;
    }

    if (entity === ENTITIES.WALLET_MOVEMENTS) {
      records.push({
        collection: COL.ledger,
        data: ledgerEntry(money, { entryType: 'walletMovement', revenueEligible: false, companyRevenueAmount: 0 }),
      });
      return records;
    }

    // Orders, rides, deliveries, invoices, verification and advertising.
    const hasCommission = money.commission !== null && money.commission > 0;
    if (hasCommission) {
      // The platform's recorded fee is revenue; the transaction value belongs
      // to the driver, seller or customer and is already covered by payments.
      // Only the confirmed fee enters the ledger, never the gross value.
      commissionLedger(money);
      revenueFor(money);
    } else if (!hasPaymentSource) {
      payment(money);
      revenueFor(money);
    }

    records.push({
      collection: COL.activity,
      data: N.buildActivityRecord(ctx, collectionName, doc, entity),
    });
    return records;
  }

  function ledgerEntry(money, overrides = {}) {
    const entryType = overrides.entryType || entryTypeFor(money);
    return {
      id: `led_${money.id}`,
      ...money,
      entryType,
      revenueEligible: Boolean(money.countsAsCompanyRevenue),
      companyRevenueAmount: money.countsAsCompanyRevenue ? money.companyRevenueAmount : 0,
      ...overrides,
    };
  }

  function entryTypeFor(money) {
    if (money.status === 'refunded') return 'refund';
    if (money.moneyRole === 'custody') return money.entity === 'withdrawals' ? 'withdrawal' : 'payout';
    if (money.moneyRole === 'cost') return 'expense';
    if (money.countsAsCompanyRevenue) return 'companyRevenue';
    if (money.status === 'pending') return 'pending';
    if (money.status === 'cancelled') return 'cancelled';
    return 'grossVolume';
  }

  function walletSnapshot(ctx, collection, doc) {
    const d = doc.data || {};
    const balance = N.toAmount(
      N.pick(d, ['balance', 'available', 'availableBalance', 'currentBalance', 'amount', 'total']),
    );
    return {
      id: `wal_${ctx.slug}__${collection}__${doc.id}`,
      sourceBusiness: ctx.slug,
      sourceBusinessName: ctx.name,
      sourceProject: ctx.projectId,
      sourceCollection: collection,
      sourcePath: `${collection}/${doc.id}`,
      sourceDocId: doc.id,
      sourceCreatedAt: N.toIso(N.pick(d, N.FIELDS.created)),
      sourceUpdatedAt: N.toIso(N.pick(d, N.FIELDS.updated)),
      syncedAt: ctx.syncedAt,
      entity: 'wallets',
      entryType: 'walletBalance',
      moneyRole: 'custody',
      revenueEligible: false,
      companyRevenueAmount: 0,
      amount: balance,
      currency: N.toText(N.pick(d, N.FIELDS.currency), 8) || ctx.currency,
      ownerRef: N.toText(N.pick(d, ['userId', 'ownerId', 'driverId', 'sellerId', 'creatorId', 'uid']), 120),
      status: 'recorded',
      rawStatus: 'recorded',
      recordHash: N.contentHash(d),
    };
  }

  /* ------------------------------------------------------------------ sync */

  async function syncCollection(business, db, collectionName, mapping, options) {
    const result = {
      name: collectionName,
      entity: mapping.entity || 'unmapped',
      label: mapping.label,
      mapped: mapping.mapped,
      docCount: null,
      processed: 0,
      written: 0,
      pages: 0,
      cursor: null,
      cursorField: null,
      latestAt: null,
      fields: [],
      online: null,
      error: null,
    };

    const collectionRef = db.collection(collectionName);
    result.docCount = await safeCount(collectionRef);

    if (mapping.entity === ENTITIES.PRESENCE) {
      // Presence is counted, not copied: no personal record is duplicated.
      result.online = await safeCount(collectionRef, [['isOnline', '==', true]]);
      return result;
    }

    if (!mapping.entity) {
      // Unmapped data category: counted and listed, never reinterpreted.
      return result;
    }

    const stateRef = central.collection(COL.state).doc(`${business.slug}__${collectionName}`);
    const stateSnap = await stateRef.get();
    const state = stateSnap.exists ? stateSnap.data() : {};
    const incremental = Boolean(state.cursor && state.cursorField) && !options.backfill;
    const candidates = business.timeFields || ['updatedAt', 'createdAt'];
    const fieldMap = { updatedAt: N.FIELDS.updated, createdAt: N.FIELDS.created };
    const docsFor = (snap) => {
      const docs = [];
      snap.forEach((doc) => docs.push({ id: doc.id, data: doc.data() || {} }));
      return docs;
    };
    const readPage = async (field, after) => {
      let query = collectionRef;
      if (field) {
        query = incremental
          ? collectionRef.where(field, '>', new Date(state.cursor)).orderBy(field, 'asc')
          : collectionRef.orderBy(field, 'desc');
      }
      query = query.limit(pageSize);
      if (after && field) query = query.startAfter(after);
      return query.get();
    };

    const ops = [];
    const maxPages = incremental ? maxPagesPerCollection : initialPagesPerCollection;

    // Pick the timestamp field this collection actually stores. Firestore
    // silently hides documents that lack an orderBy field, so the chosen field
    // is validated against a real page before it is trusted.
    let activeField = incremental ? state.cursorField : null;
    let firstDocs = [];
    let pageAfter = null;
    let pagesUsed = 0;

    if (activeField) {
      try {
        const snap = await readPage(activeField, incremental ? new Date(state.cursor) : null);
        firstDocs = docsFor(snap);
        pagesUsed = 1;
      } catch (err) {
        result.error = err.message;
        activeField = null;
      }
    }
    if (!activeField) {
      for (const field of candidates) {
        try {
          const snap = await readPage(field, null);
          const docs = docsFor(snap);
          pagesUsed += 1;
          const usable = docs.length === 0 ? result.docCount === 0 : docs.every((d) => N.pick(d.data, fieldMap[field]));
          if (usable) {
            firstDocs = docs;
            activeField = field;
            break;
          }
        } catch (err) {
          result.error = err.message;
        }
      }
    }
    if (!activeField) {
      // No timestamp field anywhere: browse a bounded newest-available page.
      try {
        const snap = await collectionRef.limit(pageSize).get();
        firstDocs = docsFor(snap);
        pagesUsed += 1;
      } catch (err) {
        result.error = `Query failed: ${err.message}`;
      }
    }

    result.cursorField = activeField || null;
    let queue = firstDocs;

    for (; pagesUsed <= maxPages; pagesUsed += 1) {
      if (!queue.length) break;
      if (!result.fields.length && queue[0]) result.fields = Object.keys(queue[0].data).slice(0, 24);

      for (const doc of queue) {
        result.processed += 1;
        const created = N.toIso(N.pick(doc.data, N.FIELDS.created));
        const updated = N.toIso(N.pick(doc.data, N.FIELDS.updated));
        const stamp = [created, updated].filter(Boolean).sort().pop() || null;
        if (stamp && (!result.latestAt || stamp > result.latestAt)) result.latestAt = stamp;

        const records = buildRecords(business, collectionName, mapping, doc, options.syncedAt, {
          hasPaymentSource: options.hasPaymentSource,
        });
        for (const record of records) {
          ops.push({ ref: central.collection(record.collection).doc(record.data.id), data: record.data });
        }
        if (ops.length >= 400) result.written += await writeBatchOps(ops);
      }

      const stamps = queue
        .map((doc) => N.toIso(N.pick(doc.data, fieldMap[activeField] || N.FIELDS.created)))
        .filter(Boolean)
        .sort();
      if (stamps.length) {
        // The saved cursor is always the newest stamp seen, so the next
        // (incremental, ascending) run only reads documents changed since.
        const newest = stamps[stamps.length - 1];
        if (!result.cursor || newest > result.cursor) result.cursor = newest;
        // The NEXT page starts after this page's edge in read direction:
        // ascending pages advance past the newest stamp, but the descending
        // first sync must advance past the OLDEST stamp in the page.
        // Using the newest stamp here re-read the same page on every
        // iteration (startAfter(newest) in descending order returns almost
        // the whole page again) — tripling first-sync reads and writes and
        // still never reaching the older documents.
        pageAfter = new Date(incremental ? newest : stamps[0]);
      }

      if (queue.length < pageSize || !activeField || !pageAfter) break;
      try {
        const snap = await readPage(activeField, pageAfter);
        queue = docsFor(snap);
      } catch (err) {
        result.error = err.message;
        break;
      }
    }

    result.pages = pagesUsed;
    result.written += await writeBatchOps(ops);

    await stateRef.set(
      compact({
        business: business.slug,
        collection: collectionName,
        cursor: activeField ? result.cursor || state.cursor || null : null,
        cursorField: activeField || null,
        lastRunAt: options.syncedAt,
        docCount: result.docCount,
        processed: result.processed,
        error: result.error,
      }),
      { merge: true },
    );

    return result;
  }

  /* -------------------------------------------------------------- metrics */

  async function recomputeMetrics(business, presence = null) {
    const fx = await loadFx();
    const slug = business.slug;
    const usersRef = central.collection(COL.users);

    const [usersTotal, activeUsers, onlineUsers, pendingPayments, confirmedPayments, refundedPayments] =
      await Promise.all([
        safeCount(usersRef, [['sourceBusiness', '==', slug]]),
        safeCount(usersRef, [['sourceBusiness', '==', slug], ['status', '==', 'confirmed']]),
        safeCount(usersRef, [['sourceBusiness', '==', slug], ['online', '==', true]]),
        safeCount(central.collection(COL.payments), [['sourceBusiness', '==', slug], ['status', '==', 'pending']]),
        safeCount(central.collection(COL.payments), [['sourceBusiness', '==', slug], ['status', '==', 'confirmed']]),
        safeCount(central.collection(COL.payments), [['sourceBusiness', '==', slug], ['status', '==', 'refunded']]),
      ]);

    const [ledger, expenses, subscriptions, recentUsers] = await Promise.all([
      readAllRows(COL.ledger, slug),
      readAllRows(COL.expenses, slug),
      readAllRows(COL.subscriptions, slug),
      readAllRows(COL.users, slug, 500),
    ]);

    const money = {};
    const bucket = (currency) => {
      const code = String(currency || business.currency || 'USD').toUpperCase();
      if (!money[code]) {
        money[code] = {
          currency: code,
          grossVolume: 0,
          companyRevenue: 0,
          pending: 0,
          refunds: 0,
          withdrawals: 0,
          payouts: 0,
          walletBalances: 0,
          expenses: 0,
          usd: {
            grossVolume: 0,
            companyRevenue: 0,
            pending: 0,
            refunds: 0,
            withdrawals: 0,
            payouts: 0,
            walletBalances: 0,
            expenses: 0,
          },
          fxRate: null,
          fxAsOf: null,
          fxMissing: false,
        };
      }
      return money[code];
    };

    const addUsd = (row, key, amount, currency) => {
      const usd = convertToUsd(amount, currency, fx);
      if (usd === null) {
        row.fxMissing = true;
        return;
      }
      row.usd[key] = N.round2(row.usd[key] + usd);
    };

    for (const entry of ledger) {
      const currency = entry.currency || business.currency;
      const row = bucket(currency);
      const amount = Number(entry.amount) || 0;
      const entryType = entry.entryType || 'grossVolume';
      if (entryType === 'walletBalance') {
        row.walletBalances = N.round2(row.walletBalances + amount);
        addUsd(row, 'walletBalances', amount, currency);
        continue;
      }
      if (entryType === 'expense') {
        row.expenses = N.round2(row.expenses + amount);
        addUsd(row, 'expenses', amount, currency);
        continue;
      }
      if (entryType === 'pending') {
        row.pending = N.round2(row.pending + amount);
        addUsd(row, 'pending', amount, currency);
      }
      if (entryType === 'grossVolume') {
        row.grossVolume = N.round2(row.grossVolume + amount);
        addUsd(row, 'grossVolume', amount, currency);
      }
      if (entryType === 'refund') {
        row.refunds = N.round2(row.refunds + amount);
        addUsd(row, 'refunds', amount, currency);
      }
      if (entryType === 'withdrawal') {
        row.withdrawals = N.round2(row.withdrawals + amount);
        addUsd(row, 'withdrawals', amount, currency);
      }
      if (entryType === 'payout') {
        row.payouts = N.round2(row.payouts + amount);
        addUsd(row, 'payouts', amount, currency);
      }
      if (entry.revenueEligible && entry.status === 'confirmed') {
        const revenue = Number(entry.companyRevenueAmount) || 0;
        row.companyRevenue = N.round2(row.companyRevenue + revenue);
        addUsd(row, 'companyRevenue', revenue, currency);
      }
    }

    for (const expense of expenses) {
      const currency = expense.currency || business.currency;
      const row = bucket(currency);
      const amount = Number(expense.amount) || 0;
      row.expenses = N.round2(row.expenses + amount);
      addUsd(row, 'expenses', amount, currency);
    }

    for (const row of Object.values(money)) {
      if (row.currency === (fx.base || 'USD').toUpperCase()) {
        row.fxRate = 1;
        row.fxAsOf = fx.updatedAt;
        continue;
      }
      const entry = fx.rates[row.currency];
      row.fxRate = entry ? (typeof entry === 'number' ? entry : Number(entry.rate)) : null;
      row.fxAsOf = fxAsOf(row.currency, fx);
    }

    const usdTotal = Object.values(money).reduce(
      (acc, row) => {
        for (const key of Object.keys(acc)) acc[key] = N.round2(acc[key] + (row.usd[key] || 0));
        return acc;
      },
      {
        grossVolume: 0,
        companyRevenue: 0,
        pending: 0,
        refunds: 0,
        withdrawals: 0,
        payouts: 0,
        walletBalances: 0,
        expenses: 0,
      },
    );

    const activeSubscriptions = subscriptions.filter((s) => s.status === 'confirmed' || s.status === 'pending');
    const nowMs = now().getTime();
    const newUsers30 = recentUsers.filter((u) => {
      const created = u.registeredAt ? new Date(u.registeredAt).getTime() : 0;
      return created && nowMs - created <= 30 * 24 * 3600 * 1000;
    }).length;
    const freshPresence = recentUsers.filter((u) => {
      if (!u.online) return false;
      const at = u.lastActiveAt ? new Date(u.lastActiveAt).getTime() : 0;
      return at && nowMs - at <= 15 * 60 * 1000;
    }).length;

    const metrics = {
      slug,
      name: business.name,
      shortName: business.shortName,
      currency: business.currency,
      computedAt: now().toISOString(),
      users: {
        total: usersTotal ?? recentUsers.length,
        active: activeUsers,
        online: presence && typeof presence.online === 'number' ? presence.online : (onlineUsers ?? freshPresence),
        newLast30Days: newUsers30,
      },
      payments: {
        pending: pendingPayments,
        confirmed: confirmedPayments,
        refunded: refundedPayments,
      },
      subscriptions: {
        total: subscriptions.length,
        active: activeSubscriptions.length,
        cancelled: subscriptions.filter((s) => s.status === 'cancelled').length,
      },
      money,
      usdTotal,
      fx: { base: fx.base, updatedAt: fx.updatedAt },
      companyRevenueUsd: usdTotal.companyRevenue,
      pendingUsd: usdTotal.pending,
      grossVolumeUsd: usdTotal.grossVolume,
      expensesUsd: usdTotal.expenses,
      refundsUsd: usdTotal.refunds,
      withdrawalsUsd: usdTotal.withdrawals,
      walletBalancesUsd: usdTotal.walletBalances,
    };

    await central.collection(COL.metrics).doc(slug).set(compact(metrics), { merge: true });
    return metrics;
  }

  /* ------------------------------------------------------------ public API */

  async function syncBusiness(slug, options = {}) {
    const business = BUSINESS_BY_SLUG[slug];
    if (!business) throw new Error(`Unknown business: ${slug}`);

    const startedAt = now().toISOString();
    const mode = options.mode === 'manual' ? 'manual' : 'scheduled';
    const jobRef = central.collection(COL.jobs).doc(`${slug}__${Date.now()}`);
    await jobRef.set(
      compact({
        business: slug,
        mode,
        status: 'running',
        startedAt,
        requestedBy: options.requestedBy || 'schedule',
        collectionsProcessed: 0,
        documentsRead: 0,
        recordsWritten: 0,
      }),
      { merge: true },
    );

    const syncedAt = now().toISOString();
    const open = await openSource(business);
    if (!open.db) {
      const summary = {
        business: slug,
        status: 'not-configured',
        reason: open.reason,
        startedAt,
        finishedAt: now().toISOString(),
      };
      await bestEffort('sync job', () =>
        jobRef.set(compact({ ...summary, status: 'skipped' }), { merge: true }),
      );
      await bestEffort('health', () =>
        updateHealth(business, {
          status: 'not-configured',
          detail: 'No read-only credential is configured for this business.',
          lastAttemptAt: startedAt,
        }),
      );
      await bestEffort('connection', () =>
        updateConnection(business, {
          status: 'not-configured',
          lastAttemptAt: startedAt,
          lastError: open.reason,
        }),
      );
      return summary;
    }

    let collectionNames;
    try {
      collectionNames = await listSourceCollections(open.db);
    } catch (err) {
      const summary = {
        business: slug,
        status: 'unavailable',
        reason: `Could not list source collections: ${err.message}`,
        startedAt,
        finishedAt: now().toISOString(),
      };
      await bestEffort('sync job', () =>
        jobRef.set(compact({ ...summary, status: 'failed', error: summary.reason }), { merge: true }),
      );
      await bestEffort('health', () =>
        updateHealth(business, {
          status: 'unavailable',
          detail: summary.reason,
          lastAttemptAt: startedAt,
        }),
      );
      await bestEffort('connection', () =>
        updateConnection(business, {
          status: 'needs-attention',
          lastAttemptAt: startedAt,
          lastError: summary.reason,
        }),
      );
      return summary;
    }

    const hasPaymentSource = collectionNames.some(
      (name) => mappingFor(business, name).entity === ENTITIES.PAYMENTS,
    );

    // Internal PSE-style bookkeeping collections are skipped only when the
    // source itself defines them as private credential stores.
    const tasks = collectionNames
      .filter((name) => !/^(emailOtps|passwordResetOtps|email_deliveries|email_event_locks)$/.test(name))
      .map((name) => ({ name, mapping: mappingFor(business, name) }));

    // Sync collections with a small concurrency pool instead of strictly one
    // at a time: each collection is several sequential round trips (count,
    // page reads, batch writes), so a serial first sync of a business with
    // many collections is what pushed manual refresh past the callable time
    // limit. Results stay indexed by collection so ordering is unchanged.
    const collectionResults = new Array(tasks.length);
    let nextTask = 0;
    const worker = async () => {
      for (;;) {
        const index = nextTask;
        nextTask += 1;
        if (index >= tasks.length) return;
        const { name, mapping } = tasks[index];
        try {
          collectionResults[index] = await syncCollection(business, open.db, name, mapping, {
            syncedAt,
            backfill: options.backfill,
            hasPaymentSource,
          });
        } catch (err) {
          collectionResults[index] = {
            name,
            entity: mapping.entity || 'unmapped',
            label: mapping.label,
            mapped: mapping.mapped,
            docCount: null,
            processed: 0,
            written: 0,
            error: err.message,
          };
        }
      }
    };
    const workers = Math.max(1, Math.min(Number(syncConcurrency) || 1, tasks.length || 1));
    await Promise.all(Array.from({ length: workers }, () => worker()));
    // Normalise to a dense list (workers fill every index, but never write a
    // sparse array to Firestore).
    const filledResults = collectionResults.filter(Boolean);
    collectionResults.length = 0;
    collectionResults.push(...filledResults);
    const errors = collectionResults.filter((r) => r.error).map((r) => `${r.name}: ${r.error}`);

    const presenceResult = collectionResults.find((r) => r.entity === ENTITIES.PRESENCE);
    const presence = presenceResult
      ? { collection: presenceResult.name, online: presenceResult.online, checkedAt: now().toISOString() }
      : null;

    const metrics = await recomputeMetrics(business, presence).catch((err) => {
      errors.push(`metrics: ${err.message}`);
      return null;
    });

    const documentsRead = collectionResults.reduce((sum, r) => sum + (r.processed || 0), 0);
    const recordsWritten = collectionResults.reduce((sum, r) => sum + (r.written || 0), 0);
    const finishedAt = now().toISOString();
    const status = errors.length ? 'partial' : 'healthy';

    await bestEffort('sync job', () =>
      jobRef.set(
        compact({
          status: errors.length ? 'completed-with-errors' : 'completed',
          finishedAt,
          collectionsProcessed: collectionResults.length,
          documentsRead,
          recordsWritten,
          errors: errors.slice(0, 20),
        }),
        { merge: true },
      ),
    );

    await bestEffort('connection', () =>
      updateConnection(business, {
        status: errors.length ? 'needs-attention' : 'connected',
        presence,
        lastSyncAt: finishedAt,
        lastAttemptAt: finishedAt,
        lastError: errors.length ? errors[0] : null,
        documentsRead,
        recordsWritten,
        collections: collectionResults.map((r) => ({
          name: r.name,
          entity: r.entity,
          label: r.label,
          mapped: r.mapped,
          docCount: r.docCount,
          processed: r.processed,
          cursor: r.cursor,
          latestAt: r.latestAt,
          fields: r.fields,
          error: r.error,
        })),
      }),
    );

    await bestEffort('health', () =>
      updateHealth(business, {
        status,
        lastSyncAt: finishedAt,
        lastAttemptAt: finishedAt,
        documentsRead,
        recordsWritten,
        errors: errors.slice(0, 10),
        collectionsRead: collectionResults.length,
        unmappedCollections: collectionResults.filter((r) => !r.mapped).length,
      }),
    );

    return {
      business: slug,
      status,
      startedAt,
      finishedAt,
      collections: collectionResults.length,
      documentsRead,
      recordsWritten,
      errors,
      metrics,
    };
  }

  async function syncAll(options = {}) {
    const results = [];
    for (const business of BUSINESSES) {
      if (options.businesses && !options.businesses.includes(business.slug)) continue;
      try {
        results.push(await syncBusiness(business.slug, options));
      } catch (err) {
        logger.error?.(`[monitoring] ${business.slug} sync failed`, err);
        results.push({ business: business.slug, status: 'failed', reason: err.message });
      }
    }
    return results;
  }

  /** Consolidated snapshot used by the management interface. */
  async function overview() {
    const fx = await loadFx();
    const connections = [];
    for (const business of BUSINESSES) {
      const snap = await central.collection(COL.connections).doc(business.slug).get();
      const metricsSnap = await central.collection(COL.metrics).doc(business.slug).get();
      const connection = snap.exists ? snap.data() : await ensureConnection(business);
      connections.push({
        ...connection,
        slug: business.slug,
        name: business.name,
        shortName: business.shortName,
        sector: business.sector,
        website: business.website,
        currency: business.currency,
        metrics: metricsSnap.exists ? metricsSnap.data() : null,
        freshnessMinutes: connection.lastSyncAt
          ? Math.max(0, Math.round((now().getTime() - new Date(connection.lastSyncAt).getTime()) / 60000))
          : null,
      });
    }

    const totals = connections.reduce(
      (acc, c) => {
        const m = c.metrics ? c.metrics.usdTotal || {} : {};
        acc.companyRevenueUsd = N.round2(acc.companyRevenueUsd + (m.companyRevenue || 0));
        acc.grossVolumeUsd = N.round2(acc.grossVolumeUsd + (m.grossVolume || 0));
        acc.pendingUsd = N.round2(acc.pendingUsd + (m.pending || 0));
        acc.refundsUsd = N.round2(acc.refundsUsd + (m.refunds || 0));
        acc.withdrawalsUsd = N.round2(acc.withdrawalsUsd + (m.withdrawals || 0));
        acc.payoutsUsd = N.round2(acc.payoutsUsd + (m.payouts || 0));
        acc.walletBalancesUsd = N.round2(acc.walletBalancesUsd + (m.walletBalances || 0));
        acc.expensesUsd = N.round2(acc.expensesUsd + (m.expenses || 0));
        acc.users += (c.metrics && c.metrics.users ? c.metrics.users.total : 0) || 0;
        return acc;
      },
      {
        companyRevenueUsd: 0,
        grossVolumeUsd: 0,
        pendingUsd: 0,
        refundsUsd: 0,
        withdrawalsUsd: 0,
        payoutsUsd: 0,
        walletBalancesUsd: 0,
        expensesUsd: 0,
        users: 0,
      },
    );
    totals.netRevenueUsd = N.round2(totals.companyRevenueUsd - totals.expensesUsd);

    return { generatedAt: now().toISOString(), fx, connections, totals };
  }

  return {
    COL,
    syncBusiness,
    syncAll,
    recomputeMetrics,
    overview,
    loadFx,
    convertToUsd,
    ensureConnection,
    readAllRows,
    safeCount,
  };
}

module.exports = { createEngine, COL, DEFAULTS, compact };
