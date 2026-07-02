import { describe, it, expect, beforeEach } from 'vitest';
import { DamagePipeline, type DamageCtx } from '../src/systems/DamagePipeline';
import { StatusManager, type StatusHost } from '../src/systems/StatusManager';
import { Rng } from '../src/core/rng';

function host(overrides: Partial<StatusHost> = {}): StatusHost {
  return { id: 1, flags: {}, maxHp: 100, hp: 100, isElite: false, isBoss: false, ...overrides };
}

function ctx(overrides: Partial<DamageCtx> = {}): DamageCtx {
  return {
    base: 10,
    atkPct: 0,
    critChance: 0,
    critMult: 2,
    damageType: 'melee',
    source: 'player',
    procDepth: 0,
    ...overrides,
  };
}

describe('DamagePipeline', () => {
  let dp: DamagePipeline;
  let sm: StatusManager;
  let rng: Rng;

  beforeEach(() => {
    dp = new DamagePipeline();
    sm = new StatusManager();
    rng = new Rng('dmg-test');
  });

  it('bucket multiplication: base * (1+atk%) with no crit', () => {
    const r = dp.resolve(host(), ctx({ base: 10, atkPct: 0.5, critChance: 0 }), sm, rng);
    expect(r.amount).toBeCloseTo(15);
    expect(r.isCrit).toBe(false);
  });

  it('guaranteed crit against jolted target, consumes one stack', () => {
    const h = host();
    sm.apply(h, 'jolt', 2, 0);
    const r = dp.resolve(h, ctx({ critChance: 0 }), sm, rng);
    expect(r.isCrit).toBe(true);
    expect(r.amount).toBeCloseTo(20); // 10 * critMult 2
    expect(sm.stacks(h, 'jolt')).toBe(1);
  });

  it('joltPreserve keeps stacks on crit', () => {
    const h = host();
    sm.apply(h, 'jolt', 2, 0);
    dp.joltPreserve = true;
    const r = dp.resolve(h, ctx(), sm, rng);
    expect(r.isCrit).toBe(true);
    expect(sm.stacks(h, 'jolt')).toBe(2);
  });

  it('crit overflow: critChance 1.4 -> always crit with +0.2 critMult', () => {
    const r = dp.resolve(host(), ctx({ critChance: 1.4, critMult: 2 }), sm, rng);
    expect(r.isCrit).toBe(true);
    expect(r.amount).toBeCloseTo(10 * 2.2);
  });

  it('conditional modifiers multiply when condition holds', () => {
    const h = host();
    sm.apply(h, 'burn', 1, 0);
    dp.addModifier({ id: 'flameFocus', when: (t, _c, s) => s.has(t, 'burn'), mult: 1.3 });
    dp.addModifier({ id: 'plasma', when: (t, _c, s) => s.has(t, 'burn') && s.has(t, 'jolt'), mult: 1.5 });
    const r1 = dp.resolve(h, ctx(), sm, rng);
    expect(r1.amount).toBeCloseTo(13); // 只有 flameFocus 生效
    sm.apply(h, 'jolt', 1, 0);
    // jolt 使攻击必暴：10 * 1.3 * 1.5 * 2 = 39
    const r2 = dp.resolve(h, ctx(), sm, rng);
    expect(r2.amount).toBeCloseTo(39);
  });

  it('removeModifier works', () => {
    dp.addModifier({ id: 'x', when: () => true, mult: 2 });
    dp.removeModifier('x');
    const r = dp.resolve(host(), ctx(), sm, rng);
    expect(r.amount).toBeCloseTo(10);
  });

  it('crit chance is seeded-deterministic', () => {
    const a = new Rng('fixed');
    const b = new Rng('fixed');
    const dpA = new DamagePipeline();
    const dpB = new DamagePipeline();
    const seqA = Array.from({ length: 20 }, () => dpA.resolve(host(), ctx({ critChance: 0.5 }), sm, a).isCrit);
    const seqB = Array.from({ length: 20 }, () => dpB.resolve(host(), ctx({ critChance: 0.5 }), sm, b).isCrit);
    expect(seqA).toEqual(seqB);
    expect(seqA).toContain(true);
    expect(seqA).toContain(false);
  });
});
