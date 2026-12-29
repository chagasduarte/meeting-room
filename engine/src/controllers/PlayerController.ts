import * as Phaser from 'phaser';
import { LocalPlayer } from '../entities/players/LocalPlayer';
import { PlayerMovementSystem } from '../systems/movement/PlayerMovementSystem';
import { CombatSystem } from '../systems/combat/CombatSystem';
import { NetworkManager } from '../systems/network/NetworkSystem';
import { PlayerRepository } from '../repository/PlayerRepository';

export class PlayerController {
    private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
    private wasd?: Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>;
    private attackKey?: Phaser.Input.Keyboard.Key;
    private movementSystem = new PlayerMovementSystem();
    private combatSystem: CombatSystem;
    private lastUpdate = -Infinity;
    private wasMoving = false;
    private lastAnimation = '';
    private disposed = false;
    /** Direção vinda de controles de toque (-1..1 por eixo); soma-se ao teclado. */
    private virtualDirection = { x: 0, y: 0 };
    private virtualAttack = false;

    constructor(
        private scene: Phaser.Scene,
        private player: LocalPlayer,
        private networkManager: NetworkManager,
        playerRepository: PlayerRepository
    ) {
        this.cursors = scene.input.keyboard?.createCursorKeys();
        this.wasd = scene.input.keyboard?.addKeys('W,A,S,D', false) as typeof this.wasd;
        this.attackKey = scene.input.keyboard?.addKey('X');
        this.combatSystem = new CombatSystem(networkManager, playerRepository);
    }

    update(): void {
        if (this.disposed || !this.cursors || !this.wasd || !this.attackKey) return;
        const enabled = this.scene.input.keyboard?.enabled !== false;
        const direction = new Phaser.Math.Vector2(0, 0);
        if (enabled) {
            // Setas e WASD funcionam juntas.
            const { cursors, wasd } = this;
            if (cursors.left.isDown || wasd.A.isDown) direction.x = -1;
            else if (cursors.right.isDown || wasd.D.isDown) direction.x = 1;
            if (cursors.up.isDown || wasd.W.isDown) direction.y = -1;
            else if (cursors.down.isDown || wasd.S.isDown) direction.y = 1;
        }
        // Controles de toque: só valem onde o teclado não decidiu o eixo.
        const virtual = this.virtualDirection;
        if (direction.x === 0 && virtual.x !== 0) direction.x = Math.sign(virtual.x);
        if (direction.y === 0 && virtual.y !== 0) direction.y = Math.sign(virtual.y);

        this.movementSystem.move(this.player, direction, 200);
        const touchAttack = this.virtualAttack;
        this.virtualAttack = false;
        if ((enabled && Phaser.Input.Keyboard.JustDown(this.attackKey)) || touchAttack) this.combatSystem.attack(this.player);

        const body = this.player.body as Phaser.Physics.Arcade.Body;
        const isMoving = body.velocity.lengthSq() > 0;
        const animation = this.player.anims.currentAnim?.key || '';
        const now = this.scene.time.now;
        if ((isMoving && now - this.lastUpdate >= 50) || isMoving !== this.wasMoving || animation !== this.lastAnimation) {
            this.networkManager.sendUpdate(this.player.x, this.player.y, animation, this.player.lastDirection);
            this.lastUpdate = now;
            this.lastAnimation = animation;
        }
        this.wasMoving = isMoving;
    }

    setVirtualInput(x: number, y: number): void {
        this.virtualDirection = { x, y };
    }

    triggerAttack(): void {
        this.virtualAttack = true;
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        const keyboard = this.scene.input?.keyboard;
        if (this.cursors) {
            for (const key of Object.values(this.cursors)) keyboard?.removeKey(key, true);
        }
        if (this.wasd) {
            for (const key of Object.values(this.wasd)) keyboard?.removeKey(key, true);
        }
        if (this.attackKey) keyboard?.removeKey(this.attackKey, true);
        this.cursors = undefined;
        this.wasd = undefined;
        this.attackKey = undefined;
    }
}
