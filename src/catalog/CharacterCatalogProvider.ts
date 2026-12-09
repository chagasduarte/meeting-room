import type { CharacterCatalog, CharacterCustomization } from 'meeting-room-engine';
import { CharacterCatalogFactory } from './character-catalog.factory';
import type { CharacterCatalog as CatalogModel } from './character-catalog.models';

const AVATAR_STORAGE_KEY = 'user_avatar_config';

/** Carrega o catálogo de personagens e resolve customizações. Porta do CharacterCatalogService. */
export class CharacterCatalogProvider implements CharacterCatalog {
  private catalog: CatalogModel | null = null;
  private loading?: Promise<void>;

  constructor(private readonly url: string, private readonly storage?: Pick<Storage, 'getItem'>) {}

  /** Catálogo já carregado (para a UI de criação de avatar). */
  get loaded(): CatalogModel | null { return this.catalog; }

  ensureLoaded(): Promise<void> {
    if (this.catalog) return Promise.resolve();
    this.loading ??= fetch(this.url)
      .then(response => response.ok ? response.json() : Promise.reject(new Error(`Catálogo indisponível (${response.status}).`)))
      .then(raw => { this.catalog = new CharacterCatalogFactory().createCatalog(raw); })
      .catch(error => { this.loading = undefined; console.warn("Catálogo de personagens não carregado:", error); });
    return this.loading;
  }

  getSavedAvatarConfig(): unknown | null {
    try {
      const saved = this.storage?.getItem(AVATAR_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch { return null; }
  }

  /**
   * Valida e enriquece qualquer payload de customização (socket, LiveKit ou AvatarConfig legado),
   * resolvendo layerPaths e allLayerPaths (idle/walk/run) pelo catálogo carregado.
   */
  resolveCustomization(raw: unknown): CharacterCustomization | null {
    if (!raw || typeof raw !== 'object') return null;
    const data = raw as Record<string, any>;

    const gender: 'male' | 'female' = data['gender'] === 'female' ? 'female' : 'male';
    const layers: Record<string, string> = {};

    if (data['appearance'] && typeof data['appearance'] === 'object') {
      for (const [part, optionId] of Object.entries(data['appearance'])) {
        if (typeof optionId === 'string' && optionId.trim() && optionId !== 'none' && optionId !== 'null') layers[part] = optionId.trim();
      }
    }
    if (data['layers'] && typeof data['layers'] === 'object') Object.assign(layers, data['layers']);
    if (data['base'] && !layers['base']) layers['base'] = data['base'];
    if (data['hair'] && !layers['hair']) layers['hair'] = data['hair'];
    if (data['shirt'] && !layers['torso']) layers['torso'] = data['shirt'];
    if (data['pants'] && !layers['legs']) layers['legs'] = data['pants'];
    if (data['shoes'] && !layers['feet']) layers['feet'] = data['shoes'];
    if (!layers['base']) layers['base'] = gender === 'female' ? 'femalebase' : 'malebase';

    const layerPaths: Record<string, string> = { ...(data['layerPaths'] || {}) };
    const allLayerPaths: Record<string, { idle?: string; walk?: string; run?: string }> = {};
    if (data['allLayerPaths'] && typeof data['allLayerPaths'] === 'object') {
      for (const [key, paths] of Object.entries(data['allLayerPaths'])) {
        if (paths && typeof paths === 'object') allLayerPaths[key] = { ...(paths as object) };
      }
    }

    const genderCatalog = this.catalog ? this.catalog.getGender(gender) : null;
    for (const [part, optionId] of Object.entries(layers)) {
      if (!optionId || optionId === 'none') continue;

      if (genderCatalog) {
        const asset = genderCatalog.getPart(part).getById(optionId);
        if (!asset.isNull()) {
          const idle = asset.getPath('idle') || asset.defaultPath;
          const walk = asset.getPath('walk') || idle;
          const run = asset.getPath('run') || walk;
          if (!layerPaths[part]) layerPaths[part] = idle;
          if (!allLayerPaths[part]) allLayerPaths[part] = { idle, walk, run };
          else {
            allLayerPaths[part].idle = allLayerPaths[part].idle || idle;
            allLayerPaths[part].walk = allLayerPaths[part].walk || walk;
            allLayerPaths[part].run = allLayerPaths[part].run || run;
          }
          continue;
        }
      }

      const existingPath = layerPaths[part];
      if (existingPath && !allLayerPaths[part]) {
        let idle = existingPath;
        let walk = existingPath;
        if (existingPath.includes('/walk/')) idle = existingPath.replace('/walk/', '/idle/');
        else if (existingPath.includes('/idle/')) walk = existingPath.replace('/idle/', '/walk/');
        allLayerPaths[part] = { idle, walk, run: walk };
      }
    }

    return { gender, layers, layerPaths, allLayerPaths };
  }
}
