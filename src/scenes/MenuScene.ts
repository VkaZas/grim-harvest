import Phaser from 'phaser';
import { saveStore } from '../meta/save';
import { SHOP_ITEMS } from '../data/shop';

/** 主界面 + 祭坛商店（spec §5/§9） */
export class MenuScene extends Phaser.Scene {
  private goldText!: Phaser.GameObjects.Text;
  private shopNodes: Phaser.GameObjects.GameObject[] = [];

  constructor() {
    super('Menu');
  }

  create() {
    this.add.rectangle(640, 360, 1280, 720, 0x0a0712);
    this.add
      .text(640, 96, 'GRIM HARVEST', { fontFamily: 'serif', fontSize: '64px', color: '#c9a227', stroke: '#2a1a08', strokeThickness: 8 })
      .setOrigin(0.5);
    this.add.text(640, 150, '收 割 之 夜', { fontFamily: 'serif', fontSize: '22px', color: '#8a7aa8' }).setOrigin(0.5);

    this.goldText = this.add
      .text(640, 196, '', { fontFamily: 'monospace', fontSize: '20px', color: '#ffd54a' })
      .setOrigin(0.5);
    if (saveStore.degraded) {
      this.add
        .text(640, 222, '⚠ 浏览器存储不可用，本次进度不会保存', { fontFamily: 'serif', fontSize: '14px', color: '#d06060' })
        .setOrigin(0.5);
    }

    this.renderShop();

    // 开始按钮
    const start = this.add
      .rectangle(640, 620, 320, 64, 0x2a1a3a)
      .setStrokeStyle(3, 0xc9a227)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(640, 620, '开始收割', { fontFamily: 'serif', fontSize: '28px', color: '#e8d8a0' })
      .setOrigin(0.5);
    start.on('pointerover', () => start.setFillStyle(0x3a2a52));
    start.on('pointerout', () => start.setFillStyle(0x2a1a3a));
    start.on('pointerup', () => this.startRun());
    this.input.keyboard!.on('keydown-ENTER', () => this.startRun());

    const params = new URLSearchParams(location.search);
    const seed = params.get('seed');
    if (seed) {
      this.add
        .text(640, 668, `挑战种子: ${seed}`, { fontFamily: 'monospace', fontSize: '14px', color: '#6fd7ff' })
        .setOrigin(0.5);
    }
    this.add
      .text(640, 694, 'WASD/方向键移动 · 武器自动攻击 · 及时收割灵魂，别让它们腐熟', {
        fontFamily: 'serif',
        fontSize: '14px',
        color: '#68587a',
      })
      .setOrigin(0.5);

    // 首次手势解锁音频（浏览器 autoplay 策略）
    this.input.once('pointerdown', () => {
      const ctx = (this.sound as Phaser.Sound.WebAudioSoundManager).context;
      if (ctx && ctx.state === 'suspended') void ctx.resume();
    });
  }

  private startRun() {
    const params = new URLSearchParams(location.search);
    this.scene.start('Game', { seed: params.get('seed') ?? undefined });
  }

  private renderShop() {
    for (const n of this.shopNodes) n.destroy();
    this.shopNodes = [];
    const save = saveStore.load();
    this.goldText.setText(`⚜ 金币 ${save.gold}`);

    this.shopNodes.push(
      this.add.text(640, 258, '── 祭 坛 ──', { fontFamily: 'serif', fontSize: '18px', color: '#7a6a98' }).setOrigin(0.5),
    );
    const cols = 3;
    SHOP_ITEMS.forEach((item, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = 640 + (col - 1) * 320;
      const y = 330 + row * 110;
      const level = save.shopLevels[item.id] ?? 0;
      const maxed = level >= item.maxLevel;
      const cost = maxed ? 0 : item.costs[level];
      const afford = !maxed && save.gold >= cost;

      const rect = this.add
        .rectangle(x, y, 296, 92, 0x140e20, 0.95)
        .setStrokeStyle(2, maxed ? 0xc9a227 : afford ? 0x6a5a90 : 0x38304a);
      const name = this.add.text(x - 134, y - 30, `${item.nameZh}`, { fontFamily: 'serif', fontSize: '18px', color: '#d8c8e8' });
      const pips = '◆'.repeat(level) + '◇'.repeat(item.maxLevel - level);
      const pipText = this.add.text(x - 134, y - 4, pips, { fontFamily: 'monospace', fontSize: '13px', color: '#c9a227' });
      const desc = this.add.text(x - 134, y + 16, item.desc, { fontFamily: 'serif', fontSize: '13px', color: '#8878a0' });
      const costText = this.add
        .text(x + 130, y, maxed ? '已满' : `${cost}⚜`, {
          fontFamily: 'monospace',
          fontSize: '16px',
          color: maxed ? '#c9a227' : afford ? '#ffd54a' : '#705a48',
        })
        .setOrigin(1, 0.5);
      this.shopNodes.push(rect, name, pipText, desc, costText);
      if (afford) {
        rect.setInteractive({ useHandCursor: true });
        rect.on('pointerover', () => rect.setFillStyle(0x201832));
        rect.on('pointerout', () => rect.setFillStyle(0x140e20));
        rect.on('pointerup', () => {
          const s = saveStore.load();
          s.gold -= cost;
          s.shopLevels[item.id] = level + 1;
          saveStore.persist(s);
          this.renderShop();
        });
      }
    });
  }
}
