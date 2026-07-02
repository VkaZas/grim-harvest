import type { GodId } from './blessingTypes';

// 神谕实况台词（spec §4.1）。key 为触发场景，OracleSystem 按场景+结缘状态抽取。
export type OracleEvent =
  | 'crit_streak'      // 连续暴击
  | 'execute_milestone' // 处决数达标
  | 'burn_chain'       // 点燃连锁爆炸
  | 'low_hp'           // 玩家血量 <20%
  | 'level_up'         // 升级选了本神
  | 'declined'         // 玩家婉拒了本神
  | 'duo_unlocked'     // 双神祝福解锁
  | 'elite_killed'
  | 'boss_start'
  | 'wraith_spawned'   // 灵魂腐熟成怨灵
  | 'freeze_all';

export const ORACLE_LINES: Record<GodId, Partial<Record<OracleEvent, string[]>>> = {
  mors: {
    execute_milestone: [
      '第五十个。不多，不少。',
      '账本又厚了一页。',
      '他们的名字，我都记下了。',
    ],
    wraith_spawned: [
      '你落下了一个灵魂。它现在来找你了。',
      '收割不及时，庄稼会烂在地里。',
      '渎职。扣你薪水。',
    ],
    low_hp: ['你的名字还不在我的账本上。继续。', '还不到你躺下的时候。', '疼吗？死更疼。'],
    level_up: ['镰刀要快，心要冷。', '很好。夜还长。', '收下吧。利息照算。', '你越来越像我了。'],
    crit_streak: ['干净利落。我欣赏。'],
    freeze_all: ['安静。适合盘点。'],
    declined: ['……我会记住这次冷落。', '哼。'],
    duo_unlocked: ['诸神的力量在你身上交汇。有趣。'],
    boss_start: ['那家伙欠我一条命。替我收回来。'],
    elite_killed: ['大鱼。账本上值三页。'],
  },
  vulkan: {
    burn_chain: ['烧！烧光他们！哈哈哈哈！', '这才叫篝火晚会！', '再旺一点！我要看到白烟！'],
    level_up: ['火苗认主了，孩子！', '把夜点亮！', '好眼光！烧就完了！', '这份热情我喜欢！'],
    crit_streak: ['砸得响！再砸！'],
    execute_milestone: ['干脆！像我锻的刀！'],
    wraith_spawned: ['喂，你东西掉了。还长牙了。'],
    low_hp: ['别死在冷风里，那样太丢火神的脸！'],
    declined: ['你会后悔的，冷血的家伙。'],
    duo_unlocked: ['我的火焰和别家的把戏？勉强凑合！'],
    boss_start: ['把那铁罐头烧成铁水！'],
    elite_killed: ['烧得漂亮！'],
    freeze_all: ['冰？呸。俗气。'],
  },
  kaelano: {
    crit_streak: ['漂亮！再来一道！', '雷霆从不落空！', '你听见天空的掌声了吗！'],
    level_up: ['风暴选中了你！', '充电完毕！', '来点火花！', '今夜适合放电！'],
    burn_chain: ['火配电，绝了！'],
    execute_milestone: ['快准狠！雷都追不上你！'],
    freeze_all: ['冻住了？那正好劈个够！'],
    low_hp: ['站稳！雷不劈躺着的人！'],
    declined: ['连闪电都敢拒绝？胆子不小。'],
    duo_unlocked: ['风暴与万物相性极佳！'],
    boss_start: ['给他一点天罚的滋味！'],
    elite_killed: ['轰得干脆！'],
  },
  vesta: {
    low_hp: ['撑住，我的盾还在你身上。', '深呼吸。活下去比杀戮重要。'],
    freeze_all: ['安静了。趁现在。'],
    level_up: ['愿寒霜护你周全。', '我会看着你的背后。', '别逞强，带上它。', '慢下来的敌人，伤不了你。'],
    crit_streak: ['稳住，别得意忘形。'],
    burn_chain: ['小心别烧到自己……'],
    execute_milestone: ['愿它们安息。'],
    declined: ['……保重。我依然会为你祈祷。'],
    duo_unlocked: ['守护与利刃，本就该在一起。'],
    boss_start: ['小心它的冲锋。看清预警线再动。'],
    elite_killed: ['威胁解除。做得好。'],
    wraith_spawned: ['那个灵魂在哭。快让它安息。'],
  },
};

/** 全局节流：两条神谕之间的最小间隔（秒） */
export const ORACLE_MIN_INTERVAL = 8;
/** 事件优先级（高者可打断展示队列） */
export const ORACLE_PRIORITY: Record<OracleEvent, number> = {
  boss_start: 10,
  duo_unlocked: 9,
  freeze_all: 6,
  wraith_spawned: 5,
  low_hp: 7,
  execute_milestone: 4,
  burn_chain: 4,
  crit_streak: 3,
  elite_killed: 5,
  level_up: 2,
  declined: 6,
};
