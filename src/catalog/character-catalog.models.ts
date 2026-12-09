import { AnimationState, BodyPartKey, GenderKey, RawAssetPaths } from './character-catalog.raw';
import { IPathResolutionStrategy, StatePathStrategy } from './path-resolution.strategy';

/**
 * Interface que representa o contrato de um asset de personagem.
 */
export interface ICharacterAsset {
  readonly id: string;
  readonly label: string;
  readonly file: string;
  readonly subtype: string | null;
  readonly subtypeLabel: string | null;
  readonly defaultPath: string;
  readonly paths: RawAssetPaths;

  hasSubtype(): boolean;
  isSubtype(subtype: string): boolean;
  getPath(state: AnimationState): string;
  resolvePath(strategy: IPathResolutionStrategy): string;
  isNull(): boolean;
}

/**
 * Representa um asset de customização individual de personagem (ex: calça, cabelo, sapato).
 */
export class CharacterAsset implements ICharacterAsset {
  readonly #id: string;
  readonly #label: string;
  readonly #file: string;
  readonly #subtype: string | null;
  readonly #subtypeLabel: string | null;
  readonly #defaultPath: string;
  readonly #paths: RawAssetPaths;

  constructor(
    id: string,
    label: string,
    file: string,
    paths: RawAssetPaths = {},
    defaultPath?: string,
    subtype: string | null = null,
    subtypeLabel: string | null = null
  ) {
    this.#id = id;
    this.#label = label;
    this.#file = file;
    this.#paths = { ...paths };
    this.#defaultPath = defaultPath ?? (paths.idle || paths.walk || paths.run || '');
    this.#subtype = subtype;
    this.#subtypeLabel = subtypeLabel;
  }

  get id(): string {
    return this.#id;
  }

  get label(): string {
    return this.#label;
  }

  get file(): string {
    return this.#file;
  }

  get subtype(): string | null {
    return this.#subtype;
  }

  get subtypeLabel(): string | null {
    return this.#subtypeLabel;
  }

  get defaultPath(): string {
    return this.#defaultPath;
  }

  get paths(): RawAssetPaths {
    return { ...this.#paths };
  }

  public hasSubtype(): boolean {
    return Boolean(this.#subtype && this.#subtype.trim().length > 0);
  }

  public isSubtype(subtype: string): boolean {
    return this.#subtype === subtype;
  }

  public getPath(state: AnimationState): string {
    return this.resolvePath(new StatePathStrategy(state));
  }

  public resolvePath(strategy: IPathResolutionStrategy): string {
    return strategy.resolve(this.#paths, this.#defaultPath);
  }

  public isNull(): boolean {
    return false;
  }
}

/**
 * Implementação do padrão Null Object para assets de personagem.
 * Evita exceções por null/undefined quando uma opção não for selecionada ou encontrada.
 */
export class NullCharacterAsset implements ICharacterAsset {
  public static readonly INSTANCE = new NullCharacterAsset();

  get id(): string {
    return '';
  }

  get label(): string {
    return '';
  }

  get file(): string {
    return '';
  }

  get subtype(): string | null {
    return null;
  }

  get subtypeLabel(): string | null {
    return null;
  }

  get defaultPath(): string {
    return '';
  }

  get paths(): RawAssetPaths {
    return {};
  }

  public hasSubtype(): boolean {
    return false;
  }

  public isSubtype(_subtype: string): boolean {
    return false;
  }

  public getPath(_state: AnimationState): string {
    return '';
  }

  public resolvePath(_strategy: IPathResolutionStrategy): string {
    return '';
  }

  public isNull(): boolean {
    return true;
  }
}

/**
 * Coleção encapsulada de itens pertencentes a uma parte do corpo.
 * Implementa Iterable<ICharacterAsset> para permitir iteração nativa (for...of).
 */
export class BodyPartCollection implements Iterable<ICharacterAsset> {
  readonly #partKey: BodyPartKey | string;
  readonly #items: ICharacterAsset[];
  readonly #itemMap: Map<string, ICharacterAsset>;

  constructor(partKey: BodyPartKey | string, items: ICharacterAsset[] = []) {
    this.#partKey = partKey;
    this.#items = [...items];
    this.#itemMap = new Map();
    for (const item of this.#items) {
      this.#itemMap.set(item.id, item);
    }
  }

  get partKey(): string {
    return this.#partKey;
  }

  get count(): number {
    return this.#items.length;
  }

  public [Symbol.iterator](): Iterator<ICharacterAsset> {
    return this.#items[Symbol.iterator]();
  }

  public add(item: ICharacterAsset): void {
    this.#items.push(item);
    this.#itemMap.set(item.id, item);
  }

  public getAll(): ICharacterAsset[] {
    return [...this.#items];
  }

  public getById(id: string): ICharacterAsset {
    return this.#itemMap.get(id) ?? NullCharacterAsset.INSTANCE;
  }

  public filterBySubtype(subtype: string): ICharacterAsset[] {
    return this.#items.filter(item => item.isSubtype(subtype));
  }

  public getAvailableSubtypes(): string[] {
    const subtypes = new Set<string>();
    for (const item of this.#items) {
      if (item.subtype) {
        subtypes.add(item.subtype);
      }
    }
    return Array.from(subtypes).sort();
  }
}

/**
 * Catálogo contendo as partes do corpo para um gênero específico ('female' ou 'male').
 */
export class GenderCatalog {
  readonly #gender: GenderKey | string;
  readonly #parts: Map<string, BodyPartCollection> = new Map();

  constructor(gender: GenderKey | string) {
    this.#gender = gender;
  }

  get gender(): string {
    return this.#gender;
  }

  public registerPart(partKey: BodyPartKey | string, collection: BodyPartCollection): void {
    this.#parts.set(partKey, collection);
  }

  public getPart(partKey: BodyPartKey | string): BodyPartCollection {
    const direct = this.#parts.get(partKey);
    if (direct) {
      return direct;
    }

    // Suporte a compatibilidade de aliases entre 'feet' e 'shoes'
    if (partKey === 'shoes' && this.#parts.has('feet')) {
      return this.#parts.get('feet')!;
    }
    if (partKey === 'feet' && this.#parts.has('shoes')) {
      return this.#parts.get('shoes')!;
    }

    return new BodyPartCollection(partKey);
  }

  public getAllParts(): BodyPartCollection[] {
    return Array.from(this.#parts.values());
  }

  public getAvailablePartKeys(): string[] {
    return Array.from(this.#parts.keys());
  }
}

/**
 * Raiz do catálogo de customização de personagens.
 * Gerencia catálogos segmentados por gênero.
 */
export class CharacterCatalog {
  readonly #genders: Map<string, GenderCatalog> = new Map();

  public registerGender(gender: GenderKey | string, catalog: GenderCatalog): void {
    this.#genders.set(gender, catalog);
  }

  public getGender(gender: GenderKey | string): GenderCatalog {
    const existing = this.#genders.get(gender);
    if (existing) {
      return existing;
    }
    return new GenderCatalog(gender);
  }

  public getAvailableGenders(): GenderKey[] {
    return Array.from(this.#genders.keys()) as GenderKey[];
  }
}
