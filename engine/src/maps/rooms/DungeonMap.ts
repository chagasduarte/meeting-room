import * as Phaser from 'phaser';
import { BaseMap } from '../BaseMap';
import type { PortalObject } from '../../systems/word/WorldSystem';

export class DungeonMap extends BaseMap {
    public override readonly mapName = 'Masmorra';

    // A sala ocupa só x: 0..320, y: 128..448; o spawn padrão (400, 300) cairia fora das paredes.
    public override readonly spawnPoint = { x: 160, y: 352 };

    protected loadAssets(): Promise<void> {
        return this.assetLoader.loadImages([
            { key: 'dungeon-floor', url: 'assets/maps/textures/floor_tiles_tan_large.png' },
            { key: 'dungeon-rock', url: 'assets/maps/textures/wall_rock.png' },
            { key: 'dungeon-trapdoor', url: 'assets/maps/textures/wall_rock_structure.png' },
            { key: 'dungeon-door', url: 'assets/maps/textures/door_wood_window.png' },
            { key: 'dungeon-wall-brick', url: 'assets/maps/textures/wall_brick_small_stone.png' },
            { key: 'dungeon-wall-brick-depth', url: 'assets/maps/textures/wall_brick_small_stone_depth.png' },
            { key: 'dungeon-wall-corner-right', url: 'assets/maps/textures/wall_brick_stone_right.png' },
            { key: 'dungeon-window-round', url: 'assets/maps/textures/window_round_divided.png' },
            { key: 'dungeon-window-square', url: 'assets/maps/textures/window_square_vertical.png' },
            { key: 'dungeon-window-round-lit', url: 'assets/maps/textures/window_round_divided_lit.png' }
        ]);
    }

    public override async create(): Promise<void> {
        return super.create();
    }

    protected buildMap(): void {
        // 1. DEFINIÇÃO DA GRELHA (GRID METRICS):
        const TILE_SIZE = 64;
        const WALL_WIDTH = TILE_SIZE;
        const WALL_HEIGHT = TILE_SIZE * 2; // Proporção 1:2 (64x128)

        // Origem da grelha matemática plana na cena
        const gridOriginX = 0;
        // Linha de chão Y=0 em Y = WALL_HEIGHT (128px) para que a parede (altura 128px) assente sem desníveis
        const floorLineY0 = WALL_HEIGHT;

        // 2. MONTAGEM DA CAMADA DE CHÃO (Layer 0 - Profundidade Depth 0):
        // Malha de 5 colunas por 5 linhas (X: 0 a 4, Y: 0 a 4) com setOrigin(0, 0)
        for (let row = 0; row < 5; row++) {
            for (let col = 0; col < 5; col++) {
                const tileX = gridOriginX + col * TILE_SIZE;
                const tileY = floorLineY0 + row * TILE_SIZE;

                // Chão Padrão: Preencha as posições com a textura 'floor_tiles_tan_large.png'
                const floorTile = this.scene.add.tileSprite(tileX, tileY, TILE_SIZE, TILE_SIZE, 'dungeon-floor');
                if (typeof (floorTile as any).setOrigin === 'function') (floorTile as any).setOrigin(0, 0);
                floorTile.setDepth(0);
                this.registerObject(floorTile);

                // Desgaste de Rocha/Terra: Coordenadas (coluna: 0, linha: 0) e (coluna: 1, linha: 0) com 'wall_rock.png'
                if ((col === 0 && row === 0) || (col === 1 && row === 0)) {
                    const rockTile = this.scene.add.tileSprite(tileX, tileY, TILE_SIZE, TILE_SIZE, 'dungeon-rock');
                    if (typeof (rockTile as any).setOrigin === 'function') (rockTile as any).setOrigin(0, 0);
                    rockTile.setDepth(0);
                    this.registerObject(rockTile);
                }

                // Alçapão: Coordenada (coluna: 0, linha: 4) com 'wall_rock_structure.png' alinhada à grelha
                if (col === 0 && row === 4) {
                    const trapdoor = this.scene.add.tileSprite(tileX, tileY, TILE_SIZE, TILE_SIZE, 'dungeon-trapdoor');
                    if (typeof (trapdoor as any).setOrigin === 'function') (trapdoor as any).setOrigin(0, 0);
                    trapdoor.setDepth(0);
                    this.registerObject(trapdoor);
                }
            }
        }

        // 3. MONTAGEM DA CAMADA DE PAREDE (Layer 1 - Profundidade Depth 10):
        // As paredes devem ficar posicionadas exatamente acima da linha de chão Y=0 (alinhadas horizontalmente)
        // com setOrigin(0, 1)

        // Coordenada X = 0: Parede base ('wall_brick_small_stone_2.png') com sobreposição da cantoneira esquerda ('wall_brick_stone_right.png' com setFlipX(true))
        const wallBase0 = this.scene.add.tileSprite(gridOriginX + 0 * TILE_SIZE, floorLineY0, WALL_WIDTH, WALL_HEIGHT, 'dungeon-wall-brick');
        if (typeof (wallBase0 as any).setOrigin === 'function') (wallBase0 as any).setOrigin(0, 1);
        wallBase0.setDepth(10);
        this.registerObject(wallBase0);

        const leftCornerOverlay = this.scene.add.tileSprite(gridOriginX + 0 * TILE_SIZE, floorLineY0, WALL_WIDTH, WALL_HEIGHT, 'dungeon-wall-corner-right');
        if (typeof (leftCornerOverlay as any).setOrigin === 'function') (leftCornerOverlay as any).setOrigin(0, 1);
        if (typeof (leftCornerOverlay as any).setFlipX === 'function') (leftCornerOverlay as any).setFlipX(true);
        leftCornerOverlay.setDepth(10);
        this.registerObject(leftCornerOverlay);

        // Coordenada X = 1: Bloco com a janela redonda ('window_round_divided.png')
        const wallBase1 = this.scene.add.tileSprite(gridOriginX + 1 * TILE_SIZE, floorLineY0, WALL_WIDTH, WALL_HEIGHT, 'dungeon-wall-brick');
        if (typeof (wallBase1 as any).setOrigin === 'function') (wallBase1 as any).setOrigin(0, 1);
        wallBase1.setDepth(10);
        this.registerObject(wallBase1);

        const roundWin = this.scene.add.tileSprite(gridOriginX + 1 * TILE_SIZE, floorLineY0 - 32, TILE_SIZE, 64, 'dungeon-window-round');
        if (typeof (roundWin as any).setOrigin === 'function') (roundWin as any).setOrigin(0, 1);
        roundWin.setDepth(11);
        this.registerObject(roundWin);

        // Coordenada X = 2: Parede de relevo ('wall_brick_small_stone_depth_2.png')
        const wallBase2 = this.scene.add.tileSprite(gridOriginX + 2 * TILE_SIZE, floorLineY0, WALL_WIDTH, WALL_HEIGHT, 'dungeon-wall-brick-depth');
        if (typeof (wallBase2 as any).setOrigin === 'function') (wallBase2 as any).setOrigin(0, 1);
        wallBase2.setDepth(10);
        this.registerObject(wallBase2);

        // Coordenada X = 3: Bloco com a janela quadrada ('window_square_vertical.png')
        const wallBase3 = this.scene.add.tileSprite(gridOriginX + 3 * TILE_SIZE, floorLineY0, WALL_WIDTH, WALL_HEIGHT, 'dungeon-wall-brick');
        if (typeof (wallBase3 as any).setOrigin === 'function') (wallBase3 as any).setOrigin(0, 1);
        wallBase3.setDepth(10);
        this.registerObject(wallBase3);

        const squareWin = this.scene.add.tileSprite(gridOriginX + 3 * TILE_SIZE, floorLineY0 - 32, TILE_SIZE, 64, 'dungeon-window-square');
        if (typeof (squareWin as any).setOrigin === 'function') (squareWin as any).setOrigin(0, 1);
        squareWin.setDepth(11);
        this.registerObject(squareWin);

        // Coordenada X = 4: Bloco com a janela iluminada ('window_round_divided_lit.png')
        const wallBase4 = this.scene.add.tileSprite(gridOriginX + 4 * TILE_SIZE, floorLineY0, WALL_WIDTH, WALL_HEIGHT, 'dungeon-wall-brick');
        if (typeof (wallBase4 as any).setOrigin === 'function') (wallBase4 as any).setOrigin(0, 1);
        wallBase4.setDepth(10);
        this.registerObject(wallBase4);

        const litWin = this.scene.add.tileSprite(gridOriginX + 4 * TILE_SIZE, floorLineY0 - 32, TILE_SIZE, 64, 'dungeon-window-round-lit');
        if (typeof (litWin as any).setOrigin === 'function') (litWin as any).setOrigin(0, 1);
        litWin.setDepth(11);
        this.registerObject(litWin);

        // Coordenada X = 5: Finalizador de quina ('wall_brick_stone_right.png')
        const rightCorner = this.scene.add.tileSprite(gridOriginX + 5 * TILE_SIZE, floorLineY0, WALL_WIDTH, WALL_HEIGHT, 'dungeon-wall-corner-right');
        if (typeof (rightCorner as any).setOrigin === 'function') (rightCorner as any).setOrigin(0, 1);
        rightCorner.setDepth(10);
        this.registerObject(rightCorner);

        // 4. PORTA DE ENTRADA:
        // Posicione o sprite 'door_wood_window_2.png' na lateral esquerda da sala (alinhado verticalmente à margem),
        // servindo como módulo vertical de entrada, com a base ajustada à linha do chão
        const doorX = gridOriginX;
        const doorY = floorLineY0 + 2 * TILE_SIZE; // Base ajustada à linha de chão da soleira (linha 1 / Y=2)
        const doorSprite = this.scene.add.tileSprite(doorX, doorY, WALL_WIDTH, WALL_HEIGHT, 'dungeon-door');
        if (typeof (doorSprite as any).setOrigin === 'function') (doorSprite as any).setOrigin(0, 1);
        doorSprite.setDepth(10);

        const portal = Object.assign(doorSprite, { targetMap: 'main' }) as PortalObject;
        this.registerObject(portal);
        this.scene.worldSystem.portals.add(portal);

        const body = portal.body as Phaser.Physics.Arcade.StaticBody;
        if (body && typeof body.setSize === 'function') {
            body.setSize(48, 32);
            if (typeof body.setOffset === 'function') {
                body.setOffset(8, 96);
            }
            body.updateFromGameObject();
        }

        this.addDoorLabel('Salão Principal', gridOriginX + 100, doorY + 14);

        // 5. ILUMINAÇÃO (PHASER FX / LIGHTS):
        // Sistema de luzes nativo do Phaser (this.lights.enable()) e efeito visual com blend mode 'ADD'
        // posicionado sobre a janela redonda acesa (X = 4), eliminando qualquer rotação
        const sceneWithLights = this.scene as unknown as { lights?: { enable?: () => void; addLight?: (x: number, y: number, r: number, c: number, i: number) => unknown } };
        if (sceneWithLights.lights && typeof sceneWithLights.lights.enable === 'function') {
            sceneWithLights.lights.enable();
        }

        const litWindowCenterX = gridOriginX + 4 * TILE_SIZE + TILE_SIZE / 2;
        const litWindowCenterY = floorLineY0 - 64; // Centro da janela redonda iluminada

        const blendMode = (typeof Phaser !== 'undefined' && Phaser?.BlendModes?.ADD !== undefined) ? Phaser.BlendModes.ADD : 1;
        if (this.scene.add.circle) {
            const glow = this.scene.add.circle(litWindowCenterX, litWindowCenterY, 48, 0xffbb44, 0.45);
            glow.setDepth(15);
            if (typeof glow.setBlendMode === 'function') glow.setBlendMode(blendMode);
            this.registerObject(glow);

            const coreGlow = this.scene.add.circle(litWindowCenterX, litWindowCenterY, 24, 0xffe088, 0.65);
            coreGlow.setDepth(16);
            if (typeof coreGlow.setBlendMode === 'function') coreGlow.setBlendMode(blendMode);
            this.registerObject(coreGlow);
        }

        if (sceneWithLights.lights && typeof sceneWithLights.lights.addLight === 'function') {
            sceneWithLights.lights.addLight(litWindowCenterX, litWindowCenterY, 160, 0xffbb44, 2.0);
        }

        // Placa indicativa com o nome da sala (Masmorra)
        this.addRoomTitlePlate(this.mapName, gridOriginX + 192, 24);

        // 6. COLISÕES SÓLIDAS PERIMETRAIS DA SALA
        this.addWallCollision(gridOriginX + 3 * TILE_SIZE, floorLineY0 - 32, 6 * TILE_SIZE, 64);
        this.addWallCollision(gridOriginX + 5 * TILE_SIZE + 32, floorLineY0 + 2.5 * TILE_SIZE, 64, 5 * TILE_SIZE);
        this.addWallCollision(gridOriginX + 2.5 * TILE_SIZE, floorLineY0 + 5 * TILE_SIZE + 32, 5 * TILE_SIZE, 64);
        this.addWallCollision(gridOriginX - 32, floorLineY0 + 3.5 * TILE_SIZE, 64, 3 * TILE_SIZE);
    }
}
