// 状态黑板规则表（spec §3.3）
export type StatusId = 'wither' | 'burn' | 'jolt' | 'chill' | 'freeze';

export interface StatusDef {
  maxStacks: number;
  duration: number; // 秒；apply 时刷新
  /** 每层每秒对最大生命的百分比伤害（DoT 类才有） */
  dotPctPerStack?: number;
  /** 精英/Boss 的每秒 DoT 封顶（绝对值） */
  dotCapElite?: number;
  damageType?: 'dot';
}

export const STATUS_DEFS: Record<StatusId, StatusDef> = {
  wither: { maxStacks: 5, duration: 4, dotPctPerStack: 0.008, dotCapElite: 12, damageType: 'dot' },
  burn: { maxStacks: 10, duration: 3, dotPctPerStack: 0.005, dotCapElite: 12, damageType: 'dot' },
  jolt: { maxStacks: 3, duration: 4 },
  chill: { maxStacks: 1, duration: 2.5 },
  freeze: { maxStacks: 1, duration: 2 },
};

/** 冰缓减速系数；Boss 特例减半效果（spec §3.3） */
export const CHILL_SLOW = 0.4;
export const CHILL_SLOW_BOSS = 0.2;
