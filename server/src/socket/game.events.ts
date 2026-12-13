import type { Server } from "socket.io";
import type { Gender, Player, PlayerAppearance } from "../models/player";
import type { BomberState, Cell } from './bomberman.game';
import type { ChessState, Square } from './chess.game';

export interface FootballState {
    x: number; y: number; vx: number; vy: number;
    scoreLeft: number; scoreRight: number; isGoalScored: boolean;
    hostId?: string;
}

export interface UpdateAppearanceRequest {
    gender?: Gender;
    appearance?: Partial<PlayerAppearance> | Record<string, string | null>;
}

export interface PlayerJoinRequest {
    /** Omit both on first join; send both from confirmJoin to resume. */
    playerId?: string;
    resumeToken?: string;
    room: string;
    heroKey: string;
    folder: string;
    name: string;
    gender?: Gender;
    appearance?: Partial<PlayerAppearance> | Record<string, string | null> | null;
    customization?: {
        gender?: Gender;
        layers?: Record<string, string | null>;
        layerPaths?: Record<string, string>;
        allLayerPaths?: Record<string, { idle?: string; walk?: string; run?: string }>;
    };
}

export interface PlayerMovement {
    x: number;
    y: number;
    anim: string;
    flipX?: boolean;
    direction?: string;
}

export interface ClientToServerEvents {
    playerReady: () => void;
    playerJoinRequest: (data: PlayerJoinRequest) => void;
    PLAYER_JOIN: (data: PlayerJoinRequest) => void;
    updateAppearance: (data: UpdateAppearanceRequest) => void;
    UPDATE_APPEARANCE: (data: UpdateAppearanceRequest) => void;
    playerLeave: () => void;
    playerMovement: (data: PlayerMovement) => void;
    changeMap: (room: string) => void;
    playerHitRequest: (data: { targetId: string; damage: number }) => void;
    bomberPlaceBomb: () => void;
    bomberRequestState: () => void;
    chessMove: (data: { from: Square; to: Square }) => void;
    chessReset: () => void;
    chessRequestState: () => void;
    footballBallState: (data: Omit<FootballState, 'hostId'>) => void;
    footballRequestState: () => void;
    "voice-signal": (data: { to: string; signal: unknown }) => void;
    voiceOffer: (data: { targetId: string; offer: unknown }) => void;
    voiceAnswer: (data: { targetId: string; answer: unknown }) => void;
    voiceIceCandidate: (data: { targetId: string; candidate: unknown }) => void;
    request_screen_share: (data: { roomId: string; userName: string }) => void;
}

export interface ServerToClientEvents {
    confirmJoin: (data: Pick<PlayerJoinRequest, "room" | "heroKey" | "folder"> & {
        /** Compatibility alias for playerId, never a socket ID. */
        id: string;
        playerId: string;
        /** Private credential; never included in room broadcasts. */
        resumeToken: string;
        name: string;
        gender: Gender;
        appearance: PlayerAppearance;
    }) => void;
    joinRejected: (data: { reason: "invalid_payload" | "invalid_session" }) => void;
    confirmLeave: (data: { playerId: string }) => void;
    currentPlayers: (players: Record<string, Player>) => void;
    SYNC_PLAYERS: (players: Record<string, Player>) => void;
    newPlayer: (player: Player) => void;
    PLAYER_SPAWNED: (player: Player) => void;
    new_player_joined: (player: Player) => void;
    playerAppearanceUpdated: (data: { playerId: string; id: string; gender: Gender; appearance: PlayerAppearance }) => void;
    UPDATE_APPEARANCE: (data: { playerId: string; id: string; gender: Gender; appearance: PlayerAppearance }) => void;
    /** All id/targetId/from/fromId/userId values below are stable player IDs. */
    playerMoved: (data: PlayerMovement & Pick<Player, "id" | "playerId">) => void;
    playerDisconnected: (id: string) => void;
    playerDamaged: (data: { targetId: string; damage: number; currentHp: number }) => void;
    bomberState: (data: BomberState) => void;
    bomberExplosion: (data: { cells: Cell[] }) => void;
    bomberEliminated: () => void;
    chessState: (data: ChessState) => void;
    footballState: (data: FootballState) => void;
    "voice-signal": (data: { from: string; signal: unknown }) => void;
    voiceOffer: (data: { fromId: string; offer: unknown }) => void;
    voiceAnswer: (data: { fromId: string; answer: unknown }) => void;
    voiceIceCandidate: (data: { fromId: string; candidate: unknown }) => void;
    notify_screen_share: (data: { userId: string; userName: string }) => void;
}

export type GameServer = Server<ClientToServerEvents, ServerToClientEvents>;
