/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;

  // AI Secretary — public/client variables only. The provider API key is a
  // server-only secret (`AI_SECRETARY_API_KEY`, no VITE_ prefix) and must
  // never be declared here. See src/lib/aiSecretary.ts.
  readonly VITE_AI_SECRETARY_ENABLED?: string;
  readonly VITE_AI_SECRETARY_ENDPOINT_URL?: string;
  readonly VITE_AI_SECRETARY_MODEL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
