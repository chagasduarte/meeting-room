import * as Phaser from 'phaser';

export const gameConfig: Phaser.Types.Core.GameConfig = {

    type: Phaser.AUTO,

    
    backgroundColor: '#1a1a1a',

    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: 800,
        height: 800
    },

    pixelArt: true,
    roundPixels: true,

    render: {
        antialias: false,
        pixelArt: true
    },

    physics: {
        default: 'arcade',
        arcade: {
            gravity: { x: 0, y: 0 },
            debug: false
        }
    }
};