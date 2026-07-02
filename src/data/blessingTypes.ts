import type { StatusId } from './statusDefs';
import type { DamageType } from '../systems/DamagePipeline';

export type TriggerType =
  | 'ON_HIT'
  | 'ON_KILL'
  | 'ON_CRIT'
  | 'ON_HURT'
  | 'ON_EXECUTE'
  | 'ON_STATUS_APPLIED'
  | 'ON_TIMER'
  | 'ON_ENEMY_HP_CHANGED';

export type GodId = 'mors' | 'vulkan' | 'kaelano' | 'vesta';
export type BlessingKind = 'weapon' | 'modifier' | 'triggered';

export interface Condition {
  /** 目标须同时具有的全部状态 */
  targetHas?: StatusId[];
  /** 处决线：目标血量百分比低于该值（精英自动减半判定，noExecute 不适用由引擎另行拦截） */
  targetHpPctBelow?: number;
  /** 伤害来源类型（如超导要求 bolt） */
  sourceDamageType?: DamageType;
  /** 刚施加的状态（ON_STATUS_APPLIED 用） */
  appliedStatus?: StatusId;
  /** 目标至少具有的不同状态数 */
  minStatusCount?: number;
}

export type ActionDef =
  | { kind: 'damage'; baseMult?: number; damageType: DamageType }
  | {
      kind: 'aoe';
      radius: number;
      baseMult?: number;
      damageType: DamageType;
      applyStatus?: StatusId;
      stacks?: number;
    }
  | { kind: 'applyStatus'; status: StatusId; stacks: number }
  | { kind: 'spreadStatus'; status: StatusId; radius: number; stacks: number }
  | { kind: 'heal'; baseMult?: number }
  | { kind: 'execute'; fallback?: ActionDef }
  | { kind: 'custom'; key: string };

/** 玩家全局属性修正（modifier 类祝福汇总进 PlayerStats） */
export interface StatMods {
  atkPct?: number;
  critChance?: number;
  critMult?: number;
  cooldownPct?: number;
  moveSpeedPct?: number;
  pickupPct?: number;
  maxHpPct?: number;
  joltPreserve?: boolean;
}

/** 条件伤害乘区（modifier 类，进 DamagePipeline） */
export interface CondMult {
  when: { targetHas?: StatusId[]; perStatusCount?: boolean };
  mult: number; // perStatusCount 时表示每种状态的加成
}

export interface BlessingDef {
  id: string;
  god: GodId | 'duo' | 'generic';
  kind: BlessingKind;
  nameZh: string;
  desc: string;
  icon: string;
  maxLevel: number;
  /** 每级主数值（伤害/治疗量等），长度 = maxLevel */
  levelValues: number[];
  /** 稀有度倍率 普通/稀有/史诗 */
  rarityScale: [number, number, number];
  legendary?: boolean;

  // triggered
  trigger?: TriggerType;
  condition?: Condition;
  /** 处决线随等级提升（如死亡低语），优先于 condition.targetHpPctBelow */
  conditionHpPctByLevel?: number[];
  actions?: ActionDef[];
  cooldown?: number;
  chance?: number;
  interval?: number; // ON_TIMER 专用

  // modifier
  statMods?: StatMods;
  condMult?: CondMult;

  // weapon
  weaponKey?: string; // WeaponSystem 中的实现键
  weaponParams?: Record<string, number>;

  // duo
  duoPair?: [GodId, GodId];
}

export interface BlessingInstance {
  def: BlessingDef;
  level: number; // 1..maxLevel
  rarity: 0 | 1 | 2;
}

export function magnitude(b: BlessingInstance): number {
  return b.def.levelValues[b.level - 1] * b.def.rarityScale[b.rarity];
}
