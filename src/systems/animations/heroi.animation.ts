import * as Phaser from 'phaser';
import { AnimationFactory } from './AnimationFactory';

export class HeroiAnimation implements AnimationFactory {

    supports(heroKey: string): boolean {
        return heroKey.toLowerCase().startsWith('hero');
    }

    create(scene: Phaser.Scene, heroKey: string): void {
        // --- CAMINHADA ---
        scene.anims.create({
            key: `${heroKey}_walk_down`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_walk`, { start: 0, end: 5 }),
            frameRate: 12,
            repeat: -1
        });

        scene.anims.create({
            key: `${heroKey}_walk_up`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_walk`, { start: 18, end: 23 }),
            frameRate: 12,
            repeat: -1
        });

        scene.anims.create({
            key: `${heroKey}_walk_left`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_walk`, { start: 12, end: 17 }),
            frameRate: 12,
            repeat: -1
        });

        scene.anims.create({
            key: `${heroKey}_walk_right`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_walk`, { start: 12, end: 17 }),
            frameRate: 12,
            repeat: -1
        });

        // --- PARADO (IDLE) ---
        scene.anims.create({
            key: `${heroKey}_idle_down`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_idle`, { start: 0, end: 11 }),
            frameRate: 6,
            repeat: -1
        });

        scene.anims.create({
            key: `${heroKey}_idle_up`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_idle`, { start: 36, end: 39 }),
            frameRate: 6,
            repeat: -1
        });

        scene.anims.create({
            key: `${heroKey}_idle_left`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_idle`, { start: 24, end: 35 }),
            frameRate: 6,
            repeat: -1
        });

        scene.anims.create({
            key: `${heroKey}_idle_right`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_idle`, { start: 24, end: 35 }),
            frameRate: 6,
            repeat: -1
        });

        // --- ATAQUE ---
        scene.anims.create({
            key: `${heroKey}_attack_down`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_attack`, { start: 0, end: 3 }),
            frameRate: 15,
            repeat: 0
        });

        scene.anims.create({
            key: `${heroKey}_attack_up`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_attack`, { start: 8, end: 11 }),
            frameRate: 15,
            repeat: 0
        });

        scene.anims.create({
            key: `${heroKey}_attack_left`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_attack`, { start: 4, end: 7 }),
            frameRate: 15,
            repeat: 0
        });

        scene.anims.create({
            key: `${heroKey}_attack_right`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_attack`, { start: 4, end: 7 }),
            frameRate: 15,
            repeat: 0
        });
    }
}
