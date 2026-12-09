import * as Phaser from 'phaser';

import { AnimationFactory } from './AnimationFactory';

export class OrcAnimation implements AnimationFactory {

    supports(heroKey: string): boolean {
        return heroKey.toLowerCase().startsWith('orc');
    }

    create(scene: Phaser.Scene, heroKey: string): void {
        // --- CAMINHADA ---
        scene.anims.create({
            key: `${heroKey}_walk_down`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_walk`, { start: 0, end: 5 }),
            frameRate: 10, // Orcs podem ser um pouco mais lentos/pesados
            repeat: -1
        });

        scene.anims.create({
            key: `${heroKey}_walk_up`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_walk`, { start: 6, end: 11 }),
            frameRate: 10,
            repeat: -1
        });
        scene.anims.create({
            key: `${heroKey}_walk_left`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_walk`, { start: 18, end: 23 }),
            frameRate: 10,
            repeat: -1
        });
        scene.anims.create({
            key: `${heroKey}_walk_right`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_walk`, { start: 18, end: 23 }),
            frameRate: 10,
            repeat: -1
        });

        // --- PARADO (IDLE) ---
        scene.anims.create({
            key: `${heroKey}_idle_down`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_idle`, { start: 0, end: 3 }),
            frameRate: 4,
            repeat: -1
        });

        scene.anims.create({
            key: `${heroKey}_idle_up`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_idle`, { start: 4, end: 7 }),
            frameRate: 4,
            repeat: -1
        });

        scene.anims.create({
            key: `${heroKey}_idle_right`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_idle`, { start: 8, end: 11 }),
            frameRate: 4,
            repeat: -1
        });

        scene.anims.create({
            key: `${heroKey}_idle_left`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_idle`, { start: 12, end: 15 }),
            frameRate: 4,
            repeat: -1
        });

        // --- ATAQUE ---
        scene.anims.create({
            key: `${heroKey}_attack_down`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_attack`, { start: 0, end: 6 }),
            frameRate: 12,
            repeat: 0
        });

        scene.anims.create({
            key: `${heroKey}_attack_up`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_attack`, { start: 14, end: 20 }),
            frameRate: 12,
            repeat: 0
        });

        scene.anims.create({
            key: `${heroKey}_attack_left`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_attack`, { start: 7, end: 13 }),
            frameRate: 12,
            repeat: 0
        });

        scene.anims.create({
            key: `${heroKey}_attack_right`,
            frames: scene.anims.generateFrameNumbers(`${heroKey}_attack`, { start: 7, end: 13 }),
            frameRate: 12,
            repeat: 0
        });
    }
}
