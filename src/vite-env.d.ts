/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_FIREBASE_MEASUREMENT_ID?: string;
  // Optional region the callable Cloud Functions are deployed to. Defaults
  // to 'us-central1' (see FUNCTIONS_REGION in src/lib/firebase.ts). Only set
  // this when the functions are intentionally deployed elsewhere — the
  // client and server regions must always match.
  readonly VITE_FIREBASE_FUNCTIONS_REGION?: string;

  // AI Secretary — public/client variables only. The provider API key is a
  // server-only secret (`AI_SECRETARY_API_KEY`, no VITE_ prefix) and must
  // never be declared here. See src/lib/aiSecretary.ts.
  readonly VITE_AI_SECRETARY_ENABLED?: string;
  readonly VITE_AI_SECRETARY_ENDPOINT_URL?: string;
  readonly VITE_AI_SECRETARY_MODEL?: string;

  // AI Secretary — dedicated Firebase project web config (public project
  // identifiers, not secrets). When empty, AI Secretary falls back to the
  // main VITE_FIREBASE_* values above. See src/lib/aiSecretaryFirebase.ts.
  readonly VITE_AI_SECRETARY_FIREBASE_API_KEY?: string;
  readonly VITE_AI_SECRETARY_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_AI_SECRETARY_FIREBASE_PROJECT_ID?: string;
  readonly VITE_AI_SECRETARY_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_AI_SECRETARY_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_AI_SECRETARY_FIREBASE_APP_ID?: string;
  readonly VITE_AI_SECRETARY_FIREBASE_MEASUREMENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
