import type { BlessingDef } from './blessingTypes';

// 全部祝福数据（spec §3.4-§3.6）。数值以"基础伤害 10"为锚点，levelValues 为主数值（伤害/治疗/乘区）。
// weapon 的行为由 WeaponSystem 按 weaponKey 实现；custom 动作由 GameScene runtime 按 key 实现。

const R: [number, number, number] = [1, 1.5, 2.2];

export const BLESSINGS: BlessingDef[] = [
  // ─── 莫尔斯（死神·收割/凋零）soul ───
  {
    id: 'soulScythe', god: 'mors', kind: 'weapon', nameZh: '灵魂镰刀',
    desc: '周期掷出穿透镰影，命中施加凋零', icon: 'ic_soulScythe',
    maxLevel: 3, levelValues: [14, 22, 34], rarityScale: R,
    weaponKey: 'soulScythe', weaponParams: { interval: 2.2, pierce: 6, speed: 420, status: 1 },
  },
  {
    id: 'deathWhisper', god: 'mors', kind: 'triggered', nameZh: '死亡低语',
    desc: '生命过低的凋零敌人被直接处决', icon: 'ic_deathWhisper',
    maxLevel: 3, levelValues: [1, 1, 1], rarityScale: R,
    trigger: 'ON_ENEMY_HP_CHANGED',
    condition: { targetHas: ['wither'], targetHpPctBelow: 0.15 },
    conditionHpPctByLevel: [0.15, 0.19, 0.23],
    actions: [{ kind: 'execute' }],
  },
  {
    id: 'reaperBreath', god: 'mors', kind: 'triggered', nameZh: '收割者之息',
    desc: '击杀回复生命，收割凋零敌人回复翻倍', icon: 'ic_reaperBreath',
    maxLevel: 3, levelValues: [1, 1.5, 2], rarityScale: R,
    trigger: 'ON_KILL', actions: [{ kind: 'custom', key: 'reaperBreath' }],
  },
  {
    id: 'boneOrbit', god: 'mors', kind: 'weapon', nameZh: '亡者之环',
    desc: '骷髅头环绕自身，接触造成伤害并施加凋零', icon: 'ic_boneOrbit',
    maxLevel: 3, levelValues: [8, 13, 20], rarityScale: R,
    weaponKey: 'boneOrbit', weaponParams: { count: 2, radius: 80, rotSpeed: 2.4, status: 1 },
  },
  {
    id: 'soulFlood', god: 'mors', kind: 'triggered', nameZh: '灵魂洪流',
    desc: '处决时释放灵魂冲击波', icon: 'ic_soulFlood',
    maxLevel: 3, levelValues: [18, 28, 42], rarityScale: R,
    trigger: 'ON_EXECUTE', actions: [{ kind: 'aoe', radius: 100, damageType: 'soul', applyStatus: 'wither', stacks: 1 }],
  },
  {
    id: 'reaperCall', god: 'mors', kind: 'triggered', nameZh: '死神降临', legendary: true,
    desc: '每 30 秒，凋零最深的敌人被死神亲自收走，凋零向周围传播', icon: 'ic_reaperCall',
    maxLevel: 1, levelValues: [40], rarityScale: R,
    trigger: 'ON_TIMER', interval: 30, actions: [{ kind: 'custom', key: 'reaperStrike' }],
  },

  // ─── 伏尔甘（火神·点燃/爆炸）fire ───
  {
    id: 'fireball', god: 'vulkan', kind: 'weapon', nameZh: '火球术',
    desc: '向随机敌人投掷火球，命中点燃', icon: 'ic_fireball',
    maxLevel: 3, levelValues: [16, 25, 38], rarityScale: R,
    weaponKey: 'fireball', weaponParams: { interval: 1.8, speed: 380, splash: 45, status: 2 },
  },
  {
    id: 'emberTrail', god: 'vulkan', kind: 'weapon', nameZh: '余烬之路',
    desc: '移动留下火焰路径，点燃踩过的敌人', icon: 'ic_emberTrail',
    maxLevel: 3, levelValues: [6, 10, 15], rarityScale: R,
    weaponKey: 'emberTrail', weaponParams: { dropInterval: 0.25, life: 2.5, radius: 26 },
  },
  {
    id: 'detonate', god: 'vulkan', kind: 'triggered', nameZh: '爆燃',
    desc: '点燃的敌人死亡时爆炸并蔓延点燃', icon: 'ic_detonate',
    maxLevel: 3, levelValues: [14, 22, 34], rarityScale: R,
    trigger: 'ON_KILL', condition: { targetHas: ['burn'] },
    actions: [{ kind: 'aoe', radius: 70, damageType: 'fire', applyStatus: 'burn', stacks: 2 }],
  },
  {
    id: 'lavaHeart', god: 'vulkan', kind: 'triggered', nameZh: '熔岩护心',
    desc: '受击时喷发火环点燃周围', icon: 'ic_lavaHeart',
    maxLevel: 3, levelValues: [16, 26, 40], rarityScale: R,
    trigger: 'ON_HURT', cooldown: 1,
    actions: [{ kind: 'aoe', radius: 110, damageType: 'fire', applyStatus: 'burn', stacks: 2 }],
  },
  {
    id: 'flameFocus', god: 'vulkan', kind: 'modifier', nameZh: '烈焰专注',
    desc: '对点燃的敌人伤害提升', icon: 'ic_flameFocus',
    maxLevel: 3, levelValues: [1.3, 1.45, 1.6], rarityScale: [1, 1, 1],
    condMult: { when: { targetHas: ['burn'] }, mult: 1.3 },
  },
  {
    id: 'meteor', god: 'vulkan', kind: 'triggered', nameZh: '陨星', legendary: true,
    desc: '每 20 秒召唤一轮陨石雨', icon: 'ic_meteor',
    maxLevel: 1, levelValues: [45], rarityScale: R,
    trigger: 'ON_TIMER', interval: 20, actions: [{ kind: 'custom', key: 'meteorRain' }],
  },

  // ─── 凯拉诺（雷神·感电/暴击）lightning/bolt ───
  {
    id: 'chainLightning', god: 'kaelano', kind: 'weapon', nameZh: '闪电链',
    desc: '闪电在敌人间跳跃，施加感电', icon: 'ic_chainLightning',
    maxLevel: 3, levelValues: [13, 20, 30], rarityScale: R,
    weaponKey: 'chainLightning', weaponParams: { interval: 2.0, jumps: 3, range: 300, jumpRange: 160, status: 1 },
  },
  {
    id: 'thunderRemnant', god: 'kaelano', kind: 'modifier', nameZh: '雷霆余韵',
    desc: '你的暴击不再消耗感电层数', icon: 'ic_thunderRemnant',
    maxLevel: 1, levelValues: [1], rarityScale: [1, 1, 1],
    statMods: { joltPreserve: true },
  },
  {
    id: 'stormMark', god: 'kaelano', kind: 'triggered', nameZh: '风暴印记',
    desc: '暴击时有几率引落雷并感电目标', icon: 'ic_stormMark',
    maxLevel: 3, levelValues: [15, 24, 36], rarityScale: R,
    trigger: 'ON_CRIT', chance: 0.5,
    actions: [
      { kind: 'damage', damageType: 'bolt' },
      { kind: 'applyStatus', status: 'jolt', stacks: 1 },
    ],
  },
  {
    id: 'staticField', god: 'kaelano', kind: 'weapon', nameZh: '静电场',
    desc: '周身电场周期性感电周围敌人', icon: 'ic_staticField',
    maxLevel: 3, levelValues: [5, 8, 12], rarityScale: R,
    weaponKey: 'staticField', weaponParams: { interval: 2.0, radius: 140, status: 1 },
  },
  {
    id: 'charged', god: 'kaelano', kind: 'modifier', nameZh: '充能',
    desc: '暴击伤害提升', icon: 'ic_charged',
    maxLevel: 3, levelValues: [0.5, 0.75, 1.0], rarityScale: [1, 1, 1],
    statMods: { critMult: 0.5 },
  },
  {
    id: 'skyfall', god: 'kaelano', kind: 'triggered', nameZh: '万雷天引', legendary: true,
    desc: '每 25 秒，所有感电的敌人同时遭落雷', icon: 'ic_skyfall',
    maxLevel: 1, levelValues: [30], rarityScale: R,
    trigger: 'ON_TIMER', interval: 25, actions: [{ kind: 'custom', key: 'skyfall' }],
  },

  // ─── 薇丝塔（守护·冰缓/护盾）frost ───
  {
    id: 'frostRing', god: 'vesta', kind: 'weapon', nameZh: '霜环',
    desc: '寒霜光环持续冰缓周围敌人', icon: 'ic_frostRing',
    maxLevel: 3, levelValues: [4, 7, 11], rarityScale: R,
    weaponKey: 'frostAura', weaponParams: { interval: 1.0, radius: 130 },
  },
  {
    id: 'thornShield', god: 'vesta', kind: 'weapon', nameZh: '荆棘壁垒',
    desc: '获得护盾；护盾存在时反弹接触伤害并冰缓', icon: 'ic_thornShield',
    maxLevel: 3, levelValues: [20, 32, 48], rarityScale: R,
    weaponKey: 'thornShield', weaponParams: { rechargeSec: 12, reflectMult: 1.0 },
  },
  {
    id: 'shatter', god: 'vesta', kind: 'triggered', nameZh: '碎冰',
    desc: '暴击冰缓的敌人使其碎裂，波及周围', icon: 'ic_shatter',
    maxLevel: 3, levelValues: [16, 25, 38], rarityScale: R,
    trigger: 'ON_CRIT', condition: { targetHas: ['chill'] },
    actions: [{ kind: 'aoe', radius: 60, damageType: 'frost' }],
  },
  {
    id: 'winterHeart', god: 'vesta', kind: 'modifier', nameZh: '凛冬之心',
    desc: '生命上限提升，且每 10 秒重铸一层护盾', icon: 'ic_winterHeart',
    maxLevel: 3, levelValues: [0.25, 0.35, 0.45], rarityScale: [1, 1, 1],
    statMods: { maxHpPct: 0.25 },
  },
  {
    id: 'glacialNova', god: 'vesta', kind: 'triggered', nameZh: '冰川新星',
    desc: '受伤时释放冰新星，冰缓并击退周围敌人', icon: 'ic_glacialNova',
    maxLevel: 3, levelValues: [14, 22, 34], rarityScale: R,
    trigger: 'ON_HURT', cooldown: 1, actions: [{ kind: 'custom', key: 'frostNova' }],
  },
  {
    id: 'absoluteZero', god: 'vesta', kind: 'triggered', nameZh: '绝对零度', legendary: true,
    desc: '每 30 秒冻结所有敌人（Boss 仅冰缓）', icon: 'ic_absoluteZero',
    maxLevel: 1, levelValues: [1], rarityScale: R,
    trigger: 'ON_TIMER', interval: 30, actions: [{ kind: 'custom', key: 'freezeAll' }],
  },

  // ─── 双神祝福（spec §3.5）───
  {
    id: 'soulPyre', god: 'duo', duoPair: ['mors', 'vulkan'], kind: 'triggered', nameZh: '焚魂',
    desc: '点燃的敌人死亡时向周围传播凋零', icon: 'ic_soulPyre',
    maxLevel: 1, levelValues: [1], rarityScale: [1, 1, 1],
    trigger: 'ON_KILL', condition: { targetHas: ['burn'] },
    actions: [{ kind: 'spreadStatus', status: 'wither', radius: 90, stacks: 2 }],
  },
  {
    id: 'finalVerdict', god: 'duo', duoPair: ['mors', 'kaelano'], kind: 'triggered', nameZh: '终末审判',
    desc: '处决触发落雷', icon: 'ic_finalVerdict',
    maxLevel: 1, levelValues: [30], rarityScale: [1, 1, 1],
    trigger: 'ON_EXECUTE',
    actions: [{ kind: 'aoe', radius: 70, damageType: 'bolt', applyStatus: 'jolt', stacks: 1 }],
  },
  {
    id: 'deadWinter', god: 'duo', duoPair: ['mors', 'vesta'], kind: 'triggered', nameZh: '亡者凛冬',
    desc: '施加凋零时同时冰缓；处决冰缓的敌人回复护盾', icon: 'ic_deadWinter',
    maxLevel: 1, levelValues: [1], rarityScale: [1, 1, 1],
    trigger: 'ON_STATUS_APPLIED', condition: { appliedStatus: 'wither' },
    actions: [{ kind: 'applyStatus', status: 'chill', stacks: 1 }],
  },
  {
    id: 'plasmaStorm', god: 'duo', duoPair: ['vulkan', 'kaelano'], kind: 'modifier', nameZh: '等离子风暴',
    desc: '同时点燃与感电的敌人受到的所有伤害提升 50%', icon: 'ic_plasmaStorm',
    maxLevel: 1, levelValues: [1.5], rarityScale: [1, 1, 1],
    condMult: { when: { targetHas: ['burn', 'jolt'] }, mult: 1.5 },
  },
  {
    id: 'steamBurst', god: 'duo', duoPair: ['vulkan', 'vesta'], kind: 'triggered', nameZh: '蒸汽爆发',
    desc: '冰缓的敌人被点燃时产生蒸汽爆炸', icon: 'ic_steamBurst',
    maxLevel: 1, levelValues: [26], rarityScale: [1, 1, 1],
    trigger: 'ON_STATUS_APPLIED', condition: { appliedStatus: 'burn', targetHas: ['chill'] },
    actions: [{ kind: 'aoe', radius: 70, damageType: 'frost' }],
  },
  {
    id: 'superconduct', god: 'duo', duoPair: ['kaelano', 'vesta'], kind: 'triggered', nameZh: '超导',
    desc: '落雷命中冰缓的敌人时分裂为 3 道小落雷', icon: 'ic_superconduct',
    maxLevel: 1, levelValues: [12], rarityScale: [1, 1, 1],
    trigger: 'ON_HIT', condition: { sourceDamageType: 'bolt', targetHas: ['chill'] },
    actions: [{ kind: 'custom', key: 'boltSplit' }],
  },

  // ─── 通用祝福（spec §3.6）───
  {
    id: 'divineFavor', god: 'generic', kind: 'modifier', nameZh: '众神之眷',
    desc: '敌人身上每有一种状态，你对它的伤害提升 15%', icon: 'ic_divineFavor',
    maxLevel: 3, levelValues: [0.15, 0.2, 0.25], rarityScale: [1, 1, 1],
    condMult: { when: { perStatusCount: true }, mult: 0.15 },
  },
  // 属性卡 levelValues 为累计值（computeStats 只读当前等级一档）
  {
    id: 'attrAtk', god: 'generic', kind: 'modifier', nameZh: '力量祭品',
    desc: '攻击力提升', icon: 'ic_attrAtk',
    maxLevel: 5, levelValues: [0.08, 0.16, 0.24, 0.32, 0.4], rarityScale: [1, 1.5, 2.2],
    statMods: { atkPct: 0.08 },
  },
  {
    id: 'attrSpeed', god: 'generic', kind: 'modifier', nameZh: '疾风祭品',
    desc: '移动速度提升', icon: 'ic_attrSpeed',
    maxLevel: 5, levelValues: [0.05, 0.1, 0.15, 0.2, 0.25], rarityScale: [1, 1.5, 2.2],
    statMods: { moveSpeedPct: 0.05 },
  },
  {
    id: 'attrCooldown', god: 'generic', kind: 'modifier', nameZh: '时光祭品',
    desc: '技能冷却缩短', icon: 'ic_attrCooldown',
    maxLevel: 5, levelValues: [0.06, 0.12, 0.18, 0.24, 0.3], rarityScale: [1, 1.5, 2.2],
    statMods: { cooldownPct: 0.06 },
  },
  {
    id: 'attrPickup', god: 'generic', kind: 'modifier', nameZh: '引魂祭品',
    desc: '拾取范围扩大', icon: 'ic_attrPickup',
    maxLevel: 5, levelValues: [0.2, 0.4, 0.6, 0.8, 1.0], rarityScale: [1, 1.5, 2.2],
    statMods: { pickupPct: 0.2 },
  },
  {
    id: 'attrCrit', god: 'generic', kind: 'modifier', nameZh: '锐利祭品',
    desc: '暴击几率提升', icon: 'ic_attrCrit',
    maxLevel: 5, levelValues: [0.05, 0.1, 0.15, 0.2, 0.25], rarityScale: [1, 1.5, 2.2],
    statMods: { critChance: 0.05 },
  },
];

export const BLESSING_BY_ID = new Map(BLESSINGS.map((b) => [b.id, b]));
