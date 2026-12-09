import type { CharacterCatalog, NetworkAdapter, ParticipantMetadataEvent, Unsubscribe, VoiceAdapter } from '../../ports';
import { AnimationManager } from '../animations/AnimationManager';
import { AssetLoader } from '../network/AssetLoader';
import { NetworkEvents } from '../network/NetworkEvents';
import { PlayerSystem } from './PlayerSystem';
import { MapManager } from '../../maps/MapMananger';
import { CharacterCustomization, PlayerDamage, PlayerMovement, PlayerSnapshot, ServerEvents } from '../../contracts/network';

export class PlayerSyncSystem implements NetworkEvents {
    private playerSystem!: PlayerSystem;
    private mapManager!: MapManager;
    private disposed = false;
    private revision = 0;
    private localId?: string;
    private desiredPlayers = new Map<string, PlayerSnapshot>();
    private pendingPlayers = new Map<string, { key: string; token: object; promise: Promise<void> }>();
    private remoteCustomizations = new Map<string, CharacterCustomization>();
    private metadataSubscription?: Unsubscribe;
    private appearanceSubscription?: Unsubscribe;

    constructor(
        private assetLoader: AssetLoader,
        private animManager: AnimationManager,
        private gameService: NetworkAdapter,
        private catalog: CharacterCatalog,
        private voice?: VoiceAdapter
    ) {
        {
            this.appearanceSubscription = this.gameService.on('playerAppearanceUpdated', data => {
                const id = data?.playerId || data?.id;
                if (id && !this.isLocal(id)) {
                    void this.applyRemoteCustomization(id, {
                        gender: data.gender,
                        appearance: data.appearance,
                        layers: data.appearance
                    });
                }
            });
        }
        if (this.voice) {
            this.metadataSubscription = this.voice.onParticipantMetadata(event => {
                this.handleParticipantMetadata(event);
            });
            // Varredura de participantes já conectados para não perder metadados enviados antes da criação do PlayerSyncSystem
            for (const participant of this.voice.getParticipants()) {
                if (participant.metadata) {
                    this.handleParticipantMetadata({
                        identity: participant.identity,
                        name: participant.name,
                        metadata: participant.metadata
                    });
                }
            }
        }
    }

    setPlayerSystem(playerSystem: PlayerSystem): void {
        this.playerSystem = playerSystem;
    }

    setMapManager(mapManager: MapManager): void {
        this.mapManager = mapManager;
    }

    private getLocalCustomization(): CharacterCustomization | null {
        try {
            const saved = this.catalog.getSavedAvatarConfig();
            return saved ? this.catalog.resolveCustomization(saved) : null;
        } catch {
            return null;
        }
    }

    async onConfirmJoin(data: PlayerSnapshot): Promise<void> {
        if (this.disposed) return;
        this.reset();
        this.localId = data.playerId || data.id;
        const revision = this.revision;
        const generation = this.gameService.getSessionGeneration();
        try {
            const key = this.heroKey(data);
            await this.assetLoader.loadHero(key, data.folder);

            const customization = this.catalog.resolveCustomization(data.customization) || this.getLocalCustomization();
            if (customization) {
                data.customization = customization;
                try {
                    await this.assetLoader.loadCustomization(
                        customization.gender,
                        customization.layers,
                        customization.layerPaths,
                        customization.allLayerPaths
                    );
                } catch (err) {
                    console.warn('Falha parcial ao carregar camadas do avatar local:', err);
                }
            }
            if (!this.isCurrent(revision, generation)) return;
            this.animManager.createForHero(key);
            const localPlayer = this.playerSystem.createLocalPlayer(data);
            if (data.customization) {
                localPlayer.setAvatarCustomization(data.customization);
            }
            await this.mapManager.load(data.room || 'main');
            if (!this.isCurrent(revision, generation)) return;
            this.gameService.markReady(data);
        } catch (error) {
            if (this.isCurrent(revision, generation)) this.gameService.failSession(error);
        }
    }

    onNewPlayer(info: PlayerSnapshot): Promise<void> {
        info = { ...info, id: info.playerId || info.id };
        if (this.disposed || !info.id || this.isLocal(info.id)) return Promise.resolve();
        if (!this.inCurrentRoom(info)) { this.removeRemote(info.id); return Promise.resolve(); }

        const rawCustom = info.customization || (info.appearance ? { gender: info.gender, appearance: info.appearance, layers: info.appearance } : (info.gender ? { gender: info.gender } : undefined));
        const incomingCustomization = this.catalog.resolveCustomization(rawCustom);
        const cachedCustomization = this.remoteCustomizations.get(info.id) ||
                                    (info.name ? this.remoteCustomizations.get(info.name) : undefined);
        const resolvedCustomization = incomingCustomization || cachedCustomization;
        if (resolvedCustomization) {
            info.customization = resolvedCustomization;
            this.remoteCustomizations.set(info.id, resolvedCustomization);
            if (info.name) this.remoteCustomizations.set(info.name, resolvedCustomization);
        }

        this.desiredPlayers.set(info.id, info);
        const key = info.heroKey || info.spriteKey || '';
        const existing = this.pendingPlayers.get(info.id);
        if (existing?.key === key) return existing.promise;

        const revision = this.revision;
        const generation = this.gameService.getSessionGeneration();
        const token = {};
        // Deferring the body lets us register the token before a loader can fail.
        const promise = Promise.resolve().then(async () => {
            try {
                if (!key) throw new Error('Player snapshot is missing its hero');
                await this.assetLoader.loadHero(key, info.folder);
                if (info.customization?.layerPaths) {
                    try {
                        await this.assetLoader.loadCustomization(
                            info.customization.gender,
                            info.customization.layers,
                            info.customization.layerPaths,
                            info.customization.allLayerPaths
                        );
                    } catch (err) {
                        console.warn('Falha parcial ao carregar camadas do avatar remoto:', err);
                    }
                }
                if (!this.isCurrent(revision, generation) || this.pendingPlayers.get(info.id)?.token !== token) return;
                const latest = this.desiredPlayers.get(info.id);
                if (!latest || !this.inCurrentRoom(latest)) return;
                this.animManager.createForHero(key);
                const remote = this.playerSystem.createRemotePlayer(latest);
                const activeCustomization = latest.customization || this.remoteCustomizations.get(info.id);
                if (remote && activeCustomization) {
                    remote.setAvatarCustomization(activeCustomization);
                }
            } catch (error) {
                if (this.isCurrent(revision, generation) && this.pendingPlayers.get(info.id)?.token === token) {
                    this.gameService.failSession(error);
                }
            } finally {
                if (this.pendingPlayers.get(info.id)?.token === token) this.pendingPlayers.delete(info.id);
            }
        });
        this.pendingPlayers.set(info.id, { key, token, promise });
        return promise;
    }

    public async applyRemoteCustomization(playerIdOrIdentity: string, rawCustomization: any, playerName?: string): Promise<void> {
        if (this.disposed || !rawCustomization) return;
        const customization = this.catalog.resolveCustomization(rawCustomization);
        if (!customization) return;

        this.remoteCustomizations.set(playerIdOrIdentity, customization);
        if (playerName) {
            this.remoteCustomizations.set(playerName, customization);
        }

        let target = this.playerSystem?.getRemotePlayers().find(p =>
            p.playerId === playerIdOrIdentity ||
            p.mediaIdentity === playerIdOrIdentity ||
            p.name === playerIdOrIdentity ||
            Boolean(playerName && p.name === playerName)
        );

        let targetId = target?.playerId;
        if (!targetId) {
            for (const [id, snap] of this.desiredPlayers.entries()) {
                if (id === playerIdOrIdentity || snap.playerId === playerIdOrIdentity || snap.name === playerIdOrIdentity || (playerName && snap.name === playerName)) {
                    targetId = id;
                    break;
                }
            }
        }

        if (targetId) {
            this.remoteCustomizations.set(targetId, customization);
            const desired = this.desiredPlayers.get(targetId);
            if (desired) {
                desired.customization = customization;
            }
        }

        try {
            await this.assetLoader.loadCustomization(
                customization.gender,
                customization.layers,
                customization.layerPaths,
                customization.allLayerPaths
            );
        } catch (err) {
            console.warn('Falha parcial ao carregar camadas do avatar remoto recebido dinamicamente:', err);
        }

        if (this.disposed) return;

        if (!target && targetId) {
            target = this.playerSystem?.getRemotePlayers().find(p => p.playerId === targetId);
        }

        if (target) {
            target.setAvatarCustomization(customization);
        }
    }

    private handleParticipantMetadata(event: { identity: string; name?: string; metadata?: string }): void {
        if (!event.metadata || this.disposed) return;
        try {
            const parsed = JSON.parse(event.metadata);
            if (parsed && typeof parsed === 'object') {
                void this.applyRemoteCustomization(event.identity, parsed, event.name);
            }
        } catch {
            // Ignora metadados que não sejam JSON
        }
    }

    async onCurrentPlayers(players: Record<string, PlayerSnapshot>): Promise<void> {
        if (this.disposed) return;
        const snapshots = Object.entries(players)
            .map(([id, player]) => ({ ...player, id: player.playerId || player.id || id }))
            .filter(player => this.inCurrentRoom(player));
        const ids = new Set(snapshots.filter(player => !this.isLocal(player.id)).map(player => player.id));
        for (const id of this.desiredPlayers.keys()) {
            if (!ids.has(id)) this.removeRemote(id);
        }
        for (const player of this.playerSystem.getRemotePlayers()) {
            if (!ids.has(player.playerId)) this.removeRemote(player.playerId);
        }
        await Promise.all(snapshots.map(player => this.onNewPlayer(player)));
    }

    onPlayerMoved(info: PlayerMovement): void {
        if (this.disposed) return;
        const playerId = info.playerId || info.id;
        if (!playerId || this.isLocal(playerId)) return;
        const desired = this.desiredPlayers.get(playerId);
        if (!desired || !this.inCurrentRoom(desired)) return;
        if (!Number.isFinite(info.x) || !Number.isFinite(info.y)) return;
        const movement = { ...info, id: playerId, playerId };
        this.desiredPlayers.set(playerId, { ...desired, ...movement });
        this.playerSystem.updateRemotePlayer(movement);
    }

    onPlayerDisconnected(data: ServerEvents['playerDisconnected']): void {
        const playerId = typeof data === 'string' ? data : data.playerId || data.id;
        if (!this.disposed && playerId) this.removeRemote(playerId);
    }

    onPlayerDamaged(data: PlayerDamage): void {
        if (this.disposed) return;
        const desired = this.desiredPlayers.get(data.targetId);
        if (desired) this.desiredPlayers.set(data.targetId, { ...desired, currentHp: data.currentHp });
        this.playerSystem.applyDamage(data);
    }

    private removeRemote(id: string): void {
        this.desiredPlayers.delete(id);
        this.pendingPlayers.delete(id);
        this.remoteCustomizations.delete(id);
        this.playerSystem.removeRemotePlayer(id);
    }

    private isLocal(id: string): boolean {
        return id === this.localId || id === this.gameService.getPlayerId();
    }

    private inCurrentRoom(info: Pick<PlayerSnapshot, 'room'>): boolean {
        return !info.room || info.room === this.gameService.getRoom();
    }

    private heroKey(data: PlayerSnapshot): string {
        const key = data.heroKey || data.spriteKey;
        if (!key) throw new Error('Player snapshot is missing its hero');
        return key;
    }

    private isCurrent(revision: number, generation: number): boolean {
        return !this.disposed && this.revision === revision && this.gameService.isSessionCurrent(generation);
    }

    clearRemotePlayers(): void {
        this.revision++;
        this.desiredPlayers.clear();
        this.pendingPlayers.clear();
        this.remoteCustomizations.clear();
        this.playerSystem.clearRemotePlayers();
    }

    reset(): void {
        this.revision++;
        this.localId = undefined;
        this.desiredPlayers.clear();
        this.pendingPlayers.clear();
        this.remoteCustomizations.clear();
        this.mapManager?.cancelPending();
        this.playerSystem?.clear();
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.appearanceSubscription?.();
        this.appearanceSubscription = undefined;
        this.metadataSubscription?.();
        this.metadataSubscription = undefined;
        this.reset();
        this.playerSystem?.dispose();
    }
}
