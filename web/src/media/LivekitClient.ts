import { Room, RoomEvent, ScreenSharePresets, Track } from 'livekit-client';
import type { RemoteParticipant, RemoteVideoTrack } from 'livekit-client';
import type { ParticipantMetadataEvent, VoiceAdapter, VoiceParticipant } from 'meeting-room-engine';
import { Emitter } from '../lib/emitter';
import { Store } from '../lib/store';
import type { SessionMedia } from '../session/SessionClient';

export type MediaConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface LivekitOptions {
  tokenUrl: string;
  livekitUrl: string;
}

/** Voz, vídeo e tela via LiveKit. Porta do LivekitService; implementa a porta de voz do motor. */
export class LivekitClient implements VoiceAdapter, SessionMedia {
  readonly connectionState = new Store<MediaConnectionState>('disconnected');
  readonly ownScreenSharing = new Store(false);
  readonly micEnabled = new Store(false);
  /** Telas remotas aceitas ou a própria tela, por identity. */
  readonly screens = new Store<ReadonlyMap<string, MediaStream>>(new Map());
  private readonly events = new Emitter<{ metadata: ParticipantMetadataEvent }>();

  private room = this.createRoom();
  private generation = 0;
  private sessionKey = '';
  private operations: Promise<void> = Promise.resolve();
  private tokenAbort?: AbortController;
  private readonly roomCleanup = new WeakMap<Room, Promise<void>>();
  private readonly videoStreams = new Map<string, MediaStream>();
  private readonly videoTracks = new Map<string, RemoteVideoTrack>();
  private readonly attachedTracks = new Set<Track>();
  private readonly acceptedScreens = new Set<string>();
  private readonly volumes = new Map<string, number>();

  constructor(private readonly options: LivekitOptions) {}

  get connected(): boolean { return this.connectionState.get() === 'connected'; }

  private createRoom(): Room {
    return new Room({
      adaptiveStream: true,
      dynacast: true,
      audioCaptureDefaults: {
        sampleRate: { ideal: 48_000 },
        channelCount: { ideal: 1 },
        noiseSuppression: true,
        echoCancellation: true,
        autoGainControl: true,
      },
      publishDefaults: { simulcast: true, audioPreset: { maxBitrate: 96_000, priority: 'high' }, forceStereo: false, dtx: false, red: true },
    });
  }

  // ---- SessionMedia ----

  connect(roomName: string, identity: string, resumeToken = ''): Promise<void> {
    const key = JSON.stringify([roomName, identity]);
    if (this.sessionKey === key && this.connectionState.get() === 'connected') return Promise.resolve();
    if (this.sessionKey === key && this.connectionState.get() === 'connecting') return this.operations;

    const generation = ++this.generation;
    this.sessionKey = key;
    this.tokenAbort?.abort();
    const abort = this.tokenAbort = new AbortController();
    const cleanup = this.releaseRoom(this.room);
    this.connectionState.set('connecting');

    const attempt = this.operations.catch(() => undefined).then(async () => {
      await cleanup;
      if (generation !== this.generation) return;
      try {
        const url = new URL(this.options.tokenUrl);
        url.searchParams.set('room', roomName);
        url.searchParams.set('user', identity);
        const response = await fetch(url, {
          signal: abort.signal,
          headers: resumeToken ? { Authorization: `Bearer ${resumeToken}` } : {},
        });
        if (!response.ok) throw new Error(`Token LiveKit recusado (${response.status}).`);
        const { token } = await response.json() as { token: string };
        if (generation !== this.generation) return;

        const room = this.createRoom();
        this.room = room;
        this.registerEvents(room, generation);
        await room.connect(this.options.livekitUrl, token);
        if (generation !== this.generation) { await this.releaseRoom(room); return; }
        // Safari/Chrome móveis só tocam áudio remoto após um gesto do usuário (o login conta).
        await room.startAudio().catch(() => undefined);
        this.connectionState.set('connected');
      } catch (error) {
        if (generation !== this.generation) return;
        await this.releaseRoom(this.room);
        this.connectionState.set('error');
        throw error;
      }
    });
    this.operations = attempt;
    void attempt.catch(() => undefined);
    return attempt;
  }

  disconnect(): Promise<void> {
    ++this.generation;
    this.sessionKey = '';
    this.tokenAbort?.abort();
    const cleanup = this.releaseRoom(this.room);
    this.connectionState.set('disconnected');
    this.operations = this.operations.catch(() => undefined).then(() => cleanup);
    return this.operations;
  }

  private releaseRoom(room: Room): Promise<void> {
    const existing = this.roomCleanup.get(room);
    if (existing) return existing;
    room.removeAllListeners();
    if (room === this.room) this.clearMedia();
    room.localParticipant.trackPublications.forEach(publication => {
      publication.track?.stop();
      publication.track?.detach().forEach(element => element.remove());
    });
    const cleanup = room.disconnect().catch(() => undefined);
    this.roomCleanup.set(room, cleanup);
    return cleanup;
  }

  private registerEvents(room: Room, generation: number): void {
    const current = () => room === this.room && generation === this.generation;
    const emitMetadata = (p: { identity?: string; name?: string; metadata?: string }) => {
      if (!current() || !p?.identity) return;
      this.events.emit('metadata', { identity: p.identity, name: p.name, metadata: p.metadata });
    };
    const emitAll = () => room.remoteParticipants.forEach(p => { if (p.metadata) emitMetadata(p); });

    room.on(RoomEvent.Connected, () => { if (current()) { this.connectionState.set('connected'); emitAll(); } });
    room.on(RoomEvent.Reconnecting, () => { if (current()) this.connectionState.set('connecting'); });
    room.on(RoomEvent.Reconnected, () => { if (current()) { this.connectionState.set('connected'); emitAll(); } });
    room.on(RoomEvent.Disconnected, () => {
      if (!current()) return;
      this.clearMedia();
      this.connectionState.set('disconnected');
    });
    room.on(RoomEvent.ParticipantConnected, p => { if (current() && p.metadata) emitMetadata(p); });
    room.on(RoomEvent.ParticipantMetadataChanged, (_prev, p) => { if (current()) emitMetadata(p); });
    room.on(RoomEvent.ParticipantDisconnected, p => {
      if (!current()) return;
      this.removeScreen(p.identity);
      this.volumes.delete(p.identity);
    });
    room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
      if (!current()) return;
      if (track.kind === Track.Kind.Audio && publication.source === Track.Source.Microphone) {
        const element = track.attach() as HTMLAudioElement;
        element.autoplay = true;
        element.volume = this.volumes.get(participant.identity) ?? 0;
        document.body.appendChild(element);
        this.attachedTracks.add(track);
      } else if (track.kind === Track.Kind.Video && publication.source === Track.Source.ScreenShare) {
        this.videoTracks.set(participant.identity, track as RemoteVideoTrack);
        this.videoStreams.set(participant.identity, new MediaStream([track.mediaStreamTrack]));
        if (this.acceptedScreens.has(participant.identity)) this.publishScreens();
      }
    });
    room.on(RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
      if (!current()) return;
      this.detachTrack(track);
      if (publication.source === Track.Source.ScreenShare) this.removeScreen(participant.identity);
    });
    room.on(RoomEvent.LocalTrackUnpublished, publication => {
      if (!current() || publication.source !== Track.Source.ScreenShare) return;
      this.removeScreen(room.localParticipant.identity);
      this.ownScreenSharing.set(false);
    });
  }

  private detachTrack(track: Track): void {
    track.detach().forEach(element => element.remove());
    this.attachedTracks.delete(track);
  }

  /** Telas visíveis: a própria e as remotas aceitas. */
  private publishScreens(): void {
    const visible = new Map<string, MediaStream>();
    const own = this.room.localParticipant.identity;
    for (const [identity, stream] of this.videoStreams) {
      if (identity === own || this.acceptedScreens.has(identity)) visible.set(identity, stream);
    }
    this.screens.set(visible);
  }

  private removeScreen(identity: string): void {
    this.videoTracks.delete(identity);
    this.videoStreams.delete(identity);
    this.acceptedScreens.delete(identity);
    this.publishScreens();
  }

  private clearMedia(): void {
    this.attachedTracks.forEach(track => this.detachTrack(track));
    new Set([...this.videoStreams.keys(), ...this.acceptedScreens]).forEach(identity => this.removeScreen(identity));
    this.volumes.clear();
    this.ownScreenSharing.set(false);
    this.micEnabled.set(false);
  }

  // ---- VoiceAdapter ----

  private toParticipant(p: RemoteParticipant): VoiceParticipant {
    return { identity: p.identity, name: p.name, metadata: p.metadata, isScreenShareEnabled: p.isScreenShareEnabled };
  }

  getParticipants(): VoiceParticipant[] {
    return this.connected ? Array.from(this.room.remoteParticipants.values(), p => this.toParticipant(p)) : [];
  }

  getParticipant(identity: string): VoiceParticipant | undefined {
    const p = this.room.remoteParticipants.get(identity);
    return p ? this.toParticipant(p) : undefined;
  }

  onParticipantMetadata(handler: (event: ParticipantMetadataEvent) => void): () => void {
    return this.events.on('metadata', handler);
  }

  setParticipantVolume(identity: string, volume: number): void {
    const normalized = Math.max(0, Math.min(1, volume));
    if (this.volumes.get(identity) === normalized) return;
    this.volumes.set(identity, normalized);
    const track = this.room.remoteParticipants.get(identity)?.getTrackPublication(Track.Source.Microphone)?.audioTrack;
    track?.attachedElements.forEach(element => { element.volume = normalized; });
  }

  /** Publica metadados do participante local (o avatar), lidos pelos outros jogadores. */
  async setLocalMetadata(metadata: string): Promise<void> {
    if (!this.connected) return;
    await this.room.localParticipant.setMetadata(metadata).catch(() => undefined);
  }

  isMicrophoneEnabled(): boolean { return this.room.localParticipant.isMicrophoneEnabled; }

  async enableMicrophone(): Promise<void> {
    await this.requireConnection().localParticipant.setMicrophoneEnabled(true);
    this.micEnabled.set(true);
  }
  async disableMicrophone(): Promise<void> {
    await this.requireConnection().localParticipant.setMicrophoneEnabled(false);
    this.micEnabled.set(false);
  }

  acceptScreenShare(identity: string): void {
    if (!this.room.remoteParticipants.get(identity)?.isScreenShareEnabled) return;
    this.acceptedScreens.add(identity);
    if (this.videoStreams.has(identity)) this.publishScreens();
  }

  closeAcceptedScreenShare(identity: string): void {
    this.acceptedScreens.delete(identity);
    this.publishScreens();
  }

  // ---- UI ----

  private requireConnection(): Room {
    if (!this.connected) throw new Error('A conexão de mídia ainda não está disponível.');
    return this.room;
  }

  async enableScreenShare(): Promise<void> {
    const room = this.requireConnection();
    const generation = this.generation;
    const publication = await room.localParticipant.setScreenShareEnabled(
      true,
      { audio: false, resolution: ScreenSharePresets.h1080fps15.resolution, contentHint: 'detail' },
      { videoEncoding: { maxBitrate: 3_000_000, maxFramerate: 15 }, simulcast: false },
    );
    if (room !== this.room || generation !== this.generation) { publication?.track?.stop(); return; }
    if (!publication?.track) return;
    this.videoStreams.set(room.localParticipant.identity, new MediaStream([publication.track.mediaStreamTrack]));
    this.ownScreenSharing.set(true);
    this.publishScreens();
  }

  async disableScreenShare(): Promise<void> {
    const room = this.requireConnection();
    await room.localParticipant.setScreenShareEnabled(false);
    if (room !== this.room) return;
    this.removeScreen(room.localParticipant.identity);
    this.ownScreenSharing.set(false);
  }

  /** Fecha uma janela de tela: a própria encerra o compartilhamento, a remota só deixa de ser exibida. */
  closeScreen(identity: string): void {
    if (identity === this.room.localParticipant.identity) void this.disableScreenShare().catch(() => undefined);
    else this.closeAcceptedScreenShare(identity);
  }
}
