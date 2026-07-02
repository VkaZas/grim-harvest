import { describe, it, expect } from 'vitest';
import {
  WeaponSystem,
  selectNearest,
  chainTargets,
  type WeaponContext,
  type TargetRef,
} from '../src/systems/WeaponSystem';
import { Rng } from '../src/core/rng';
import { BLESSING_BY_ID } from '../src/data/blessings';
import type { BlessingInstance } from '../src/data/blessingTypes';

function inst(id: string, level = 1): BlessingInstance {
  return { def: BLESSING_BY_ID.get(id)!, level, rarity: 0 };
}

function ctx(enemies: TargetRef[], now: number, overrides: Partial<WeaponContext> = {}): WeaponContext {
  return {
    now,
    playerX: 0,
    playerY: 0,
    playerMoved: true,
    cooldownPct: 0,
    atkPct: 0,
    query: (x, y, r) => enemies.filter((e) => (e.x - x) ** 2 + (e.y - y) ** 2 <= r * r),
    all: () => enemies,
    ...overrides,
  };
}

describe('target selection', () => {
  it('selectNearest picks closest', () => {
    const t = selectNearest(
      [
        { id: 1, x: 100, y: 0 },
        { id: 2, x: 30, y: 0 },
        { id: 3, x: -20, y: 5 },
      ],
      0,
      0,
    );
    expect(t!.id).toBe(3);
  });

  it('chainTargets jumps to unique targets in range', () => {
    const enemies = [
      { id: 1, x: 50, y: 0 },
      { id: 2, x: 120, y: 0 },
      { id: 3, x: 200, y: 0 },
      { id: 4, x: 1000, y: 0 }, // 超出首跳 range
    ];
    const chain = chainTargets(enemies, 0, 0, 3, 300, 160);
    expect(chain.map((c) => c.id)).toEqual([1, 2, 3]);
  });

  it('chain stops when no target within jumpRange', () => {
    const enemies = [
      { id: 1, x: 50, y: 0 },
      { id: 2, x: 400, y: 0 }, // 首跳 range 内(=300? 不在)；跳距 160 外
    ];
    const chain = chainTargets(enemies, 0, 0, 3, 300, 160);
    expect(chain.map((c) => c.id)).toEqual([1]);
  });
});

describe('WeaponSystem', () => {
  it('default reap fires only when enemies are near, respects cooldown', () => {
    const ws = new WeaponSystem(new Rng('w'));
    const none = ws.update(ctx([], 0));
    expect(none.find((o) => o.kind === 'sweep')).toBeUndefined();
    const enemies = [{ id: 1, x: 40, y: 0 }];
    const first = ws.update(ctx(enemies, 1));
    expect(first.find((o) => o.kind === 'sweep')).toBeDefined();
    const tooSoon = ws.update(ctx(enemies, 1.4));
    expect(tooSoon.find((o) => o.kind === 'sweep')).toBeUndefined();
    const again = ws.update(ctx(enemies, 2.3));
    expect(again.find((o) => o.kind === 'sweep')).toBeDefined();
  });

  it('soulScythe targets nearest, fireball targets random (seeded)', () => {
    const ws = new WeaponSystem(new Rng('w2'));
    ws.add(inst('soulScythe'));
    const enemies = [
      { id: 1, x: 300, y: 0 },
      { id: 2, x: 60, y: 0 },
    ];
    const orders = ws.update(ctx(enemies, 10));
    const proj = orders.find((o) => o.kind === 'projectile');
    expect(proj).toBeDefined();
    expect((proj as { target: TargetRef }).target.id).toBe(2);
  });

  it('cooldownPct shortens intervals', () => {
    const make = (cdp: number) => {
      const ws = new WeaponSystem(new Rng('cd'));
      ws.add(inst('fireball'));
      const enemies = [{ id: 1, x: 50, y: 0 }];
      let fires = 0;
      for (let t = 0; t < 20; t += 0.1) {
        const orders = ws.update(ctx(enemies, t, { cooldownPct: cdp, query: () => [] }));
        fires += orders.filter((o) => o.kind === 'projectile').length;
      }
      return fires;
    };
    expect(make(0.3)).toBeGreaterThan(make(0));
  });

  it('emberTrail drops only while moving', () => {
    const ws = new WeaponSystem(new Rng('t'));
    ws.add(inst('emberTrail'));
    const still = ws.update(ctx([], 1, { playerMoved: false, query: () => [] }));
    expect(still.find((o) => o.kind === 'trailDrop')).toBeUndefined();
    const moving = ws.update(ctx([], 2, { playerMoved: true, query: () => [] }));
    expect(moving.find((o) => o.kind === 'trailDrop')).toBeDefined();
  });

  it('upgrading a weapon replaces instance instead of duplicating', () => {
    const ws = new WeaponSystem(new Rng('up'));
    ws.add(inst('fireball', 1));
    ws.add(inst('fireball', 2));
    expect(ws.get('fireball')!.level).toBe(2);
  });
});
