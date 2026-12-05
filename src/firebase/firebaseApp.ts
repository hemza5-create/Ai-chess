import {
  getToken as getAppCheckTokenRaw,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  ReCaptchaV3Provider,
  type AppCheck,
} from 'firebase/app-check';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, firebaseApp as app } from '../auth.ts';

const configuredAppCheckSiteKey = (
  (import.meta.env?.VITE_FIREBASE_APP_CHECK_SITE_KEY as string | undefined) ||
  firebaseConfig.recaptchaSiteKey ||
  (import.meta.env?.VITE_RECAPTCHA_SITE_KEY as string | undefined) ||
  ''
).trim();

let appCheckInstance: AppCheck | null = null;
if (typeof window !== 'undefined' && configuredAppCheckSiteKey.length >= 16) {
  try {
    const provider =
      import.meta.env?.VITE_FIREBASE_APP_CHECK_PROVIDER === 'v3'
        ? new ReCaptchaV3Provider(configuredAppCheckSiteKey)
        : new ReCaptchaEnterpriseProvider(configuredAppCheckSiteKey);
    appCheckInstance = initializeAppCheck(app, {
      provider,
      isTokenAutoRefreshEnabled: true,
    });
  } catch {
    appCheckInstance = null;
  }
}

export function getAppCheckStatus(): { enabled: boolean; siteKeyConfigured: boolean } {
  return {
    enabled: Boolean(appCheckInstance),
    siteKeyConfigured: configuredAppCheckSiteKey.length >= 16,
  };
}

export async function getAppCheckHeaderToken(): Promise<string | null> {
  if (!appCheckInstance) return null;
  try {
    const res = await getAppCheckTokenRaw(appCheckInstance, false);
    return res?.token || null;
  } catch {
    return null;
  }
}

export async function getFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  const current = auth.currentUser;
  if (!current) return null;
  try {
    return await current.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export async function refreshFirebaseAuthToken(): Promise<boolean> {
  const current = auth.currentUser;
  if (!current) return true;
  try {
    await current.getIdToken(true);
    return true;
  } catch {
    return false;
  }
}

function createResilientFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: memoryLocalCache(),
        experimentalAutoDetectLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db: Firestore = createResilientFirestore();
export { auth };

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ? '***REDACTED***' : null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: null,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
        ? (error as { code: string }).code
        : '';
    const message = error instanceof Error ? error.message : String(error);

    if (
      code === 'unavailable' ||
      code === 'not-found' ||
      code === 'failed-precondition' ||
      message.toLowerCase().includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration (Firestore unreachable or offline):', code || message);
      return false;
    }

    if (code === 'permission-denied' || message.includes('permission-denied')) {
      return true;
    }

    console.warn('Firestore connection check returned unexpected error:', code || message);
    return false;
  }
}

export async function refreshFirestoreConnection(): Promise<boolean> {
  const alreadyReachable = await testFirestoreConnection();
  if (alreadyReachable) {
    return true;
  }
  try {
    await enableNetwork(db).catch(() => undefined);
  } catch {
    // ignore enableNetwork errors when recovering connectivity
  }
  return testFirestoreConnection();
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function registerWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<User> {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const cleanedName = displayName?.trim().slice(0, 24);
  if (cleanedName) {
    await updateProfile(result.user, { displayName: cleanedName }).catch(() => undefined);
    await result.user.reload().catch(() => undefined);
  }
  return result.user;
}

export async function updateFirebaseDisplayName(displayName: string): Promise<string | null> {
  const currentUser = auth.currentUser;
  const cleanedName = displayName.trim().slice(0, 24);
  if (!currentUser || !cleanedName) return null;
  await updateProfile(currentUser, { displayName: cleanedName });
  await currentUser.reload().catch(() => undefined);
  return currentUser.displayName?.trim().slice(0, 24) || cleanedName;
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export interface ParsedFirebaseAuthError {
  code: string;
  message: string;
  hostname: string;
  consoleUrl: string;
}

export function parseFirebaseAuthError(err: unknown): ParsedFirebaseAuthError {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const rawCode =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const hostname =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'localhost';
  const consoleUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  const knownCodes = [
    'auth/unauthorized-domain',
    'auth/network-request-failed',
    'auth/operation-not-supported-in-this-environment',
    'auth/operation-not-allowed',
    'auth/invalid-email',
    'auth/invalid-credential',
    'auth/wrong-password',
    'auth/user-not-found',
    'auth/email-already-in-use',
    'auth/weak-password',
    'auth/too-many-requests',
  ];

  const matchedKnownCode = knownCodes.find((candidate) => rawMessage.includes(candidate));
  const code = rawCode || matchedKnownCode || 'auth/unknown';

  return {
    code,
    message: rawMessage || 'Authentication failed.',
    hostname,
    consoleUrl,
  };
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;
export const FIREBASE_AUTH_DOMAIN = firebaseConfig.authDomain;
export const FIREBASE_OAUTH_CLIENT_ID = firebaseConfig.oAuthClientId;
