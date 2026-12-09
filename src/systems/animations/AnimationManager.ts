import { AnimationFactory } from "./AnimationFactory";
import { HeroiAnimation } from "./heroi.animation";
import { OrcAnimation } from "./orc.animation";

export class AnimationManager {

    private factories: AnimationFactory[] = [];

    constructor(private scene: Phaser.Scene) {

        this.factories = [
            new OrcAnimation(),
            new HeroiAnimation()
        ];
    }

    public createForHero(heroKey: string) {

        if (this.scene.anims.exists(`${heroKey}_walk_down`)) {
            return;
        }

        console.log("create animations for", heroKey);

        const factory = this.factories.find(f =>
            f.supports(heroKey)
        );

        if (!factory) {
            console.warn(`No animation factory for ${heroKey}`);
            return;
        }

        factory.create(this.scene, heroKey);
    }
}