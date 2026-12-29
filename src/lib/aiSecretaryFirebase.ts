// AI Secretary — dedicated Firebase app (browser).
//
// AI Secretary runs on its own Firebase project (web app config in
// aiSecretary.ts → `aiSecretaryConfig.firebase`, sourced from
// VITE_AI_SECRETARY_FIREBASE_* with fallback to VITE_FIREBASE_*).
// This module initialises that project as a NAMED app ("ai-secretary")
// so it never collides with the main PSE app (default app in firebase.ts),
// and enables Google Analytics when a measurementId is present — the
// equivalent of the standard Firebase web snippet:
//
//   const app = initializeApp(firebaseConfig);
//   const analytics = getAnalytics(app);
//
// Firebase web config values are public project identifiers, not secrets.
// Real security comes from Authentication + Firestore Security Rules.
// The AI provider API key is a separate server-only secret and is never
// read here. See docs/AI_SECRETARY_SETUP.md.

import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAnalytics, logEvent, type Analytics } from 'firebase/analytics';
import { aiSecretaryConfig, isAiSecretaryFirebaseConfigured } from './aiSecretary';

export const AI_SECRETARY_FIREBASE_APP_NAME = 'ai-secretary';

let aiSecretaryApp: FirebaseApp | null = null;
let aiSecretaryAnalytics: Analytics | null = null;

if (isAiSecretaryFirebaseConfigured) {
  try {
    const existing = getApps().find((a) => a.name === AI_SECRETARY_FIREBASE_APP_NAME);
    aiSecretaryApp = existing ?? initializeApp(aiSecretaryConfig.firebase, AI_SECRETARY_FIREBASE_APP_NAME);
    if (aiSecretaryConfig.firebase.measurementId && typeof window !== 'undefined') {
      try {
        aiSecretaryAnalytics = getAnalytics(aiSecretaryApp);
      } catch {
        aiSecretaryAnalytics = null;
      }
    }
  } catch (err) {
    console.error('[AI Secretary] Firebase initialisation failed; AI Secretary Firebase features disabled.', err);
    aiSecretaryApp = null;
    aiSecretaryAnalytics = null;
  }
}

/** The dedicated AI Secretary Firebase app, or null when not configured. */
export function getAiSecretaryFirebaseApp(): FirebaseApp | null {
  return aiSecretaryApp;
}

/** AI Secretary's Analytics instance, or null when not configured/supported. */
export function getAiSecretaryAnalytics(): Analytics | null {
  return aiSecretaryAnalytics;
}

/** True when the AI Secretary Firebase app initialised successfully. */
export function isAiSecretaryFirebaseReady(): boolean {
  return Boolean(aiSecretaryApp);
}

/**
 * Log an Analytics event for AI Secretary (no-op when Analytics is
 * unavailable). Event names/params must not contain personal data.
 */
export function logAiSecretaryEvent(name: string, params?: Record<string, unknown>): void {
  if (!aiSecretaryAnalytics) return;
  try {
    logEvent(aiSecretaryAnalytics, name, params);
  } catch {
    /* Analytics must never break the UI. */
  }
}
