// 灵魂过熟参数（spec §2）——全部可调，支持一键关闭
export const SOUL_PARAMS = {
  enabled: true,
  /** 会腐熟的灵魂比例 */
  rotRatio: 0.3,
  /** 落地到黑化的秒数 */
  rotTime: 8,
  /** 黑化前的"熟透"窗口（此窗口内拾取得 ripeXpMult 倍经验） */
  ripeWindow: 1.5,
  ripeXpMult: 1.5,
  /** 腐熟灵魂闪烁预警提前量（秒） */
  warnTime: 2.5,
  /** 基础拾取磁吸半径 */
  pickupRadius: 60,
  /** 每颗灵魂基础经验 */
  baseXp: 1,
};

/** 经验升级曲线：升到 L 级所需经验 */
export function xpForLevel(level: number): number {
  return Math.floor(5 + level * 2.4 + level * level * 0.7);
}
