import type * as Phaser from 'phaser';

export type PortalObject = Phaser.GameObjects.TileSprite & { targetMap: string };

/** Groups belong to the scene session; each map owns the objects inside them. */
export class WorldSystem {
    public walls!: Phaser.Physics.Arcade.StaticGroup;
    public portals!: Phaser.Physics.Arcade.StaticGroup;
    public otherPlayers!: Phaser.Physics.Arcade.Group;

    private wallCollider?: Phaser.Physics.Arcade.Collider;
    private portalOverlap?: Phaser.Physics.Arcade.Collider;
    private player?: Phaser.Physics.Arcade.Sprite;
    private enteredPortal?: PortalObject;
    private initialized = false;

    constructor(private scene: Phaser.Scene) { }

    init(): void {
        if (this.initialized) return;
        this.initialized = true;
        this.otherPlayers = this.scene.physics.add.group();
        this.walls = this.scene.physics.add.staticGroup();
        this.portals = this.scene.physics.add.staticGroup();
        this.scene.events.on('update', this.checkPortalExit);
    }

    private checkPortalExit = (): void => {
        if (this.enteredPortal && this.player &&
            (!this.enteredPortal.active || !this.scene.physics.overlap(this.player, this.enteredPortal))) {
            this.enteredPortal = undefined;
        }
    };

    setupCollisions(player: Phaser.Physics.Arcade.Sprite, onPortal: (portal: PortalObject) => void): void {
        this.clearCollisions();
        this.player = player;
        this.wallCollider = this.scene.physics.add.collider(player, this.walls);
        this.portalOverlap = this.scene.physics.add.overlap(player, this.portals, (_, object) => {
            const portal = object as PortalObject;
            // Retry a failed transition only after the player leaves and re-enters its portal.
            if (this.enteredPortal === portal) return;
            this.enteredPortal = portal;
            onPortal(portal);
        });
    }

    clearCollisions(): void {
        this.wallCollider?.destroy();
        this.portalOverlap?.destroy();
        this.wallCollider = undefined;
        this.portalOverlap = undefined;
        this.player = undefined;
        this.enteredPortal = undefined;
    }

    dispose(): void {
        this.clearCollisions();
        this.scene.events.off('update', this.checkPortalExit);
        if (!this.initialized) return;
        this.initialized = false;
        this.walls.destroy(true);
        this.portals.destroy(true);
        this.otherPlayers.destroy(true);
    }
}
