import type { Rng } from '../core/rng';
import { BLESSINGS, BLESSING_BY_ID } from '../data/blessings';
import { GODS } from '../data/gods';
import type { BlessingDef, GodId } from '../data/blessingTypes';

export interface Offer {
  blessing: BlessingDef;
  rarity: 0 | 1 | 2;
  god: GodId | 'generic';
}

export interface LevelUpRoll {
  god: GodId | 'generic';
  offers: Offer[];
  canDecline: boolean;
}

const MAX_BONDS = 3;
const OWNED_WEIGHT = 1.5;
const ATTR_WEIGHT = 1 / 3;
const RARITY_WEIGHTS: [number, number, number] = [0.62, 0.28, 0.1];

// 池枯竭时的安慰选项（GameScene 对这些 id 做特殊处理）
const CONSOLATIONS: BlessingDef[] = [
  { id: 'consolationGold', god: 'generic', kind: 'modifier', nameZh: '金币袋', desc: '立刻获得 25 金币', icon: 'ic_gold', maxLevel: 99, levelValues: Array(99).fill(25), rarityScale: [1, 1, 1], statMods: {} },
  { id: 'consolationHeal', god: 'generic', kind: 'modifier', nameZh: '生命祝愿', desc: '回复 30% 生命', icon: 'ic_heal', maxLevel: 99, levelValues: Array(99).fill(0.3), rarityScale: [1, 1, 1], statMods: {} },
  { id: 'consolationMagnet', god: 'generic', kind: 'modifier', nameZh: '引魂灯', desc: '吸取全场灵魂', icon: 'ic_magnet', maxLevel: 99, levelValues: Array(99).fill(1), rarityScale: [1, 1, 1], statMods: {} },
];

/**
 * 奖池（spec §3.7/§3.8）：
 * - 结缘 <3 时每次升级随机一位神（可为新神）降临，可婉拒（拿属性卡，不消耗结缘位）
 * - 结缘满后只出已结缘神 + 通用 + 已解锁 Duo
 * - 已持有技能权重 ×1.5；属性卡权重 ×1/3；满级移出
 * - Duo 解锁后下一次 roll 必含（保底）
 * - 传奇需该神已有 ≥3 个祝福才进池
 */
export class BlessingPool {
  owned = new Map<string, number>(); // id → level
  bondedGods: GodId[] = [];
  private duoPity: string[] = [];
  private takenDuos = new Set<string>();
  private lastRoll: LevelUpRoll | null = null;

  constructor(private rng: Rng) {}

  allIds(): string[] {
    return BLESSINGS.map((b) => b.id);
  }

  /** 直接授予（宝箱/测试/开局） */
  grant(id: string, levels: number): void {
    const def = BLESSING_BY_ID.get(id);
    if (!def) throw new Error(`unknown blessing ${id}`);
    const cur = this.owned.get(id) ?? 0;
    this.owned.set(id, Math.min(def.maxLevel, cur + levels));
    if (def.god === 'duo') {
      this.takenDuos.add(def.id);
      this.duoPity = this.duoPity.filter((d) => d !== def.id);
    } else if (def.god !== 'generic' && !this.bondedGods.includes(def.god)) {
      if (this.bondedGods.length < MAX_BONDS) this.bondedGods.push(def.god);
    }
    this.refreshDuoUnlocks();
  }

  availableDuos(): BlessingDef[] {
    return BLESSINGS.filter((b) => {
      if (b.god !== 'duo' || !b.duoPair) return false;
      if (this.takenDuos.has(b.id) || this.owned.has(b.id)) return false;
      const [a, c] = b.duoPair;
      return this.countGodBlessings(a) >= 2 && this.countGodBlessings(c) >= 2;
    });
  }

  private countGodBlessings(god: GodId): number {
    let n = 0;
    for (const [id] of this.owned) {
      const def = BLESSING_BY_ID.get(id);
      if (def?.god === god) n++;
    }
    return n;
  }

  private refreshDuoUnlocks(): void {
    for (const d of this.availableDuos()) {
      if (!this.duoPity.includes(d.id)) this.duoPity.push(d.id);
    }
  }

  rollLevelUp(): LevelUpRoll {
    const bondsFull = this.bondedGods.length >= MAX_BONDS;
    // 选降临的神
    const godPool: (GodId | 'generic')[] = bondsFull
      ? [...this.bondedGods]
      : GODS.map((g) => g.id);
    const god = this.rng.pick(godPool);
    const offers = this.buildOffers(god);
    this.lastRoll = { god, offers, canDecline: !bondsFull };
    return this.lastRoll;
  }

  reroll(): LevelUpRoll {
    return this.rollLevelUp();
  }

  decline(): Offer {
    const attrs = BLESSINGS.filter((b) => b.god === 'generic' && b.id.startsWith('attr') && this.notMaxed(b));
    const pick = attrs.length > 0 ? this.rng.pick(attrs) : CONSOLATIONS[0];
    const offer: Offer = { blessing: pick, rarity: this.rollRarity(), god: 'generic' };
    this.takeInternal(offer, false);
    return offer;
  }

  take(o: Offer): void {
    this.takeInternal(o, true);
  }

  private takeInternal(o: Offer, bond: boolean): void {
    const def = o.blessing;
    if (def.id.startsWith('consolation')) return; // 安慰选项不入 owned
    const cur = this.owned.get(def.id) ?? 0;
    this.owned.set(def.id, Math.min(def.maxLevel, cur + 1));
    if (def.god === 'duo') {
      this.takenDuos.add(def.id);
      this.duoPity = this.duoPity.filter((d) => d !== def.id);
    } else if (bond && def.god !== 'generic' && !this.bondedGods.includes(def.god)) {
      if (this.bondedGods.length < MAX_BONDS) this.bondedGods.push(def.god);
    }
    this.refreshDuoUnlocks();
  }

  private notMaxed(b: BlessingDef): boolean {
    return (this.owned.get(b.id) ?? 0) < b.maxLevel;
  }

  private rollRarity(): 0 | 1 | 2 {
    const r = this.rng.next();
    if (r < RARITY_WEIGHTS[0]) return 0;
    if (r < RARITY_WEIGHTS[0] + RARITY_WEIGHTS[1]) return 1;
    return 2;
  }

  private buildOffers(god: GodId | 'generic'): Offer[] {
    const offers: Offer[] = [];
    // Duo 保底：解锁后下一次 roll 必含
    this.refreshDuoUnlocks();
    if (this.duoPity.length > 0) {
      const duo = BLESSING_BY_ID.get(this.duoPity[0])!;
      offers.push({ blessing: duo, rarity: 2, god: 'generic' });
    }

    // 候选：降临神的技能 + 通用
    const candidates: { def: BlessingDef; weight: number }[] = [];
    for (const b of BLESSINGS) {
      if (!this.notMaxed(b)) continue;
      if (b.god === 'duo') continue; // duo 只走保底
      let inScope = false;
      if (god !== 'generic' && b.god === god) {
        if (b.legendary && this.countGodBlessings(god) < 3) continue; // 传奇门槛
        inScope = true;
      }
      if (b.god === 'generic') inScope = true;
      if (!inScope) continue;
      let w = 1;
      if (b.god === 'generic' && b.id.startsWith('attr')) w *= ATTR_WEIGHT; // 只降权属性卡，众神之眷不稀释
      if (this.owned.has(b.id)) w *= OWNED_WEIGHT;
      candidates.push({ def: b, weight: w });
    }

    const want = 3 - offers.length;
    for (let i = 0; i < want && candidates.length > 0; i++) {
      const total = candidates.reduce((s, c) => s + c.weight, 0);
      let roll = this.rng.next() * total;
      let idx = 0;
      for (let j = 0; j < candidates.length; j++) {
        roll -= candidates[j].weight;
        if (roll <= 0) {
          idx = j;
          break;
        }
      }
      const picked = candidates.splice(idx, 1)[0];
      offers.push({
        blessing: picked.def,
        rarity: picked.def.legendary ? 2 : this.rollRarity(),
        god: picked.def.god === 'generic' ? 'generic' : (picked.def.god as GodId),
      });
    }

    // 池枯竭：不足 3 个时用安慰选项补齐
    while (offers.length < 3) {
      offers.push({
        blessing: CONSOLATIONS[offers.length % CONSOLATIONS.length],
        rarity: 0,
        god: 'generic',
      });
    }
    return offers;
  }
}
