import type { LocalPlayer } from '../../entities/players/LocalPlayer';
import type { RemotePlayer } from '../../entities/players/RemotePlayer';
import { SPATIAL_PROXIMITY } from './ProximityConfig';

export interface ProximityTransition {
    previousNearby: ReadonlySet<string>;
    currentNearby: ReadonlySet<string>;
    entered: ReadonlySet<string>;
    stayed: ReadonlySet<string>;
    left: ReadonlySet<string>;
}

export class InterestManagementSystem {
    private visiblePlayers = new Map<string, RemotePlayer>();

    updatePlayerVisibility(local: LocalPlayer, candidates: RemotePlayer[]): ProximityTransition {
        const current = new Map<string, RemotePlayer>();
        for (const player of candidates) {
            if (player.playerId && player.playerId !== local.playerId && player.scene &&
                (player.x - local.x) ** 2 + (player.y - local.y) ** 2 <= SPATIAL_PROXIMITY.visibilityRadius ** 2) {
                current.set(player.playerId, player);
            }
        }
        const previousNearby = new Set(this.visiblePlayers.keys());
        const currentNearby = new Set(current.keys());
        const entered = new Set([...currentNearby].filter(id => !previousNearby.has(id)));
        const stayed = new Set([...currentNearby].filter(id => previousNearby.has(id)));
        const left = new Set([...previousNearby].filter(id => !currentNearby.has(id)));
        for (const [id, player] of this.visiblePlayers) {
            if (current.get(id) !== player && player.scene) player.setVisible(false).setActive(false);
        }
        for (const [id, player] of current) {
            if (this.visiblePlayers.get(id) !== player) player.setVisible(true).setActive(true);
        }
        this.visiblePlayers = current;
        return { previousNearby, currentNearby, entered, stayed, left };
    }

    dispose(): void {
        for (const player of this.visiblePlayers.values()) {
            if (player.scene) player.setVisible(false).setActive(false);
        }
        this.visiblePlayers.clear();
    }
}
