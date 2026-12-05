import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  FIREBASE_PROJECT_ID,
  parseFirebaseAuthError,
  refreshFirebaseAuthToken,
  refreshFirestoreConnection,
  registerWithEmail as registerWithEmailRaw,
  sendPasswordReset as sendPasswordResetRaw,
  signInWithEmail as signInWithEmailRaw,
  signOutFirebase,
  updateFirebaseDisplayName,
  type ParsedFirebaseAuthError,
} from './firebaseApp.ts';
import {
  AuthSessionConflictError,
  claimUserSessionLock,
  heartbeatUserSessionLock,
  probeSameBrowserOwner,
  releaseBrowserTabLock,
  releaseUserSessionLock,
  runPreSignOutCleanups,
  SESSION_HEARTBEAT_MS,
  startBrowserTabOwnership,
  subscribeUserSessionLock,
} from './sessionLockService.ts';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  cloudReachable: boolean;
  lastSyncAt: number | null;
  authBusy: boolean;
  authError: string | null;
  authErrorInfo: ParsedFirebaseAuthError | null;
  recheckCloudConnection: (force?: boolean) => Promise<boolean>;
  signInWithEmail: (email: string, password: string) => Promise<User | null>;
  registerWithEmail: (email: string, password: string, displayName?: string) => Promise<User | null>;
  updateAccountDisplayName: (displayName: string) => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue>({
  user: null,
  authReady: false,
  cloudReachable: true,
  lastSyncAt: null,
  authBusy: false,
  authError: null,
  authErrorInfo: null,
  recheckCloudConnection: async () => true,
  signInWithEmail: async () => null,
  registerWithEmail: async () => null,
  updateAccountDisplayName: async () => false,
  sendPasswordReset: async () => false,
  signOut: async () => undefined,
  clearAuthError: () => undefined,
});

function buildConflictErrorInfo(message: string): ParsedFirebaseAuthError {
  const hostname =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'localhost';
  return {
    code: 'auth/session-already-active',
    message,
    hostname,
    consoleUrl: `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`,
  };
}

function normalizeRuntimeError(err: unknown): {
  message: string;
  isTransientFirebaseOrNetwork: boolean;
} {
  let message = 'Unexpected runtime error.';
  let code = '';

  if (err instanceof Error) {
    message = err.message || err.name || message;
    if ('code' in err && typeof (err as { code?: unknown }).code === 'string') {
      code = (err as { code: string }).code;
    }
  } else if (err && typeof err === 'object') {
    const typed = err as { message?: unknown; code?: unknown; reason?: unknown };
    if (typeof typed.code === 'string') {
      code = typed.code;
    }
    if (typeof typed.message === 'string' && typed.message) {
      message = typed.message;
    } else if (typeof typed.reason === 'string' && typed.reason) {
      message = typed.reason;
    } else if (code) {
      message = code;
    } else {
      try {
        message = JSON.stringify(err);
      } catch {
        message = 'Unexpected error object.';
      }
    }
  } else if (typeof err === 'string' && err.trim()) {
    message = err;
  }

  const lower = `${code} ${message}`.toLowerCase();
  const isTransientFirebaseOrNetwork =
    lower.includes('unavailable') ||
    lower.includes('failed-precondition') ||
    lower.includes('network-request-failed') ||
    lower.includes('client is offline') ||
    lower.includes('network error') ||
    lower.includes('fetch') ||
    lower.includes('firestore') ||
    lower.includes('internal assertion failed') ||
    lower.includes('unexpected state') ||
    lower.includes('aborted');

  return { message, isTransientFirebaseOrNetwork };
}

const FIRESTORE_RECONNECT_INTERVAL_MS = 12_000;
const FIRESTORE_VISIBILITY_RECHECK_COOLDOWN_MS = 15_000;
const AUTH_TOKEN_REFRESH_INTERVAL_MS = 40 * 60_000;

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [, setProfileTick] = useState<number>(0);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [cloudReachable, setCloudReachable] = useState<boolean>(true);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorInfo, setAuthErrorInfo] = useState<ParsedFirebaseAuthError | null>(null);
  const isCheckingRef = useRef<boolean>(false);
  const cloudReachableRef = useRef<boolean>(true);
  const lastVerifiedAtRef = useRef<number>(0);

  // Tracks single-active-session verification so duplicate logins/tabs are never admitted
  const explicitAuthInProgressRef = useRef<boolean>(false);
  const activeVerifiedUidRef = useRef<string | null>(null);
  const inFlightClaimRef = useRef<Map<string, Promise<boolean>>>(new Map());
  const blockedSameBrowserUidRef = useRef<string | null>(null);

  const recheckCloudConnection = useCallback(async (force = false): Promise<boolean> => {
    if (isCheckingRef.current) return cloudReachableRef.current;
    const now = Date.now();
    if (
      !force &&
      cloudReachableRef.current &&
      lastVerifiedAtRef.current > 0 &&
      now - lastVerifiedAtRef.current < FIRESTORE_VISIBILITY_RECHECK_COOLDOWN_MS
    ) {
      return true;
    }
    isCheckingRef.current = true;
    try {
      const ok = await refreshFirestoreConnection();
      cloudReachableRef.current = ok;
      setCloudReachable(ok);
      if (ok) {
        const verifiedAt = Date.now();
        lastVerifiedAtRef.current = verifiedAt;
        setLastSyncAt(verifiedAt);
        if (auth.currentUser) {
          void refreshFirebaseAuthToken();
        }
      }
      return ok;
    } catch {
      cloudReachableRef.current = false;
      setCloudReachable(false);
      return false;
    } finally {
      isCheckingRef.current = false;
    }
  }, []);

  const verifyAndActivateSession = useCallback(
    async (candidateUser: User, explicitAttempt: boolean): Promise<boolean> => {
      const uid = candidateUser.uid;
      const existingPromise = inFlightClaimRef.current.get(uid);
      if (existingPromise) {
        return existingPromise;
      }

      const task = (async (): Promise<boolean> => {
        try {
          await claimUserSessionLock(uid);
          blockedSameBrowserUidRef.current = null;
          activeVerifiedUidRef.current = uid;
          setUser(candidateUser);
          setAuthError(null);
          setAuthErrorInfo(null);
          if (!cloudReachableRef.current) {
            void recheckCloudConnection(true);
          }
          return true;
        } catch (err) {
          activeVerifiedUidRef.current = null;
          setUser(null);

          if (err instanceof AuthSessionConflictError) {
            setAuthError(err.message);
            setAuthErrorInfo(buildConflictErrorInfo(err.message));
            if (err.origin === 'same_browser') {
              // Never call signOut(auth) when Tab 1 in the same browser shares IndexedDB auth
              blockedSameBrowserUidRef.current = uid;
            } else {
              blockedSameBrowserUidRef.current = null;
              await signOutFirebase().catch(() => undefined);
            }
            return false;
          }

          // Fail-closed for explicit sign-in attempts if the lock cannot be verified
          const parsed = parseFirebaseAuthError(err);
          if (explicitAttempt) {
            setAuthError(parsed.message);
            setAuthErrorInfo(parsed);
            await signOutFirebase().catch(() => undefined);
          } else {
            console.warn('[SessionLock] Could not verify session lock yet:', parsed.message);
          }
          return false;
        } finally {
          inFlightClaimRef.current.delete(uid);
        }
      })();

      inFlightClaimRef.current.set(uid, task);
      return task;
    },
    [recheckCloudConnection]
  );

  const handleActiveSessionRevoked = useCallback(
    async (uid: string, origin: 'same_browser' | 'other_device') => {
      if (activeVerifiedUidRef.current !== uid) return;
      activeVerifiedUidRef.current = null;
      releaseBrowserTabLock(uid);
      setUser(null);
      const conflictErr = new AuthSessionConflictError(origin);
      setAuthError(conflictErr.message);
      setAuthErrorInfo(buildConflictErrorInfo(conflictErr.message));
      if (origin === 'same_browser') {
        blockedSameBrowserUidRef.current = uid;
      } else {
        blockedSameBrowserUidRef.current = null;
        await signOutFirebase().catch(() => undefined);
      }
    },
    []
  );

  useEffect(() => {
    void recheckCloudConnection(true);

    const handleOnline = () => {
      void recheckCloudConnection(true).then((ok) => {
        const pendingUser = auth.currentUser;
        if (
          ok &&
          pendingUser &&
          activeVerifiedUidRef.current !== pendingUser.uid &&
          blockedSameBrowserUidRef.current !== pendingUser.uid &&
          !explicitAuthInProgressRef.current
        ) {
          void verifyAndActivateSession(pendingUser, false);
        }
      });
    };

    const handleVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void recheckCloudConnection(false);
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const { message, isTransientFirebaseOrNetwork } = normalizeRuntimeError(event.reason);
      if (isTransientFirebaseOrNetwork) {
        event.preventDefault();
        console.warn('[AutoRecovery] Transient cloud/network rejection handled:', message);
        void recheckCloudConnection();
      } else if (typeof event.reason === 'object' && !(event.reason instanceof Error)) {
        event.preventDefault();
        console.warn('[AutoRecovery] Normalized non-Error rejection:', message);
      }
    };

    const handleWindowError = (event: ErrorEvent) => {
      const { message, isTransientFirebaseOrNetwork } = normalizeRuntimeError(
        event.error ?? event.message
      );
      if (message.toLowerCase().includes('resizeobserver')) {
        event.preventDefault();
        return;
      }
      if (isTransientFirebaseOrNetwork) {
        console.warn('[AutoRecovery] Transient runtime error detected, refreshing cloud link:', message);
        void recheckCloudConnection();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('unhandledrejection', handleUnhandledRejection);
      window.addEventListener('error', handleWindowError);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisible);
    }

    const unsub = onAuthStateChanged(
      auth,
      (nextUser) => {
        if (!nextUser) {
          activeVerifiedUidRef.current = null;
          blockedSameBrowserUidRef.current = null;
          setUser(null);
          setAuthReady(true);
          return;
        }

        // Skip duplicate verification while signInWithEmail / registerWithEmail owns the claim
        if (explicitAuthInProgressRef.current) {
          return;
        }

        if (activeVerifiedUidRef.current === nextUser.uid) {
          setUser(nextUser);
          setAuthReady(true);
          return;
        }

        void verifyAndActivateSession(nextUser, false).finally(() => {
          setAuthReady(true);
        });
      },
      (err) => {
        const parsed = parseFirebaseAuthError(err);
        console.warn('[FirebaseAuth] State observer warning:', parsed.message);
        setAuthReady(true);
      }
    );

    return () => {
      unsub();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('unhandledrejection', handleUnhandledRejection);
        window.removeEventListener('error', handleWindowError);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisible);
      }
    };
  }, [recheckCloudConnection, verifyAndActivateSession]);

  // Enforce active session lease heartbeat, same-browser tab guard, and remote takeover listener
  useEffect(() => {
    const uid = user?.uid;
    if (!uid) return;

    const stopBrowserOwnership = startBrowserTabOwnership(uid, () => {
      void handleActiveSessionRevoked(uid, 'same_browser');
    });

    const unsubLock = subscribeUserSessionLock(uid, () => {
      void handleActiveSessionRevoked(uid, 'other_device');
    });

    const heartbeatId = globalThis.setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      void heartbeatUserSessionLock(uid).then((status) => {
        if (status === 'conflict') {
          void handleActiveSessionRevoked(uid, 'other_device');
        }
      });
    }, SESSION_HEARTBEAT_MS);

    const handlePageHide = () => {
      void releaseUserSessionLock(uid);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', handlePageHide);
    }

    return () => {
      globalThis.clearInterval(heartbeatId);
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handlePageHide);
      }
      unsubLock();
      stopBrowserOwnership();
    };
  }, [handleActiveSessionRevoked, user?.uid]);

  // Auto-reconnect polling only while cloud connectivity is degraded
  useEffect(() => {
    if (cloudReachable) return;

    const reconnectId = globalThis.setInterval(() => {
      const online = typeof navigator === 'undefined' || navigator.onLine !== false;
      if (online) {
        void recheckCloudConnection(true);
      }
    }, FIRESTORE_RECONNECT_INTERVAL_MS);

    return () => globalThis.clearInterval(reconnectId);
  }, [cloudReachable, recheckCloudConnection]);

  // Proactive Firebase Auth ID token refresh while user session is active
  useEffect(() => {
    if (!user) return;
    const tokenRefreshId = globalThis.setInterval(() => {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        void refreshFirebaseAuthToken();
      }
    }, AUTH_TOKEN_REFRESH_INTERVAL_MS);
    return () => globalThis.clearInterval(tokenRefreshId);
  }, [user]);

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<User | null> => {
      setAuthBusy(true);
      setAuthError(null);
      setAuthErrorInfo(null);
      explicitAuthInProgressRef.current = true;
      try {
        const signedUser = await signInWithEmailRaw(email, password);
        const claimed = await verifyAndActivateSession(signedUser, true);
        setAuthReady(true);
        return claimed ? signedUser : null;
      } catch (err) {
        const parsed = parseFirebaseAuthError(err);
        setAuthError(parsed.message);
        setAuthErrorInfo(parsed);
        return null;
      } finally {
        explicitAuthInProgressRef.current = false;
        setAuthBusy(false);
      }
    },
    [verifyAndActivateSession]
  );

  const registerWithEmail = useCallback(
    async (email: string, password: string, displayName?: string): Promise<User | null> => {
      setAuthBusy(true);
      setAuthError(null);
      setAuthErrorInfo(null);
      explicitAuthInProgressRef.current = true;
      try {
        const createdUser = await registerWithEmailRaw(email, password, displayName);
        const claimed = await verifyAndActivateSession(createdUser, true);
        setAuthReady(true);
        if (claimed) {
          setProfileTick((n) => n + 1);
          return createdUser;
        }
        return null;
      } catch (err) {
        const parsed = parseFirebaseAuthError(err);
        setAuthError(parsed.message);
        setAuthErrorInfo(parsed);
        return null;
      } finally {
        explicitAuthInProgressRef.current = false;
        setAuthBusy(false);
      }
    },
    [verifyAndActivateSession]
  );

  const updateAccountDisplayName = useCallback(async (displayName: string): Promise<boolean> => {
    const cleanedName = displayName.trim().slice(0, 24);
    if (!cleanedName || !auth.currentUser) return false;
    try {
      await updateFirebaseDisplayName(cleanedName);
      if (auth.currentUser) {
        setUser(auth.currentUser);
      }
      setProfileTick((n) => n + 1);
      return true;
    } catch {
      return false;
    }
  }, []);

  const sendPasswordReset = useCallback(async (email: string): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthErrorInfo(null);
    try {
      await sendPasswordResetRaw(email);
      return true;
    } catch (err) {
      const parsed = parseFirebaseAuthError(err);
      setAuthError(parsed.message);
      setAuthErrorInfo(parsed);
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    const activeUid = activeVerifiedUidRef.current || auth.currentUser?.uid || '';
    if (activeUid && (await probeSameBrowserOwner(activeUid))) {
      // If another active tab owns IndexedDB auth, clear only local state instead of killing Tab 1
      blockedSameBrowserUidRef.current = null;
      activeVerifiedUidRef.current = null;
      setUser(null);
      setAuthError(null);
      setAuthErrorInfo(null);
      return;
    }

    setAuthBusy(true);
    setAuthError(null);
    setAuthErrorInfo(null);
    try {
      if (activeUid) {
        await runPreSignOutCleanups(activeUid);
        await releaseUserSessionLock(activeUid);
      }
      activeVerifiedUidRef.current = null;
      blockedSameBrowserUidRef.current = null;
      setUser(null);
      await signOutFirebase();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign out failed.');
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setAuthErrorInfo(null);
  }, []);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        cloudReachable,
        lastSyncAt,
        authBusy,
        authError,
        authErrorInfo,
        recheckCloudConnection,
        signInWithEmail,
        registerWithEmail,
        updateAccountDisplayName,
        sendPasswordReset,
        signOut,
        clearAuthError,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

export function useFirebase(): FirebaseContextValue {
  return useContext(FirebaseContext);
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  autoRecoveryAttempts: number;
  isAutoRecovering: boolean;
}

const MAX_AUTO_RECOVERY_ATTEMPTS = 3;

export class FirebaseErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  private recoveryTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      autoRecoveryAttempts: 0,
      isAutoRecovering: false,
    };
  }

  static getDerivedStateFromError(error: unknown): Partial<ErrorBoundaryState> {
    const { message } = normalizeRuntimeError(error);
    return {
      hasError: true,
      message,
    };
  }

  componentDidCatch(error: unknown): void {
    const { message } = normalizeRuntimeError(error);
    console.warn('[FirebaseErrorBoundary] Caught runtime error, scheduling recovery:', message);

    if (this.state.autoRecoveryAttempts < MAX_AUTO_RECOVERY_ATTEMPTS) {
      this.setState((prev) => ({
        isAutoRecovering: true,
        autoRecoveryAttempts: prev.autoRecoveryAttempts + 1,
      }));
      if (this.recoveryTimer) {
        globalThis.clearTimeout(this.recoveryTimer);
      }
      this.recoveryTimer = globalThis.setTimeout(() => {
        void refreshFirestoreConnection().finally(() => {
          this.setState({
            hasError: false,
            message: '',
            isAutoRecovering: false,
          });
        });
      }, 1200);
    }
  }

  componentWillUnmount(): void {
    if (this.recoveryTimer) {
      globalThis.clearTimeout(this.recoveryTimer);
      this.recoveryTimer = null;
    }
  }

  private handleManualRecover = () => {
    if (this.recoveryTimer) {
      globalThis.clearTimeout(this.recoveryTimer);
      this.recoveryTimer = null;
    }
    void refreshFirestoreConnection();
    this.setState({
      hasError: false,
      message: '',
      autoRecoveryAttempts: 0,
      isAutoRecovering: false,
    });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B101B] text-white flex items-center justify-center p-6">
          <div className="max-w-lg w-full p-6 rounded-xl border border-rose-400/50 bg-slate-900/90 space-y-3">
            <h2 className="text-lg font-bold text-rose-300">
              {this.state.isAutoRecovering
                ? 'جاري التصحيح التلقائي وإعادة الاتصال...'
                : 'Cloud Connection Recovery'}
            </h2>
            <p className="text-xs text-slate-300 break-words font-mono">{this.state.message}</p>
            <button
              type="button"
              onClick={this.handleManualRecover}
              className="px-4 py-2 text-sm font-bold bg-cyan-400 hover:bg-cyan-300 text-slate-950 rounded-lg cursor-pointer"
            >
              إعادة المحاولة الآن / Retry
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
