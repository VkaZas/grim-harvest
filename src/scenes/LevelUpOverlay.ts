import Phaser from 'phaser';
import type { BlessingPool, LevelUpRoll, Offer } from '../systems/BlessingPool';
import type { GameScene } from './GameScene';
import { GOD_BY_ID } from '../data/gods';

interface LevelUpData {
  roll: LevelUpRoll;
  pool: BlessingPool;
  game: GameScene;
  rerolls: number;
  fromChest: boolean;
  useReroll: () => number;
}

const RARITY_NAMES = ['', '稀有 ', '史诗 '];
const RARITY_COLORS = [0x8a8a8a, 0x4a90d0, 0xb050d8];

/** 三选一覆盖层（升级/宝箱共用，spec §9） */
export class LevelUpOverlay extends Phaser.Scene {
  private data_!: LevelUpData;
  private nodes: Phaser.GameObjects.GameObject[] = [];
  private hotkeyOffers: (Offer | null)[] = [];

  constructor() {
    super('LevelUp');
  }

  create(data: LevelUpData) {
    this.data_ = data;
    this.add.rectangle(640, 360, 1280, 720, 0x05030a, 0.82);
    // 热键统一注册一次，查当前渲染的卡（修复：重掷后旧 once 监听选中旧卡）
    ['ONE', 'TWO', 'THREE', 'FOUR'].forEach((key, i) => {
      this.input.keyboard!.on(`keydown-${key}`, () => {
        const offer = this.hotkeyOffers[i];
        if (offer && this.scene.isActive('LevelUp')) this.choose(offer);
      });
    });
    this.render();
  }

  private render() {
    for (const n of this.nodes) n.destroy();
    this.nodes = [];
    this.hotkeyOffers = [];
    const { roll } = this.data_;

    // 降临神明
    if (roll.god !== 'generic') {
      const god = GOD_BY_ID.get(roll.god)!;
      const portrait = this.add.image(640, 120, god.portrait).setDisplaySize(140, 140);
      const frame = this.add.rectangle(640, 120, 148, 148).setStrokeStyle(3, god.color);
      const name = this.add
        .text(640, 208, `${god.nameZh} · ${god.title} 降临`, { fontFamily: 'serif', fontSize: '24px', color: '#e8e0d0' })
        .setOrigin(0.5);
      this.nodes.push(portrait, frame, name);
    } else {
      this.nodes.push(
        this.add.text(640, 140, '命运的馈赠', { fontFamily: 'serif', fontSize: '26px', color: '#c9a227' }).setOrigin(0.5),
      );
    }

    const title = this.data_.fromChest ? '宝箱开启 — 选择你的战利品' : `等级提升 — 选择祝福`;
    this.nodes.push(this.add.text(640, 250, title, { fontFamily: 'serif', fontSize: '18px', color: '#a898b8' }).setOrigin(0.5));

    // 卡牌
    const offers = roll.offers;
    const totalW = offers.length * 250 + (offers.length - 1) * 24;
    offers.forEach((offer, i) => {
      const x = 640 - totalW / 2 + 125 + i * 274;
      this.nodes.push(...this.makeCard(x, 420, offer, i + 1));
    });

    // 婉拒 / 重掷
    let bx = 640;
    const buttons: { label: string; onClick: () => void }[] = [];
    if (roll.canDecline && !this.data_.fromChest) {
      buttons.push({ label: '婉拒（拿一件祭品）', onClick: () => this.decline() });
    }
    if (this.data_.rerolls > 0) {
      buttons.push({ label: `重掷 ×${this.data_.rerolls}`, onClick: () => this.reroll() });
    }
    const bw = 230;
    const bStart = bx - ((buttons.length - 1) * (bw + 20)) / 2;
    buttons.forEach((b, i) => {
      const rect = this.add
        .rectangle(bStart + i * (bw + 20), 620, bw, 42, 0x1a1424)
        .setStrokeStyle(2, 0x5a4a78)
        .setInteractive({ useHandCursor: true });
      const label = this.add
        .text(bStart + i * (bw + 20), 620, b.label, { fontFamily: 'serif', fontSize: '17px', color: '#c8b8e8' })
        .setOrigin(0.5);
      rect.on('pointerover', () => rect.setFillStyle(0x2a2038));
      rect.on('pointerout', () => rect.setFillStyle(0x1a1424));
      rect.on('pointerup', b.onClick);
      this.nodes.push(rect, label);
    });
  }

  private makeCard(x: number, y: number, offer: Offer, hotkey: number): Phaser.GameObjects.GameObject[] {
    const def = offer.blessing;
    this.hotkeyOffers[hotkey - 1] = offer;
    const isDuo = def.god === 'duo';
    const color = isDuo ? 0xc9a227 : RARITY_COLORS[offer.rarity];
    const level = (this.data_.pool.owned.get(def.id) ?? 0) + 1;
    const card = this.add
      .rectangle(x, y, 250, 280, 0x120e1c, 0.96)
      .setStrokeStyle(3, color)
      .setInteractive({ useHandCursor: true });
    const godName =
      def.god === 'duo' ? '双神祝福' : def.god === 'generic' ? '祭品' : GOD_BY_ID.get(def.god)!.nameZh;
    const rarityLabel = def.legendary ? '传奇 ' : isDuo ? '' : RARITY_NAMES[offer.rarity];
    const header = this.add
      .text(x, y - 112, `${rarityLabel}${godName}`, { fontFamily: 'serif', fontSize: '14px', color: '#9888a8' })
      .setOrigin(0.5);
    const name = this.add
      .text(x, y - 74, def.nameZh + (level > 1 ? ` Lv.${level}` : ''), {
        fontFamily: 'serif',
        fontSize: '24px',
        color: def.legendary ? '#ffd54a' : '#e8e0d0',
      })
      .setOrigin(0.5);
    const desc = this.add
      .text(x, y + 10, def.desc, {
        fontFamily: 'serif',
        fontSize: '16px',
        color: '#b8b0c8',
        wordWrap: { width: 210 },
        align: 'center',
      })
      .setOrigin(0.5);
    // 强度数值（B1：让玩家做知情选择）
    const cur = def.levelValues[Math.min(level, def.maxLevel) - 1] * def.rarityScale[offer.rarity];
    const powerLabel = def.id.startsWith('consolation')
      ? ''
      : cur <= 2
        ? `强度 ${Math.round(cur * 100)}%`
        : `强度 ${Math.round(cur)}`;
    const power = this.add
      .text(x, y + 88, powerLabel, { fontFamily: 'monospace', fontSize: '14px', color: '#c9a227' })
      .setOrigin(0.5);
    const key = this.add
      .text(x, y + 116, `[${hotkey}]`, { fontFamily: 'monospace', fontSize: '14px', color: '#6a5a88' })
      .setOrigin(0.5);
    card.on('pointerover', () => card.setFillStyle(0x1e1830));
    card.on('pointerout', () => card.setFillStyle(0x120e1c));
    card.on('pointerup', () => this.choose(offer));
    return [card, header, name, desc, power, key];
  }

  private choose(offer: Offer) {
    this.data_.game.applyOffer(offer);
    this.close();
  }

  private decline() {
    const { roll, game } = this.data_;
    if (roll.god !== 'generic') game.onDeclined(roll.god);
    const card = this.data_.pool.decline();
    game.applyDeclineCard(card);
    this.close();
  }

  private reroll() {
    this.data_.rerolls = this.data_.useReroll();
    this.data_.roll = this.data_.pool.reroll();
    this.render();
  }

  private close() {
    this.scene.stop();
    this.data_.game.overlayClosed();
    this.data_.game.resumeGame('levelup');
  }
}
