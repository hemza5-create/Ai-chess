import {
  doc,
  getDocFromServer,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  updateDoc,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  getDb,
  isFirestoreInstancePoisoned,
  isFirestoreInternalAssertionError,
  markFirestoreInstancePoisoned,
  resetFirestoreInstance,
  subscribeFirestoreReset,
} from './firebaseApp.ts';
import { detectClientPlatform } from '../utils/networkAndServer.ts';

const TAB_SESSION_STORAGE_KEY = 'cvsu_tab_session_id_v1';
const BROWSER_LOCK_PREFIX = 'cvsu_browser_tab_lock_v1_';
const BROADCAST_CHANNEL_NAME = 'cvsu-auth-session-lock-v1';

// Must match firestore.rules /userSessions/{uid} lease window (40,000ms)
export const SESSION_LEASE_MS = 40_000;
export const SESSION_HEARTBEAT_MS = 12_000;
const BROWSER_TAB_HEARTBEAT_MS = 2_000;
const BROWSER_TAB_LEASE_MS = 6_500;

export type SessionConflictOrigin = 'same_browser' | 'other_device';

export class AuthSessionConflictError extends Error {
  public readonly code = 'auth/session-already-active';
  public readonly origin: SessionConflictOrigin;

  constructor(origin: SessionConflictOrigin, message?: string) {
    super(
      message ||
        (origin === 'same_browser'
          ? 'هذا الحساب نشط بالفعل في نافذة أو علامة تبويب أخرى. يُمنع استخدام الحساب نفسه في أكثر من جلسة في آن واحد.'
          : 'هذا الحساب مستخدم حالياً من قِبل مستخدم أو جهاز آخر. يُمنع الدخول بنفس الحساب في آن واحد.')
    );
    this.name = 'AuthSessionConflictError';
    this.origin = origin;
  }
}

function generateSessionToken(prefix: string): string {
  const bytes = new Uint8Array(12);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

// Purely per-JS-runtime ID (never cloned by Chrome "Duplicate Tab")
const TAB_RUNTIME_ID = generateSessionToken('rt');
let inMemoryTabSessionId: string | null = null;

export function getClientTabSessionId(): string {
  if (inMemoryTabSessionId) return inMemoryTabSessionId;
  try {
    const existing = globalThis.sessionStorage?.getItem(TAB_SESSION_STORAGE_KEY) ?? '';
    if (/^[a-zA-Z0-9_-]{8,128}$/.test(existing)) {
      inMemoryTabSessionId = existing;
      return existing;
    }
  } catch {
    // ignore sessionStorage access errors
  }
  const created = generateSessionToken('sess');
  inMemoryTabSessionId = created;
  try {
    globalThis.sessionStorage?.setItem(TAB_SESSION_STORAGE_KEY, created);
  } catch {
    // ignore
  }
  return created;
}

export function rotateClientTabSessionId(): string {
  const created = generateSessionToken('sess');
  inMemoryTabSessionId = created;
  try {
    globalThis.sessionStorage?.setItem(TAB_SESSION_STORAGE_KEY, created);
  } catch {
    // ignore
  }
  return created;
}

export function getGuestPlayerId(): string {
  return `guest_${getClientTabSessionId()}`;
}

function toTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    const fn = (val as { toMillis?: unknown }).toMillis;
    if (typeof fn === 'function') {
      try {
        return Number((val as { toMillis: () => number }).toMillis()) || 0;
      } catch {
        return 0;
      }
    }
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Same-Browser Multi-Tab Guard (prevents Tab 2 from hijacking or calling shared
// IndexedDB signOut() on Tab 1)
// ---------------------------------------------------------------------------
interface StoredBrowserLock {
  runtimeId: string;
  sessionId: string;
  updatedAt: number;
}

function readBrowserLock(uid: string): StoredBrowserLock | null {
  try {
    const raw = globalThis.localStorage?.getItem(`${BROWSER_LOCK_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredBrowserLock>;
    if (
      typeof parsed.runtimeId === 'string' &&
      typeof parsed.sessionId === 'string' &&
      typeof parsed.updatedAt === 'number'
    ) {
      return parsed as StoredBrowserLock;
    }
    return null;
  } catch {
    return null;
  }
}

function writeBrowserLock(uid: string, sessionId: string): void {
  try {
    const payload: StoredBrowserLock = {
      runtimeId: TAB_RUNTIME_ID,
      sessionId,
      updatedAt: Date.now(),
    };
    globalThis.localStorage?.setItem(`${BROWSER_LOCK_PREFIX}${uid}`, JSON.stringify(payload));
  } catch {
    // ignore storage quota/access errors
  }
}

export function releaseBrowserTabLock(uid: string): void {
  if (!uid) return;
  try {
    const current = readBrowserLock(uid);
    if (!current || current.runtimeId === TAB_RUNTIME_ID) {
      globalThis.localStorage?.removeItem(`${BROWSER_LOCK_PREFIX}${uid}`);
    }
  } catch {
    // ignore
  }
  if (typeof globalThis.BroadcastChannel === 'function') {
    try {
      const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      ch.postMessage({ type: 'LOCK_RELEASED', uid, ownerRuntimeId: TAB_RUNTIME_ID });
      ch.close();
    } catch {
      // ignore
    }
  }
}

export async function probeSameBrowserOwner(uid: string): Promise<boolean> {
  if (!uid || typeof window === 'undefined') return false;

  const stored = readBrowserLock(uid);
  const storedHeldByOther = Boolean(
    stored &&
      stored.runtimeId !== TAB_RUNTIME_ID &&
      Date.now() - stored.updatedAt < BROWSER_TAB_LEASE_MS
  );

  if (typeof globalThis.BroadcastChannel !== 'function') {
    return storedHeldByOther;
  }

  return await new Promise<boolean>((resolve) => {
    let settled = false;
    let ch: BroadcastChannel | null = null;
    const finish = (ownedByOther: boolean) => {
      if (settled) return;
      settled = true;
      if (ch) {
        try {
          ch.close();
        } catch {
          // ignore
        }
      }
      resolve(ownedByOther);
    };

    try {
      ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      const reqId = generateSessionToken('req');
      ch.onmessage = (event: MessageEvent) => {
        const msg = event.data as
          | {
              type?: string;
              uid?: string;
              ownerRuntimeId?: string;
              requesterId?: string;
            }
          | undefined;
        if (!msg || msg.uid !== uid) return;
        if (
          msg.type === 'I_OWN' &&
          msg.ownerRuntimeId &&
          msg.ownerRuntimeId !== TAB_RUNTIME_ID &&
          (!msg.requesterId || msg.requesterId === reqId)
        ) {
          finish(true);
        }
      };
      ch.postMessage({
        type: 'WHO_OWNS',
        uid,
        requesterRuntimeId: TAB_RUNTIME_ID,
        requesterId: reqId,
      });
      globalThis.setTimeout(() => {
        // Fallback: if another live tab responded via localStorage heartbeat within lease
        finish(storedHeldByOther);
      }, 90);
    } catch {
      finish(storedHeldByOther);
    }
  });
}

export function startBrowserTabOwnership(
  uid: string,
  onDuplicateDetected?: () => void
): () => void {
  const sessionId = getClientTabSessionId();
  writeBrowserLock(uid, sessionId);

  const heartbeatId = globalThis.setInterval(() => {
    const current = readBrowserLock(uid);
    if (current && current.runtimeId !== TAB_RUNTIME_ID && Date.now() - current.updatedAt < BROWSER_TAB_LEASE_MS) {
      return;
    }
    writeBrowserLock(uid, sessionId);
  }, BROWSER_TAB_HEARTBEAT_MS);

  let ch: BroadcastChannel | null = null;
  if (typeof globalThis.BroadcastChannel === 'function') {
    try {
      ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      ch.onmessage = (event: MessageEvent) => {
        const msg = event.data as
          | {
              type?: string;
              uid?: string;
              requesterRuntimeId?: string;
              requesterId?: string;
              ownerRuntimeId?: string;
            }
          | undefined;
        if (!msg || msg.uid !== uid) return;
        if (msg.type === 'WHO_OWNS' && msg.requesterRuntimeId !== TAB_RUNTIME_ID) {
          ch?.postMessage({
            type: 'I_OWN',
            uid,
            ownerRuntimeId: TAB_RUNTIME_ID,
            requesterId: msg.requesterId,
          });
        } else if (
          msg.type === 'I_OWN' &&
          msg.ownerRuntimeId &&
          msg.ownerRuntimeId !== TAB_RUNTIME_ID
        ) {
          onDuplicateDetected?.();
        }
      };
    } catch {
      ch = null;
    }
  }

  return () => {
    globalThis.clearInterval(heartbeatId);
    if (ch) {
      try {
        ch.close();
      } catch {
        // ignore
      }
    }
    releaseBrowserTabLock(uid);
  };
}

// ---------------------------------------------------------------------------
// Pre-SignOut Cleanup Hook Registry (cancels waiting rooms / forfeits cleanly
// before releasing session lock and signing out of Firebase Auth)
// ---------------------------------------------------------------------------
type PreSignOutHook = (uid: string) => Promise<void> | void;
const preSignOutHooks = new Set<PreSignOutHook>();

export function registerPreSignOutCleanup(hook: PreSignOutHook): () => void {
  preSignOutHooks.add(hook);
  return () => {
    preSignOutHooks.delete(hook);
  };
}

export async function runPreSignOutCleanups(uid: string): Promise<void> {
  if (!uid || preSignOutHooks.size === 0) return;
  for (const hook of Array.from(preSignOutHooks)) {
    try {
      await hook(uid);
    } catch {
      // Best-effort cleanup before sign-out
    }
  }
}

// ---------------------------------------------------------------------------
// Firestore Distributed Lock (/userSessions/{uid})
// ---------------------------------------------------------------------------
export async function claimUserSessionLock(uid: string): Promise<string> {
  if (!uid || !auth.currentUser || auth.currentUser.uid !== uid) {
    throw new Error('Authentication required before claiming session lock.');
  }

  const sameBrowserConflict = await probeSameBrowserOwner(uid);
  if (sameBrowserConflict) {
    // Rotate cloned sessionStorage token (e.g. Chrome "Duplicate Tab") so Tab 2 cannot share Tab 1's ID
    rotateClientTabSessionId();
    throw new AuthSessionConflictError('same_browser');
  }

  const sessionId = getClientTabSessionId();
  const platform = detectClientPlatform();
  const firestore = getDb();
  const sessionRef = doc(firestore, 'userSessions', uid);

  try {
    await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(sessionRef);
      if (!snap.exists()) {
        tx.set(sessionRef, {
          uid,
          sessionId,
          active: true,
          platform,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return;
      }

      const data = snap.data() as Record<string, unknown>;
      const existingSessionId = typeof data.sessionId === 'string' ? data.sessionId : '';
      const isActive = data.active === true;
      const updatedAtMs = toTimestampMs(data.updatedAt);

      if (existingSessionId === sessionId) {
        tx.update(sessionRef, {
          active: true,
          platform,
          updatedAt: serverTimestamp(),
        });
        return;
      }

      if (!isActive) {
        tx.update(sessionRef, {
          sessionId,
          active: true,
          platform,
          updatedAt: serverTimestamp(),
        });
        return;
      }

      // Check local age hint first to fail fast before hitting Firestore rule rejection
      if (updatedAtMs > 0 && Math.abs(Date.now() - updatedAtMs) < SESSION_LEASE_MS) {
        throw new AuthSessionConflictError('other_device');
      }

      // If lease appears stale or client clock differs, let Firestore server request.time decide authoritatively
      tx.update(sessionRef, {
        sessionId,
        active: true,
        platform,
        updatedAt: serverTimestamp(),
      });
    });

    writeBrowserLock(uid, sessionId);
    return sessionId;
  } catch (err) {
    if (err instanceof AuthSessionConflictError) {
      throw err;
    }
    const code =
      err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
        ? (err as { code: string }).code
        : '';
    if (code === 'permission-denied') {
      throw new AuthSessionConflictError('other_device');
    }
    throw err;
  }
}

export async function heartbeatUserSessionLock(uid: string): Promise<'ok' | 'conflict' | 'error'> {
  if (!uid || !auth.currentUser || auth.currentUser.uid !== uid) {
    return 'error';
  }
  const firestore = getDb();
  if (isFirestoreInstancePoisoned(firestore)) {
    return 'error';
  }
  const sessionId = getClientTabSessionId();
  const platform = detectClientPlatform();
  const sessionRef = doc(firestore, 'userSessions', uid);

  try {
    const snap = await getDocFromServer(sessionRef);
    if (!snap.exists()) {
      await claimUserSessionLock(uid);
      return 'ok';
    }
    const data = snap.data() as Record<string, unknown>;
    if (data.active === true && typeof data.sessionId === 'string' && data.sessionId !== sessionId) {
      return 'conflict';
    }
    await updateDoc(sessionRef, {
      sessionId,
      active: true,
      platform,
      updatedAt: serverTimestamp(),
    });
    writeBrowserLock(uid, sessionId);
    return 'ok';
  } catch (err) {
    if (err instanceof AuthSessionConflictError) {
      return 'conflict';
    }
    const code =
      err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
        ? (err as { code: string }).code
        : '';
    if (code === 'permission-denied') {
      return 'conflict';
    }
    return 'error';
  }
}

export async function releaseUserSessionLock(uid: string): Promise<void> {
  if (!uid) return;
  releaseBrowserTabLock(uid);
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    return;
  }
  const sessionId = getClientTabSessionId();
  const platform = detectClientPlatform();
  const firestore = getDb();
  if (isFirestoreInstancePoisoned(firestore)) {
    return;
  }
  const sessionRef = doc(firestore, 'userSessions', uid);
  try {
    await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(sessionRef);
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      if (data.sessionId !== sessionId || data.active !== true) return;
      tx.update(sessionRef, {
        active: false,
        platform,
        updatedAt: serverTimestamp(),
      });
    });
  } catch {
    // Best-effort release on sign-out / unload
  }
}

export function subscribeUserSessionLock(
  uid: string,
  onConflict: () => void
): Unsubscribe {
  const sessionId = getClientTabSessionId();
  let disposed = false;
  let activeUnsub: Unsubscribe | null = null;
  let attachedDb: Firestore | null = null;

  const cleanupListener = () => {
    const unsubToCall = activeUnsub;
    const dbForListener = attachedDb;
    activeUnsub = null;
    attachedDb = null;
    if (unsubToCall && dbForListener && !isFirestoreInstancePoisoned(dbForListener)) {
      try {
        unsubToCall();
      } catch {
        // ignore unsubscribe cleanup issues
      }
    }
  };

  const attach = () => {
    if (disposed) return;
    cleanupListener();

    const currentDb = getDb();
    if (isFirestoreInstancePoisoned(currentDb)) {
      return;
    }

    attachedDb = currentDb;
    const sessionRef = doc(currentDb, 'userSessions', uid);
    try {
      activeUnsub = onSnapshot(
        sessionRef,
        { includeMetadataChanges: true },
        (snap) => {
          if (disposed || !snap.exists() || snap.metadata.fromCache) return;
          const data = snap.data() as Record<string, unknown>;
          if (
            data.active === true &&
            typeof data.sessionId === 'string' &&
            data.sessionId !== sessionId
          ) {
            onConflict();
          }
        },
        (err) => {
          if (!disposed && isFirestoreInternalAssertionError(err)) {
            markFirestoreInstancePoisoned(attachedDb ?? currentDb);
            cleanupListener();
            void resetFirestoreInstance();
          }
        }
      );
    } catch (err) {
      activeUnsub = null;
      if (isFirestoreInternalAssertionError(err)) {
        markFirestoreInstancePoisoned(currentDb);
        void resetFirestoreInstance();
      }
    }
  };

  attach();
  const unsubReset = subscribeFirestoreReset(() => {
    attach();
  });

  return () => {
    disposed = true;
    unsubReset();
    cleanupListener();
  };
}
