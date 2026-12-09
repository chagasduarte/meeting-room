import { useEffect, useRef, useState } from 'react';

interface Props {
  identity: string;
  stream: MediaStream;
  onClose: (identity: string) => void;
  /** Posição inicial; permite escalonar várias janelas. */
  initial?: { x: number; y: number };
}

/** Janela flutuante: arrasta pela barra e redimensiona pelo canto (resize nativo do CSS). */
export function VideoWindow({ identity, stream, onClose, initial = { x: 20, y: 80 } }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [position, setPosition] = useState(initial);
  const drag = useRef<{ dx: number; dy: number } | null>(null);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    element.srcObject = stream;
    void element.play().catch(() => undefined);
    return () => { element.pause(); element.srcObject = null; };
  }, [stream]);

  function startDrag(event: React.PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('button')) return;
    drag.current = { dx: event.clientX - position.x, dy: event.clientY - position.y };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    // Mantém ao menos a barra visível dentro da janela do navegador.
    const x = Math.min(Math.max(0, event.clientX - drag.current.dx), window.innerWidth - 80);
    const y = Math.min(Math.max(0, event.clientY - drag.current.dy), window.innerHeight - 32);
    setPosition({ x, y });
  }

  function endDrag(event: React.PointerEvent<HTMLDivElement>) {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  return (
    <div className="video-window" style={{ left: position.x, top: position.y }}>
      <div className="video-window-bar" onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
        <span>Compartilhamento de tela</span>
        <button type="button" aria-label="Fechar compartilhamento" onClick={() => onClose(identity)}>×</button>
      </div>
      <video ref={video} autoPlay playsInline muted />
    </div>
  );
}
