import type { SaveData } from '../meta/save';
import { SHOP_BY_ID } from '../data/shop';
import type { BlessingInstance } from '../data/blessingTypes';

export interface PlayerStats {
  maxHp: number;
  atkPct: number;
  critChance: number;
  critMult: number;
  moveSpeed: number;
  armor: number;
  pickupRadius: number;
  cooldownPct: number;
  goldGain: number;
  joltPreserve: boolean;
  rerolls: number;
  revives: number;
}

const BASE: PlayerStats = {
  maxHp: 100,
  atkPct: 0,
  critChance: 0.05,
  critMult: 2,
  moveSpeed: 170,
  armor: 0,
  pickupRadius: 60,
  cooldownPct: 0,
  goldGain: 1,
  joltPreserve: false,
  rerolls: 0,
  revives: 0,
};

function shopValue(save: SaveData, id: string): number {
  const level = save.shopLevels[id] ?? 0;
  if (level <= 0) return 0;
  const item = SHOP_BY_ID.get(id);
  return item ? item.values[Math.min(level, item.maxLevel) - 1] : 0;
}

/** 局外商店 + 局内 modifier 祝福 → 玩家面板（每次祝福变更后重算） */
export function computeStats(save: SaveData, blessings: BlessingInstance[]): PlayerStats {
  const s: PlayerStats = { ...BASE };
  s.maxHp += shopValue(save, 'maxHp');
  s.atkPct += shopValue(save, 'atk');
  s.armor += shopValue(save, 'armor');
  s.goldGain += shopValue(save, 'goldGain');
  s.rerolls = shopValue(save, 'reroll');
  s.revives = shopValue(save, 'revive');

  for (const b of blessings) {
    if (b.def.kind !== 'modifier' || !b.def.statMods) continue;
    const v = b.def.levelValues[b.level - 1] * b.def.rarityScale[b.rarity];
    const m = b.def.statMods;
    if (m.atkPct) s.atkPct += v;
    if (m.critChance) s.critChance += v;
    if (m.critMult) s.critMult += v;
    if (m.cooldownPct) s.cooldownPct += v;
    if (m.moveSpeedPct) s.moveSpeed *= 1 + v;
    if (m.pickupPct) s.pickupRadius *= 1 + v;
    if (m.maxHpPct) s.maxHp = Math.round(s.maxHp * (1 + v));
    if (m.joltPreserve) s.joltPreserve = true;
  }
  s.cooldownPct = Math.min(0.5, s.cooldownPct);
  return s;
}
