import * as Phaser from 'phaser';

import { LocalPlayer } from '../../entities/players/LocalPlayer';
import { PlayerState } from '../../entities/players/PlayerState';

export class PlayerMovementSystem {

    public move(
        player: LocalPlayer,
        direction: Phaser.Math.Vector2,
        speed: number
    ): void {

        const body =
            player.body as Phaser.Physics.Arcade.Body;

        // reseta velocidade
        body.setVelocity(0);
        if (player.currentState === PlayerState.ATTACKING) return;

        // horizontal
        if (direction.x < 0) {

            body.setVelocityX(-speed);

            player.lastDirection = 'left';

        }

        else if (direction.x > 0) {

            body.setVelocityX(speed);

            player.lastDirection = 'right';
        }

        // vertical
        if (direction.y < 0) {

            body.setVelocityY(-speed);

            player.lastDirection = 'up';
        }

        else if (direction.y > 0) {

            body.setVelocityY(speed);

            player.lastDirection = 'down';
        }

        // normaliza diagonal
        body.velocity.normalize()
            .scale(speed);

        this.updateAnimation(
            player,
            direction
        );
    }

    private updateAnimation(
        player: LocalPlayer,
        direction: Phaser.Math.Vector2
    ): void {
        if (player.currentState === PlayerState.ATTACKING) {
            return;
        }
        const isMoving =
            direction.length() > 0;

        // WALK
        if (isMoving) {
            player.currentState =
                PlayerState.WALKING;
            player.play(
                `${player.heroKey}_walk_${player.lastDirection}`,
                true
            );

            return;
        }
        player.currentState =
            PlayerState.IDLE;
        // IDLE
        player.play(
            `${player.heroKey}_idle_${player.lastDirection}`,
            true
        );
    }

}
