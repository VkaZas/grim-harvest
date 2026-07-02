import type { Rng } from '../core/rng';
import { SPAWN_PHASES, TIMELINE, FRENZY_RATE_MULT, type TimelineEvent } from '../data/waves';

export interface SpawnRequest {
  type: string;
  count: number;
}

/**
 * 按时间线驱动刷怪（spec §6）。纯逻辑、无渲染依赖，Vitest 可测。
 * 时间只来自 GameScene 累计时间（全局约束：禁止 Date.now）。
 */
export class SpawnDirector {
  private fired = new Set<TimelineEvent>();
  private spawnDebt = 0;
  private frenzy = false;
  private suppressedUntil = 0;

  /** 事件出口：bell/frenzy/elite/breather/boss，由 GameScene 订阅 */
  onEvent: ((e: TimelineEvent) => void) | null = null;

  constructor(private rng: Rng) {}

  get inFrenzy(): boolean {
    return this.frenzy;
  }

  /** 临时停止刷怪到指定时刻（精英击杀后 10 秒减压，spec §6） */
  suppress(untilSec: number): void {
    this.suppressedUntil = Math.max(this.suppressedUntil, untilSec);
  }

  /** 每帧调用；返回本帧要生成的敌人 */
  update(tSec: number, dtSec: number, aliveCount: number, maxEnemies: number): SpawnRequest[] {
    for (const e of TIMELINE) {
      if (!this.fired.has(e) && tSec >= e.t) {
        this.fired.add(e);
        if (e.kind === 'frenzy_start') this.frenzy = true;
        if (e.kind === 'frenzy_end') this.frenzy = false;
        this.onEvent?.(e);
      }
    }

    const phase = this.currentPhase(tSec);
    if (phase.rate <= 0 || aliveCount >= maxEnemies || tSec < this.suppressedUntil) return [];

    let rate = phase.rate;
    if (this.frenzy) rate *= FRENZY_RATE_MULT;
    this.spawnDebt += rate * dtSec;

    const out: SpawnRequest[] = [];
    while (this.spawnDebt >= 1) {
      this.spawnDebt -= 1;
      out.push({ type: this.pickType(phase.weights), count: 1 });
    }
    return out;
  }

  private currentPhase(tSec: number) {
    let cur = SPAWN_PHASES[0];
    for (const p of SPAWN_PHASES) {
      if (tSec >= p.t) cur = p;
      else break;
    }
    return cur;
  }

  private pickType(weights: Record<string, number>): string {
    const entries = Object.entries(weights);
    const total = entries.reduce((s, [, w]) => s + w, 0);
    let roll = this.rng.next() * total;
    for (const [type, w] of entries) {
      roll -= w;
      if (roll <= 0) return type;
    }
    return entries[entries.length - 1][0];
  }
}
