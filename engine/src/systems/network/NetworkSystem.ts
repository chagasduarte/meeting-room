import type { NetworkAdapter, Unsubscribe } from '../../ports';
import { Direction, ServerEvents } from '../../contracts/network';
import { NetworkEvents } from './NetworkEvents';

export class NetworkManager {
    private subscriptions: Unsubscribe[] = [];
    private started = false;
    private disposed = false;

    constructor(private network: NetworkAdapter, private events: NetworkEvents) {}

    start(): void {
        if (this.started || this.disposed) return;
        this.started = true;
        this.subscriptions.push(this.network.onStateChange(state => {
            if (state === 'idle' || state === 'leaving' || state === 'reconnecting') this.events.reset();
        }));
        this.subscriptions.push(this.network.onConfirmedPlayer(data => {
            if (data && !this.disposed) void this.events.onConfirmJoin(data);
        }));
        this.listen('newPlayer', data => this.events.onNewPlayer(data));
        this.listen('currentPlayers', data => this.events.onCurrentPlayers(data));
        this.listen('playerMoved', data => this.events.onPlayerMoved(data));
        this.listen('playerDisconnected', data => this.events.onPlayerDisconnected(data));
        this.listen('playerDamaged', data => this.events.onPlayerDamaged(data));

    }

    private listen<K extends keyof ServerEvents>(event: K, handle: (data: ServerEvents[K]) => void): void {
        this.subscriptions.push(this.network.on(event, data => {
            const state = this.network.getState();
            if (!this.disposed && (state === 'joining' || state === 'active' || state === 'reconnecting')) handle(data);
        }));
    }

    cleanup(): void {
        if (this.disposed) return;
        this.disposed = true;
        for (const off of this.subscriptions.splice(0)) off();
        this.events.dispose();
    }

    sendUpdate(x: number, y: number, anim: string, direction: Direction): void {
        if (!this.disposed && this.network.getState() === 'active') {
            this.network.emit('playerMovement', { x, y, anim, direction });
        }
    }

    sendMapChange(mapId: string): void {
        if (!this.disposed && this.network.getState() === 'active') this.network.emit('changeMap', mapId);
    }

    sendHit(targetId: string, damage: number): void {
        if (!this.disposed && this.network.getState() === 'active') {
            this.network.emit('playerHitRequest', { targetId, damage });
        }
    }
}
