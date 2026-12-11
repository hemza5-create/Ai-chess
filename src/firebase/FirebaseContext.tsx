import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  TotpMultiFactorGenerator,
  onAuthStateChanged,
  type MultiFactorInfo,
  type MultiFactorResolver,
  type User,
} from 'firebase/auth';
import {
  auth,
  FIREBASE_PROJECT_ID,
  consumeGoogleRedirectResult,
  extractMultiFactorResolver,
  getDb,
  getEnrolledMfaFactors,
  getExclusiveLiveRoomId,
  getLastKnownFirestoreLatencyMs,
  isFirestoreInternalAssertionError,
  markFirestoreInstancePoisoned,
  measureFirestoreConnection,
  parseFirebaseAuthError,
  refreshFirebaseAuthToken,
  refreshFirestoreConnection,
  registerWithEmail as registerWithEmailRaw,
  reloadCurrentAuthUser,
  resetFirestoreInstance,
  resolveLiveAppHostname,
  resolveTotpSignInChallenge,
  sendPasswordReset as sendPasswordResetRaw,
  signInAsGuestAnonymously,
  signInWithEmail as signInWithEmailRaw,
  signInWithGoogleAdaptive,
  signOutFirebase,
  subscribeExclusiveLiveRoom,
  subscribeFirestoreActivity,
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
  cloudLatencyMs: number | null;
  lastSyncAt: number | null;
  authBusy: boolean;
  authError: string | null;
  authErrorInfo: ParsedFirebaseAuthError | null;
  anonymousAuthErrorCode: string | null;
  enrolledMfaFactors: MultiFactorInfo[];
  pendingMfaResolver: MultiFactorResolver | null;
  recheckCloudConnection: (force?: boolean) => Promise<boolean>;
  signInAsGuest: () => Promise<User | null>;
  signInWithEmail: (email: string, password: string) => Promise<User | null>;
  signInWithGoogle: () => Promise<User | null>;
  resolveMfaSignIn: (verificationCode: string) => Promise<User | null>;
  cancelMfaSignIn: () => void;
  refreshAuthUser: () => Promise<User | null>;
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
  cloudLatencyMs: null,
  lastSyncAt: null,
  authBusy: false,
  authError: null,
  authErrorInfo: null,
  anonymousAuthErrorCode: null,
  enrolledMfaFactors: [],
  pendingMfaResolver: null,
  recheckCloudConnection: async () => true,
  signInAsGuest: async () => null,
  signInWithEmail: async () => null,
  signInWithGoogle: async () => null,
  resolveMfaSignIn: async () => null,
  cancelMfaSignIn: () => undefined,
  refreshAuthUser: async () => null,
  registerWithEmail: async () => null,
  updateAccountDisplayName: async () => false,
  sendPasswordReset: async () => false,
  signOut: async () => undefined,
  clearAuthError: () => undefined,
});

function buildConflictErrorInfo(message: string): ParsedFirebaseAuthError {
  const windowHost =
    typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : '';
  const hostname =
    windowHost && windowHost !== 'localhost' && windowHost !== '127.0.0.1'
      ? windowHost
      : resolveLiveAppHostname();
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

const FIRESTORE_RECONNECT_BACKOFF_MS = [4_000, 8_000, 15_000, 25_000, 40_000] as const;
const FIRESTORE_VISIBILITY_RECHECK_COOLDOWN_MS = 15_000;
const AUTH_TOKEN_REFRESH_INTERVAL_MS = 40 * 60_000;

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [, setProfileTick] = useState<number>(0);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [cloudReachable, setCloudReachable] = useState<boolean>(true);
  const [cloudLatencyMs, setCloudLatencyMs] = useState<number | null>(() =>
    getLastKnownFirestoreLatencyMs()
  );
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorInfo, setAuthErrorInfo] = useState<ParsedFirebaseAuthError | null>(null);
  const [anonymousAuthErrorCode, setAnonymousAuthErrorCode] = useState<string | null>(null);
  const [pendingMfaResolver, setPendingMfaResolver] = useState<MultiFactorResolver | null>(null);
  const isCheckingRef = useRef<Promise<boolean> | null>(null);
  const cloudReachableRef = useRef<boolean>(true);
  const lastVerifiedAtRef = useRef<number>(0);

  // Tracks single-active-session verification so duplicate registered logins/tabs are never admitted
  const explicitAuthInProgressRef = useRef<boolean>(false);
  const activeVerifiedUidRef = useRef<string | null>(null);
  const inFlightClaimRef = useRef<Map<string, Promise<boolean>>>(new Map());
  const blockedSameBrowserUidRef = useRef<string | null>(null);
  const inFlightGuestRef = useRef<Promise<User | null> | null>(null);
  const anonymousDisabledRef = useRef<boolean>(false);
  const suppressAutoAnonymousRef = useRef<boolean>(false);
  const [exclusiveLiveRoomId, setExclusiveLiveRoomIdState] = useState<string | null>(() =>
    getExclusiveLiveRoomId()
  );
  const exclusiveLiveRoomIdRef = useRef<string | null>(exclusiveLiveRoomId);
  exclusiveLiveRoomIdRef.current = exclusiveLiveRoomId;

  useEffect(() => {
    setExclusiveLiveRoomIdState(getExclusiveLiveRoomId());
    return subscribeExclusiveLiveRoom((nextRoomId) => {
      exclusiveLiveRoomIdRef.current = nextRoomId;
      setExclusiveLiveRoomIdState(nextRoomId);
    });
  }, []);

  const recheckCloudConnection = useCallback(async (force = false): Promise<boolean> => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      cloudReachableRef.current = false;
      setCloudReachable(false);
      return false;
    }

    // While exclusively bound to a live match room, skip background connectivity probes
    if (!force && exclusiveLiveRoomIdRef.current) {
      return cloudReachableRef.current;
    }

    if (isCheckingRef.current) {
      return isCheckingRef.current;
    }

    const now = Date.now();
    if (
      !force &&
      cloudReachableRef.current &&
      lastVerifiedAtRef.current > 0 &&
      now - lastVerifiedAtRef.current < FIRESTORE_VISIBILITY_RECHECK_COOLDOWN_MS
    ) {
      return true;
    }

    const task = (async (): Promise<boolean> => {
      try {
        let ok: boolean;
        if (force || !cloudReachableRef.current) {
          ok = await refreshFirestoreConnection(force);
        } else {
          const res = await measureFirestoreConnection(false);
          ok = res.reachable;
        }
        cloudReachableRef.current = ok;
        setCloudReachable(ok);
        const latestLatency = getLastKnownFirestoreLatencyMs();
        if (latestLatency !== null) {
          setCloudLatencyMs(latestLatency);
        }
        if (ok) {
          const verifiedAt = Date.now();
          lastVerifiedAtRef.current = verifiedAt;
          setLastSyncAt(verifiedAt);
        }
        return ok;
      } catch {
        cloudReachableRef.current = false;
        setCloudReachable(false);
        return false;
      } finally {
        isCheckingRef.current = null;
      }
    })();

    isCheckingRef.current = task;
    return task;
  }, []);

  const signInAsGuest = useCallback(async (): Promise<User | null> => {
    const existing = auth.currentUser;
    if (existing) {
      if (existing.isAnonymous) {
        blockedSameBrowserUidRef.current = null;
        activeVerifiedUidRef.current = existing.uid;
        setUser(existing);
        setAuthReady(true);
        setAnonymousAuthErrorCode(null);
        return existing;
      }
      if (activeVerifiedUidRef.current === existing.uid) {
        return existing;
      }
    }

    if (inFlightGuestRef.current) {
      return inFlightGuestRef.current;
    }

    const task = (async (): Promise<User | null> => {
      try {
        const guestUser = await signInAsGuestAnonymously();
        anonymousDisabledRef.current = false;
        suppressAutoAnonymousRef.current = false;
        blockedSameBrowserUidRef.current = null;
        activeVerifiedUidRef.current = guestUser.uid;
        setAnonymousAuthErrorCode(null);
        setUser(guestUser);
        setAuthReady(true);
        if (!cloudReachableRef.current) {
          void recheckCloudConnection(true);
        }
        return guestUser;
      } catch (err) {
        const parsed = parseFirebaseAuthError(err);
        if (
          parsed.code === 'auth/operation-not-allowed' ||
          parsed.code === 'auth/admin-restricted-operation'
        ) {
          anonymousDisabledRef.current = true;
        }
        setAnonymousAuthErrorCode(parsed.code);
        console.warn('[FirebaseAuth] Anonymous guest sign-in warning:', parsed.code, parsed.message);
        return null;
      } finally {
        inFlightGuestRef.current = null;
      }
    })();

    inFlightGuestRef.current = task;
    return task;
  }, [recheckCloudConnection]);

  const verifyAndActivateSession = useCallback(
    async (candidateUser: User, explicitAttempt: boolean): Promise<boolean> => {
      const uid = candidateUser.uid;
      if (candidateUser.isAnonymous) {
        blockedSameBrowserUidRef.current = null;
        activeVerifiedUidRef.current = uid;
        suppressAutoAnonymousRef.current = false;
        setAnonymousAuthErrorCode(null);
        setUser(candidateUser);
        setAuthReady(true);
        if (!cloudReachableRef.current) {
          void recheckCloudConnection(true);
        }
        return true;
      }

      const existingPromise = inFlightClaimRef.current.get(uid);
      if (existingPromise) {
        return existingPromise;
      }

      const task = (async (): Promise<boolean> => {
        try {
          await claimUserSessionLock(uid);
          blockedSameBrowserUidRef.current = null;
          suppressAutoAnonymousRef.current = false;
          activeVerifiedUidRef.current = uid;
          setAnonymousAuthErrorCode(null);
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
            suppressAutoAnonymousRef.current = true;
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
            suppressAutoAnonymousRef.current = true;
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

    const unsubActivity = subscribeFirestoreActivity((timestampMs) => {
      lastVerifiedAtRef.current = timestampMs;
      cloudReachableRef.current = true;
      setCloudReachable(true);
      setLastSyncAt(timestampMs);
      const latestLatency = getLastKnownFirestoreLatencyMs();
      if (latestLatency !== null) {
        setCloudLatencyMs(latestLatency);
      }
    });

    const handleOffline = () => {
      cloudReachableRef.current = false;
      setCloudReachable(false);
    };

    const handleOnline = () => {
      if (exclusiveLiveRoomIdRef.current) {
        return;
      }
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
        } else if (
          ok &&
          !pendingUser &&
          !explicitAuthInProgressRef.current &&
          !suppressAutoAnonymousRef.current &&
          !anonymousDisabledRef.current
        ) {
          void signInAsGuest();
        }
      });
    };

    const handleVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (auth.currentUser) {
        void refreshFirebaseAuthToken(false);
      }
      if (exclusiveLiveRoomIdRef.current) {
        return;
      }
      void recheckCloudConnection(!cloudReachableRef.current);
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (isFirestoreInternalAssertionError(event.reason)) {
        event.preventDefault();
        console.warn('[AutoRecovery] Firestore internal state assertion caught; resetting client instance.');
        markFirestoreInstancePoisoned(getDb());
        void resetFirestoreInstance();
        return;
      }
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
      const rawErr = event.error ?? event.message;
      if (isFirestoreInternalAssertionError(rawErr)) {
        event.preventDefault();
        console.warn('[AutoRecovery] Firestore internal state assertion error caught; resetting client instance.');
        markFirestoreInstancePoisoned(getDb());
        void resetFirestoreInstance();
        return;
      }
      const { message, isTransientFirebaseOrNetwork } = normalizeRuntimeError(rawErr);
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
      window.addEventListener('offline', handleOffline);
      window.addEventListener('online', handleOnline);
      window.addEventListener('unhandledrejection', handleUnhandledRejection);
      window.addEventListener('error', handleWindowError);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisible);
    }

    let redirectSettled = false;
    let unmounted = false;

    // Capture any pending OAuth redirect sign-in BEFORE triggering anonymous guest fallback
    const redirectPromise = consumeGoogleRedirectResult()
      .then(async (redirectUser) => {
        if (unmounted) return null;
        if (redirectUser && !redirectUser.isAnonymous) {
          explicitAuthInProgressRef.current = true;
          try {
            const claimed = await verifyAndActivateSession(redirectUser, true);
            if (claimed) {
              await refreshFirebaseAuthToken(true);
              void recheckCloudConnection(true);
            }
          } finally {
            explicitAuthInProgressRef.current = false;
            setAuthReady(true);
          }
          return redirectUser;
        }
        return null;
      })
      .catch((err) => {
        if (unmounted) return null;
        const resolver = extractMultiFactorResolver(err);
        if (resolver) {
          suppressAutoAnonymousRef.current = true;
          setPendingMfaResolver(resolver);
          return null;
        }
        const parsed = parseFirebaseAuthError(err);
        if (parsed.code !== 'auth/no-current-user' && parsed.code !== 'auth/null-user') {
          setAuthError(parsed.message);
          setAuthErrorInfo(parsed);
        }
        return null;
      })
      .finally(() => {
        redirectSettled = true;
      });

    const unsub = onAuthStateChanged(
      auth,
      (nextUser) => {
        if (!nextUser) {
          activeVerifiedUidRef.current = null;
          blockedSameBrowserUidRef.current = null;
          setUser(null);

          const maybeStartGuest = () => {
            if (unmounted) return;
            setAuthReady(true);
            if (
              !auth.currentUser &&
              !explicitAuthInProgressRef.current &&
              !suppressAutoAnonymousRef.current &&
              !anonymousDisabledRef.current
            ) {
              void signInAsGuest();
            }
          };

          if (!redirectSettled) {
            void redirectPromise.then((resolvedRedirectUser) => {
              if (!resolvedRedirectUser) {
                maybeStartGuest();
              }
            });
            return;
          }

          maybeStartGuest();
          return;
        }

        // Skip duplicate verification while signInWithEmail / signInWithGoogle / redirect owns the claim
        if (explicitAuthInProgressRef.current) {
          return;
        }

        if (activeVerifiedUidRef.current === nextUser.uid) {
          setUser(nextUser);
          setAuthReady(true);
          return;
        }

        if (nextUser.isAnonymous) {
          activeVerifiedUidRef.current = nextUser.uid;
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
      unmounted = true;
      unsubActivity();
      unsub();
      if (typeof window !== 'undefined') {
        window.removeEventListener('offline', handleOffline);
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('unhandledrejection', handleUnhandledRejection);
        window.removeEventListener('error', handleWindowError);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisible);
      }
    };
  }, [recheckCloudConnection, signInAsGuest, verifyAndActivateSession]);

  // Enforce same-browser tab ownership locally (zero network traffic) and release lock on pagehide
  const registeredSessionUid = user && !user.isAnonymous ? user.uid : undefined;
  useEffect(() => {
    const uid = registeredSessionUid;
    if (!uid) return;

    const stopBrowserOwnership = startBrowserTabOwnership(uid, () => {
      void handleActiveSessionRevoked(uid, 'same_browser');
    });

    const handlePageHide = () => {
      void releaseUserSessionLock(uid);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', handlePageHide);
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handlePageHide);
      }
      stopBrowserOwnership();
    };
  }, [handleActiveSessionRevoked, registeredSessionUid]);

  // Remote session lease heartbeat & takeover listener (paused while exclusively bound to a live match room)
  useEffect(() => {
    const uid = registeredSessionUid;
    if (!uid || exclusiveLiveRoomId) return;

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

    return () => {
      globalThis.clearInterval(heartbeatId);
      unsubLock();
    };
  }, [exclusiveLiveRoomId, handleActiveSessionRevoked, registeredSessionUid]);

  // Adaptive exponential-backoff reconnect only while cloud connectivity is degraded, tab is visible, and outside an exclusive live room
  useEffect(() => {
    if (cloudReachable || exclusiveLiveRoomId) return;

    let cancelled = false;
    let attempt = 0;
    let timerId: ReturnType<typeof globalThis.setTimeout> | null = null;

    const scheduleNext = () => {
      if (cancelled) return;
      const baseDelay =
        FIRESTORE_RECONNECT_BACKOFF_MS[
          Math.min(attempt, FIRESTORE_RECONNECT_BACKOFF_MS.length - 1)
        ];
      const jitter = Math.round(Math.random() * 500);
      timerId = globalThis.setTimeout(async () => {
        if (cancelled) return;
        const online = typeof navigator === 'undefined' || navigator.onLine !== false;
        const visible =
          typeof document === 'undefined' || document.visibilityState !== 'hidden';
        if (online && visible) {
          attempt += 1;
          const ok = await recheckCloudConnection(true);
          if (ok || cancelled) return;
        }
        scheduleNext();
      }, baseDelay + jitter);
    };

    scheduleNext();
    return () => {
      cancelled = true;
      if (timerId !== null) {
        globalThis.clearTimeout(timerId);
      }
    };
  }, [cloudReachable, exclusiveLiveRoomId, recheckCloudConnection]);

  // Proactive Firebase Auth ID token refresh while user session is active
  useEffect(() => {
    if (!user) return;
    const tokenRefreshId = globalThis.setInterval(() => {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        void refreshFirebaseAuthToken(false);
      }
    }, AUTH_TOKEN_REFRESH_INTERVAL_MS);
    return () => globalThis.clearInterval(tokenRefreshId);
  }, [user]);

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<User | null> => {
      setAuthBusy(true);
      setAuthError(null);
      setAuthErrorInfo(null);
      setPendingMfaResolver(null);
      explicitAuthInProgressRef.current = true;
      try {
        const signedUser = await signInWithEmailRaw(email, password);
        const claimed = await verifyAndActivateSession(signedUser, true);
        setAuthReady(true);
        return claimed ? signedUser : null;
      } catch (err) {
        const resolver = extractMultiFactorResolver(err);
        if (resolver) {
          setPendingMfaResolver(resolver);
          return null;
        }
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

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthErrorInfo(null);
    setPendingMfaResolver(null);
    explicitAuthInProgressRef.current = true;
    try {
      const outcome = await signInWithGoogleAdaptive();
      if (outcome.redirected || !outcome.user) {
        return null;
      }
      const claimed = await verifyAndActivateSession(outcome.user, true);
      if (claimed) {
        await refreshFirebaseAuthToken(true);
        void recheckCloudConnection(true);
      }
      setAuthReady(true);
      return claimed ? outcome.user : null;
    } catch (err) {
      const resolver = extractMultiFactorResolver(err);
      if (resolver) {
        setPendingMfaResolver(resolver);
        return null;
      }
      const parsed = parseFirebaseAuthError(err);
      setAuthError(parsed.message);
      setAuthErrorInfo(parsed);
      return null;
    } finally {
      explicitAuthInProgressRef.current = false;
      setAuthBusy(false);
    }
  }, [recheckCloudConnection, verifyAndActivateSession]);

  const resolveMfaSignIn = useCallback(
    async (verificationCode: string): Promise<User | null> => {
      if (!pendingMfaResolver) return null;
      const totpHint =
        pendingMfaResolver.hints.find((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID) ??
        pendingMfaResolver.hints[0];
      if (!totpHint) {
        const parsed = parseFirebaseAuthError(new Error('No TOTP factor found on account.'));
        setAuthError(parsed.message);
        setAuthErrorInfo(parsed);
        return null;
      }

      setAuthBusy(true);
      setAuthError(null);
      setAuthErrorInfo(null);
      explicitAuthInProgressRef.current = true;
      try {
        const resolvedUser = await resolveTotpSignInChallenge(
          pendingMfaResolver,
          totpHint.uid,
          verificationCode
        );
        setPendingMfaResolver(null);
        const claimed = await verifyAndActivateSession(resolvedUser, true);
        setAuthReady(true);
        return claimed ? resolvedUser : null;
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
    [pendingMfaResolver, verifyAndActivateSession]
  );

  const cancelMfaSignIn = useCallback(() => {
    setPendingMfaResolver(null);
    setAuthError(null);
    setAuthErrorInfo(null);
  }, []);

  const refreshAuthUser = useCallback(async (): Promise<User | null> => {
    try {
      const reloaded = await reloadCurrentAuthUser();
      if (reloaded) {
        setUser(reloaded);
        setProfileTick((n) => n + 1);
      }
      return reloaded;
    } catch {
      return auth.currentUser;
    }
  }, []);

  const registerWithEmail = useCallback(
    async (email: string, password: string, displayName?: string): Promise<User | null> => {
      setAuthBusy(true);
      setAuthError(null);
      setAuthErrorInfo(null);
      setPendingMfaResolver(null);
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
    const current = auth.currentUser;
    const isRegistered = Boolean(current && !current.isAnonymous);
    const activeUid = activeVerifiedUidRef.current || current?.uid || '';

    if (isRegistered && activeUid && (await probeSameBrowserOwner(activeUid))) {
      // If another active tab owns IndexedDB auth, clear only local state instead of killing Tab 1
      blockedSameBrowserUidRef.current = null;
      activeVerifiedUidRef.current = null;
      setUser(null);
      setAuthError(null);
      setAuthErrorInfo(null);
      setPendingMfaResolver(null);
      return;
    }

    setAuthBusy(true);
    setAuthError(null);
    setAuthErrorInfo(null);
    setPendingMfaResolver(null);
    suppressAutoAnonymousRef.current = false;
    try {
      if (isRegistered && activeUid) {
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
    suppressAutoAnonymousRef.current = false;
    setAuthError(null);
    setAuthErrorInfo(null);
    setAnonymousAuthErrorCode(null);
  }, []);

  const enrolledMfaFactors = getEnrolledMfaFactors(user);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        cloudReachable,
        cloudLatencyMs,
        lastSyncAt,
        authBusy,
        authError,
        authErrorInfo,
        anonymousAuthErrorCode,
        enrolledMfaFactors,
        pendingMfaResolver,
        recheckCloudConnection,
        signInAsGuest,
        signInWithEmail,
        signInWithGoogle,
        resolveMfaSignIn,
        cancelMfaSignIn,
        refreshAuthUser,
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
        const isAssertion = isFirestoreInternalAssertionError(error);
        if (isAssertion) {
          markFirestoreInstancePoisoned(getDb());
        }
        const recover = isAssertion
          ? resetFirestoreInstance().then(() => refreshFirestoreConnection(true))
          : refreshFirestoreConnection();
        void recover.finally(() => {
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
