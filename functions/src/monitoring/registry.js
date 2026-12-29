/**
 * PSE Businesses — connected business registry.
 *
 * Server-side only. Describes each connected business, its source project and
 * the collections that PSE is permitted to read. Everything here is a READ
 * mapping: the monitoring engine never writes to a source project.
 *
 * The mappings below were taken from each platform's own source code and
 * security rules (collection names and field names), not guessed:
 *
 *   CMT          xacheus/CMT          firestore.rules + src/lib/trips.js
 *   SeedwelHub   xacheus/seedwelhub   src/utils/constants.js + services/*
 *   Xacheus      xacheus.com          collections are discovered at sync time
 *   AI Secretary ai-assistant-platform-e...  collections are discovered at sync time
 *
 * Where a collection is listed explicitly PSE maps it to a canonical entity.
 * Everything else that exists in the source is still discovered, counted and
 * listed under database monitoring — it is simply reported as an unmapped
 * data category rather than being forced into a shape it does not have.
 */

/** Canonical entities the reporting layer understands. */
const ENTITIES = {
  USERS: 'users',
  PRESENCE: 'presence',
  PAYMENTS: 'payments',
  ORDERS: 'orders',
  RIDES: 'rides',
  DELIVERIES: 'deliveries',
  SUBSCRIPTIONS: 'subscriptions',
  WALLETS: 'wallets',
  WALLET_MOVEMENTS: 'walletMovements',
  WITHDRAWALS: 'withdrawals',
  PAYOUTS: 'payouts',
  REFUNDS: 'refunds',
  PROMOTIONS: 'promotions',
  VERIFICATIONS: 'verifications',
  ADVERTISING: 'advertising',
  INVOICES: 'invoices',
  USAGE: 'usage',
  EXPENSES: 'expenses',
  ACTIVITY: 'activity',
  CATALOGUE: 'catalogue',
};

/**
 * Money roles decide how a record is counted.
 *  - companyRevenue : money earned by the business itself (commissions, fees,
 *                     confirmed sales of the business's own subscriptions).
 *  - grossVolume    : money that flowed through the platform (order totals,
 *                     ride fares, invoices). Never treated as company revenue
 *                     unless an explicit commission field exists.
 *  - custody        : other people's money — wallets, seller payouts, driver or
 *                     creator earnings. Never revenue.
 *  - cost           : operating cost.
 */
const MONEY_ROLE = {
  COMPANY_REVENUE: 'companyRevenue',
  GROSS_VOLUME: 'grossVolume',
  CUSTODY: 'custody',
  COST: 'cost',
};

const BUSINESSES = [
  {
    slug: 'cmt',
    name: 'CMT Chama Mobility Transport',
    shortName: 'CMT',
    sector: 'Mobility, rides and deliveries',
    website: 'https://cmt-psi-nine.vercel.app/',
    projectId: 'cmt-97eeb',
    credentialEnv: 'PSE_CMT_SERVICE_ACCOUNT_KEY',
    currency: 'ZMW',
    /**
     * CMT earns a recorded commission on each completed ride/delivery. The
     * fare itself belongs to the driver, so gross fares are platform volume,
     * never CMT revenue.
     */
    revenuePolicy: 'commission',
    /** Source collections confirmed in xacheus/CMT. */
    collections: {
      users: { entity: ENTITIES.USERS, role: 'passenger' },
      drivers: { entity: ENTITIES.USERS, role: 'driver' },
      bookings: { entity: ENTITIES.RIDES },
      deliveries: { entity: ENTITIES.DELIVERIES },
      payments: { entity: ENTITIES.PAYMENTS },
      withdrawals: { entity: ENTITIES.WITHDRAWALS },
      wallets: { entity: ENTITIES.WALLETS },
      wallet_transactions: { entity: ENTITIES.WALLET_MOVEMENTS },
      driver_locations: { entity: ENTITIES.PRESENCE },
      audit_logs: { entity: ENTITIES.ACTIVITY },
      notifications: { entity: ENTITIES.ACTIVITY },
      support_tickets: { entity: ENTITIES.ACTIVITY },
      complaints: { entity: ENTITIES.ACTIVITY },
      ratings: { entity: ENTITIES.ACTIVITY },
      vehicles: { entity: ENTITIES.ACTIVITY },
    },
    /** Timestamp fields, in preference order, used for incremental sync. */
    timeFields: ['updatedAt', 'createdAt'],
    labels: {
      users: 'Passengers and account holders',
      drivers: 'Drivers',
      bookings: 'Ride bookings',
      deliveries: 'Deliveries',
      payments: 'Payment records',
      withdrawals: 'Driver withdrawals',
      wallets: 'Customer wallets',
      wallet_transactions: 'Wallet movements',
      driver_locations: 'Live driver presence',
    },
    presence: { collection: 'driver_locations', field: 'isOnline', freshWithinMinutes: 10 },
  },
  {
    slug: 'xacheus',
    name: 'Xacheus Social Platform',
    shortName: 'Xacheus',
    sector: 'Social platform, creators and marketplace',
    website: 'https://xacheus.com/',
    projectId: 'xacheus-7c98b',
    credentialEnv: 'PSE_XACHEUS_SERVICE_ACCOUNT_KEY',
    currency: 'ZMW',
    /**
     * Xacheus sells subscriptions, verification and advertising directly, so
     * confirmed payments for those products are company revenue. Creator
     * earnings, wallets and withdrawals are always custody.
     */
    revenuePolicy: 'direct',
    /**
     * Xacheus does not publish its schema. The engine discovers every
     * collection in the project at sync time and classifies it by the naming
     * conventions below; the reporting layer shows the real collections,
     * document counts and latest records.
     */
    collections: {},
    hints: {
      users: ['users', 'profiles', 'creators', 'businessAccounts'],
      subscriptions: ['subscriptions', 'plans', 'memberships'],
      verifications: ['verificationRequests', 'verifications', 'verificationPayments', 'blueBadges'],
      advertising: ['adverts', 'advertising', 'adCampaigns', 'ads', 'promotions', 'promotionsRequests'],
      payments: ['payments', 'transactions', 'paymentRecords', 'walletTransactions', 'topUps'],
      withdrawals: ['withdrawals', 'payoutRequests', 'creatorWithdrawals'],
      payouts: ['payouts', 'settlements'],
      wallets: ['wallets', 'balances', 'creatorEarnings'],
      activity: ['auditLogs', 'posts', 'stories', 'circles', 'opportunities'],
      catalogue: ['marketplaceListings', 'listings', 'products', 'services'],
    },
    timeFields: ['updatedAt', 'createdAt'],
    presence: null,
  },
  {
    slug: 'seedwelhub',
    name: 'SeedwelHub Marketplace',
    shortName: 'SeedwelHub',
    sector: 'Multi-vendor marketplace',
    website: 'https://seedwelhub.vercel.app/',
    projectId: 'phiko-trading',
    credentialEnv: 'PSE_SEEDWELHUB_SERVICE_ACCOUNT_KEY',
    currency: 'ZMW',
    /**
     * SeedwelHub marketplace sales belong to sellers. Only a recorded platform
     * commission, listing fee or subscription is SeedwelHub revenue.
     */
    revenuePolicy: 'commission',
    /** Source collections confirmed in xacheus/seedwelhub (COLLECTIONS). */
    collections: {
      users: { entity: ENTITIES.USERS },
      businesses: { entity: ENTITIES.USERS, role: 'seller' },
      customers: { entity: ENTITIES.USERS, role: 'buyer' },
      products: { entity: ENTITIES.CATALOGUE },
      services: { entity: ENTITIES.CATALOGUE },
      orders: { entity: ENTITIES.ORDERS },
      orderItems: { entity: ENTITIES.ACTIVITY },
      payments: { entity: ENTITIES.PAYMENTS },
      paymentProofs: { entity: ENTITIES.PAYMENTS, proofOnly: true },
      paymentDisputes: { entity: ENTITIES.REFUNDS },
      invoices: { entity: ENTITIES.INVOICES },
      receipts: { entity: ENTITIES.PAYMENTS, proofOnly: true },
      subscriptions: { entity: ENTITIES.SUBSCRIPTIONS },
      promotions: { entity: ENTITIES.PROMOTIONS },
      promoBanners: { entity: ENTITIES.PROMOTIONS },
      reviews: { entity: ENTITIES.ACTIVITY },
      supportTickets: { entity: ENTITIES.ACTIVITY },
      auditLogs: { entity: ENTITIES.ACTIVITY },
      adminActions: { entity: ENTITIES.ACTIVITY },
      categories: { entity: ENTITIES.CATALOGUE },
    },
    timeFields: ['updatedAt', 'createdAt'],
    labels: {
      users: 'Buyers and sellers',
      businesses: 'Seller businesses',
      customers: 'Customers',
      products: 'Products',
      services: 'Services',
      orders: 'Orders',
      payments: 'Payment records',
      paymentProofs: 'Payment proofs',
      invoices: 'Invoices',
      subscriptions: 'Subscriptions',
      promotions: 'Promotions',
      paymentDisputes: 'Payment disputes',
    },
    presence: null,
  },
  {
    slug: 'ai-secretary',
    name: 'AI Secretary',
    shortName: 'AI Secretary',
    sector: 'Business communication and automation',
    website: 'https://ai-assistant-platform-eta.vercel.app/',
    projectId: 'pilot-sales-distribution',
    credentialEnv: 'PSE_AI_SECRETARY_SERVICE_ACCOUNT_KEY',
    currency: 'USD',
    /** AI Secretary sells its subscriptions directly. */
    revenuePolicy: 'direct',
    /** Collections discovered at sync time (no published schema). */
    collections: {},
    hints: {
      users: ['customers', 'users', 'clients', 'accounts'],
      subscriptions: ['subscriptions', 'plans', 'renewals'],
      invoices: ['invoices', 'billing', 'charges', 'receipts'],
      payments: ['payments', 'transactions', 'paymentRecords', 'confirmedPayments'],
      usage: ['usage', 'usageRecords', 'requests', 'messages', 'calls'],
      expenses: ['costs', 'expenses', 'providerCosts', 'operatingCosts'],
      activity: ['activities', 'events', 'auditLogs', 'cancellations'],
    },
    timeFields: ['updatedAt', 'createdAt'],
    presence: null,
  },
];

const BUSINESS_BY_SLUG = Object.fromEntries(BUSINESSES.map((b) => [b.slug, b]));

/** Collections PSE reads but never treats as financial data. */
const NON_FINANCIAL_ENTITIES = new Set([
  ENTITIES.USERS,
  ENTITIES.PRESENCE,
  ENTITIES.ACTIVITY,
  ENTITIES.CATALOGUE,
  ENTITIES.USAGE,
]);

/** Money role for a canonical entity. */
function moneyRoleFor(entity, collection, hints = {}) {
  switch (entity) {
    case ENTITIES.PAYMENTS:
      return MONEY_ROLE.GROSS_VOLUME;
    case ENTITIES.ORDERS:
    case ENTITIES.RIDES:
    case ENTITIES.DELIVERIES:
    case ENTITIES.INVOICES:
    case ENTITIES.SUBSCRIPTIONS:
    case ENTITIES.VERIFICATIONS:
    case ENTITIES.ADVERTISING:
    case ENTITIES.PROMOTIONS:
      return MONEY_ROLE.GROSS_VOLUME;
    case ENTITIES.REFUNDS:
      return MONEY_ROLE.GROSS_VOLUME;
    case ENTITIES.WITHDRAWALS:
      return MONEY_ROLE.CUSTODY;
    case ENTITIES.PAYOUTS:
      return MONEY_ROLE.CUSTODY;
    case ENTITIES.WALLETS:
    case ENTITIES.WALLET_MOVEMENTS:
      return MONEY_ROLE.CUSTODY;
    case ENTITIES.EXPENSES:
      return MONEY_ROLE.COST;
    default:
      return hints.role || null;
  }
}

/** Classify a discovered collection name using hints and naming patterns. */
function classifyCollection(name, hints = {}) {
  if (typeof name !== 'string' || !name) return null;
  for (const [entity, names] of Object.entries(hints)) {
    if (names.includes(name)) return entity;
  }
  const n = name.toLowerCase();
  if (/^(users?|profiles?|accounts?|members?|customers?|creators?)$/.test(n)) return ENTITIES.USERS;
  if (/(presence|online|locations?)$/.test(n)) return ENTITIES.PRESENCE;
  if (/subscription|membership|plan/.test(n)) return ENTITIES.SUBSCRIPTIONS;
  if (/verification|kyc/.test(n)) return ENTITIES.VERIFICATIONS;
  if (/advert|ads?$|campaign/.test(n)) return ENTITIES.ADVERTISING;
  if (/promotion|promo/.test(n)) return ENTITIES.PROMOTIONS;
  if (/withdraw/.test(n)) return ENTITIES.WITHDRAWALS;
  if (/payout|settlement/.test(n)) return ENTITIES.PAYOUTS;
  if (/refund|dispute|chargeback/.test(n)) return ENTITIES.REFUNDS;
  if (/wallet|balance|earning/.test(n)) return ENTITIES.WALLETS;
  if (/invoice|billing/.test(n)) return ENTITIES.INVOICES;
  if (/payment|transaction|receipt|topup/.test(n)) return ENTITIES.PAYMENTS;
  if (/order/.test(n)) return ENTITIES.ORDERS;
  if (/booking|ride|trip/.test(n)) return ENTITIES.RIDES;
  if (/deliver/.test(n)) return ENTITIES.DELIVERIES;
  if (/usage|request|message|call/.test(n)) return ENTITIES.USAGE;
  if (/cost|expense/.test(n)) return ENTITIES.EXPENSES;
  if (/product|service|listing|categor|catalog/.test(n)) return ENTITIES.CATALOGUE;
  if (/audit|activit|event|log|notification/.test(n)) return ENTITIES.ACTIVITY;
  return null;
}

/** Entities whose confirmed payment is company revenue under a direct policy. */
const DIRECT_REVENUE_ENTITIES = new Set([
  ENTITIES.SUBSCRIPTIONS,
  ENTITIES.VERIFICATIONS,
  ENTITIES.ADVERTISING,
  ENTITIES.INVOICES,
]);

module.exports = {
  DIRECT_REVENUE_ENTITIES,
  ENTITIES,
  MONEY_ROLE,
  BUSINESSES,
  BUSINESS_BY_SLUG,
  NON_FINANCIAL_ENTITIES,
  moneyRoleFor,
  classifyCollection,
};
