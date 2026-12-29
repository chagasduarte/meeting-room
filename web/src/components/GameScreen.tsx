import { useState } from 'react';
import { ROOM_NAMES } from 'meeting-room-engine';
import type { GameHandle } from 'meeting-room-engine';
import { useStore } from '../hooks/useStore';
import { GameCanvas } from './GameCanvas';
import { Notifications } from './Notifications';
import { TouchControls, useTouchDevice } from './TouchControls';
import { useServices } from './ServicesContext';
import { VideoWindow } from './VideoWindow';

export function GameScreen() {
  const { session, media } = useServices();
  const state = useStore(session.state);
  const room = useStore(session.room);
  const error = useStore(session.error);
  const mediaError = useStore(session.mediaError);
  const connection = useStore(media.connectionState);
  const micEnabled = useStore(media.micEnabled);
  const sharing = useStore(media.ownScreenSharing);
  const screens = useStore(media.screens);
  const [actionError, setActionError] = useState<string | null>(null);
  const [game, setGame] = useState<GameHandle | null>(null);
  const mediaConnected = connection === 'connected';
  const touch = useTouchDevice();
  // Navegadores de celular não compartilham a tela (getDisplayMedia não existe).
  const canShareScreen = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;

  async function mediaAction(action: () => Promise<void>) {
    if (!mediaConnected) return;
    try { await action(); setActionError(null); }
    catch { setActionError('Não foi possível ativar a mídia. Verifique as permissões do navegador.'); }
  }

  return (
    <div className="game-root">
      <div className="hud">
        <div className="hud-left">
          <button className={`btn-mic ${micEnabled ? '' : 'muted'}`} disabled={!mediaConnected} aria-label="Alternar microfone"
            onClick={() => mediaAction(() => micEnabled ? media.disableMicrophone() : media.enableMicrophone())}>
            {micEnabled ? '🎤' : '🔇'}
          </button>
          {canShareScreen && <button className="btn-screen" disabled={!mediaConnected}
            onClick={() => mediaAction(() => sharing ? media.disableScreenShare() : media.enableScreenShare())}>
            {sharing ? '🛑 Screen' : '🖥️ Screen'}
          </button>}
        </div>
        <div className="hud-center">
          <div className="room-badge" role="status" aria-label="Sala atual">
            <span>📍</span><span>{ROOM_NAMES[room] ?? room}</span>
          </div>
        </div>
        <div className="hud-right"><button className="btn-logout" onClick={() => void session.logout()}>Sair</button></div>
      </div>

      {room === 'bomberman' && (
        <div className="bomber-controls" role="group" aria-label="Controles do Bomberman">
          <span>{touch ? '💣 Manche: mover · Explosão: volta ao Salão Principal' : '💣 Espaço: soltar bomba · WASD ou setas: mover · Explosão: volta ao Salão Principal'}</span>
          <button type="button" onClick={() => game?.placeBomb()}>Soltar bomba</button>
        </div>
      )}
      {state !== 'active' && <p role="status" className="status">{state === 'reconnecting' ? 'Reconectando…' : 'Entrando no jogo…'}</p>}
      {(error ?? mediaError ?? actionError) && <p role="alert" className="status error">{error ?? mediaError ?? actionError}</p>}

      {[...screens].map(([identity, stream], index) => (
        <VideoWindow key={identity} identity={identity} stream={stream} initial={{ x: 20 + index * 30, y: 80 + index * 30 }} onClose={id => media.closeScreen(id)} />
      ))}
      <Notifications />
      {touch && <TouchControls game={game} />}
      <div className="game-wrapper"><div className="game-frame"><GameCanvas onHandle={setGame} /></div></div>
    </div>
  );
}
