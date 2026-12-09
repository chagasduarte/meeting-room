import { BaseMap } from '../BaseMap';

export class CafeteriaMap extends BaseMap {
    public override readonly mapName = 'Refeitório';

    protected loadAssets(): Promise<void> {
        return this.assetLoader.loadImages([
            { key: 'cafe-floor', url: 'assets/maps/textures/floor_wood_planks.png' },
            { key: 'cafe-carpet', url: 'assets/maps/textures/floor_tiles_tan_large.png' },
            { key: 'cafe-wall', url: 'assets/maps/textures/wall_brick_sand_center.png' },
            { key: 'cafe-wall-left', url: 'assets/maps/textures/wall_brick_sand_left.png' },
            { key: 'cafe-wall-right', url: 'assets/maps/textures/wall_brick_sand_right.png' },
            { key: 'cafe-wall-pillar', url: 'assets/maps/textures/wall_brick_sand_both.png' },
            { key: 'cafe-wall-banner', url: 'assets/maps/textures/wall_brick_sand_center_banner.png' },
            { key: 'cafe-window', url: 'assets/maps/textures/window_round_pane_lit.png' },
            { key: 'map-door', url: 'assets/maps/textures/door_wood_window_lit.png' },
            { key: 'cafe-table', url: 'assets/maps/textures/timber_square_planks.png' },
            { key: 'cafe-counter', url: 'assets/maps/textures/timber_square_clay.png' },
            { key: 'south-trim', url: 'assets/maps/textures/floor_stone_sand_trimsheet.png' }
        ]);
    }

    protected buildMap(): void {
        // 1. Piso de tábuas e área de mesas em ladrilhos quentes (4x3 tiles)
        this.addFloor('cafe-floor');
        this.addCarpet('cafe-carpet', 448, 384, 256, 192);

        this.addRoomTitlePlate(this.mapName, 448, 24);

        // 2. Parede norte com janelas redondas, estandartes e a porta de volta ao Salão Principal
        this.buildModularNorthWall({
            leftCornerTexture: 'cafe-wall-left',
            centerTexture: 'cafe-wall',
            rightCornerTexture: 'cafe-wall-right',
            columnOverrides: {
                2: 'cafe-window',
                4: 'cafe-wall-banner',
                8: 'cafe-wall-banner',
                10: 'cafe-window'
            },
            doors: [
                { column: 6, texture: 'map-door', targetMap: 'main', label: 'Salão Principal' }
            ]
        });

        this.buildPerimeterWalls({
            leftTexture: 'cafe-wall-pillar',
            rightTexture: 'cafe-wall-pillar',
            southTexture: 'south-trim'
        });

        // 3. Balcão de servir à esquerda e mesas, deixando livre o corredor da porta (x: 352..480)
        this.addTable(192, 224, 256, 64, 'cafe-counter');
        this.addTable(704, 288, 128, 64, 'cafe-table');
        this.addTable(704, 480, 128, 64, 'cafe-table');
        this.addTable(192, 448, 128, 64, 'cafe-table');
        this.addTable(448, 512, 128, 64, 'cafe-table');
    }
}
