import Phaser from 'phaser';
import { getRunSeed } from '../core/rng';

interface ResultData {
  won: boolean;
  time: number;
  kills: number;
  gold: number;
  level: number;
  cause?: string;
}

export class ResultScene extends Phaser.Scene {
  constructor() {
    super('Result');
  }

  create(data: ResultData) {
    this.add.rectangle(640, 360, 1280, 720, 0x0a0712);
    const title = data.won ? '午夜已过，收割完成' : '收割者亦被收割';
    const color = data.won ? '#c9a227' : '#a04858';
    this.add.text(640, 160, title, { fontFamily: 'serif', fontSize: '46px', color }).setOrigin(0.5);
    if (!data.won && data.cause) {
      this.add
        .text(640, 208, `终结于 —— ${data.cause}`, { fontFamily: 'serif', fontSize: '18px', color: '#8878a0' })
        .setOrigin(0.5);
    }

    const mm = Math.floor(data.time / 60);
    const ss = (data.time % 60).toString().padStart(2, '0');
    const lines = [
      `存活时间　${mm}:${ss}`,
      `收割灵魂　${data.kills}`,
      `达到等级　Lv.${data.level}`,
      `带回金币　⚜ ${data.gold}`,
    ];
    this.add
      .text(640, 320, lines.join('\n'), {
        fontFamily: 'serif',
        fontSize: '24px',
        color: '#c8b8d8',
        align: 'center',
        lineSpacing: 14,
      })
      .setOrigin(0.5);

    const seed = getRunSeed();
    const link = `${location.origin}${location.pathname}?seed=${seed}`;
    const seedText = this.add
      .text(640, 440, `本局种子 ${seed} — 点击复制挑战链接`, { fontFamily: 'monospace', fontSize: '15px', color: '#6fd7ff' })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    seedText.on('pointerup', () => {
      void navigator.clipboard?.writeText(link).then(() => seedText.setText('挑战链接已复制！发给朋友比比谁活得久'));
    });

    this.makeButton(500, 560, '再来一局', () => this.scene.start('Game', {}));
    this.makeButton(780, 560, '回到祭坛', () => this.scene.start('Menu'));
  }

  private makeButton(x: number, y: number, label: string, onClick: () => void) {
    const rect = this.add
      .rectangle(x, y, 240, 56, 0x2a1a3a)
      .setStrokeStyle(2, 0x8a7aa8)
      .setInteractive({ useHandCursor: true });
    this.add.text(x, y, label, { fontFamily: 'serif', fontSize: '22px', color: '#e8d8a0' }).setOrigin(0.5);
    rect.on('pointerover', () => rect.setFillStyle(0x3a2a52));
    rect.on('pointerout', () => rect.setFillStyle(0x2a1a3a));
    rect.on('pointerup', onClick);
  }
}
