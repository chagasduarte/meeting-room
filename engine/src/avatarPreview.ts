import * as Phaser from 'phaser';
import type { AvatarConfig } from './contracts/avatar';
import { PreviewScene } from './scenes/PreviewScene';

export type AvatarAnimation = 'idle' | 'walk' | 'run';

export interface AvatarPreviewOptions {
  parent: HTMLElement;
  /** Base das URLs de sprites, ex.: "/assets". */
  assetsBaseUrl: string;
  config?: AvatarConfig;
  animation?: AvatarAnimation;
  /** Lado do canvas em pixels. Padrão 240. */
  size?: number;
}

export interface AvatarPreviewHandle {
  update(config: AvatarConfig, animation?: AvatarAnimation): void;
  destroy(): void;
}

/** Preview do avatar (camadas empilhadas, parado ou andando) para o criador de personagem. */
export function createAvatarPreview(options: AvatarPreviewOptions): AvatarPreviewHandle {
  const size = options.size ?? 240;
  const scene = new PreviewScene(options.assetsBaseUrl);
  if (options.config) scene.updateAvatar(options.config, options.animation);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: options.parent,
    width: size,
    height: size,
    transparent: true,
    pixelArt: true,
    physics: { default: 'arcade' },
    scene: [scene],
  });
  let destroyed = false;

  return {
    update: (config, animation) => { if (!destroyed) scene.updateAvatar(config, animation); },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      game.destroy(true);
    },
  };
}
