import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { CharacterCatalogFactory } from '../src/catalog/character-catalog.factory';
import { CharacterCatalogProvider } from '../src/catalog/CharacterCatalogProvider';
import { AvatarStore, AVATAR_STORAGE_KEY } from '../src/avatar/AvatarStore';
import { Store } from '../src/lib/store';
import {
  buildConfig, buildJoinRequest, configurableLayers, randomize, reconcileSelection, selectOption, withAnimation,
} from '../src/avatar/avatarModel';

const raw = JSON.parse(readFileSync(new URL('../public/assets/character-catalog.json', import.meta.url), 'utf8'));
const catalog = new CharacterCatalogFactory().createCatalog(raw);

describe('avatarModel', () => {
  it('escolhe o primeiro item de cada camada quando não há seleção', () => {
    const { options, paths } = reconcileSelection(catalog, 'male', {}, 'idle');
    expect(options['base']).toBe('light');
    expect(options['hair']).toBeTruthy();
    expect(paths['hair']).toContain('/idle/');
  });

  it('mantém a escolha atual e descarta camadas que não existem no gênero', () => {
    const male = reconcileSelection(catalog, 'male', {}, 'idle');
    const hair = catalog.getGender('male').getPart('hair').getAll()[3]!.id;
    const kept = reconcileSelection(catalog, 'male', { ...male.options, hair, inexistente: 'x' }, 'idle');
    expect(kept.options['hair']).toBe(hair);
    expect(kept.options['inexistente']).toBeUndefined();
  });

  it('as camadas escondidas não são configuráveis', () => {
    const layers = configurableLayers(catalog, 'male');
    expect(layers).toContain('hair');
    expect(layers).not.toContain('base');
    expect(layers).not.toContain('head');
  });

  it('troca de opção e de animação atualizando os caminhos', () => {
    let selection = reconcileSelection(catalog, 'male', {}, 'idle');
    const torso = catalog.getGender('male').getPart('torso').getAll()[2]!;
    selection = selectOption(catalog, 'male', selection, 'torso', torso.id, 'idle');
    expect(selection.options['torso']).toBe(torso.id);
    const walking = withAnimation(catalog, 'male', selection, 'walk');
    expect(walking.options).toEqual(selection.options);
    expect(walking.paths['torso']).toBe(torso.getPath('walk'));
  });

  it('ignora opção inexistente', () => {
    const selection = reconcileSelection(catalog, 'male', {}, 'idle');
    expect(selectOption(catalog, 'male', selection, 'hair', 'nao-existe', 'idle')).toBe(selection);
  });

  it('randomize só mexe nas camadas configuráveis e respeita o gerador', () => {
    const base = reconcileSelection(catalog, 'male', {}, 'idle');
    const out = randomize(catalog, 'male', base, 'idle', () => 0.999);
    const last = (layer: string) => catalog.getGender('male').getPart(layer as never).getAll().at(-1)!.id;
    expect(out.options['hair']).toBe(last('hair'));
    expect(out.options['base']).toBe(base.options['base']);
  });

  it('buildConfig e buildJoinRequest geram a customização completa que o motor consome', () => {
    const selection = reconcileSelection(catalog, 'female', {}, 'idle');
    const config = buildConfig(catalog, 'female', selection);
    expect(config.base).toBe('femalebase');
    expect(config.allLayerPaths!['hair']!.walk).toContain('/walk/');
    const join = buildJoinRequest('  Ana ', config);
    expect(join).toMatchObject({ heroKey: 'heroi1', folder: 'heroi/heroi1', name: 'Ana', gender: 'female', room: 'main' });
    expect(join.customization!.layerPaths).toEqual(config.layerPaths);
    // O servidor passa a receber ids reais do catálogo, não o "malebase" genérico.
    expect(join.appearance!['base']).toBe('light');
  });

  it('o resultado é aceito pelo resolveCustomization do catálogo', () => {
    const provider = new CharacterCatalogProvider('x');
    (provider as unknown as { catalog: unknown }).catalog = catalog;
    const config = buildConfig(catalog, 'male', reconcileSelection(catalog, 'male', {}, 'idle'));
    const resolved = provider.resolveCustomization(buildJoinRequest('A', config).customization);
    expect(resolved!.gender).toBe('male');
    expect(Object.keys(resolved!.layerPaths).length).toBeGreaterThan(3);
  });
});

describe('AvatarStore', () => {
  function setup(initial?: string) {
    const connectionState = new Store<'disconnected' | 'connected'>('disconnected');
    const media = { connectionState, setLocalMetadata: vi.fn(async () => {}) };
    const data = new Map<string, string>(initial ? [[AVATAR_STORAGE_KEY, initial]] : []);
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const store = new AvatarStore(media as never, storage);
    return { store, media, connectionState, data };
  }

  it('carrega do armazenamento, com padrão para campos ausentes', () => {
    const { store } = setup(JSON.stringify({ gender: 'female', hair: 'x' }));
    expect(store.config.get()).toMatchObject({ gender: 'female', hair: 'x', base: 'malebase' });
  });

  it('tolera armazenamento corrompido', () => {
    expect(setup('{nao-json').store.config.get().gender).toBe('male');
  });

  it('persiste e publica no LiveKit ao definir', () => {
    const { store, media, data } = setup();
    const next = { gender: 'female' as const, base: 'femalebase', hair: 'h', shirt: 's' };
    store.set(next);
    expect(JSON.parse(data.get(AVATAR_STORAGE_KEY)!)).toEqual(next);
    expect(media.setLocalMetadata).toHaveBeenCalledWith(JSON.stringify(next));
  });

  it('reenvia o avatar quando a mídia conecta', () => {
    const { store, media, connectionState } = setup();
    store.start();
    expect(media.setLocalMetadata).not.toHaveBeenCalled();
    connectionState.set('connected');
    expect(media.setLocalMetadata).toHaveBeenCalledTimes(1);
    store.stop();
    connectionState.set('disconnected'); connectionState.set('connected');
    expect(media.setLocalMetadata).toHaveBeenCalledTimes(1);
  });
});

import { changeType, colorKey, colorOptions, currentType, typeOptions } from '../src/avatar/avatarModel';

describe('tipo + cor', () => {
  it('lista os tipos do cabelo em português, na ordem do catálogo', () => {
    expect(typeOptions(catalog, 'male', 'hair').map(t => t.label)).toEqual(['Dreadlocks', 'Idol', 'Longo']);
    expect(typeOptions(catalog, 'male', 'feet').map(t => t.value)).toEqual(['boots', 'socks', 'shoes']);
  });

  it('extrai a cor do id do catálogo', () => {
    expect(colorKey({ id: 'dreadlocks_black', subtype: 'dreadlocks' })).toBe('black');
    expect(colorKey({ id: 'light', subtype: null })).toBe('light');
  });

  it('todas as cores do catálogo têm nome e amostra conhecidos', () => {
    for (const gender of ['male', 'female'] as const) {
      for (const layer of configurableLayers(catalog, gender)) {
        for (const type of typeOptions(catalog, gender, layer)) {
          for (const color of colorOptions(catalog, gender, layer, type.value)) expect(color.hex, `${gender}/${layer}/${color.id}`).not.toBeNull();
        }
      }
    }
  });

  it('cada cor pertence ao tipo e cobre todas as opções da camada', () => {
    const all = catalog.getGender('male').getPart('hair').getAll().length;
    const total = typeOptions(catalog, 'male', 'hair').reduce((n, t) => n + colorOptions(catalog, 'male', 'hair', t.value).length, 0);
    expect(total).toBe(all);
  });

  it('trocar o tipo mantém a cor quando existe no novo tipo', () => {
    let selection = reconcileSelection(catalog, 'male', {}, 'idle');
    selection = selectOption(catalog, 'male', selection, 'hair', 'dreadlocks_blue', 'idle');
    const next = changeType(catalog, 'male', selection, 'hair', 'idol', 'idle');
    expect(next.options['hair']).toBe('idol_blue');
    expect(currentType(catalog, 'male', 'hair', next.options['hair'])).toBe('idol');
    expect(next.paths['hair']).toContain('idol');
  });

  it('trocar o tipo cai na primeira cor quando a cor não existe lá', () => {
    let selection = reconcileSelection(catalog, 'female', {}, 'idle');
    // "navy" não existe em todos os tipos de cabelo; procura um par sem cor em comum
    const colorsOf = (t: string) => colorOptions(catalog, 'female', 'hair', t).map(c => c.color);
    const types = typeOptions(catalog, 'female', 'hair').map(t => t.value);
    const from = types.find(a => types.some(b => colorsOf(a).some(c => !colorsOf(b).includes(c))))!;
    const to = types.find(b => colorsOf(from).some(c => !colorsOf(b).includes(c)))!;
    const lonely = colorsOf(from).find(c => !colorsOf(to).includes(c))!;
    selection = selectOption(catalog, 'female', selection, 'hair', `${from}_${lonely}`, 'idle');
    const next = changeType(catalog, 'female', selection, 'hair', to, 'idle');
    expect(next.options['hair']).toBe(colorOptions(catalog, 'female', 'hair', to)[0]!.id);
  });
});
