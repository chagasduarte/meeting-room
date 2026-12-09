import * as Phaser from 'phaser';
import { LocalPlayer } from "../../entities/players/LocalPlayer";
import { BasePlayer } from "../../entities/players/BasePlayer";
import { PlayerRepository } from "../../repository/PlayerRepository";
import { NetworkManager } from "../network/NetworkSystem";

export class CombatSystem {

    private readonly ATTACK_RANGE = 100;

    constructor(
        private network: NetworkManager,
        private playerRepository: PlayerRepository,
    ) { }

    public attack(attacker: LocalPlayer): void {

        if (!attacker.startAttack()) return;

        const targets = this.getTargetsInRange(attacker);

        targets.forEach(target => {
            if (this.isValidHit(attacker, target)) {
                this.network.sendHit(
                    target.playerId,
                    15
                );
            }
        });
    }

    private getTargetsInRange(attacker: LocalPlayer) {

        return this.playerRepository.getAll().filter(player => {

            if (player.playerId === attacker.playerId) {
                return false;
            }

            const distance =
                Phaser.Math.Distance.Between(
                    attacker.x,
                    attacker.y,
                    player.x,
                    player.y
                );

            return distance <= this.ATTACK_RANGE;
        });
    }

    private isValidHit(
        attacker: LocalPlayer,
        target: BasePlayer
    ): boolean {

        switch (attacker.lastDirection) {

            case 'left':
                return target.x < attacker.x;

            case 'right':
                return target.x > attacker.x;

            case 'up':
                return target.y < attacker.y;

            case 'down':
                return target.y > attacker.y;

            default:
                return true;
        }
    }

}
