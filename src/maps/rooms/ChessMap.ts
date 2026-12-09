import type * as Phaser from 'phaser';
import { BaseMap } from '../BaseMap';
import type { ChessNetworkState } from '../../contracts/network';

export type PieceType = 'P' | 'R' | 'N' | 'B' | 'Q' | 'K';
export type PieceColor = 'white' | 'black';

export interface ChessPiece {
    type: PieceType;
    color: PieceColor;
    hasMoved?: boolean;
}

export interface BoardPosition {
    row: number; // 0..7 (0 = rank 8, 7 = rank 1)
    col: number; // 0..7 (0 = file a, 7 = file h)
}

const PIECE_SYMBOLS: Record<PieceColor, Record<PieceType, string>> = {
    white: {
        K: '♔',
        Q: '♕',
        R: '♖',
        B: '♗',
        N: '♘',
        P: '♙'
    },
    black: {
        K: '♚',
        Q: '♛',
        R: '♜',
        B: '♝',
        N: '♞',
        P: '♟'
    }
};

export class ChessMap extends BaseMap {
    public override readonly mapName = 'Sala de Xadrez';

    // 14 colunas x 10 linhas (896 x 640 px)
    protected override mapWidth = 896;
    protected override mapHeight = 640;

    // Spawn point próximo à entrada sul da sala
    public override readonly spawnPoint = { x: 448, y: 560 };

    // Dimensões do tabuleiro de xadrez 8x8 no centro da sala
    public readonly squareSize = 40;
    public readonly startX = 288; // 448 - 4 * 40
    public readonly startY = 200; // 360 - 4 * 40

    // Estado do jogo de xadrez
    private board: (ChessPiece | null)[][] = [];
    private currentTurn: PieceColor = 'white';
    private moveCount = 1;
    private gameOver = false;
    private capturedPieces: Record<PieceColor, ChessPiece[]> = { white: [], black: [] };
    private networked = false;
    private networkSubscription?: () => void;
    private whiteId?: string;
    private blackId?: string;

    // Elementos visuais do tabuleiro
    private pieceTexts: (Phaser.GameObjects.Text | null)[][] = [];
    private selectedSquare: BoardPosition | null = null;
    private selectedLegalMoves: BoardPosition[] = [];
    private selectionRect?: Phaser.GameObjects.Rectangle;
    private moveIndicatorDots: Phaser.GameObjects.Arc[] = [];
    private statusText?: Phaser.GameObjects.Text;
    private resetButton?: Phaser.GameObjects.Text;

    protected loadAssets(): Promise<void> {
        return this.assetLoader.loadImages([
            { key: 'chess-parquet', url: 'assets/maps/textures/floor_wood_planks_wide.png' },
            { key: 'chess-carpet', url: 'assets/maps/textures/floor_stone_pattern.png' },
            { key: 'wall-sand-center', url: 'assets/maps/textures/wall_brick_sand_center.png' },
            { key: 'wall-sand-left', url: 'assets/maps/textures/wall_brick_sand_left.png' },
            { key: 'wall-sand-right', url: 'assets/maps/textures/wall_brick_sand_right.png' },
            { key: 'wall-sand-pillar', url: 'assets/maps/textures/wall_brick_sand_both.png' },
            { key: 'wall-sand-banner', url: 'assets/maps/textures/wall_brick_sand_center_banner.png' },
            { key: 'window-tall', url: 'assets/maps/textures/window_tall_pane_lit.png' },
            { key: 'map-door', url: 'assets/maps/textures/door_wood_window_lit.png' },
            { key: 'chess-table', url: 'assets/maps/textures/timber_square_planks.png' },
            { key: 'south-trim', url: 'assets/maps/textures/floor_stone_sand_trimsheet.png' }
        ]);
    }

    protected buildMap(): void {
        // 1. Piso nobre de tábuas de madeira largas cobrindo todo o salão
        this.addFloor('chess-parquet');

        // 2. Tapete nobre de mármore decorativo sob a mesa central de xadrez
        this.addCarpet('chess-carpet', 448, 360, 448, 416);

        // 3. Placa de identificação da sala
        this.addRoomTitlePlate(this.mapName, 448, 24);

        // 4. Parede Norte Modular com estandartes, vitrais e porta de volta ao Salão Principal
        this.buildModularNorthWall({
            leftCornerTexture: 'wall-sand-left',
            centerTexture: 'wall-sand-center',
            rightCornerTexture: 'wall-sand-right',
            columnOverrides: {
                2: 'window-tall',
                4: 'wall-sand-banner',
                8: 'wall-sand-banner',
                10: 'window-tall'
            },
            doors: [
                { column: 6, texture: 'map-door', targetMap: 'main', label: 'Salão Principal' }
            ]
        });

        // 5. Paredes perimetrais e rodapé esculpido
        this.buildPerimeterWalls({
            leftTexture: 'wall-sand-pillar',
            rightTexture: 'wall-sand-pillar',
            southTexture: 'south-trim'
        });

        // 6. Mobília ao redor do tabuleiro: cadeiras e aparadores de leitura
        this.addTable(192, 280, 128, 64, 'chess-table');
        this.addTable(704, 280, 128, 64, 'chess-table');
        this.addTable(208, 440, 64, 64, 'chess-table');
        this.addTable(688, 440, 64, 64, 'chess-table');

        // 7. Construção física e visual do tabuleiro e mesa de xadrez
        this.buildChessboardVisuals();

        // 8. Inicializar o estado e peças do jogo de xadrez
        this.initChessGame();

        // 9. Registrar escuta de cliques do mouse para seleção e jogadas
        this.scene?.input?.on?.('pointerdown', this.onPointerDown, this);
    }

    public override async create(): Promise<void> {
        await super.create();
        if (this.scene.network) {
            this.networked = true;
            this.networkSubscription = this.scene.network.on('chessState', state => this.applyNetworkState(state));
        }
    }

    private applyNetworkState(state: ChessNetworkState): void {
        this.clearAllPieceTexts();
        this.board = Array.from({ length: 8 }, () => Array(8).fill(null));
        this.pieceTexts = Array.from({ length: 8 }, () => Array(8).fill(null));
        for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
            this.setPiece(row, col, state.board[row]?.[col] ?? null);
        }
        this.currentTurn = state.currentTurn;
        this.moveCount = state.moveCount;
        this.gameOver = state.gameOver;
        this.whiteId = state.whiteId;
        this.blackId = state.blackId;
        this.deselect();
        this.updateStatusText();
    }

    private canPlayCurrentTurn(): boolean {
        if (!this.networked) return true;
        const id = this.scene.network.getPlayerId();
        return id === (this.currentTurn === 'white' ? this.whiteId : this.blackId);
    }

    /** Constrói o tablado, casas claras/escuras, molduras e indicadores. */
    private buildChessboardVisuals(): void {
        const add = this.scene?.add as unknown as {
            rectangle?: (x: number, y: number, w: number, h: number, color: number, alpha?: number) => Phaser.GameObjects.Rectangle;
            text?: (x: number, y: number, text: string, style: object) => Phaser.GameObjects.Text;
            circle?: (x: number, y: number, r: number, color: number, alpha?: number) => Phaser.GameObjects.Arc;
        };
        if (!add) return;

        // Moldura de madeira maciça da mesa de xadrez (352x352 px)
        if (typeof add.rectangle === 'function') {
            const frame = add.rectangle(448, 360, 352, 352, 0x271406, 1);
            frame.setDepth?.(-49);
            this.registerObject(frame);

            // Borda dourada sutil da moldura
            const goldBorder = add.rectangle(448, 360, 332, 332, 0xb48c36, 1);
            goldBorder.setDepth?.(-48);
            this.registerObject(goldBorder);

            // Colisão da mesa para que os personagens contornem o tabuleiro
            this.addWallCollision(448, 360, 320, 320);
        }

        // Renderiza as 64 casas (8 colunas x 8 linhas) alternando cores
        const lightColor = 0xf0d9b5; // Madeira clara / marfim
        const darkColor = 0xb58863;  // Madeira escura / nogueira

        for (let row = 0; row < 8; row++) {
            for (let col = 0; col < 8; col++) {
                const cx = this.startX + col * this.squareSize + this.squareSize / 2;
                const cy = this.startY + row * this.squareSize + this.squareSize / 2;
                const isLight = (row + col) % 2 === 0;

                if (typeof add.rectangle === 'function') {
                    const square = add.rectangle(cx, cy, this.squareSize, this.squareSize, isLight ? lightColor : darkColor, 1);
                    square.setDepth?.(-46);
                    this.registerObject(square);
                }
            }
        }

        // Indicador de seleção de casa
        if (typeof add.rectangle === 'function') {
            this.selectionRect = add.rectangle(0, 0, this.squareSize - 2, this.squareSize - 2, 0xfacc15, 0.55);
            this.selectionRect.setDepth?.(-42);
            this.selectionRect.setVisible?.(false);
            this.registerObject(this.selectionRect);
        }

        // Pool de indicadores de jogadas legais (pontos verdes/vermelhos)
        if (typeof add.circle === 'function') {
            for (let i = 0; i < 28; i++) {
                const dot = add.circle(0, 0, 7, 0x22c55e, 0.85);
                dot.setDepth?.(5);
                dot.setVisible?.(false);
                this.moveIndicatorDots.push(dot);
                this.registerObject(dot);
            }
        }

        // Rótulos de coordenadas (a..h e 1..8)
        if (typeof add.text === 'function') {
            const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
            for (let col = 0; col < 8; col++) {
                const fx = this.startX + col * this.squareSize + this.squareSize / 2;
                const bottomLabel = add.text(fx, this.startY + 8 * this.squareSize + 8, files[col], {
                    fontSize: '10px',
                    fontFamily: 'monospace',
                    color: '#e2e8f0'
                });
                bottomLabel.setOrigin?.(0.5);
                bottomLabel.setDepth?.(-44);
                this.registerObject(bottomLabel as unknown as Phaser.GameObjects.GameObject);
            }

            for (let row = 0; row < 8; row++) {
                const fy = this.startY + row * this.squareSize + this.squareSize / 2;
                const rank = String(8 - row);
                const leftLabel = add.text(this.startX - 8, fy, rank, {
                    fontSize: '10px',
                    fontFamily: 'monospace',
                    color: '#e2e8f0'
                });
                leftLabel.setOrigin?.(0.5);
                leftLabel.setDepth?.(-44);
                this.registerObject(leftLabel as unknown as Phaser.GameObjects.GameObject);
            }
        }

        // Placar de Turno e Lances no topo do tabuleiro
        if (typeof add.text === 'function') {
            this.statusText = add.text(448, 170, '✦  VEZ DAS BRANCAS  •  LANCE 1  ✦', {
                fontSize: '12px',
                fontFamily: 'system-ui, -apple-system, sans-serif',
                color: '#f8fafc',
                backgroundColor: '#0f172acc',
                padding: { left: 14, right: 14, top: 4, bottom: 4 },
                stroke: '#1e293b',
                strokeThickness: 2,
                align: 'center'
            });
            this.statusText.setOrigin?.(0.5);
            this.statusText.setDepth?.(200);
            this.registerObject(this.statusText as unknown as Phaser.GameObjects.GameObject);

            // Botão interativo para reiniciar a partida
            this.resetButton = add.text(448, 550, '⟳  REINICIAR PARTIDA', {
                fontSize: '11px',
                fontFamily: 'system-ui, -apple-system, sans-serif',
                color: '#38bdf8',
                backgroundColor: '#0f172add',
                padding: { left: 16, right: 16, top: 6, bottom: 6 },
                stroke: '#0284c7',
                strokeThickness: 1,
                align: 'center'
            });
            this.resetButton.setOrigin?.(0.5);
            this.resetButton.setDepth?.(200);
            this.registerObject(this.resetButton as unknown as Phaser.GameObjects.GameObject);
        }
    }

    /** Inicializa a matriz 8x8 e popula as 32 peças iniciais. */
    public initChessGame(): void {
        this.clearAllPieceTexts();

        this.board = Array(8).fill(null).map(() => Array(8).fill(null));
        this.pieceTexts = Array(8).fill(null).map(() => Array(8).fill(null));
        this.currentTurn = 'white';
        this.moveCount = 1;
        this.gameOver = false;
        this.capturedPieces = { white: [], black: [] };
        this.deselect();

        // 1. Peças Pretas (Linhas 0 e 1)
        const backRankBlack: PieceType[] = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
        for (let col = 0; col < 8; col++) {
            this.setPiece(0, col, { type: backRankBlack[col], color: 'black' });
            this.setPiece(1, col, { type: 'P', color: 'black' });
        }

        // 2. Peças Brancas (Linhas 6 e 7)
        const backRankWhite: PieceType[] = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
        for (let col = 0; col < 8; col++) {
            this.setPiece(6, col, { type: 'P', color: 'white' });
            this.setPiece(7, col, { type: backRankWhite[col], color: 'white' });
        }

        this.updateStatusText();
    }

    /** Posiciona e renderiza uma peça no tabuleiro. */
    private setPiece(row: number, col: number, piece: ChessPiece | null): void {
        this.board[row][col] = piece;

        // Limpa texto anterior se houver
        if (this.pieceTexts[row][col]) {
            this.pieceTexts[row][col]?.destroy?.();
            this.pieceTexts[row][col] = null;
        }

        if (!piece) return;

        const add = this.scene?.add as unknown as {
            text?: (x: number, y: number, text: string, style: object) => Phaser.GameObjects.Text;
        };
        if (!add || typeof add.text !== 'function') return;

        const cx = this.startX + col * this.squareSize + this.squareSize / 2;
        const cy = this.startY + row * this.squareSize + this.squareSize / 2;
        const symbol = PIECE_SYMBOLS[piece.color][piece.type];

        const text = add.text(cx, cy, symbol, {
            fontSize: '28px',
            fontFamily: 'serif',
            color: piece.color === 'white' ? '#ffffff' : '#0f172a',
            stroke: piece.color === 'white' ? '#0f172a' : '#f8fafc',
            strokeThickness: piece.color === 'white' ? 2 : 2.5,
            align: 'center'
        });
        text.setOrigin?.(0.5);
        text.setDepth?.(10);
        this.pieceTexts[row][col] = text;
        this.registerObject(text as unknown as Phaser.GameObjects.GameObject);
    }

    /** Gera os movimentos válidos para a peça na coordenada fornecida. */
    public getLegalMoves(pos: BoardPosition): BoardPosition[] {
        const piece = this.board[pos.row][pos.col];
        if (!piece) return [];
        const moves: BoardPosition[] = [];
        const { row, col } = pos;
        const opponentColor = piece.color === 'white' ? 'black' : 'white';

        const isInside = (r: number, c: number): boolean => r >= 0 && r < 8 && c >= 0 && c < 8;

        if (piece.type === 'P') {
            const dir = piece.color === 'white' ? -1 : 1;
            const startRow = piece.color === 'white' ? 6 : 1;

            // 1 passo à frente
            if (isInside(row + dir, col) && this.board[row + dir][col] === null) {
                moves.push({ row: row + dir, col });
                // 2 passos a partir da linha inicial
                if (row === startRow && isInside(row + 2 * dir, col) && this.board[row + 2 * dir][col] === null) {
                    moves.push({ row: row + 2 * dir, col });
                }
            }

            // Capturas diagonais
            for (const dc of [-1, 1]) {
                const tr = row + dir;
                const tc = col + dc;
                if (isInside(tr, tc)) {
                    const target = this.board[tr][tc];
                    if (target && target.color === opponentColor) {
                        moves.push({ row: tr, col: tc });
                    }
                }
            }
        } else if (piece.type === 'N') {
            const jumps = [
                [-2, -1], [-2, 1], [-1, -2], [-1, 2],
                [1, -2], [1, 2], [2, -1], [2, 1]
            ];
            for (const [dr, dc] of jumps) {
                const tr = row + dr;
                const tc = col + dc;
                if (isInside(tr, tc)) {
                    const target = this.board[tr][tc];
                    if (!target || target.color === opponentColor) {
                        moves.push({ row: tr, col: tc });
                    }
                }
            }
        } else if (piece.type === 'K') {
            const steps = [
                [-1, -1], [-1, 0], [-1, 1],
                [0, -1],           [0, 1],
                [1, -1],  [1, 0],  [1, 1]
            ];
            for (const [dr, dc] of steps) {
                const tr = row + dr;
                const tc = col + dc;
                if (isInside(tr, tc)) {
                    const target = this.board[tr][tc];
                    if (!target || target.color === opponentColor) {
                        moves.push({ row: tr, col: tc });
                    }
                }
            }
        } else {
            // Peças lineares: Torre, Bispo e Rainha
            const directions: [number, number][] = [];
            if (piece.type === 'R' || piece.type === 'Q') {
                directions.push([-1, 0], [1, 0], [0, -1], [0, 1]);
            }
            if (piece.type === 'B' || piece.type === 'Q') {
                directions.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
            }

            for (const [dr, dc] of directions) {
                let tr = row + dr;
                let tc = col + dc;
                while (isInside(tr, tc)) {
                    const target = this.board[tr][tc];
                    if (!target) {
                        moves.push({ row: tr, col: tc });
                    } else {
                        if (target.color === opponentColor) {
                            moves.push({ row: tr, col: tc });
                        }
                        break;
                    }
                    tr += dr;
                    tc += dc;
                }
            }
        }

        return moves;
    }

    /** Executa o movimento de uma peça entre duas coordenadas. */
    public makeMove(from: BoardPosition, to: BoardPosition): boolean {
        if (this.gameOver) return false;

        const piece = this.board[from.row][from.col];
        if (!piece || piece.color !== this.currentTurn) return false;

        const legalMoves = this.getLegalMoves(from);
        const isLegal = legalMoves.some(m => m.row === to.row && m.col === to.col);
        if (!isLegal) return false;

        const captured = this.board[to.row][to.col];
        if (captured) {
            this.capturedPieces[captured.color].push(captured);
            // Captura do Rei encerra a partida
            if (captured.type === 'K') {
                this.gameOver = true;
            }
        }

        // Executa o deslocamento
        this.board[to.row][to.col] = piece;
        this.board[from.row][from.col] = null;
        piece.hasMoved = true;

        // Promoção simples de Peão ao alcançar a última fileira
        if (piece.type === 'P' && (to.row === 0 || to.row === 7)) {
            piece.type = 'Q';
        }

        // Atualiza textos visuais
        this.setPiece(from.row, from.col, null);
        this.setPiece(to.row, to.col, piece);

        // Deseleciona
        this.deselect();

        if (this.gameOver) {
            const winner = this.currentTurn === 'white' ? 'BRANCAS' : 'PRETAS';
            if (this.statusText && typeof this.statusText.setText === 'function') {
                this.statusText.setText(`👑 XEQUE-MATE! VITÓRIA DAS ${winner}! 👑`);
            }
            return true;
        }

        // Alterna o turno
        this.currentTurn = this.currentTurn === 'white' ? 'black' : 'white';
        if (this.currentTurn === 'white') {
            this.moveCount++;
        }
        this.updateStatusText();

        return true;
    }

    private updateStatusText(): void {
        if (!this.statusText || typeof this.statusText.setText !== 'function') return;
        const turnLabel = this.currentTurn === 'white' ? 'BRANCAS' : 'PRETAS';
        const id = this.networked ? this.scene.network.getPlayerId() : '';
        const side = id && id === this.whiteId ? 'BRANCAS' : id && id === this.blackId ? 'PRETAS' : 'ESPECTADOR';
        const turn = this.gameOver ? 'PARTIDA ENCERRADA' : `VEZ DAS ${turnLabel}`;
        this.statusText.setText(`✦  ${turn}  •  LANCE ${this.moveCount}${this.networked ? `  •  VOCÊ: ${side}` : ''}  ✦`);
    }

    /** Trata cliques de mouse para interação intuitiva com o tabuleiro. */
    private onPointerDown = (pointer: Phaser.Input.Pointer): void => {
        const wx = pointer.worldX ?? pointer.x;
        const wy = pointer.worldY ?? pointer.y;

        // Clique no botão "Reiniciar Partida" (x: 360..536, y: 535..565)
        if (Math.abs(wx - 448) < 90 && Math.abs(wy - 550) < 18) {
            if (this.networked) this.scene.network.emit('chessReset');
            else this.initChessGame();
            return;
        }

        // Coordenadas relativas ao tabuleiro
        const col = Math.floor((wx - this.startX) / this.squareSize);
        const row = Math.floor((wy - this.startY) / this.squareSize);

        if (row >= 0 && row < 8 && col >= 0 && col < 8) {
            this.handleSquareClicked(row, col);
        } else {
            this.deselect();
        }
    };

    /** Gerencia clique em uma casa específica do tabuleiro. */
    public handleSquareClicked(row: number, col: number): void {
        if (this.gameOver || !this.canPlayCurrentTurn()) return;

        // Se já havia uma casa selecionada
        if (this.selectedSquare) {
            const isDestination = this.selectedLegalMoves.some(m => m.row === row && m.col === col);
            if (isDestination) {
                if (this.networked) {
                    this.scene.network.emit('chessMove', { from: this.selectedSquare, to: { row, col } });
                    this.deselect();
                } else this.makeMove(this.selectedSquare, { row, col });
                return;
            }

            // Se clicou em outra peça própria do mesmo turno, altera a seleção
            const clickedPiece = this.board[row][col];
            if (clickedPiece && clickedPiece.color === this.currentTurn) {
                this.selectSquare(row, col);
                return;
            }

            this.deselect();
            return;
        }

        // Nenhuma peça selecionada: seleciona caso pertença ao jogador da vez
        const piece = this.board[row][col];
        if (piece && piece.color === this.currentTurn) {
            this.selectSquare(row, col);
        }
    }

    /** Seleciona uma casa, calcula movimentos e acende os marcadores. */
    public selectSquare(row: number, col: number): void {
        this.selectedSquare = { row, col };
        this.selectedLegalMoves = this.getLegalMoves({ row, col });

        // Posiciona o retângulo de destaque
        if (this.selectionRect) {
            const cx = this.startX + col * this.squareSize + this.squareSize / 2;
            const cy = this.startY + row * this.squareSize + this.squareSize / 2;
            this.selectionRect.setPosition?.(cx, cy);
            this.selectionRect.setVisible?.(true);
        }

        // Posiciona os pontos de jogadas legais
        this.hideMoveDots();
        for (let i = 0; i < this.selectedLegalMoves.length && i < this.moveIndicatorDots.length; i++) {
            const move = this.selectedLegalMoves[i];
            const dot = this.moveIndicatorDots[i];
            const mx = this.startX + move.col * this.squareSize + this.squareSize / 2;
            const my = this.startY + move.row * this.squareSize + this.squareSize / 2;

            const isCapture = this.board[move.row][move.col] !== null;
            if (typeof (dot as any).setFillStyle === 'function') {
                (dot as any).setFillStyle(isCapture ? 0xef4444 : 0x22c55e, 0.85);
            }
            dot.setPosition?.(mx, my);
            dot.setVisible?.(true);
        }
    }

    /** Desfaz seleção ativa e oculta marcadores. */
    public deselect(): void {
        this.selectedSquare = null;
        this.selectedLegalMoves = [];
        this.selectionRect?.setVisible?.(false);
        this.hideMoveDots();
    }

    private hideMoveDots(): void {
        for (const dot of this.moveIndicatorDots) {
            dot.setVisible?.(false);
        }
    }

    private clearAllPieceTexts(): void {
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                if (this.pieceTexts[r]?.[c]) {
                    this.pieceTexts[r][c]?.destroy?.();
                    this.pieceTexts[r][c] = null;
                }
            }
        }
    }

    // Getters públicos para inspeção e testes
    public getBoard(): (ChessPiece | null)[][] { return this.board; }
    public getCurrentTurn(): PieceColor { return this.currentTurn; }
    public getMoveCount(): number { return this.moveCount; }
    public getCapturedPieces(): Record<PieceColor, ChessPiece[]> { return this.capturedPieces; }
    public isGameOver(): boolean { return this.gameOver; }

    public override destroy(): void {
        this.networkSubscription?.();
        this.scene?.input?.off?.('pointerdown', this.onPointerDown, this);
        this.clearAllPieceTexts();
        this.moveIndicatorDots = [];
        super.destroy();
    }
}
