import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  parseFirebaseAuthError,
  refreshFirebaseAuthToken,
  refreshFirestoreConnection,
  registerWithEmail as registerWithEmailRaw,
  sendPasswordReset as sendPasswordResetRaw,
  signInWithEmail as signInWithEmailRaw,
  signOutFirebase,
  type ParsedFirebaseAuthError,
} from './firebaseApp.ts';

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
  sendPasswordReset: async () => false,
  signOut: async () => undefined,
  clearAuthError: () => undefined,
});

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

  useEffect(() => {
    void recheckCloudConnection(true);

    const handleOnline = () => {
      void recheckCloudConnection(true);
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
        setUser(nextUser);
        setAuthReady(true);
        if (nextUser && !cloudReachableRef.current) {
          void recheckCloudConnection(true);
        }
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
  }, [recheckCloudConnection]);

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

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<User | null> => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthErrorInfo(null);
    try {
      return await signInWithEmailRaw(email, password);
    } catch (err) {
      const parsed = parseFirebaseAuthError(err);
      setAuthError(parsed.message);
      setAuthErrorInfo(parsed);
      return null;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const registerWithEmail = useCallback(
    async (email: string, password: string, displayName?: string): Promise<User | null> => {
      setAuthBusy(true);
      setAuthError(null);
      setAuthErrorInfo(null);
      try {
        const createdUser = await registerWithEmailRaw(email, password, displayName);
        setProfileTick((n) => n + 1);
        return createdUser;
      } catch (err) {
        const parsed = parseFirebaseAuthError(err);
        setAuthError(parsed.message);
        setAuthErrorInfo(parsed);
        return null;
      } finally {
        setAuthBusy(false);
      }
    },
    []
  );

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
    setAuthBusy(true);
    setAuthError(null);
    setAuthErrorInfo(null);
    try {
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
