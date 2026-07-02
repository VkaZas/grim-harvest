import type { EnemyFlags } from '../systems/StatusManager';

export interface EnemyDef {
  id: string;
  nameZh: string;
  hp: number;
  atk: number;
  speed: number;
  xp: number;
  radius: number;
  flags: EnemyFlags;
  sprite: string;
  isElite?: boolean;
  isBoss?: boolean;
  /** 远程敌人的射击参数 */
  ranged?: { interval: number; projectileSpeed: number; range: number };
  goldChance: number;
}

// 基础数值（spec §3.9 受击规则 & §6）。HP 随时间成长在 SpawnDirector 中按曲线缩放。
export const ENEMIES: Record<string, EnemyDef> = {
  zombie: {
    id: 'zombie', nameZh: '僵尸', hp: 22, atk: 10, speed: 42, xp: 1, radius: 14,
    flags: {}, sprite: 'zombie', goldChance: 0.06,
  },
  bat: {
    id: 'bat', nameZh: '蝙蝠', hp: 9, atk: 5, speed: 95, xp: 1, radius: 10,
    flags: {}, sprite: 'bat', goldChance: 0.04,
  },
  skeleton: {
    id: 'skeleton', nameZh: '骷髅兵', hp: 40, atk: 14, speed: 58, xp: 2, radius: 14,
    flags: {}, sprite: 'skeleton', goldChance: 0.08,
  },
  mage: {
    id: 'mage', nameZh: '亡灵法师', hp: 34, atk: 18, speed: 46, xp: 3, radius: 13,
    flags: {}, sprite: 'mage', goldChance: 0.12,
    ranged: { interval: 3.0, projectileSpeed: 150, range: 320 },
  },
  wraith: {
    // 腐熟灵魂所化：快速扑向玩家、无经验（spec §2 灵魂过熟）
    id: 'wraith', nameZh: '怨灵', hp: 14, atk: 8, speed: 120, xp: 0, radius: 11,
    flags: {}, sprite: 'wraith', goldChance: 0,
  },
  eliteKnight: {
    id: 'eliteKnight', nameZh: '死灵骑士', hp: 900, atk: 25, speed: 52, xp: 20, radius: 20,
    flags: { noInstakill: true, freezeImmune: true }, sprite: 'eliteKnight', isElite: true, goldChance: 1,
  },
  deathKnight: {
    id: 'deathKnight', nameZh: '死亡骑士', hp: 12000, atk: 34, speed: 60, xp: 0, radius: 28,
    flags: { noExecute: true, noInstakill: true, freezeImmune: true, ccResist: true },
    sprite: 'deathKnight', isBoss: true, goldChance: 1,
  },
};

/** 敌人 HP 成长曲线：前 4:30 平缓，之后陡峭（spec §3.9） */
export function hpScale(tSec: number): number {
  const early = Math.min(tSec, 270) / 90;
  let s = Math.pow(1.15, early);
  if (tSec > 270) s *= Math.pow(1.34, (tSec - 270) / 90);
  return s;
}

/** 敌人攻击成长：+8%/90s */
export function atkScale(tSec: number): number {
  return Math.pow(1.08, tSec / 90);
}
