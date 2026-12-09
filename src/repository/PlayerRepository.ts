import { BasePlayer } from '../entities/players/BasePlayer';

export class PlayerRepository {

    private players = new Map<string, BasePlayer>();

    add(playerId: string, player: BasePlayer): void {
        const previous = this.players.get(playerId);
        if (previous && previous !== player) previous.destroy();
        this.players.set(
            playerId,
            player
        );
    }

    remove(playerId: string): void {

        const player = this.players.get(playerId);
        this.players.delete(playerId);
        if (player) {
            player.destroy();
        }
    }

    get(id: string): BasePlayer | undefined {
        return this.players.get(id);
    }

    getAll(): BasePlayer[] {

        return Array.from(
            this.players.values()
        );
    }

    exists(playerId: string): boolean {

        return this.players.has(playerId);
    }

    clear(): void {
        for (const id of this.players.keys()) this.remove(id);
    }

}
