import * as Phaser from 'phaser';
import { PlayerState } from './PlayerState';
import { CharacterCustomization, Direction } from '../../contracts/network';
import { PAPER_DOLL_LAYER_ORDER } from './PaperDollContainer';

const LPC_DIRECTION_DATA: Record<Direction, { idleFrame: number; walkStart: number; walkEnd: number }> = {
    up: { idleFrame: 0, walkStart: 0, walkEnd: 8 },
    left: { idleFrame: 13, walkStart: 13, walkEnd: 21 },
    down: { idleFrame: 26, walkStart: 26, walkEnd: 34 },
    right: { idleFrame: 39, walkStart: 39, walkEnd: 47 }
};

export abstract class BasePlayer extends Phaser.Physics.Arcade.Sprite {

    public playerId!: string;
    public mediaIdentity: string = '';
    public heroKey!: string;
    public currentState: PlayerState = PlayerState.IDLE;
    public lastDirection: Direction = 'down';
    public targetX: number = 0;
    public targetY: number = 0;
    public currentHp: number = 100;
    public maxHp: number = 100;

    public hasCustomization = false;
    public customization?: CharacterCustomization;
    private currentAnimState: 'idle' | 'walk' | 'run' | 'attack' = 'idle';
    private currentAnimDirection: Direction = 'down';

    public layerSprites: Map<string, Phaser.GameObjects.Sprite> = new Map();
    private nameText!: Phaser.GameObjects.Text;
    private hpBar!: Phaser.GameObjects.Graphics;
    private hairSprite?: Phaser.GameObjects.Sprite;
    private shirtSprite?: Phaser.GameObjects.Sprite;
    private damageTimer?: Phaser.Time.TimerEvent;
    private attackTimer?: Phaser.Time.TimerEvent;
    private attackCompleteEvent?: string;
    private disposed = false;

    private readonly hairTints: Record<string, number> = {
        hair_brown: 0x8b5a2b,
        hair_black: 0x1f2937,
        hair_blonde: 0xfacc15,
    };

    private readonly shirtTints: Record<string, number> = {
        shirt_blue: 0x3b82f6,
        shirt_red: 0xef4444,
        shirt_green: 0x10b981,
    };

    constructor(
        scene: Phaser.Scene,
        x: number,
        y: number,
        texture: string
    ) {
        super(scene, x, y, texture);

        scene.add.existing(this);
        scene.physics.add.existing(this);
        this.targetX = x;
        this.targetY = y;

        // Caixa de colisão 2.5D focada nos pés do personagem (32x20px, centralizada na base do sprite 64x64)
        if (this.body && typeof (this.body as any).setSize === 'function') {
            (this.body as Phaser.Physics.Arcade.Body).setSize(32, 20);
            (this.body as Phaser.Physics.Arcade.Body).setOffset(16, 44);
        }

        this.scene.events.once('update', this.createUI, this);
    }

    private createUI() {
        if (!this.scene) return;
        
        // Texto do nome (profundidade superior para não ser sobreposto por objetos de cenário)
        this.nameText = this.scene.add.text(this.x, this.y - 40, this.name || 'Player', {
            fontSize: '12px',
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 3
        }).setOrigin(0.5, 1).setDepth(20000).setVisible(this.visible);

        // Barra de HP
        this.hpBar = this.scene.add.graphics().setDepth(20000).setPosition(this.x, this.y - 35).setVisible(this.visible);
        this.drawHpBar();
    }

    private drawHpBar() {
        if (!this.hpBar) return;
        this.hpBar.clear();

        const barWidth = 40;
        const barHeight = 5;
        const x = -barWidth / 2;
        const y = 0;

        // Fundo (preto/cinza escuro)
        this.hpBar.fillStyle(0x000000, 0.8);
        this.hpBar.fillRect(x, y, barWidth, barHeight);

        // Barra verde/vermelha proporcional
        const hpPercentage = Phaser.Math.Clamp(this.currentHp / this.maxHp, 0, 1);
        const hpColor = hpPercentage > 0.5 ? 0x2ecc71 : (hpPercentage > 0.2 ? 0xf1c40f : 0xe74c3c);
        
        this.hpBar.fillStyle(hpColor, 1);
        this.hpBar.fillRect(x, y, barWidth * hpPercentage, barHeight);
    }

    public setAvatarCustomization(customization: CharacterCustomization): void {
        this.customization = customization;
        this.hasCustomization = true;

        // Hide legacy heroi1 base sprite completely
        if (typeof super.setAlpha === 'function') {
            super.setAlpha(0);
        }
        if (this.shirtSprite) this.shirtSprite.setVisible(false);
        if (this.hairSprite) this.hairSprite.setVisible(false);

        if (!this.scene) return;

        this.syncCustomizationAnimation(this.anims?.currentAnim?.key);
    }

    public setAvatarLayers(config: { hair?: string; shirt?: string }): void {
        if (!this.scene || this.hasCustomization) return;

        // Camada 1: Roupa
        if (config.shirt && config.shirt !== 'none') {
            if (!this.shirtSprite) {
                this.shirtSprite = this.scene.add.sprite(this.x, this.y, this.texture.key).setDepth(this.depth + 0.1);
            }
            this.shirtSprite.setTexture(this.texture.key);
            this.shirtSprite.setTint(this.shirtTints[config.shirt] || 0xffffff);
            this.shirtSprite.setVisible(this.visible);
        } else if (this.shirtSprite) {
            this.shirtSprite.setVisible(false);
        }

        // Camada 2: Cabelo
        if (config.hair && config.hair !== 'none') {
            if (!this.hairSprite) {
                this.hairSprite = this.scene.add.sprite(this.x, this.y, this.texture.key).setDepth(this.depth + 0.2);
            }
            this.hairSprite.setTexture(this.texture.key);
            this.hairSprite.setTint(this.hairTints[config.hair] || 0xffffff);
            this.hairSprite.setVisible(this.visible);
        } else if (this.hairSprite) {
            this.hairSprite.setVisible(false);
        }
    }

    override setAlpha(topLeft?: number, topRight?: number, bottomLeft?: number, bottomRight?: number): this {
        if (this.hasCustomization) {
            return typeof super.setAlpha === 'function' ? super.setAlpha(0) : this;
        }
        return typeof super.setAlpha === 'function' ? super.setAlpha(topLeft, topRight, bottomLeft, bottomRight) : this;
    }

    override play(
        key: string | Phaser.Animations.Animation | Phaser.Types.Animations.PlayAnimationConfig,
        ignoreIfPlaying?: boolean
    ): this {
        super.play(key as any, ignoreIfPlaying);
        if (this.hasCustomization) {
            const animKey = typeof key === 'string'
                ? key
                : (typeof key === 'object' && key && 'key' in key ? (key as any).key : undefined);
            this.syncCustomizationAnimation(animKey);
        }
        return this;
    }

    public syncCustomizationAnimation(animKey?: string): void {
        if (!this.hasCustomization || !this.customization || !this.scene) return;

        let state: 'idle' | 'walk' | 'run' | 'attack' = 'idle';
        let direction: Direction = this.lastDirection || 'down';

        if (animKey) {
            if (animKey.includes('walk')) state = 'walk';
            else if (animKey.includes('run')) state = 'run';
            else if (animKey.includes('attack')) state = 'attack';
            else if (animKey.includes('idle')) state = 'idle';
            else if (this.currentState === PlayerState.WALKING) state = 'walk';

            if (animKey.endsWith('up')) direction = 'up';
            else if (animKey.endsWith('left')) direction = 'left';
            else if (animKey.endsWith('right')) direction = 'right';
            else if (animKey.endsWith('down')) direction = 'down';
        } else {
            state = this.currentState === PlayerState.WALKING ? 'walk' : 'idle';
            direction = this.lastDirection || 'down';
        }

        this.currentAnimState = state;
        this.currentAnimDirection = direction;

        const dirData = LPC_DIRECTION_DATA[direction] ?? LPC_DIRECTION_DATA.down;
        const isWalking = state === 'walk' || state === 'run';

        PAPER_DOLL_LAYER_ORDER.forEach((layerName, index) => {
            const optionId = this.customization!.layers[layerName];
            if (!optionId || optionId === 'none') {
                const existing = this.layerSprites.get(layerName);
                if (existing) existing.setVisible(false);
                return;
            }

            const stateSuffix = isWalking ? '_walk' : '_idle';
            const primaryKey = `char_${this.customization!.gender}_${layerName}_${optionId}${stateSuffix}`;
            const genericKey = `char_${this.customization!.gender}_${layerName}_${optionId}`;
            const altKey = `char_${this.customization!.gender}_${layerName}_${optionId}_${isWalking ? 'idle' : 'walk'}`;

            let textureKey = primaryKey;
            if (!this.scene.textures?.exists(textureKey)) {
                if (this.scene.textures?.exists(genericKey)) {
                    textureKey = genericKey;
                } else if (this.scene.textures?.exists(altKey)) {
                    textureKey = altKey;
                } else {
                    return;
                }
            }

            let sprite = this.layerSprites.get(layerName);
            if (!sprite) {
                if (this.scene.add?.sprite) {
                    sprite = this.scene.add.sprite(this.x, this.y, textureKey);
                    sprite.setDepth(this.depth + (index + 1) * 0.02);
                    this.layerSprites.set(layerName, sprite);
                } else {
                    return;
                }
            } else if (sprite.texture?.key !== textureKey) {
                sprite.setTexture(textureKey);
            }

            sprite.setVisible(this.visible);

            if (isWalking) {
                const layerAnimKey = `${textureKey}_${direction}`;
                if (!this.scene.anims?.exists(layerAnimKey) && this.scene.anims?.create) {
                    this.scene.anims.create({
                        key: layerAnimKey,
                        frames: this.scene.anims.generateFrameNumbers(textureKey, {
                            start: dirData.walkStart,
                            end: dirData.walkEnd
                        }),
                        frameRate: 10,
                        repeat: -1
                    });
                }
                if (this.scene.anims?.exists(layerAnimKey)) {
                    sprite.play({ key: layerAnimKey, repeat: -1 }, true);
                } else {
                    sprite.stop();
                    sprite.setFrame(dirData.idleFrame);
                }
            } else {
                sprite.stop();
                sprite.setFrame(dirData.idleFrame);
            }
        });
    }

    override preUpdate(time: number, delta: number) {
        if (typeof super.preUpdate === 'function') {
            super.preUpdate(time, delta);
        }
        const isVisible = this.visible;

        // Depth sorting contínuo baseado na coordenada Y dos pés (2.5D top-down)
        if (typeof this.setDepth === 'function') {
            this.setDepth(this.y);
        }
        const currentDepth = this.depth;

        let index = 0;
        this.layerSprites.forEach(sprite => {
            sprite.setPosition(this.x, this.y);
            sprite.setDepth(currentDepth + (index + 1) * 0.02);
            sprite.setVisible(isVisible);
            index++;
        });

        if (this.hasCustomization) {
            if (this.shirtSprite) this.shirtSprite.setVisible(false);
            if (this.hairSprite) this.hairSprite.setVisible(false);
            if (this.lastDirection !== this.currentAnimDirection && this.currentState === PlayerState.IDLE) {
                this.syncCustomizationAnimation();
            }
        } else {
            const currentFrame = this.frame?.name;
            if (this.shirtSprite) {
                this.shirtSprite.setPosition(this.x, this.y);
                if (currentFrame !== undefined) this.shirtSprite.setFrame(currentFrame);
                this.shirtSprite.setVisible(isVisible);
            }
            if (this.hairSprite) {
                this.hairSprite.setPosition(this.x, this.y);
                if (currentFrame !== undefined) this.hairSprite.setFrame(currentFrame);
                this.hairSprite.setVisible(isVisible);
            }
        }

        this.updateUI();
    }

    override setVisible(value: boolean): this {
        super.setVisible(value);
        this.nameText?.setVisible(value);
        this.hpBar?.setVisible(value);
        this.layerSprites.forEach(sprite => sprite.setVisible(value));
        if (!this.hasCustomization) {
            this.shirtSprite?.setVisible(value);
            this.hairSprite?.setVisible(value);
        } else {
            this.shirtSprite?.setVisible(false);
            this.hairSprite?.setVisible(false);
        }
        return this;
    }

    private updateUI() {
        if (this.nameText) {
            this.nameText.setPosition(this.x, this.y - 40);
            this.nameText.setText(this.name || 'Player').setVisible(this.visible);
        }
        if (this.hpBar) {
            this.hpBar.setPosition(this.x, this.y - 35).setVisible(this.visible);
        }
    }

    setHealth(currentHp: number): void {
        if (!Number.isFinite(currentHp)) return;
        this.currentHp = Phaser.Math.Clamp(currentHp, 0, this.maxHp);
        if (this.hpBar) this.drawHpBar();
    }

    startAttack(): boolean {
        if (this.disposed || this.currentState === PlayerState.ATTACKING) return false;
        const key = `${this.heroKey}_attack_${this.lastDirection}`;
        if (!this.scene.anims.exists(key)) return false;

        this.currentState = PlayerState.ATTACKING;
        (this.body as Phaser.Physics.Arcade.Body).setVelocity(0);
        this.attackCompleteEvent = `animationcomplete-${key}`;
        this.once(this.attackCompleteEvent, this.finishAttack, this);
        // The timer also releases the state if an animation is interrupted.
        this.attackTimer = this.scene.time.delayedCall(750, () => this.finishAttack());
        this.play(key, true);
        return true;
    }

    private finishAttack(): void {
        this.attackTimer?.remove(false);
        this.attackTimer = undefined;
        if (this.attackCompleteEvent) {
            this.off(this.attackCompleteEvent, this.finishAttack, this);
            this.attackCompleteEvent = undefined;
        }
        if (this.disposed) return;
        this.currentState = PlayerState.IDLE;
        this.play(`${this.heroKey}_idle_${this.lastDirection}`, true);
    }

    takeDamage(_damage: number, currentHp: number): void {
        if (this.disposed) return;
        this.setHealth(currentHp);
        this.setTint(0xff0000);
        this.layerSprites.forEach(s => s.setTint(0xff0000));
        this.damageTimer?.remove(false);
        this.damageTimer = this.scene?.time?.delayedCall(100, () => {
            this.damageTimer = undefined;
            if (!this.disposed) {
                this.clearTint();
                this.layerSprites.forEach(s => s.clearTint());
            }
        });
    }

    override destroy(fromScene?: boolean) {
        if (this.disposed) return;
        this.disposed = true;
        this.scene?.events.off('update', this.createUI, this);
        this.damageTimer?.remove(false);
        this.finishAttack();
        if (this.nameText) this.nameText.destroy();
        if (this.hpBar) this.hpBar.destroy();
        this.layerSprites.forEach(sprite => sprite.destroy());
        this.layerSprites.clear();
        if (this.shirtSprite) this.shirtSprite.destroy();
        if (this.hairSprite) this.hairSprite.destroy();
        super.destroy(fromScene);
    }
}
