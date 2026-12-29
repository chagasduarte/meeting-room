import type { CharacterCatalog, NetworkAdapter } from '../../ports';
import { PlayerController } from '../../controllers/PlayerController';
import { BasePlayer } from '../../entities/players/BasePlayer';
import { LocalPlayer } from '../../entities/players/LocalPlayer';
import { RemotePlayer } from '../../entities/players/RemotePlayer';
import { PlayerRepository } from '../../repository/PlayerRepository';
import { CharacterCustomization, mediaIdentity, PlayerDamage, PlayerMovement, PlayerSnapshot } from '../../contracts/network';
import { NetworkManager } from '../network/NetworkSystem';
import { RemoteInterpolationSystem } from '../network/RemoteInterpolationSystem';
import { PlayerDamageSystem } from './PlayerDamageSystem';

export class PlayerSystem {
    private player?: LocalPlayer;
    private controller?: PlayerController;
    private disposed = false;

    constructor(
        private scene: Phaser.Scene,
        private gameService: NetworkAdapter,
        private catalog: CharacterCatalog,
        private playerRepository: PlayerRepository,
        private network: NetworkManager,
        private interpolationSystem: RemoteInterpolationSystem
    ) {}

    createLocalPlayer(info: PlayerSnapshot): LocalPlayer {
        if (this.disposed) throw new Error('Player system has been disposed');
        const playerId = info.playerId || info.id;
        const key = this.heroKey(info);
        if (this.player?.playerId === playerId && this.player.heroKey === key) {
            this.applySnapshot(this.player, info);
            return this.player;
        }

        this.controller?.dispose();
        if (this.player) this.playerRepository.remove(this.player.playerId);
        this.player = new LocalPlayer(this.scene, info.x ?? 400, info.y ?? 300, key, info.name);
        this.applySnapshot(this.player, info);
        this.playerRepository.add(playerId, this.player);
        this.controller = new PlayerController(this.scene, this.player, this.network, this.playerRepository);
        this.applySavedAvatar(this.player);
        this.scene?.cameras?.main?.startFollow(this.player, true, 0.1, 0.1);
        return this.player;
    }

    private applySavedAvatar(player: LocalPlayer): void {
        try {
            const config = this.catalog.getSavedAvatarConfig() as (Record<string, unknown> | null);
            if (config) {
                const customization = this.catalog.resolveCustomization(config);
                if (customization) {
                    player.setAvatarCustomization(customization);
                } else if (config['shirt'] || config['hair']) {
                    player.setAvatarLayers(config as never);
                }
            }
        } catch {}
    }

    createRemotePlayer(info: PlayerSnapshot): RemotePlayer | undefined {
        const playerId = info.playerId || info.id;
        if (this.disposed || playerId === this.player?.playerId || playerId === this.gameService.getPlayerId()) return undefined;
        const key = this.heroKey(info);
        const existing = this.playerRepository.get(playerId);
        if (existing && existing.heroKey === key) {
            this.applySnapshot(existing, info);
            return existing as RemotePlayer;
        }

        const remote = new RemotePlayer(this.scene, info.x ?? 400, info.y ?? 300, key, info.name);
        this.applySnapshot(remote, info);
        this.playerRepository.add(playerId, remote);
        return remote;
    }

    private heroKey(info: PlayerSnapshot): string {
        const key = info.heroKey || info.spriteKey;
        if (!key) throw new Error('Player snapshot is missing its hero');
        return key;
    }

    private applySnapshot(player: BasePlayer, info: PlayerSnapshot): void {
        player.playerId = info.playerId || info.id;
        player.mediaIdentity = mediaIdentity(info);
        player.name = info.name;
        player.targetX = info.x ?? player.targetX;
        player.targetY = info.y ?? player.targetY;
        if (info.direction) player.lastDirection = info.direction;
        if (info.currentHp !== undefined) player.setHealth(info.currentHp);
        if (info.anim) player.play(info.anim, true);
        if (info.customization) player.setAvatarCustomization(info.customization);
    }

    update(delta: number): void {
        if (this.disposed) return;
        this.controller?.update();
        for (const player of this.getRemotePlayers()) this.interpolationSystem.update(player, delta);
    }

    getPlayer(): LocalPlayer | undefined {
        return this.player;
    }

    getRemotePlayers(): RemotePlayer[] {
        return this.playerRepository.getAll().filter(player => player !== this.player) as RemotePlayer[];
    }

    updateRemotePlayer(info: PlayerMovement): void {
        const playerId = info.playerId || info.id;
        if (!playerId || !Number.isFinite(info.x) || !Number.isFinite(info.y)) return;
        const player = this.playerRepository.get(playerId);
        if (!player || player === this.player) return;
        player.targetX = info.x;
        player.targetY = info.y;
        if (info.anim) player.play(info.anim, true);
        if (info.direction) player.lastDirection = info.direction;
    }

    removeRemotePlayer(id: string): void {
        if (id !== this.player?.playerId) this.playerRepository.remove(id);
    }

    clearRemotePlayers(): void {
        for (const player of this.getRemotePlayers()) this.playerRepository.remove(player.playerId);
    }

    applyDamage(data: PlayerDamage): void {
        const target = this.playerRepository.get(data.targetId);
        if (target) PlayerDamageSystem.applyDamage(target, data.damage, data.currentHp);
    }

    clear(): void {
        this.controller?.dispose();
        this.controller = undefined;
        this.playerRepository.clear();
        this.player = undefined;
    }

    setVirtualInput(x: number, y: number): void { this.controller?.setVirtualInput(x, y); }

    triggerAttack(): void { this.controller?.triggerAttack(); }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.clear();
    }
}
