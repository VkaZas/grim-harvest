import { describe, it, expect } from 'vitest';
import { BLESSINGS } from '../src/data/blessings';
import { GODS } from '../src/data/gods';
import { SPAWN_PHASES, TIMELINE, RUN_DURATION } from '../src/data/waves';
import { ENEMIES, hpScale } from '../src/data/enemies';
import { SHOP_ITEMS } from '../src/data/shop';
import { ORACLE_LINES } from '../src/data/oracleLines';

describe('content data integrity', () => {
  it('every god has exactly 6 blessings including exactly 1 legendary', () => {
    for (const god of GODS) {
      const list = BLESSINGS.filter((b) => b.god === god.id);
      expect(list, god.id).toHaveLength(6);
      expect(list.filter((b) => b.legendary), god.id).toHaveLength(1);
    }
  });

  it('exactly 6 duos covering all god pairs', () => {
    const duos = BLESSINGS.filter((b) => b.god === 'duo');
    expect(duos).toHaveLength(6);
    const pairs = new Set(duos.map((d) => [...d.duoPair!].sort().join('+')));
    expect(pairs.size).toBe(6);
    for (const d of duos) {
      expect(d.duoPair).toBeDefined();
      expect(d.maxLevel).toBe(1);
    }
  });

  it('levelValues length matches maxLevel for all blessings', () => {
    for (const b of BLESSINGS) {
      expect(b.levelValues, b.id).toHaveLength(b.maxLevel);
    }
  });

  it('every blessing has a valid kind payload', () => {
    for (const b of BLESSINGS) {
      if (b.kind === 'weapon') expect(b.weaponKey, b.id).toBeDefined();
      if (b.kind === 'triggered') {
        expect(b.trigger, b.id).toBeDefined();
        expect(b.actions?.length, b.id).toBeGreaterThan(0);
        if (b.trigger === 'ON_TIMER') expect(b.interval, b.id).toBeGreaterThan(0);
      }
      if (b.kind === 'modifier') {
        expect(b.statMods || b.condMult, b.id).toBeDefined();
      }
    }
  });

  it('blessing ids are unique', () => {
    const ids = BLESSINGS.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('timeline is ordered, contains 3 bells, breather and boss', () => {
    let prev = -1;
    for (const e of TIMELINE) {
      expect(e.t).toBeGreaterThanOrEqual(prev);
      prev = e.t;
    }
    expect(TIMELINE.filter((e) => e.kind === 'bell')).toHaveLength(3);
    expect(TIMELINE.filter((e) => e.kind === 'breather')).toHaveLength(1);
    const boss = TIMELINE.find((e) => e.kind === 'boss');
    expect(boss?.t).toBe(RUN_DURATION);
  });

  it('spawn phases reference existing enemies and end with silence', () => {
    for (const p of SPAWN_PHASES) {
      for (const key of Object.keys(p.weights)) {
        expect(ENEMIES[key], key).toBeDefined();
      }
    }
    expect(SPAWN_PHASES[SPAWN_PHASES.length - 1].rate).toBe(0);
  });

  it('hp curve is flat early and steep late (review 修正 §3.9)', () => {
    expect(hpScale(270) / hpScale(0)).toBeLessThan(1.6);
    expect(hpScale(720) / hpScale(270)).toBeGreaterThan(4);
  });

  it('shop has 6 items with matching costs/values lengths', () => {
    expect(SHOP_ITEMS).toHaveLength(6);
    for (const s of SHOP_ITEMS) {
      expect(s.costs, s.id).toHaveLength(s.maxLevel);
      expect(s.values, s.id).toHaveLength(s.maxLevel);
    }
  });

  it('every god has oracle lines for level_up and declined', () => {
    for (const god of GODS) {
      expect(ORACLE_LINES[god.id].level_up?.length, god.id).toBeGreaterThan(0);
      expect(ORACLE_LINES[god.id].declined?.length, god.id).toBeGreaterThan(0);
    }
  });

  it('boss and elite have protective flags', () => {
    expect(ENEMIES.deathKnight.flags.noExecute).toBe(true);
    expect(ENEMIES.deathKnight.flags.freezeImmune).toBe(true);
    expect(ENEMIES.eliteKnight.flags.noInstakill).toBe(true);
  });
});
