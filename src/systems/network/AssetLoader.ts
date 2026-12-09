import type * as Phaser from 'phaser';
import { resolveAssetUrl } from '../../assets';

export interface ImageAsset {
    key: string;
    url: string;
}

interface AssetRequest extends ImageAsset {
    frameConfig?: { frameWidth: number; frameHeight: number };
}

interface LoadJob {
    assets: AssetRequest[];
    resolve: () => void;
    reject: (reason: Error) => void;
}

/** Owns dynamic loader requests for one scene session. */
export class AssetLoader {
    private pending = new Map<string, Promise<void>>();
    private queue: LoadJob[] = [];
    private active?: LoadJob;
    private removeListeners?: () => void;
    private disposed = false;

    constructor(private scene: Phaser.Scene, private assetsBaseUrl = 'assets') { }

    private resolveUrl(url: string): string {
        return resolveAssetUrl(this.assetsBaseUrl, url);
    }

    loadHero(spriteKey: string, folder: string): Promise<void> {
        return this.loadAssets(['idle', 'walk', 'attack'].map(animation => ({
            key: `${spriteKey}_${animation}`,
            url: `assets/sprites/${folder}/${animation}.png`,
            frameConfig: { frameWidth: 64, frameHeight: 64 }
        })));
    }

    loadImages(assets: ImageAsset[]): Promise<void> {
        return this.loadAssets(assets);
    }

    loadCustomization(
        gender: string,
        layers: Record<string, string>,
        layerPaths: Record<string, string>,
        allLayerPaths?: Record<string, { idle?: string; walk?: string; run?: string }>
    ): Promise<void> {
        const assets: AssetRequest[] = [];
        for (const [layer, path] of Object.entries(layerPaths)) {
            const optionId = layers[layer];
            if (!optionId || !path) continue;

            let idlePath = allLayerPaths?.[layer]?.idle;
            let walkPath = allLayerPaths?.[layer]?.walk;

            if (!idlePath) {
                idlePath = path.includes('/walk/') ? path.replace('/walk/', '/idle/') : path;
                if (path.includes('torso/shirts')) idlePath = path;
                if (path.includes('hair/dreadlocks')) idlePath = path;
            }

            if (!walkPath) {
                walkPath = path.includes('/idle/') ? path.replace('/idle/', '/walk/') : path;
                if (path.includes('torso/shirts')) walkPath = path;
                if (path.includes('hair/dreadlocks')) walkPath = path;
            }

            // 1. Idle texture
            const idleKey = `char_${gender}_${layer}_${optionId}_idle`;
            if (!this.scene.textures.exists(idleKey)) {
                assets.push({
                    key: idleKey,
                    url: idlePath,
                    frameConfig: { frameWidth: 64, frameHeight: 64 }
                });
            }

            // 2. Walk texture
            const walkKey = `char_${gender}_${layer}_${optionId}_walk`;
            if (!this.scene.textures.exists(walkKey)) {
                assets.push({
                    key: walkKey,
                    url: walkPath,
                    frameConfig: { frameWidth: 64, frameHeight: 64 }
                });
            }

            // 3. Fallback / generic key for backwards compatibility
            const genericKey = `char_${gender}_${layer}_${optionId}`;
            if (!this.scene.textures.exists(genericKey)) {
                assets.push({
                    key: genericKey,
                    url: idlePath || path,
                    frameConfig: { frameWidth: 64, frameHeight: 64 }
                });
            }
        }
        return this.loadAssets(assets);
    }

    private loadAssets(assets: AssetRequest[]): Promise<void> {
        if (this.disposed) return Promise.reject(new Error('Carregamento de assets encerrado.'));

        const waiting = new Set<Promise<void>>();
        const fresh = new Map<string, AssetRequest>();
        for (const asset of assets) {
            const pending = this.pending.get(asset.key);
            if (pending) waiting.add(pending);
            else if (!this.scene.textures.exists(asset.key)) fresh.set(asset.key, asset);
        }

        if (fresh.size > 0) {
            let resolve!: () => void;
            let reject!: (reason: Error) => void;
            const promise = new Promise<void>((success, failure) => {
                resolve = success;
                reject = failure;
            });
            const entries = [...fresh.values()];
            entries.forEach(asset => this.pending.set(asset.key, promise));
            const clearPending = () => entries.forEach(asset => {
                if (this.pending.get(asset.key) === promise) this.pending.delete(asset.key);
            });
            void promise.then(clearPending, clearPending);
            waiting.add(promise);
            this.queue.push({ assets: entries, resolve, reject });
            this.pump();
        }

        return Promise.all(waiting).then(() => {
            if (this.disposed) throw new Error('Carregamento de assets encerrado.');
        });
    }

    private pump(): void {
        if (this.disposed || this.active || this.queue.length === 0) return;
        const loader = this.scene.load;

        // Do not attach a new batch to somebody else's active loader cycle.
        if (loader.isLoading()) {
            if (!this.removeListeners) {
                const resume = () => {
                    this.removeListeners?.();
                    this.removeListeners = undefined;
                    this.pump();
                };
                loader.once('complete', resume);
                this.removeListeners = () => loader.off('complete', resume);
            }
            return;
        }

        const job = this.queue.shift()!;
        this.active = job;
        let failure: Error | undefined;
        const onError = (file: { key: string }) => {
            if (job.assets.some(asset => asset.key === file.key)) {
                failure = new Error(`Não foi possível carregar o asset ${file.key}.`);
                // Fail promptly, but drain the cycle before starting another batch.
                job.reject(failure);
            }
        };
        const finish = () => {
            this.removeListeners?.();
            this.removeListeners = undefined;
            this.active = undefined;
            const missing = job.assets.find(asset => !this.scene.textures.exists(asset.key));
            if (failure || missing) job.reject(failure ?? new Error(`Asset ausente: ${missing!.key}.`));
            else job.resolve();
            this.pump();
        };
        loader.on('loaderror', onError);
        loader.once('complete', finish);
        this.removeListeners = () => {
            loader.off('loaderror', onError);
            loader.off('complete', finish);
        };

        try {
            for (const asset of job.assets) {
                if (this.scene.textures.exists(asset.key)) continue;
                if (asset.frameConfig) loader.spritesheet(asset.key, this.resolveUrl(asset.url), asset.frameConfig);
                else loader.image(asset.key, this.resolveUrl(asset.url));
            }
            if (job.assets.every(asset => this.scene.textures.exists(asset.key))) finish();
            else loader.start();
        } catch (error) {
            failure = error instanceof Error ? error : new Error(String(error));
            finish();
        }
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.removeListeners?.();
        this.removeListeners = undefined;
        const error = new Error('Carregamento de assets cancelado ao encerrar a sessão.');
        this.active?.reject(error);
        this.queue.forEach(job => job.reject(error));
        this.active = undefined;
        this.queue = [];
        this.pending.clear();
    }
}
