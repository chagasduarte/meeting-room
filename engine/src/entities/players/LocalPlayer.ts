import { BasePlayer } from "./BasePlayer";

export class LocalPlayer extends BasePlayer {

    constructor(
        scene: Phaser.Scene,
        x: number,
        y: number,
        heroKey: string,
        public override name: string
    ) {
        super(scene, x, y, `${heroKey}_idle`);

        this.heroKey = heroKey;
    }
}