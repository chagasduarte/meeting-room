import { describe, expect, it } from 'vitest';
import { ProximityStateManager } from '../src/systems/voice/ProximityStateManager';
import { FakeNotifier, FakeVoice } from './fakes';

describe('ProximityStateManager', () => {
  it('pede para ligar o áudio ao se aproximar e liga ao aceitar', async () => {
    const voice = new FakeVoice(); const notifier = new FakeNotifier();
    voice.participants = [{ identity: 'bob', isScreenShareEnabled: false }];
    const manager = new ProximityStateManager(voice, notifier);
    manager.update('bob', 'Bob', true);
    const request = notifier.items.get('voice-bob');
    expect(request?.message).toContain('Bob');
    request!.onAccept();
    await Promise.resolve();
    expect(voice.mic).toBe(true);
    expect(notifier.items.has('voice-bob')).toBe(false);
  });

  it('não pede áudio se o microfone já está ligado', () => {
    const voice = new FakeVoice(); voice.mic = true;
    const notifier = new FakeNotifier();
    new ProximityStateManager(voice, notifier).update('bob', 'Bob', true);
    expect(notifier.items.size).toBe(0);
  });

  it('limpa notificações e fecha a tela ao se afastar', () => {
    const voice = new FakeVoice(); const notifier = new FakeNotifier();
    voice.participants = [{ identity: 'bob', isScreenShareEnabled: true }];
    const manager = new ProximityStateManager(voice, notifier);
    manager.update('bob', 'Bob', true);
    expect(notifier.items.has('screen-bob')).toBe(true);
    manager.update('bob', 'Bob', false);
    expect(notifier.items.size).toBe(0);
    expect(voice.closed).toContain('bob');
  });
});
