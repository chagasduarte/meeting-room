import { BaseMap } from './BaseMap';

export class MainMap extends BaseMap {
    public override readonly mapName = 'Salão Principal';

    protected loadAssets(): Promise<void> {
        return this.assetLoader.loadImages([
            { key: 'main-floor', url: 'assets/maps/textures/floor_wood_planks_wide.png' },
            { key: 'main-carpet', url: 'assets/maps/textures/floor_tiles_tan_large.png' },
            { key: 'wall-sand-left', url: 'assets/maps/textures/wall_brick_sand_left.png' },
            { key: 'wall-sand-center', url: 'assets/maps/textures/wall_brick_sand_center.png' },
            { key: 'wall-sand-right', url: 'assets/maps/textures/wall_brick_sand_right.png' },
            { key: 'wall-sand-depth', url: 'assets/maps/textures/wall_brick_sand_center_depth.png' },
            { key: 'wall-sand-banner', url: 'assets/maps/textures/wall_brick_sand_center_banner.png' },
            { key: 'wall-sand-pillar', url: 'assets/maps/textures/wall_brick_sand_both.png' },
            { key: 'window-tall', url: 'assets/maps/textures/window_tall_pane_lit.png' },
            { key: 'map-door', url: 'assets/maps/textures/door_wood_window_lit.png' },
            { key: 'south-trim', url: 'assets/maps/textures/floor_stone_sand_trimsheet.png' }
        ]);
    }

    protected buildMap(): void {
        // 1. Piso principal contínuo de tábuas largas em grade 64x64
        this.addFloor('main-floor');

        // 2. Passadeira cerimonial central de ladrilhos quentes (2 tiles de largura x 7 de comprimento)
        this.addCarpet('main-carpet', 448, 352, 128, 448);

        // 3. Placa indicativa com o nome da sala no topo da parede
        this.addRoomTitlePlate(this.mapName, 448, 24);

        // 3. Parede Norte Modular (14 colunas de 64px x 128px de altura)
        this.buildModularNorthWall({
            leftCornerTexture: 'wall-sand-left',
            centerTexture: 'wall-sand-center',
            rightCornerTexture: 'wall-sand-right',
            columnOverrides: {
                2: 'window-tall',
                4: 'wall-sand-banner',
                7: 'wall-sand-depth',
                8: 'wall-sand-banner'
            },
            doors: [
                // Portal oeste extremo: Refeitório (cafeteria)
                { column: 1, texture: 'map-door', targetMap: 'cafeteria', label: 'Refeitório' },
                // Portal lateral oeste: Masmorra (dungeon)
                { column: 3, texture: 'map-door', targetMap: 'dungeon', label: 'Masmorra' },
                // Portal oeste-central: Sala de Xadrez (chess)
                { column: 5, texture: 'map-door', targetMap: 'chess', label: 'Xadrez' },
                // Portal central: Escritório (office)
                { column: 6, texture: 'map-door', targetMap: 'office', label: 'Escritório' },
                { column: 7, texture: 'map-door', targetMap: 'bomberman', label: 'Bomberman' },
                // Portal leste: Lado de Fora
                { column: 9, texture: 'map-door', targetMap: 'Out', label: 'Lado de Fora' },
                // Portal exclusivo do front React: Terras Mortas (undead)
                { column: 10, texture: 'map-door', targetMap: 'undead', label: 'Terras Mortas' },
                // Portal leste: Campo de Futebol
                { column: 11, texture: 'map-door', targetMap: 'football', label: 'Futebol' },
                // Portal lateral leste: Sala de Reunião (meeting)
                { column: 12, texture: 'map-door', targetMap: 'meeting', label: 'Reunião' }
            ]
        });

        // 4. Paredes laterais com pilares de sustentação e rodapé sul esculpido
        this.buildPerimeterWalls({
            leftTexture: 'wall-sand-pillar',
            rightTexture: 'wall-sand-pillar',
            southTexture: 'south-trim'
        });
    }
}
