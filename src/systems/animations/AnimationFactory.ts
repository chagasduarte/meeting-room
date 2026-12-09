export interface AnimationFactory {
    supports(heroKey: string): boolean;
    create(scene: Phaser.Scene, heroKey: string): void;
}