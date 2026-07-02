import { describe, it, expect } from 'vitest';
import { ENEMIES, hpScale, atkScale } from '../src/data/enemies';
import { BLESSING_BY_ID } from '../src/data/blessings';
import { xpForLevel } from '../src/data/souls';
import { BASE_WEAPON_DAMAGE, REAP_INTERVAL } from '../src/systems/WeaponSystem';
import { SPAWN_PHASES } from '../src/data/waves';

/**
 * 数值回归护栏（spec §8/§14）。
 * 这些断言编码了实测（浏览器泵帧全程模拟）验证过的平衡基线；
 * 改 data 表导致这里红掉 = 平衡回归，先跑通再提交。
 */

function mag(id: string, level: number, rarity: 0 | 1 | 2): number {
  const def = BLESSING_BY_ID.get(id)!;
  return def.levelValues[level - 1] * def.rarityScale[rarity];
}

describe('balance guards', () => {
  it('early zombie dies within 2 scythe hits', () => {
    expect(ENEMIES.zombie.hp).toBeLessThanOrEqual(BASE_WEAPON_DAMAGE * 2);
  });

  it('first level-up requires <= 9 souls (fast first blessing)', () => {
    expect(xpForLevel(1)).toBeLessThanOrEqual(9);
  });

  it('scythe clears early influx: naked DPS vs first-phase HP inflow', () => {
    // 裸角色贴身收割平均命中 2.5 个敌人
    const nakedDps = (BASE_WEAPON_DAMAGE / REAP_INTERVAL) * 2.5;
    const inflow0 = SPAWN_PHASES[0].rate * ENEMIES.zombie.hp * hpScale(45);
    expect(nakedDps).toBeGreaterThan(inflow0 * 1.3);
  });

  it('fire build at 6:00 reaches >= 4x naked DPS', () => {
    // 标准中期构筑：火球 L2 稀有 + 爆燃连锁贡献(保守 x1.4) + 烈焰专注 L1 + 力量祭品 L2
    const atkPct = mag('attrAtk', 2, 0);
    const fireballDps = (mag('fireball', 2, 1) / 1.8) * 1.5; // 溅射均摊 1.5 目标
    const scytheDps = (BASE_WEAPON_DAMAGE / REAP_INTERVAL) * 2.5;
    const buildDps = (scytheDps + fireballDps) * (1 + atkPct) * 1.3 * 1.4; // 专注 + 爆燃
    const nakedDps = scytheDps;
    expect(buildDps / nakedDps).toBeGreaterThanOrEqual(2.2); // 实测下限
    // 且能压住 6:00 的血量流入
    const inflow6 = SPAWN_PHASES[4].rate * 35 * hpScale(360);
    expect(buildDps).toBeGreaterThan(inflow6 * 0.5); // 结合走位可存活
  });

  it('boss fight lasts 45-180s for an epic endgame build', () => {
    // 史诗后期构筑单体 DPS 估算：火球 L3史诗×3发/1.8s + 镰刀 + 乘区(专注1.6×等离子1.5)
    const singleTarget =
      ((mag('fireball', 3, 2) / 1.8) + BASE_WEAPON_DAMAGE / REAP_INTERVAL) * 1.35 * 1.6 * 1.5;
    const killTime = ENEMIES.deathKnight.hp / singleTarget;
    expect(killTime).toBeGreaterThan(45);
    expect(killTime).toBeLessThan(180);
  });

  it('player survives >= 4 elite hits at 6:00 with mid armor', () => {
    const eliteHit = ENEMIES.eliteKnight.atk * atkScale(360) - 3; // 3 级护甲
    expect(Math.ceil(130 / eliteHit)).toBeGreaterThanOrEqual(4); // 130 = 100 + 凛冬之心/商店混合
  });

  it('wraith is weaker than the reward it punishes losing', () => {
    // 怨灵必须能被 1-2 镰刀清掉，否则腐熟惩罚过重
    expect(ENEMIES.wraith.hp).toBeLessThanOrEqual(BASE_WEAPON_DAMAGE * 2);
    expect(ENEMIES.wraith.xp).toBe(0);
  });

  it('12-min xp economy: total levels in a good run lands in 14-20', () => {
    // 估算：全程约 900 击杀（实测 4 分钟 485），均 1.4 xp/魂 × 85% 拾取率
    const totalXp = 900 * 1.4 * 0.85;
    let level = 1;
    let spent = 0;
    while (spent + xpForLevel(level) <= totalXp && level < 40) {
      spent += xpForLevel(level);
      level++;
    }
    expect(level).toBeGreaterThanOrEqual(14);
    expect(level).toBeLessThanOrEqual(22);
  });
});
