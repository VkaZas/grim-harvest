// Seeded RNG（mulberry32）——逻辑层不依赖 Phaser，便于 Vitest 无头测试。
// 全游戏随机必须经此模块；禁止直接 Math.random()（全局约束）。

function hashSeed(seed: string): number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

export class Rng {
  private state: number;

  constructor(seed: string) {
    this.state = hashSeed(seed);
  }

  /** [0, 1) */
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  between(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** 整数，含两端 */
  int(min: number, max: number): number {
    return Math.floor(this.between(min, max + 1));
  }

  chance(p: number): boolean {
    if (p <= 0) return false;
    if (p >= 1) return true;
    return this.next() < p;
  }

  pick<T>(arr: T[]): T {
    return arr[this.int(0, arr.length - 1)];
  }

  shuffle<T>(arr: T[]): T[] {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
}

let runRng: Rng | null = null;
let runSeed = '';

export function initRunRng(seed?: string): Rng {
  runSeed = seed && seed.length > 0 ? seed : randomSeedString();
  runRng = new Rng(runSeed);
  return runRng;
}

export function getRunRng(): Rng {
  if (!runRng) throw new Error('run rng not initialized');
  return runRng;
}

export function getRunSeed(): string {
  return runSeed;
}

// 种子本身的生成允许用 Math.random——它发生在"局"开始之前，不参与局内逻辑
function randomSeedString(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 8; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}
