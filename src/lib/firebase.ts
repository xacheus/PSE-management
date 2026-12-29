// Firebase is the only authentication and database backend.
// Missing or invalid configuration disables backend features. The application
// never creates browser-only accounts or stores management records locally.
// See docs/FIREBASE_SETUP.md for the connection and deployment requirements.

import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getAnalytics, type Analytics } from 'firebase/analytics';

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  /** Optional Google Analytics measurement ID (e.g. "G-XXXXXXXXXX"). */
  measurementId: string;
}

const env = import.meta.env as Record<string, string | undefined>;

export const firebaseConfig: FirebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY ?? '',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: env.VITE_FIREBASE_PROJECT_ID ?? '',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET ?? '',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
  appId: env.VITE_FIREBASE_APP_ID ?? '',
  measurementId: (env.VITE_FIREBASE_MEASUREMENT_ID ?? '').trim(),
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId,
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let analytics: Analytics | null = null;

if (isFirebaseConfigured) {
  try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
    // Analytics is optional and browser-only: only initialise when a
    // measurementId is present, and never let it break the core backend.
    if (firebaseConfig.measurementId && typeof window !== 'undefined') {
      try {
        analytics = getAnalytics(app);
      } catch {
        analytics = null;
      }
    }
  } catch (err) {
    // Keep backend features unavailable if initialisation fails.
    console.error('[PSE] Firebase initialisation failed, falling back to local mode.', err);
    app = null;
    auth = null;
    db = null;
    analytics = null;
  }
}

export function getFirebaseAuth(): Auth | null {
  return auth;
}

export function getFirestoreDb(): Firestore | null {
  return db;
}

export function getFirebaseAnalytics(): Analytics | null {
  return analytics;
}

/** Mask a secret-ish config value for display in the integrations screen. */
export function maskSecret(value: string): string {
  if (!value) return 'Not set';
  if (value.length <= 8) return '••••';
  return `${value.slice(0, 4)}••••••${value.slice(-4)}`;
}
