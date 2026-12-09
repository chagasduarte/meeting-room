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
