// Firebase initialisation.
//
// The app supports two runtime modes:
//  1. FIREBASE MODE — when VITE_FIREBASE_* env vars are present in .env.local,
//     Authentication + Cloud Firestore are used as the backend.
//  2. LOCAL DEMO MODE — when no Firebase config is provided, data is kept in
//     the browser (localStorage) so the platform can be previewed end-to-end.
//     The UI always labels this mode clearly; production must use Firebase.
//
// See docs/FIREBASE_SETUP.md for how to connect a real Firebase project.

import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

const env = import.meta.env as Record<string, string | undefined>;

export const firebaseConfig: FirebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY ?? '',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: env.VITE_FIREBASE_PROJECT_ID ?? '',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET ?? '',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
  appId: env.VITE_FIREBASE_APP_ID ?? '',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId,
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

if (isFirebaseConfigured) {
  try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
  } catch (err) {
    // Never crash the public site because of a misconfigured backend.
    console.error('[PSE] Firebase initialisation failed, falling back to local mode.', err);
    app = null;
    auth = null;
    db = null;
  }
}

export function getFirebaseAuth(): Auth | null {
  return auth;
}

export function getFirestoreDb(): Firestore | null {
  return db;
}

/** Mask a secret-ish config value for display in the integrations screen. */
export function maskSecret(value: string): string {
  if (!value) return 'Not set';
  if (value.length <= 8) return '••••';
  return `${value.slice(0, 4)}••••••${value.slice(-4)}`;
}
