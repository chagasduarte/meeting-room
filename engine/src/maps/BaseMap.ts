import type * as Phaser from 'phaser';
import type { MainScene } from '../scenes/MainScene';
import { AssetLoader } from '../systems/network/AssetLoader';
import type { PortalObject } from '../systems/word/WorldSystem';

export interface NorthWallDoorSlot {
    column: number;
    texture: string;
    targetMap: string;
    /** Legenda desenhada no chão, logo abaixo da porta. */
    label?: string;
}

export interface ModularNorthWallConfig {
    leftCornerTexture: string;
    centerTexture: string;
    rightCornerTexture: string;
    columnOverrides?: Record<number, string>;
    doors?: NorthWallDoorSlot[];
}

export interface PerimeterWallsConfig {
    leftTexture: string;
    rightTexture: string;
    southTexture: string;
}

export abstract class BaseMap {
    public readonly mapName: string = 'Mapa';
    public readonly spawnPoint?: { x: number; y: number };
    protected mapWidth = 896;   // 14 tiles x 64px
    protected mapHeight = 640;  // 10 tiles x 64px
    protected readonly tileSize = 64;
    protected readonly wallHeight = 128;
    private objects: Phaser.GameObjects.GameObject[] = [];
    private disposed = false;

    constructor(protected scene: MainScene, protected assetLoader: AssetLoader) { }

    protected abstract loadAssets(): Promise<void>;
    protected abstract buildMap(): void;

    async create(): Promise<void> {
        await this.loadAssets();
        if (this.disposed) throw new Error('Criação do mapa cancelada.');
        try {
            this.buildMap();
            this.setupCameraBounds();
        } catch (error) {
            this.destroy();
            throw error;
        }
    }

    protected setupCameraBounds(): void {
        if (this.scene?.cameras?.main?.setBounds) {
            this.scene.cameras.main.setBounds(0, 0, this.mapWidth, this.mapHeight);
        }
        this.scene?.physics?.world?.setBounds?.(0, 0, this.mapWidth, this.mapHeight);
    }

    /**
     * Renderiza o piso principal ou pisos zonais perfeitamente alinhados à grade de 64x64.
     */
    protected addFloor(
        texture: string,
        x: number = this.mapWidth / 2,
        y: number = this.mapHeight / 2,
        width: number = this.mapWidth,
        height: number = this.mapHeight
    ): Phaser.GameObjects.TileSprite {
        const floor = this.scene.add.tileSprite(x, y, width, height, texture).setDepth(-100);
        this.objects.push(floor);
        return floor;
    }

    /**
     * Adiciona um tapete decorativo ou piso zonal em múltiplos exatos de 64px (depth -50).
     */
    protected addCarpet(
        texture: string,
        x: number,
        y: number,
        width: number,
        height: number
    ): Phaser.GameObjects.TileSprite {
        const carpet = this.scene.add.tileSprite(x, y, width, height, texture).setDepth(-50);
        this.objects.push(carpet);
        return carpet;
    }

    /**
     * Constrói a parede norte modular em escala 1:1 (64x128px por segmento).
     * Evita corte de tijolos, utiliza os cantos esquerdo/direito (pilares),
     * suporta janelas e estandartes no alinhamento vertical dos tijolos,
     * e embute portas perfeitamente na abertura da alvenaria com portal trigger na soleira.
     */
    protected buildModularNorthWall(config: ModularNorthWallConfig): void {
        const totalColumns = Math.floor(this.mapWidth / this.tileSize);
        const doorsByCol = new Map<number, NorthWallDoorSlot>();
        if (config.doors) {
            config.doors.forEach(d => doorsByCol.set(d.column, d));
        }

        // 1. Renderiza cada segmento visual de 64x128 ao longo da linha Y = 0..128
        for (let col = 0; col < totalColumns; col++) {
            const x = col * this.tileSize + this.tileSize / 2;
            const y = this.wallHeight / 2; // y = 64

            const doorSlot = doorsByCol.get(col);
            if (doorSlot) {
                // Instala o sprite da porta (64x128) perfeitamente integrado à parede
                const portal = Object.assign(
                    this.scene.add.tileSprite(x, y, this.tileSize, this.wallHeight, doorSlot.texture).setDepth(10),
                    { targetMap: doorSlot.targetMap }
                ) as PortalObject;
                this.objects.push(portal);
                this.scene.worldSystem.portals.add(portal);

                // O gatilho de transição fica na soleira/base da porta (y: 96..128)
                const body = portal.body as Phaser.Physics.Arcade.StaticBody;
                if (body && typeof body.setSize === 'function') {
                    body.setSize(48, 32);
                    if (typeof body.setOffset === 'function') {
                        body.setOffset(8, 96);
                    }
                    body.updateFromGameObject();
                }
            } else {
                let tex = config.centerTexture;
                if (col === 0) {
                    tex = config.leftCornerTexture;
                } else if (col === totalColumns - 1) {
                    tex = config.rightCornerTexture;
                } else if (config.columnOverrides && config.columnOverrides[col]) {
                    tex = config.columnOverrides[col];
                }

                const wallTile = this.scene.add.tileSprite(x, y, this.tileSize, this.wallHeight, tex).setDepth(10);
                this.objects.push(wallTile);
            }
        }

        // Legendas das portas; portas vizinhas alternam a altura para os textos não se sobreporem.
        let previousLabelCol = -2;
        let previousStaggered = false;
        [...doorsByCol.values()].sort((a, b) => a.column - b.column).forEach(door => {
            if (!door.label) return;
            // Em sequência de portas vizinhas, as legendas alternam entre duas alturas.
            const staggered = door.column - previousLabelCol === 1 && !previousStaggered;
            this.addDoorLabel(door.label, door.column * this.tileSize + this.tileSize / 2, this.wallHeight + 14 + (staggered ? 20 : 0));
            previousLabelCol = door.column;
            previousStaggered = staggered;
        });

        // 2. Colisão física sólida na parede norte:
        // Bloqueia continuamente exceto nos vãos das portas (para que o jogador possa entrar)
        let segmentStartCol = 0;
        for (let col = 0; col <= totalColumns; col++) {
            if (doorsByCol.has(col) || col === totalColumns) {
                const colsSpan = col - segmentStartCol;
                if (colsSpan > 0) {
                    const segWidth = colsSpan * this.tileSize;
                    const segX = segmentStartCol * this.tileSize + segWidth / 2;
                    // Colisão de y: 0 a y: 120 (base da parede norte)
                    this.addWall(segX, 60, segWidth, 120, config.centerTexture, true);
                }
                segmentStartCol = col + 1;
            }
        }
    }

    /**
     * Constrói as paredes perimetrais Leste, Oeste e Sul com escala, espessura e acabamento coerentes.
     */
    protected buildPerimeterWalls(config: PerimeterWallsConfig): void {
        const sideHeight = this.mapHeight - this.wallHeight - this.tileSize; // 640 - 128 - 64 = 448
        const sideY = this.wallHeight + sideHeight / 2; // 128 + 224 = 352

        // Parede Oeste (esquerda)
        const westWall = this.scene.add.tileSprite(this.tileSize / 2, sideY, this.tileSize, sideHeight, config.leftTexture).setDepth(15);
        this.objects.push(westWall);
        this.addWallCollision(this.tileSize / 2, sideY, this.tileSize, sideHeight);

        // Parede Leste (direita)
        const eastWall = this.scene.add.tileSprite(this.mapWidth - this.tileSize / 2, sideY, this.tileSize, sideHeight, config.rightTexture).setDepth(15);
        this.objects.push(eastWall);
        this.addWallCollision(this.mapWidth - this.tileSize / 2, sideY, this.tileSize, sideHeight);

        // Parede / Rodapé Sul (borda inferior da sala)
        const southY = this.mapHeight - this.tileSize / 2;
        const southWall = this.scene.add.tileSprite(this.mapWidth / 2, southY, this.mapWidth, this.tileSize, config.southTexture).setDepth(1000);
        this.objects.push(southWall);
        this.addWallCollision(this.mapWidth / 2, southY, this.mapWidth, this.tileSize);
    }

    /**
     * Adiciona uma mesa ou bancada com proporção e colisão no chão, usando Y-depth sorting.
     */
    protected addTable(x: number, y: number, width: number, height: number, texture: string): Phaser.GameObjects.TileSprite {
        const table = this.scene.add.tileSprite(x, y, width, height, texture).setDepth(y + height / 2);
        this.objects.push(table);
        this.addWallCollision(x, y, width, height);
        return table;
    }

    /**
     * Cria colisão de parede sólida sem renderizar sprite duplicado.
     */
    protected addWallCollision(x: number, y: number, width: number, height: number): void {
        const collisionBox = this.scene.add.tileSprite(x, y, width, height, '').setVisible(false);
        this.objects.push(collisionBox);
        this.scene.worldSystem.walls.add(collisionBox);
        const body = collisionBox.body as Phaser.Physics.Arcade.StaticBody;
        if (body && typeof body.setSize === 'function') {
            body.setSize(width, height);
            body.updateFromGameObject();
        }
    }

    /**
     * Método para adicionar uma parede física com textura visível.
     */
    protected addWall(x: number, y: number, width: number, height: number, texture: string, invisible = false): void {
        const wall = this.scene.add.tileSprite(x, y, width, height, texture).setDepth(y);
        if (invisible) wall.setVisible(false);
        this.objects.push(wall);
        this.scene.worldSystem.walls.add(wall);
        const body = wall.body as Phaser.Physics.Arcade.StaticBody;
        if (body && typeof body.setSize === 'function') {
            body.setSize(width, height);
            body.updateFromGameObject();
        }
    }

    /**
     * Método herdado / fallback de paredes de contorno simples.
     */
    protected addBoundaryWalls(texture: string): void {
        const thickness = 64;
        this.addWall(this.mapWidth / 2, thickness / 2, this.mapWidth, thickness, texture);
        this.addWall(this.mapWidth / 2, this.mapHeight - thickness / 2, this.mapWidth, thickness, texture);
        this.addWall(thickness / 2, this.mapHeight / 2, thickness, this.mapHeight, texture);
        this.addWall(this.mapWidth - thickness / 2, this.mapHeight / 2, thickness, this.mapHeight, texture);
    }

    protected registerObject(object: Phaser.GameObjects.GameObject): void {
        this.objects.push(object);
    }

    protected addPortal(x: number, y: number, texture: string, targetMap: string, width = 64, height = 128): void {
        const portal = Object.assign(
            this.scene.add.tileSprite(x, y, width, height, texture).setDepth(y),
            { targetMap }
        ) as PortalObject;
        this.objects.push(portal);
        this.scene.worldSystem.portals.add(portal);
        const body = portal.body as Phaser.Physics.Arcade.StaticBody;
        if (body && typeof body.setSize === 'function') {
            body.setSize(width, height);
            body.updateFromGameObject();
        }
    }

    /**
     * Legenda pequena no chão que diz para onde a porta leva (abaixo dos jogadores e paredes).
     */
    protected addDoorLabel(text: string, x: number, y: number): void {
        const add = this.scene?.add as unknown as {
            text?: (x: number, y: number, text: string, style: object) => Phaser.GameObjects.Text
        };
        if (!add || typeof add.text !== 'function') return;

        const label = add.text(x, y, text, {
            fontSize: '10px',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            color: '#f8fafc',
            backgroundColor: '#0f172acc',
            padding: { left: 5, right: 5, top: 2, bottom: 2 },
            align: 'center'
        });
        if (typeof label.setOrigin === 'function') label.setOrigin(0.5);
        if (typeof label.setDepth === 'function') label.setDepth(-10);
        this.registerObject(label as unknown as Phaser.GameObjects.GameObject);
    }

    /**
     * Adiciona uma placa estilizada in-game com o nome da sala.
     */
    protected addRoomTitlePlate(title: string, x: number = this.mapWidth / 2, y: number = 24): void {
        const add = this.scene?.add as unknown as {
            text?: (x: number, y: number, text: string, style: object) => Phaser.GameObjects.Text
        };
        if (!add || typeof add.text !== 'function') return;

        const plate = add.text(x, y, `✦  ${title.toUpperCase()}  ✦`, {
            fontSize: '12px',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            color: '#f8fafc',
            backgroundColor: '#0f172acc',
            padding: { left: 14, right: 14, top: 4, bottom: 4 },
            stroke: '#1e293b',
            strokeThickness: 2,
            align: 'center'
        });
        if (typeof plate.setOrigin === 'function') plate.setOrigin(0.5);
        if (typeof plate.setDepth === 'function') plate.setDepth(2000);
        this.registerObject(plate as unknown as Phaser.GameObjects.GameObject);
    }

    destroy(): void {
        if (this.disposed) return;
        this.disposed = true;
        for (const object of this.objects) {
            if (this.scene?.worldSystem?.walls?.remove) {
                this.scene.worldSystem.walls.remove(object, false, false);
            }
            if (this.scene?.worldSystem?.portals?.remove) {
                this.scene.worldSystem.portals.remove(object, false, false);
            }
            if (typeof object.destroy === 'function') {
                object.destroy();
            }
        }
        this.objects = [];
    }
}
