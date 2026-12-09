import type { AvatarConfig } from 'meeting-room-engine';
import { Store } from '../lib/store';
import type { LivekitClient } from '../media/LivekitClient';

export const AVATAR_STORAGE_KEY = 'user_avatar_config';

export const DEFAULT_AVATAR: AvatarConfig = { gender: 'male', base: 'malebase', hair: 'hair_brown', shirt: 'shirt_blue' };

/** Avatar do usuário: persiste no localStorage e publica nos metadados do LiveKit. */
export class AvatarStore {
  readonly config: Store<AvatarConfig>;
  private unbind?: () => void;

  constructor(private readonly media: LivekitClient, private readonly storage?: Pick<Storage, 'getItem' | 'setItem'>) {
    this.config = new Store(this.load());
  }

  /** Reenvia o avatar sempre que a mídia (re)conectar. */
  start(): void {
    if (this.unbind) return;
    this.unbind = this.media.connectionState.watch(state => { if (state === 'connected') void this.sync(); });
  }

  stop(): void {
    this.unbind?.();
    this.unbind = undefined;
  }

  set(config: AvatarConfig): void {
    this.config.set(config);
    try { this.storage?.setItem(AVATAR_STORAGE_KEY, JSON.stringify(config)); } catch { /* armazenamento bloqueado */ }
    void this.sync();
  }

  sync(): Promise<void> {
    return this.media.setLocalMetadata(JSON.stringify(this.config.get()));
  }

  private load(): AvatarConfig {
    try {
      const saved = this.storage?.getItem(AVATAR_STORAGE_KEY);
      return saved ? { ...DEFAULT_AVATAR, ...JSON.parse(saved) } : DEFAULT_AVATAR;
    } catch { return DEFAULT_AVATAR; }
  }
}
