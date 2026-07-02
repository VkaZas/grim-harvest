import Phaser from 'phaser';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create() {
    this.add
      .text(640, 360, 'GRIM HARVEST', {
        fontFamily: 'serif',
        fontSize: '48px',
        color: '#c9a227',
      })
      .setOrigin(0.5);
  }
}
