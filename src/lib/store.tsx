// PSE Businesses — global app store (auth + data repository + toasts).
//
// Backend selection:
//  • Firebase configured (.env.local)  → Firebase Auth + Cloud Firestore.
//  • Otherwise                         → Firebase is required; no fallback database.
//    Authentication and writes are disabled until the backend is available.
//
// Role model (enforced in Firestore rules + this store):
//  • Every new registration receives role "user".
//  • Only role "admin" may open the management dashboard.
//  • A user can NEVER change their own role; only another admin can.
//  • Promotions write to the Firestore `users/{uid}` document (and, when the
//    optional Cloud Function is deployed, sync a matching custom claim).

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  type DocumentData,
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { initializeApp, getApps } from 'firebase/app';
import { getFirestoreDb, getFirebaseAuth, isFirebaseConfigured, firebaseConfig } from './firebase';

import { uid } from './format';
import type { BusinessServiceAccountStatus } from './monitoring';
import type {
  Announcement,
  AuditLog,
  Business,
  CollectionName,
  ContactMessage,
  Customer,
  Investment,
  NotificationItem,
  PlatformSettings,
  Role,
  Service,
  Subscription,
  Transaction,
  UserProfile,
} from './types';

// Only UI display defaults; these are not persisted as business records.
// Firestore settings override these values for connected users.
export const DEFAULT_SETTINGS: PlatformSettings = {
  platformName: 'PSE Businesses',
  tagline: 'Pilots Sales Enterprise',
  supportEmail: '',
  currency: 'ZMW',
};

export interface AppData {
  businesses: Business[];
  services: Service[];
  transactions: Transaction[];
  subscriptions: Subscription[];
  investments: Investment[];
  customers: Customer[];
  announcements: Announcement[];
  messages: ContactMessage[];
  notifications: NotificationItem[];
  auditLogs: AuditLog[];
  users: UserProfile[];
  settings: PlatformSettings;
}

function friendlyAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  const map: Record<string, string> = {
    'auth/user-not-found': 'No account exists for that email address.',
    'auth/wrong-password': 'Incorrect password. Please try again.',
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/email-already-in-use': 'An account with that email already exists. Try signing in instead.',
    'auth/weak-password': 'Password is too weak — use at least 6 characters.',
    'auth/invalid-email': 'That email address does not look valid.',
    'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
    'auth/network-request-failed': 'Network error. Check your connection and try again.',
  };
  return map[code] || (err instanceof Error ? err.message : 'Something went wrong. Please try again.');
}

const DATA_COLLECTIONS: CollectionName[] = [
  'businesses',
  'services',
  'transactions',
  'subscriptions',
  'investments',
  'customers',
  'announcements',
  'messages',
  'notifications',
  'auditLogs',
];

const PUBLIC_COLLECTIONS: CollectionName[] = ['businesses', 'services', 'announcements'];

export interface ToastItem {
  id: string;
  message: string;
  kind: 'success' | 'error' | 'info';
}

interface PSEContextValue {
  mode: 'firebase';
  firebaseConfigured: boolean;
  projectId: string;
  user: UserProfile | null;
  authLoading: boolean;
  isAdmin: boolean;
  db: AppData;

  login: (email: string, password: string) => Promise<UserProfile>;
  register: (displayName: string, email: string, password: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  updateMyProfile: (displayName: string) => Promise<void>;
  changeMyPassword: (newPassword: string) => Promise<void>;

  createDoc: (coll: CollectionName, data: Record<string, unknown>) => Promise<string>;
  updateDocById: (coll: CollectionName, id: string, patch: Record<string, unknown>) => Promise<void>;
  deleteDocById: (coll: CollectionName, id: string) => Promise<void>;
  writeAudit: (action: string, target: string, details?: string) => Promise<void>;

  setUserRole: (targetUserId: string, role: Role) => Promise<void>;
  setUserSuspended: (targetUserId: string, suspended: boolean) => Promise<void>;

  submitContactMessage: (data: { name: string; email: string; subject: string; body: string }) => Promise<void>;
  updateSettings: (patch: Partial<PlatformSettings>) => Promise<void>;
  pingBackend: () => Promise<{ ok: boolean; latencyMs: number; detail: string }>;
  // Server-side-only check of the PSE_<BUSINESS>_SERVICE_ACCOUNT_KEY monitoring
  // keys via the admin-only Cloud Function. Returns null when functions are
  // unavailable (not deployed / signed out) — the browser can never read
  // those server env vars itself, and never receives key material.
  fetchBusinessMonitoringStatus: () => Promise<BusinessServiceAccountStatus[] | null>;

  toasts: ToastItem[];
  toast: (message: string, kind?: ToastItem['kind']) => void;
  dismissToast: (id: string) => void;
}

const PSEContext = createContext<PSEContextValue | null>(null);

export function usePSE(): PSEContextValue {
  const ctx = useContext(PSEContext);
  if (!ctx) throw new Error('usePSE must be used inside <PSEProvider>');
  return ctx;
}

function sanitize(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function PSEProvider({ children }: { children: ReactNode }) {
  const firestore = useMemo(() => getFirestoreDb(), []);
  const firebaseAuth = useMemo(() => getFirebaseAuth(), []);
  const firebaseReady = Boolean(isFirebaseConfigured && firestore && firebaseAuth);
  const mode = 'firebase' as const;

  const [db, setDb] = useState<AppData>({
    businesses: [], services: [], transactions: [], subscriptions: [], investments: [],
    customers: [], announcements: [], messages: [], notifications: [], auditLogs: [], users: [],
    settings: { ...DEFAULT_SETTINGS },
  });
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dbRef = useRef(db);
  dbRef.current = db;
  const userRef = useRef(user);
  userRef.current = user;

  const toast = useCallback((message: string, kind: ToastItem['kind'] = 'success') => {
    const id = uid();
    setToasts((t) => [...t.slice(-3), { id, message, kind }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);

  // -------------------------------------------------------------------------
  // Generic repository operations
  // -------------------------------------------------------------------------
  const createDoc = useCallback(
    async (coll: CollectionName, data: Record<string, unknown>): Promise<string> => {
      if (!firestore) throw new Error('Firestore is not available.');
      const ref = await addDoc(collection(firestore, coll), sanitize(data));
      return ref.id;
    },
    [mode, firestore],
  );

  const updateDocById = useCallback(
    async (coll: CollectionName, id: string, patch: Record<string, unknown>) => {
      if (!firestore) throw new Error('Firestore is not available.');
      await updateDoc(doc(firestore, coll, id), sanitize(patch));
    },
    [mode, firestore],
  );

  const deleteDocById = useCallback(
    async (coll: CollectionName, id: string) => {
      if (!firestore) throw new Error('Firestore is not available.');
      await deleteDoc(doc(firestore, coll, id));
    },
    [mode, firestore],
  );

  const writeAudit = useCallback(
    async (action: string, target: string, details?: string) => {
      const actorEmail = userRef.current?.email || 'system';
      const entry = {
        actorEmail,
        action,
        target,
        details: details || '',
        createdAt: new Date().toISOString(),
      };
      try {
        if (firestore) await addDoc(collection(firestore, 'auditLogs'), entry);
      } catch {
        /* Avoid replacing the underlying action error with an audit error. */
      }
    },
    [mode, firestore],
  );

  // -------------------------------------------------------------------------
  // Authentication
  // -------------------------------------------------------------------------
  const login = useCallback(
    async (email: string, password: string): Promise<UserProfile> => {
      const cleanEmail = email.trim().toLowerCase();
      if (!firebaseAuth || !firestore) throw new Error('Firebase Authentication and Firestore must be configured to continue.');
      let cred;
      try {
        cred = await signInWithEmailAndPassword(firebaseAuth, cleanEmail, password);
      } catch (err) {
        throw new Error(friendlyAuthError(err));
      }
      const profileRef = doc(firestore, 'users', cred.user.uid);
      const snap = await getDoc(profileRef);
      let profile: UserProfile;
      if (snap.exists()) {
        profile = { id: cred.user.uid, ...(snap.data() as Omit<UserProfile, 'id'>) };
      } else {
        // Safety net: a missing profile is always created as a plain "user".
        profile = {
          id: cred.user.uid,
          email: cleanEmail,
          displayName: cred.user.displayName || cleanEmail.split('@')[0],
          role: 'user',
          createdAt: new Date().toISOString(),
        };
        await setDoc(profileRef, profile);
      }
      if (profile.suspended) {
        await signOut(firebaseAuth);
        throw new Error('This account has been suspended. Contact a PSE administrator.');
      }
      await updateDoc(profileRef, { lastLoginAt: new Date().toISOString() }).catch(() => undefined);
      profile = { ...profile, lastLoginAt: new Date().toISOString() };
      setUser(profile);
      return profile;
    },
    [mode, firebaseAuth, firestore],
  );

  const register = useCallback(
    async (displayName: string, email: string, password: string): Promise<UserProfile> => {
      const cleanEmail = email.trim().toLowerCase();
      const name = displayName.trim();
      if (!firebaseAuth || !firestore) throw new Error('Firebase Authentication and Firestore must be configured to continue.');
      let cred;
      try {
        cred = await createUserWithEmailAndPassword(firebaseAuth, cleanEmail, password);
      } catch (err) {
        throw new Error(friendlyAuthError(err));
      }
      await updateProfile(cred.user, { displayName: name }).catch(() => undefined);
      const profile: UserProfile = {
        id: cred.user.uid,
        email: cleanEmail,
        displayName: name,
        role: 'user', // enforced by Firestore rules on create as well
        createdAt: new Date().toISOString(),
      };
      await setDoc(doc(firestore, 'users', cred.user.uid), profile);
      setUser(profile);
      return profile;
    },
    [mode, firebaseAuth, firestore],
  );

  const logout = useCallback(async () => {
    if (firebaseAuth) await signOut(firebaseAuth);
    setUser(null);
  }, [firebaseAuth]);

  const updateMyProfile = useCallback(
    async (displayName: string) => {
      const current = userRef.current;
      if (!current) throw new Error('You must be signed in.');
      if (firestore && firebaseAuth?.currentUser) {
        await updateDoc(doc(firestore, 'users', current.id), { displayName });
        await updateProfile(firebaseAuth.currentUser, { displayName }).catch(() => undefined);
      }
      setUser({ ...current, displayName });
    },
    [mode, firestore, firebaseAuth],
  );

  const changeMyPassword = useCallback(
    async (newPassword: string) => {
      const current = userRef.current;
      if (!current) throw new Error('You must be signed in.');
      if (!firebaseAuth?.currentUser) throw new Error('Session expired. Please sign in again.');
      try {
        await updatePassword(firebaseAuth.currentUser, newPassword);
      } catch (err) {
        throw new Error(
          (err as { code?: string })?.code === 'auth/requires-recent-login'
            ? 'For security, sign out and sign back in, then change your password.'
            : friendlyAuthError(err),
        );
      }
    },
    [mode, firebaseAuth],
  );

  // -------------------------------------------------------------------------
  // Role management — admins only, never on yourself.
  // -------------------------------------------------------------------------
  const setUserRole = useCallback(
    async (targetUserId: string, role: Role) => {
      const current = userRef.current;
      if (!current || current.role !== 'admin') {
        throw new Error('Only administrators can change user roles.');
      }
      if (targetUserId === current.id) {
        throw new Error('For security, you cannot change your own role. Ask another administrator.');
      }
      const target = dbRef.current.users.find((u) => u.id === targetUserId);
      const targetEmail = target?.email || targetUserId;

      if (firestore) {
        // Preferred path: the secure Cloud Function verifies the caller is an
        // admin, checks the self-promotion guard, writes the role and syncs
        // the custom claim. If functions are not deployed yet, fall back to a
        // direct Firestore update (Firestore rules still restrict this to
        // admins and block self-changes).
        let viaFunction = false;
        try {
          const apps = getApps();
          const app = apps[0] ?? initializeApp(firebaseConfig);
          const functions = getFunctions(app);
          const callable = httpsCallable<{ uid: string; role: Role }, { ok: boolean }>(functions, 'setUserRole');
          const res = await callable({ uid: targetUserId, role });
          viaFunction = Boolean(res.data?.ok);
        } catch {
          viaFunction = false;
        }
        if (!viaFunction) {
          await updateDocById('users', targetUserId, { role });
        }
      } else {
        await updateDocById('users', targetUserId, { role });
      }
      await writeAudit('user.role.change', targetEmail, `Role set to "${role}"`);
    },
    [mode, firestore, updateDocById, writeAudit],
  );

  const setUserSuspended = useCallback(
    async (targetUserId: string, suspended: boolean) => {
      const current = userRef.current;
      if (!current || current.role !== 'admin') throw new Error('Only administrators can suspend users.');
      if (targetUserId === current.id) throw new Error('You cannot suspend your own account.');
      const target = dbRef.current.users.find((u) => u.id === targetUserId);
      await updateDocById('users', targetUserId, { suspended });
      await writeAudit(suspended ? 'user.suspend' : 'user.unsuspend', target?.email || targetUserId);
    },
    [updateDocById, writeAudit],
  );

  // -------------------------------------------------------------------------
  // Public contact form + settings
  // -------------------------------------------------------------------------
  const submitContactMessage = useCallback(
    async (data: { name: string; email: string; subject: string; body: string }) => {
      const entry = { ...data, read: false, createdAt: new Date().toISOString() };
      await createDoc('messages', entry as unknown as Record<string, unknown>);
      // In Firebase mode the `onMessageCreated` Cloud Function creates the
      // admin notification (see functions/src/index.js).
    },
    [createDoc],
  );

  const updateSettings = useCallback(
    async (patch: Partial<PlatformSettings>) => {
      if (!firestore) throw new Error('Firestore is not available.');
      await setDoc(doc(firestore, 'settings', 'main'), patch, { merge: true });
    },
    [mode, firestore],
  );

  const pingBackend = useCallback(async () => {
    const start = performance.now();
    if (!firestore) return { ok: false, latencyMs: 0, detail: 'Firestore unavailable.' };
    try {
      await getDocs(query(collection(firestore, 'businesses'), limit(1)));
      return {
        ok: true,
        latencyMs: Math.round(performance.now() - start),
        detail: `Connected to Firestore project "${firebaseConfig.projectId}".`,
      };
    } catch (err) {
      return { ok: false, latencyMs: Math.round(performance.now() - start), detail: friendlyAuthError(err) };
    }
  }, [firestore]);

  const fetchBusinessMonitoringStatus = useCallback(async (): Promise<BusinessServiceAccountStatus[] | null> => {
    if (!firestore) return null;
    try {
      const apps = getApps();
      const app = apps[0] ?? initializeApp(firebaseConfig);
      const functions = getFunctions(app);
      const callable = httpsCallable<
        Record<string, never>,
        { ok: boolean; businesses: BusinessServiceAccountStatus[] }
      >(functions, 'businessMonitoringStatus');
      const res = await callable({});
      return res.data?.businesses ?? null;
    } catch {
      // Functions not deployed yet, or caller is not an admin — the dedicated
      // monitoring keys are server-only, so there is no client-side fallback.
      return null;
    }
  }, [firestore]);

  // -------------------------------------------------------------------------
  // Session restore / live subscriptions
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!firebaseAuth || !firestore) {
      setAuthLoading(false);
      return;
    }

    let profileUnsub: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(firebaseAuth, (fbUser: User | null) => {
      profileUnsub?.();
      profileUnsub = null;
      if (!fbUser) {
        setUser(null);
        setAuthLoading(false);
        return;
      }
      // Live profile subscription: role changes apply without re-login.
      profileUnsub = onSnapshot(
        doc(firestore, 'users', fbUser.uid),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as Omit<UserProfile, 'id'>;
            if (data.suspended) {
              void signOut(firebaseAuth);
              setUser(null);
              return;
            }
            setUser({ id: fbUser.uid, ...data });
          }
          setAuthLoading(false);
        },
        () => setAuthLoading(false),
      );
    });
    return () => {
      profileUnsub?.();
      unsubAuth();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Firestore data subscriptions. Public collections always; the rest only
  // for admins (non-admins are denied by security rules anyway).
  useEffect(() => {
    if (!firebaseReady || !firestore) return;
    const isAdminUser = user?.role === 'admin';
    const collectionsToLoad: CollectionName[] = isAdminUser
      ? [...DATA_COLLECTIONS, 'users']
      : PUBLIC_COLLECTIONS;

    const unsubs: Array<() => void> = [];
    const applySnapshot = (coll: CollectionName, snapDocs: DocumentData[]) => {
      const rows = snapDocs.map((d) => ({ id: d.id, ...d.data() }) as unknown as Record<string, unknown>);
      setDb((prev) => {
        const next = { ...prev };
        (next as unknown as Record<string, unknown[]>)[coll] = rows as unknown[];
        if (coll === 'businesses') {
          next.businesses = [...next.businesses].sort(
            (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || String(a.name).localeCompare(String(b.name)),
          );
        }
        return next;
      });
    };

    for (const coll of collectionsToLoad) {
      const q = query(collection(firestore, coll), orderBy('createdAt', 'desc'));
      const unsub = onSnapshot(
        q,
        (snap) => applySnapshot(coll, snap.docs.map((d) => ({ id: d.id, data: () => d.data() }))),
        (err) => {
          // Permission-denied is expected for non-admins on private collections.
          console.warn(`[PSE] Subscription to "${coll}" failed:`, err.message);
          setDb((prev) => {
            const next = { ...prev };
            (next as unknown as Record<string, unknown[]>)[coll] = [];
            return next;
          });
        },
      );
      unsubs.push(unsub);
    }

    const unsubSettings = onSnapshot(
      doc(firestore, 'settings', 'main'),
      (snap) => {
        if (snap.exists()) {
          setDb((prev) => ({ ...prev, settings: { ...DEFAULT_SETTINGS, ...(snap.data() as PlatformSettings) } }));
        }
      },
      () => undefined,
    );
    unsubs.push(unsubSettings);

    return () => unsubs.forEach((u) => u());
  }, [firebaseReady, firestore, user?.role]);

  // -------------------------------------------------------------------------
  const value: PSEContextValue = {
    mode,
    firebaseConfigured: firebaseReady,
    projectId: firebaseConfig.projectId,
    user,
    authLoading,
    isAdmin: user?.role === 'admin',
    db,
    login,
    register,
    logout,
    updateMyProfile,
    changeMyPassword,
    createDoc,
    updateDocById,
    deleteDocById,
    writeAudit,
    setUserRole,
    setUserSuspended,
    submitContactMessage,
    updateSettings,
    pingBackend,
    fetchBusinessMonitoringStatus,
    toasts,
    toast,
    dismissToast,
  };

  return <PSEContext.Provider value={value}>{children}</PSEContext.Provider>;
}
