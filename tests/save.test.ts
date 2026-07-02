import { describe, it, expect, beforeEach } from 'vitest';
import { SaveStore, defaultSave, type SaveData } from '../src/meta/save';

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

class ExplodingStorage implements Storage {
  length = 0;
  clear() { throw new Error('nope'); }
  getItem(): string | null { throw new Error('nope'); }
  key() { return null; }
  removeItem() { throw new Error('nope'); }
  setItem() { throw new Error('nope'); }
}

describe('SaveStore', () => {
  let mem: MemoryStorage;

  beforeEach(() => {
    mem = new MemoryStorage();
  });

  it('returns defaults on empty storage', () => {
    const store = new SaveStore(mem);
    const s = store.load();
    expect(s.gold).toBe(0);
    expect(s.version).toBe(1);
    expect(store.degraded).toBe(false);
  });

  it('round-trips data', () => {
    const store = new SaveStore(mem);
    const s = store.load();
    s.gold = 123;
    s.shopLevels.atk = 2;
    store.persist(s);
    const again = new SaveStore(mem).load();
    expect(again.gold).toBe(123);
    expect(again.shopLevels.atk).toBe(2);
  });

  it('migrates unversioned/partial data', () => {
    mem.setItem('grimharvest_save', JSON.stringify({ gold: 50 }));
    const s = new SaveStore(mem).load();
    expect(s.gold).toBe(50);
    expect(s.version).toBe(1);
    expect(s.settings.volume).toBeDefined();
    expect(s.stats.runs).toBe(0);
  });

  it('corrupt json falls back to defaults without crashing', () => {
    mem.setItem('grimharvest_save', '{oops');
    const s = new SaveStore(mem).load();
    expect(s.gold).toBe(0);
  });

  it('degrades to in-memory mode when storage throws', () => {
    const store = new SaveStore(new ExplodingStorage());
    const s = store.load();
    expect(store.degraded).toBe(true);
    s.gold = 77;
    store.persist(s); // 不应抛异常
    expect(store.load().gold).toBe(77); // 内存内仍可读回
  });

  it('defaultSave produces independent objects', () => {
    const a: SaveData = defaultSave();
    const b: SaveData = defaultSave();
    a.shopLevels.atk = 5;
    expect(b.shopLevels.atk).toBeUndefined();
  });
});
