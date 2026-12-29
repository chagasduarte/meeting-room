import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { GameHandle } from 'meeting-room-engine';

const RADIUS = 56;        // alcance do manche, em px
const DEAD_ZONE = 0.3;    // fração do raio abaixo da qual não anda

/** Verdadeiro em telas de toque (celular/tablet), onde não há teclado. */
export function useTouchDevice(): boolean {
  const query = '(pointer: coarse)';
  const [touch, setTouch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setTouch(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return touch;
}

interface Props { game: GameHandle | null }

/** Manche virtual (mover) e botão de ataque, para quem joga sem teclado. */
export function TouchControls({ game }: Props) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const pointer = useRef<number | null>(null);
  const origin = useRef({ x: 0, y: 0 });
  const gameRef = useRef(game);
  gameRef.current = game;

  // Solta o manche se o jogo for desmontado ou a aba perder o foco.
  useEffect(() => {
    const release = () => { pointer.current = null; setKnob({ x: 0, y: 0 }); gameRef.current?.setMoveInput(0, 0); };
    window.addEventListener('blur', release);
    return () => { window.removeEventListener('blur', release); gameRef.current?.setMoveInput(0, 0); };
  }, []);

  function update(event: ReactPointerEvent<HTMLDivElement>) {
    let dx = event.clientX - origin.current.x;
    let dy = event.clientY - origin.current.y;
    const distance = Math.hypot(dx, dy);
    if (distance > RADIUS) { dx = (dx / distance) * RADIUS; dy = (dy / distance) * RADIUS; }
    setKnob({ x: dx, y: dy });
    const nx = dx / RADIUS, ny = dy / RADIUS;
    const active = Math.hypot(nx, ny) >= DEAD_ZONE;
    // Cada eixo só conta se passar da zona morta, o que dá 8 direções.
    gameRef.current?.setMoveInput(active && Math.abs(nx) >= DEAD_ZONE ? nx : 0, active && Math.abs(ny) >= DEAD_ZONE ? ny : 0);
  }

  function start(event: ReactPointerEvent<HTMLDivElement>) {
    if (pointer.current !== null) return;
    pointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    const rect = event.currentTarget.getBoundingClientRect();
    origin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    update(event);
  }

  function end(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerId !== pointer.current) return;
    pointer.current = null;
    setKnob({ x: 0, y: 0 });
    gameRef.current?.setMoveInput(0, 0);
  }

  return (
    <div className="touch-controls" aria-label="Controles de toque">
      <div className="joystick" role="application" aria-label="Manche para andar"
        onPointerDown={start} onPointerMove={event => { if (event.pointerId === pointer.current) update(event); }}
        onPointerUp={end} onPointerCancel={end}>
        <div className="joystick-knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
      </div>
      <button type="button" className="btn-attack" aria-label="Atacar" onPointerDown={event => { event.preventDefault(); game?.attack(); }}>⚔️</button>
    </div>
  );
}
