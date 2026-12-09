import type { Unsubscribe } from './common';

/** Visão mínima de um participante de mídia; sem tipos do LiveKit. */
export interface VoiceParticipant {
  identity: string;
  name?: string;
  metadata?: string;
  isScreenShareEnabled: boolean;
}

export interface ParticipantMetadataEvent {
  identity: string;
  name?: string;
  metadata?: string;
}

/** Porta de voz e compartilhamento de tela. Substitui o LivekitService. */
export interface VoiceAdapter {
  getParticipants(): VoiceParticipant[];
  getParticipant(identity: string): VoiceParticipant | undefined;
  onParticipantMetadata(handler: (event: ParticipantMetadataEvent) => void): Unsubscribe;
  /** volume de 0 a 1 */
  setParticipantVolume(identity: string, volume: number): void;
  isMicrophoneEnabled(): boolean;
  enableMicrophone(): Promise<void>;
  acceptScreenShare(identity: string): void;
  closeAcceptedScreenShare(identity: string): void;
}
