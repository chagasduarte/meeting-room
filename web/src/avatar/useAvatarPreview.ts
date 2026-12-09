import { useEffect, useRef } from 'react';
import { createAvatarPreview } from 'meeting-room-engine';
import type { AvatarAnimation, AvatarConfig, AvatarPreviewHandle } from 'meeting-room-engine';
import { config as appConfig } from '../config';

/** Preview Phaser do avatar: cria uma vez e repassa as mudanças de config/animação. */
export function useAvatarPreview(
  container: React.RefObject<HTMLDivElement | null>,
  enabled: boolean,
  config: AvatarConfig,
  animation: AvatarAnimation,
): void {
  const handle = useRef<AvatarPreviewHandle | null>(null);
  const latest = useRef({ config, animation });
  latest.current = { config, animation };

  useEffect(() => {
    const parent = container.current;
    if (!enabled || !parent) return;
    const preview = createAvatarPreview({
      parent,
      assetsBaseUrl: appConfig.assetsBaseUrl,
      config: latest.current.config,
      animation: latest.current.animation,
    });
    handle.current = preview;
    return () => { preview.destroy(); handle.current = null; };
  }, [container, enabled]);

  useEffect(() => { handle.current?.update(config, animation); }, [config, animation]);
}
