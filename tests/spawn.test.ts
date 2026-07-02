import { describe, it, expect } from 'vitest';
import { SpawnDirector } from '../src/systems/SpawnDirector';
import { SoulSystem } from '../src/systems/SoulSystem';
import { SpatialHash } from '../src/core/SpatialHash';
import { Rng } from '../src/core/rng';
import { SOUL_PARAMS } from '../src/data/souls';
import type { TimelineEvent } from '../src/data/waves';

function simulate(director: SpawnDirector, from: number, to: number, dt = 0.1) {
  const spawns: Record<string, number> = {};
  for (let t = from; t < to; t += dt) {
    for (const r of director.update(t, dt, 0, 400)) {
      spawns[r.type] = (spawns[r.type] ?? 0) + r.count;
    }
  }
  return spawns;
}

describe('SpawnDirector', () => {
  it('early phase spawns only zombies', () => {
    const d = new SpawnDirector(new Rng('spawn1'));
    const spawns = simulate(d, 0, 60);
    expect(Object.keys(spawns)).toEqual(['zombie']);
    expect(spawns.zombie).toBeGreaterThan(50); // 1.2/s * 60s
  });

  it('frenzy doubles the spawn rate between 3:00 and 3:30', () => {
    const d1 = new SpawnDirector(new Rng('f'));
    simulate(d1, 0, 179.9); // 推进到狂潮前
    const before = simulate(d1, 170, 179);
    const during = simulate(d1, 181, 190);
    const total = (s: Record<string, number>) => Object.values(s).reduce((a, b) => a + b, 0);
    expect(total(during)).toBeGreaterThan(total(before) * 1.5);
  });

  it('fires bells, elite, breather, boss events exactly once each', () => {
    const d = new SpawnDirector(new Rng('e'));
    const events: TimelineEvent[] = [];
    d.onEvent = (e) => events.push(e);
    simulate(d, 0, 725);
    expect(events.filter((e) => e.kind === 'bell')).toHaveLength(3);
    expect(events.filter((e) => e.kind === 'elite')).toHaveLength(3);
    expect(events.filter((e) => e.kind === 'breather')).toHaveLength(1);
    expect(events.filter((e) => e.kind === 'boss')).toHaveLength(1);
    // 再跑一遍不会重复触发
    simulate(d, 700, 730);
    expect(events.filter((e) => e.kind === 'boss')).toHaveLength(1);
  });

  it('stops spawning during breather and respects enemy cap', () => {
    const d = new SpawnDirector(new Rng('b'));
    simulate(d, 0, 700);
    const during = simulate(d, 700, 719);
    expect(Object.keys(during)).toHaveLength(0);
    const d2 = new SpawnDirector(new Rng('cap'));
    const atCap = d2.update(100, 1, 400, 400);
    expect(atCap).toHaveLength(0);
  });
});

describe('SoulSystem', () => {
  it('roughly rotRatio of souls are marked to rot', () => {
    const s = new SoulSystem(new Rng('souls'));
    let rotters = 0;
    for (let i = 0; i < 1000; i++) {
      if (s.spawn(0, 0, 1, 0).willRot) rotters++;
    }
    expect(rotters).toBeGreaterThan(1000 * SOUL_PARAMS.rotRatio * 0.8);
    expect(rotters).toBeLessThan(1000 * SOUL_PARAMS.rotRatio * 1.2);
  });

  it('walks the state machine: fresh -> warning -> ripe -> rotten', () => {
    const s = new SoulSystem(new Rng('sm'));
    let soul = s.spawn(0, 0, 1, 0);
    while (!soul.willRot) soul = s.spawn(0, 0, 1, 0);
    s.update(0.5);
    expect(soul.state).toBe('fresh');
    s.update(SOUL_PARAMS.rotTime - SOUL_PARAMS.warnTime + 0.1);
    expect(soul.state).toBe('warning');
    s.update(SOUL_PARAMS.rotTime - 0.5);
    expect(soul.state).toBe('ripe');
    const rotted = s.update(SOUL_PARAMS.rotTime + 0.01);
    expect(rotted.map((r) => r.id)).toContain(soul.id);
    expect(s.souls.has(soul.id)).toBe(false);
  });

  it('ripe pickup grants 1.5x xp; attracted souls never rot', () => {
    const s = new SoulSystem(new Rng('sm2'));
    let soul = s.spawn(0, 0, 2, 0);
    while (!soul.willRot) soul = s.spawn(0, 0, 2, 0);
    s.update(SOUL_PARAMS.rotTime - 0.5);
    expect(s.collect(soul.id)).toBeCloseTo(2 * SOUL_PARAMS.ripeXpMult);
    let soul2 = s.spawn(0, 0, 1, 0);
    while (!soul2.willRot) soul2 = s.spawn(0, 0, 1, 0);
    soul2.attracted = true;
    const rotted = s.update(100);
    expect(rotted.map((r) => r.id)).not.toContain(soul2.id);
  });

  it('onRot callback fires', () => {
    const s = new SoulSystem(new Rng('cb'));
    const got: number[] = [];
    s.onRot = (soul) => got.push(soul.id);
    let soul = s.spawn(5, 5, 1, 0);
    while (!soul.willRot) soul = s.spawn(5, 5, 1, 0);
    s.update(SOUL_PARAMS.rotTime + 1);
    expect(got).toContain(soul.id);
  });
});

describe('SpatialHash', () => {
  it('query returns entities within radius only', () => {
    const h = new SpatialHash(64);
    const ents = [
      { id: 1, x: 0, y: 0 },
      { id: 2, x: 50, y: 0 },
      { id: 3, x: 200, y: 0 },
      { id: 4, x: -60, y: -60 },
    ];
    h.rebuild(ents);
    const near = h.query(0, 0, 100).map((e) => e.id).sort();
    expect(near).toEqual([1, 2, 4]);
    expect(h.query(0, 0, 10).map((e) => e.id)).toEqual([1]);
  });

  it('handles negative coordinates and rebuild clears old data', () => {
    const h = new SpatialHash(64);
    h.rebuild([{ id: 1, x: -500, y: -500 }]);
    expect(h.query(-500, -500, 20)).toHaveLength(1);
    h.rebuild([]);
    expect(h.query(-500, -500, 20)).toHaveLength(0);
  });
});
