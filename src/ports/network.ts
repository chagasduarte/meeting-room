import type { ClientEvents, PlayerSnapshot, ServerEvents, SessionState } from '../contracts/network';
import type { Unsubscribe } from './common';

/**
 * Porta de rede. O front implementa (ex.: socket.io-client); o motor nunca
 * importa a lib de transporte. Substitui o GameService do Angular.
 */
export interface NetworkAdapter {
  getState(): SessionState;
  /** Chamado a cada mudança de estado da sessão e, ao assinar, com o estado atual (semântica de BehaviorSubject). */
  onStateChange(handler: (state: SessionState) => void): Unsubscribe;
  /** Jogador confirmado pelo servidor (confirmJoin). Emite o valor atual ao assinar, se houver. */
  onConfirmedPlayer(handler: (player: PlayerSnapshot | null) => void): Unsubscribe;
  on<K extends keyof ServerEvents>(event: K, handler: (data: ServerEvents[K]) => void): Unsubscribe;
  emit<K extends keyof ClientEvents>(event: K, ...args: ClientEvents[K] extends void ? [] : [ClientEvents[K]]): void;
  changeRoom(room: string): Promise<void>;
  getPlayerId(): string;
  getRoom(): string;
  /** Geração da sessão, para descartar trabalho assíncrono de sessões antigas. */
  getSessionGeneration(): number;
  isSessionCurrent(generation: number): boolean;
  /** O motor terminou de carregar o mundo para este jogador. */
  markReady(player: PlayerSnapshot): void;
  failSession(error: unknown): void;
}
