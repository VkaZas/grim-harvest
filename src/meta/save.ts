// 存档（spec §5/§9）：localStorage 优先，异常时降级为内存模式
const KEY = 'grimharvest_save';

export interface SaveData {
  version: number;
  gold: number;
  shopLevels: Record<string, number>;
  stats: { kills: number; bestTime: number; runs: number; wins: number };
  settings: { volume: number; shake: boolean; lowFx: boolean };
}

export function defaultSave(): SaveData {
  return {
    version: 1,
    gold: 0,
    shopLevels: {},
    stats: { kills: 0, bestTime: 0, runs: 0, wins: 0 },
    settings: { volume: 0.7, shake: true, lowFx: false },
  };
}

export function migrate(raw: unknown): SaveData {
  const d = defaultSave();
  if (typeof raw !== 'object' || raw === null) return d;
  const r = raw as Partial<SaveData>;
  if (typeof r.gold === 'number') d.gold = r.gold;
  if (r.shopLevels && typeof r.shopLevels === 'object') d.shopLevels = { ...r.shopLevels };
  if (r.stats && typeof r.stats === 'object') d.stats = { ...d.stats, ...r.stats };
  if (r.settings && typeof r.settings === 'object') d.settings = { ...d.settings, ...r.settings };
  return d;
}

export class SaveStore {
  degraded = false;
  private memory: SaveData | null = null;

  constructor(private storage: Storage | null = defaultStorage()) {}

  load(): SaveData {
    if (this.memory) return this.memory;
    if (!this.storage) {
      this.degraded = true;
      this.memory = defaultSave();
      return this.memory;
    }
    try {
      const raw = this.storage.getItem(KEY);
      this.memory = raw ? migrate(JSON.parse(raw)) : defaultSave();
    } catch {
      this.degraded = true;
      this.memory = defaultSave();
    }
    return this.memory;
  }

  persist(s: SaveData): void {
    this.memory = s;
    if (!this.storage || this.degraded) return;
    try {
      this.storage.setItem(KEY, JSON.stringify(s));
    } catch {
      this.degraded = true;
    }
  }
}

function defaultStorage(): Storage | null {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.getItem('__probe__');
      return localStorage;
    }
  } catch {
    // 隐身模式/禁用
  }
  return null;
}

export const saveStore = new SaveStore();
