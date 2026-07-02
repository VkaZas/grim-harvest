import type { Rng } from '../core/rng';
import type { BlessingInstance } from '../data/blessingTypes';
import { magnitude } from '../data/blessingTypes';

export interface TargetRef {
  id: number;
  x: number;
  y: number;
}

/** 武器开火指令：由 GameScene 落地为弹幕/特效/伤害 */
export type FireOrder =
  | { kind: 'sweep'; damage: number; radius: number; status?: 'wither' }
  | { kind: 'projectile'; weapon: 'soulScythe' | 'fireball'; damage: number; target: TargetRef; params: Record<string, number> }
  | { kind: 'chain'; damage: number; targets: TargetRef[] }
  | { kind: 'pulse'; weapon: 'staticField' | 'frostAura'; damage: number; radius: number }
  | { kind: 'trailDrop'; damage: number; radius: number; life: number }
  | { kind: 'shieldRecharge'; amount: number };

export interface WeaponContext {
  now: number;
  playerX: number;
  playerY: number;
  playerMoved: boolean;
  cooldownPct: number; // 冷却缩减（0.06*级）
  atkPct: number;
  /** 半径查询（空间哈希包一层） */
  query(x: number, y: number, r: number): TargetRef[];
  /** 全场敌人（少量遍历用） */
  all(): TargetRef[];
}

interface WeaponState {
  instance: BlessingInstance;
  nextFire: number;
}

export const BASE_WEAPON_DAMAGE = 20;
export const REAP_INTERVAL = 0.95;
export const REAP_RADIUS = 105;

export function selectNearest(targets: TargetRef[], x: number, y: number): TargetRef | null {
  let best: TargetRef | null = null;
  let bestD = Infinity;
  for (const t of targets) {
    const d = (t.x - x) ** 2 + (t.y - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

/** 闪电链：从最近目标起跳 jumps 次，不重复命中 */
export function chainTargets(
  all: TargetRef[],
  fromX: number,
  fromY: number,
  jumps: number,
  range: number,
  jumpRange: number,
): TargetRef[] {
  const pool = all.filter((t) => (t.x - fromX) ** 2 + (t.y - fromY) ** 2 <= range * range);
  const chain: TargetRef[] = [];
  let cx = fromX;
  let cy = fromY;
  let reach = range;
  const used = new Set<number>();
  for (let i = 0; i < jumps; i++) {
    const candidates = pool.filter(
      (t) => !used.has(t.id) && (t.x - cx) ** 2 + (t.y - cy) ** 2 <= reach * reach,
    );
    const next = selectNearest(candidates, cx, cy);
    if (!next) break;
    chain.push(next);
    used.add(next.id);
    cx = next.x;
    cy = next.y;
    reach = jumpRange;
  }
  return chain;
}

/**
 * 武器系统：管理默认镰刀 + weapon 类祝福的冷却与目标选择。
 * 输出 FireOrder，渲染表现由 GameScene 落地（亡者之环/荆棘壁垒为持续型，另行处理）。
 */
export class WeaponSystem {
  private weapons: WeaponState[] = [];
  private reapNext = 0;
  private trailNext = 0;

  constructor(private rng: Rng) {}

  add(instance: BlessingInstance): void {
    const existing = this.weapons.find((w) => w.instance.def.id === instance.def.id);
    if (existing) {
      existing.instance = instance; // 升级替换
      return;
    }
    this.weapons.push({ instance, nextFire: 0 });
  }

  has(id: string): boolean {
    return this.weapons.some((w) => w.instance.def.id === id);
  }

  get(id: string): BlessingInstance | undefined {
    return this.weapons.find((w) => w.instance.def.id === id)?.instance;
  }

  update(ctx: WeaponContext): FireOrder[] {
    const orders: FireOrder[] = [];
    const cd = Math.max(0.4, 1 - ctx.cooldownPct);

    // 默认武器：收割镰（对周围最近方向扇形，简化为圆形近战范围）
    if (ctx.now >= this.reapNext) {
      const near = ctx.query(ctx.playerX, ctx.playerY, REAP_RADIUS);
      if (near.length > 0) {
        this.reapNext = ctx.now + REAP_INTERVAL * cd;
        orders.push({ kind: 'sweep', damage: BASE_WEAPON_DAMAGE, radius: REAP_RADIUS });
      }
    }

    for (const w of this.weapons) {
      const def = w.instance.def;
      const p = def.weaponParams ?? {};
      const dmg = magnitude(w.instance);
      switch (def.weaponKey) {
        case 'soulScythe':
        case 'fireball': {
          const interval = (p.interval ?? 2) * cd;
          if (ctx.now < w.nextFire) break;
          const all = ctx.all();
          if (all.length === 0) break;
          const target =
            def.weaponKey === 'soulScythe'
              ? selectNearest(all, ctx.playerX, ctx.playerY)
              : this.rng.pick(all);
          if (!target) break;
          w.nextFire = ctx.now + interval;
          orders.push({ kind: 'projectile', weapon: def.weaponKey, damage: dmg, target, params: p });
          break;
        }
        case 'chainLightning': {
          const interval = (p.interval ?? 2) * cd;
          if (ctx.now < w.nextFire) break;
          const targets = chainTargets(
            ctx.all(),
            ctx.playerX,
            ctx.playerY,
            p.jumps ?? 3,
            p.range ?? 300,
            p.jumpRange ?? 160,
          );
          if (targets.length === 0) break;
          w.nextFire = ctx.now + interval;
          orders.push({ kind: 'chain', damage: dmg, targets });
          break;
        }
        case 'staticField':
        case 'frostAura': {
          const interval = (p.interval ?? 2) * cd;
          if (ctx.now < w.nextFire) break;
          w.nextFire = ctx.now + interval;
          orders.push({
            kind: 'pulse',
            weapon: def.weaponKey,
            damage: dmg,
            radius: p.radius ?? 130,
          });
          break;
        }
        case 'emberTrail': {
          const interval = p.dropInterval ?? 0.25;
          if (!ctx.playerMoved || ctx.now < this.trailNext) break;
          this.trailNext = ctx.now + interval;
          orders.push({ kind: 'trailDrop', damage: dmg, radius: p.radius ?? 26, life: p.life ?? 2.5 });
          break;
        }
        case 'thornShield': {
          const interval = (p.rechargeSec ?? 12) * cd;
          if (ctx.now < w.nextFire) break;
          w.nextFire = ctx.now + interval;
          orders.push({ kind: 'shieldRecharge', amount: dmg });
          break;
        }
        // boneOrbit 为持续环绕型，GameScene 每帧直接读取实例（无冷却指令）
      }
    }
    return orders;
  }
}
