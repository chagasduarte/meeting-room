import * as Phaser from 'phaser';
import { CharacterLayers } from '../../contracts/network';

// Ordem canônica de renderização das 7 camadas no Paper Doll (padrão LPC)
export const PAPER_DOLL_LAYER_ORDER: (keyof CharacterLayers)[] = [
    'base',  // 1. Corpo / Pele
    'head',  // 2. Rosto / Cabeça
    'eyes',  // 3. Olhos
    'legs',  // 4. Calça / Pernas
    'feet',  // 5. Calçados
    'torso', // 6. Roupa / Camisa
    'hair'   // 7. Cabelo (sobre o topo)
];

export class PaperDollContainer extends Phaser.GameObjects.Container {
    public playerId: string;
    public playerName: string;
    public layerSprites: Map<string, Phaser.GameObjects.Sprite> = new Map();
    public nameText: Phaser.GameObjects.Text;

    constructor(
        scene: Phaser.Scene,
        x: number,
        y: number,
        playerId: string,
        playerName: string,
        layerTextureKeys: Record<string, string>
    ) {
        super(scene, x, y);
        this.playerId = playerId;
        this.playerName = playerName;

        scene.add.existing(this);
        scene.physics.add.existing(this);

        const body = this.body as Phaser.Physics.Arcade.Body;
        if (body) {
            body.setSize(32, 24);
            body.setOffset(-16, 8);
        }

        // 1. Instancia os 7 sprites alinhados na origem relativa (0, 0)
        PAPER_DOLL_LAYER_ORDER.forEach((layerName) => {
            const textureKey = layerTextureKeys[layerName]
            || (layerName === 'feet' ? layerTextureKeys['feet'] :  undefined);
            if (textureKey && scene.textures.exists(textureKey)) {
                const sprite = scene.add.sprite(0, 0, textureKey, 130);
                sprite.setOrigin(0.5, 0.5);
                this.add(sprite);
                this.layerSprites.set(layerName, sprite);
            }
        });

        // 2. Rótulo com o nome do jogador acima da cabeça
        this.nameText = scene.add.text(0, -42, playerName, {
            fontSize: '11px',
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 3
        }).setOrigin(0.5, 0.5);
        this.add(this.nameText);
    }

    /**
     * Toca a mesma animação em todas as 7 camadas simultaneamente.
     */
    public playAnimation(animType: string): void {
        this.layerSprites.forEach((sprite) => {
            const animKey = `${sprite.texture.key}_${animType}`;
            if (this.scene.anims.exists(animKey)) {
                sprite.play(animKey, true);
            }
        });
    }

    /**
     * Define o frame estático de repouso (idle) respeitando a direção.
     */
    public setIdleFrame(direction: 'up' | 'down' | 'left' | 'right'): void {
        const idleFrames = { up: 104, left: 117, down: 130, right: 143 };
        const frame = idleFrames[direction] ?? 130;
        this.layerSprites.forEach((sprite) => {
            sprite.stop();
            sprite.setFrame(frame);
        });
    }

    public updateLayerTexture(layerName: string, textureKey: string): void {
        const sprite = this.layerSprites.get(layerName);
        if (sprite && this.scene.textures.exists(textureKey)) {
            sprite.setTexture(textureKey);
        }
    }
}
