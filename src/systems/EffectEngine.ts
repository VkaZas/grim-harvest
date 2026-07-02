import { StatusManager, type StatusHost } from './StatusManager';
import type { Rng } from '../core/rng';
import type { DamageType } from './DamagePipeline';
import type { StatusId } from '../data/statusDefs';
import {
  magnitude,
  type ActionDef,
  type BlessingInstance,
  type Condition,
  type TriggerType,
} from '../data/blessingTypes';

export interface GameEvent {
  type: TriggerType;
  now: number;
  target?: StatusHost;
  x?: number;
  y?: number;
  source?: { damageType: DamageType; procDepth: number };
  appliedStatus?: StatusId;
  isCrit?: boolean;
}

/** 由 GameScene（或测试 mock）注入的动作执行器；引擎只负责"何时触发"，不负责"怎么表现" */
export interface ActionRuntime {
  runAction(action: ActionDef, event: GameEvent, magnitude: number, procDepth: number): void;
  executeKill(target: StatusHost, event: GameEvent, procDepth: number): void;
}

interface Registered {
  instance: BlessingInstance;
  lastFired: number;
}

const MAX_PROC_DEPTH = 2;
const DEFAULT_FLUSH_BUDGET = 200;

export class EffectEngine {
  private byTrigger = new Map<TriggerType, Registered[]>();
  private timers: Registered[] = [];
  private queue: GameEvent[] = [];

  constructor(
    private sm: StatusManager,
    private rng: Rng,
    private runtime: ActionRuntime,
  ) {}

  get queueLength(): number {
    return this.queue.length;
  }

  /** 只接收 triggered 类；weapon/modifier 由 WeaponSystem/StatsSystem 处理。
   *  now：注册时刻，传入后计时器从此刻起算（否则传奇拾取瞬间立刻触发一轮）。 */
  addBlessing(b: BlessingInstance, now?: number): boolean {
    if (b.def.kind !== 'triggered' || !b.def.trigger) return false;
    const reg: Registered = { instance: b, lastFired: now ?? -Infinity };
    if (b.def.trigger === 'ON_TIMER') {
      reg.lastFired = now ?? 0; // 从注册后第一个 interval 开始
      this.timers.push(reg);
    } else {
      const list = this.byTrigger.get(b.def.trigger) ?? [];
      list.push(reg);
      this.byTrigger.set(b.def.trigger, list);
    }
    return true;
  }

  removeBlessing(id: string): void {
    for (const [k, list] of this.byTrigger) {
      this.byTrigger.set(
        k,
        list.filter((r) => r.instance.def.id !== id),
      );
    }
    this.timers = this.timers.filter((r) => r.instance.def.id !== id);
  }

  emit(e: GameEvent): void {
    this.queue.push(e);
  }

  /** 每帧调用：驱动 ON_TIMER */
  update(now: number): void {
    for (const reg of this.timers) {
      const interval = reg.instance.def.interval ?? 30;
      if (now - reg.lastFired >= interval) {
        reg.lastFired = now;
        this.fire(reg, { type: 'ON_TIMER', now });
      }
    }
  }

  /** 帧末结算。返回本次处理的事件数；超出预算的留到下一帧。 */
  flush(budget: number = DEFAULT_FLUSH_BUDGET): number {
    let processed = 0;
    while (this.queue.length > 0 && processed < budget) {
      const e = this.queue.shift()!;
      processed++;
      const depth = e.source?.procDepth ?? 0;
      if (depth >= MAX_PROC_DEPTH) continue; // 深度截断：不再触发新 proc
      const list = this.byTrigger.get(e.type);
      if (!list) continue;
      for (const reg of list) {
        this.tryFire(reg, e);
      }
    }
    return processed;
  }

  private tryFire(reg: Registered, e: GameEvent): void {
    const def = reg.instance.def;
    const cooldown = def.cooldown ?? (def.trigger === 'ON_HURT' ? 1 : 0);
    if (cooldown > 0 && e.now - reg.lastFired < cooldown) return;
    const levelHpPct = def.conditionHpPctByLevel?.[reg.instance.level - 1];
    if (!this.condOk(def.condition, e, levelHpPct)) return;
    if (def.chance !== undefined && !this.rng.chance(def.chance)) return;
    reg.lastFired = e.now;
    this.fire(reg, e);
  }

  private fire(reg: Registered, e: GameEvent): void {
    const inst = reg.instance;
    const mag = magnitude(inst);
    const depth = (e.source?.procDepth ?? 0) + 1;
    for (const action of inst.def.actions ?? []) {
      if (action.kind === 'execute') {
        const target = e.target;
        if (!target) continue;
        if (target.flags.noExecute || target.flags.noInstakill) {
          if (action.fallback) this.runtime.runAction(action.fallback, e, mag, depth);
        } else {
          this.runtime.executeKill(target, e, depth);
        }
      } else {
        this.runtime.runAction(action, e, mag, depth);
      }
    }
  }

  private condOk(c: Condition | undefined, e: GameEvent, levelHpPct?: number): boolean {
    if (!c) return true;
    const t = e.target;
    if (c.targetHas) {
      if (!t) return false;
      for (const s of c.targetHas) if (!this.sm.has(t, s)) return false;
    }
    const hpPct = levelHpPct ?? c.targetHpPctBelow;
    if (hpPct !== undefined) {
      if (!t) return false;
      const threshold = t.isElite ? hpPct / 2 : hpPct;
      if (t.hp / t.maxHp >= threshold) return false;
    }
    if (c.sourceDamageType && e.source?.damageType !== c.sourceDamageType) return false;
    if (c.appliedStatus && e.appliedStatus !== c.appliedStatus) return false;
    if (c.minStatusCount !== undefined) {
      if (!t) return false;
      if (this.sm.statusCount(t) < c.minStatusCount) return false;
    }
    return true;
  }
}
