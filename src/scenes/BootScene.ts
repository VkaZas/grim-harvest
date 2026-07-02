import Phaser from 'phaser';
import { createRuntimeTextures } from '../core/textures';

const GEN = 'assets/gen';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    const bar = this.add.rectangle(640, 360, 4, 8, 0xc9a227);
    this.load.on('progress', (v: number) => bar.setSize(400 * v, 8));

    // 双帧精灵表（cell 尺寸与 tools/manifest.json 一致）
    this.load.spritesheet('reaper', `${GEN}/reaper.png`, { frameWidth: 64, frameHeight: 64 });
    this.load.spritesheet('zombie', `${GEN}/zombie.png`, { frameWidth: 64, frameHeight: 64 });
    this.load.spritesheet('bat', `${GEN}/bat.png`, { frameWidth: 64, frameHeight: 64 });
    this.load.spritesheet('skeleton', `${GEN}/skeleton.png`, { frameWidth: 64, frameHeight: 64 });
    this.load.spritesheet('mage', `${GEN}/mage.png`, { frameWidth: 64, frameHeight: 64 });
    this.load.spritesheet('wraith', `${GEN}/wraith.png`, { frameWidth: 64, frameHeight: 64 });
    this.load.spritesheet('eliteKnight', `${GEN}/eliteKnight.png`, { frameWidth: 96, frameHeight: 96 });
    this.load.spritesheet('deathKnight', `${GEN}/deathKnight.png`, { frameWidth: 128, frameHeight: 128 });
    this.load.spritesheet('deathKnight_slash', `${GEN}/deathKnight_slash.png`, { frameWidth: 128, frameHeight: 128 });

    this.load.image('chest', `${GEN}/chest.png`);
    this.load.image('soulOrb', `${GEN}/soulOrb.png`);
    this.load.image('goldCoin', `${GEN}/goldCoin.png`);
    this.load.image('grave1', `${GEN}/grave1.png`);
    this.load.image('grave2', `${GEN}/grave2.png`);
    this.load.image('deadTree', `${GEN}/deadTree.png`);
    this.load.image('god_mors', `${GEN}/god_mors.png`);
    this.load.image('god_vulkan', `${GEN}/god_vulkan.png`);
    this.load.image('god_kaelano', `${GEN}/god_kaelano.png`);
    this.load.image('god_vesta', `${GEN}/god_vesta.png`);
  }

  create() {
    createRuntimeTextures(this);
    this.scene.start('Menu');
  }
}
