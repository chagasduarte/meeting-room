import * as Phaser from 'phaser';
import type { AvatarConfig } from '../contracts/avatar';
import { resolveAssetUrl } from '../assets';

const LAYER_DEPTHS: Record<string, number> = {
  base: 10,
  head: 20,
  eyes: 30,
  legs: 40,
  feet: 50,
  shoes: 50,
  torso: 60,
  hair: 70
};

export class PreviewScene extends Phaser.Scene {
  // Sprites dinâmicos para cada camada do catálogo
  private dynamicSprites: Map<string, Phaser.GameObjects.Sprite> = new Map();

  private currentConfig!: AvatarConfig;
  private currentGender?: string;
  private currentAnimation: 'idle' | 'walk' | 'run' = 'idle';
  private isReady = false;

  constructor(private readonly assetsBaseUrl = 'assets') {
    super({ key: 'PreviewScene' });
  }

  preload(): void {
    // Spritesheets são carregados dinamicamente sob demanda
  }

  create(): void {
    this.cameras.main.setZoom(3.5);
    this.cameras.main.setRoundPixels(true);
    this.isReady = true;

    if (this.currentConfig) {
      this.applyAvatarConfig(this.currentConfig);
    }
  }

  public updateAvatar(config: AvatarConfig, animationState?: 'idle' | 'walk' | 'run'): void {
    if (animationState) {
      this.currentAnimation = animationState;
    }
    this.currentConfig = config;
    if (this.isReady) {
      this.applyAvatarConfig(config);
    }
  }

  public setAnimation(state: 'idle' | 'walk' | 'run'): void {
    this.currentAnimation = state;
  }

  public toggleAnimation(): 'idle' | 'walk' {
    this.currentAnimation = this.currentAnimation === 'idle' ? 'walk' : 'idle';
    if (this.isReady && this.currentConfig) {
      this.applyAvatarConfig(this.currentConfig);
    }
    return this.currentAnimation;
  }

  private applyAvatarConfig(config: AvatarConfig): void {
    if (!this.isReady) return;

    // Se o gênero mudou, oculta todos os sprites anteriores imediatamente para evitar sobreposição
    if (this.currentGender && this.currentGender !== config.gender) {
      this.dynamicSprites.forEach(sprite => sprite.setVisible(false));
    }
    this.currentGender = config.gender;

    this.applyDynamicLayers(config);
  }

  private applyDynamicLayers(config: AvatarConfig): void {
    const layerPaths = config.layerPaths || {};
    const layers = Object.keys(layerPaths);
    const centerX = this.scale.width / 2;
    const centerY = this.scale.height / 2;
    const animState = this.currentAnimation;

    let needsLoad = false;

    // 1. Enfileira texturas do estado atual que ainda não foram carregadas
    layers.forEach(layer => {
      const optionId = config.layers?.[layer] || 'default';
      const textureKey = `char_${config.gender}_${layer}_${optionId}_${animState}`;
      const path = layerPaths[layer];

      if (path && !this.textures.exists(textureKey)) {
        needsLoad = true;
        this.load.spritesheet(textureKey, resolveAssetUrl(this.assetsBaseUrl, path), {
          frameWidth: 64,
          frameHeight: 64
        });
      }
    });

    const onReady = () => {
      if (!this.isReady) return;

      // 2. Oculta camadas que não pertencem ao avatar atual
      this.dynamicSprites.forEach((sprite, key) => {
        if (!layers.includes(key)) {
          sprite.setVisible(false);
        }
      });

      // 3. Cria ou atualiza o sprite para cada camada ativa
      layers.forEach(layer => {
        const optionId = config.layers?.[layer] || 'default';
        const textureKey = `char_${config.gender}_${layer}_${optionId}_${animState}`;

        if (!this.textures.exists(textureKey)) return;

        this.ensureLayerAnimations(textureKey);

        const downFrame = this.getDownFrame(textureKey);
        let sprite = this.dynamicSprites.get(layer);

        if (!sprite) {
          sprite = this.add.sprite(centerX, centerY, textureKey, downFrame);
          sprite.setOrigin(0.5, 0.5);
          this.dynamicSprites.set(layer, sprite);
        } else {
          sprite.setTexture(textureKey, downFrame);
          sprite.setOrigin(0.5, 0.5);
        }

        const depth = LAYER_DEPTHS[layer] ?? 35;
        sprite.setDepth(depth);
        sprite.setVisible(true);
        sprite.setPosition(centerX, centerY);
      });

      this.playSyncedAnimation();
    };

    if (needsLoad) {
      if (this.load.isLoading()) {
        const onPreviousComplete = () => {
          this.load.off(Phaser.Loader.Events.COMPLETE, onPreviousComplete);
          this.applyDynamicLayers(config);
        };
        this.load.once(Phaser.Loader.Events.COMPLETE, onPreviousComplete);
        return;
      }

      const finish = () => {
        this.load.off(Phaser.Loader.Events.COMPLETE, finish);
        this.load.off('loaderror', finish);
        onReady();
      };

      this.load.once(Phaser.Loader.Events.COMPLETE, finish);
      this.load.once('loaderror', finish);
      this.load.start();
    } else {
      onReady();
    }
  }

  /**
   * Identifica dinamicamente o frame virado para o sul (Down / Frente):
   * - Folhas modulares (altura <= 256px, 4 linhas): linha 2 = frame 26
   * - Folhas legadas completas (altura > 256px): linha 10 = frame 130
   */
  private getDownFrame(textureKey: string): number {
    if (!this.textures.exists(textureKey)) return 26;
    const texture = this.textures.get(textureKey);
    const source = texture.getSourceImage() as { height?: number };
    return (source && source.height && source.height <= 256) ? 26 : 130;
  }

  private ensureLayerAnimations(textureKey: string): void {
    const isModular = this.getDownFrame(textureKey) === 26;
    const downIdle = isModular ? 26 : 130;
    const downWalkStart = isModular ? 26 : 130;
    const downWalkEnd = isModular ? 34 : 138;

    const idleKey = `${textureKey}_idle`;
    if (!this.anims.exists(idleKey)) {
      this.anims.create({
        key: idleKey,
        frames: [{ key: textureKey, frame: downIdle }],
        frameRate: 1,
        repeat: -1
      });
    }

    const walkKey = `${textureKey}_walk`;
    if (!this.anims.exists(walkKey)) {
      this.anims.create({
        key: walkKey,
        frames: this.anims.generateFrameNumbers(textureKey, { start: downWalkStart, end: downWalkEnd }),
        frameRate: 10,
        repeat: -1
      });
    }

    const runKey = `${textureKey}_run`;
    if (!this.anims.exists(runKey)) {
      this.anims.create({
        key: runKey,
        frames: this.anims.generateFrameNumbers(textureKey, { start: downWalkStart, end: downWalkEnd }),
        frameRate: 14,
        repeat: -1
      });
    }
  }

  private playSyncedAnimation(): void {
    const hasDynamicLayers = this.currentConfig?.layerPaths && Object.keys(this.currentConfig.layerPaths).length > 0;
    if (!hasDynamicLayers) return;

    const animState = this.currentAnimation;

    this.dynamicSprites.forEach((sprite, layer) => {
      if (!sprite.visible) return;
      const optionId = this.currentConfig.layers?.[layer] || 'default';
      const textureKey = `char_${this.currentConfig.gender}_${layer}_${optionId}_${animState}`;
      const animKey = `${textureKey}_${animState}`;

      if (animState === 'idle') {
        const downFrame = this.getDownFrame(textureKey);
        sprite.stop();
        sprite.setFrame(downFrame);
      } else if (this.anims.exists(animKey)) {
        sprite.play({ key: animKey, repeat: -1 }, true);
      } else {
        const downFrame = this.getDownFrame(textureKey);
        sprite.stop();
        sprite.setFrame(downFrame);
      }
    });
  }
}