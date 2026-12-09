export type SessionState = 'idle' | 'joining' | 'active' | 'reconnecting' | 'leaving';
export type Direction = 'up' | 'down' | 'left' | 'right';

export interface CharacterLayers {
    base: string;
    head: string;
    eyes: string;
    legs: string;
    feet: string;
    torso: string;
    hair: string;
}

export interface CharacterCustomization {
    gender: 'male' | 'female';
    layers: Record<string, string>;
    layerPaths: Record<string, string>;
    allLayerPaths?: Record<string, { idle?: string; walk?: string; run?: string }>;
}

export interface JoinRequest {
    heroKey: string;
    folder: string;
    name: string;
    room: string;
    playerId?: string;
    resumeToken?: string;
    x?: number;
    y?: number;
    gender?: 'male' | 'female';
    appearance?: Record<string, string | null>;
    customization?: CharacterCustomization;
}

export interface SessionCredentials {
    playerId: string;
    resumeToken: string;
}

export interface PlayerSnapshot {
    id: string;
    /** Server-assigned stable identity; id is its alias. */
    playerId?: string;
    heroKey?: string;
    spriteKey?: string;
    folder: string;
    name: string;
    room?: string;
    x?: number;
    y?: number;
    anim?: string;
    direction?: Direction;
    currentHp?: number;
    gender?: 'male' | 'female';
    appearance?: Record<string, string | null>;
    customization?: CharacterCustomization;
}

export interface PlayerMovement {
    playerId: string;
    /** Optional alias of the stable playerId, never a connection id. */
    id?: string;
    x: number;
    y: number;
    anim?: string;
    direction?: Direction;
}

export interface PlayerDamage {
    targetId: string;
    damage: number;
    currentHp: number;
}

export interface BomberCell { col: number; row: number }
export interface BomberBomb extends BomberCell { id: string; ownerId: string; explodesAt: number }
export interface BomberState { blocks: BomberCell[]; bombs: BomberBomb[] }
export interface ChessNetworkPiece { type: 'P' | 'R' | 'N' | 'B' | 'Q' | 'K'; color: 'white' | 'black'; hasMoved?: boolean }
export interface ChessNetworkState {
    board: (ChessNetworkPiece | null)[][];
    currentTurn: 'white' | 'black';
    moveCount: number;
    gameOver: boolean;
    whiteId?: string;
    blackId?: string;
}
export interface FootballNetworkState {
    x: number; y: number; vx: number; vy: number;
    scoreLeft: number; scoreRight: number; isGoalScored: boolean;
    hostId?: string;
}

export interface ServerEvents {
    confirmJoin: Partial<PlayerSnapshot> & SessionCredentials & { id: string };
    joinRejected: string | { message?: string; reason?: string } | undefined;
    confirmLeave: { playerId: string };
    currentPlayers: Record<string, PlayerSnapshot>;
    SYNC_PLAYERS: Record<string, PlayerSnapshot>;
    newPlayer: PlayerSnapshot;
    PLAYER_SPAWNED: PlayerSnapshot;
    new_player_joined: PlayerSnapshot;
    playerMoved: PlayerMovement;
    player_moved: PlayerMovement;
    playerDisconnected: string | { id: string; playerId?: string } | { playerId: string; id?: string };
    playerDamaged: PlayerDamage;
    bomberState: BomberState;
    bomberExplosion: { cells: BomberCell[] };
    bomberEliminated: void;
    chessState: ChessNetworkState;
    footballState: FootballNetworkState;
    playerAppearanceUpdated: { playerId: string; id?: string; gender: 'male' | 'female'; appearance: Record<string, string | null> };
    UPDATE_APPEARANCE: { playerId: string; id?: string; gender: 'male' | 'female'; appearance: Record<string, string | null> };
}

export interface ClientEvents {
    playerJoinRequest: JoinRequest;
    PLAYER_JOIN: JoinRequest;
    join_room: JoinRequest;
    playerLeave: void;
    playerReady: PlayerSnapshot;
    playerMovement: Pick<PlayerMovement, 'x' | 'y' | 'anim' | 'direction'>;
    player_moved: PlayerMovement;
    playerHitRequest: { targetId: string; damage: number };
    changeMap: string;
    bomberPlaceBomb: void;
    bomberRequestState: void;
    chessMove: { from: { row: number; col: number }; to: { row: number; col: number } };
    chessReset: void;
    chessRequestState: void;
    footballBallState: Omit<FootballNetworkState, 'hostId'>;
    footballRequestState: void;
    updateAppearance: { gender: 'male' | 'female'; appearance: Record<string, string | null> };
    UPDATE_APPEARANCE: { gender: 'male' | 'female'; appearance: Record<string, string | null> };
}

export function mediaIdentity(player: Pick<PlayerSnapshot, 'id' | 'playerId'>): string {
    return player.playerId || player.id;
}
