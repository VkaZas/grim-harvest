# Grim Harvest Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 实现并公网发布《Grim Harvest》——Phaser 3 幸存者类 Roguelite，一局 12 分钟，神明祝福构筑 + 灵魂过熟 + 神谕实况，最终产出可分享的公网 URL。

**Architecture:** 纯静态 SPA。逻辑层（EffectEngine/StatusManager/DamagePipeline/BlessingPool/save）与 Phaser 渲染层解耦，逻辑层 100% Vitest 覆盖 + 无头数值模拟；渲染层用 preview 工具实跑验证。素材由 `tools/gen_assets.py` 调 Gemini 预生成为静态 PNG。发布走 GitHub Pages。

**Tech Stack:** Phaser 3.87+ / TypeScript 5 / Vite 6 / Vitest 3 / Python 3 (Pillow, requests) / GitHub Pages

**Spec:** `docs/superpowers/specs/2026-07-01-grim-harvest-design.md`（本计划所有数值/规则以 spec 为准，任务中引用为 §N）

## Global Constraints

- 所有游戏内随机必须经 `core/rng.ts` 单例（seeded），禁止直接 `Math.random()`
- 时间线驱动只用 GameScene 累计时间，禁止 `Date.now()/performance.now()`
- update 中 delta 钳制 `Math.min(delta, 50)`
- 敌群分离不用 Arcade 物理（空间哈希+斥力）；对象池回收 `disableBody(true, true)`
- 伤害数字用 BitmapText 池；tint 仅用于受击闪白
- 数值全在 `src/data/`，逻辑文件不写魔法数字
- GEMINI_API_KEY 只走环境变量；`.gitignore` 排除任何含 key 的文件
- 每个任务结束必须 `npm test` 全绿 + `npx tsc --noEmit` 无错 + git commit

---

### Task 1: 项目脚手架

**Files:** Create: `package.json, vite.config.ts, tsconfig.json, vitest.config.ts, index.html, src/main.ts, src/scenes/BootScene.ts, .gitignore`

**Produces:** 可运行的空 Phaser 画布（1280x720 逻辑分辨率, Scale.FIT, 深色背景）；`npm run dev/build/test` 三命令可用。

- [ ] 初始化 npm 项目，装 phaser、typescript、vite、vitest
- [ ] `vite.config.ts` 设 `base: './'`（GitHub Pages 相对路径必需）
- [ ] `src/main.ts`：Phaser.Game 配置 `{ type: AUTO, width: 1280, height: 720, scale: { mode: FIT, autoCenter: CENTER_BOTH }, physics: { default: 'arcade' } }`
- [ ] 冒烟测试 `tests/smoke.test.ts`（expect(true)）验证 vitest 链路
- [ ] 验证：`npm run build` 成功、`npm test` 过、dev server 显示画布
- [ ] Commit: `chore: scaffold vite+phaser+vitest`

### Task 2: Seeded RNG

**Files:** Create: `src/core/rng.ts`, `tests/rng.test.ts`

**Produces:** `class Rng { constructor(seed: string); pick<T>(arr: T[]): T; chance(p: number): boolean; between(min,max): number; int(min,max): number; shuffle<T>(arr:T[]):T[] }`；`initRunRng(seed?: string): Rng`（无参时随机种子并记录）；`getRunSeed(): string`。URL `?seed=` 由 GameScene 读取传入。

- [ ] 失败测试：同种子两个 Rng 产生相同序列；不同种子不同；`chance(0)=false, chance(1)=true`
- [ ] 实现（内部包 `Phaser.Math.RandomDataGenerator` 或自写 mulberry32——测试环境无 Phaser 用 mulberry32，避免逻辑层依赖 Phaser）
- [ ] 测试过 → Commit: `feat: seeded rng core`

### Task 3: StatusManager（状态黑板）

**Files:** Create: `src/systems/StatusManager.ts`, `src/data/statusDefs.ts`, `tests/status.test.ts`

**Interfaces (Produces):**
```ts
type StatusId = 'wither'|'burn'|'jolt'|'chill';
interface EnemyFlags { noExecute?: boolean; noInstakill?: boolean; freezeImmune?: boolean; ccResist?: boolean; }
interface StatusHost { id: number; flags: EnemyFlags; maxHp: number; hp: number; isElite: boolean; isBoss: boolean; }
class StatusManager {
  apply(host: StatusHost, s: StatusId, stacks: number, now: number): void; // 叠层表&刷新规则见 spec §3.3
  stacks(host: StatusHost, s: StatusId): number;
  has(host: StatusHost, s: StatusId): boolean;
  statusCount(host: StatusHost): number;
  consumeStack(host: StatusHost, s: StatusId): void;   // 感电暴击消耗
  tick(hosts: StatusHost[], now: number, dtSec: number): TickDamage[]; // DoT 结算, 返回 {hostId, amount, damageType}
  onApply: (host, s: StatusId) => void; // ON_STATUS_APPLIED 出口
  clear(host: StatusHost): void;
}
```

- [ ] 失败测试：凋零 max 5 层；点燃 max 10；感电 max 3 且 consumeStack 递减；冰缓不叠层只刷新；过期移除；凋零对普通敌 0.8%×层/秒、对 isElite/isBoss 每秒封顶（`statusDefs.dotCapElite`）；freezeImmune 主机 apply('freeze') 无效
- [ ] 实现 + 测试过 → Commit: `feat: status blackboard with stack rules & immunity flags`

### Task 4: DamagePipeline

**Files:** Create: `src/systems/DamagePipeline.ts`, `tests/damage.test.ts`

**Interfaces (Produces):**
```ts
type DamageType = 'melee'|'fire'|'lightning'|'bolt'|'frost'|'soul'|'dot';
interface DamageCtx { base: number; atkPct: number; critChance: number; critMult: number; damageType: DamageType; source: 'player'|'proc'; procDepth: number; }
interface CalcModifier { id: string; when: (target: StatusHost, ctx: DamageCtx, sm: StatusManager) => boolean; mult: number; }
class DamagePipeline {
  addModifier(m: CalcModifier): void; removeModifier(id: string): void;
  resolve(target: StatusHost, ctx: DamageCtx, sm: StatusManager, rng: Rng): { amount: number; isCrit: boolean };
  // 规则: 感电目标必暴(消耗1层, 除非 joltPreserve=true); critChance>1 溢出部分 2:1 转 critMult
  joltPreserve: boolean; // 雷霆余韵开关
}
```

- [ ] 失败测试：分桶乘法正确性；感电目标必暴且层数-1；joltPreserve=true 时不消耗；critChance=1.4 → 有效暴率 1.0 且 critMult+0.2；两个满足条件的 modifier 相乘
- [ ] 实现 + 测试过 → Commit: `feat: damage pipeline with crit overflow & modifiers`

### Task 5: EffectEngine（事件队列 + 三类原型 + procDepth）

**Files:** Create: `src/systems/EffectEngine.ts`, `src/data/blessingTypes.ts`, `tests/engine.test.ts`

**Interfaces (Produces):**
```ts
type TriggerType = 'ON_HIT'|'ON_KILL'|'ON_CRIT'|'ON_HURT'|'ON_EXECUTE'|'ON_STATUS_APPLIED'|'ON_TIMER'|'ON_ENEMY_HP_CHANGED';
interface GameEvent { type: TriggerType; target?: StatusHost; source?: { damageType: DamageType; procDepth: number }; payload?: any; }
interface ActionRuntime { // 由 GameScene 注入的执行器
  dealDamage(target, base, damageType, procDepth): void;
  aoe(x, y, radius, base, damageType, status: StatusId|null, procDepth): void;
  applyStatus(target, s: StatusId, stacks): void;
  heal(n): void; spawnVfx(key, x, y): void; execute(target, procDepth): void;
}
class EffectEngine {
  constructor(sm: StatusManager, rng: Rng, runtime: ActionRuntime);
  addBlessing(b: BlessingInstance): void;   // triggered/modifier 注册; weapon 由 WeaponSystem 处理
  emit(e: GameEvent): void;                 // 入队
  flush(budget?: number): number;           // 帧末结算, 返回处理数, 默认预算 200, 超出留队
  // 规则: procDepth>=2 的事件产物不再入队新 proc; ON_HURT 效果内置 cooldown; execute→先 ON_EXECUTE 再 ON_KILL;
  //       noExecute 主机 execute() 降级为伤害; chance 经 rng.chance
}
```

- [ ] 失败测试（核心，至少 10 条）：ON_KILL 条件 `target.has('burn')` 满足才触发；chance=0.5 用固定种子断言；procDepth 链在 2 层截断（模拟超导+风暴印记不发散）；flush 预算 200 超出顺延；ON_HURT 1s CD 内只触发一次；execute 对 noExecute 目标不生效；处决目标依次收到 ON_EXECUTE→ON_KILL；ON_ENEMY_HP_CHANGED 在 DoT 跨过 15% 阈值时能驱动处决；ON_TIMER 按间隔触发
- [ ] 实现 + 测试过 → Commit: `feat: effect engine with proc guard & event queue`

### Task 6: 数据表（spec 全量内容落库）

**Files:** Create: `src/data/gods.ts, blessings.ts, duos.ts, enemies.ts, waves.ts, shop.ts, oracleLines.ts, souls.ts`

**Produces:** spec §3.4-§3.7 的 24 神技 + 6 Duo + 5 通用祝福；§6 时间线与敌人数值表（含 atk/hp/speed/flags/成长系数）；§5 商店 6 项；§2 灵魂参数 `{rotRatio:0.3, rotTime:8, ripeWindow:1.5, ripeXpMult:1.5}`；每神 24 条神谕台词（按触发事件分组）。每条 blessing 有 `nameZh, desc, icon, levelValues[3]`。

- [ ] 编写数据表（对照 spec 逐条录入，kind/trigger/condition/cooldown/chance 齐全）
- [ ] 一致性测试 `tests/data.test.ts`：每神恰 6 条含 1 legendary；Duo 的 godPair 有效；所有 blessing 的 levelValues 长度=maxLevel；waves 时间递增且含 3 次钟声+11:30 喘息+12:00 boss
- [ ] Commit: `feat: full content data tables`

### Task 7: BlessingPool（奖池/结缘/婉拒/Duo 保底）

**Files:** Create: `src/systems/BlessingPool.ts`, `tests/pool.test.ts`

**Interfaces (Produces):**
```ts
interface Offer { blessing: BlessingDef; rarity: 0|1|2; god: GodId; }
class BlessingPool {
  constructor(rng: Rng, owned: Map<string, number>, bondedGods: GodId[]);
  rollLevelUp(): { god: GodId; offers: Offer[]; canDecline: boolean };
  decline(): Offer;          // 婉拒 → 返回属性卡, 不消耗结缘位
  take(o: Offer): void;      // 更新 owned/bonded; 满级移池
  reroll(): { god: GodId; offers: Offer[] }; // 换神重掷
  notifyDuoUnlocked(duoId: string): void;    // 下次 roll 必含该 Duo
}
```

- [ ] 失败测试：结缘 <3 时可遇新神且 canDecline=true；满 3 后只出已结缘神；已持有技能权重×1.5（种子化统计 1000 次分布验证）；属性卡权重 1/3；满级移出；Duo 解锁后下次必出；池枯竭退化为金币/回血/磁铁
- [ ] 实现 + 测试过 → Commit: `feat: blessing pool with bond/decline/duo-pity`

### Task 8: 存档

**Files:** Create: `src/meta/save.ts`, `tests/save.test.ts`

**Produces:** `loadSave(): SaveData`（localStorage 异常→内存模式+`degraded:true`）；`persist(s: SaveData)`；`SaveData = {version:1, gold, shopLevels: Record<string,number>, stats:{kills,bestTime,runs}, settings:{volume, shake, lowFx}}`；`migrate(raw:any): SaveData`。

- [ ] 失败测试：空启动返回默认；version 缺失走 migrate；localStorage 抛异常时降级不 crash（mock storage）
- [ ] 实现 + 测试过 → Commit: `feat: save with fallback & migration`

### Task 9: 素材流水线与生成

**Files:** Create: `tools/gen_assets.py`, `tools/manifest.json`, `assets/**`（生成物）, `.gitignore` 追加 `tools/.cache`

**Produces:** manifest 驱动的生成器：每条目 `{id, prompt, grid:[cols,rows], size}` → 调 `gemini-3.1-flash-image`（key 取 `GEMINI_API_KEY`）→ 洋红抠图（阈值 距离#FF00FF <120 + 2px 形态学腐蚀清边）→ 切帧 → `assets/sprites/{id}_{n}.png` + 合并图集 json。素材清单按 spec §7 缩减规格：主角侧面 2 帧、4 敌 ×2 帧、怨灵(蝙蝠重 tint 不生成)、Boss 3 动作 ×2 帧、特效 10 组、4 神头像、31 图标、地面 tile+装饰 6 个、拾取物 3 个。

- [ ] 写 gen_assets.py（含失败重试 1 次、结果尺寸校验、洋红残留检测报警）
- [ ] 跑生成，人工查验输出图（Read 工具逐张看），不合格条目改 prompt 重跑；仍不合格记入 `tools/fallback_needed.txt` 用 CC0 包顶替
- [ ] Commit: `feat: asset pipeline + generated art`

### Task 10: GameScene 核心（移动/刷怪/拾取/灵魂过熟）

**Files:** Create: `src/scenes/GameScene.ts`, `src/systems/SpawnDirector.ts`, `src/systems/SoulSystem.ts`, `src/core/SpatialHash.ts`, `src/entities/Player.ts, Enemy.ts, Pickup.ts`, `tests/spawn.test.ts`, `tests/souls.test.ts`

**Interfaces:** Consumes Task 2/3/6。Produces: `SpawnDirector.update(gameTimeSec, spawn:(type,count)=>void)`（纯逻辑可测）；`SoulSystem.update(dt)` 状态机 `fresh→ripe→rotten→wraith`（纯逻辑可测：8s 腐熟、末 1.5s ripe、30% rotRatio 由 rng 决定、wraith 回调）；SpatialHash `query(x,y,r): Enemy[]`。

- [ ] 逻辑测试先行：SpawnDirector 按 waves.ts 时间线出正确批次（3:00 狂潮加倍、11:30 停止）；SoulSystem 状态机时序与比例
- [ ] GameScene：玩家 8 向移动、相机跟随、敌人对象池（500 上限）+ 追踪 AI + 空间哈希斥力、接触伤害（0.5s 无敌帧+闪白+击退）、灵魂/金币掉落与磁吸、经验升级触发回调、月相 HUD、无尽草地墓园背景（tile 平铺 + 装饰随机撒点）
- [ ] preview 实测：移动手感、100+ 敌不穿模不卡顿、灵魂腐熟变怨灵肉眼可辨
- [ ] Commit: `feat: game scene core loop`

### Task 11: 战斗集成（武器/触发/演出/Boss）

**Files:** Create: `src/systems/WeaponSystem.ts`, `src/systems/DamageNumbers.ts`, `src/entities/Boss.ts`, Modify: `GameScene.ts`

**Interfaces:** Consumes Task 3/4/5/6。WeaponSystem 实现 weapon 类原型：镰刀默认武器 + 火球/闪电链/环绕体/光环/地面火路/静电场（数据参数化，interval 走累计时间）；ActionRuntime 在 GameScene 落地（aoe 用 SpatialHash.query）；DamageNumbers BitmapText 池（上限 60，同目标 250ms 合并）。Boss 三招式状态机（冲锋预警线/扇形挥砍/召唤，flags 全开）。处决演出：hitstop 80ms（timeScale）+ 灰阶 + 镰影帧 + 灵魂飞行粒子。

- [ ] WeaponSystem 冷却/目标选择逻辑单测（无头：镰刀选最近、火球选随机、链电跳 3 目标不重复）
- [ ] 集成 EffectEngine：敌死→ON_KILL、暴击→ON_CRIT、受击→ON_HURT、DoT tick→ON_ENEMY_HP_CHANGED；flush 每帧末调用
- [ ] Boss 战 + 胜利/死亡流程到 ResultScene
- [ ] preview 实测：火神爆燃链式爆炸不掉帧；雷神落雷分裂被 procDepth 截断；处决手感"不是一个物种"；Boss 三招式可读可躲
- [ ] Commit: `feat: combat integration + boss`

### Task 12: UI 全家桶（升级/商店/暂停/结算/神谕）

**Files:** Create: `src/scenes/LevelUpOverlay.ts, MenuScene.ts, ResultScene.ts`, `src/systems/PauseManager.ts, OracleSystem.ts`, Modify: `GameScene.ts`

**Interfaces:** Consumes Task 5/6/7/8。PauseManager 引用计数 `pause(reason)/resume(reason)`，接管 overlay/Esc 菜单/失焦（`document.visibilitychange` + Phaser blur 事件）+ `sound.pauseAll`。LevelUpOverlay：神明立绘+身份、三选一卡牌（稀有度描边）、婉拒按钮（结缘<3 时）、重掷按钮（次数=局外等级）；宝箱复用。MenuScene：标题 + 祭坛商店 6 项（金币购买、等级 pip）+ 开始/每局种子显示。ResultScene：胜利/死亡、统计、金币结算、"再来一局"。OracleSystem：订阅 EffectEngine 事件，节流 8s + 优先级，头像+台词条淡入淡出。HUD 补齐：祝福托盘（按神分组图标）、Boss 血条。

- [ ] OracleSystem 节流与优先级逻辑单测
- [ ] 各场景实现 + 首局操作提示 + 低画质开关 + 音量设置落存档
- [ ] preview 实测完整局流程：菜单→购买→开局→升级→婉拒→宝箱→暂停→失焦切页→死亡→结算→金币入账→再开局
- [ ] Commit: `feat: full ui + oracle + pause`

### Task 13: 音频与打磨

**Files:** Create: `assets/audio/**`, `src/systems/AudioSystem.ts`, Modify: 各场景

- [ ] 下载 CC0 音效（Kenney impact/pickup/ui 包）+ 1 首暗黑氛围循环 BGM；首手势解锁；钟声音效（3 次钟声+午夜）
- [ ] Juice pass：受击屏震（可关）、拾取音阶递进、升级闪光、钟声全屏波纹
- [ ] Commit: `feat: audio & juice`

### Task 14: 平衡模拟与调参

**Files:** Create: `tests/balance.sim.test.ts`, Modify: `src/data/*`

- [ ] 无头模拟器：用真实 data 表跑 12 分钟时间线（固定种子矩阵 ×20）：断言裸角色存活 ≥6:00；标准火神构筑 6:00 DPS ≥4× 基础；Boss 战时长 60-120s 区间
- [ ] 手动试玩 ≥3 局（不同神系），记录体感问题，调 data 表直到模拟断言与体感都过
- [ ] Commit: `balance: tuned data tables with sim assertions`

### Task 15: 质量关卡（review agents）

- [ ] 派 code-review agent：全代码库正确性审查（重点 EffectEngine 边界、池回收泄漏、暂停状态机）；修复全部高危发现
- [ ] 派 design/playtest agent：按 spec 逐条验收 + 试玩体验报告；修复高价值发现
- [ ] 全测试重跑绿 → Commit: `fix: review findings`

### Task 16: 发布 GitHub Pages

- [ ] `npm run build` 产物本地 preview 验证（`npx vite preview` + 浏览器实测一整局）
- [ ] `gh repo create grim-harvest --public` 推送；配 Actions workflow（`actions/deploy-pages`，push main 触发 build+deploy）
- [ ] 等 Actions 绿 → 访问 `https://<user>.github.io/grim-harvest/` 实测完整一局（含存档持久化、`?seed=` 复现）
- [ ] 把 URL 报告给用户

## Self-Review 记录

- Spec 覆盖：§2 灵魂过熟→T10；§3 引擎→T3-5/7；§4 演出→T11/12/13；§5→T8/12；§6→T6/10/11；§7→T9；§8→T1/2/10；§9→T12；§10→各任务测试步+T14；发布→T16 ✓
- 类型一致性：StatusHost/DamageCtx/TriggerType 贯穿 T3-T5-T11 签名一致 ✓
- 无占位符：各任务均有具体验收断言与实测清单 ✓
