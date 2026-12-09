import { BodyPartKey, GenderKey, RawCharacterCatalog } from './character-catalog.raw';
import {
  BodyPartCollection,
  CharacterAsset,
  CharacterCatalog,
  GenderCatalog
} from './character-catalog.models';

/**
 * Interface para a fábrica de catálogos de personagens.
 * Padrão Abstract Factory / Factory Method.
 */
export interface ICatalogFactory {
  createCatalog(rawData: RawCharacterCatalog): CharacterCatalog;
}

/**
 * Fábrica responsável por deserializar a estrutura JSON bruta e construir
 * a árvore hierárquica completa de objetos de domínio tipados.
 */
export class CharacterCatalogFactory implements ICatalogFactory {
  public createCatalog(rawData: RawCharacterCatalog): CharacterCatalog {
    const catalog = new CharacterCatalog();

    if (!rawData || typeof rawData !== 'object') {
      return catalog;
    }

    for (const [genderStr, partsObj] of Object.entries(rawData)) {
      if (!partsObj || typeof partsObj !== 'object') continue;

      const genderKey = genderStr as GenderKey;
      const genderCatalog = new GenderCatalog(genderKey);

      for (const [partStr, rawItems] of Object.entries(partsObj)) {
        const partKey = partStr as BodyPartKey;
        const collection = new BodyPartCollection(partKey);

        if (Array.isArray(rawItems)) {
          for (const item of rawItems) {
            if (!item || !item.id) continue;

            const paths = item.paths || (item.path ? { idle: item.path, walk: item.path, run: item.path } : {});
            const defaultPath = item.path || paths.idle || paths.walk || paths.run || '';

            const asset = new CharacterAsset(
              item.id,
              item.label || item.id,
              item.file || '',
              paths,
              defaultPath,
              item.subtype ?? null,
              item.subtypeLabel ?? null
            );

            collection.add(asset);
          }
        }

        genderCatalog.registerPart(partKey, collection);
      }

      catalog.registerGender(genderKey, genderCatalog);
    }

    return catalog;
  }
}
