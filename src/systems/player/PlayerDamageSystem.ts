import { BasePlayer } from "../../entities/players/BasePlayer";

export class PlayerDamageSystem {

    static applyDamage(
        player: BasePlayer,
        damage: number,
        currentHp: number
    ) {
        player.takeDamage(damage, currentHp);
    }
}
