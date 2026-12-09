export type GenderKey = 'female' | 'male';
export type AnimationState = 'idle' | 'walk' | 'run';
export type BodyPartKey = 'base' | 'head' | 'eyes' | 'hair' | 'torso' | 'legs' | 'feet' | 'shoes';

export interface RawAssetPaths {
  idle?: string;
  walk?: string;
  run?: string;
  [state: string]: string | undefined;
}

export interface RawAssetItem {
  id: string;
  label: string;
  file: string;
  subtype?: string | null;
  subtypeLabel?: string | null;
  path?: string;
  paths?: RawAssetPaths;
}

export interface RawGenderCatalog {
  [bodyPart: string]: RawAssetItem[];
}

export interface RawCharacterCatalog {
  [gender: string]: RawGenderCatalog;
}
