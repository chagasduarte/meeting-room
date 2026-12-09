import * as Phaser from 'phaser';
import { BaseMap } from '../BaseMap';
import type { PortalObject } from '../../systems/word/WorldSystem';

export class OutMap extends BaseMap {
    public override readonly mapName = 'Lado de Fora';

    // Mapa bem grande: 40 colunas x 30 linhas (2560px x 1920px)
    protected override mapWidth = 2560;
    protected override mapHeight = 1920;

    // Ponto de spawn: Do lado de fora da porta da casa (centro-norte do mapa)
    public override readonly spawnPoint = { x: 1248, y: 832 };

    protected loadAssets(): Promise<void> {
        return this.assetLoader.loadImages([
            // Terrenos e pisos naturais externos
            { key: 'out-grass', url: 'assets/maps/textures/floor_ground_grass.png' },
            { key: 'out-dirt', url: 'assets/maps/textures/floor_ground_dirt.png' },
            { key: 'out-cobble', url: 'assets/maps/textures/floor_stone_sand_random.png' },
            { key: 'out-sand', url: 'assets/maps/textures/floor_ground_sand.png' },
            { key: 'out-water', url: 'assets/maps/textures/floor_ground_water.png' },
            // Estrutura e muros da Casa
            { key: 'house-floor', url: 'assets/maps/textures/floor_tiles_tan_large.png' },
            { key: 'house-wall-center', url: 'assets/maps/textures/wall_brick_sand_center.png' },
            { key: 'house-wall-left', url: 'assets/maps/textures/wall_brick_sand_left.png' },
            { key: 'house-wall-right', url: 'assets/maps/textures/wall_brick_sand_right.png' },
            { key: 'house-wall-pillar', url: 'assets/maps/textures/wall_brick_sand_both.png' },
            { key: 'house-roof', url: 'assets/maps/textures/roof_clay_red_center.png' },
            { key: 'house-door', url: 'assets/maps/textures/door_wood_window_lit.png' },
            // Elementos decorativos e limites
            { key: 'out-border', url: 'assets/maps/textures/floor_stone_sand_trimsheet.png' },
            { key: 'out-bench', url: 'assets/maps/textures/timber_square_planks.png' },
            { key: 'out-rock', url: 'assets/maps/textures/wall_rock.png' },
            { key: 'out-rock-structure', url: 'assets/maps/textures/wall_rock_structure.png' },
            { key: 'out-gate', url: 'assets/maps/textures/door_metal_gate.png' }
        ]);
    }

    protected buildMap(): void {
        const TILE = this.tileSize; // 64px

        // 1. TERRENO BASE: Campo de grama aberto cobrindo todo o mapa de 2560x1920 (Depth -100)
        this.addFloor('out-grass', this.mapWidth / 2, this.mapHeight / 2, this.mapWidth, this.mapHeight);

        // 2. A CASA (LUGAR CERCADO DE MUROS REPRESENTANDO O INÍCIO):
        // Coordenadas da Casa: Colunas 16 a 23 (8 tiles = 512px), Linhas 6 a 11 (6 tiles = 384px)
        const houseX = 16 * TILE; // 1024px
        const houseY = 6 * TILE;  // 384px
        const houseW = 8 * TILE;  // 512px
        const houseH = 6 * TILE;  // 384px
        const houseCenterX = houseX + houseW / 2; // 1280px (centro exato do mapa)
        const houseFrontY = houseY + houseH;     // 768px (linha da parede sul/fachada)

        // Piso interior da Casa (cerâmica/ladrilhos do Salão Principal)
        this.addCarpet('house-floor', houseCenterX, houseY + houseH / 2, houseW - 32, houseH - 32);

        // Telhado e Parede Norte da Casa (Linha Y = houseY - TILE = 320..384)
        for (let c = 0; c < 8; c++) {
            const wx = houseX + c * TILE + TILE / 2;
            // Telhado inclinado no topo
            const roof = this.scene.add.tileSprite(wx, houseY - 32, TILE, 64, 'house-roof').setDepth(20);
            this.registerObject(roof);
            // Parede estrutural norte
            let wallTex = 'house-wall-center';
            if (c === 0) wallTex = 'house-wall-left';
            else if (c === 7) wallTex = 'house-wall-right';
            const wall = this.scene.add.tileSprite(wx, houseY + 32, TILE, 64, wallTex).setDepth(15);
            this.registerObject(wall);
        }
        // Colisão sólida da parede norte da Casa
        this.addWallCollision(houseCenterX, houseY + 16, houseW, 96);

        // Muros Laterais da Casa (Oeste e Leste):
        // Muro Oeste (Coluna 16, Linhas 7 a 11)
        const westWall = this.scene.add.tileSprite(houseX + 16, houseY + 2.5 * TILE + 64, 32, houseH - 64, 'house-wall-pillar').setDepth(15);
        this.registerObject(westWall);
        this.addWallCollision(houseX + 16, houseY + 2.5 * TILE + 64, 32, houseH - 64);

        // Muro Leste (Coluna 23, Linhas 7 a 11)
        const eastWall = this.scene.add.tileSprite(houseX + houseW - 16, houseY + 2.5 * TILE + 64, 32, houseH - 64, 'house-wall-pillar').setDepth(15);
        this.registerObject(eastWall);
        this.addWallCollision(houseX + houseW - 16, houseY + 2.5 * TILE + 64, 32, houseH - 64);

        // Muro Sul (Fachada Frontal da Casa) COM APENAS UMA PORTA:
        // A porta fica na coluna 19 (centro da fachada: X = 1248px, Y = houseFrontY)
        const doorCol = 3; // Índice relativo de 0 a 7
        const doorX = houseX + doorCol * TILE + TILE / 2; // 1024 + 3*64 + 32 = 1248px
        const doorY = houseFrontY;

        for (let c = 0; c < 8; c++) {
            const wx = houseX + c * TILE + TILE / 2;
            if (c === doorCol) {
                // A ÚNICA PORTA PARA ENTRAR NA CASA (Leva de volta para o Salão Principal 'main')
                const portal = Object.assign(
                    this.scene.add.tileSprite(doorX, doorY, TILE, 128, 'house-door').setDepth(10),
                    { targetMap: 'main' }
                ) as PortalObject;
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
            } else {
                // Segmentos de muro frontal sólido
                let tex = 'house-wall-center';
                if (c === 0) tex = 'house-wall-left';
                else if (c === 7) tex = 'house-wall-right';
                const wallSegment = this.scene.add.tileSprite(wx, doorY, TILE, 128, tex).setDepth(10);
                this.registerObject(wallSegment);
            }
        }

        // Colisões sólidas dos muros frontais da Casa (exceto no vão da porta):
        // Lado esquerdo da porta (Colunas 0..2)
        const leftWallW = doorCol * TILE;
        this.addWallCollision(houseX + leftWallW / 2, doorY, leftWallW, 96);
        // Lado direito da porta (Colunas 4..7)
        const rightWallW = (8 - doorCol - 1) * TILE;
        this.addWallCollision(houseX + (doorCol + 1) * TILE + rightWallW / 2, doorY, rightWallW, 96);

        // Placa indicativa "Casa" na frente da estrutura
        this.addRoomTitlePlate('Casa', houseCenterX, houseFrontY - 80);

        // 3. CAMINHOS E ESTRADAS DO LADO DE FORA:
        // Estrada principal de paralelepípedos saindo da porta da Casa em direção ao sul (Y: 800 até 1400)
        this.addCarpet('out-cobble', doorX, 1100, 128, 600);

        // Cruzamento leste-oeste cortando o mapa (Y = 1100, X: 300 até 2260)
        this.addCarpet('out-dirt', this.mapWidth / 2, 1100, 1800, 96);

        // Portão do Campo de Futebol na ponta oeste da estrada
        this.addPortal(344, 1100, 'out-gate', 'football');
        this.addRoomTitlePlate('Campo de Futebol', 344, 1020);

        // 4. LAGO / ÁREA AQUÁTICA A LESTE (Sudeste):
        // Lago orgânico com margem de areia e água profunda com colisão
        const lakeCenterX = 1920;
        const lakeCenterY = 1350;
        const lakeW = 640;
        const lakeH = 512;
        // Margem de areia em volta do lago
        this.addCarpet('out-sand', lakeCenterX, lakeCenterY, lakeW + 64, lakeH + 64);
        // Superfície de água cristalina
        const lakeWater = this.scene.add.tileSprite(lakeCenterX, lakeCenterY, lakeW, lakeH, 'out-water').setDepth(-40);
        this.registerObject(lakeWater);
        // Colisão na água profunda para evitar que o jogador caia no fundo do lago
        this.addWallCollision(lakeCenterX, lakeCenterY, lakeW - 32, lakeH - 32);

        // 5. PRAÇA / JARDIM A OESTE (Sudoeste):
        // Área pavimentada com bancos de madeira e formações rochosas naturais
        const gardenX = 640;
        const gardenY = 1350;
        this.addCarpet('out-cobble', gardenX, gardenY, 384, 384);
        this.addTable(gardenX - 96, gardenY, 96, 48, 'out-bench');
        this.addTable(gardenX + 96, gardenY, 96, 48, 'out-bench');

        // Formações rochosas naturais decorativas
        const rock1 = this.scene.add.tileSprite(gardenX, gardenY - 96, 64, 128, 'out-rock').setDepth(gardenY - 96);
        this.registerObject(rock1);
        this.addWallCollision(gardenX, gardenY - 64, 48, 48);

        const rock2 = this.scene.add.tileSprite(1600, 768, 64, 128, 'out-rock-structure').setDepth(768);
        this.registerObject(rock2);
        this.addWallCollision(1600, 768 + 32, 48, 48);

        // 6. DELIMITAÇÃO PERIMETRAL EXTERNA (Bordas do Mundo de 2560x1920):
        // Limite Norte
        this.addWallCollision(this.mapWidth / 2, 16, this.mapWidth, 32);
        // Limite Sul
        this.addWallCollision(this.mapWidth / 2, this.mapHeight - 16, this.mapWidth, 32);
        // Limite Oeste
        this.addWallCollision(16, this.mapHeight / 2, 32, this.mapHeight);
        // Limite Leste
        this.addWallCollision(this.mapWidth - 16, this.mapHeight / 2, 32, this.mapHeight);

        // Rodapé de acabamento perimetral nas bordas do terreno
        const southBorder = this.scene.add.tileSprite(this.mapWidth / 2, this.mapHeight - 16, this.mapWidth, 32, 'out-border').setDepth(100);
        this.registerObject(southBorder);

        // Placa com o nome do mapa na entrada
        this.addRoomTitlePlate(this.mapName, doorX, 896);
    }
}
