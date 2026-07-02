import { describe, it, expect } from 'vitest';
import { Rng } from '../src/core/rng';

describe('Rng', () => {
  it('same seed produces identical sequences', () => {
    const a = new Rng('harvest');
    const b = new Rng('harvest');
    for (let i = 0; i < 50; i++) {
      expect(a.between(0, 1)).toBe(b.between(0, 1));
    }
    expect(a.int(0, 100)).toBe(b.int(0, 100));
    expect(a.pick([1, 2, 3, 4, 5])).toBe(b.pick([1, 2, 3, 4, 5]));
  });

  it('different seeds diverge', () => {
    const a = new Rng('alpha');
    const b = new Rng('beta');
    const seqA = Array.from({ length: 10 }, () => a.between(0, 1));
    const seqB = Array.from({ length: 10 }, () => b.between(0, 1));
    expect(seqA).not.toEqual(seqB);
  });

  it('chance boundaries', () => {
    const r = new Rng('x');
    for (let i = 0; i < 20; i++) {
      expect(r.chance(0)).toBe(false);
      expect(r.chance(1)).toBe(true);
    }
  });

  it('int stays in inclusive range', () => {
    const r = new Rng('range');
    for (let i = 0; i < 200; i++) {
      const v = r.int(2, 5);
      expect(v).toBeGreaterThanOrEqual(2);
      expect(v).toBeLessThanOrEqual(5);
      expect(Number.isInteger(v)).toBe(true);
    }
  });

  it('shuffle is deterministic per seed and keeps elements', () => {
    const a = new Rng('s').shuffle([1, 2, 3, 4, 5, 6]);
    const b = new Rng('s').shuffle([1, 2, 3, 4, 5, 6]);
    expect(a).toEqual(b);
    expect([...a].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
