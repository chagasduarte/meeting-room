import type { CharacterCustomization } from '../contracts/network';

/** Porta do catálogo de personagens. Substitui o CharacterCatalogService estático. */
export interface CharacterCatalog {
  ensureLoaded(): Promise<void>;
  resolveCustomization(raw: unknown): CharacterCustomization | null;
  /** Config de avatar bruta persistida do usuário local (o front decide onde guarda), ou null. */
  getSavedAvatarConfig(): unknown | null;
}
