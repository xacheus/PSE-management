// PSE Businesses — global app store (auth + data repository + toasts).
//
// Backend selection:
//  • Firebase configured (.env.local)  → Firebase Auth + Cloud Firestore.
//  • Otherwise                         → Firebase is required; no fallback database.
//    Authentication and writes are disabled until the backend is available.
//
// PERFORMANCE: the Firebase SDK is loaded lazily (see lib/firebase.ts). The
// store keeps `fb` — the resolved handles — in state and only starts auth and
// data subscriptions once Firebase is ready, so the ~120 KB gzipped SDK never
// blocks the initial render of the public site.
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
import { uid } from './format';
import {
  FUNCTIONS_REGION,
  getFirebase,
  isFirebaseConfigured,
  firebaseConfig,
  type FirebaseHandles,
} from './firebase';
import type { DocumentData } from 'firebase/firestore';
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
    'auth/weak-password': 'Password is too weak, use at least 6 characters.',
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

/** Resolve Firebase handles, waiting if they are still loading. */
async function resolveFb(fb: FirebaseHandles | null): Promise<FirebaseHandles | null> {
  return fb ?? (await getFirebase());
}

export function PSEProvider({ children }: { children: ReactNode }) {
  const mode = 'firebase' as const;
  const firebaseConfigured = isFirebaseConfigured;

  const [fb, setFb] = useState<FirebaseHandles | null>(null);
  const firebaseReady = Boolean(fb);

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
  // Load Firebase lazily (only when configured). The SDK is fetched here, not
  // during the initial bundle evaluation, so the public site never pays for it.
  // -------------------------------------------------------------------------
  useEffect(() => {
    let active = true;
    if (!isFirebaseConfigured) {
      setAuthLoading(false);
      return;
    }
    getFirebase()
      .then((h) => {
        if (!active) return;
        setFb(h);
        // Configured but initialisation failed: never block the UI on a spinner.
        if (!h) setAuthLoading(false);
      })
      .catch(() => {
        if (active) {
          setFb(null);
          setAuthLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // -------------------------------------------------------------------------
  // Generic repository operations
  // -------------------------------------------------------------------------
  const createDoc = useCallback(
    async (coll: CollectionName, data: Record<string, unknown>): Promise<string> => {
      const h = await resolveFb(fb);
      if (!h) throw new Error('Firestore is not available.');
      const ref = await h.fs.addDoc(h.fs.collection(h.db, coll), sanitize(data));
      return ref.id;
    },
    [fb],
  );

  const updateDocById = useCallback(
    async (coll: CollectionName, id: string, patch: Record<string, unknown>) => {
      const h = await resolveFb(fb);
      if (!h) throw new Error('Firestore is not available.');
      await h.fs.updateDoc(h.fs.doc(h.db, coll, id), sanitize(patch));
    },
    [fb],
  );

  const deleteDocById = useCallback(
    async (coll: CollectionName, id: string) => {
      const h = await resolveFb(fb);
      if (!h) throw new Error('Firestore is not available.');
      await h.fs.deleteDoc(h.fs.doc(h.db, coll, id));
    },
    [fb],
  );

  const writeAudit = useCallback(
    async (action: string, target: string, details?: string) => {
      const h = await resolveFb(fb);
      const actorEmail = userRef.current?.email || 'system';
      const entry = {
        actorEmail,
        action,
        target,
        details: details || '',
        createdAt: new Date().toISOString(),
      };
      try {
        if (h) await h.fs.addDoc(h.fs.collection(h.db, 'auditLogs'), entry);
      } catch {
        /* Avoid replacing the underlying action error with an audit error. */
      }
    },
    [fb],
  );

  // -------------------------------------------------------------------------
  // Authentication
  // -------------------------------------------------------------------------
  const login = useCallback(
    async (email: string, password: string): Promise<UserProfile> => {
      const h = await resolveFb(fb);
      if (!h) throw new Error('Firebase Authentication and Firestore must be configured to continue.');
      const cleanEmail = email.trim().toLowerCase();
      let cred;
      try {
        cred = await h.authApi.signInWithEmailAndPassword(h.auth, cleanEmail, password);
      } catch (err) {
        throw new Error(friendlyAuthError(err));
      }
      const profileRef = h.fs.doc(h.db, 'users', cred.user.uid);
      const snap = await h.fs.getDoc(profileRef);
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
        await h.fs.setDoc(profileRef, profile);
      }
      if (profile.suspended) {
        await h.authApi.signOut(h.auth);
        throw new Error('This account has been suspended. Contact a PSE administrator.');
      }
      await h.fs.updateDoc(profileRef, { lastLoginAt: new Date().toISOString() }).catch(() => undefined);
      profile = { ...profile, lastLoginAt: new Date().toISOString() };
      setUser(profile);
      return profile;
    },
    [fb],
  );

  const register = useCallback(
    async (displayName: string, email: string, password: string): Promise<UserProfile> => {
      const h = await resolveFb(fb);
      if (!h) throw new Error('Firebase Authentication and Firestore must be configured to continue.');
      const cleanEmail = email.trim().toLowerCase();
      const name = displayName.trim();
      let cred;
      try {
        cred = await h.authApi.createUserWithEmailAndPassword(h.auth, cleanEmail, password);
      } catch (err) {
        throw new Error(friendlyAuthError(err));
      }
      await h.authApi.updateProfile(cred.user, { displayName: name }).catch(() => undefined);
      const profile: UserProfile = {
        id: cred.user.uid,
        email: cleanEmail,
        displayName: name,
        role: 'user', // enforced by Firestore rules on create as well
        createdAt: new Date().toISOString(),
      };
      await h.fs.setDoc(h.fs.doc(h.db, 'users', cred.user.uid), profile);
      setUser(profile);
      return profile;
    },
    [fb],
  );

  const logout = useCallback(async () => {
    const h = await resolveFb(fb);
    if (h) await h.authApi.signOut(h.auth);
    setUser(null);
  }, [fb]);

  const updateMyProfile = useCallback(
    async (displayName: string) => {
      const current = userRef.current;
      if (!current) throw new Error('You must be signed in.');
      const h = await resolveFb(fb);
      if (h && h.auth.currentUser) {
        await h.fs.updateDoc(h.fs.doc(h.db, 'users', current.id), { displayName });
        await h.authApi.updateProfile(h.auth.currentUser, { displayName }).catch(() => undefined);
      }
      setUser({ ...current, displayName });
    },
    [fb],
  );

  const changeMyPassword = useCallback(
    async (newPassword: string) => {
      const current = userRef.current;
      if (!current) throw new Error('You must be signed in.');
      const h = await resolveFb(fb);
      if (!h?.auth.currentUser) throw new Error('Session expired. Please sign in again.');
      try {
        await h.authApi.updatePassword(h.auth.currentUser, newPassword);
      } catch (err) {
        throw new Error(
          (err as { code?: string })?.code === 'auth/requires-recent-login'
            ? 'For security, sign out and sign back in, then change your password.'
            : friendlyAuthError(err),
        );
      }
    },
    [fb],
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

      const h = await resolveFb(fb);
      if (h) {
        // Preferred path: the secure Cloud Function verifies the caller is an
        // admin, checks the self-promotion guard, writes the role and syncs
        // the custom claim. If functions are not deployed yet, fall back to a
        // direct Firestore update (Firestore rules still restrict this to
        // admins and block self-changes).
        let viaFunction = false;
        try {
          const functions = h.functionsApi.getFunctions(h.app);
          const callable = h.functionsApi.httpsCallable<{ uid: string; role: Role }, { ok: boolean }>(
            functions,
            'setUserRole',
          );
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
    [fb, updateDocById, writeAudit],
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
      const h = await resolveFb(fb);
      if (!h) throw new Error('Firestore is not available.');
      await h.fs.setDoc(h.fs.doc(h.db, 'settings', 'main'), patch, { merge: true });
    },
    [fb],
  );

  const pingBackend = useCallback(async () => {
    const h = await resolveFb(fb);
    const start = performance.now();
    if (!h) return { ok: false, latencyMs: 0, detail: 'Firestore unavailable.' };
    try {
      await h.fs.getDocs(h.fs.query(h.fs.collection(h.db, 'businesses'), h.fs.limit(1)));
      return {
        ok: true,
        latencyMs: Math.round(performance.now() - start),
        detail: 'The management database answered normally.',
      };
    } catch (err) {
      return { ok: false, latencyMs: Math.round(performance.now() - start), detail: friendlyAuthError(err) };
    }
  }, [fb]);

  // -------------------------------------------------------------------------
  // Session restore / live subscriptions
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!fb) {
      if (!isFirebaseConfigured) setAuthLoading(false);
      return;
    }

    let profileUnsub: (() => void) | null = null;
    const unsubAuth = fb.authApi.onAuthStateChanged(fb.auth, (fbUser) => {
      profileUnsub?.();
      profileUnsub = null;
      if (!fbUser) {
        setUser(null);
        setAuthLoading(false);
        return;
      }
      // Live profile subscription: role changes apply without re-login.
      profileUnsub = fb.fs.onSnapshot(
        fb.fs.doc(fb.db, 'users', fbUser.uid),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as Omit<UserProfile, 'id'>;
            if (data.suspended) {
              void fb.authApi.signOut(fb.auth);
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
  }, [fb]);

  // Firestore data subscriptions. Public collections always; the rest only
  // for admins (non-admins are denied by security rules anyway).
  useEffect(() => {
    if (!fb) return;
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
      const q = fb.fs.query(fb.fs.collection(fb.db, coll), fb.fs.orderBy('createdAt', 'desc'));
      const unsub = fb.fs.onSnapshot(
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

    const unsubSettings = fb.fs.onSnapshot(
      fb.fs.doc(fb.db, 'settings', 'main'),
      (snap) => {
        if (snap.exists()) {
          setDb((prev) => ({ ...prev, settings: { ...DEFAULT_SETTINGS, ...(snap.data() as PlatformSettings) } }));
        }
      },
      () => undefined,
    );
    unsubs.push(unsubSettings);

    return () => unsubs.forEach((u) => u());
  }, [fb, user?.role]);

  // -------------------------------------------------------------------------
  const value: PSEContextValue = {
    mode,
    firebaseConfigured,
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
    toasts,
    toast,
    dismissToast,
  };

  return <PSEContext.Provider value={value}>{children}</PSEContext.Provider>;
}
