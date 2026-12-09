import { PlayerDamage, PlayerMovement, PlayerSnapshot, ServerEvents } from '../../contracts/network';

export interface NetworkEvents {
    onConfirmJoin(data: PlayerSnapshot): void | Promise<void>;
    onNewPlayer(data: PlayerSnapshot): void | Promise<void>;
    onCurrentPlayers(data: Record<string, PlayerSnapshot>): void | Promise<void>;
    onPlayerMoved(data: PlayerMovement): void;
    onPlayerDisconnected(data: ServerEvents['playerDisconnected']): void;
    onPlayerDamaged(data: PlayerDamage): void;
    reset(): void;
    dispose(): void;
}
