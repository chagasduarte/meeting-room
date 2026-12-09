import { useEffect, useRef } from 'react';
import { createGame } from 'meeting-room-engine';
import type { GameHandle } from 'meeting-room-engine';
import { config } from '../config';
import { useServices } from './ServicesContext';

interface Props {
  /** Recebe o handle do motor ao montar e null ao desmontar. */
  onHandle?: (handle: GameHandle | null) => void;
}

/** Monta o motor Phaser num div e o destrói ao desmontar (seguro com StrictMode). */
export function GameCanvas({ onHandle }: Props) {
  const { session, media, notifications, catalog } = useServices();
  const ref = useRef<HTMLDivElement>(null);
  const report = useRef(onHandle);
  report.current = onHandle;

  useEffect(() => {
    const parent = ref.current;
    if (!parent) return;
    const game = createGame({
      parent,
      network: session,
      voice: media,
      notifier: notifications,
      catalog,
      assetsBaseUrl: config.assetsBaseUrl,
    });
    report.current?.(game);
    if (import.meta.env.DEV) (window as unknown as { __game?: GameHandle }).__game = game; // só para testes automatizados
    return () => { report.current?.(null); game.destroy(); };
  }, [session, media, notifications, catalog]);

  return <div ref={ref} id="game-container" />;
}
