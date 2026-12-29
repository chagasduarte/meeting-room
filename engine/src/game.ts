import * as Phaser from 'phaser';
import { Emitter } from './emitter';
import { gameConfig } from './game.config';
import { MainScene } from './scenes/MainScene';
import type { SessionState } from './contracts/network';
import type { CharacterCatalog, NetworkAdapter, Notifier, Unsubscribe, VoiceAdapter } from './ports';

export interface GameOptions {
  parent: HTMLElement;
  network: NetworkAdapter;
  voice: VoiceAdapter;
  notifier: Notifier;
  catalog: CharacterCatalog;
  /** Base das URLs de sprites/mapas, ex.: "/assets". */
  assetsBaseUrl: string;
}

export interface GameEvents extends Record<string, unknown> {
  roomChanged: string;
  stateChanged: SessionState;
}

export interface GameHandle {
  placeBomb(): void;
  /** Direção de controles de toque, -1..1 por eixo (0,0 = parado). */
  setMoveInput(x: number, y: number): void;
  /** Ataque corpo a corpo (equivale à tecla X). */
  attack(): void;
  changeRoom(room: string): Promise<void>;
  on<K extends keyof GameEvents>(event: K, handler: (data: GameEvents[K]) => void): Unsubscribe;
  destroy(): void;
}

export function createGame(options: GameOptions): GameHandle {
  const emitter = new Emitter<GameEvents>();
  const scene = new MainScene(options.network, options.notifier, options.voice, options.catalog, options.assetsBaseUrl);
  const game = new Phaser.Game({ ...gameConfig, parent: options.parent, scene: [scene] });
  let destroyed = false;

  const offState = options.network.onStateChange(state => emitter.emit('stateChanged', state));
  scene.onRoomChanged = room => emitter.emit('roomChanged', room);

  return {
    placeBomb: () => scene.placeBomb(),
    setMoveInput: (x, y) => scene.setMoveInput(x, y),
    attack: () => scene.attack(),
    changeRoom: room => scene.changeMap(room),
    on: (event, handler) => emitter.on(event, handler),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      offState();
      scene.onRoomChanged = undefined;
      scene.dispose();
      emitter.clear();
      game.destroy(true);
    },
  };
}
