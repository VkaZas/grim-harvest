// 收割之夜时间线（spec §6）。SpawnDirector 逐条消费。
export interface SpawnPhase {
  /** 生效起始秒 */
  t: number;
  /** 每秒生成数（基准，随时间微增由 director 处理） */
  rate: number;
  /** 敌种权重表 */
  weights: Record<string, number>;
}

export interface TimelineEvent {
  t: number;
  kind: 'bell' | 'frenzy_start' | 'frenzy_end' | 'elite' | 'breather' | 'boss';
  eliteCount?: number;
}

export const SPAWN_PHASES: SpawnPhase[] = [
  { t: 0, rate: 1.2, weights: { zombie: 1 } },
  { t: 90, rate: 1.8, weights: { zombie: 3, bat: 2 } },
  { t: 180, rate: 2.4, weights: { zombie: 3, bat: 2, skeleton: 2 } },
  { t: 270, rate: 2.6, weights: { zombie: 2, bat: 2, skeleton: 3, mage: 1 } },
  { t: 360, rate: 3.0, weights: { zombie: 2, bat: 3, skeleton: 3, mage: 1.5 } },
  { t: 450, rate: 3.6, weights: { zombie: 2, bat: 3, skeleton: 4, mage: 2 } },
  { t: 540, rate: 4.4, weights: { zombie: 3, bat: 4, skeleton: 4, mage: 2.5 } },
  { t: 630, rate: 5.0, weights: { zombie: 2, bat: 5, skeleton: 5, mage: 3 } },
  { t: 690, rate: 0, weights: {} }, // 喘息：停止刷怪
];

export const TIMELINE: TimelineEvent[] = [
  { t: 180, kind: 'bell' },
  { t: 180, kind: 'frenzy_start' }, // 亡灵狂潮：刷怪加倍、灵魂双倍
  { t: 210, kind: 'frenzy_end' },
  { t: 360, kind: 'bell' },
  { t: 360, kind: 'elite', eliteCount: 1 },
  { t: 540, kind: 'bell' },
  { t: 540, kind: 'elite', eliteCount: 2 },
  { t: 630, kind: 'elite', eliteCount: 3 },
  { t: 690, kind: 'breather' }, // 残敌消散、全场灵魂吸附、渐暗
  { t: 720, kind: 'boss' },
];

export const RUN_DURATION = 720;
export const FRENZY_RATE_MULT = 2;
export const FRENZY_SOUL_MULT = 2;
/** 同屏敌人硬上限（对象池尺寸） */
export const MAX_ENEMIES = 400;
