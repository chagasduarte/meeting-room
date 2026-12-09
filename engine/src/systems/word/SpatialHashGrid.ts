import type { RemotePlayer } from '../../entities/players/RemotePlayer';
import { SPATIAL_PROXIMITY } from './ProximityConfig';

export class SpatialHashGrid {
    private readonly grid = new Map<string, Map<string, RemotePlayer>>();
    private readonly cellsByPlayer = new Map<string, string>();

    constructor(private readonly cellSize: number = SPATIAL_PROXIMITY.cellSize) {
        if (!Number.isFinite(cellSize) || cellSize <= 0) throw new RangeError('Cell size must be positive and finite');
    }

    clear(): void { this.grid.clear(); this.cellsByPlayer.clear(); }

    insert(player: RemotePlayer): void {
        if (!player.playerId) return;
        this.remove(player.playerId);
        if (!player.scene || !Number.isFinite(player.x) || !Number.isFinite(player.y)) return;
        const key = `${Math.floor(player.x / this.cellSize)},${Math.floor(player.y / this.cellSize)}`;
        const cell = this.grid.get(key) ?? new Map<string, RemotePlayer>();
        cell.set(player.playerId, player);
        this.grid.set(key, cell);
        this.cellsByPlayer.set(player.playerId, key);
    }

    remove(playerId: string): void {
        const key = this.cellsByPlayer.get(playerId);
        if (key === undefined) return;
        const cell = this.grid.get(key);
        cell?.delete(playerId);
        if (!cell?.size) this.grid.delete(key);
        this.cellsByPlayer.delete(playerId);
    }

    queryRadius(x: number, y: number, radius: number): RemotePlayer[] {
        if (!Number.isFinite(radius) || radius < 0 || !Number.isFinite(x) || !Number.isFinite(y)) return [];
        const result: RemotePlayer[] = [];
        const radiusSquared = radius ** 2;
        for (let cx = Math.floor((x - radius) / this.cellSize); cx <= Math.floor((x + radius) / this.cellSize); cx++) {
            for (let cy = Math.floor((y - radius) / this.cellSize); cy <= Math.floor((y + radius) / this.cellSize); cy++) {
                for (const player of this.grid.get(`${cx},${cy}`)?.values() ?? []) {
                    if (player.scene && (player.x - x) ** 2 + (player.y - y) ** 2 <= radiusSquared) result.push(player);
                }
            }
        }
        return result;
    }
}
