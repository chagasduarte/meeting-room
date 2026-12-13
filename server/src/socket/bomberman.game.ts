export interface Cell { col: number; row: number }
export interface Bomb extends Cell { id: string; ownerId: string; explodesAt: number }
export interface BomberState { blocks: Cell[]; bombs: Bomb[] }

export const BOMBER_ROOM = 'bomberman';
export const BOMBER_GRID = { columns: 11, rows: 7, cellSize: 64, originX: 96, originY: 160 } as const;
export const BOMB_FUSE_MS = 2000;

const key = ({ col, row }: Cell) => `${col}:${row}`;

export function isInside(cell: Cell): boolean {
    return Number.isInteger(cell.col) && Number.isInteger(cell.row)
        && cell.col >= 0 && cell.col < BOMBER_GRID.columns
        && cell.row >= 0 && cell.row < BOMBER_GRID.rows;
}

export function isPillar(cell: Cell): boolean {
    return isInside(cell) && cell.col % 2 === 0 && cell.row % 2 === 0;
}

export function cellAt(x: number, y: number): Cell {
    return {
        col: Math.round((x - BOMBER_GRID.originX) / BOMBER_GRID.cellSize),
        row: Math.round((y - BOMBER_GRID.originY) / BOMBER_GRID.cellSize)
    };
}

function initialBlocks(): Cell[] {
    const blocks: Cell[] = [];
    for (let row = 0; row < BOMBER_GRID.rows; row++) {
        for (let col = 0; col < BOMBER_GRID.columns; col++) {
            const cell = { col, row };
            // Keep the center spawn and its neighboring escape tiles open.
            if (isPillar(cell) || Math.abs(col - 5) + Math.abs(row - 5) <= 2) continue;
            if ((col * 3 + row * 5) % 4 === 0) blocks.push(cell);
        }
    }
    return blocks;
}

export class BomberGame {
    private blocks = new Map<string, Cell>(initialBlocks().map(cell => [key(cell), cell]));
    private bombs = new Map<string, Bomb>();

    snapshot(): BomberState {
        return { blocks: [...this.blocks.values()], bombs: [...this.bombs.values()] };
    }

    place(ownerId: string, x: number, y: number, now = Date.now()): Bomb | undefined {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
        const cell = cellAt(x, y);
        if (!isInside(cell) || isPillar(cell) || this.blocks.has(key(cell))) return undefined;
        if ([...this.bombs.values()].some(bomb => bomb.ownerId === ownerId || key(bomb) === key(cell))) return undefined;
        const bomb: Bomb = { ...cell, id: `${ownerId}:${now}`, ownerId, explodesAt: now + BOMB_FUSE_MS };
        this.bombs.set(bomb.id, bomb);
        return bomb;
    }

    explode(id: string): Cell[] {
        const bomb = this.bombs.get(id);
        if (!bomb) return [];
        this.bombs.delete(id);
        const flames: Cell[] = [{ col: bomb.col, row: bomb.row }];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            for (let distance = 1; distance <= 2; distance++) {
                const cell = { col: bomb.col + dx * distance, row: bomb.row + dy * distance };
                if (!isInside(cell) || isPillar(cell)) break;
                flames.push(cell);
                if (this.blocks.delete(key(cell))) break;
            }
        }
        return flames;
    }
}
