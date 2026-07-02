import Phaser from 'phaser';
import { GODS, GOD_BY_ID } from '../data/gods';
import { ORACLE_LINES, ORACLE_MIN_INTERVAL, ORACLE_PRIORITY, type OracleEvent } from '../data/oracleLines';
import type { GodId } from '../data/blessingTypes';

interface Pending {
  god: GodId;
  event: OracleEvent;
  prio: number;
}

/**
 * 神谕实况（spec §4.1）：订阅战斗事件，节流 8s + 事件优先级 + 单事件冷却，
 * 屏幕左上头像 + 台词条淡入淡出。
 */
export class OracleSystem {
  private lastShown = -Infinity;
  private pending: Pending | null = null;
  private perEventNext = new Map<OracleEvent, number>();
  private container: Phaser.GameObjects.Container;
  private portrait: Phaser.GameObjects.Image;
  private nameText: Phaser.GameObjects.Text;
  private lineText: Phaser.GameObjects.Text;
  private lineIdx = 0;

  constructor(private scene: Phaser.Scene) {
    this.portrait = scene.add.image(0, 0, 'god_mors').setDisplaySize(56, 56);
    this.nameText = scene.add.text(36, -26, '', { fontFamily: 'serif', fontSize: '14px', color: '#c9a227' });
    this.lineText = scene.add.text(36, -6, '', {
      fontFamily: 'serif',
      fontSize: '15px',
      color: '#e8e0d0',
      wordWrap: { width: 300 },
    });
    this.container = scene.add
      .container(120, 140, [this.portrait, this.nameText, this.lineText])
      .setScrollFactor(0)
      .setDepth(1200)
      .setAlpha(0);
  }

  /** 任一有该事件台词的神发声 */
  trigger(event: OracleEvent, now: number): void {
    const candidates = GODS.filter((g) => (ORACLE_LINES[g.id][event]?.length ?? 0) > 0);
    if (candidates.length === 0) return;
    this.godTrigger(candidates[this.lineIdx++ % candidates.length].id, event, now);
  }

  godTrigger(god: GodId, event: OracleEvent, now: number): void {
    if ((ORACLE_LINES[god][event]?.length ?? 0) === 0) return;
    const nextOk = this.perEventNext.get(event) ?? -Infinity;
    if (now < nextOk) return;
    const prio = ORACLE_PRIORITY[event] ?? 1;
    if (now - this.lastShown < ORACLE_MIN_INTERVAL) {
      if (!this.pending || prio > this.pending.prio) this.pending = { god, event, prio };
      return;
    }
    this.show(god, event, now);
  }

  update(now: number): void {
    if (this.pending && now - this.lastShown >= ORACLE_MIN_INTERVAL) {
      const p = this.pending;
      this.pending = null;
      this.show(p.god, p.event, now);
    }
  }

  private show(god: GodId, event: OracleEvent, now: number): void {
    this.lastShown = now;
    this.perEventNext.set(event, now + 25);
    const lines = ORACLE_LINES[god][event]!;
    const line = lines[this.lineIdx++ % lines.length];
    const def = GOD_BY_ID.get(god)!;
    this.portrait.setTexture(def.portrait);
    this.nameText.setText(`${def.nameZh} · ${def.title}`).setColor(`#${def.color.toString(16).padStart(6, '0')}`);
    this.lineText.setText(line);
    this.scene.tweens.killTweensOf(this.container);
    this.container.setAlpha(0);
    this.scene.tweens.add({ targets: this.container, alpha: 1, duration: 250 });
    this.scene.tweens.add({ targets: this.container, alpha: 0, duration: 400, delay: 3400 });
  }
}
