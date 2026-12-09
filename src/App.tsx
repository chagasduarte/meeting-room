import { useEffect } from 'react';
import { useStore } from './hooks/useStore';
import { GameScreen } from './components/GameScreen';
import { AvatarCreator } from './avatar/AvatarCreator';
import { ServicesContext } from './components/ServicesContext';
import { getServices } from './services';

export function App() {
  const services = getServices();
  const state = useStore(services.session.state);

  useEffect(() => { services.session.restoreSession(); }, [services]);

  return (
    <ServicesContext.Provider value={services}>
      {state === 'idle' && <AvatarCreator />}
      {(state === 'joining' || state === 'active' || state === 'reconnecting') && <GameScreen />}
      {state === 'leaving' && <p role="status" className="status">Encerrando sessão…</p>}
    </ServicesContext.Provider>
  );
}
