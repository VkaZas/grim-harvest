import Phaser from 'phaser';

const POOL_SIZE = 60;
const MERGE_WINDOW = 0.25;

interface Slot {
  text: Phaser.GameObjects.Text;
  busy: boolean;
}

interface MergeEntry {
  slot: Slot;
  amount: number;
  until: number;
  crit: boolean;
}

/**
 * 伤害数字池（review §11：池化 + 同目标 250ms 合并 + 同屏上限）。
 * BitmapText 需要字体资源，v1 用共享样式 Text 池（关闭时零成本，lowFx 直接不显示）。
 */
export class DamageNumbers {
  private pool: Slot[] = [];
  private merges = new Map<number, MergeEntry>();
  enabled = true;

  constructor(private scene: Phaser.Scene) {
    for (let i = 0; i < POOL_SIZE; i++) {
      const text = scene.add
        .text(0, 0, '', {
          fontFamily: 'monospace',
          fontSize: '15px',
          color: '#ffffff',
          stroke: '#000000',
          strokeThickness: 3,
        })
        .setDepth(900)
        .setVisible(false);
      this.pool.push({ text, busy: false });
    }
  }

  show(targetId: number, x: number, y: number, amount: number, color: number, crit: boolean, now: number): void {
    if (!this.enabled) return;
    const merged = this.merges.get(targetId);
    if (merged && now < merged.until && merged.slot.busy) {
      merged.amount += amount;
      merged.crit ||= crit;
      merged.slot.text.setText(fmt(merged.amount, merged.crit));
      return;
    }
    const slot = this.pool.find((s) => !s.busy);
    if (!slot) return; // 同屏上限：静默丢弃
    slot.busy = true;
    slot.text
      .setText(fmt(amount, crit))
      .setPosition(x, y - 14)
      .setTint(color)
      .setScale(crit ? 1.35 : 1)
      .setAlpha(1)
      .setVisible(true);
    this.merges.set(targetId, { slot, amount, until: now + MERGE_WINDOW, crit });
    this.scene.tweens.add({
      targets: slot.text,
      y: y - 44,
      alpha: 0,
      duration: 620,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        slot.busy = false;
        slot.text.setVisible(false);
      },
    });
  }
}

function fmt(amount: number, crit: boolean): string {
  const n = Math.max(1, Math.round(amount));
  return crit ? `${n}!` : `${n}`;
}
