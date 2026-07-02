import { describe, it, expect, beforeEach } from 'vitest';
import { EffectEngine, type ActionRuntime, type GameEvent } from '../src/systems/EffectEngine';
import { StatusManager, type StatusHost } from '../src/systems/StatusManager';
import { Rng } from '../src/core/rng';
import type { ActionDef, BlessingDef, BlessingInstance } from '../src/data/blessingTypes';

function host(overrides: Partial<StatusHost> = {}): StatusHost {
  return { id: 1, flags: {}, maxHp: 100, hp: 100, isElite: false, isBoss: false, ...overrides };
}

function inst(def: Partial<BlessingDef>): BlessingInstance {
  return {
    def: {
      id: def.id ?? 'test',
      god: 'mors',
      kind: 'triggered',
      nameZh: '测试',
      desc: '',
      icon: '',
      maxLevel: 3,
      levelValues: [10, 15, 20],
      rarityScale: [1, 1.5, 2.2],
      ...def,
    } as BlessingDef,
    level: 1,
    rarity: 0,
  };
}

interface Recorded {
  action: ActionDef;
  event: GameEvent;
  magnitude: number;
  procDepth: number;
}

class MockRuntime implements ActionRuntime {
  ran: Recorded[] = [];
  executed: { target: StatusHost; procDepth: number }[] = [];
  runAction(action: ActionDef, event: GameEvent, mag: number, procDepth: number): void {
    this.ran.push({ action, event, magnitude: mag, procDepth });
  }
  executeKill(target: StatusHost, _event: GameEvent, procDepth: number): void {
    this.executed.push({ target, procDepth });
  }
}

describe('EffectEngine', () => {
  let sm: StatusManager;
  let rng: Rng;
  let rt: MockRuntime;
  let ee: EffectEngine;

  beforeEach(() => {
    sm = new StatusManager();
    rng = new Rng('engine');
    rt = new MockRuntime();
    ee = new EffectEngine(sm, rng, rt);
  });

  it('ON_KILL with burn condition only fires on burning targets', () => {
    ee.addBlessing(
      inst({
        id: 'detonate',
        trigger: 'ON_KILL',
        condition: { targetHas: ['burn'] },
        actions: [{ kind: 'aoe', radius: 60, damageType: 'fire', applyStatus: 'burn' }],
      }),
    );
    const cold = host({ id: 1 });
    const hot = host({ id: 2 });
    sm.apply(hot, 'burn', 1, 0);
    ee.emit({ type: 'ON_KILL', now: 0, target: cold });
    ee.emit({ type: 'ON_KILL', now: 0, target: hot });
    ee.flush();
    expect(rt.ran).toHaveLength(1);
    expect(rt.ran[0].event.target!.id).toBe(2);
  });

  it('chance gate is seeded-deterministic', () => {
    const run = (seed: string) => {
      const r = new Rng(seed);
      const rt2 = new MockRuntime();
      const e2 = new EffectEngine(new StatusManager(), r, rt2);
      e2.addBlessing(
        inst({
          id: 'stormMark',
          trigger: 'ON_CRIT',
          chance: 0.5,
          actions: [{ kind: 'damage', damageType: 'bolt' }],
        }),
      );
      for (let i = 0; i < 40; i++) e2.emit({ type: 'ON_CRIT', now: i, target: host() });
      e2.flush(1000);
      return rt2.ran.length;
    };
    const a = run('fixed-seed');
    const b = run('fixed-seed');
    expect(a).toBe(b);
    expect(a).toBeGreaterThan(5);
    expect(a).toBeLessThan(35);
  });

  it('handlers do not fire for events at procDepth >= 2', () => {
    ee.addBlessing(
      inst({ id: 'chain', trigger: 'ON_HIT', actions: [{ kind: 'damage', damageType: 'bolt' }] }),
    );
    ee.emit({ type: 'ON_HIT', now: 0, target: host(), source: { damageType: 'bolt', procDepth: 0 } });
    ee.emit({ type: 'ON_HIT', now: 0, target: host(), source: { damageType: 'bolt', procDepth: 1 } });
    ee.emit({ type: 'ON_HIT', now: 0, target: host(), source: { damageType: 'bolt', procDepth: 2 } });
    ee.flush();
    expect(rt.ran).toHaveLength(2);
    expect(rt.ran[0].procDepth).toBe(1); // 深度 0 事件的产物是深度 1
    expect(rt.ran[1].procDepth).toBe(2); // 深度 1 事件的产物是深度 2（到此为止）
  });

  it('flush respects budget and defers remainder', () => {
    ee.addBlessing(
      inst({ id: 'any', trigger: 'ON_HIT', actions: [{ kind: 'damage', damageType: 'melee' }] }),
    );
    for (let i = 0; i < 300; i++) ee.emit({ type: 'ON_HIT', now: 0, target: host() });
    const processed = ee.flush(200);
    expect(processed).toBe(200);
    expect(ee.queueLength).toBe(100);
    ee.flush(200);
    expect(ee.queueLength).toBe(0);
    expect(rt.ran).toHaveLength(300);
  });

  it('ON_HURT has implicit 1s cooldown', () => {
    ee.addBlessing(
      inst({ id: 'lavaHeart', trigger: 'ON_HURT', actions: [{ kind: 'aoe', radius: 80, damageType: 'fire' }] }),
    );
    ee.emit({ type: 'ON_HURT', now: 0 });
    ee.flush();
    ee.emit({ type: 'ON_HURT', now: 0.5 });
    ee.flush();
    expect(rt.ran).toHaveLength(1);
    ee.emit({ type: 'ON_HURT', now: 1.1 });
    ee.flush();
    expect(rt.ran).toHaveLength(2);
  });

  it('execute action is blocked on noExecute targets, fallback runs instead', () => {
    ee.addBlessing(
      inst({
        id: 'reap',
        trigger: 'ON_ENEMY_HP_CHANGED',
        condition: { targetHas: ['wither'], targetHpPctBelow: 0.15 },
        actions: [{ kind: 'execute', fallback: { kind: 'damage', damageType: 'soul' } }],
      }),
    );
    const boss = host({ id: 9, isBoss: true, flags: { noExecute: true }, hp: 10, maxHp: 100 });
    sm.apply(boss, 'wither', 1, 0);
    ee.emit({ type: 'ON_ENEMY_HP_CHANGED', now: 0, target: boss });
    ee.flush();
    expect(rt.executed).toHaveLength(0);
    expect(rt.ran).toHaveLength(1);
    expect(rt.ran[0].action.kind).toBe('damage');
  });

  it('execute threshold halves for elites', () => {
    ee.addBlessing(
      inst({
        id: 'reap',
        trigger: 'ON_ENEMY_HP_CHANGED',
        condition: { targetHas: ['wither'], targetHpPctBelow: 0.15 },
        actions: [{ kind: 'execute' }],
      }),
    );
    const elite10 = host({ id: 5, isElite: true, hp: 10, maxHp: 100 });
    const elite6 = host({ id: 6, isElite: true, hp: 6, maxHp: 100 });
    sm.apply(elite10, 'wither', 1, 0);
    sm.apply(elite6, 'wither', 1, 0);
    ee.emit({ type: 'ON_ENEMY_HP_CHANGED', now: 0, target: elite10 }); // 10% > 7.5% 不处决
    ee.emit({ type: 'ON_ENEMY_HP_CHANGED', now: 0, target: elite6 }); // 6% < 7.5% 处决
    ee.flush();
    expect(rt.executed).toHaveLength(1);
    expect(rt.executed[0].target.id).toBe(6);
  });

  it('FIFO ordering: ON_EXECUTE handled before ON_KILL for same death', () => {
    const order: string[] = [];
    ee.addBlessing(
      inst({ id: 'soulFlood', trigger: 'ON_EXECUTE', actions: [{ kind: 'custom', key: 'flood' }] }),
    );
    ee.addBlessing(
      inst({ id: 'reaperBreath', trigger: 'ON_KILL', actions: [{ kind: 'custom', key: 'breath' }] }),
    );
    rt.runAction = (a) => order.push((a as { kind: 'custom'; key: string }).key);
    const h = host();
    ee.emit({ type: 'ON_EXECUTE', now: 0, target: h });
    ee.emit({ type: 'ON_KILL', now: 0, target: h });
    ee.flush();
    expect(order).toEqual(['flood', 'breath']);
  });

  it('ON_TIMER fires on interval via update()', () => {
    ee.addBlessing(
      inst({ id: 'meteor', trigger: 'ON_TIMER', interval: 20, actions: [{ kind: 'custom', key: 'meteor' }] }),
    );
    ee.update(10);
    ee.flush();
    expect(rt.ran).toHaveLength(0);
    ee.update(20.1);
    ee.flush();
    expect(rt.ran).toHaveLength(1);
    ee.update(30);
    ee.flush();
    expect(rt.ran).toHaveLength(1);
    ee.update(40.2);
    ee.flush();
    expect(rt.ran).toHaveLength(2);
  });

  it('ON_STATUS_APPLIED with appliedStatus + targetHas (蒸汽爆发)', () => {
    ee.addBlessing(
      inst({
        id: 'steamBurst',
        trigger: 'ON_STATUS_APPLIED',
        condition: { appliedStatus: 'burn', targetHas: ['chill'] },
        actions: [{ kind: 'aoe', radius: 70, damageType: 'frost' }],
      }),
    );
    const chilled = host({ id: 11 });
    sm.apply(chilled, 'chill', 1, 0);
    ee.emit({ type: 'ON_STATUS_APPLIED', now: 0, target: chilled, appliedStatus: 'chill' });
    ee.flush();
    expect(rt.ran).toHaveLength(0); // 施加的是 chill 不是 burn
    ee.emit({ type: 'ON_STATUS_APPLIED', now: 0, target: chilled, appliedStatus: 'burn' });
    ee.flush();
    expect(rt.ran).toHaveLength(1);
  });

  it('sourceDamageType condition (超导 requires bolt)', () => {
    ee.addBlessing(
      inst({
        id: 'superconduct',
        trigger: 'ON_HIT',
        condition: { sourceDamageType: 'bolt', targetHas: ['chill'] },
        actions: [{ kind: 'custom', key: 'split' }],
      }),
    );
    const chilled = host({ id: 12 });
    sm.apply(chilled, 'chill', 1, 0);
    ee.emit({ type: 'ON_HIT', now: 0, target: chilled, source: { damageType: 'lightning', procDepth: 0 } });
    ee.emit({ type: 'ON_HIT', now: 0, target: chilled, source: { damageType: 'bolt', procDepth: 0 } });
    ee.flush();
    expect(rt.ran).toHaveLength(1);
  });

  it('magnitude scales with level and rarity', () => {
    const b = inst({ id: 'scaled', trigger: 'ON_HIT', actions: [{ kind: 'damage', damageType: 'fire' }] });
    b.level = 2;
    b.rarity = 2;
    ee.addBlessing(b);
    ee.emit({ type: 'ON_HIT', now: 0, target: host() });
    ee.flush();
    expect(rt.ran[0].magnitude).toBeCloseTo(15 * 2.2);
  });
});
