import { BaseMap } from './BaseMap';
import { MainMap } from './MainMap';
import { AssetLoader } from '../systems/network/AssetLoader';
import type { MainScene } from '../scenes/MainScene';
import { MeetingMap } from './rooms/MettingMap';
import { OfficeMap } from './rooms/OfficeMap';
import { DungeonMap } from './rooms/DungeonMap';
import { OutMap } from './rooms/OutMap';
import { CafeteriaMap } from './rooms/CafeteriaMap';
import { FootballMap } from './rooms/FootballMap';
import { ChessMap } from './rooms/ChessMap';
import { BombermanMap } from './rooms/BombermanMap';
import { UndeadMap } from './rooms/UndeadMap';

interface Transition {
    mapId: string;
    promise: Promise<void>;
    cancel: (reason: Error) => void;
}

export const ROOM_NAMES: Record<string, string> = {
    main: 'Salão Principal',
    meeting: 'Sala de Reunião',
    office: 'Escritório',
    dungeon: 'Masmorra',
    cafeteria: 'Refeitório',
    football: 'Campo de Futebol',
    chess: 'Sala de Xadrez',
    bomberman: 'Sala de Bomberman',
    xadrez: 'Sala de Xadrez',
    out: 'Lado de Fora',
    Out: 'Lado de Fora',
    undead: 'Terras Mortas'
};

export class MapManager {
    private currentMap?: BaseMap;
    private pendingMap?: BaseMap;
    private transition?: Transition;
    private generation = 0;
    private disposed = false;

    constructor(private assetLoader: AssetLoader, private scene: MainScene) { }

    get isTransitioning(): boolean {
        return this.transition !== undefined;
    }

    get currentMapName(): string {
        return this.currentMap?.mapName || ROOM_NAMES[this.transition?.mapId || 'main'] || 'Salão Principal';
    }

    load(mapId: string): Promise<void> {
        return this.startTransition(mapId, false);
    }

    changeMap(mapId: string): Promise<void> {
        return this.startTransition(mapId, true);
    }

    private startTransition(mapId: string, notifyServer: boolean): Promise<void> {
        if (this.disposed) return Promise.reject(new Error('Sessão do mapa encerrada.'));
        if (this.transition) {
            if (this.transition.mapId === mapId) return this.transition.promise;
            return Promise.reject(new Error('Já existe uma troca de mapa em andamento.'));
        }

        this.scene.playerSystem.getPlayer()?.setVelocity(0, 0);
        const generation = this.generation;
        let cancel!: (reason: Error) => void;
        const cancellation = new Promise<void>((_, reject) => { cancel = reject; });
        // Defer work until the transition lock is installed, including cache-only loads.
        const operation = Promise.resolve().then(async () => {
            await this.loadMap(mapId, generation);
            this.ensureActive(generation);
            if (notifyServer) {
                this.scene.clearRemotePlayers();
                await this.scene.network.changeRoom(mapId);
            }
            if (mapId === 'bomberman') this.scene.network.emit('bomberRequestState');
            if (mapId === 'chess') this.scene.network.emit('chessRequestState');
            if (mapId === 'football') this.scene.network.emit('footballRequestState');
        });
        const transition: Transition = { mapId, cancel, promise: Promise.resolve() };
        transition.promise = Promise.race([operation, cancellation]).finally(() => {
            if (this.transition === transition) this.transition = undefined;
        });
        this.transition = transition;
        return transition.promise;
    }

    private async loadMap(mapId: string, generation: number): Promise<void> {
        this.ensureActive(generation);
        let candidate: BaseMap;
        switch (mapId) {
            case 'main': candidate = new MainMap(this.scene, this.assetLoader); break;
            case 'meeting': candidate = new MeetingMap(this.scene, this.assetLoader); break;
            case 'office': candidate = new OfficeMap(this.scene, this.assetLoader); break;
            case 'dungeon': candidate = new DungeonMap(this.scene, this.assetLoader); break;
            case 'cafeteria': candidate = new CafeteriaMap(this.scene, this.assetLoader); break;
            case 'football': candidate = new FootballMap(this.scene, this.assetLoader); break;
            case 'bomberman': candidate = new BombermanMap(this.scene, this.assetLoader); break;
            case 'chess':
            case 'xadrez': candidate = new ChessMap(this.scene, this.assetLoader); break;
            case 'out':
            case 'Out': candidate = new OutMap(this.scene, this.assetLoader); break;
            case 'undead': candidate = new UndeadMap(this.scene, this.assetLoader); break;
            default: throw new Error(`Mapa ${mapId} não encontrado.`);
        }
        this.pendingMap = candidate;

        try {
            await candidate.create();
            this.ensureActive(generation);
            const player = this.scene.playerSystem.getPlayer();
            if (!player) throw new Error('Jogador local indisponível para entrar no mapa.');

            const spawn = candidate.spawnPoint ?? { x: 400, y: 300 };
            player.setPosition(spawn.x, spawn.y);
            player.setVelocity(0, 0);
            player.targetX = spawn.x;
            player.targetY = spawn.y;
            this.scene.worldSystem.setupCollisions(player, portal => {
                if (this.isTransitioning) return;
                void this.changeMap(portal.targetMap).catch(error => {
                    if (!this.disposed && generation === this.generation) console.error('Erro ao trocar mapa:', error);
                });
            });

            this.currentMap?.destroy();
            this.currentMap = candidate;
            this.scene.onRoomChanged?.(mapId);
        } catch (error) {
            candidate.destroy();
            throw error;
        } finally {
            if (this.pendingMap === candidate) this.pendingMap = undefined;
        }
    }

    private ensureActive(generation: number): void {
        if (this.disposed || generation !== this.generation) throw new Error('Troca de mapa cancelada.');
    }

    cancelPending(): void {
        this.generation++;
        this.transition?.cancel(new Error('Troca de mapa cancelada.'));
        this.transition = undefined;
        this.scene.worldSystem.clearCollisions();
        this.pendingMap?.destroy();
        this.currentMap?.destroy();
        this.pendingMap = undefined;
        this.currentMap = undefined;
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.cancelPending();
    }

    placeBomb(): void {
        if (!this.transition && this.currentMap instanceof BombermanMap) this.currentMap.placeBomb();
    }
}
