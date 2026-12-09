import { Interpolatable } from '../../interface/Interpolateble';

export class RemoteInterpolationSystem {
    update(player: Interpolatable, delta: number): void {
        if (!Number.isFinite(delta) || delta <= 0) return;
        // Preserve the original 0.15 response at 60 FPS, independently of frame rate.
        const factor = 1 - Math.pow(0.85, delta / (1000 / 60));
        player.x += (player.targetX - player.x) * factor;
        player.y += (player.targetY - player.y) * factor;
    }
}
