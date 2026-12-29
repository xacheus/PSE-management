/**
 * PSE Businesses — source record normalisation.
 *
 * Pure functions shared by the sync engine and the tests: no database client
 * is imported here, so the rules below can be unit-tested without credentials.
 *
 * Every canonical record keeps the original source metadata (business, project,
 * collection, document id, source timestamps) next to the reporting fields, so
 * management can always tell what came from the business and what PSE added.
 */

const crypto = require('node:crypto');

/* ------------------------------------------------------------------ values */

/** Firestore Timestamp | Date | {seconds,nanoseconds} | ISO string | ms → ISO. */
function toIso(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof value === 'number') {
    const ms = value > 1e12 ? value : value * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (typeof value === 'object') {
    if (typeof value.toDate === 'function') {
      try {
        const d = value.toDate();
        return Number.isNaN(d.getTime()) ? null : d.toISOString();
      } catch {
        return null;
      }
    }
    if (typeof value.seconds === 'number') {
      const ms = value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1e6);
      const d = new Date(ms);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    }
    if (typeof value._seconds === 'number') {
      const d = new Date(value._seconds * 1000);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    }
  }
  return null;
}

/** First present value for a list of candidate field paths ("a.b" supported). */
function pick(obj, candidates) {
  for (const path of candidates) {
    const value = readPath(obj, path);
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function readPath(obj, path) {
  if (!obj || typeof obj !== 'object') return undefined;
  if (path in obj) return obj[path];
  let cursor = obj;
  for (const part of String(path).split('.')) {
    if (cursor === null || cursor === undefined || typeof cursor !== 'object') return undefined;
    cursor = cursor[part];
  }
  return cursor;
}

/** Amount as a finite number, or null. Accepts "K 120.00", "1,200.50", numbers. */
function toAmount(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? round2(value) : null;
  if (typeof value === 'object') {
    const nested = pick(value, ['amount', 'value', 'total']);
    return nested === undefined ? null : toAmount(nested);
  }
  const cleaned = String(value).replace(/[^0-9.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? round2(n) : null;
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function toText(value, max = 200) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return '';
  return String(value).trim().slice(0, max);
}

/** Stable content hash used to skip unchanged documents. */
function contentHash(value) {
  return crypto.createHash('sha256').update(stableStringify(value)).digest('hex').slice(0, 32);
}

function stableStringify(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

/* ------------------------------------------------------------------ privacy */

/** Mask an email for list views: a•••@domain.com */
function maskEmail(email) {
  const value = toText(email, 320);
  if (!value) return '';
  const at = value.indexOf('@');
  if (at < 1) return `${value.slice(0, 1)}•••`;
  const name = value.slice(0, at);
  return `${name.slice(0, 1)}${'•'.repeat(Math.max(2, Math.min(6, name.length - 1)))}@${value.slice(at + 1)}`;
}

/** Mask a phone number: keep at most the last two digits. */
function maskPhone(phone) {
  const value = toText(phone, 40);
  if (!value) return '';
  const digits = value.replace(/\D/g, '');
  if (digits.length <= 2) return '••';
  return `${'•'.repeat(Math.max(3, digits.length - 2))}${digits.slice(-2)}`;
}

/* ------------------------------------------------------------------ status */

const STATUS_GROUPS = {
  confirmed: [
    'approved', 'confirmed', 'complete', 'completed', 'paid', 'success', 'succeeded',
    'delivered', 'active', 'verified', 'settled', 'captured', 'released', 'online',
    'payment confirmed', 'delivered',
  ],
  pending: [
    'pending', 'submitted', 'under_review', 'under review', 'requested', 'processing',
    'in_progress', 'in progress', 'accepted', 'arriving_at_pickup', 'arrived_at_pickup',
    'parcel_collected', 'in_transit', 'placed', 'ready', 'shipped', 'out_for_delivery',
    'awaiting', 'scheduled', 'trial', 'past_due', 'past due', 'open', 'new',
    'payment submitted', 'order placed',
  ],
  refunded: ['refunded', 'refund', 'reversed', 'chargeback', 'partially_refunded'],
  cancelled: [
    'cancelled', 'canceled', 'rejected', 'failed', 'declined', 'expired', 'void',
    'suspended', 'banned', 'deactivated', 'removed', 'closed', 'inactive',
  ],
};

/**
 * Normalise any source status word into one of:
 * confirmed | pending | refunded | cancelled | unknown.
 * The original value is always retained separately in the stored record.
 */
function statusGroup(raw) {
  const value = toText(raw, 60).toLowerCase().replace(/[_-]+/g, ' ');
  if (!value) return 'unknown';
  for (const [group, words] of Object.entries(STATUS_GROUPS)) {
    if (words.some((w) => w.replace(/[_-]+/g, ' ') === value)) return group;
  }
  return 'unknown';
}

/** Human label for a raw status, e.g. "under_review" → "Under review". */
function statusLabel(raw) {
  const value = toText(raw, 60);
  if (!value) return 'Not recorded';
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^./, (c) => c.toUpperCase());
}

/* ------------------------------------------------------------ field aliases */

const FIELDS = {
  created: [
    'createdAt', 'created', 'created_at', 'createdOn', 'registeredAt', 'registeredOn',
    'signupAt', 'joinedAt', 'joinedOn', 'startDate', 'submittedAt', 'requestedAt',
    'paymentDate', 'paidAt', 'dateCreated', 'timestamp', 'date',
  ],
  updated: [
    'updatedAt', 'updated', 'updated_at', 'modifiedAt', 'modified', 'lastUpdated',
    'lastModified', 'lastSeenAt', 'lastActiveAt', 'reviewedAt', 'changedAt',
  ],
  amount: [
    'amount', 'total', 'totalAmount', 'grandTotal', 'price', 'fare', 'paidAmount',
    'value', 'orderTotal', 'invoiceTotal', 'sum', 'gross', 'netPrice', 'subtotal',
    'cost', 'charge', 'fee', 'income', 'revenue',
  ],
  commission: [
    'commission', 'commissionAmount', 'platformCommission', 'platformFee',
    'serviceFee', 'platformEarning', 'platformRevenue', 'listingFee',
    'advertisingFee', 'serviceCharge', 'pseCommission',
  ],
  status: ['status', 'paymentStatus', 'state', 'paymentState', 'verificationStatus', 'accountStatus'],
  method: ['method', 'paymentMethod', 'paymentChannel', 'channel', 'provider', 'momoProvider'],
  reference: [
    'ref', 'reference', 'transactionRef', 'transactionReference', 'transactionId',
    'paymentReference', 'paymentId', 'code', 'number', 'orderNumber', 'invoiceNumber',
    'receiptNumber', 'bookingRef', 'txnRef', 'externalId',
  ],
  name: [
    'displayName', 'fullName', 'name', 'username', 'businessName', 'companyName',
    'sellerName', 'buyerName', 'customerName', 'passengerName', 'driverName',
    'ownerName', 'contactName', 'title',
  ],
  email: ['email', 'emailAddress', 'contactEmail', 'billingEmail'],
  phone: ['phone', 'phoneNumber', 'mobile', 'mobileNumber', 'msisdn', 'contactPhone', 'telephone'],
  role: ['role', 'accountType', 'userType', 'kind', 'type'],
  currency: ['currency', 'currencyCode', 'money.currency'],
  payer: ['buyerId', 'passengerId', 'customerId', 'userId', 'payerId', 'clientId', 'accountId', 'ownerId'],
  payee: ['driverId', 'sellerId', 'businessId', 'creatorId', 'recipientId', 'beneficiaryId'],
  externalId: ['uid', 'userId', 'ownerId', 'id'],
  online: ['isOnline', 'online', 'presence.state', 'presence', 'available'],
  subscriptionPlan: ['plan', 'planName', 'tier', 'package', 'productName'],
  billingCycle: ['billingCycle', 'cycle', 'interval', 'intervalUnit', 'frequency'],
  renewal: ['nextBillingDate', 'renewsAt', 'renewalDate', 'currentPeriodEnd', 'expiresAt', 'endDate'],
  cancelled: ['cancelledAt', 'canceledAt', 'rejectedAt', 'suspendedAt'],
  quantity: ['quantity', 'units', 'requestCount', 'tokens', 'credits', 'messages', 'calls'],
};

/* ------------------------------------------------------------ canonical rows */

function sourceMeta(ctx, collection, doc) {
  return {
    sourceBusiness: ctx.slug,
    sourceBusinessName: ctx.name,
    sourceProject: ctx.projectId,
    sourceCollection: collection,
    sourcePath: `${collection}/${doc.id}`,
    sourceDocId: doc.id,
    sourceCreatedAt: toIso(pick(doc.data, FIELDS.created)),
    sourceUpdatedAt: toIso(pick(doc.data, FIELDS.updated)),
    syncedAt: ctx.syncedAt,
  };
}

/** A single monitored person/account. */
function buildUserRecord(ctx, collection, doc, options = {}) {
  const d = doc.data || {};
  const role = toText(options.role || pick(d, FIELDS.role), 40) || 'member';
  const rawStatus = pick(d, FIELDS.status);
  return {
    id: recordId(ctx.slug, collection, doc.id),
    ...sourceMeta(ctx, collection, doc),
    externalId: toText(pick(d, FIELDS.externalId), 120) || doc.id,
    displayName: toText(pick(d, FIELDS.name), 120),
    email: toText(pick(d, FIELDS.email), 320),
    phone: toText(pick(d, FIELDS.phone), 40),
    role,
    rawStatus: toText(rawStatus, 60),
    status: statusGroup(rawStatus),
    online: options.online === true,
    registeredAt: toIso(pick(d, FIELDS.created)) || ctx.syncedAt,
    lastActiveAt: toIso(pick(d, FIELDS.updated)) || toIso(pick(d, FIELDS.created)) || ctx.syncedAt,
    recordHash: contentHash({ d, role, syncedAt: undefined }),
  };
}

/** A money movement of any kind. */
function buildMoneyRecord(ctx, collection, doc, entity, moneyRole, revenuePolicy = 'commission') {
  const d = doc.data || {};
  const currency = toText(pick(d, FIELDS.currency), 8) || ctx.currency;
  const amount = toAmount(pick(d, FIELDS.amount));
  const commissionRaw = pick(d, FIELDS.commission);
  const commission = toAmount(commissionRaw);
  const rawStatus = pick(d, FIELDS.status);
  const group = statusGroup(rawStatus);
  const reference =
    toText(pick(d, FIELDS.reference), 120) ||
    toText(d.transactionReference, 120) ||
    toText(d.orderNumber, 120) ||
    doc.id;

  // Company revenue follows the business's own earning model:
  //   • commission policy — only a recorded commission/fee is revenue;
  //   • direct policy     — confirmed payments for the platform's own products
  //                         (subscriptions, verification, advertising, invoices,
  //                         and payments with no third-party payee) are revenue.
  // Pending, refunded and cancelled records are never revenue, and a gross
  // fare, order value or invoice total is never treated as company income.
  const payeeRef = toText(pick(d, FIELDS.payee), 120);
  const directEntities = new Set(['subscriptions', 'verifications', 'advertising', 'invoices']);
  const directPayment = entity === 'payments' && !payeeRef;
  let revenueAmount = 0;
  let revenueType = 'commission';
  if (group === 'confirmed' && moneyRole !== 'custody' && moneyRole !== 'cost') {
    if (commission !== null && commission > 0) {
      revenueAmount = commission;
      revenueType = 'commission';
    } else if (revenuePolicy === 'direct' && (directEntities.has(entity) || directPayment) && amount !== null && amount > 0) {
      revenueAmount = amount;
      revenueType = 'direct';
    }
  }
  const isCompanyRevenue = revenueAmount > 0;

  return {
    id: recordId(ctx.slug, collection, doc.id),
    ...sourceMeta(ctx, collection, doc),
    entity,
    moneyRole,
    transactionRef: reference,
    amount,
    commission,
    currency,
    rawStatus: toText(rawStatus, 60),
    status: group,
    method: toText(pick(d, FIELDS.method), 40),
    payerRef: toText(pick(d, FIELDS.payer), 120),
    payeeRef,
    description:
      toText(pick(d, ['description', 'note', 'narration', 'title', 'planName', 'purpose']), 240) ||
      `${entity} record`,
    occurredAt:
      toIso(pick(d, ['paidAt', 'paymentDate', 'completedAt', 'approvedAt', 'confirmedAt'])) ||
      toIso(pick(d, FIELDS.created)) ||
      ctx.syncedAt,
    revenueType,
    countsAsCompanyRevenue: isCompanyRevenue,
    companyRevenueAmount: isCompanyRevenue ? revenueAmount : 0,
    recordHash: contentHash({ d, entity, moneyRole }),
  };
}

/** A subscription / renewal / cancellation. */
function buildSubscriptionRecord(ctx, collection, doc) {
  const d = doc.data || {};
  const rawStatus = pick(d, FIELDS.status);
  return {
    id: recordId(ctx.slug, collection, doc.id),
    ...sourceMeta(ctx, collection, doc),
    subscriberRef: toText(pick(d, FIELDS.payer), 120),
    subscriberName: toText(pick(d, ['customerName', 'buyerName', 'userName', 'subscriberName', 'name']), 120),
    plan: toText(pick(d, FIELDS.subscriptionPlan), 120),
    amount: toAmount(pick(d, FIELDS.amount)),
    currency: toText(pick(d, FIELDS.currency), 8) || ctx.currency,
    billingCycle: toText(pick(d, FIELDS.billingCycle), 30),
    rawStatus: toText(rawStatus, 60),
    status: statusGroup(rawStatus),
    startedAt: toIso(pick(d, FIELDS.created)) || ctx.syncedAt,
    renewsAt: toIso(pick(d, FIELDS.renewal)),
    cancelledAt: toIso(pick(d, FIELDS.cancelled)),
    recordHash: contentHash(d),
  };
}

/** An operating-cost / usage record. */
function buildExpenseRecord(ctx, collection, doc, entity) {
  const d = doc.data || {};
  return {
    id: recordId(ctx.slug, collection, doc.id),
    ...sourceMeta(ctx, collection, doc),
    category: entity === 'usage' ? 'Usage' : 'Operating cost',
    description:
      toText(pick(d, ['description', 'note', 'narration', 'title', 'purpose']), 240) ||
      `${entity} record`,
    amount: toAmount(pick(d, [].concat(FIELDS.amount, ['unitCost', 'providerCost', 'totalCost']))),
    currency: toText(pick(d, FIELDS.currency), 8) || ctx.currency,
    quantity: toAmount(pick(d, FIELDS.quantity)),
    occurredAt: toIso(pick(d, FIELDS.created)) || ctx.syncedAt,
    recordHash: contentHash(d),
  };
}

/** An activity event (registration, order, ride, delivery, review, audit …). */
function buildActivityRecord(ctx, collection, doc, entity) {
  const d = doc.data || {};
  const label =
    toText(pick(d, ['action', 'event', 'eventType', 'activity', 'type']), 80) ||
    `${entity || collection} event`;
  return {
    id: recordId(ctx.slug, collection, doc.id),
    ...sourceMeta(ctx, collection, doc),
    entity: entity || 'other',
    event: label,
    summary:
      toText(pick(d, ['title', 'description', 'summary', 'message', 'subject', 'note']), 240) ||
      `${label} · ${collection}`,
    actorRef: toText(pick(d, FIELDS.payer), 120),
    amount: toAmount(pick(d, FIELDS.amount)),
    currency: toText(pick(d, FIELDS.currency), 8) || ctx.currency,
    occurredAt:
      toIso(pick(d, FIELDS.created)) || toIso(pick(d, ['occurredAt', 'timestamp', 'date'])) || ctx.syncedAt,
    recordHash: contentHash(d),
  };
}

/** A catalogue item (product, service, listing) — reported by count and label. */
function buildCatalogueRecord(ctx, collection, doc) {
  const d = doc.data || {};
  return {
    id: recordId(ctx.slug, collection, doc.id),
    ...sourceMeta(ctx, collection, doc),
    name: toText(pick(d, ['name', 'title', 'productName', 'serviceName']), 160),
    price: toAmount(pick(d, FIELDS.amount)),
    currency: toText(pick(d, FIELDS.currency), 8) || ctx.currency,
    category: toText(pick(d, ['category', 'categoryName', 'type']), 80),
    rawStatus: toText(pick(d, FIELDS.status), 60),
    status: statusGroup(pick(d, FIELDS.status)),
    recordHash: contentHash(d),
  };
}

/** Deterministic central id — the same source document always maps to one row. */
function recordId(slug, collection, docId) {
  return `${slug}__${collection}__${docId}`;
}

module.exports = {
  toIso,
  pick,
  toAmount,
  toText,
  round2,
  contentHash,
  maskEmail,
  maskPhone,
  statusGroup,
  statusLabel,
  FIELDS,
  buildUserRecord,
  buildMoneyRecord,
  buildSubscriptionRecord,
  buildExpenseRecord,
  buildActivityRecord,
  buildCatalogueRecord,
  recordId,
};
