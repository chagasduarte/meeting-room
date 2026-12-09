import * as Phaser from 'phaser';
import { BaseMap } from '../BaseMap';
import { BomberBomb, BomberCell, BomberState } from '../../contracts/network';

const GRID = { columns: 11, rows: 7, size: 64, x: 96, y: 160 } as const;
const cellKey = (cell: BomberCell) => `${cell.col}:${cell.row}`;
const cellPosition = (cell: BomberCell) => ({ x: GRID.x + cell.col * GRID.size, y: GRID.y + cell.row * GRID.size });

export class BombermanMap extends BaseMap {
    public override readonly mapName = 'Sala de Bomberman';
    public override readonly spawnPoint = { x: GRID.x + 5 * GRID.size, y: GRID.y + 5 * GRID.size };
    private subscriptions: Array<() => void> = [];
    private blocks = new Map<string, Phaser.GameObjects.Rectangle>();
    private bombs = new Map<string, Phaser.GameObjects.GameObject[]>();
    private flames = new Set<Phaser.GameObjects.Rectangle>();
    private flameTimers = new Set<Phaser.Time.TimerEvent>();
    private active = false;

    protected loadAssets(): Promise<void> {
        return this.assetLoader.loadImages([
            { key: 'bomber-floor', url: 'assets/maps/textures/floor_tiles_tan_large.png' },
            { key: 'bomber-wall', url: 'assets/maps/textures/wall_brick_small_stone.png' },
            { key: 'bomber-wall-left', url: 'assets/maps/textures/wall_brick_stone_right.png' },
            { key: 'bomber-door', url: 'assets/maps/textures/door_wood_window.png' },
            { key: 'bomber-trim', url: 'assets/maps/textures/floor_stone_sand_trimsheet.png' }
        ]);
    }

    protected buildMap(): void {
        this.addFloor('bomber-floor');
        this.addRoomTitlePlate(this.mapName);
        this.buildModularNorthWall({
            leftCornerTexture: 'bomber-wall-left', centerTexture: 'bomber-wall', rightCornerTexture: 'bomber-wall-left',
            doors: [{ column: 7, texture: 'bomber-door', targetMap: 'main', label: 'Salão Principal' }]
        });
        this.buildPerimeterWalls({ leftTexture: 'bomber-wall', rightTexture: 'bomber-wall', southTexture: 'bomber-trim' });
        for (let row = 0; row < GRID.rows; row++) {
            for (let col = 0; col < GRID.columns; col++) {
                if (col % 2 !== 0 || row % 2 !== 0) continue;
                const { x, y } = cellPosition({ col, row });
                this.addWall(x, y, 54, 54, 'bomber-wall');
            }
        }
        const hint = this.scene.add.text(448, 572, 'ESPAÇO: soltar bomba  •  WASD / SETAS: mover', {
            fontFamily: 'system-ui, sans-serif', fontSize: '13px', color: '#ffffff',
            backgroundColor: '#172033dd', padding: { left: 12, right: 12, top: 6, bottom: 6 }
        }).setOrigin(0.5).setDepth(2000);
        this.registerObject(hint);
    }

    public override async create(): Promise<void> {
        await super.create();
        this.active = true;
        this.subscriptions.push(this.scene.network.on('bomberState', state => this.renderState(state)));
        this.subscriptions.push(this.scene.network.on('bomberExplosion', event => this.renderExplosion(event.cells)));
        this.subscriptions.push(this.scene.network.on('bomberEliminated', () => {
            if (this.active) void this.scene.changeMap('main').catch(error => console.error('Falha ao retornar ao salão:', error));
        }));
        this.scene.input.keyboard?.on('keydown-SPACE', this.onBombKey);
    }

    private onBombKey = (event: KeyboardEvent): void => {
        event.preventDefault();
        this.placeBomb();
    };

    placeBomb(): void {
        if (!this.active || this.scene.network.getState() !== 'active') return;
        const player = this.scene.playerSystem.getPlayer();
        if (!player) return;
        // Keep the server's last position current before it validates the bomb cell.
        this.scene.network.emit('playerMovement', { x: player.x, y: player.y, anim: '', direction: player.lastDirection });
        this.scene.network.emit('bomberPlaceBomb');
    }

    private renderState(state: BomberState): void {
        if (!this.active) return;
        const nextBlocks = new Set(state.blocks.map(cellKey));
        for (const [key, object] of this.blocks) {
            if (nextBlocks.has(key)) continue;
            this.scene.worldSystem.walls.remove(object, false, false);
            object.destroy();
            this.blocks.delete(key);
        }
        for (const cell of state.blocks) {
            const key = cellKey(cell);
            if (this.blocks.has(key)) continue;
            const { x, y } = cellPosition(cell);
            const object = this.scene.add.rectangle(x, y, 54, 54, 0xb97839).setStrokeStyle(4, 0x714020).setDepth(y);
            this.scene.worldSystem.walls.add(object);
            this.blocks.set(key, object);
        }
        const nextBombs = new Set(state.bombs.map(bomb => bomb.id));
        for (const [id, objects] of this.bombs) {
            if (nextBombs.has(id)) continue;
            objects.forEach(object => object.destroy());
            this.bombs.delete(id);
        }
        for (const bomb of state.bombs) if (!this.bombs.has(bomb.id)) this.drawBomb(bomb);
    }

    private drawBomb(bomb: BomberBomb): void {
        const { x, y } = cellPosition(bomb);
        const body = this.scene.add.circle(x, y, 20, 0x111827).setStrokeStyle(3, 0xfacc15).setDepth(y + 1);
        const fuse = this.scene.add.circle(x + 5, y - 15, 5, 0xffe175).setDepth(y + 2);
        this.bombs.set(bomb.id, [body, fuse]);
    }

    private renderExplosion(cells: BomberCell[]): void {
        if (!this.active) return;
        for (const cell of cells) {
            const { x, y } = cellPosition(cell);
            const flame = this.scene.add.rectangle(x, y, 54, 54, 0xffa61a, 0.85)
                .setStrokeStyle(4, 0xffe084).setDepth(1500);
            this.flames.add(flame);
            const timer = this.scene.time.delayedCall(450, () => {
                flame.destroy();
                this.flames.delete(flame);
                this.flameTimers.delete(timer);
            });
            this.flameTimers.add(timer);
        }
    }

    public override destroy(): void {
        if (!this.active) { super.destroy(); return; }
        this.active = false;
        this.subscriptions.splice(0).forEach(off => off());
        this.scene.input.keyboard?.off('keydown-SPACE', this.onBombKey);
        this.flameTimers.forEach(timer => timer.remove(false));
        this.flames.forEach(flame => flame.destroy());
        this.blocks.forEach(object => { this.scene.worldSystem.walls.remove(object, false, false); object.destroy(); });
        this.bombs.forEach(objects => objects.forEach(object => object.destroy()));
        this.blocks.clear();
        this.bombs.clear();
        super.destroy();
    }
}
