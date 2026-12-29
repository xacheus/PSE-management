/**
 * PSE Businesses — monitoring tests.
 *
 * Run with:  cd functions && npm test
 *
 * The tests exercise the sync engine against an in-memory Firestore double, so
 * the rules that matter (read-only sources, duplicate prevention, incremental
 * cursors, revenue classification, currency conversion) are verified without
 * credentials. Live source verification is a separate, credentialed step —
 * see docs/MONITORING_SETUP.md.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { createEngine, COL } = require('../src/monitoring/engine');
const { readOnly } = require('../src/monitoring/readOnly');
const { classifyCollection, BUSINESS_BY_SLUG } = require('../src/monitoring/registry');
const N = require('../src/monitoring/normalize');

/* --------------------------------------------------------------- fake store */

function ms(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

class FakeDb {
  constructor(name = 'fake') {
    this.name = name;
    this.data = new Map();
    this.reads = 0;
    this.docsExamined = 0;
    this.writes = 0;
    this.collectionsRead = 0;
  }

  _docs(name) {
    if (!this.data.has(name)) this.data.set(name, new Map());
    return this.data.get(name);
  }

  listCollections() {
    this.collectionsRead += 1;
    return Promise.resolve([...this.data.keys()].map((name) => this.collection(name)));
  }

  collection(name) {
    return new FakeCollection(this, name);
  }

  batch() {
    const db = this;
    const ops = [];
    return {
      set(ref, value, options = {}) {
        ops.push({ ref, value, options });
        return this;
      },
      update(ref, value) {
        ops.push({ ref, value, options: { merge: true } });
        return this;
      },
      delete(ref) {
        ops.push({ ref, options: { delete: true } });
        return this;
      },
      async commit() {
        for (const op of ops) {
          const docs = db._docs(op.ref.parent);
          if (op.options.delete) docs.delete(op.ref.id);
          else {
            const current = docs.get(op.ref.id) || {};
            docs.set(op.ref.id, op.options.merge ? { ...current, ...op.value } : { ...op.value });
          }
          db.writes += 1;
        }
        return true;
      },
    };
  }

  allRows(name) {
    return [...this._docs(name).entries()].map(([id, value]) => ({ id, ...value }));
  }
}

class FakeDocRef {
  constructor(db, parent, id) {
    this.db = db;
    this.parent = parent;
    this.id = id;
    this.path = `${parent}/${id}`;
    this.type = 'document';
  }

  async get() {
    this.db.reads += 1;
    const value = this.db._docs(this.parent).get(this.id);
    return {
      id: this.id,
      exists: Boolean(value),
      data: () => value,
      get: (field) => (value ? value[field] : undefined),
    };
  }

  async set(value, options = {}) {
    const docs = this.db._docs(this.parent);
    const current = docs.get(this.id) || {};
    docs.set(this.id, options.merge ? { ...current, ...value } : { ...value });
    this.db.writes += 1;
  }

  async update(value) {
    return this.set(value, { merge: true });
  }

  async delete() {
    this.db._docs(this.parent).delete(this.id);
    this.db.writes += 1;
  }

  async add(value) {
    return this.set(value, { merge: true });
  }
}

class FakeQuery {
  constructor(db, parent, constraints = [], lim = null, after = null) {
    this.db = db;
    this.parent = parent;
    this.constraints = constraints;
    this.lim = lim;
    this.after = after;
    this.type = 'query';
  }

  _next(constraints = this.constraints, lim = this.lim, after = this.after) {
    return new FakeQuery(this.db, this.parent, constraints, lim, after);
  }

  where(field, op, value) {
    return this._next([...this.constraints, { field, op, value }]);
  }

  orderBy(field, direction = 'asc') {
    return this._next([...this.constraints, { orderBy: field, direction }]);
  }

  limit(n) {
    return this._next(this.constraints, n, this.after);
  }

  startAfter(value) {
    return this._next(this.constraints, this.lim, value);
  }

  count() {
    const self = this;
    return {
      async get() {
        // Aggregation counts are index-only: they read no documents.
        return { data: () => ({ count: self._materialise({ countOnly: true }).length }) };
      },
    };
  }

  _materialise({ countOnly = false } = {}) {
    if (!countOnly) this.db.reads += 1;
    let rows = [...this.db._docs(this.parent).entries()].map(([id, value]) => ({ id, ...value }));
    for (const c of this.constraints) {
      if (!c.field) continue;
      if (c.op === '==') rows = rows.filter((r) => r[c.field] === c.value);
      if (c.op === '>') rows = rows.filter((r) => (ms(r[c.field]) ?? 0) > ms(c.value));
      if (c.op === '>=') rows = rows.filter((r) => (ms(r[c.field]) ?? 0) >= ms(c.value));
      if (c.op === '<') rows = rows.filter((r) => (ms(r[c.field]) ?? 0) < ms(c.value));
      if (c.op === 'in') rows = rows.filter((r) => c.value.includes(r[c.field]));
    }
    const order = this.constraints.find((c) => c.orderBy);
    if (order) {
      rows.sort((a, b) => {
        const av = a[order.orderBy];
        const bv = b[order.orderBy];
        const an = ms(av);
        const bn = ms(bv);
        const cmp = an !== null && bn !== null ? an - bn : String(av ?? '').localeCompare(String(bv ?? ''));
        return order.direction === 'desc' ? -cmp : cmp;
      });
    }
    if (this.after !== null && this.after !== undefined && order) {
      const pivot = ms(this.after);
      rows = rows.filter((r) => {
        const value = ms(r[order.orderBy]);
        if (value === null || pivot === null) return false;
        return order.direction === 'desc' ? value < pivot : value > pivot;
      });
    }
    if (this.lim !== null) rows = rows.slice(0, this.lim);
    if (!countOnly) this.db.docsExamined += rows.length;
    return rows;
  }

  async get() {
    const rows = this._materialise();
    return {
      size: rows.length,
      empty: rows.length === 0,
      docs: rows.map((row) => ({
        id: row.id,
        data: () => row,
        get: (field) => row[field],
      })),
      forEach: (fn) => rows.forEach((row) => fn({ id: row.id, data: () => row })),
    };
  }
}

class FakeCollection extends FakeQuery {
  constructor(db, name) {
    super(db, name);
    this.collectionName = name;
    this.id = name;
  }

  doc(id) {
    return new FakeDocRef(this.db, this.parent, id || `auto-${Math.random().toString(36).slice(2, 10)}`);
  }

  async add(value) {
    const ref = this.doc();
    await ref.set(value, { merge: true });
    return ref;
  }
}

/* ------------------------------------------------------------------ fixtures */

function cmtSource() {
  const src = new FakeDb('cmt-97eeb');
  const users = src._docs('users');
  users.set('u1', { fullName: 'Chanda Mwale', phone: '0977123456', email: 'chanda@example.com', role: 'passenger', status: 'active', createdAt: '2026-11-02T08:00:00.000Z', updatedAt: '2026-12-20T09:00:00.000Z' });
  users.set('u2', { fullName: 'Mutale Banda', phone: '0966554433', email: 'mutale@example.com', role: 'passenger', status: 'active', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-24T11:00:00.000Z' });

  const drivers = src._docs('drivers');
  drivers.set('d1', { fullName: 'Kelvin Phiri', phone: '0971000111', verificationStatus: 'approved', isOnline: true, createdAt: '2026-10-01T07:00:00.000Z', updatedAt: '2026-12-27T12:00:00.000Z' });

  const bookings = src._docs('bookings');
  bookings.set('b1', { ref: 'CMT-1001', passengerId: 'u1', passengerName: 'Chanda Mwale', driverId: 'd1', driverName: 'Kelvin Phiri', fare: 120, commission: 18, status: 'completed', paymentStatus: 'approved', paymentMethod: 'mtn_momo', createdAt: '2026-12-21T07:30:00.000Z', updatedAt: '2026-12-21T08:10:00.000Z' });
  bookings.set('b2', { ref: 'CMT-1002', passengerId: 'u2', passengerName: 'Mutale Banda', driverId: 'd1', driverName: 'Kelvin Phiri', fare: 80, commission: 12, status: 'in_progress', paymentStatus: 'pending', paymentMethod: 'cash', createdAt: '2026-12-22T07:30:00.000Z', updatedAt: '2026-12-22T07:45:00.000Z' });

  const payments = src._docs('payments');
  payments.set('p1', { bookingId: 'b1', userId: 'u1', amount: 120, method: 'mtn_momo', reference: 'MOMO-99881', status: 'approved', createdAt: '2026-12-21T08:05:00.000Z' });
  payments.set('p2', { bookingId: 'b2', userId: 'u2', amount: 80, method: 'cash', reference: 'CASH-1122', status: 'pending', createdAt: '2026-12-22T07:40:00.000Z' });

  const withdrawals = src._docs('withdrawals');
  withdrawals.set('w1', { driverId: 'd1', driverName: 'Kelvin Phiri', amount: 300, status: 'approved', createdAt: '2026-12-23T09:00:00.000Z' });

  const wallets = src._docs('wallets');
  wallets.set('u1', { balance: 45, updatedAt: '2026-12-24T09:00:00.000Z' });

  const locations = src._docs('driver_locations');
  locations.set('d1', { isOnline: true, category: 'moto', updatedAt: '2026-12-27T12:00:00.000Z' });

  return src;
}

function seedwelSource() {
  const src = new FakeDb('phiko-trading');
  src._docs('users').set('s1', { displayName: 'Seedwel Seller', email: 'seller@example.com', role: 'seller', accountStatus: 'active', createdAt: '2026-09-01T09:00:00.000Z', updatedAt: '2026-12-19T09:00:00.000Z' });
  src._docs('businesses').set('biz1', { name: 'Phiko Trading', ownerId: 's1', status: 'active', createdAt: '2026-09-02T09:00:00.000Z' });
  src._docs('products').set('prod1', { name: 'Solar lamp', price: 250, category: 'Home', status: 'active', createdAt: '2026-11-11T09:00:00.000Z' });
  src._docs('orders').set('o1', { orderNumber: 'SW-2001', buyerId: 'c1', sellerId: 's1', total: 500, status: 'Payment Confirmed', paymentStatus: 'confirmed', createdAt: '2026-12-18T09:00:00.000Z' });
  src._docs('payments').set('pay1', { orderId: 'o1', orderNumber: 'SW-2001', amount: 500, currency: 'ZMW', method: 'mobile_money', transactionReference: 'MM-7788', status: 'confirmed', createdAt: '2026-12-18T09:30:00.000Z' });
  src._docs('paymentProofs').set('proof1', { orderId: 'o1', amount: 500, status: 'submitted', createdAt: '2026-12-18T09:20:00.000Z' });
  return src;
}

function buildEngine(source, options = {}) {
  const central = new FakeDb('pse');
  const engine = createEngine({
    central,
    sourceFor: () => (source ? { db: readOnly(source, 'test source') } : { db: null, reason: 'No credential' }),
    now: options.now || (() => new Date('2026-12-29T10:00:00.000Z')),
    logger: { warn() {}, error() {} },
    pageSize: options.pageSize || 50,
    maxPagesPerCollection: 5,
    initialPagesPerCollection: 3,
  });
  return { engine, central };
}

/* --------------------------------------------------------------------- tests */

test('read-only guard blocks every write path on a source database', async () => {
  const src = cmtSource();
  const guarded = readOnly(src, 'CMT');

  await assert.rejects(async () => guarded.collection('users').add({ x: 1 }), /read-only/i);
  await assert.rejects(async () => guarded.collection('users').doc('u1').set({ role: 'admin' }), /read-only/i);
  await assert.rejects(async () => guarded.collection('users').doc('u1').update({ phone: '0' }), /read-only/i);
  await assert.rejects(async () => guarded.collection('users').doc('u1').delete(), /read-only/i);
  await assert.rejects(async () => guarded.batch(), /read-only/i);
  await assert.rejects(async () => guarded.runTransaction(async () => {}), /read-only/i);

  const snap = await guarded.collection('users').doc('u1').get();
  assert.equal(snap.exists, true);
  assert.equal(snap.data().fullName, 'Chanda Mwale');
  assert.equal(src.allRows('users').length, 2);
});

test('read-only guard cannot be bypassed through a query result', async () => {
  const src = cmtSource();
  const guarded = readOnly(src, 'CMT');
  const snap = await guarded.collection('bookings').limit(1).get();
  const docRef = guarded.collection('bookings').doc(snap.docs[0].id);
  await assert.rejects(async () => docRef.set({ hacked: true }), /read-only/i);
});

test('CMT sync imports real records with source traceability', async () => {
  const { engine, central } = buildEngine(cmtSource());
  const summary = await engine.syncBusiness('cmt', { mode: 'manual' });
  assert.equal(summary.status, 'healthy');

  const users = central.allRows(COL.users);
  assert.equal(users.length, 3, 'two passengers plus one driver');
  const chanda = users.find((u) => u.displayName === 'Chanda Mwale');
  assert.equal(chanda.sourceBusiness, 'cmt');
  assert.equal(chanda.sourceCollection, 'users');
  assert.equal(chanda.sourceDocId, 'u1');
  assert.equal(chanda.sourceProject, 'cmt-97eeb');
  assert.equal(chanda.status, 'confirmed');
  assert.ok(chanda.registeredAt);

  const payments = central.allRows(COL.payments);
  assert.ok(payments.some((p) => p.transactionRef === 'MOMO-99881' && p.status === 'confirmed'));
  assert.ok(payments.some((p) => p.transactionRef === 'CASH-1122' && p.status === 'pending'));
});

test('synchronisation performs zero writes on the source database', async () => {
  const src = cmtSource();
  const writesBefore = src.writes;
  const { engine } = buildEngine(src);
  await engine.syncBusiness('cmt');
  await engine.syncBusiness('cmt');
  assert.equal(src.writes, writesBefore, 'the source business must never be modified');
});

test('a changed source document updates its monitored record in place', async () => {
  const src = cmtSource();
  const { engine, central } = buildEngine(src);
  await engine.syncBusiness('cmt');

  const before = central.allRows(COL.users).length;
  src._docs('users').set('u1', {
    ...src._docs('users').get('u1'),
    fullName: 'Chanda Mwale Jr',
    status: 'suspended',
    updatedAt: '2026-12-29T09:30:00.000Z',
  });
  await engine.syncBusiness('cmt');

  const users = central.allRows(COL.users).filter((u) => u.sourceDocId === 'u1');
  assert.equal(users.length, 1, 'still exactly one monitored row');
  assert.equal(users[0].displayName, 'Chanda Mwale Jr');
  assert.equal(users[0].status, 'cancelled');
  assert.equal(central.allRows(COL.users).length, before, 'no new row was created');
});

test('repeated syncs never duplicate records', async () => {
  const { engine, central } = buildEngine(cmtSource());
  await engine.syncBusiness('cmt');
  const first = {
    users: central.allRows(COL.users).length,
    payments: central.allRows(COL.payments).length,
    ledger: central.allRows(COL.ledger).length,
  };
  await engine.syncBusiness('cmt');
  await engine.syncBusiness('cmt');
  assert.deepEqual(
    {
      users: central.allRows(COL.users).length,
      payments: central.allRows(COL.payments).length,
      ledger: central.allRows(COL.ledger).length,
    },
    first,
  );
});

test('incremental sync only reads documents changed since the cursor', async () => {
  const src = cmtSource();
  const { engine, central } = buildEngine(src);
  await engine.syncBusiness('cmt');
  const readsAfterFirst = src.docsExamined;

  src._docs('users').set('u3', {
    fullName: 'New Passenger',
    phone: '0955000111',
    role: 'passenger',
    status: 'active',
    createdAt: '2026-12-28T09:00:00.000Z',
    updatedAt: '2026-12-28T09:00:00.000Z',
  });
  await engine.syncBusiness('cmt');
  const newReads = src.docsExamined - readsAfterFirst;
  assert.ok(newReads < readsAfterFirst, `incremental read should be smaller (${newReads} vs ${readsAfterFirst})`);
  assert.equal(newReads, 1, 'only the one new document is read');
  assert.ok(central.allRows(COL.users).some((u) => u.displayName === 'New Passenger'));
});

test('pending payments and custody balances are never company revenue', async () => {
  const { engine, central } = buildEngine(cmtSource());
  await engine.syncBusiness('cmt');

  const revenue = central.allRows(COL.revenue);
  assert.equal(revenue.length, 1, 'only the completed, approved booking with a recorded commission');
  assert.equal(revenue[0].amount, 18);
  assert.equal(revenue[0].transactionRef, 'CMT-1001');

  const wallet = central.allRows(COL.ledger).filter((row) => row.entryType === 'walletBalance');
  assert.equal(wallet.length, 1);
  assert.equal(wallet[0].revenueEligible, false);

  const withdrawal = central.allRows(COL.ledger).find((row) => row.sourceCollection === 'withdrawals');
  assert.equal(withdrawal.entryType, 'withdrawal');
  assert.equal(withdrawal.revenueEligible, false);
  assert.equal(withdrawal.companyRevenueAmount, 0);

  const pending = central.allRows(COL.ledger).find((row) => row.transactionRef === 'CASH-1122');
  assert.equal(pending.entryType, 'pending');
  assert.equal(pending.companyRevenueAmount, 0);
});

test('metrics separate company revenue from custody and pending money', async () => {
  const { engine, central } = buildEngine(cmtSource());
  const summary = await engine.syncBusiness('cmt');
  const metrics = summary.metrics;

  assert.equal(metrics.money.ZMW.companyRevenue, 18);
  assert.equal(metrics.money.ZMW.pending, 80);
  assert.equal(metrics.money.ZMW.withdrawals, 300);
  assert.equal(metrics.money.ZMW.walletBalances, 45);
  // The ride fare (120) and its payment (120) are the same money: the ledger
  // must hold the payment only, so processed value is 120, not 240.
  assert.equal(metrics.money.ZMW.grossVolume, 120);
  assert.ok(metrics.users.total >= 3);
  // No recorded ZMW→USD rate, so no invented conversion.
  assert.equal(metrics.money.ZMW.usd.companyRevenue, 0);
  assert.equal(metrics.money.ZMW.fxMissing, true);
});

test('consolidated totals keep revenue, pending and custody apart', async () => {
  const { engine, central } = buildEngine(cmtSource());
  await engine.syncBusiness('cmt');
  const overview = await engine.overview();
  assert.equal(overview.connections.length, 4);
  const cmt = overview.connections.find((c) => c.slug === 'cmt');
  assert.equal(cmt.status, 'connected');
  assert.equal(overview.totals.companyRevenueUsd, 0, 'no recorded rate means no invented USD revenue');
  assert.equal(cmt.metrics.money.ZMW.companyRevenue, 18);
  assert.equal(cmt.metrics.money.ZMW.pending, 80);
  const disconnected = overview.connections.find((c) => c.slug === 'xacheus');
  assert.ok(disconnected);
  assert.equal(central.allRows(COL.payments).filter((row) => row.sourceBusiness === 'xacheus').length, 0);
});

test('USD consolidation uses only recorded exchange rates', async () => {
  const { engine, central } = buildEngine(cmtSource());
  await central
    .collection(COL.settings)
    .doc('exchangeRates')
    .set(
      { base: 'USD', rates: { ZMW: { rate: 0.038, asOf: '2026-12-28T00:00:00.000Z' } }, updatedAt: '2026-12-28T00:00:00.000Z' },
      { merge: true },
    );
  const summary = await engine.syncBusiness('cmt');
  const row = summary.metrics.money.ZMW;
  assert.equal(row.fxRate, 0.038);
  assert.equal(row.usd.companyRevenue, N.round2(18 * 0.038));
  assert.equal(row.usd.pending, N.round2(80 * 0.038));
  assert.equal(row.usd.walletBalances, N.round2(45 * 0.038));
  assert.equal(row.fxMissing, false);
});

test('unconfigured businesses report honestly without inventing data', async () => {
  const { engine, central } = buildEngine(null);
  const summary = await engine.syncBusiness('xacheus');
  assert.equal(summary.status, 'not-configured');
  assert.equal(central.allRows(COL.payments).length, 0);
  assert.equal(central.allRows(COL.users).length, 0);
});

test('SeedwelHub collections map to the marketplace entities', async () => {
  const { engine, central } = buildEngine(seedwelSource());
  const summary = await engine.syncBusiness('seedwelhub');
  assert.equal(summary.status, 'healthy');

  const users = central.allRows(COL.users);
  assert.ok(users.some((u) => u.role === 'seller'));
  assert.ok(central.allRows(COL.catalogue).some((p) => p.name === 'Solar lamp'));
  assert.ok(central.allRows(COL.payments).some((p) => p.transactionRef === 'MM-7788'));

  // SeedwelHub records no platform commission, so no revenue is claimed.
  assert.equal(central.allRows(COL.revenue).length, 0);
  assert.equal(summary.metrics.money.ZMW.companyRevenue, 0);
  assert.equal(summary.metrics.money.ZMW.grossVolume > 0, true);
});

test('collection discovery classifies unknown schemas by convention', () => {
  assert.equal(classifyCollection('users'), 'users');
  assert.equal(classifyCollection('subscriptions'), 'subscriptions');
  assert.equal(classifyCollection('verificationPayments'), 'verifications');
  assert.equal(classifyCollection('adCampaigns'), 'advertising');
  assert.equal(classifyCollection('creatorWithdrawals'), 'withdrawals');
  assert.equal(classifyCollection('sellerPayouts'), 'payouts');
  assert.equal(classifyCollection('invoices'), 'invoices');
  assert.equal(classifyCollection('usageRecords'), 'usage');
  assert.equal(classifyCollection('somethingUnknown'), null);
});

test('personal information is masked for list views', () => {
  assert.equal(N.maskEmail('chanda@example.com'), 'c•••••@example.com');
  assert.equal(N.maskPhone('0977123456'), '••••••••56');
  assert.equal(N.maskEmail(''), '');
});

test('first sync pages forward through every document instead of re-reading page one', async () => {
  // Regression: the descending first sync used the newest stamp of each page
  // as the next startAfter cursor, so pages 2..n re-read almost the same
  // documents as page 1. Only ~one page of distinct documents was imported
  // (and the same work was repeated several times over, which is what pushed
  // manual refresh past the callable time limit).
  const src = new FakeDb('cmt-97eeb');
  const users = src._docs('users');
  const total = 120;
  for (let i = 0; i < total; i += 1) {
    const stamp = new Date(Date.UTC(2026, 0, 1, 0, i, 0)).toISOString();
    users.set(`u${i}`, {
      fullName: `Passenger ${i}`,
      status: 'active',
      createdAt: stamp,
      updatedAt: stamp,
    });
  }

  const { engine, central } = buildEngine(src, { pageSize: 50 });
  const summary = await engine.syncBusiness('cmt', { mode: 'manual' });

  assert.equal(summary.status, 'healthy');
  assert.equal(summary.documentsRead, total, 'each source document is processed exactly once');
  assert.equal(central.allRows(COL.users).length, total, 'all pages are imported, not just page one');
  const names = new Set(central.allRows(COL.users).map((u) => u.displayName));
  assert.equal(names.size, total);
});

test('a failed bookkeeping write does not fail an otherwise honest sync result', async () => {
  // Regression: updateConnection/updateHealth writes used to throw straight
  // out of syncBusiness, so even a correctly reported "not configured"
  // result surfaced to the browser as a generic internal error.
  class FlakyCentral extends FakeDb {
    collection(name) {
      const ref = super.collection(name);
      if (name !== 'businessConnections') return ref;
      const originalDoc = ref.doc.bind(ref);
      ref.doc = (id) => {
        const docRef = originalDoc(id);
        docRef.set = async () => {
          throw new Error('central write failed');
        };
        return docRef;
      };
      return ref;
    }
  }

  const central = new FlakyCentral('pse');
  const engine = createEngine({
    central,
    sourceFor: () => ({ db: null, reason: 'No read-only credential is configured for this business.' }),
    now: () => new Date('2026-12-29T10:00:00.000Z'),
    logger: { warn() {}, error() {} },
  });

  const summary = await engine.syncBusiness('cmt', { mode: 'manual' });
  assert.equal(summary.status, 'not-configured');
  assert.match(summary.reason, /No read-only credential/);
});

test('the registry keeps PSE separate from every source project', () => {
  const projectIds = Object.values(BUSINESS_BY_SLUG).map((b) => b.projectId);
  assert.deepEqual(projectIds.sort(), ['cmt-97eeb', 'phiko-trading', 'pilot-sales-distribution', 'xacheus-7c98b']);
  assert.ok(!projectIds.includes('pse-businesses'));
  for (const business of Object.values(BUSINESS_BY_SLUG)) {
    assert.match(business.credentialEnv, /^PSE_[A-Z_]+_SERVICE_ACCOUNT_KEY$/);
  }
});
