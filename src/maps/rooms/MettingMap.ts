import { BaseMap } from '../BaseMap';

export class MeetingMap extends BaseMap {
    public override readonly mapName = 'Sala de Reunião';

    protected loadAssets(): Promise<void> {
        return this.assetLoader.loadImages([
            { key: 'meeting-floor', url: 'assets/maps/textures/floor_tiles_blue_large.png' },
            { key: 'wall-stone-left', url: 'assets/maps/textures/wall_brick_stone_left.png' },
            { key: 'wall-stone-center', url: 'assets/maps/textures/wall_brick_stone_center.png' },
            { key: 'wall-stone-right', url: 'assets/maps/textures/wall_brick_stone_right.png' },
            { key: 'wall-stone-depth', url: 'assets/maps/textures/wall_brick_stone_center_depth.png' },
            { key: 'wall-stone-banner', url: 'assets/maps/textures/wall_brick_stone_center_banner.png' },
            { key: 'wall-stone-pillar', url: 'assets/maps/textures/wall_brick_stone_both.png' },
            { key: 'window-tall', url: 'assets/maps/textures/window_tall_pane_lit.png' },
            { key: 'map-door', url: 'assets/maps/textures/door_wood_window_lit.png' },
            { key: 'meeting-table', url: 'assets/maps/textures/timber_square_planks.png' },
            { key: 'south-trim', url: 'assets/maps/textures/floor_stone_trimsheet.png' }
        ]);
    }

    protected buildMap(): void {
        // 1. Piso cerâmico nobre xadrez azul/creme alinhado à grade
        this.addFloor('meeting-floor');

        // 2. Placa indicativa com o nome da sala no topo da parede
        this.addRoomTitlePlate(this.mapName, 448, 24);

        // 2. Parede Norte Modular de Pedra (14 colunas de 64px x 128px de altura)
        this.buildModularNorthWall({
            leftCornerTexture: 'wall-stone-left',
            centerTexture: 'wall-stone-center',
            rightCornerTexture: 'wall-stone-right',
            columnOverrides: {
                1: 'wall-stone-depth',
                2: 'window-tall',
                4: 'wall-stone-banner',
                5: 'wall-stone-depth',
                7: 'wall-stone-depth',
                8: 'wall-stone-banner',
                10: 'window-tall'
            },
            doors: [
                // Portal central: Retorna para o mapa principal (main)
                { column: 6, texture: 'map-door', targetMap: 'main', label: 'Salão Principal' }
            ]
        });

        // 3. Paredes laterais com pilares de sustentação e rodapé sul esculpido
        this.buildPerimeterWalls({
            leftTexture: 'wall-stone-pillar',
            rightTexture: 'wall-stone-pillar',
            southTexture: 'south-trim'
        });

        // 4. Mesa Central de Conselho (4 tiles de 64px = 256px x 64px de altura)
        // Com depth sorting (jogadores acima dela ficam atrás, jogadores abaixo ficam na frente)
        this.addTable(448, 352, 256, 64, 'meeting-table');
    }
}

