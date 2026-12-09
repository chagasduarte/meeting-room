import type { Socket } from 'socket.io-client';
import type { ClientEvents, JoinRequest, NetworkAdapter, PlayerSnapshot, ServerEvents, SessionCredentials, SessionState } from 'meeting-room-engine';
import { Emitter } from '../lib/emitter';
import { Store } from '../lib/store';

/** O que a sessão precisa da mídia; implementado pelo LivekitClient. */
export interface SessionMedia {
  connect(room: string, identity: string, resumeToken?: string): Promise<void>;
  disconnect(): Promise<void>;
}

export interface SessionOptions {
  socket: Socket;
  media: SessionMedia;
  socketUrl: string;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  now?: () => number;
}

const JOIN_TIMEOUT_MS = 20_000;
const RECONNECT_WINDOW_MS = 30_000;
const LEAVE_TIMEOUT_MS = 5_000;

/**
 * Ciclo de vida da sessão de jogo sobre socket.io. Porta do GameService do Angular;
 * implementa a porta de rede do motor e expõe o estado para a UI React.
 */
export class SessionClient implements NetworkAdapter {
  readonly state = new Store<SessionState>('idle');
  readonly room = new Store<string>('main');
  readonly confirmedPlayer = new Store<PlayerSnapshot | null>(null);
  readonly error = new Store<string | null>(null);
  readonly mediaError = new Store<string | null>(null);

  private readonly socket: Socket;
  private readonly media: SessionMedia;
  private readonly socketUrl: string;
  private readonly storage?: SessionOptions['storage'];
  private readonly now: () => number;
  private readonly events = new Emitter<{ [K in keyof ServerEvents]: ServerEvents[K] }>();
  private players: ServerEvents['currentPlayers'] = {};
  private transportCleanup: Array<() => void> = [];
  private generation = 0;
  private request: JoinRequest | null = null;
  private credentials: SessionCredentials | null = null;
  private joinPromise?: Promise<void>;
  private joinWait?: { resolve: () => void; reject: (error: Error) => void };
  private joinTimer?: ReturnType<typeof setTimeout>;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private reconnectDeadline?: number;
  private leaveTimer?: ReturnType<typeof setTimeout>;
  private leaveWait?: () => void;
  private awaitingLeaveConfirmation = false;
  private leaving?: Promise<void>;

  constructor(options: SessionOptions) {
    this.socket = options.socket;
    this.media = options.media;
    this.socketUrl = options.socketUrl;
    this.storage = options.storage;
    this.now = options.now ?? Date.now;
  }

  // ---- NetworkAdapter (consumido pelo motor) ----

  getState(): SessionState { return this.state.get(); }
  onStateChange(handler: (state: SessionState) => void): () => void { return this.state.watch(handler); }
  onConfirmedPlayer(handler: (player: PlayerSnapshot | null) => void): () => void { return this.confirmedPlayer.watch(handler); }

  on<K extends keyof ServerEvents>(event: K, handler: (data: ServerEvents[K]) => void): () => void {
    // currentPlayers se comporta como BehaviorSubject: quem assina tarde recebe o último valor.
    if (event === 'currentPlayers') handler(this.players as ServerEvents[K]);
    return this.events.on(event, handler);
  }

  emit<K extends keyof ClientEvents>(event: K, ...args: ClientEvents[K] extends void ? [] : [ClientEvents[K]]): void {
    if (this.socket.connected && this.isSessionCurrent(this.generation)) this.socket.emit(event as string, ...args);
  }

  getPlayerId(): string { return this.credentials?.playerId || ''; }
  getRoom(): string { return this.request?.room || 'main'; }
  getSessionGeneration(): number { return this.generation; }
  isSessionCurrent(generation: number): boolean {
    const state = this.state.get();
    return this.generation === generation && state !== 'idle' && state !== 'leaving';
  }

  /** Chamado pelo motor só depois de avatar, mapa e colisões prontos. */
  markReady(player: PlayerSnapshot): void {
    if (!this.isSessionCurrent(this.generation) || this.confirmedPlayer.get() !== player || this.state.get() === 'active') return;
    this.clearJoinTimer();
    this.emit('playerReady', player);
    this.state.set('active');
    this.storage?.setItem('gameStarted', 'true');
    this.joinWait?.resolve();
    this.joinWait = undefined;
    this.joinPromise = undefined;
    void this.connectMedia(player.room || this.request?.room || 'main', player);
  }

  failSession(error: unknown): void {
    this.error.set(error instanceof Error ? error.message : 'Não foi possível iniciar o jogo.');
    void this.endSession(this.socket.connected && !!this.credentials);
  }

  async changeRoom(room: string): Promise<void> {
    if (this.state.get() !== 'active' || !this.request) throw new Error('Sessão indisponível para trocar de mapa.');
    this.request = { ...this.request, room };
    this.room.set(room);
    this.savePlayerData(this.request);
    this.emit('changeMap', room);
    const player = this.confirmedPlayer.get();
    if (player) await this.connectMedia(room, player);
  }

  // ---- API da UI ----

  joinGame(data: JoinRequest): Promise<void> {
    if (this.joinPromise) return this.joinPromise;
    if (this.state.get() !== 'idle') return Promise.reject(new Error('Já existe uma sessão em andamento.'));
    if (!data.name.trim() || !data.heroKey || !data.folder) return Promise.reject(new Error('Informe nome e personagem.'));
    this.generation++;
    this.error.set(null);
    this.mediaError.set(null);
    this.credentials = data.playerId && data.resumeToken ? { playerId: data.playerId, resumeToken: data.resumeToken } : null;
    this.request = {
      heroKey: data.heroKey,
      folder: data.folder,
      name: data.name.trim(),
      room: data.room || 'main',
      x: data.x,
      y: data.y,
      gender: data.gender,
      appearance: data.appearance,
      customization: data.customization,
      ...this.credentials,
    };
    this.savePlayerData(this.request);
    this.room.set(this.request.room);
    this.confirmedPlayer.set(null);
    this.setPlayers({});
    const pending = this.joinPromise = new Promise<void>((resolve, reject) => { this.joinWait = { resolve, reject }; });
    this.attachTransport();
    this.state.set(this.credentials ? 'reconnecting' : 'joining');
    if (this.credentials) {
      const savedDeadline = Number(this.storage?.getItem('sessionReconnectDeadline'));
      this.reconnectDeadline = savedDeadline > 0 ? savedDeadline : this.now() + RECONNECT_WINDOW_MS;
      if (!this.startReconnectTimer()) return pending;
    } else this.startJoinTimer();
    this.socket.connect();
    return pending;
  }

  logout(): Promise<void> {
    return this.endSession(!!this.request);
  }

  restoreSession(): void {
    if (this.state.get() !== 'idle' || this.storage?.getItem('gameStarted') !== 'true') return;
    const saved = this.getPlayerData();
    if (saved) void this.joinGame(saved).catch(() => undefined);
  }

  updateAppearance(gender: 'male' | 'female', appearance: Record<string, string | null>): void {
    if (this.request) {
      this.request = { ...this.request, gender, appearance };
      this.savePlayerData(this.request);
    }
    this.emit('updateAppearance', { gender, appearance });
  }

  getPlayerData(): JoinRequest | null {
    try {
      const raw = this.storage?.getItem('playerData');
      if (!raw) return null;
      const value: unknown = JSON.parse(raw);
      if (!value || typeof value !== 'object') return null;
      const data = value as Partial<JoinRequest>;
      if (typeof data.heroKey !== 'string' || typeof data.folder !== 'string' || typeof data.name !== 'string') return null;
      return {
        heroKey: data.heroKey,
        folder: data.folder,
        name: data.name,
        room: typeof data.room === 'string' ? data.room : 'main',
        ...(typeof data.playerId === 'string' && data.playerId && typeof data.resumeToken === 'string' && data.resumeToken
          ? { playerId: data.playerId, resumeToken: data.resumeToken } : {}),
        ...(data.gender ? { gender: data.gender } : {}),
        ...(data.appearance ? { appearance: data.appearance } : {}),
        ...(data.customization ? { customization: data.customization } : {}),
      };
    } catch { return null; }
  }

  // ---- internos ----

  private savePlayerData(data: JoinRequest): void { this.storage?.setItem('playerData', JSON.stringify(data)); }

  private setPlayers(players: ServerEvents['currentPlayers']): void {
    this.players = players;
    this.events.emit('currentPlayers', players);
  }

  private endSession(waitForConfirmation = false): Promise<void> {
    if (this.leaving) return this.leaving;
    this.awaitingLeaveConfirmation = waitForConfirmation;
    const acknowledgement = new Promise<void>(resolve => {
      this.leaveWait = () => { this.awaitingLeaveConfirmation = false; resolve(); };
    });
    this.leaving = acknowledgement.then(async () => {
      if (this.leaveTimer) clearTimeout(this.leaveTimer);
      this.leaveTimer = undefined;
      this.leaveWait = undefined;
      this.transportCleanup.splice(0).forEach(dispose => dispose());
      this.socket.disconnect();
      this.request = null;
      this.credentials = null;
      this.confirmedPlayer.set(null);
      this.room.set('main');
      this.setPlayers({});
      this.clearReconnectTimer();
      this.storage?.removeItem('gameStarted');
      this.storage?.removeItem('playerData');
      this.mediaError.set(null);
      await this.media.disconnect().catch(() => undefined);
      this.leaving = undefined;
      this.state.set('idle');
    });
    const pending = this.leaving;
    this.generation++;
    this.state.set('leaving');
    this.clearJoinTimer();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.joinWait?.reject(new Error('Sessão encerrada.'));
    this.joinWait = undefined;
    this.joinPromise = undefined;
    if (waitForConfirmation) {
      // Falta de confirmação não pode prender um logout explícito.
      this.leaveTimer = setTimeout(() => this.leaveWait?.(), LEAVE_TIMEOUT_MS);
      if (this.socket.connected) this.socket.emit('playerLeave');
      else if (!this.socket.active) this.socket.connect();
    } else this.leaveWait?.();
    return pending;
  }

  private attachTransport(): void {
    if (this.transportCleanup.length) return;
    const onConnect = () => {
      if (!this.request) return;
      if (this.state.get() === 'leaving') {
        if (!this.awaitingLeaveConfirmation) return;
        if (this.credentials) this.socket.emit('playerJoinRequest', this.request);
        else this.leaveWait?.();
        return;
      }
      if (this.reconnectDeadline && this.now() >= this.reconnectDeadline) { this.expireReconnect(); return; }
      this.emit('playerJoinRequest', this.request);
    };
    const onDisconnect = () => {
      if (this.state.get() === 'leaving') {
        if (this.awaitingLeaveConfirmation && !this.socket.active && this.credentials) this.socket.connect();
        return;
      }
      if (!this.isSessionCurrent(this.generation)) return;
      this.generation++;
      this.confirmedPlayer.set(null);
      this.setPlayers({});
      this.state.set(this.credentials ? 'reconnecting' : 'joining');
      void this.media.disconnect().catch(() => undefined);
      if (this.credentials) {
        this.clearJoinTimer();
        if (!this.startReconnectTimer()) return;
      }
      // Socket.IO não reconecta sozinho após desconexão iniciada pelo servidor.
      if (!this.socket.active) this.socket.connect();
    };
    const onRejected = (data: ServerEvents['joinRejected']) => {
      const state = this.state.get();
      if (!this.request || state === 'idle' || state === 'active') return;
      if (state === 'leaving') { this.leaveWait?.(); return; }
      const message = typeof data === 'string' ? data : data?.message || data?.reason;
      const error = new Error(message || 'Sessão recusada. Entre novamente.');
      this.error.set(error.message);
      this.joinWait?.reject(error);
      void this.endSession();
      this.events.emit('joinRejected', data);
    };
    const onConfirm = (data: ServerEvents['confirmJoin']) => {
      const state = this.state.get();
      if (!this.request || state === 'idle' || state === 'active') return;
      if (state === 'leaving' && !this.awaitingLeaveConfirmation) return;
      if (state !== 'leaving' && this.reconnectDeadline && this.now() >= this.reconnectDeadline) { this.expireReconnect(); return; }
      const resolvedPlayerId = typeof data?.playerId === 'string' && data.playerId ? data.playerId
        : typeof data?.id === 'string' && data.id ? data.id : '';
      const resolvedResumeToken = typeof data?.resumeToken === 'string' && data.resumeToken ? data.resumeToken : `token_${resolvedPlayerId}`;
      if (!data || !resolvedPlayerId || (this.credentials && resolvedPlayerId !== this.credentials.playerId)) {
        onRejected('Credenciais de sessão inválidas. Entre novamente.');
        return;
      }
      this.credentials = { playerId: resolvedPlayerId, resumeToken: resolvedResumeToken };
      this.request = { ...this.request, ...this.credentials, room: data.room || this.request.room };
      this.room.set(this.request.room);
      this.savePlayerData(this.request);
      this.clearReconnectTimer();
      if (this.state.get() === 'leaving') { this.socket.emit('playerLeave'); return; }
      this.startJoinTimer();
      const { resumeToken: _token, ...snapshot } = data;
      const confirmed: PlayerSnapshot = {
        ...snapshot,
        id: resolvedPlayerId,
        playerId: resolvedPlayerId,
        name: data.name || this.request.name,
        folder: data.folder || this.request.folder,
        heroKey: data.heroKey || data.spriteKey || this.request.heroKey,
        room: data.room || this.request.room,
        gender: data.gender || this.request.gender,
        appearance: data.appearance || this.request.appearance,
        customization: data.customization || this.request.customization,
      };
      this.confirmedPlayer.set(confirmed);
      this.events.emit('confirmJoin', { ...confirmed, ...this.credentials });
      // Reemite o cache para o motor processar jogadores que chegaram antes da confirmação.
      this.events.emit('currentPlayers', this.players);
    };
    const onLeave = (data: ServerEvents['confirmLeave']) => {
      if (this.state.get() !== 'leaving' || !data?.playerId || (this.credentials && data.playerId !== this.credentials.playerId)) return;
      this.leaveWait?.();
      this.events.emit('confirmLeave', data);
    };
    const onConnectError = (err: Error) => {
      console.warn('Erro de conexão WebSocket:', err);
      const message = `Não foi possível conectar ao servidor WebSocket (${this.socketUrl}).`;
      this.error.set(message);
      this.joinWait?.reject(new Error(message));
      void this.endSession();
    };

    const bind = (event: string, handler: (...args: never[]) => void) => {
      this.socket.on(event, handler as (...args: unknown[]) => void);
      this.transportCleanup.push(() => { this.socket.off(event, handler as (...args: unknown[]) => void); });
    };
    bind('connect', onConnect);
    bind('disconnect', onDisconnect);
    bind('connect_error', onConnectError);
    bind('confirmJoin', onConfirm);
    bind('joinRejected', onRejected);
    bind('confirmLeave', onLeave);

    // O servidor envia cada evento também sob nomes legados (SYNC_PLAYERS, PLAYER_SPAWNED,
    // new_player_joined, UPDATE_APPEARANCE). Escutamos só o nome canônico: o motor processaria
    // o mesmo payload várias vezes.
    const current = (fn: () => void) => { if (this.isSessionCurrent(this.generation)) fn(); };
    bind('currentPlayers', ((data: ServerEvents['currentPlayers']) => current(() => this.setPlayers(data))) as never);
    const forwarded = [
      'newPlayer', 'playerMoved', 'playerDisconnected', 'playerDamaged', 'playerAppearanceUpdated',
      'bomberState', 'bomberExplosion', 'bomberEliminated', 'chessState', 'footballState',
    ] as const;
    for (const event of forwarded) {
      bind(event, ((data: never) => current(() => this.events.emit(event, data))) as never);
    }
  }

  private async connectMedia(room: string, player: PlayerSnapshot): Promise<void> {
    const generation = this.generation;
    this.mediaError.set(null);
    try {
      await this.media.connect(room, player.playerId || player.id, this.credentials?.resumeToken);
    } catch {
      if (this.isSessionCurrent(generation)) this.mediaError.set('Áudio e vídeo indisponíveis. Verifique a conexão e tente novamente.');
    }
  }

  private startJoinTimer(): void {
    this.clearJoinTimer();
    this.joinTimer = setTimeout(() => this.failSession(new Error('Tempo esgotado ao entrar no jogo.')), JOIN_TIMEOUT_MS);
  }
  private clearJoinTimer(): void { if (this.joinTimer) clearTimeout(this.joinTimer); this.joinTimer = undefined; }

  private startReconnectTimer(): boolean {
    this.reconnectDeadline ??= this.now() + RECONNECT_WINDOW_MS;
    this.storage?.setItem('sessionReconnectDeadline', String(this.reconnectDeadline));
    const remaining = this.reconnectDeadline - this.now();
    if (remaining <= 0) { this.expireReconnect(); return false; }
    if (!this.reconnectTimer) this.reconnectTimer = setTimeout(() => this.expireReconnect(), remaining);
    return true;
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.reconnectDeadline = undefined;
    this.storage?.removeItem('sessionReconnectDeadline');
  }

  private expireReconnect(): void {
    this.error.set('Tempo esgotado para reconectar. Entre novamente.');
    void this.endSession();
  }
}
