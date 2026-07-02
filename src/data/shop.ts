// 祭坛商店（spec §5）：6 项永久升级
export interface ShopItem {
  id: string;
  nameZh: string;
  desc: string;
  maxLevel: number;
  /** 每级价格 */
  costs: number[];
  /** 每级效果值 */
  values: number[];
  icon: string;
}

export const SHOP_ITEMS: ShopItem[] = [
  {
    id: 'maxHp', nameZh: '生命祭坛', desc: '生命上限 +10/级', maxLevel: 5,
    costs: [20, 45, 90, 160, 260], values: [10, 20, 30, 40, 50], icon: 'shop_hp',
  },
  {
    id: 'atk', nameZh: '力量祭坛', desc: '攻击力 +5%/级', maxLevel: 5,
    costs: [25, 55, 110, 190, 300], values: [0.05, 0.1, 0.15, 0.2, 0.25], icon: 'shop_atk',
  },
  {
    id: 'armor', nameZh: '磐石祭坛', desc: '受击伤害 -1/级', maxLevel: 5,
    costs: [30, 60, 120, 200, 320], values: [1, 2, 3, 4, 5], icon: 'shop_armor',
  },
  {
    id: 'goldGain', nameZh: '贪婪祭坛', desc: '金币获取 +10%/级', maxLevel: 5,
    costs: [40, 80, 150, 250, 400], values: [0.1, 0.2, 0.3, 0.4, 0.5], icon: 'shop_gold',
  },
  {
    id: 'reroll', nameZh: '命运祭坛', desc: '每局重掷次数 +1/级', maxLevel: 3,
    costs: [60, 150, 320], values: [1, 2, 3], icon: 'shop_reroll',
  },
  {
    id: 'revive', nameZh: '不灭祭坛', desc: '每局可复活一次', maxLevel: 1,
    costs: [500], values: [1], icon: 'shop_revive',
  },
];

export const SHOP_BY_ID = new Map(SHOP_ITEMS.map((s) => [s.id, s]));
