// PSE Businesses — shared domain types
// Firestore collections mirror these names exactly:
// businesses, services, transactions, subscriptions, investments,
// customers, announcements, messages, notifications, auditLogs, users, settings

export type Role = 'user' | 'admin';

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  suspended?: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface Business {
  id: string;
  name: string;
  slug: string;
  sector: string;
  tagline: string;
  description: string;
  image: string;
  status: 'active' | 'coming-soon' | 'paused';
  website?: string;
  email?: string;
  features: string[];
  sortOrder: number;
  createdAt: string;
}

export interface Service {
  id: string;
  businessId: string;
  name: string;
  description: string;
  priceLabel: string;
  status: 'active' | 'draft';
  createdAt: string;
}

export type TransactionType = 'revenue' | 'expense';

export interface Transaction {
  id: string;
  businessId: string;
  type: TransactionType;
  category: string;
  description: string;
  amount: number;
  date: string; // YYYY-MM-DD
  paymentMethod: string;
  reference?: string;
  createdAt: string;
}

export type SubscriptionStatus = 'active' | 'trial' | 'past-due' | 'cancelled';

export interface Subscription {
  id: string;
  customerName: string;
  businessId: string;
  plan: string;
  amount: number;
  billingCycle: 'monthly' | 'yearly' | 'one-off';
  status: SubscriptionStatus;
  startDate: string;
  nextBillingDate?: string;
  createdAt: string;
}

export type InvestmentStatus = 'pending' | 'confirmed' | 'returned';

export interface Investment {
  id: string;
  businessId: string;
  investorName: string;
  amount: number;
  type: string;
  status: InvestmentStatus;
  date: string;
  notes?: string;
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone?: string;
  businessId?: string;
  type: 'individual' | 'business';
  status: 'active' | 'inactive';
  joinedAt: string;
  notes?: string;
  createdAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  category: string;
  published: boolean;
  pinned: boolean;
  createdAt: string;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  kind: string;
  read: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorEmail: string;
  action: string;
  target: string;
  details?: string;
  createdAt: string;
}

export interface PlatformSettings {
  platformName: string;
  tagline: string;
  supportEmail: string;
  currency: string;
}

export type CollectionName =
  | 'businesses'
  | 'services'
  | 'transactions'
  | 'subscriptions'
  | 'investments'
  | 'customers'
  | 'announcements'
  | 'messages'
  | 'notifications'
  | 'auditLogs'
  | 'users';

// Loose record used by the generic repository helpers.
export type DocRecord = Record<string, unknown> & { id: string };
