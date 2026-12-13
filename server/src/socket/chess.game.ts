export type ChessColor = 'white' | 'black';
export type ChessType = 'P' | 'R' | 'N' | 'B' | 'Q' | 'K';
export interface ChessPiece { type: ChessType; color: ChessColor; hasMoved?: boolean }
export interface Square { row: number; col: number }
export interface ChessState {
    board: (ChessPiece | null)[][];
    currentTurn: ChessColor;
    moveCount: number;
    gameOver: boolean;
    whiteId?: string;
    blackId?: string;
}

const inside = ({ row, col }: Square) => Number.isInteger(row) && Number.isInteger(col)
    && row >= 0 && row < 8 && col >= 0 && col < 8;

function initialBoard(): (ChessPiece | null)[][] {
    const board: (ChessPiece | null)[][] = Array.from({ length: 8 }, () => Array(8).fill(null));
    const back: ChessType[] = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
    for (let col = 0; col < 8; col++) {
        board[0][col] = { type: back[col], color: 'black' };
        board[1][col] = { type: 'P', color: 'black' };
        board[6][col] = { type: 'P', color: 'white' };
        board[7][col] = { type: back[col], color: 'white' };
    }
    return board;
}

export class ChessGame {
    private board = initialBoard();
    private currentTurn: ChessColor = 'white';
    private moveCount = 1;
    private gameOver = false;
    private whiteId?: string;
    private blackId?: string;

    enter(id: string): void {
        if (id === this.whiteId || id === this.blackId) return;
        if (!this.whiteId) this.whiteId = id;
        else if (!this.blackId) this.blackId = id;
    }

    leave(id: string): void {
        if (this.whiteId === id) this.whiteId = undefined;
        if (this.blackId === id) this.blackId = undefined;
    }

    hasSeat(id: string): boolean { return id === this.whiteId || id === this.blackId; }

    snapshot(): ChessState {
        return {
            board: this.board.map(row => row.map(piece => piece ? { ...piece } : null)),
            currentTurn: this.currentTurn, moveCount: this.moveCount, gameOver: this.gameOver,
            whiteId: this.whiteId, blackId: this.blackId
        };
    }

    reset(): void {
        this.board = initialBoard();
        this.currentTurn = 'white';
        this.moveCount = 1;
        this.gameOver = false;
    }

    move(id: string, from: Square, to: Square): boolean {
        if (this.gameOver || !inside(from) || !inside(to)) return false;
        if (id !== (this.currentTurn === 'white' ? this.whiteId : this.blackId)) return false;
        const piece = this.board[from.row][from.col];
        if (!piece || piece.color !== this.currentTurn || !this.isLegal(piece, from, to)) return false;
        const captured = this.board[to.row][to.col];
        if (captured?.type === 'K') this.gameOver = true;
        this.board[to.row][to.col] = { ...piece, hasMoved: true };
        this.board[from.row][from.col] = null;
        if (piece.type === 'P' && (to.row === 0 || to.row === 7)) this.board[to.row][to.col]!.type = 'Q';
        if (!this.gameOver) {
            this.currentTurn = this.currentTurn === 'white' ? 'black' : 'white';
            if (this.currentTurn === 'white') this.moveCount++;
        }
        return true;
    }

    private isLegal(piece: ChessPiece, from: Square, to: Square): boolean {
        const target = this.board[to.row][to.col];
        if (target?.color === piece.color) return false;
        const dr = to.row - from.row;
        const dc = to.col - from.col;
        const ar = Math.abs(dr);
        const ac = Math.abs(dc);
        if (piece.type === 'P') {
            const dir = piece.color === 'white' ? -1 : 1;
            if (dc === 0 && dr === dir && !target) return true;
            if (dc === 0 && dr === 2 * dir && from.row === (dir === -1 ? 6 : 1)
                && !target && !this.board[from.row + dir][from.col]) return true;
            return ac === 1 && dr === dir && !!target;
        }
        if (piece.type === 'N') return (ar === 2 && ac === 1) || (ar === 1 && ac === 2);
        if (piece.type === 'K') return Math.max(ar, ac) === 1;
        if (piece.type === 'R' && dr !== 0 && dc !== 0) return false;
        if (piece.type === 'B' && ar !== ac) return false;
        if (piece.type === 'Q' && !(dr === 0 || dc === 0 || ar === ac)) return false;
        if (dr === 0 && dc === 0) return false;
        const sr = Math.sign(dr);
        const sc = Math.sign(dc);
        let row = from.row + sr;
        let col = from.col + sc;
        while (row !== to.row || col !== to.col) {
            if (this.board[row][col]) return false;
            row += sr;
            col += sc;
        }
        return true;
    }
}
