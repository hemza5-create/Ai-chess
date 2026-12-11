import {
  buildApiUrl,
  buildWebSocketUrl,
  DEFAULT_EXTERNAL_SERVER_ID,
  getAuthorizedClientHeaders,
  getConfiguredApiRoutes,
  getStoredExternalServerId,
  invalidateScopedRelayToken,
  issueScopedRelayToken,
  normalizeServerId,
  syncEstimatedServerTimestampMs,
} from './networkAndServer.ts';
import type {
  ClientPlatform,
  OnlineLeaderboardSnapshot,
  OnlineMatchmakingStatus,
  OnlinePlayerProfile,
  OnlineRoomState,
  OnlineRoomSummary,
  OnlineTimeControlId,
  PlatformFilter,
} from '../types/onlineChess.ts';

export type OnlineWsServerFrame =
  | {
      type: 'welcome';
      selfProfile: OnlinePlayerProfile;
      rooms: OnlineRoomSummary[];
      leaderboard: OnlineLeaderboardSnapshot;
      activeRoom: OnlineRoomState | null;
      matchmaking: OnlineMatchmakingStatus;
      serverTime?: number;
    }
  | { type: 'profile:updated'; profile: OnlinePlayerProfile }
  | { type: 'room:state'; room: OnlineRoomState; serverTime?: number }
  | { type: 'room:closed'; roomId: string; reason: 'abandoned' | 'cancelled' }
  | { type: 'match:found'; room: OnlineRoomState }
  | { type: 'lobby:update'; rooms: OnlineRoomSummary[] }
  | { type: 'leaderboard:update'; leaderboard: OnlineLeaderboardSnapshot }
  | { type: 'matchmaking:status'; status: OnlineMatchmakingStatus }
  | { type: 'pong'; ts?: number; serverTime?: number }
  | { type: 'error'; code: string; message: string; roomId?: string };

export interface OnlineWsIdentity {
  playerId: string;
  sessionId: string;
  name: string;
  country: string;
  platform: ClientPlatform;
  getFirebaseToken?: () => Promise<string | null>;
  initialRoomId?: string;
}

export interface OnlineWsCallbacks {
  onStatusChange?: (status: 'connecting' | 'connected' | 'reconnecting' | 'disconnected') => void;
  onWelcome?: (payload: Extract<OnlineWsServerFrame, { type: 'welcome' }>) => void;
  onProfileUpdated?: (profile: OnlinePlayerProfile) => void;
  onRoomState?: (room: OnlineRoomState) => void;
  onRoomClosed?: (roomId: string, reason: 'abandoned' | 'cancelled') => void;
  onMatchFound?: (room: OnlineRoomState) => void;
  onLobbyUpdate?: (rooms: OnlineRoomSummary[]) => void;
  onLeaderboardUpdate?: (leaderboard: OnlineLeaderboardSnapshot) => void;
  onMatchmakingStatus?: (status: OnlineMatchmakingStatus) => void;
  onServerError?: (err: { code: string; message: string; roomId?: string }) => void;
  onSessionConflict?: (message: string) => void;
}

const WS_RECONNECT_BACKOFF_MS = [200, 500, 1000, 2000, 4000, 6500] as const;

export class OnlineChessWsClient {
  private ws: WebSocket | null = null;
  private disposed = false;
  private reconnectTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private heartbeatInterval: ReturnType<typeof globalThis.setInterval> | null = null;
  private pongTimeoutTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private onlineListener: (() => void) | null = null;
  private visibilityListener: (() => void) | null = null;
  private reconnectAttempt = 0;
  private isAuthenticated = false;
  private hasConnectedOnce = false;
  private forceTokenRefresh = false;
  private activeRoomId: string | null = null;
  private pendingRoomFrames: Array<{ roomId: string; payload: Record<string, unknown>; queuedAt: number }> = [];
  private readonly externalServerUrl: string;
  private readonly externalServerId: string;
  private readonly identity: OnlineWsIdentity;
  private readonly callbacks: OnlineWsCallbacks;

  constructor(
    externalServerUrl: string,
    externalServerId: string,
    identity: OnlineWsIdentity,
    callbacks: OnlineWsCallbacks
  ) {
    this.externalServerUrl = externalServerUrl;
    this.externalServerId =
      normalizeServerId(externalServerId || getStoredExternalServerId()) ||
      DEFAULT_EXTERNAL_SERVER_ID;
    this.identity = { ...identity };
    this.activeRoomId = identity.initialRoomId ?? null;
    this.callbacks = callbacks;
    this.registerBrowserWakeHandlers();
  }

  public updateIdentityDraft(next: Partial<Pick<OnlineWsIdentity, 'name' | 'country' | 'platform'>>): void {
    if (next.name !== undefined) this.identity.name = next.name;
    if (next.country !== undefined) this.identity.country = next.country;
    if (next.platform !== undefined) this.identity.platform = next.platform;
  }

  public setExclusiveRoomId(roomId: string | null): void {
    const normalized = roomId ? roomId.trim() || null : null;
    const prev = this.activeRoomId;
    if (prev === normalized) return;
    this.activeRoomId = normalized;
    if (normalized) {
      this.pendingRoomFrames = this.pendingRoomFrames.filter((item) => item.roomId === normalized);
    } else if (prev !== null && this.isConnected()) {
      this.requestSync();
    }
  }

  public isConnected(): boolean {
    return this.isAuthenticated && this.ws?.readyState === WebSocket.OPEN;
  }

  public connect(): void {
    if (this.disposed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    void this.openSocket();
  }

  private registerBrowserWakeHandlers(): void {
    if (typeof window !== 'undefined') {
      this.onlineListener = () => {
        if (this.disposed) return;
        this.wakeAndSync();
      };
      window.addEventListener('online', this.onlineListener);
    }
    if (typeof document !== 'undefined') {
      this.visibilityListener = () => {
        if (this.disposed || document.visibilityState === 'hidden') return;
        this.wakeAndSync();
      };
      document.addEventListener('visibilitychange', this.visibilityListener);
    }
  }

  private unregisterBrowserWakeHandlers(): void {
    if (this.onlineListener && typeof window !== 'undefined') {
      window.removeEventListener('online', this.onlineListener);
      this.onlineListener = null;
    }
    if (this.visibilityListener && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }
  }

  private wakeAndSync(): void {
    if (this.isConnected()) {
      this.sendHeartbeatPing();
      this.requestSync(this.activeRoomId ?? undefined);
      return;
    }
    if (this.reconnectTimer) {
      globalThis.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
      this.reconnectAttempt = 0;
      void this.openSocket();
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatInterval = globalThis.setInterval(() => {
      if (this.disposed || !this.isConnected()) return;
      this.sendHeartbeatPing();
    }, 15_000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatInterval) {
      globalThis.clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    if (this.pongTimeoutTimer) {
      globalThis.clearTimeout(this.pongTimeoutTimer);
      this.pongTimeoutTimer = null;
    }
  }

  private sendHeartbeatPing(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.pongTimeoutTimer) {
      globalThis.clearTimeout(this.pongTimeoutTimer);
      this.pongTimeoutTimer = null;
    }
    const sentAt = Date.now();
    this.sendRaw({ type: 'ping', ts: sentAt });
    this.pongTimeoutTimer = globalThis.setTimeout(() => {
      this.pongTimeoutTimer = null;
      if (this.disposed || !this.ws) return;
      try {
        this.ws.close(4008, 'heartbeat_timeout');
      } catch {
        // ignore
      }
    }, 5000);
  }

  private flushPendingRoomFrames(confirmedRoomId: string | null): void {
    if (this.pendingRoomFrames.length === 0) return;
    const now = Date.now();
    const toFlush = this.pendingRoomFrames;
    this.pendingRoomFrames = [];
    for (const item of toFlush) {
      if (now - item.queuedAt > 6000) continue;
      if (confirmedRoomId && item.roomId !== confirmedRoomId) continue;
      this.sendRaw(item.payload);
    }
  }

  private async openSocket(): Promise<void> {
    if (this.disposed) return;
    const baseWsUrl = buildWebSocketUrl('/ws/online-chess', this.externalServerUrl);
    if (!baseWsUrl) {
      this.callbacks.onStatusChange?.('disconnected');
      return;
    }

    this.callbacks.onStatusChange?.(this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting');

    const forceRefresh = this.forceTokenRefresh;
    this.forceTokenRefresh = false;

    const [wsToken, firebaseToken] = await Promise.all([
      issueScopedRelayToken('online:ws', this.externalServerUrl, this.externalServerId, forceRefresh),
      this.identity.getFirebaseToken ? this.identity.getFirebaseToken().catch(() => null) : Promise.resolve(null),
    ]);

    if (this.disposed) return;

    if (!wsToken) {
      this.forceTokenRefresh = true;
      this.scheduleReconnect();
      return;
    }

    let finalUrl = baseWsUrl;
    try {
      const parsed = new URL(baseWsUrl);
      parsed.searchParams.set('serverId', this.externalServerId);
      parsed.searchParams.set('token', wsToken);
      finalUrl = parsed.toString();
    } catch {
      this.callbacks.onStatusChange?.('disconnected');
      return;
    }

    let socket: WebSocket;
    try {
      socket = new WebSocket(finalUrl);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws = socket;

    socket.onopen = () => {
      if (this.disposed || this.ws !== socket) {
        try {
          socket.close(1000, 'disposed');
        } catch {
          // ignore
        }
        return;
      }
      this.sendRaw({
        type: 'hello',
        serverId: this.externalServerId,
        firebaseToken: firebaseToken || undefined,
        sessionId: this.identity.sessionId,
        playerId: this.identity.playerId,
        name: this.identity.name,
        country: this.identity.country,
        platform: this.identity.platform,
        roomId: this.activeRoomId || this.identity.initialRoomId,
      });
    };

    socket.onmessage = (event) => {
      if (this.disposed || this.ws !== socket) return;
      if (this.pongTimeoutTimer) {
        globalThis.clearTimeout(this.pongTimeoutTimer);
        this.pongTimeoutTimer = null;
      }
      let frame: OnlineWsServerFrame;
      try {
        frame = JSON.parse(String(event.data)) as OnlineWsServerFrame;
      } catch {
        return;
      }
      if (!frame || typeof frame !== 'object' || typeof frame.type !== 'string') return;

      switch (frame.type) {
        case 'pong':
          if (typeof frame.serverTime === 'number') {
            const rtt = typeof frame.ts === 'number' ? Math.max(0, Date.now() - frame.ts) : 0;
            syncEstimatedServerTimestampMs(frame.serverTime, rtt);
          }
          break;
        case 'welcome': {
          this.isAuthenticated = true;
          this.hasConnectedOnce = true;
          this.reconnectAttempt = 0;
          const prevBoundRoomId = this.activeRoomId;
          const serverRoom = frame.activeRoom;
          if (prevBoundRoomId) {
            this.activeRoomId =
              serverRoom && serverRoom.roomId === prevBoundRoomId && serverRoom.status !== 'finished'
                ? serverRoom.roomId
                : null;
          } else {
            this.activeRoomId = serverRoom && serverRoom.status !== 'finished' ? serverRoom.roomId : null;
          }
          if (typeof frame.serverTime === 'number') {
            syncEstimatedServerTimestampMs(frame.serverTime);
          }
          this.startHeartbeat();
          this.callbacks.onStatusChange?.('connected');
          this.callbacks.onWelcome?.(
            prevBoundRoomId && serverRoom && serverRoom.roomId !== prevBoundRoomId
              ? { ...frame, activeRoom: null }
              : frame
          );
          this.flushPendingRoomFrames(this.activeRoomId);
          break;
        }
        case 'profile:updated':
          if (this.activeRoomId) break;
          this.callbacks.onProfileUpdated?.(frame.profile);
          break;
        case 'room:state':
          if (this.activeRoomId && frame.room.roomId !== this.activeRoomId) {
            break;
          }
          this.activeRoomId = frame.room.status === 'finished' ? null : frame.room.roomId;
          if (typeof frame.serverTime === 'number') {
            syncEstimatedServerTimestampMs(frame.serverTime);
          }
          this.callbacks.onRoomState?.(frame.room);
          break;
        case 'room:closed':
          if (this.activeRoomId && frame.roomId !== this.activeRoomId) {
            break;
          }
          if (this.activeRoomId === frame.roomId) {
            this.activeRoomId = null;
          }
          this.pendingRoomFrames = this.pendingRoomFrames.filter((item) => item.roomId !== frame.roomId);
          this.callbacks.onRoomClosed?.(frame.roomId, frame.reason);
          break;
        case 'match:found':
          if (this.activeRoomId && frame.room.roomId !== this.activeRoomId) {
            break;
          }
          this.activeRoomId = frame.room.status === 'finished' ? null : frame.room.roomId;
          this.pendingRoomFrames = this.pendingRoomFrames.filter((item) => item.roomId === frame.room.roomId);
          this.callbacks.onMatchFound?.(frame.room);
          break;
        case 'lobby:update':
          if (this.activeRoomId) break;
          this.callbacks.onLobbyUpdate?.(frame.rooms);
          break;
        case 'leaderboard:update':
          if (this.activeRoomId) break;
          this.callbacks.onLeaderboardUpdate?.(frame.leaderboard);
          break;
        case 'matchmaking:status':
          if (this.activeRoomId) break;
          this.callbacks.onMatchmakingStatus?.(frame.status);
          break;
        case 'error':
          if (frame.code === 'account_already_in_use') {
            this.callbacks.onSessionConflict?.(frame.message);
          } else {
            if (this.activeRoomId && frame.roomId && frame.roomId !== this.activeRoomId) {
              break;
            }
            this.callbacks.onServerError?.({
              code: frame.code,
              message: frame.message,
              roomId: frame.roomId,
            });
          }
          break;
      }
    };

    socket.onclose = (event) => {
      if (this.ws === socket) {
        this.ws = null;
      }
      this.stopHeartbeat();
      const wasAuthenticated = this.isAuthenticated;
      this.isAuthenticated = false;
      if (this.disposed) {
        this.callbacks.onStatusChange?.('disconnected');
        return;
      }
      if (!wasAuthenticated) {
        this.forceTokenRefresh = true;
        invalidateScopedRelayToken('online:ws', this.externalServerUrl, this.externalServerId);
      }
      if (event.code === 4009) {
        this.callbacks.onStatusChange?.('disconnected');
        this.callbacks.onSessionConflict?.(
          'هذا الحساب قيد الاستخدام حالياً من قِبل مستخدم أو جلسة أخرى.'
        );
        return;
      }
      if (event.code === 4001 || event.code === 4003) {
        this.callbacks.onStatusChange?.('disconnected');
        return;
      }
      this.scheduleReconnect();
    };

    socket.onerror = () => {
      // Handled by onclose
    };
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer) return;
    if (!this.hasConnectedOnce && this.reconnectAttempt >= 1) {
      this.callbacks.onStatusChange?.('disconnected');
      return;
    }
    this.callbacks.onStatusChange?.('reconnecting');
    const delay =
      WS_RECONNECT_BACKOFF_MS[Math.min(this.reconnectAttempt, WS_RECONNECT_BACKOFF_MS.length - 1)];
    this.reconnectAttempt += 1;
    this.reconnectTimer = globalThis.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.disposed) {
        void this.openSocket();
      }
    }, delay);
  }

  private sendRaw(payload: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  private sendRoomFrameOrQueue(roomId: string, payload: Record<string, unknown>): boolean {
    if (this.activeRoomId && roomId !== this.activeRoomId) {
      return false;
    }
    if (this.isConnected() && this.sendRaw(payload)) {
      return true;
    }
    if (!this.disposed && this.hasConnectedOnce && roomId) {
      this.pendingRoomFrames.push({ roomId, payload, queuedAt: Date.now() });
      if (this.pendingRoomFrames.length > 16) {
        this.pendingRoomFrames = this.pendingRoomFrames.slice(-16);
      }
      this.connect();
      return true;
    }
    return false;
  }

  public updateProfile(name: string, country: string, platform: ClientPlatform): boolean {
    this.updateIdentityDraft({ name, country, platform });
    return this.sendRaw({ type: 'update_profile', name, country, platform });
  }

  public findMatch(
    timeControlId: OnlineTimeControlId,
    targetPlatform: PlatformFilter,
    targetCountry: string
  ): boolean {
    return this.sendRaw({
      type: 'find_match',
      timeControlId,
      targetPlatform,
      targetCountry,
    });
  }

  public cancelMatch(): boolean {
    return this.sendRaw({ type: 'cancel_match' });
  }

  public createRoom(
    title: string,
    timeControlId: OnlineTimeControlId,
    preferredSide: 'random' | 'w' | 'b',
    isPrivate: boolean
  ): boolean {
    return this.sendRaw({
      type: 'create_room',
      title,
      timeControlId,
      preferredSide,
      isPrivate,
    });
  }

  public joinRoom(roomIdOrCode: string, asSpectator = false): boolean {
    return this.sendRaw({
      type: 'join_room',
      roomIdOrCode,
      asSpectator,
    });
  }

  public leaveRoom(): boolean {
    this.activeRoomId = null;
    this.pendingRoomFrames = [];
    return this.sendRaw({ type: 'leave_room' });
  }

  public makeMove(
    roomId: string,
    from: string,
    to: string,
    promotion?: string,
    clientMoveId?: string
  ): boolean {
    return this.sendRoomFrameOrQueue(roomId, {
      type: 'make_move',
      roomId,
      from,
      to,
      promotion,
      clientMoveId,
    });
  }

  public resign(roomId: string): boolean {
    return this.sendRoomFrameOrQueue(roomId, { type: 'resign', roomId });
  }

  public offerDraw(roomId: string): boolean {
    return this.sendRoomFrameOrQueue(roomId, { type: 'offer_draw', roomId });
  }

  public respondDraw(roomId: string, accept: boolean): boolean {
    return this.sendRoomFrameOrQueue(roomId, { type: 'respond_draw', roomId, accept });
  }

  public sendChat(roomId: string, text: string): boolean {
    return this.sendRoomFrameOrQueue(roomId, { type: 'send_chat', roomId, text });
  }

  public requestSync(roomId?: string): boolean {
    const scopedRoomId = this.activeRoomId ?? roomId;
    return this.sendRaw({ type: 'request_sync', roomId: scopedRoomId });
  }

  public dispose(leaveActiveRoomFirst = false): void {
    this.disposed = true;
    this.isAuthenticated = false;
    this.pendingRoomFrames = [];
    this.stopHeartbeat();
    this.unregisterBrowserWakeHandlers();
    if (this.reconnectTimer) {
      globalThis.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      if (leaveActiveRoomFirst && this.ws.readyState === WebSocket.OPEN) {
        this.sendRaw({ type: 'leave_room' });
      }
      try {
        this.ws.close(1000, 'client_dispose');
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}

export async function sendKeepaliveRoomLeave(options: {
  playerId: string;
  sessionId: string;
  externalServerUrl?: string;
  externalServerId?: string;
  firebaseIdToken?: string | null;
}): Promise<void> {
  const url = buildApiUrl(getConfiguredApiRoutes().onlineLeave, options.externalServerUrl);
  if (!url || !options.playerId || !options.sessionId) return;
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(await getAuthorizedClientHeaders(options.externalServerUrl, options.externalServerId)),
    };
    if (options.firebaseIdToken) {
      headers['X-Firebase-Id-Token'] = options.firebaseIdToken;
    }
    await fetch(url, {
      method: 'POST',
      keepalive: true,
      headers,
      body: JSON.stringify({
        playerId: options.playerId,
        sessionId: options.sessionId,
      }),
    });
  } catch {
    // Best-effort unload leave cleanup
  }
}
