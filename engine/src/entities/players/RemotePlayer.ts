import { BasePlayer } from "./BasePlayer";
import { Interpolatable } from "../../interface/Interpolateble";

export class RemotePlayer extends BasePlayer implements Interpolatable {

    constructor(
        scene: Phaser.Scene,
        x: number,
        y: number,
        heroKey: string,
        public override name: string
    ) {
        super(scene, x, y, `${heroKey}_idle`);
        this.heroKey = heroKey;
        this.setVisible(false).setActive(false);
    }
}