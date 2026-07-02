import type { Rng } from '../core/rng';
import { SOUL_PARAMS } from '../data/souls';

export type SoulState = 'fresh' | 'warning' | 'ripe' | 'rotten';

export interface Soul {
  id: number;
  x: number;
  y: number;
  xp: number;
  bornAt: number;
  willRot: boolean;
  state: SoulState;
  /** 被磁吸中 */
  attracted: boolean;
}

/**
 * 灵魂过熟状态机（spec §2）：fresh → warning(闪烁预警) → ripe(1.5x窗口) → rotten(化怨灵)。
 * 纯逻辑；渲染与移动由 GameScene 做。
 */
export class SoulSystem {
  souls = new Map<number, Soul>();
  private nextId = 1;

  /** 腐熟出口：GameScene 在此生成怨灵 */
  onRot: ((soul: Soul) => void) | null = null;

  constructor(private rng: Rng) {}

  spawn(x: number, y: number, xp: number, now: number): Soul {
    const willRot = SOUL_PARAMS.enabled && this.rng.chance(SOUL_PARAMS.rotRatio);
    const soul: Soul = {
      id: this.nextId++,
      x,
      y,
      xp,
      bornAt: now,
      willRot,
      state: 'fresh',
      attracted: false,
    };
    this.souls.set(soul.id, soul);
    return soul;
  }

  /** 返回本帧腐熟的灵魂（已从系统移除，需生成怨灵） */
  update(now: number): Soul[] {
    const rotted: Soul[] = [];
    for (const soul of this.souls.values()) {
      if (!soul.willRot || soul.attracted) continue;
      const age = now - soul.bornAt;
      if (age >= SOUL_PARAMS.rotTime) {
        soul.state = 'rotten';
        rotted.push(soul);
      } else if (age >= SOUL_PARAMS.rotTime - SOUL_PARAMS.ripeWindow) {
        soul.state = 'ripe';
      } else if (age >= SOUL_PARAMS.rotTime - SOUL_PARAMS.warnTime) {
        soul.state = 'warning';
      }
    }
    for (const s of rotted) {
      this.souls.delete(s.id);
      this.onRot?.(s);
    }
    return rotted;
  }

  /** 拾取：返回获得的经验（熟透窗口 1.5 倍），soul 移出系统 */
  collect(id: number): number {
    const soul = this.souls.get(id);
    if (!soul) return 0;
    this.souls.delete(id);
    const mult = soul.state === 'ripe' ? SOUL_PARAMS.ripeXpMult : 1;
    return Math.round(soul.xp * mult * 10) / 10;
  }

  clear(): void {
    this.souls.clear();
  }
}
