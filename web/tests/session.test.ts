import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import { SessionClient } from '../src/session/SessionClient';

class FakeSocket {
  connected = false;
  active = false;
  sent: Array<[string, unknown]> = [];
  private handlers = new Map<string, Set<(...a: never[]) => void>>();
  on(event: string, h: (...a: never[]) => void) { (this.handlers.get(event) ?? this.handlers.set(event, new Set()).get(event)!).add(h); return this; }
  off(event: string, h: (...a: never[]) => void) { this.handlers.get(event)?.delete(h); return this; }
  emit(event: string, data?: unknown) { this.sent.push([event, data]); return this; }
  connect() { this.active = true; this.connected = true; this.fire('connect'); return this; }
  disconnect() { this.active = false; this.connected = false; return this; }
  fire(event: string, ...args: unknown[]) { this.handlers.get(event)?.forEach(h => (h as (...a: unknown[]) => void)(...args)); }
  listeners(event: string) { return this.handlers.get(event)?.size ?? 0; }
}

function setup() {
  const socket = new FakeSocket();
  const media = { connect: vi.fn(async () => {}), disconnect: vi.fn(async () => {}) };
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  const session = new SessionClient({ socket: socket as unknown as Socket, media, socketUrl: 'http://x', storage });
  return { socket, media, session, store };
}

const hero = { heroKey: 'heroi1', folder: 'heroi/heroi1', name: 'Ana', room: 'main' };
const confirm = { id: 'p1', playerId: 'p1', resumeToken: 'tok', name: 'Ana', folder: 'heroi/heroi1', heroKey: 'heroi1', room: 'main' };

describe('SessionClient', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('entra: envia o pedido, guarda credenciais e fica ativo após markReady', async () => {
    const { socket, session, media } = setup();
    const joined = session.joinGame(hero);
    expect(session.getState()).toBe('joining');
    expect(socket.sent[0]![0]).toBe('playerJoinRequest');

    socket.fire('confirmJoin', confirm);
    const player = session.confirmedPlayer.get()!;
    expect(player.playerId).toBe('p1');
    expect(session.getPlayerId()).toBe('p1');

    session.markReady(player);
    await joined;
    expect(session.getState()).toBe('active');
    expect(socket.sent.some(([e]) => e === 'playerReady')).toBe(true);
    expect(media.connect).toHaveBeenCalledWith('main', 'p1', 'tok');
  });

  it('só repassa eventos de jogo com a sessão válida e não duplica nomes legados', () => {
    const { socket, session } = setup();
    const moved = vi.fn();
    session.on('playerMoved', moved);
    void session.joinGame(hero).catch(() => undefined);
    socket.fire('playerMoved', { playerId: 'a', x: 1, y: 2 });
    expect(moved).toHaveBeenCalledTimes(1);
    // Nomes legados não são escutados: o motor não processa o mesmo payload várias vezes.
    expect(socket.listeners('player_moved')).toBe(0);
    expect(socket.listeners('SYNC_PLAYERS')).toBe(0);
    expect(socket.listeners('PLAYER_SPAWNED')).toBe(0);
  });

  it('currentPlayers reentrega o último valor a quem assina tarde', () => {
    const { socket, session } = setup();
    void session.joinGame(hero).catch(() => undefined);
    socket.fire('currentPlayers', { a: { id: 'a', name: 'A', folder: 'f' } });
    const late = vi.fn();
    session.on('currentPlayers', late);
    expect(late).toHaveBeenCalledWith({ a: { id: 'a', name: 'A', folder: 'f' } });
  });

  it('rejeita o join e volta a idle quando o servidor recusa', async () => {
    const { socket, session } = setup();
    const joined = session.joinGame(hero);
    const failure = expect(joined).rejects.toThrow('invalid_session');
    socket.fire('joinRejected', { reason: 'invalid_session' });
    await failure;
    await vi.runAllTimersAsync();
    expect(session.getState()).toBe('idle');
    expect(session.error.get()).toBe('invalid_session');
  });

  it('falha por timeout se o motor nunca chama markReady', async () => {
    const { socket, session } = setup();
    const joined = session.joinGame(hero);
    const failure = expect(joined).rejects.toThrow();
    socket.fire('confirmJoin', confirm);
    await vi.advanceTimersByTimeAsync(20_001);
    await failure;
    expect(session.error.get()).toContain('Tempo esgotado');
  });

  it('desconexão do socket com credenciais entra em reconnecting e invalida a geração', async () => {
    const { socket, session } = setup();
    const joined = session.joinGame(hero);
    socket.fire('confirmJoin', confirm);
    session.markReady(session.confirmedPlayer.get()!);
    await joined;
    const generation = session.getSessionGeneration();
    socket.connected = false; socket.active = false;
    socket.fire('disconnect');
    expect(session.getState()).toBe('reconnecting');
    expect(session.isSessionCurrent(generation)).toBe(false);
  });

  it('logout limpa a sessão e remove os listeners do socket', async () => {
    const { socket, session, media, store } = setup();
    const joined = session.joinGame(hero);
    socket.fire('confirmJoin', confirm);
    session.markReady(session.confirmedPlayer.get()!);
    await joined;

    const done = session.logout();
    expect(session.getState()).toBe('leaving');
    socket.fire('confirmLeave', { playerId: 'p1' });
    await done;
    expect(session.getState()).toBe('idle');
    expect(media.disconnect).toHaveBeenCalled();
    expect(store.has('playerData')).toBe(false);
    expect(socket.listeners('playerMoved')).toBe(0);
  });

  it('exige nome e personagem', async () => {
    const { session } = setup();
    await expect(session.joinGame({ ...hero, name: '  ' })).rejects.toThrow('Informe nome');
  });
});
