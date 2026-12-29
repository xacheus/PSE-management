import type {
  Announcement,
  Business,
  PlatformSettings,
  Service,
} from './types';
import { uid } from './format';

// ---------------------------------------------------------------------------
// Official starting portfolio.
// Financial collections (transactions, subscriptions, investments, customers)
// intentionally start EMPTY — the platform never presents invented figures as
// real business performance. Administrators add real records from the dashboard.
// ---------------------------------------------------------------------------

export const DEFAULT_SETTINGS: PlatformSettings = {
  platformName: 'PSE Businesses',
  tagline: 'Pilots Sales Enterprise',
  supportEmail: 'hello@psebusinesses.com',
  currency: 'ZMW',
};

const now = new Date().toISOString();

export function seedBusinesses(): Business[] {
  return [
    {
      id: uid(),
      name: 'Xacheus',
      slug: 'xacheus',
      sector: 'Social Networking',
      tagline: 'Places to connect, share and belong.',
      description:
        'Xacheus is the social networking platform in the PSE portfolio — built for communities, creators and everyday connection. Members can follow people and interests, share moments, join groups and take part in conversations that matter to them.',
      image: '/images/xacheus.jpg',
      status: 'active',
      features: [
        'Personal profiles and interest-based communities',
        'Posts, photos and short-form updates',
        'Groups and community events',
        'Messaging between members',
      ],
      sortOrder: 1,
      createdAt: now,
    },
    {
      id: uid(),
      name: 'SeedwelHub',
      slug: 'seedwelhub',
      sector: 'Online Marketplace',
      tagline: 'Where good products meet serious buyers.',
      description:
        'SeedwelHub is the PSE online marketplace that helps independent sellers reach customers and helps buyers shop with confidence. From storefronts to secure ordering, SeedwelHub brings commerce for ambitious small businesses onto one platform.',
      image: '/images/seedwelhub.jpg',
      status: 'active',
      features: [
        'Seller storefronts and product listings',
        'Searchable catalogue across categories',
        'Order management for sellers',
        'Customer reviews and ratings',
      ],
      sortOrder: 2,
      createdAt: now,
    },
    {
      id: uid(),
      name: 'CMT',
      slug: 'cmt',
      sector: 'Transportation & Delivery',
      tagline: 'Freight and parcels, moved reliably.',
      description:
        'CMT is the transportation and delivery arm of PSE Businesses. CMT moves goods for businesses and individuals — from single parcels to scheduled freight — with careful handling and dependable turnaround.',
      image: '/images/cmt.jpg',
      status: 'active',
      features: [
        'Parcel and goods delivery',
        'Scheduled business freight runs',
        'Careful loading and handling',
        'Delivery coordination support',
      ],
      sortOrder: 3,
      createdAt: now,
    },
    {
      id: uid(),
      name: 'AI Secretary',
      slug: 'ai-secretary',
      sector: 'Business Communication & Automation',
      tagline: 'An always-on secretary for modern businesses.',
      description:
        'AI Secretary is the PSE business communication and automation service. It helps companies answer customers faster, organise enquiries and automate routine office communication — so teams spend their time on real work.',
      image: '/images/ai-secretary.jpg',
      status: 'active',
      features: [
        'Automated customer responses, day and night',
        'Enquiry triage and follow-up reminders',
        'Appointment and message handling',
        'Works alongside your existing tools',
      ],
      sortOrder: 4,
      createdAt: now,
    },
  ];
}

export function seedServices(businesses: Business[]): Service[] {
  const bySlug = (slug: string) => businesses.find((b) => b.slug === slug)?.id ?? '';
  const rows: Array<[string, string, string, string]> = [
    // [business slug, name, description, price label]
    ['xacheus', 'Community membership', 'Full access to Xacheus profiles, communities, groups and events.', 'From membership plans'],
    ['xacheus', 'Creator & community pages', 'Verified-style presence for creators, clubs and organisations on Xacheus.', 'On application'],
    ['seedwelhub', 'Seller onboarding', 'Set up a SeedwelHub storefront, list products and start receiving orders.', 'Commission based'],
    ['seedwelhub', 'Featured listings', 'Promote products to more buyers across the marketplace catalogue.', 'Per campaign'],
    ['cmt', 'Parcel delivery', 'Door-to-door parcel delivery for businesses and individuals.', 'Quoted per parcel'],
    ['cmt', 'Scheduled freight', 'Regular freight runs for stock, equipment and bulk goods.', 'Quoted per route'],
    ['ai-secretary', 'AI reception & chat', 'An AI secretary that answers enquiries and captures leads around the clock.', 'Monthly plans'],
    ['ai-secretary', 'Workflow automation setup', 'We configure AI Secretary around your business processes and channels.', 'Per setup'],
  ];
  return rows.map(([slug, name, description, priceLabel]) => ({
    id: uid(),
    businessId: bySlug(slug),
    name,
    description,
    priceLabel,
    status: 'active' as const,
    createdAt: now,
  }));
}

export function seedAnnouncements(): Announcement[] {
  return [
    {
      id: uid(),
      title: 'Welcome to PSE Businesses',
      body: 'Pilots Sales Enterprise now runs one central home for all of our online businesses — Xacheus, SeedwelHub, CMT and AI Secretary. Explore the portfolio, meet the services, and watch this space for announcements from every business under the PSE roof.',
      category: 'Platform',
      published: true,
      pinned: true,
      createdAt: now,
    },
  ];
}
