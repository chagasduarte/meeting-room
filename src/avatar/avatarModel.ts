import type { AvatarConfig, JoinRequest } from 'meeting-room-engine';
import type { AnimationState, BodyPartKey, CharacterCatalog, GenderKey } from '../catalog';

/** Camadas que o usuário não escolhe na tela (ficam com o valor padrão do catálogo). */
export const HIDDEN_LAYERS: readonly string[] = ['base', 'head', 'eyes'];

export const LAYER_NAMES: Record<string, string> = {
  hair: 'Cabelo',
  torso: 'Tronco / Roupa',
  legs: 'Pernas / Calça',
  feet: 'Sapatos / Pés',
  shoes: 'Sapatos / Pés',
};

export function formatLayerName(layer: string): string {
  return LAYER_NAMES[layer] ?? layer.charAt(0).toUpperCase() + layer.slice(1);
}

export interface Selection {
  options: Record<string, string>;
  paths: Record<string, string>;
}

export function availableLayers(catalog: CharacterCatalog, gender: GenderKey): BodyPartKey[] {
  return catalog.getGender(gender).getAvailablePartKeys() as BodyPartKey[];
}

export function configurableLayers(catalog: CharacterCatalog, gender: GenderKey): BodyPartKey[] {
  return availableLayers(catalog, gender).filter(layer => !HIDDEN_LAYERS.includes(layer));
}

/**
 * Mantém a escolha atual de cada camada quando ela existe no gênero; senão cai no primeiro item.
 * Descarta sobras de outro gênero.
 */
export function reconcileSelection(
  catalog: CharacterCatalog, gender: GenderKey, previous: Record<string, string>, animation: AnimationState,
): Selection {
  const genderCatalog = catalog.getGender(gender);
  const options: Record<string, string> = {};
  const paths: Record<string, string> = {};
  for (const layer of availableLayers(catalog, gender)) {
    const part = genderCatalog.getPart(layer);
    const current = part.getById(previous[layer] ?? '');
    const asset = !current.isNull() ? current : part.count > 0 ? part.getAll()[0] : undefined;
    if (!asset) continue;
    options[layer] = asset.id;
    paths[layer] = asset.getPath(animation);
  }
  return { options, paths };
}

export function selectOption(
  catalog: CharacterCatalog, gender: GenderKey, selection: Selection, layer: string, optionId: string, animation: AnimationState,
): Selection {
  const asset = catalog.getGender(gender).getPart(layer as BodyPartKey).getById(optionId);
  if (asset.isNull()) return selection;
  return {
    options: { ...selection.options, [layer]: asset.id },
    paths: { ...selection.paths, [layer]: asset.getPath(animation) },
  };
}

/** Recalcula os caminhos de cada camada para outra animação, mantendo as opções. */
export function withAnimation(catalog: CharacterCatalog, gender: GenderKey, selection: Selection, animation: AnimationState): Selection {
  const genderCatalog = catalog.getGender(gender);
  const paths = { ...selection.paths };
  for (const layer of availableLayers(catalog, gender)) {
    const asset = genderCatalog.getPart(layer).getById(selection.options[layer] ?? '');
    if (!asset.isNull()) paths[layer] = asset.getPath(animation);
  }
  return { options: selection.options, paths };
}

export function randomize(
  catalog: CharacterCatalog, gender: GenderKey, selection: Selection, animation: AnimationState, random: () => number = Math.random,
): Selection {
  let next = selection;
  for (const layer of configurableLayers(catalog, gender)) {
    const all = catalog.getGender(gender).getPart(layer).getAll();
    const pick = all[Math.floor(random() * all.length)];
    if (pick) next = selectOption(catalog, gender, next, layer, pick.id, animation);
  }
  return next;
}

export function buildConfig(catalog: CharacterCatalog, gender: GenderKey, selection: Selection): AvatarConfig {
  const genderCatalog = catalog.getGender(gender);
  const allLayerPaths: NonNullable<AvatarConfig['allLayerPaths']> = {};
  for (const layer of availableLayers(catalog, gender)) {
    const asset = genderCatalog.getPart(layer).getById(selection.options[layer] ?? '');
    if (!asset.isNull()) allLayerPaths[layer] = { idle: asset.getPath('idle'), walk: asset.getPath('walk'), run: asset.getPath('run') };
  }
  return {
    gender: gender as 'male' | 'female',
    base: gender === 'female' ? 'femalebase' : 'malebase',
    hair: selection.options['hair'] || 'none',
    shirt: selection.options['torso'] || 'none',
    layers: { ...selection.options },
    layerPaths: { ...selection.paths },
    allLayerPaths,
  };
}

/** Pedido de entrada com a customização completa; o herói base é fixo, como no Angular. */
export function buildJoinRequest(name: string, config: AvatarConfig): JoinRequest {
  const layers = config.layers ?? {};
  const gender = config.gender;
  return {
    heroKey: 'heroi1',
    folder: 'heroi/heroi1',
    name: name.trim(),
    room: 'main',
    x: 400,
    y: 300,
    gender,
    appearance: {
      base: layers['base'] || (gender === 'female' ? 'femalebase' : 'malebase'),
      head: layers['head'] || null,
      eyes: layers['eyes'] || null,
      hair: layers['hair'] || null,
      torso: layers['torso'] || null,
      legs: layers['legs'] || null,
      feet: layers['feet'] || layers['shoes'] || null,
      shoes: layers['shoes'] || layers['feet'] || null,
    },
    customization: {
      gender,
      layers: { ...layers },
      layerPaths: { ...config.layerPaths },
      allLayerPaths: { ...config.allLayerPaths },
    },
  };
}

// ---- Tipo + cor por camada ----

export interface TypeOption { value: string; label: string }
export interface ColorOption { id: string; color: string; label: string; hex: string | null }

const TYPE_LABELS: Record<string, string> = {
  dreadlocks: 'Dreadlocks', idol: 'Idol', long: 'Longo',
  shortsleeve: 'Manga curta', tshirt: 'Camiseta', shirts: 'Camisa', cardigan: 'Cardigã',
  pants: 'Calça', skirt: 'Saia',
  boots: 'Botas', socks: 'Meias', shoes: 'Sapatos',
};

const COLORS: Record<string, { label: string; hex: string }> = {
  black: { label: 'Preto', hex: '#1f2937' },
  white: { label: 'Branco', hex: '#f9fafb' },
  gray: { label: 'Cinza', hex: '#9ca3af' },
  bluegray: { label: 'Azul-acinzentado', hex: '#6b8aa6' },
  blonde: { label: 'Loiro', hex: '#e6c35c' },
  yellow: { label: 'Amarelo', hex: '#facc15' },
  orange: { label: 'Laranja', hex: '#f97316' },
  red: { label: 'Vermelho', hex: '#ef4444' },
  pink: { label: 'Rosa', hex: '#f472b6' },
  purple: { label: 'Roxo', hex: '#8b5cf6' },
  blue: { label: 'Azul', hex: '#3b82f6' },
  navy: { label: 'Azul-marinho', hex: '#1e3a8a' },
  sky: { label: 'Azul-claro', hex: '#7dd3fc' },
  teal: { label: 'Verde-água', hex: '#14b8a6' },
  green: { label: 'Verde', hex: '#22a05a' },
  brown: { label: 'Marrom', hex: '#8b5a2b' },
};

interface AssetLike { id: string; label: string; subtype: string | null; subtypeLabel: string | null }

/** O catálogo guarda a cor no fim do id ("dreadlocks_black" → "black"). */
export function colorKey(asset: Pick<AssetLike, 'id' | 'subtype'>): string {
  const prefix = asset.subtype ? `${asset.subtype}_` : '';
  return prefix && asset.id.startsWith(prefix) ? asset.id.slice(prefix.length) : asset.id;
}

export function typeLabel(subtype: string, catalogLabel?: string | null): string {
  return TYPE_LABELS[subtype] ?? catalogLabel ?? (subtype ? subtype.charAt(0).toUpperCase() + subtype.slice(1) : 'Padrão');
}

function assetsOf(catalog: CharacterCatalog, gender: GenderKey, layer: string): AssetLike[] {
  return catalog.getGender(gender).getPart(layer as BodyPartKey).getAll();
}

/** Tipos disponíveis na camada, na ordem do catálogo. Itens sem subtipo formam um tipo vazio (''). */
export function typeOptions(catalog: CharacterCatalog, gender: GenderKey, layer: string): TypeOption[] {
  const seen = new Map<string, TypeOption>();
  for (const asset of assetsOf(catalog, gender, layer)) {
    const value = asset.subtype ?? '';
    if (!seen.has(value)) seen.set(value, { value, label: typeLabel(value, asset.subtypeLabel) });
  }
  return [...seen.values()];
}

export function currentType(catalog: CharacterCatalog, gender: GenderKey, layer: string, selectedId: string | undefined): string {
  return assetsOf(catalog, gender, layer).find(a => a.id === selectedId)?.subtype ?? '';
}

export function colorOptions(catalog: CharacterCatalog, gender: GenderKey, layer: string, type: string): ColorOption[] {
  return assetsOf(catalog, gender, layer)
    .filter(asset => (asset.subtype ?? '') === type)
    .map(asset => {
      const color = colorKey(asset);
      const known = COLORS[color];
      return { id: asset.id, color, label: known?.label ?? asset.label, hex: known?.hex ?? null };
    });
}

/** Troca o tipo mantendo a cor atual quando o novo tipo a oferece; senão usa a primeira. */
export function changeType(
  catalog: CharacterCatalog, gender: GenderKey, selection: Selection, layer: string, type: string, animation: AnimationState,
): Selection {
  const current = assetsOf(catalog, gender, layer).find(a => a.id === selection.options[layer]);
  const candidates = colorOptions(catalog, gender, layer, type);
  const keep = current ? candidates.find(c => c.color === colorKey(current)) : undefined;
  const target = keep ?? candidates[0];
  return target ? selectOption(catalog, gender, selection, layer, target.id, animation) : selection;
}
