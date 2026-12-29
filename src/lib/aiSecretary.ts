// AI Secretary — browser (client) configuration.
//
// AI Secretary is one of the PSE portfolio businesses (Business Communication
// & Automation). Its settings are split into two tiers, mirroring the Firebase
// variables in firebase.ts:
//
//   • PUBLIC — the `VITE_AI_SECRETARY_*` variables read here. Vite embeds them
//     in the browser bundle at build time, so they must never hold secrets.
//     They only control whether the feature is switched on in the UI and
//     which (public) endpoint the browser calls.
//   • SERVER-ONLY — `AI_SECRETARY_*` variables (no `VITE_` prefix) read by the
//     Cloud Functions in functions/index.js, e.g. the provider API key
//     (`AI_SECRETARY_API_KEY`). Those never reach the browser. See
//     functions/.env.example and docs/AI_SECRETARY_SETUP.md.
//
// Both tiers default to OFF / unset, so AI Secretary stays disabled until an
// administrator explicitly configures it — exactly like Firebase: missing
// values disable the feature instead of falling back to anything invented.

export interface AiSecretaryConfig {
  /** Master switch for the browser UI (`VITE_AI_SECRETARY_ENABLED`). */
  enabled: boolean;
  /**
   * Public HTTPS endpoint the browser calls (e.g. the deployed
   * `aiSecretaryChat` Cloud Function URL). Empty means "server default /
   * not configured". Never put a provider API key in this URL.
   */
  endpointUrl: string;
  /**
   * Optional model identifier sent to the endpoint, e.g. "gpt-4o-mini".
   * Empty means "use the server-side `AI_SECRETARY_MODEL` default".
   * A model name is not a secret, so it is safe to set from the browser.
   */
  model: string;
}

export type AiSecretaryStatus = 'disabled' | 'missing-endpoint' | 'configured';

const env = import.meta.env as Record<string, string | undefined>;

/** Parse "true" / "1" / "yes" / "on" (case-insensitive); everything else is false. */
export function parseEnvBoolean(value: string | undefined): boolean {
  if (!value) return false;
  return ['true', '1', 'yes', 'on'].includes(value.trim().toLowerCase());
}

/** Trim whitespace and any trailing slashes so URLs join cleanly. */
function normalizeUrl(value: string | undefined): string {
  return (value ?? '').trim().replace(/\/+$/, '');
}

export const aiSecretaryConfig: AiSecretaryConfig = {
  enabled: parseEnvBoolean(env.VITE_AI_SECRETARY_ENABLED),
  endpointUrl: normalizeUrl(env.VITE_AI_SECRETARY_ENDPOINT_URL),
  model: (env.VITE_AI_SECRETARY_MODEL ?? '').trim(),
};

/** True when the browser has everything it needs to reach AI Secretary. */
export const isAiSecretaryConfigured: boolean = aiSecretaryConfig.enabled && Boolean(aiSecretaryConfig.endpointUrl);

/**
 * Human-readable configuration state, shared by the Integrations and
 * Monitoring dashboard screens so both always agree:
 *  • "disabled"         — VITE_AI_SECRETARY_ENABLED is not "true"
 *  • "missing-endpoint" — enabled, but no endpoint URL is set in this build
 *  • "configured"       — enabled and an endpoint URL is present
 */
export function getAiSecretaryStatus(config: AiSecretaryConfig = aiSecretaryConfig): AiSecretaryStatus {
  if (!config.enabled) return 'disabled';
  if (!config.endpointUrl) return 'missing-endpoint';
  return 'configured';
}
