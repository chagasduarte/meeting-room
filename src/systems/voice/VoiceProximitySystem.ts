import type { Notifier, VoiceAdapter } from '../../ports';
import { LocalPlayer } from '../../entities/players/LocalPlayer';
import { RemotePlayer } from '../../entities/players/RemotePlayer';
import { ProximityStateManager } from './ProximityStateManager';

export class VoiceProximitySystem {
    private readonly proximity: ProximityStateManager;
    private identities = new Set<string>();
    constructor(private voice: VoiceAdapter, notifier: Notifier) {
        this.proximity = new ProximityStateManager(voice, notifier);
    }
    update(local: LocalPlayer, nearby: RemotePlayer[]): void {
        const players = new Map(nearby.map(player => [player.mediaIdentity, player]));
        const current = new Set<string>();
        for (const participant of this.voice.getParticipants()) {
            const identity = participant.identity;
            current.add(identity);
            const player = players.get(identity);
            const distance = player ? Math.hypot(local.x - player.x, local.y - player.y) : Infinity;
            this.voice.setParticipantVolume(identity, Math.max(0, 1 - distance / 300));
            this.proximity.update(identity, player?.name || identity, distance <= 300);
        }
        for (const identity of this.identities) {
            if (!current.has(identity)) this.proximity.update(identity, identity, false);
        }
        this.identities = current;
    }
    dispose(): void {
        for (const identity of this.identities) this.voice.setParticipantVolume(identity, 0);
        this.identities.clear();
        this.proximity.dispose();
    }
}
