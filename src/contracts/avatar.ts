export interface AvatarConfig {
  gender: 'male' | 'female';
  base: string;
  hair: string;
  shirt: string;
  layers?: Record<string, string>;
  layerPaths?: Record<string, string>;
  allLayerPaths?: Record<string, { idle?: string; walk?: string; run?: string }>;
}
