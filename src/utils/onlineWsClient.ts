import {
  buildApiUrl,
  buildWebSocketUrl,
  DEFAULT_EXTERNAL_SERVER_ID,
  getAuthorizedClientHeaders,
  getConfiguredApiRoutes,
  getStoredExternalServerId,
  issueScopedRelayToken,
  normalizeServerId,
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
    }
  | { type: 'profile:updated'; profile: OnlinePlayerProfile }
  | { type: 'room:state'; room: OnlineRoomState }
  | { type: 'room:closed'; roomId: string; reason: 'abandoned' | 'cancelled' }
  | { type: 'match:found'; room: OnlineRoomState }
  | { type: 'lobby:update'; rooms: OnlineRoomSummary[] }
  | { type: 'leaderboard:update'; leaderboard: OnlineLeaderboardSnapshot }
  | { type: 'matchmaking:status'; status: OnlineMatchmakingStatus }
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

export class OnlineChessWsClient {
  private ws: WebSocket | null = null;
  private disposed = false;
  private reconnectTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private reconnectAttempt = 0;
  private isAuthenticated = false;
  private hasConnectedOnce = false;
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
    this.callbacks = callbacks;
  }

  public updateIdentityDraft(next: Partial<Pick<OnlineWsIdentity, 'name' | 'country' | 'platform'>>): void {
    if (next.name !== undefined) this.identity.name = next.name;
    if (next.country !== undefined) this.identity.country = next.country;
    if (next.platform !== undefined) this.identity.platform = next.platform;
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

  private async openSocket(): Promise<void> {
    if (this.disposed) return;
    const baseWsUrl = buildWebSocketUrl('/ws/online-chess', this.externalServerUrl);
    if (!baseWsUrl) {
      this.callbacks.onStatusChange?.('disconnected');
      return;
    }

    this.callbacks.onStatusChange?.(this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting');

    const [wsToken, firebaseToken] = await Promise.all([
      issueScopedRelayToken('online:ws', this.externalServerUrl, this.externalServerId),
      this.identity.getFirebaseToken ? this.identity.getFirebaseToken().catch(() => null) : Promise.resolve(null),
    ]);

    if (this.disposed) return;

    if (!wsToken) {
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
        roomId: this.identity.initialRoomId,
      });
    };

    socket.onmessage = (event) => {
      if (this.disposed || this.ws !== socket) return;
      let frame: OnlineWsServerFrame;
      try {
        frame = JSON.parse(String(event.data)) as OnlineWsServerFrame;
      } catch {
        return;
      }
      if (!frame || typeof frame !== 'object' || typeof frame.type !== 'string') return;

      switch (frame.type) {
        case 'welcome':
          this.isAuthenticated = true;
          this.hasConnectedOnce = true;
          this.reconnectAttempt = 0;
          this.callbacks.onStatusChange?.('connected');
          this.callbacks.onWelcome?.(frame);
          break;
        case 'profile:updated':
          this.callbacks.onProfileUpdated?.(frame.profile);
          break;
        case 'room:state':
          this.callbacks.onRoomState?.(frame.room);
          break;
        case 'room:closed':
          this.callbacks.onRoomClosed?.(frame.roomId, frame.reason);
          break;
        case 'match:found':
          this.callbacks.onMatchFound?.(frame.room);
          break;
        case 'lobby:update':
          this.callbacks.onLobbyUpdate?.(frame.rooms);
          break;
        case 'leaderboard:update':
          this.callbacks.onLeaderboardUpdate?.(frame.leaderboard);
          break;
        case 'matchmaking:status':
          this.callbacks.onMatchmakingStatus?.(frame.status);
          break;
        case 'error':
          if (frame.code === 'account_already_in_use') {
            this.callbacks.onSessionConflict?.(frame.message);
          } else {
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
      this.isAuthenticated = false;
      if (this.disposed) {
        this.callbacks.onStatusChange?.('disconnected');
        return;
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
    const delay = Math.min(8000, 600 * Math.pow(1.6, Math.min(this.reconnectAttempt, 5)));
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
    return this.sendRaw({ type: 'leave_room' });
  }

  public makeMove(
    roomId: string,
    from: string,
    to: string,
    promotion?: string,
    clientMoveId?: string
  ): boolean {
    return this.sendRaw({
      type: 'make_move',
      roomId,
      from,
      to,
      promotion,
      clientMoveId,
    });
  }

  public resign(roomId: string): boolean {
    return this.sendRaw({ type: 'resign', roomId });
  }

  public offerDraw(roomId: string): boolean {
    return this.sendRaw({ type: 'offer_draw', roomId });
  }

  public respondDraw(roomId: string, accept: boolean): boolean {
    return this.sendRaw({ type: 'respond_draw', roomId, accept });
  }

  public sendChat(roomId: string, text: string): boolean {
    return this.sendRaw({ type: 'send_chat', roomId, text });
  }

  public requestSync(roomId?: string): boolean {
    return this.sendRaw({ type: 'request_sync', roomId });
  }

  public dispose(leaveActiveRoomFirst = false): void {
    this.disposed = true;
    this.isAuthenticated = false;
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
