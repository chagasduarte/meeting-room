import { useEffect, useMemo, useRef, useState } from 'react';
import type { AnimationState, BodyPartKey, CharacterCatalog, GenderKey } from '../catalog';
import { useStore } from '../hooks/useStore';
import { useServices } from '../components/ServicesContext';
import {
  buildConfig, buildJoinRequest, configurableLayers, formatLayerName, randomize, reconcileSelection, selectOption, withAnimation,
} from './avatarModel';
import type { Selection } from './avatarModel';
import { useAvatarPreview } from './useAvatarPreview';
import './avatar-creator.css';

type CatalogState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; catalog: CharacterCatalog };

export function AvatarCreator() {
  const { catalog: provider, avatar, session } = useServices();
  const [saved] = useState(() => avatar.config.get());
  const sessionError = useStore(session.error);

  const [state, setState] = useState<CatalogState>({ status: 'loading' });
  const [gender, setGender] = useState<GenderKey>(saved.gender);
  const [selection, setSelection] = useState<Selection>({ options: saved.layers ?? {}, paths: {} });
  const [walking, setWalking] = useState(false);
  const [name, setName] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const animation: AnimationState = walking ? 'walk' : 'idle';

  function load() {
    setState({ status: 'loading' });
    void provider.ensureLoaded().then(() => {
      const catalog = provider.loaded;
      if (!catalog) { setState({ status: 'error' }); return; }
      const genders = catalog.getAvailableGenders();
      const initial = genders.includes(gender) ? gender : genders[0] ?? gender;
      setGender(initial);
      setSelection(previous => reconcileSelection(catalog, initial, previous.options, 'idle'));
      setState({ status: 'ready', catalog });
    });
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [provider]);

  const catalog = state.status === 'ready' ? state.catalog : null;
  const built = useMemo(() => catalog ? buildConfig(catalog, gender, selection) : null, [catalog, gender, selection]);
  const config = built ?? saved;

  // Persiste e publica a cada mudança real de aparência (não antes do catálogo carregar).
  useEffect(() => { if (built) avatar.set(built); }, [built, avatar]);
  useAvatarPreview(previewRef, catalog !== null, config, animation);

  function changeGender(next: GenderKey) {
    if (!catalog || next === gender) return;
    setGender(next);
    setSelection(previous => reconcileSelection(catalog, next, previous.options, animation));
  }

  function pick(layer: string, optionId: string) {
    if (catalog) setSelection(previous => selectOption(catalog, gender, previous, layer, optionId, animation));
  }

  function step(layer: string, delta: number) {
    if (!catalog) return;
    const options = catalog.getGender(gender).getPart(layer as BodyPartKey).getAll();
    if (options.length <= 1) return;
    const index = options.findIndex(o => o.id === selection.options[layer]);
    pick(layer, options[(index + delta + options.length) % options.length]!.id);
  }

  function toggleWalk() {
    if (!catalog) return;
    const next = walking ? 'idle' : 'walk';
    setWalking(!walking);
    setSelection(previous => withAnimation(catalog, gender, previous, next));
  }

  async function enter() {
    if (!name.trim() || joining) return;
    setJoining(true);
    setError(null);
    try {
      await session.joinGame(buildJoinRequest(name, config));
      await avatar.sync();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível entrar na sala. Verifique a conexão com o servidor.');
    } finally {
      setJoining(false);
    }
  }

  const shownError = error ?? sessionError;

  return (
    <div className="login-screen">
      <div className="creator-container">
        <h2>CRIE SEU PERSONAGEM</h2>

        {state.status === 'loading' && (
          <div className="loading-state"><div className="spinner" /><p>Carregando opções de customização...</p></div>
        )}
        {state.status === 'error' && (
          <div className="error-state">
            <p>⚠️ Não foi possível carregar o catálogo de personagens.</p>
            <button type="button" className="btn-retry" onClick={load}>Tentar Novamente</button>
          </div>
        )}

        {catalog && (
          <div className="creator-body">
            <aside className="preview-panel">
              <div className="preview-box">
                <div ref={previewRef} className="phaser-canvas" />
                <div className="preview-actions">
                  <button type="button" className="btn-secondary" onClick={toggleWalk}>{walking ? '🧍 Parar' : '🚶 Caminhar'}</button>
                  <button type="button" className="btn-secondary" title="Sortear aparência"
                    onClick={() => setSelection(previous => randomize(catalog, gender, previous, animation))}>🎲 Aleatório</button>
                </div>
              </div>

              <div className="enter-section">
                <label className="field-label" htmlFor="player-name">Nome do personagem</label>
                <input id="player-name" type="text" value={name} placeholder="Ex.: Aventureiro" maxLength={12} autoComplete="off"
                  onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void enter(); }} />
                {shownError && <div className="enter-error"><p role="alert">⚠️ {shownError}</p></div>}
                <button type="button" className="btn-start" disabled={!name.trim() || joining} onClick={() => void enter()}>
                  {joining ? 'Entrando...' : 'ENTRAR NA SALA 🚪'}
                </button>
              </div>
            </aside>

            <section className="customizer-controls">
              <div className="gender-row">
                <span className="layer-title">Gênero</span>
                <div className="gender-toggle" role="group" aria-label="Gênero">
                  {catalog.getAvailableGenders().map(g => (
                    <button type="button" key={g} className={gender === g ? 'active' : ''} aria-pressed={gender === g} onClick={() => changeGender(g)}>
                      {g === 'female' ? '👩 Feminino' : '👨 Masculino'}
                    </button>
                  ))}
                </div>
              </div>

              {configurableLayers(catalog, gender).map(layer => {
                const options = catalog.getGender(gender).getPart(layer).getAll();
                const current = options.findIndex(o => o.id === selection.options[layer]);
                return (
                  <div className="layer-item" key={layer}>
                    <div className="layer-header">
                      <div className="layer-name">
                        <span className="layer-title">{formatLayerName(layer)}</span>
                        <span className="selected-label">{options[current]?.label ?? 'Nenhum'}</span>
                      </div>
                      {options.length > 1 && (
                        <div className="stepper">
                          <button type="button" className="btn-arrow" aria-label="Opção anterior" onClick={() => step(layer, -1)}>◀</button>
                          <span className="stepper-counter">{current + 1}/{options.length}</span>
                          <button type="button" className="btn-arrow" aria-label="Próxima opção" onClick={() => step(layer, 1)}>▶</button>
                        </div>
                      )}
                    </div>
                    {options.length > 1 && (
                      <div className="option-buttons-container">
                        {options.map(option => (
                          <button type="button" key={option.id} className={`btn-option ${selection.options[layer] === option.id ? 'active' : ''}`}
                            aria-pressed={selection.options[layer] === option.id} onClick={() => pick(layer, option.id)}>
                            {option.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
