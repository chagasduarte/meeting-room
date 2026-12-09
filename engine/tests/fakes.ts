import type { NetworkAdapter, VoiceAdapter, Notifier, EngineNotification, VoiceParticipant, ServerEvents, SessionState, PlayerSnapshot } from '../src';

export class FakeNetwork implements NetworkAdapter {
  state: SessionState = 'idle';
  emitted: Array<[string, unknown]> = [];
  private stateHandlers = new Set<(s: SessionState) => void>();
  private playerHandlers = new Set<(p: PlayerSnapshot | null) => void>();
  private handlers = new Map<string, Set<(d: never) => void>>();
  getState() { return this.state; }
  onStateChange(h: (s: SessionState) => void) { this.stateHandlers.add(h); h(this.state); return () => { this.stateHandlers.delete(h); }; }
  onConfirmedPlayer(h: (p: PlayerSnapshot | null) => void) { this.playerHandlers.add(h); h(null); return () => { this.playerHandlers.delete(h); }; }
  on<K extends keyof ServerEvents>(event: K, h: (d: ServerEvents[K]) => void) {
    const set = this.handlers.get(event as string) ?? new Set();
    set.add(h as (d: never) => void); this.handlers.set(event as string, set);
    return () => { set.delete(h as (d: never) => void); };
  }
  emit(event: string, ...args: unknown[]) { this.emitted.push([event, args[0]]); }
  async changeRoom() {}
  getPlayerId() { return 'me'; }
  getRoom() { return 'main'; }
  getSessionGeneration() { return 1; }
  isSessionCurrent() { return true; }
  markReady() {}
  failSession() {}
  // helpers de teste
  setState(s: SessionState) { this.state = s; this.stateHandlers.forEach(h => h(s)); }
  confirm(p: PlayerSnapshot) { this.playerHandlers.forEach(h => h(p)); }
  push<K extends keyof ServerEvents>(event: K, data: ServerEvents[K]) { this.handlers.get(event as string)?.forEach(h => (h as (d: ServerEvents[K]) => void)(data)); }
  listenerCount(event: string) { return this.handlers.get(event)?.size ?? 0; }
}

export class FakeVoice implements VoiceAdapter {
  participants: VoiceParticipant[] = [];
  mic = false;
  volumes = new Map<string, number>();
  accepted: string[] = [];
  closed: string[] = [];
  getParticipants() { return this.participants; }
  getParticipant(id: string) { return this.participants.find(p => p.identity === id); }
  onParticipantMetadata() { return () => {}; }
  setParticipantVolume(id: string, v: number) { this.volumes.set(id, v); }
  isMicrophoneEnabled() { return this.mic; }
  async enableMicrophone() { this.mic = true; }
  acceptScreenShare(id: string) { this.accepted.push(id); }
  closeAcceptedScreenShare(id: string) { this.closed.push(id); }
}

export class FakeNotifier implements Notifier {
  items = new Map<string, EngineNotification>();
  add(n: EngineNotification) { this.items.set(n.id, n); }
  remove(id: string) { this.items.delete(id); }
  clearAll() { this.items.clear(); }
}
