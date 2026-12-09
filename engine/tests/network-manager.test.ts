import { describe, expect, it, vi } from 'vitest';
import { NetworkManager } from '../src/systems/network/NetworkSystem';
import type { NetworkEvents } from '../src/systems/network/NetworkEvents';
import { FakeNetwork } from './fakes';

function setup() {
  const net = new FakeNetwork();
  const events = {
    reset: vi.fn(), dispose: vi.fn(), onConfirmJoin: vi.fn(), onNewPlayer: vi.fn(), onCurrentPlayers: vi.fn(),
    onPlayerMoved: vi.fn(), onPlayerDisconnected: vi.fn(), onPlayerDamaged: vi.fn(),
  } as unknown as NetworkEvents;
  const manager = new NetworkManager(net, events);
  manager.start();
  return { net, events, manager };
}

describe('NetworkManager', () => {
  it('ignora eventos de rede quando a sessão está idle', () => {
    const { net, events } = setup();
    net.push('playerMoved', { playerId: 'a', x: 1, y: 2 });
    expect(events.onPlayerMoved).not.toHaveBeenCalled();
  });

  it('repassa eventos quando a sessão está ativa', () => {
    const { net, events } = setup();
    net.setState('active');
    net.push('playerMoved', { playerId: 'a', x: 1, y: 2 });
    expect(events.onPlayerMoved).toHaveBeenCalledWith({ playerId: 'a', x: 1, y: 2 });
  });

  it('só envia movimento com a sessão ativa', () => {
    const { net, manager } = setup();
    manager.sendUpdate(1, 2, 'walk', 'left');
    expect(net.emitted).toHaveLength(0);
    net.setState('active');
    manager.sendUpdate(1, 2, 'walk', 'left');
    expect(net.emitted).toEqual([['playerMovement', { x: 1, y: 2, anim: 'walk', direction: 'left' }]]);
  });

  it('reseta o estado ao reconectar', () => {
    const { net, events } = setup();
    (events.reset as ReturnType<typeof vi.fn>).mockClear();
    net.setState('reconnecting');
    expect(events.reset).toHaveBeenCalledTimes(1);
  });

  it('cleanup remove todas as assinaturas', () => {
    const { net, manager, events } = setup();
    manager.cleanup();
    expect(net.listenerCount('playerMoved')).toBe(0);
    expect(events.dispose).toHaveBeenCalled();
  });
});
