import { describe, it, expect } from 'vitest';
import { BlessingPool } from '../src/systems/BlessingPool';
import { Rng } from '../src/core/rng';
import type { GodId } from '../src/data/blessingTypes';

function pool(seed = 'pool-test'): BlessingPool {
  return new BlessingPool(new Rng(seed));
}

describe('BlessingPool', () => {
  it('can meet new gods and decline while under 3 bonds', () => {
    const p = pool();
    const roll = p.rollLevelUp();
    expect(roll.offers.length).toBeGreaterThanOrEqual(3);
    expect(roll.canDecline).toBe(true);
    const card = p.decline();
    expect(card.blessing.god).toBe('generic');
    expect(p.bondedGods).toHaveLength(0); // 婉拒不消耗结缘位
  });

  it('taking a god blessing bonds that god; after 3 bonds only bonded gods appear', () => {
    const p = pool();
    const godsSeen = new Set<GodId>();
    // 反复 roll 直到结缘 3 位不同神
    let guard = 0;
    while (p.bondedGods.length < 3 && guard++ < 200) {
      const roll = p.rollLevelUp();
      const godOffer = roll.offers.find((o) => o.god !== 'generic' && !p.bondedGods.includes(o.god as GodId));
      if (godOffer) {
        p.take(godOffer);
        godsSeen.add(godOffer.god as GodId);
      } else if (roll.offers.length > 0) {
        p.take(roll.offers[0]);
      }
    }
    expect(p.bondedGods).toHaveLength(3);
    for (let i = 0; i < 50; i++) {
      const roll = p.rollLevelUp();
      expect(roll.canDecline).toBe(false);
      for (const o of roll.offers) {
        if (o.god !== 'generic' && o.blessing.god !== 'duo') {
          expect(p.bondedGods).toContain(o.god);
        }
      }
    }
  });

  it('maxed blessings leave the pool', () => {
    const p = pool();
    // 手动灌满一个技能
    p.grant('fireball', 3);
    for (let i = 0; i < 100; i++) {
      const roll = p.rollLevelUp();
      expect(roll.offers.find((o) => o.blessing.id === 'fireball')).toBeUndefined();
      // 不选，直接重掷下一轮
    }
  });

  it('taking same blessing again levels it up', () => {
    const p = pool('level-up-seed');
    let leveled = false;
    for (let i = 0; i < 300 && !leveled; i++) {
      const roll = p.rollLevelUp();
      const offer = roll.offers.find((o) => o.blessing.id !== 'divineFavor' && o.god !== 'generic');
      if (!offer) continue;
      const before = p.owned.get(offer.blessing.id) ?? 0;
      p.take(offer);
      if (before > 0) {
        expect(p.owned.get(offer.blessing.id)).toBe(before + 1);
        leveled = true;
      }
    }
    expect(leveled).toBe(true);
  });

  it('duo enters pool only when both gods have >=2 blessings, then is pitied next roll', () => {
    const p = pool();
    p.grant('soulScythe', 1);
    p.grant('boneOrbit', 1);
    p.grant('fireball', 1);
    expect(p.availableDuos()).toHaveLength(0);
    p.grant('detonate', 1);
    // mors 2 + vulkan 2 → soulPyre 解锁
    expect(p.availableDuos().map((d) => d.id)).toContain('soulPyre');
    const roll = p.rollLevelUp();
    expect(roll.offers.some((o) => o.blessing.id === 'soulPyre')).toBe(true); // 保底
  });

  it('owned blessings get 1.5x weight (statistical)', () => {
    // 用大量种子统计：持有 soulScythe 后它出现的频率应显著高于未持有时
    const count = (grantFirst: boolean) => {
      let hits = 0;
      for (let s = 0; s < 300; s++) {
        const p = pool(`w${s}`);
        p.grant('boneOrbit', 1); // 结缘 mors
        if (grantFirst) p.grant('soulScythe', 1);
        const roll = p.rollLevelUp();
        if (roll.offers.some((o) => o.blessing.id === 'soulScythe')) hits++;
      }
      return hits;
    };
    expect(count(true)).toBeGreaterThan(count(false) * 1.15);
  });

  it('pool exhaustion degrades to consolation offers', () => {
    const p = pool();
    // 灌满所有技能
    for (const id of p.allIds()) p.grant(id, 99);
    const roll = p.rollLevelUp();
    expect(roll.offers.length).toBeGreaterThan(0);
    for (const o of roll.offers) {
      expect(['consolationGold', 'consolationHeal', 'consolationMagnet']).toContain(o.blessing.id);
    }
  });

  it('reroll changes the visiting god or offers deterministically', () => {
    const p = pool('reroll-seed');
    const a = p.rollLevelUp();
    const b = p.reroll();
    expect(b.offers.map((o) => o.blessing.id)).not.toEqual(a.offers.map((o) => o.blessing.id));
  });

  it('legendary only offered at high player level via rarity gate', () => {
    const p = pool();
    p.grant('soulScythe', 1);
    p.grant('boneOrbit', 1);
    // 传奇需要该神已有 >=3 个祝福才进池
    for (let i = 0; i < 80; i++) {
      const roll = p.rollLevelUp();
      expect(roll.offers.every((o) => !o.blessing.legendary)).toBe(true);
    }
    p.grant('reaperBreath', 1);
    let seen = false;
    for (let i = 0; i < 300 && !seen; i++) {
      const roll = p.rollLevelUp();
      if (roll.offers.some((o) => o.blessing.legendary)) seen = true;
    }
    expect(seen).toBe(true);
  });
});
