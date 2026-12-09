import { AnimationState, RawAssetPaths } from './character-catalog.raw';

/**
 * Interface que define a estratégia de resolução de caminhos de assets.
 * Padrão Strategy.
 */
export interface IPathResolutionStrategy {
  resolve(paths: RawAssetPaths, fallback: string): string;
}

/**
 * Estratégia concreta que resolve o caminho da textura com base
 * no estado atual de animação ('idle', 'walk', 'run').
 */
export class StatePathStrategy implements IPathResolutionStrategy {
  constructor(private readonly state: AnimationState) {}

  public resolve(paths: RawAssetPaths, fallback: string): string {
    if (!paths) {
      return fallback;
    }
    return paths[this.state] || paths['idle'] || fallback;
  }

  public getState(): AnimationState {
    return this.state;
  }
}
