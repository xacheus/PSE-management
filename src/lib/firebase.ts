// Firebase is the only authentication and database backend.
// Missing or invalid configuration disables backend features. The application
// never creates browser-only accounts or stores management records locally.
// See docs/FIREBASE_SETUP.md for the connection and deployment requirements.
//
// PERFORMANCE: the Firebase SDK (≈120 KB gzipped) is loaded lazily via dynamic
// import() inside getFirebase(). This keeps it out of the initial bundle for
// public visitors and off the critical path for first paint — Firebase is only
// fetched once the app knows a backend is configured and actually needs it.
//
// We import only the named functions the app uses (not the whole module
// namespaces) so Rollup can tree-shake the SDK down to its used surface.

import type { FirebaseApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import type { Analytics } from 'firebase/analytics';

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

/**
 * Region every callable Cloud Function is deployed to and called from.
 * The functions pin the same region server-side ('us-central1' in
 * functions/index.js and functions/src/monitoring/api.js). If the two ever
 * disagree, the browser calls a region where no function exists and gets a
 * 404 — surfaced as "Business monitoring could not be reached". Override
 * with VITE_FIREBASE_FUNCTIONS_REGION only when the functions are deployed
 * to a different region, and redeploy the functions to match.
 */
export const FUNCTIONS_REGION = (env.VITE_FIREBASE_FUNCTIONS_REGION || '').trim() || 'us-central1';

/** Synchronous — only reads build-time env, no SDK import. Safe to call anytime. */
export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId,
);

/** Firestore functions the app actually uses (kept minimal for tree-shaking). */
export interface FsApi {
  addDoc: typeof import('firebase/firestore').addDoc;
  collection: typeof import('firebase/firestore').collection;
  deleteDoc: typeof import('firebase/firestore').deleteDoc;
  doc: typeof import('firebase/firestore').doc;
  getDoc: typeof import('firebase/firestore').getDoc;
  getDocs: typeof import('firebase/firestore').getDocs;
  limit: typeof import('firebase/firestore').limit;
  onSnapshot: typeof import('firebase/firestore').onSnapshot;
  orderBy: typeof import('firebase/firestore').orderBy;
  where: typeof import('firebase/firestore').where;
  query: typeof import('firebase/firestore').query;
  setDoc: typeof import('firebase/firestore').setDoc;
  updateDoc: typeof import('firebase/firestore').updateDoc;
}

/** Auth functions the app actually uses. */
export interface AuthApi {
  createUserWithEmailAndPassword: typeof import('firebase/auth').createUserWithEmailAndPassword;
  onAuthStateChanged: typeof import('firebase/auth').onAuthStateChanged;
  signInWithEmailAndPassword: typeof import('firebase/auth').signInWithEmailAndPassword;
  signOut: typeof import('firebase/auth').signOut;
  updatePassword: typeof import('firebase/auth').updatePassword;
  updateProfile: typeof import('firebase/auth').updateProfile;
}

/** Functions API used for the secure role-change callable. */
export interface FunctionsApi {
  getFunctions: typeof import('firebase/functions').getFunctions;
  httpsCallable: typeof import('firebase/functions').httpsCallable;
}

export interface FirebaseHandles {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  analytics: Analytics | null;
  fs: FsApi;
  authApi: AuthApi;
  functionsApi: FunctionsApi;
}

let handlesPromise: Promise<FirebaseHandles | null> | null = null;

/**
 * Lazily initialise Firebase. Returns null when the backend is not configured,
 * or on initialisation failure (backend features stay unavailable). The result
 * is memoised so the (heavy) SDK download + init happens at most once.
 */
export function getFirebase(): Promise<FirebaseHandles | null> {
  if (!isFirebaseConfigured) return Promise.resolve(null);
  if (!handlesPromise) {
    handlesPromise = (async (): Promise<FirebaseHandles | null> => {
      try {
        const { initializeApp, getApp, getApps } = await import('firebase/app');
        const { getAuth } = await import('firebase/auth');
        const { getFirestore } = await import('firebase/firestore');
        const { getAnalytics } = await import('firebase/analytics');

        const {
          addDoc,
          collection,
          deleteDoc,
          doc,
          getDoc,
          getDocs,
          limit,
          onSnapshot,
          orderBy,
          where,
          query,
          setDoc,
          updateDoc,
        } = await import('firebase/firestore');
        const {
          createUserWithEmailAndPassword,
          onAuthStateChanged,
          signInWithEmailAndPassword,
          signOut,
          updatePassword,
          updateProfile,
        } = await import('firebase/auth');
        const { getFunctions, httpsCallable } = await import('firebase/functions');

        // Reuse the default app when another module has already created it.
        // This matters during lazy loading: a second initializeApp() would
        // otherwise disable the whole backend before auth can be restored.
        const app = getApps().some((candidate) => candidate.name === '[DEFAULT]')
          ? getApp()
          : initializeApp(firebaseConfig);
        const auth = getAuth(app);
        const db = getFirestore(app);
        let analytics: Analytics | null = null;
        if (firebaseConfig.measurementId && typeof window !== 'undefined') {
          try {
            analytics = getAnalytics(app);
          } catch {
            analytics = null;
          }
        }
        return {
          app,
          auth,
          db,
          analytics,
          fs: {
            addDoc,
            collection,
            deleteDoc,
            doc,
            getDoc,
            getDocs,
            limit,
            onSnapshot,
            orderBy,
            where,
            query,
            setDoc,
            updateDoc,
          },
          authApi: {
            createUserWithEmailAndPassword,
            onAuthStateChanged,
            signInWithEmailAndPassword,
            signOut,
            updatePassword,
            updateProfile,
          },
          functionsApi: {
            getFunctions,
            httpsCallable,
          },
        };
      } catch (err) {
        // Keep backend features unavailable if initialisation fails.
        console.error('[PSE] Firebase initialisation failed, falling back to local mode.', err);
        return null;
      }
    })();
  }
  return handlesPromise;
}
