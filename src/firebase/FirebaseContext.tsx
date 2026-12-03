import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  buildApiUrl,
  getConfiguredApiRoutes,
  getServerIdHeaders,
  getStoredExternalServerId,
  getStoredExternalServerUrl,
  isCapacitorNativeRuntime,
  normalizeServerBaseUrl,
  safeParseJsonBody,
} from '../utils/networkAndServer.ts';
import {
  auth,
  FIREBASE_AUTH_DOMAIN,
  FIREBASE_PROJECT_ID,
  getAuthRedirectResult,
  parseFirebaseAuthError,
  registerWithEmail as registerWithEmailRaw,
  sendPasswordReset as sendPasswordResetRaw,
  signInWithEmail as signInWithEmailRaw,
  signInWithFacebookCredential,
  signInWithFacebookPopup,
  signInWithFacebookRedirect,
  signOutFirebase,
  testFirestoreConnection,
  type ParsedFirebaseAuthError,
} from './firebaseApp.ts';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  cloudReachable: boolean;
  authBusy: boolean;
  authError: string | null;
  authErrorInfo: ParsedFirebaseAuthError | null;
  recheckCloudConnection: () => Promise<boolean>;
  signInWithEmail: (email: string, password: string) => Promise<User | null>;
  registerWithEmail: (email: string, password: string, displayName?: string) => Promise<User | null>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  signInWithFacebook: (bridgeServerUrl?: string, bridgeServerId?: string) => Promise<User | null>;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue>({
  user: null,
  authReady: false,
  cloudReachable: true,
  authBusy: false,
  authError: null,
  authErrorInfo: null,
  recheckCloudConnection: async () => true,
  signInWithEmail: async () => null,
  registerWithEmail: async () => null,
  sendPasswordReset: async () => false,
  signInWithFacebook: async () => null,
  signOut: async () => undefined,
  clearAuthError: () => undefined,
});

function createCodedAuthError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function waitForNextPollOrAppReturn(delayMs: number): Promise<void> {
  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
      resolve();
    };
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        finish();
      }
    };
    const timer = globalThis.setTimeout(finish, delayMs);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }
  });
}

async function attemptHostedMobileFacebookBridge(
  serverBaseUrl: string,
  serverId: string
): Promise<User> {
  const routes = getConfiguredApiRoutes();
  const startUrl = buildApiUrl(routes.mobileAuthStart, serverBaseUrl);
  const pollUrl = buildApiUrl(routes.mobileAuthPoll, serverBaseUrl);
  if (!startUrl || !pollUrl) {
    throw createCodedAuthError(
      'auth/mobile-bridge-unconfigured',
      'Mobile auth bridge server URL is not configured (auth/mobile-bridge-unconfigured).'
    );
  }

  let sessionId = '';
  let writeSecret = '';
  try {
    const startRes = await fetch(startUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getServerIdHeaders(serverId),
      },
      body: JSON.stringify({}),
    });
    const startParsed = await safeParseJsonBody<{ sessionId?: string; writeSecret?: string }>(startRes);
    if (!startParsed.ok || !startParsed.data?.sessionId || !startParsed.data?.writeSecret) {
      throw createCodedAuthError(
        'auth/mobile-bridge-unreachable',
        'Could not start hosted mobile auth session (auth/mobile-bridge-unreachable).'
      );
    }
    sessionId = startParsed.data.sessionId;
    writeSecret = startParsed.data.writeSecret;
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err) {
      throw err;
    }
    throw createCodedAuthError(
      'auth/mobile-bridge-unreachable',
      'Hosted mobile auth server is unreachable (auth/mobile-bridge-unreachable).'
    );
  }

  const bridgePageUrl = `${serverBaseUrl}/?mobileAuthSession=${encodeURIComponent(
    sessionId
  )}&s=${encodeURIComponent(writeSecret)}&sid=${encodeURIComponent(serverId)}`;

  const popup = window.open(bridgePageUrl, '_blank', 'noopener');
  if (!popup) {
    const anchor = document.createElement('a');
    anchor.href = bridgePageUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    await waitForNextPollOrAppReturn(1500);
    try {
      const pollRes = await fetch(pollUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getServerIdHeaders(serverId),
        },
        body: JSON.stringify({ sessionId, writeSecret }),
      });
      if (pollRes.status === 404) {
        throw createCodedAuthError(
          'auth/popup-closed-by-user',
          'Mobile Facebook sign-in session expired or was cancelled (auth/popup-closed-by-user).'
        );
      }
      const pollParsed = await safeParseJsonBody<{
        status?: 'pending' | 'completed';
        accessToken?: string;
      }>(pollRes);
      if (pollParsed.ok && pollParsed.data?.status === 'completed') {
        const { accessToken } = pollParsed.data;
        if (accessToken) {
          return await signInWithFacebookCredential(accessToken);
        }
        throw createCodedAuthError(
          'auth/popup-closed-by-user',
          'Facebook sign-in returned empty credentials (auth/popup-closed-by-user).'
        );
      }
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err) {
        throw err;
      }
    }
  }

  throw createCodedAuthError(
    'auth/popup-closed-by-user',
    'Facebook sign-in in browser timed out or was cancelled (auth/popup-closed-by-user).'
  );
}

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [cloudReachable, setCloudReachable] = useState<boolean>(true);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorInfo, setAuthErrorInfo] = useState<ParsedFirebaseAuthError | null>(null);

  const recheckCloudConnection = useCallback(async (): Promise<boolean> => {
    try {
      const ok = await testFirestoreConnection();
      setCloudReachable(ok);
      return ok;
    } catch {
      setCloudReachable(false);
      return false;
    }
  }, []);

  useEffect(() => {
    void recheckCloudConnection();

    if (!isCapacitorNativeRuntime()) {
      void getAuthRedirectResult().catch((err) => {
        const parsed = parseFirebaseAuthError(err);
        if (parsed.code !== 'auth/unknown') {
          setAuthError(parsed.message);
          setAuthErrorInfo(parsed);
        }
      });
    }

    const handleOnlineOrVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void recheckCloudConnection();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnlineOrVisible);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleOnlineOrVisible);
    }

    const unsub = onAuthStateChanged(
      auth,
      (nextUser) => {
        setUser(nextUser);
        setAuthReady(true);
        if (nextUser) {
          void recheckCloudConnection();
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
        window.removeEventListener('online', handleOnlineOrVisible);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleOnlineOrVisible);
      }
    };
  }, [recheckCloudConnection]);

  useEffect(() => {
    if (cloudReachable) return;
    const retryId = globalThis.setInterval(() => {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        void recheckCloudConnection();
      }
    }, 15_000);
    return () => globalThis.clearInterval(retryId);
  }, [cloudReachable, recheckCloudConnection]);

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
        return await registerWithEmailRaw(email, password, displayName);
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

  const signInWithFacebook = useCallback(
    async (bridgeServerUrl?: string, bridgeServerId?: string): Promise<User | null> => {
      setAuthBusy(true);
      setAuthError(null);
      setAuthErrorInfo(null);
      try {
        const opts = auth.app.options;
        if (
          !FIREBASE_PROJECT_ID ||
          !FIREBASE_AUTH_DOMAIN ||
          opts.projectId !== FIREBASE_PROJECT_ID ||
          opts.authDomain !== FIREBASE_AUTH_DOMAIN
        ) {
          throw createCodedAuthError(
            'auth/invalid-api-key',
            'Firebase Auth settings do not match firebase-applet-config.json.'
          );
        }

        const normalizedBridgeBase = normalizeServerBaseUrl(
          bridgeServerUrl || getStoredExternalServerUrl()
        );
        const resolvedSid = (bridgeServerId ?? getStoredExternalServerId()).trim() || 'cvsu-uci-core-v2';

        if (isCapacitorNativeRuntime() && normalizedBridgeBase) {
          return await attemptHostedMobileFacebookBridge(normalizedBridgeBase, resolvedSid);
        }

        try {
          return await signInWithFacebookPopup();
        } catch (popupErr) {
          const parsedPopup = parseFirebaseAuthError(popupErr);
          if (
            parsedPopup.code === 'auth/popup-blocked' ||
            parsedPopup.code === 'auth/operation-not-supported-in-this-environment'
          ) {
            await signInWithFacebookRedirect();
            return null;
          }
          throw popupErr;
        }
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
        authBusy,
        authError,
        authErrorInfo,
        recheckCloudConnection,
        signInWithEmail,
        registerWithEmail,
        sendPasswordReset,
        signInWithFacebook,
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
}

export class FirebaseErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    let message = 'Unexpected cloud state error.';
    if (error instanceof Error && error.message) {
      message = error.message;
    } else if (error && typeof error === 'object') {
      const typed = error as { message?: unknown; code?: unknown };
      if (typeof typed.message === 'string' && typed.message) {
        message = typed.message;
      } else if (typeof typed.code === 'string' && typed.code) {
        message = typed.code;
      } else {
        try {
          message = JSON.stringify(error);
        } catch {
          message = 'Unexpected error object.';
        }
      }
    } else if (typeof error === 'string' && error) {
      message = error;
    }
    return {
      hasError: true,
      message,
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B101B] text-white flex items-center justify-center p-6">
          <div className="max-w-lg w-full p-6 rounded-xl border border-rose-400/50 bg-slate-900/90 space-y-3">
            <h2 className="text-lg font-bold text-rose-300">Cloud Connection Recovery</h2>
            <p className="text-xs text-slate-300 break-words font-mono">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 text-sm font-bold bg-cyan-400 text-slate-950 rounded-lg"
            >
              Retry
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
