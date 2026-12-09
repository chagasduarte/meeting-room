import { BaseMap } from '../BaseMap';

export class OfficeMap extends BaseMap {
    public override readonly mapName = 'Escritório';

    protected loadAssets(): Promise<void> {
        return this.assetLoader.loadImages([
            { key: 'office-floor', url: 'assets/maps/textures/floor_wood_planks_wide.png' },
            { key: 'office-carpet', url: 'assets/maps/textures/floor_tiles_blue_large.png' },
            { key: 'wall-small-stone', url: 'assets/maps/textures/wall_brick_small_stone.png' },
            { key: 'wall-pillar', url: 'assets/maps/textures/wall_brick_stone_both.png' },
            { key: 'window-tall', url: 'assets/maps/textures/window_tall_pane_lit.png' },
            { key: 'map-door', url: 'assets/maps/textures/door_wood_window_lit.png' },
            { key: 'office-desk', url: 'assets/maps/textures/timber_square_planks.png' },
            { key: 'south-trim', url: 'assets/maps/textures/floor_stone_trimsheet.png' }
        ]);
    }

    protected buildMap(): void {
        // 1. Piso amplo contínuo de tábuas de madeira largas
        this.addFloor('office-floor');

        // 2. Placa indicativa com o nome da sala no topo da parede
        this.addRoomTitlePlate(this.mapName, 448, 24);

        // 2. Tapete central de reunião em ladrilhos azuis (4x3 tiles = 256x192 px, sem cortes)
        this.addCarpet('office-carpet', 448, 352, 256, 192);

        // 3. Parede Norte Modular com tijolos finos e janelas altas integradas (14 colunas de 64px x 128px)
        this.buildModularNorthWall({
            leftCornerTexture: 'wall-pillar',
            centerTexture: 'wall-small-stone',
            rightCornerTexture: 'wall-pillar',
            columnOverrides: {
                2: 'window-tall',
                10: 'window-tall'
            },
            doors: [
                // Portal central: Retorna para o mapa principal (main)
                { column: 6, texture: 'map-door', targetMap: 'main', label: 'Salão Principal' }
            ]
        });

        // 4. Paredes perimetrais laterais e rodapé sul
        this.buildPerimeterWalls({
            leftTexture: 'wall-pillar',
            rightTexture: 'wall-pillar',
            southTexture: 'south-trim'
        });

        // 5. Estações de trabalho e mesa de reunião modulares proporcionais (múltiplos de 64px)
        // Mesa central de reunião sobre o tapete (2 tiles = 128px x 64px)
        this.addTable(448, 352, 128, 64, 'office-desk');

        // Estação de trabalho lateral esquerda (2 tiles = 128px x 64px)
        this.addTable(192, 256, 128, 64, 'office-desk');

        // Estação de trabalho lateral direita (2 tiles = 128px x 64px)
        this.addTable(704, 256, 128, 64, 'office-desk');
    }
}

