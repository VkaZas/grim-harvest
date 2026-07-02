import Phaser from 'phaser';
import { saveStore } from '../meta/save';
import type { GameScene } from './GameScene';

/** Esc 暂停菜单（spec §9）：继续/音量/震动/低特效/放弃 */
export class PauseMenu extends Phaser.Scene {
  private game_!: GameScene;

  constructor() {
    super('PauseMenu');
  }

  create(data: { game: GameScene }) {
    this.game_ = data.game;
    this.add.rectangle(640, 360, 1280, 720, 0x05030a, 0.75);
    this.add.text(640, 180, '暂 停', { fontFamily: 'serif', fontSize: '42px', color: '#c9a227' }).setOrigin(0.5);

    const save = saveStore.load();
    this.makeButton(640, 280, '继续收割', () => this.resume());
    this.makeToggle(640, 350, () => `音量 ${(save.settings.volume * 100) | 0}%`, () => {
      const steps = [0, 0.25, 0.5, 0.75, 1];
      const idx = steps.findIndex((s) => Math.abs(s - save.settings.volume) < 0.01);
      save.settings.volume = steps[(idx + 1) % steps.length];
      saveStore.persist(save);
    });
    this.makeToggle(640, 420, () => `屏幕震动 ${save.settings.shake ? '开' : '关'}`, () => {
      save.settings.shake = !save.settings.shake;
      saveStore.persist(save);
    });
    this.makeToggle(640, 490, () => `低特效模式 ${save.settings.lowFx ? '开' : '关'}`, () => {
      save.settings.lowFx = !save.settings.lowFx;
      saveStore.persist(save);
    });
    this.makeButton(640, 580, '放弃本局', () => {
      this.scene.stop();
      this.game_.resumeGame('menu');
      this.game_.abandonRun();
    });

    this.input.keyboard!.on('keydown-ESC', () => this.resume());
  }

  private resume() {
    this.scene.stop();
    this.game_.resumeGame('menu');
  }

  private makeButton(x: number, y: number, label: string, onClick: () => void) {
    const rect = this.add
      .rectangle(x, y, 300, 50, 0x1a1424)
      .setStrokeStyle(2, 0x5a4a78)
      .setInteractive({ useHandCursor: true });
    this.add.text(x, y, label, { fontFamily: 'serif', fontSize: '20px', color: '#d8c8e8' }).setOrigin(0.5);
    rect.on('pointerover', () => rect.setFillStyle(0x2a2038));
    rect.on('pointerout', () => rect.setFillStyle(0x1a1424));
    rect.on('pointerup', onClick);
  }

  private makeToggle(x: number, y: number, label: () => string, onClick: () => void) {
    const rect = this.add
      .rectangle(x, y, 300, 50, 0x1a1424)
      .setStrokeStyle(2, 0x3a3050)
      .setInteractive({ useHandCursor: true });
    const text = this.add.text(x, y, label(), { fontFamily: 'serif', fontSize: '18px', color: '#b8a8c8' }).setOrigin(0.5);
    rect.on('pointerup', () => {
      onClick();
      text.setText(label());
    });
  }
}
