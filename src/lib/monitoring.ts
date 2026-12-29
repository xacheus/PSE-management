// Business monitoring — service-account configuration (names only).
//
// Each PSE business can have its own dedicated, least-privilege service
// account that the monitoring backend uses to read that business's health
// (e.g. Cloud Monitoring) without holding owner/editor credentials. The
// account's JSON key lives ONLY in the server-side functions environment
// (functions/.env or Secret Manager) under a PSE_<BUSINESS>_SERVICE_ACCOUNT_KEY
// variable — see functions/.env.example and docs/MONITORING_SETUP.md.
//
// ⚠ These keys are full credentials. They must never be copied into the
// repo-root .env.local / .env.example, never prefixed with VITE_ (Vite would
// ship them to every browser), and never committed. This module therefore
// contains only the public variable *names* and the status shape returned by
// the admin-only `businessMonitoringStatus` Cloud Function — never key material.

export interface BusinessServiceAccountStatus {
  /** Portfolio slug, e.g. "seedwelhub". */
  business: string;
  /** Server-side env var that holds the key, e.g. "PSE_SEEDWELHUB_SERVICE_ACCOUNT_KEY". */
  envVar: string;
  /** True when the variable is set (non-empty) on the server. */
  configured: boolean;
  /** True when the value parses as a service-account JSON key (raw or base64). */
  validFormat: boolean;
}

export interface BusinessServiceAccount {
  slug: string;
  label: string;
  envVar: string;
}

/** The PSE portfolio businesses that can each have a monitoring service account. */
export const BUSINESS_SERVICE_ACCOUNTS: BusinessServiceAccount[] = [
  { slug: 'xacheus', label: 'Xacheus', envVar: 'PSE_XACHEUS_SERVICE_ACCOUNT_KEY' },
  { slug: 'seedwelhub', label: 'SeedwelHub', envVar: 'PSE_SEEDWELHUB_SERVICE_ACCOUNT_KEY' },
  { slug: 'cmt', label: 'CMT', envVar: 'PSE_CMT_SERVICE_ACCOUNT_KEY' },
  { slug: 'ai-secretary', label: 'AI Secretary', envVar: 'PSE_AI_SECRETARY_SERVICE_ACCOUNT_KEY' },
];
