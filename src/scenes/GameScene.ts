import Phaser from 'phaser';
import { Rng, initRunRng } from '../core/rng';
import { SpatialHash } from '../core/SpatialHash';
import { DAMAGE_COLORS } from '../core/textures';
import { Enemy } from '../entities/Enemy';
import { StatusManager } from '../systems/StatusManager';
import { DamagePipeline, type DamageType } from '../systems/DamagePipeline';
import { EffectEngine, type ActionRuntime, type GameEvent } from '../systems/EffectEngine';
import { SpawnDirector } from '../systems/SpawnDirector';
import { SoulSystem, type Soul } from '../systems/SoulSystem';
import { BlessingPool, type Offer } from '../systems/BlessingPool';
import { WeaponSystem, type FireOrder } from '../systems/WeaponSystem';
import { DamageNumbers } from '../systems/DamageNumbers';
import { computeStats, type PlayerStats } from '../systems/PlayerStats';
import { OracleSystem } from '../systems/OracleSystem';
import { saveStore } from '../meta/save';
import { audio } from '../systems/AudioSystem';
import { ENEMIES, hpScale, atkScale } from '../data/enemies';
import { xpForLevel } from '../data/souls';
import { MAX_ENEMIES, RUN_DURATION, FRENZY_SOUL_MULT } from '../data/waves';
import { CHILL_SLOW, CHILL_SLOW_BOSS, type StatusId } from '../data/statusDefs';
import { GOD_BY_ID } from '../data/gods';
import { magnitude, type ActionDef, type BlessingInstance } from '../data/blessingTypes';
import { BLESSING_BY_ID } from '../data/blessings';

interface Projectile {
  sprite: Phaser.GameObjects.Sprite;
  vx: number;
  vy: number;
  damage: number;
  damageType: DamageType;
  pierce: number;
  splash: number;
  status?: StatusId;
  statusStacks: number;
  hit: Set<number>;
  life: number;
  fromEnemy: boolean;
}

interface EmberPatch {
  sprite: Phaser.GameObjects.Image;
  x: number;
  y: number;
  radius: number;
  damage: number;
  expiresAt: number;
  nextTick: number;
}

type BossState = 'entrance' | 'chase' | 'telegraph' | 'charge' | 'slash' | 'summon';

export class GameScene extends Phaser.Scene {
  // 时间（全局约束：只用累计时间）
  private gameTime = 0;
  private statusTickAt = 0;

  private rng!: Rng;
  private sm!: StatusManager;
  private dp!: DamagePipeline;
  private engine!: EffectEngine;
  private director!: SpawnDirector;
  private souls!: SoulSystem;
  private pool!: BlessingPool;
  private weapons!: WeaponSystem;
  private hash!: SpatialHash<Enemy>;
  private dmgNums!: DamageNumbers;
  private oracle!: OracleSystem;

  private stats!: PlayerStats;
  private modifierInstances: BlessingInstance[] = [];

  // 玩家
  private player!: Phaser.GameObjects.Sprite;
  private hp = 100;
  private shield = 0;
  private shieldSprite!: Phaser.GameObjects.Image;
  private xp = 0;
  private level = 1;
  private iframeUntil = 0;
  private facing = 1;
  private moved = false;
  private revivesLeft = 0;
  private rerollsLeft = 0;

  // 实体池
  private enemies: Enemy[] = [];
  private enemyGroup!: Phaser.GameObjects.Group;
  private projectiles: Projectile[] = [];
  private patches: EmberPatch[] = [];
  private soulSprites = new Map<number, Phaser.GameObjects.Image>();
  private goldDrops: { sprite: Phaser.GameObjects.Image; value: number }[] = [];
  private orbitSkulls: Phaser.GameObjects.Image[] = [];
  private orbitAngle = 0;
  private orbitInstance: BlessingInstance | null = null;
  private thornInstance: BlessingInstance | null = null;
  private chest: Phaser.GameObjects.Image | null = null;

  // Boss
  private boss: Enemy | null = null;
  private bossState: BossState = 'chase';
  private hitstopFrames = 0;
  private lastHitBy = '';
  private shownHints = new Set<string>();
  /** 死亡敌人的状态黑板延迟到帧末 flush 后回收（否则击杀触发器读不到状态） */
  private pendingRelease: number[] = [];
  private overlayPending = false;
  private bossStateUntil = 0;
  private bossChargeDir = { x: 0, y: 0 };
  private telegraph: Phaser.GameObjects.Rectangle | null = null;

  // 运行数据
  private kills = 0;
  private gold = 0;
  private frenzySoulMult = 1;
  private levelUpQueued = 0;
  private ended = false;

  // HUD
  private hud!: Phaser.GameObjects.Graphics;
  private timeText!: Phaser.GameObjects.Text;
  private goldText!: Phaser.GameObjects.Text;
  private killText!: Phaser.GameObjects.Text;
  private trayText!: Phaser.GameObjects.Text;
  private bossBarVisible = false;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: Record<string, Phaser.Input.Keyboard.Key>;

  private pauseReasons = new Set<string>();

  constructor() {
    super('Game');
  }

  create(data: { seed?: string }) {
    this.resetState();
    this.rng = initRunRng(data.seed);
    this.sm = new StatusManager();
    this.dp = new DamagePipeline();
    this.engine = new EffectEngine(this.sm, this.rng, this.makeRuntime());
    this.director = new SpawnDirector(new Rng(`${this.rng.next()}`));
    this.souls = new SoulSystem(this.rng);
    this.pool = new BlessingPool(this.rng);
    this.weapons = new WeaponSystem(this.rng);
    this.hash = new SpatialHash<Enemy>(72);
    this.dmgNums = new DamageNumbers(this);
    this.oracle = new OracleSystem(this);

    const save = saveStore.load();
    this.stats = computeStats(save, []);
    this.hp = this.stats.maxHp;
    this.revivesLeft = this.stats.revives;
    this.rerollsLeft = this.stats.rerolls;
    this.dmgNums.enabled = !save.settings.lowFx;

    // 世界
    const bg = this.add.tileSprite(0, 0, 4096, 4096, 'ground').setOrigin(0.5).setDepth(0);
    bg.setPosition(0, 0);
    this.scatterDecorations();

    this.player = this.add.sprite(0, 0, 'reaper', 0).setDepth(20);
    this.shieldSprite = this.add.image(0, 0, 'bubble72').setDepth(21).setTint(0x9fd6e0).setVisible(false);
    this.cameras.main.startFollow(this.player, true, 0.12, 0.12);
    this.cameras.main.setBackgroundColor('#0a0d0a');

    // 敌人池
    this.enemyGroup = this.add.group({ classType: Enemy, maxSize: MAX_ENEMIES, runChildUpdate: false });

    this.director.onEvent = (e) => this.onTimelineEvent(e.kind, e.eliteCount ?? 1);

    this.createHud();
    this.setupInput();
    this.setupAutoPause();

    audio.startAmbient();
    this.events.once('shutdown', () => audio.stopAmbient());
    this.events.emit('run-start');
  }

  private resetState() {
    this.gameTime = 0;
    this.statusTickAt = 0;
    this.kills = 0;
    this.gold = 0;
    this.xp = 0;
    this.level = 1;
    this.shield = 0;
    this.levelUpQueued = 0;
    this.ended = false;
    this.enemies = [];
    this.projectiles = [];
    this.patches = [];
    this.soulSprites.clear();
    this.goldDrops = [];
    this.orbitSkulls = [];
    this.orbitInstance = null;
    this.thornInstance = null;
    this.modifierInstances = [];
    this.boss = null;
    this.chest = null;
    this.frenzySoulMult = 1;
    this.bossBarVisible = false;
    this.pauseReasons.clear();
    this.iframeUntil = 0; // 关键：不重置会把上一局的死亡时刻带进来，导致跨局无敌
    this.hitstopFrames = 0;
    this.orbitAngle = 0;
    this.telegraph = null;
    this.lastHitBy = '';
    this.shownHints.clear();
    this.pendingRelease = [];
    this.overlayPending = false;
  }

  // ─────────────────────────── 输入与暂停 ───────────────────────────

  private setupInput() {
    this.cursors = this.input.keyboard!.createCursorKeys();
    this.wasd = this.input.keyboard!.addKeys('W,A,S,D,ESC') as Record<string, Phaser.Input.Keyboard.Key>;
    this.wasd.ESC.on('down', () => this.togglePauseMenu());
  }

  private setupAutoPause() {
    // 自动化测试模式：跳过失焦暂停（预览面板在后台时手动泵帧驱动）
    if (new URLSearchParams(location.search).has('test')) return;
    const onHide = () => {
      if (document.hidden) this.pauseGame('focus');
    };
    const onBlur = () => this.pauseGame('focus');
    const onFocus = () => this.resumeGame('focus');
    document.addEventListener('visibilitychange', onHide);
    this.game.events.on(Phaser.Core.Events.BLUR, onBlur);
    this.game.events.on(Phaser.Core.Events.FOCUS, onFocus);
    this.events.once('shutdown', () => {
      document.removeEventListener('visibilitychange', onHide);
      this.game.events.off(Phaser.Core.Events.BLUR, onBlur);
      this.game.events.off(Phaser.Core.Events.FOCUS, onFocus);
    });
  }

  pauseGame(reason: string) {
    if (this.ended) return;
    this.pauseReasons.add(reason);
    if (!this.scene.isPaused('Game')) {
      this.scene.pause('Game');
      audio.setPaused(true);
    }
  }

  resumeGame(reason: string) {
    this.pauseReasons.delete(reason);
    if (this.pauseReasons.size === 0 && this.scene.isPaused('Game')) {
      this.scene.resume('Game');
      audio.setPaused(false);
      // 暂停菜单里可能改了低特效开关，中局立即生效
      this.dmgNums.enabled = !saveStore.load().settings.lowFx;
    }
  }

  private togglePauseMenu() {
    if (this.scene.isPaused('Game')) return;
    this.pauseGame('menu');
    this.scene.launch('PauseMenu', { game: this });
  }

  // ─────────────────────────── 主循环 ───────────────────────────

  update(_time: number, deltaMs: number) {
    if (this.ended) return;
    if (this.hitstopFrames > 0) {
      this.hitstopFrames--; // 真·hitstop：整个世界冻结几帧（spec §4.2）
      return;
    }
    const dt = Math.min(deltaMs, 50) / 1000; // delta 钳制（全局约束）
    this.gameTime += dt;

    this.updatePlayer(dt);
    this.hash.rebuild(this.enemies.filter((e) => e.active));

    // 刷怪
    const alive = this.enemies.reduce((n, e) => n + (e.active ? 1 : 0), 0);
    for (const req of this.director.update(this.gameTime, dt, alive, MAX_ENEMIES)) {
      this.spawnEnemy(req.type);
    }

    this.updateEnemies(dt);
    this.updateWeapons();
    this.updateOrbit(dt);
    this.updatePatches();
    this.updateProjectiles(dt);
    this.updateSouls(dt);
    if (this.boss?.active) this.updateBoss(dt);

    // 状态 tick（每 0.25s）
    if (this.gameTime >= this.statusTickAt) {
      this.statusTickAt = this.gameTime + 0.25;
      this.tickStatuses(0.25);
    }

    this.engine.update(this.gameTime);
    this.engine.flush();
    // flush 完成后再回收死亡敌人的状态黑板
    for (const id of this.pendingRelease) this.sm.release(id);
    this.pendingRelease.length = 0;
    this.oracle.update(this.gameTime);
    this.updateHud();

    // 升级排队（一次只弹一个；ended 后不再弹）
    if (this.levelUpQueued > 0 && !this.overlayPending && !this.ended) {
      this.levelUpQueued--;
      this.openLevelUp(false);
    }
  }

  private updatePlayer(dt: number) {
    let dx = 0;
    let dy = 0;
    if (this.cursors.left.isDown || this.wasd.A.isDown) dx -= 1;
    if (this.cursors.right.isDown || this.wasd.D.isDown) dx += 1;
    if (this.cursors.up.isDown || this.wasd.W.isDown) dy -= 1;
    if (this.cursors.down.isDown || this.wasd.S.isDown) dy += 1;
    this.moved = dx !== 0 || dy !== 0;
    if (this.moved) {
      const len = Math.hypot(dx, dy);
      const speed = this.stats.moveSpeed;
      this.player.x += (dx / len) * speed * dt;
      this.player.y += (dy / len) * speed * dt;
      if (dx !== 0) {
        this.facing = dx > 0 ? 1 : -1;
        this.player.setFlipX(dx < 0);
      }
      this.player.setFrame(Math.floor(this.gameTime * 6) % 2);
    }
    this.shieldSprite.setVisible(this.shield > 0).setPosition(this.player.x, this.player.y);
  }

  // ─────────────────────────── 敌人 ───────────────────────────

  private spawnEnemy(type: string, atX?: number, atY?: number): Enemy | null {
    const def = ENEMIES[type];
    if (!def) return null;
    const enemy = this.enemyGroup.get() as Enemy | null;
    if (!enemy) return null;
    let x = atX;
    let y = atY;
    if (x === undefined || y === undefined) {
      const angle = this.rng.between(0, Math.PI * 2);
      const dist = 760 + this.rng.between(0, 120);
      x = this.player.x + Math.cos(angle) * dist;
      y = this.player.y + Math.sin(angle) * dist;
    }
    enemy.activate(def, x, y, def.isBoss || def.isElite ? 1 : hpScale(this.gameTime), atkScale(this.gameTime));
    if (type === 'wraith') {
      enemy.baseTint = 0xb48ce8;
      enemy.setTint(enemy.baseTint);
    }
    if (!this.enemies.includes(enemy)) this.enemies.push(enemy);
    return enemy;
  }

  private updateEnemies(dt: number) {
    const px = this.player.x;
    const py = this.player.y;
    for (const e of this.enemies) {
      if (!e.active) continue;
      const frozen = this.gameTime < e.frozenUntil;
      // 冰缓刷新
      if (this.sm.has(e, 'chill')) {
        e.slowMult = 1 - (e.isBoss ? CHILL_SLOW_BOSS : CHILL_SLOW);
      } else {
        e.slowMult = 1;
      }

      const distToPlayer = Math.hypot(px - e.x, py - e.y);
      let moving = false;
      if (!frozen && !e.isBoss) {
        let tx = px;
        let ty = py;
        let seek = true;
        if (e.def.ranged && distToPlayer < e.def.ranged.range * 0.7) seek = false; // 法师保持距离
        if (seek && distToPlayer > e.radius + 10) {
          const nx = (tx - e.x) / distToPlayer;
          const ny = (ty - e.y) / distToPlayer;
          e.x += nx * e.baseSpeed * e.slowMult * dt;
          e.y += ny * e.baseSpeed * e.slowMult * dt;
          moving = true;
        }
        // 分离（空间哈希斥力）
        const near = this.hash.query(e.x, e.y, 26);
        for (const other of near) {
          if (other === e) continue;
          const ddx = e.x - other.x;
          const ddy = e.y - other.y;
          const d = Math.hypot(ddx, ddy) || 0.01;
          if (d < 24) {
            e.x += (ddx / d) * 30 * dt;
            e.y += (ddy / d) * 30 * dt;
          }
        }
        // 击退衰减
        e.x += e.kbX * dt;
        e.y += e.kbY * dt;
        e.kbX *= 0.85;
        e.kbY *= 0.85;
        // 远程射击
        if (e.def.ranged && this.gameTime >= e.nextShot && distToPlayer < e.def.ranged.range) {
          e.nextShot = this.gameTime + e.def.ranged.interval;
          this.spawnEnemyBolt(e);
        }
      }
      e.animate(dt, moving);
      e.setDepth(10 + e.y * 0.001);

      // 接触伤害
      if (!frozen && distToPlayer < e.radius + 12 && this.gameTime >= this.iframeUntil) {
        this.hurtPlayer(e.atk, e);
      }
    }
  }

  private spawnEnemyBolt(e: Enemy) {
    const dx = this.player.x - e.x;
    const dy = this.player.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const speed = e.def.ranged!.projectileSpeed;
    const sprite = this.add.image(e.x, e.y, 'dot24').setTint(0x8fef7a).setScale(0.7).setDepth(15);
    this.projectiles.push({
      sprite: sprite as unknown as Phaser.GameObjects.Sprite,
      vx: (dx / d) * speed,
      vy: (dy / d) * speed,
      damage: e.atk,
      damageType: 'melee',
      pierce: 0,
      splash: 0,
      statusStacks: 0,
      hit: new Set(),
      life: 4,
      fromEnemy: true,
    });
  }

  // ─────────────────────────── 武器执行 ───────────────────────────

  private updateWeapons() {
    const orders = this.weapons.update({
      now: this.gameTime,
      playerX: this.player.x,
      playerY: this.player.y,
      playerMoved: this.moved,
      cooldownPct: this.stats.cooldownPct,
      atkPct: this.stats.atkPct,
      query: (x, y, r) => this.hash.query(x, y, r).filter((e) => e.active),
      all: () => this.enemies.filter((e) => e.active),
    });
    for (const o of orders) this.execOrder(o);
  }

  private execOrder(o: FireOrder) {
    switch (o.kind) {
      case 'sweep': {
        const targets = this.hash.query(this.player.x, this.player.y, o.radius);
        const arc = this.add
          .image(this.player.x + this.facing * 40, this.player.y, 'arcRaw')
          .setDepth(30)
          .setTint(0xcdb8ff)
          .setAlpha(0.85)
          .setScale(this.facing, 1);
        this.tweens.add({ targets: arc, alpha: 0, angle: this.facing * 40, duration: 190, onComplete: () => arc.destroy() });
        audio.sweep();
        for (const t of targets) this.dealDamage(t as Enemy, o.damage, 'melee', 0);
        break;
      }
      case 'projectile': {
        const dx = o.target.x - this.player.x;
        const dy = o.target.y - this.player.y;
        const d = Math.hypot(dx, dy) || 1;
        const speed = o.params.speed ?? 400;
        const isScythe = o.weapon === 'soulScythe';
        const sprite = this.add
          .image(this.player.x, this.player.y, isScythe ? 'arcRaw' : 'glow64')
          .setTint(isScythe ? 0xb48ce8 : 0xff7a3c)
          .setScale(isScythe ? 0.55 : 0.8)
          .setDepth(30);
        this.projectiles.push({
          sprite: sprite as unknown as Phaser.GameObjects.Sprite,
          vx: (dx / d) * speed,
          vy: (dy / d) * speed,
          damage: o.damage,
          damageType: isScythe ? 'soul' : 'fire',
          pierce: isScythe ? (o.params.pierce ?? 6) : 0,
          splash: isScythe ? 0 : (o.params.splash ?? 45),
          status: isScythe ? 'wither' : 'burn',
          statusStacks: isScythe ? 1 : 2,
          hit: new Set(),
          life: 2.2,
          fromEnemy: false,
        });
        break;
      }
      case 'chain': {
        let fx = this.player.x;
        let fy = this.player.y;
        for (const t of o.targets) {
          this.drawZap(fx, fy, t.x, t.y, 0x6fd7ff);
          const enemy = this.enemyById(t.id);
          if (enemy) {
            this.applyStatusTo(enemy, 'jolt', 1, 1);
            this.dealDamage(enemy, o.damage, 'lightning', 0);
          }
          fx = t.x;
          fy = t.y;
        }
        break;
      }
      case 'pulse': {
        const isStatic = o.weapon === 'staticField';
        const ring = this.add
          .image(this.player.x, this.player.y, 'ring64')
          .setTint(isStatic ? 0x6fd7ff : 0xa8dfef)
          .setDepth(5)
          .setScale(0.3)
          .setAlpha(0.8);
        this.tweens.add({ targets: ring, scale: (o.radius * 2) / 64, alpha: 0, duration: 420, onComplete: () => ring.destroy() });
        for (const t of this.hash.query(this.player.x, this.player.y, o.radius)) {
          const enemy = t as Enemy;
          this.applyStatusTo(enemy, isStatic ? 'jolt' : 'chill', 1, 1);
          if (o.damage > 0) this.dealDamage(enemy, o.damage, isStatic ? 'lightning' : 'frost', 0);
        }
        break;
      }
      case 'trailDrop': {
        const sprite = this.add
          .image(this.player.x, this.player.y + 6, 'glow64')
          .setTint(0xe8622c)
          .setAlpha(0.55)
          .setScale((o.radius * 2.4) / 64)
          .setDepth(4);
        this.patches.push({
          sprite,
          x: this.player.x,
          y: this.player.y + 6,
          radius: o.radius,
          damage: o.damage,
          expiresAt: this.gameTime + o.life,
          nextTick: 0,
        });
        break;
      }
      case 'shieldRecharge': {
        this.shield = Math.max(this.shield, o.amount);
        break;
      }
    }
  }

  private updateOrbit(dt: number) {
    const inst = this.orbitInstance;
    if (!inst) return;
    const p = inst.def.weaponParams!;
    const count = (p.count ?? 2) + (inst.level - 1);
    while (this.orbitSkulls.length < count) {
      this.orbitSkulls.push(this.add.image(0, 0, 'skull28').setTint(0xd8cfff).setDepth(25));
    }
    this.orbitAngle += (p.rotSpeed ?? 2.4) * dt;
    const radius = p.radius ?? 80;
    this.orbitSkulls.forEach((skull, i) => {
      const a = this.orbitAngle + (i * Math.PI * 2) / count;
      skull.setPosition(this.player.x + Math.cos(a) * radius, this.player.y + Math.sin(a) * radius);
      for (const t of this.hash.query(skull.x, skull.y, 22)) {
        const enemy = t as Enemy;
        const cdKey = 'orbit';
        const nextOk = enemy.contactCooldowns.get(cdKey) ?? 0;
        if (this.gameTime < nextOk) continue;
        enemy.contactCooldowns.set(cdKey, this.gameTime + 0.5);
        this.applyStatusTo(enemy, 'wither', 1, 1);
        this.dealDamage(enemy, magnitude(inst), 'soul', 0);
      }
    });
  }

  private updatePatches() {
    for (let i = this.patches.length - 1; i >= 0; i--) {
      const p = this.patches[i];
      if (this.gameTime >= p.expiresAt) {
        p.sprite.destroy();
        this.patches.splice(i, 1);
        continue;
      }
      if (this.gameTime >= p.nextTick) {
        p.nextTick = this.gameTime + 0.5;
        for (const t of this.hash.query(p.x, p.y, p.radius)) {
          const enemy = t as Enemy;
          this.applyStatusTo(enemy, 'burn', 1, 1);
          this.dealDamage(enemy, p.damage, 'fire', 0);
        }
      }
    }
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.sprite.x += p.vx * dt;
      p.sprite.y += p.vy * dt;
      if (p.sprite.texture.key === 'arcRaw') p.sprite.angle += 720 * dt;
      let dead = p.life <= 0;
      if (p.fromEnemy) {
        const d = Math.hypot(p.sprite.x - this.player.x, p.sprite.y - this.player.y);
        if (d < 16 && this.gameTime >= this.iframeUntil) {
          this.hurtPlayer(p.damage, null);
          dead = true;
        }
      } else {
        for (const t of this.hash.query(p.sprite.x, p.sprite.y, 20)) {
          const enemy = t as Enemy;
          if (p.hit.has(enemy.id)) continue;
          p.hit.add(enemy.id);
          if (p.status) this.applyStatusTo(enemy, p.status, p.statusStacks, 1);
          this.dealDamage(enemy, p.damage, p.damageType, 0);
          if (p.splash > 0) {
            for (const s of this.hash.query(p.sprite.x, p.sprite.y, p.splash)) {
              const se = s as Enemy;
              if (se.id !== enemy.id) {
                this.applyStatusTo(se, 'burn', 1, 1);
                this.dealDamage(se, p.damage * 0.6, 'fire', 0);
              }
            }
            dead = true;
          }
          if (p.pierce-- <= 0) {
            dead = true;
            break;
          }
        }
      }
      if (dead) {
        p.sprite.destroy();
        this.projectiles.splice(i, 1);
      }
    }
  }

  // ─────────────────────────── 灵魂/拾取 ───────────────────────────

  private updateSouls(dt: number) {
    // 状态推进 + 腐熟
    this.souls.onRot = (soul: Soul) => {
      const spr = this.soulSprites.get(soul.id);
      spr?.destroy();
      this.soulSprites.delete(soul.id);
      this.spawnEnemy('wraith', soul.x, soul.y);
      this.oracle.trigger('wraith_spawned', this.gameTime);
      this.hint('wraith', '灵魂腐熟成怨灵了！掉落的灵魂要及时收割');
    };
    this.souls.update(this.gameTime);

    const px = this.player.x;
    const py = this.player.y;
    for (const soul of this.souls.souls.values()) {
      const spr = this.soulSprites.get(soul.id);
      if (!spr) continue;
      const d = Math.hypot(px - soul.x, py - soul.y);
      if (!soul.attracted && d < this.stats.pickupRadius) soul.attracted = true;
      if (soul.attracted) {
        const speed = 420;
        soul.x += ((px - soul.x) / d) * speed * dt;
        soul.y += ((py - soul.y) / d) * speed * dt;
        spr.setPosition(soul.x, soul.y);
        if (d < 18) {
          const gained = this.souls.collect(soul.id);
          spr.destroy();
          this.soulSprites.delete(soul.id);
          audio.pickup();
          this.gainXp(gained);
        }
      } else {
        // 状态视觉
        if (soul.state === 'warning') {
          spr.setTint(0x9b5bd4).setAlpha(Math.sin(this.gameTime * 12) > 0 ? 1 : 0.35);
        } else if (soul.state === 'ripe') {
          spr.setTint(0xffd54a).setAlpha(1);
          this.hint('ripe', '金色的熟透灵魂 = 1.5 倍经验，抢在腐熟前收割！');
        }
      }
    }

    for (let i = this.goldDrops.length - 1; i >= 0; i--) {
      const gDrop = this.goldDrops[i];
      const d = Math.hypot(px - gDrop.sprite.x, py - gDrop.sprite.y);
      if (d < this.stats.pickupRadius) {
        const speed = 380 * dt;
        gDrop.sprite.x += ((px - gDrop.sprite.x) / d) * speed;
        gDrop.sprite.y += ((py - gDrop.sprite.y) / d) * speed;
        if (d < 18) {
          this.gold += Math.round(gDrop.value * this.stats.goldGain);
          gDrop.sprite.destroy();
          this.goldDrops.splice(i, 1);
        }
      }
    }

    // 宝箱（overlayPending 互斥：防止与同帧升级双开覆盖）
    if (this.chest && !this.overlayPending && Math.hypot(px - this.chest.x, py - this.chest.y) < 30) {
      this.chest.destroy();
      this.chest = null;
      this.openLevelUp(true);
    }
  }

  private gainXp(amount: number) {
    this.xp += amount;
    while (this.xp >= xpForLevel(this.level)) {
      this.xp -= xpForLevel(this.level);
      this.level++;
      this.levelUpQueued++;
    }
  }

  // ─────────────────────────── 伤害/状态/死亡 ───────────────────────────

  private enemyById(id: number): Enemy | null {
    return this.enemies.find((e) => e.active && e.id === id) ?? null;
  }

  applyStatusTo(enemy: Enemy, status: StatusId, stacks: number, procDepth: number) {
    if (!enemy.active) return;
    if (status === 'freeze') {
      if (enemy.flags.freezeImmune) {
        // 冻结免疫降级为冰缓：走完整路径，ON_STATUS_APPLIED 正常发出
        this.applyStatusTo(enemy, 'chill', 1, procDepth);
        return;
      }
      const dur = enemy.flags.ccResist ? 1 : 2;
      enemy.frozenUntil = this.gameTime + dur;
    }
    this.sm.apply(enemy, status, stacks, this.gameTime);
    this.engine.emit({
      type: 'ON_STATUS_APPLIED',
      now: this.gameTime,
      target: enemy,
      appliedStatus: status,
      source: { damageType: 'melee', procDepth },
      x: enemy.x,
      y: enemy.y,
    });
  }

  dealDamage(enemy: Enemy, base: number, damageType: DamageType, procDepth: number) {
    if (!enemy.active || this.ended) return;
    const { amount, isCrit } = this.dp.resolve(
      enemy,
      {
        base,
        atkPct: this.stats.atkPct,
        critChance: this.stats.critChance,
        critMult: this.stats.critMult,
        damageType,
        source: procDepth > 0 ? 'proc' : 'player',
        procDepth,
      },
      this.sm,
      this.rng,
    );
    this.applyHp(enemy, amount, damageType, isCrit, procDepth);
  }

  private applyHp(enemy: Enemy, amount: number, damageType: DamageType, isCrit: boolean, procDepth: number) {
    enemy.hp -= amount;
    this.dmgNums.show(enemy.id, enemy.x, enemy.y, amount, DAMAGE_COLORS[damageType] ?? 0xffffff, isCrit, this.gameTime);
    enemy.setTintFill(0xffffff);
    const flashId = enemy.id; // 防止 60ms 内池复用后洗掉新敌人的 tint
    this.time.delayedCall(60, () => {
      if (enemy.active && enemy.id === flashId) enemy.restoreTint();
    });
    audio.hit();
    const src = { damageType, procDepth };
    this.engine.emit({ type: 'ON_HIT', now: this.gameTime, target: enemy, source: src, x: enemy.x, y: enemy.y });
    if (isCrit) {
      this.engine.emit({ type: 'ON_CRIT', now: this.gameTime, target: enemy, source: src, x: enemy.x, y: enemy.y });
      this.oracle.trigger('crit_streak', this.gameTime);
    }
    if (enemy.hp <= 0) {
      this.killEnemy(enemy, false, procDepth);
    } else {
      this.engine.emit({ type: 'ON_ENEMY_HP_CHANGED', now: this.gameTime, target: enemy, source: src, x: enemy.x, y: enemy.y });
    }
  }

  killEnemy(enemy: Enemy, executed: boolean, procDepth: number, silent = false) {
    if (!enemy.active) return;
    const ex = enemy.x;
    const ey = enemy.y;
    const src = { damageType: 'melee' as DamageType, procDepth };
    this.kills++;

    if (!silent) {
      // 掉落
      if (enemy.def.xp > 0) {
        const soul = this.souls.spawn(ex, ey, enemy.def.xp * this.frenzySoulMult, this.gameTime);
        const spr = this.add.image(ex, ey, 'soulOrb').setDepth(6).setTint(0x9be8d8);
        this.soulSprites.set(soul.id, spr);
      }
      if (this.rng.chance(enemy.def.goldChance)) {
        const value = enemy.isElite ? 20 : enemy.isBoss ? 100 : this.rng.int(1, 3);
        this.goldDrops.push({ sprite: this.add.image(ex, ey, 'goldCoin').setDepth(6), value });
      }
      if (enemy.isElite) {
        this.chest = this.add.image(ex, ey, 'chest').setDepth(7);
        this.oracle.trigger('elite_killed', this.gameTime);
        this.director.suppress(this.gameTime + 10); // 精英击杀后 10 秒减压（spec §6）
        this.hint('chest', '精英掉落了宝箱 — 拾取获得免费祝福！');
      }
      // 处决演出（spec §4.2）；普通死亡不给池化对象挂 tween（复用污染）
      if (executed) this.executePresentation(enemy);
    }

    if (executed) this.engine.emit({ type: 'ON_EXECUTE', now: this.gameTime, target: enemy, source: src, x: ex, y: ey });
    this.engine.emit({ type: 'ON_KILL', now: this.gameTime, target: enemy, source: src, x: ex, y: ey });
    if (this.sm.has(enemy, 'burn')) this.oracle.trigger('burn_chain', this.gameTime);

    this.pendingRelease.push(enemy.id);
    enemy.setActive(false).setVisible(false);
    this.enemyGroup.killAndHide(enemy);

    if (enemy.isBoss) this.victory();
  }

  private executePresentation(enemy: Enemy) {
    this.hitstopFrames = 5; // ~83ms 全局冻结
    const ghost = this.add
      .image(enemy.x, enemy.y, enemy.def.sprite, 0)
      .setDepth(40)
      .setTintFill(0xbfbfbf)
      .setAlpha(0.9);
    const wisp = this.add.image(enemy.x, enemy.y, 'soulOrb').setDepth(41).setTint(0xffffff);
    this.tweens.add({ targets: ghost, alpha: 0, scaleY: 1.4, duration: 300, onComplete: () => ghost.destroy() });
    this.tweens.add({
      targets: wisp,
      x: this.player.x,
      y: this.player.y,
      duration: 350,
      ease: 'Cubic.easeIn',
      onComplete: () => wisp.destroy(),
    });
    audio.execute();
    this.oracle.trigger('execute_milestone', this.gameTime);
  }

  private tickStatuses(dtSec: number) {
    const active = this.enemies.filter((e) => e.active);
    const dots = this.sm.tick(active, this.gameTime, dtSec);
    for (const d of dots) {
      const enemy = this.enemyById(d.hostId);
      if (!enemy) continue;
      enemy.hp -= d.amount;
      this.engine.emit({
        type: 'ON_ENEMY_HP_CHANGED',
        now: this.gameTime,
        target: enemy,
        source: { damageType: 'dot', procDepth: 0 },
        x: enemy.x,
        y: enemy.y,
      });
      if (enemy.hp <= 0) this.killEnemy(enemy, false, 0);
    }
  }

  hurtPlayer(rawAmount: number, attacker: Enemy | null) {
    if (this.ended || this.gameTime < this.iframeUntil) return;
    this.iframeUntil = this.gameTime + 0.5;
    let amount = Math.max(1, rawAmount - this.stats.armor);

    // 荆棘反弹
    if (this.shield > 0 && attacker && this.thornInstance) {
      this.applyStatusTo(attacker, 'chill', 1, 1);
      this.dealDamage(attacker, magnitude(this.thornInstance), 'frost', 1);
    }
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, amount);
      this.shield -= absorbed;
      amount -= absorbed;
    }
    if (amount <= 0) return;

    this.hp -= amount;
    audio.hurt();
    this.cameras.main.flash(90, 120, 10, 10);
    if (saveStore.load().settings.shake) this.cameras.main.shake(80, 0.004);
    this.player.setTintFill(0xff6060);
    this.time.delayedCall(80, () => this.player.clearTint());
    if (attacker) {
      const d = Math.hypot(attacker.x - this.player.x, attacker.y - this.player.y) || 1;
      attacker.kbX = ((attacker.x - this.player.x) / d) * 160;
      attacker.kbY = ((attacker.y - this.player.y) / d) * 160;
    }
    this.engine.emit({ type: 'ON_HURT', now: this.gameTime, x: this.player.x, y: this.player.y });
    if (this.hp / this.stats.maxHp < 0.2) this.oracle.trigger('low_hp', this.gameTime);

    if (attacker) this.lastHitBy = attacker.def.nameZh;
    if (this.hp <= 0) {
      if (this.revivesLeft > 0) {
        this.revivesLeft--;
        this.hp = Math.round(this.stats.maxHp * 0.5);
        this.iframeUntil = this.gameTime + 2;
        this.cameras.main.flash(400, 200, 180, 80);
        this.toast('✦ 不灭祭坛生效 — 死而复生！ ✦');
      } else {
        this.defeat();
      }
    }
  }

  /** 居中提示条（2.2s 淡出） */
  private toast(msg: string) {
    const text = this.add
      .text(640, 170, msg, { fontFamily: 'serif', fontSize: '24px', color: '#e8d8a0', stroke: '#000000', strokeThickness: 4 })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(1300);
    this.tweens.add({ targets: text, alpha: 0, y: 140, duration: 2200, ease: 'Cubic.easeIn', onComplete: () => text.destroy() });
  }

  /** 一次性教学提示 */
  private hint(key: string, msg: string) {
    if (this.shownHints.has(key)) return;
    this.shownHints.add(key);
    this.toast(msg);
  }

  // ─────────────────────────── 效果引擎 runtime ───────────────────────────

  private makeRuntime(): ActionRuntime {
    return {
      runAction: (action: ActionDef, event: GameEvent, mag: number, procDepth: number) => {
        this.runAction(action, event, mag, procDepth);
      },
      executeKill: (target, _event, procDepth) => {
        const enemy = target as Enemy;
        this.killEnemy(enemy, true, procDepth);
      },
    };
  }

  private runAction(action: ActionDef, event: GameEvent, mag: number, procDepth: number) {
    const cx = event.x ?? this.player.x;
    const cy = event.y ?? this.player.y;
    switch (action.kind) {
      case 'damage': {
        const enemy = event.target as Enemy | undefined;
        if (enemy?.active) {
          if (action.damageType === 'bolt') this.drawBolt(enemy.x, enemy.y);
          this.dealDamage(enemy, mag * (action.baseMult ?? 1), action.damageType, procDepth);
        }
        break;
      }
      case 'aoe': {
        this.drawAoe(cx, cy, action.radius, DAMAGE_COLORS[action.damageType]);
        if (action.damageType === 'bolt') this.drawBolt(cx, cy);
        for (const t of this.hash.query(cx, cy, action.radius)) {
          const enemy = t as Enemy;
          if (action.applyStatus) this.applyStatusTo(enemy, action.applyStatus, action.stacks ?? 1, procDepth);
          this.dealDamage(enemy, mag * (action.baseMult ?? 1), action.damageType, procDepth);
        }
        break;
      }
      case 'applyStatus': {
        const enemy = event.target as Enemy | undefined;
        if (enemy?.active) this.applyStatusTo(enemy, action.status, action.stacks, procDepth);
        break;
      }
      case 'spreadStatus': {
        for (const t of this.hash.query(cx, cy, action.radius)) {
          this.applyStatusTo(t as Enemy, action.status, action.stacks, procDepth);
        }
        break;
      }
      case 'heal': {
        this.healPlayer(mag * (action.baseMult ?? 1));
        break;
      }
      case 'custom':
        this.runCustom(action.key, event, mag, procDepth);
        break;
      case 'execute':
        break; // 引擎层已处理
    }
  }

  private runCustom(key: string, event: GameEvent, mag: number, procDepth: number) {
    switch (key) {
      case 'reaperBreath': {
        const target = event.target;
        const bonus = target && this.sm.has(target, 'wither') ? 2 : 1;
        this.healPlayer(mag * bonus);
        break;
      }
      case 'reaperStrike': {
        let best: Enemy | null = null;
        let bestStacks = 0;
        for (const e of this.enemies) {
          if (!e.active) continue;
          const stacks = this.sm.stacks(e, 'wither');
          if (stacks > bestStacks) {
            bestStacks = stacks;
            best = e;
          }
        }
        if (!best) break;
        this.cameras.main.flash(180, 40, 10, 60);
        this.drawAoe(best.x, best.y, 90, 0xb48ce8);
        if (best.flags.noInstakill || best.flags.noExecute) {
          this.dealDamage(best, Math.min(best.maxHp * 0.08, 300), 'soul', procDepth);
        } else {
          this.killEnemy(best, true, procDepth);
        }
        for (const t of this.hash.query(best.x, best.y, 110)) {
          this.applyStatusTo(t as Enemy, 'wither', 2, procDepth);
        }
        break;
      }
      case 'meteorRain': {
        for (let i = 0; i < 5; i++) {
          const mx = this.player.x + this.rng.between(-260, 260);
          const my = this.player.y + this.rng.between(-200, 200);
          this.time.delayedCall(i * 140, () => {
            if (this.ended) return;
            this.drawAoe(mx, my, 60, 0xff7a3c);
            for (const t of this.hash.query(mx, my, 60)) {
              const enemy = t as Enemy;
              this.applyStatusTo(enemy, 'burn', 3, procDepth);
              this.dealDamage(enemy, mag, 'fire', procDepth);
            }
          });
        }
        break;
      }
      case 'skyfall': {
        for (const e of this.enemies) {
          if (!e.active || !this.sm.has(e, 'jolt')) continue;
          this.drawBolt(e.x, e.y);
          this.dealDamage(e, mag, 'bolt', procDepth);
        }
        break;
      }
      case 'freezeAll': {
        this.cameras.main.flash(220, 120, 180, 220);
        for (const e of this.enemies) {
          if (!e.active) continue;
          this.applyStatusTo(e, 'freeze', 1, procDepth);
        }
        this.oracle.trigger('freeze_all', this.gameTime);
        break;
      }
      case 'frostNova': {
        this.drawAoe(this.player.x, this.player.y, 120, 0xa8dfef);
        for (const t of this.hash.query(this.player.x, this.player.y, 120)) {
          const enemy = t as Enemy;
          this.applyStatusTo(enemy, 'chill', 1, procDepth);
          this.dealDamage(enemy, mag, 'frost', procDepth);
          const d = Math.hypot(enemy.x - this.player.x, enemy.y - this.player.y) || 1;
          enemy.kbX = ((enemy.x - this.player.x) / d) * 240;
          enemy.kbY = ((enemy.y - this.player.y) / d) * 240;
        }
        break;
      }
      case 'winterShield': {
        // 凛冬之心：每 10 秒重铸护盾（mag 是 maxHpPct 数值，换算为固定盾量）
        this.shield = Math.max(this.shield, Math.round(mag * 48));
        break;
      }
      case 'deadWinterShield': {
        this.shield = Math.min(60, this.shield + 5);
        break;
      }
      case 'boltSplit': {
        const cx = event.x ?? this.player.x;
        const cy = event.y ?? this.player.y;
        const targets = this.hash
          .query(cx, cy, 160)
          .filter((t) => t.id !== event.target?.id)
          .slice(0, 3);
        for (const t of targets) {
          this.drawBolt(t.x, t.y);
          this.dealDamage(t as Enemy, mag, 'bolt', procDepth);
        }
        break;
      }
    }
  }

  private healPlayer(amount: number) {
    this.hp = Math.min(this.stats.maxHp, this.hp + amount);
  }

  // ─────────────────────────── 祝福获取 ───────────────────────────

  applyOffer(offer: Offer) {
    const def = offer.blessing;
    if (def.id === 'consolationGold') {
      this.gold += 25;
      return;
    }
    if (def.id === 'consolationHeal') {
      this.healPlayer(this.stats.maxHp * 0.3);
      return;
    }
    if (def.id === 'consolationMagnet') {
      for (const soul of this.souls.souls.values()) soul.attracted = true;
      return;
    }
    this.pool.take(offer);
    const level = this.pool.owned.get(def.id) ?? 1;
    const instance: BlessingInstance = { def, level, rarity: offer.rarity };

    if (def.kind === 'weapon') {
      if (def.weaponKey === 'boneOrbit') this.orbitInstance = instance;
      else if (def.weaponKey === 'thornShield') {
        this.thornInstance = instance;
        this.shield = Math.max(this.shield, magnitude(instance));
      }
      this.weapons.add(instance);
    } else if (def.kind === 'modifier') {
      const existing = this.modifierInstances.findIndex((m) => m.def.id === def.id);
      if (existing >= 0) this.modifierInstances[existing] = instance;
      else this.modifierInstances.push(instance);
      this.registerModifier(instance);
      this.refreshStats();
    } else {
      this.engine.removeBlessing(def.id);
      this.engine.addBlessing(instance, this.gameTime);
    }
    // 复合祝福的伴生效果（spec §3.4 凛冬之心 / §3.5 亡者凛冬 的后半句）
    if (def.id === 'winterHeart') {
      this.engine.removeBlessing('winterHeartShield');
      this.engine.addBlessing(
        {
          def: { ...def, id: 'winterHeartShield', kind: 'triggered', trigger: 'ON_TIMER', interval: 10, statMods: undefined, actions: [{ kind: 'custom', key: 'winterShield' }] },
          level: instance.level,
          rarity: instance.rarity,
        },
        this.gameTime,
      );
    }
    if (def.id === 'deadWinter') {
      this.engine.addBlessing(
        {
          def: { ...def, id: 'deadWinterShield', trigger: 'ON_EXECUTE', condition: { targetHas: ['chill'] }, actions: [{ kind: 'custom', key: 'deadWinterShield' }] },
          level: instance.level,
          rarity: instance.rarity,
        },
        this.gameTime,
      );
    }
    if (def.god !== 'duo' && def.god !== 'generic') {
      this.oracle.godTrigger(def.god, 'level_up', this.gameTime);
    }
    if (def.god === 'duo') this.oracle.trigger('duo_unlocked', this.gameTime);
  }

  private registerModifier(instance: BlessingInstance) {
    const def = instance.def;
    if (!def.condMult) return;
    const v = def.levelValues[instance.level - 1];
    if (def.condMult.when.perStatusCount) {
      this.dp.addModifier({
        id: def.id,
        when: (t, _c, sm) => sm.statusCount(t) > 0,
        mult: 1,
        dynMult: (t, _c, sm) => 1 + sm.statusCount(t) * v,
      });
    } else if (def.condMult.when.targetHas) {
      const need = def.condMult.when.targetHas;
      this.dp.addModifier({
        id: def.id,
        when: (t, _c, sm) => need.every((s) => sm.has(t, s)),
        mult: v,
      });
    }
  }

  private refreshStats() {
    const prevMax = this.stats.maxHp;
    this.stats = computeStats(saveStore.load(), this.modifierInstances);
    if (this.stats.maxHp > prevMax) this.hp += this.stats.maxHp - prevMax;
    this.dp.joltPreserve = this.stats.joltPreserve;
  }

  /** 婉拒拿到的属性卡：pool.decline() 已入账，这里只应用面板效果 */
  applyDeclineCard(offer: Offer) {
    const def = offer.blessing;
    if (def.kind !== 'modifier' || def.id.startsWith('consolation')) return;
    const level = this.pool.owned.get(def.id) ?? 1;
    const instance: BlessingInstance = { def, level, rarity: offer.rarity };
    const existing = this.modifierInstances.findIndex((m) => m.def.id === def.id);
    if (existing >= 0) this.modifierInstances[existing] = instance;
    else this.modifierInstances.push(instance);
    this.registerModifier(instance);
    this.refreshStats();
  }

  onDeclined(god: string) {
    this.oracle.godTrigger(god as never, 'declined', this.gameTime);
  }

  overlayClosed() {
    this.overlayPending = false;
  }

  private openLevelUp(fromChest: boolean) {
    if (this.ended || this.overlayPending) return;
    this.overlayPending = true;
    audio.levelUp();
    const roll = this.pool.rollLevelUp();
    this.pauseGame('levelup');
    this.scene.launch('LevelUp', {
      roll,
      pool: this.pool,
      game: this,
      rerolls: this.rerollsLeft,
      fromChest,
      useReroll: () => --this.rerollsLeft,
    });
  }

  // ─────────────────────────── 时间线事件 ───────────────────────────

  private onTimelineEvent(kind: string, eliteCount: number) {
    switch (kind) {
      case 'bell': {
        this.bellRipple();
        break;
      }
      case 'frenzy_start':
        this.frenzySoulMult = FRENZY_SOUL_MULT;
        this.toast('☾ 亡灵狂潮 — 30 秒内灵魂双倍！');
        break;
      case 'frenzy_end':
        this.frenzySoulMult = 1;
        break;
      case 'elite': {
        for (let i = 0; i < eliteCount; i++) this.spawnEnemy('eliteKnight');
        break;
      }
      case 'breather': {
        // 残敌消散 + 全场灵魂吸附 + 渐暗（spec §6）
        for (const e of this.enemies) {
          if (!e.active || e.isBoss) continue;
          const dyingId = e.id; // 捕获 id：防止池复用后误杀新敌人
          this.tweens.add({
            targets: e,
            alpha: 0,
            duration: 1500,
            onComplete: () => {
              if (e.active && e.id === dyingId) this.killEnemy(e, false, 2, true);
            },
          });
        }
        for (const soul of this.souls.souls.values()) soul.attracted = true;
        this.cameras.main.fadeFrom(1800, 5, 2, 12);
        break;
      }
      case 'boss': {
        this.bellRipple();
        this.boss = this.spawnEnemy('deathKnight', this.player.x, this.player.y - 420);
        if (this.boss) {
          this.bossState = 'entrance';
          this.bossStateUntil = this.gameTime + 2; // 登场演出 2 秒（spec §6）
          this.bossBarVisible = true;
          audio.bossRoar();
          this.oracle.trigger('boss_start', this.gameTime);
          const title = this.add
            .text(640, 300, '午夜钟声 — 死亡骑士降临', {
              fontFamily: 'serif', fontSize: '40px', color: '#c9a227', stroke: '#1a0a20', strokeThickness: 8,
            })
            .setOrigin(0.5)
            .setScrollFactor(0)
            .setDepth(1300)
            .setAlpha(0);
          this.tweens.add({ targets: title, alpha: 1, duration: 400, yoyo: true, hold: 1400, onComplete: () => title.destroy() });
        }
        break;
      }
    }
  }

  private bellRipple() {
    audio.bell();
    const ring = this.add
      .image(this.player.x, this.player.y, 'ring64')
      .setDepth(950)
      .setTint(0xc9a227)
      .setScale(0.5)
      .setAlpha(0.9);
    this.tweens.add({ targets: ring, scale: 30, alpha: 0, duration: 1400, onComplete: () => ring.destroy() });
  }

  // ─────────────────────────── Boss ───────────────────────────

  private updateBoss(dt: number) {
    const boss = this.boss!;
    const px = this.player.x;
    const py = this.player.y;
    const dist = Math.hypot(px - boss.x, py - boss.y);
    boss.animate(dt, true);
    boss.setDepth(10 + boss.y * 0.001);
    boss.setFlipX(px < boss.x);

    switch (this.bossState) {
      case 'entrance': {
        // 登场：站定蓄势，不攻击
        if (this.gameTime >= this.bossStateUntil) {
          this.bossState = 'chase';
          this.bossStateUntil = this.gameTime + 2.5;
        }
        break;
      }
      case 'chase': {
        if (dist > 40) {
          boss.x += ((px - boss.x) / dist) * boss.baseSpeed * boss.slowMult * dt;
          boss.y += ((py - boss.y) / dist) * boss.baseSpeed * boss.slowMult * dt;
        }
        if (dist < boss.radius + 16 && this.gameTime >= this.iframeUntil) this.hurtPlayer(boss.atk, boss);
        if (this.gameTime >= this.bossStateUntil) {
          const roll = this.rng.next();
          if (roll < 0.45 && dist > 160) this.startBossCharge(px, py);
          else if (roll < 0.75 && dist < 200) this.startBossSlash();
          else this.startBossSummon();
        }
        break;
      }
      case 'telegraph': {
        if (this.gameTime >= this.bossStateUntil) {
          this.telegraph?.destroy();
          this.telegraph = null;
          this.bossState = 'charge';
          this.bossStateUntil = this.gameTime + 0.6;
        }
        break;
      }
      case 'charge': {
        boss.x += this.bossChargeDir.x * 560 * dt;
        boss.y += this.bossChargeDir.y * 560 * dt;
        if (dist < boss.radius + 18 && this.gameTime >= this.iframeUntil) this.hurtPlayer(boss.atk * 1.5, boss);
        if (this.gameTime >= this.bossStateUntil) {
          this.bossState = 'chase';
          this.bossStateUntil = this.gameTime + this.rng.between(2.5, 4);
        }
        break;
      }
      case 'slash': {
        if (this.gameTime >= this.bossStateUntil) {
          boss.setTexture('deathKnight', 0);
          // 扇形（简化为朝向方向的半圆判定）
          const fx = px < boss.x ? -1 : 1;
          const hits = this.hash.query(boss.x + fx * 60, boss.y, 130);
          void hits;
          const pd = Math.hypot(px - (boss.x + fx * 60), py - boss.y);
          if (pd < 130) this.hurtPlayer(boss.atk * 1.2, boss);
          const arc = this.add
            .image(boss.x + fx * 70, boss.y, 'arcRaw')
            .setTint(0xff5040)
            .setScale(fx * 1.8, 1.8)
            .setDepth(35);
          this.tweens.add({ targets: arc, alpha: 0, duration: 260, onComplete: () => arc.destroy() });
          this.bossState = 'chase';
          this.bossStateUntil = this.gameTime + this.rng.between(2, 3.5);
        }
        break;
      }
      case 'summon': {
        if (this.gameTime >= this.bossStateUntil) {
          const n = this.rng.int(4, 6);
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2;
            this.spawnEnemy('skeleton', boss.x + Math.cos(a) * 90, boss.y + Math.sin(a) * 90);
          }
          this.bossState = 'chase';
          this.bossStateUntil = this.gameTime + this.rng.between(3, 4.5);
        }
        break;
      }
    }
  }

  private startBossCharge(px: number, py: number) {
    const boss = this.boss!;
    const d = Math.hypot(px - boss.x, py - boss.y) || 1;
    this.bossChargeDir = { x: (px - boss.x) / d, y: (py - boss.y) / d };
    this.bossState = 'telegraph';
    this.bossStateUntil = this.gameTime + 1.0;
    // 预警线
    const len = 620;
    const angle = Math.atan2(this.bossChargeDir.y, this.bossChargeDir.x);
    this.telegraph = this.add
      .rectangle(boss.x + (this.bossChargeDir.x * len) / 2, boss.y + (this.bossChargeDir.y * len) / 2, len, 44, 0xff3020, 0.25)
      .setRotation(angle)
      .setDepth(3);
  }

  private startBossSlash() {
    const boss = this.boss!;
    boss.setTexture('deathKnight_slash', 0);
    this.bossState = 'slash';
    this.bossStateUntil = this.gameTime + 0.55;
  }

  private startBossSummon() {
    this.bossState = 'summon';
    this.bossStateUntil = this.gameTime + 0.8;
    this.drawAoe(this.boss!.x, this.boss!.y, 90, 0x9b7bd4);
  }

  // ─────────────────────────── 视觉辅助 ───────────────────────────

  private drawAoe(x: number, y: number, radius: number, color: number) {
    const ring = this.add.image(x, y, 'ring64').setTint(color).setDepth(35).setScale(0.3).setAlpha(0.9);
    this.tweens.add({ targets: ring, scale: (radius * 2) / 64, alpha: 0, duration: 300, onComplete: () => ring.destroy() });
  }

  private drawBolt(x: number, y: number) {
    const bolt = this.add.image(x, y - 40, 'boltStrike').setTint(0x9fe8ff).setDepth(50).setOrigin(0.5, 1);
    bolt.y = y;
    this.tweens.add({ targets: bolt, alpha: 0, duration: 220, onComplete: () => bolt.destroy() });
  }

  private drawZap(x1: number, y1: number, x2: number, y2: number, color: number) {
    const g = this.add.graphics().setDepth(45);
    g.lineStyle(3, color, 0.95);
    const segs = 4;
    g.beginPath();
    g.moveTo(x1, y1);
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const mx = x1 + (x2 - x1) * t + (i < segs ? this.rng.between(-14, 14) : 0);
      const my = y1 + (y2 - y1) * t + (i < segs ? this.rng.between(-14, 14) : 0);
      g.lineTo(mx, my);
    }
    g.strokePath();
    this.tweens.add({ targets: g, alpha: 0, duration: 180, onComplete: () => g.destroy() });
  }

  private scatterDecorations() {
    const decoRng = new Rng('decor');
    const keys = ['grave1', 'grave2', 'deadTree'];
    for (let i = 0; i < 90; i++) {
      const x = decoRng.between(-2000, 2000);
      const y = decoRng.between(-2000, 2000);
      this.add
        .image(x, y, decoRng.pick(keys))
        .setDepth(9 + y * 0.001)
        .setAlpha(0.9);
    }
  }

  // ─────────────────────────── HUD ───────────────────────────

  private createHud() {
    this.hud = this.add.graphics().setScrollFactor(0).setDepth(1000);
    this.timeText = this.add
      .text(640, 26, '', { fontFamily: 'serif', fontSize: '26px', color: '#c9a227' })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(1001);
    this.goldText = this.add
      .text(1210, 50, '', { fontFamily: 'monospace', fontSize: '17px', color: '#ffd54a' })
      .setOrigin(1, 0.5)
      .setScrollFactor(0)
      .setDepth(1001);
    this.killText = this.add
      .text(1210, 74, '', { fontFamily: 'monospace', fontSize: '15px', color: '#c8c8c8' })
      .setOrigin(1, 0.5)
      .setScrollFactor(0)
      .setDepth(1001);
    this.trayText = this.add
      .text(18, 700, '', { fontFamily: 'monospace', fontSize: '13px', color: '#a898d8' })
      .setOrigin(0, 1)
      .setScrollFactor(0)
      .setDepth(1001);
    this.add
      .image(1225, 50, 'goldCoin')
      .setScale(0.6)
      .setScrollFactor(0)
      .setDepth(1001);
    this.add
      .text(1210, 700, '[Esc] 暂停', { fontFamily: 'monospace', fontSize: '13px', color: '#584a6a' })
      .setOrigin(1, 1)
      .setScrollFactor(0)
      .setDepth(1001);
  }

  private updateHud() {
    const g = this.hud;
    g.clear();
    // 血条
    g.fillStyle(0x000000, 0.6).fillRect(18, 18, 264, 20);
    g.fillStyle(0xa02020, 1).fillRect(20, 20, 260 * Math.max(0, this.hp / this.stats.maxHp), 16);
    if (this.shield > 0) g.fillStyle(0x9fd6e0, 0.9).fillRect(20, 16, Math.min(260, this.shield * 3), 3);
    // 经验条
    g.fillStyle(0x000000, 0.6).fillRect(18, 44, 264, 10);
    g.fillStyle(0x7a5fd0, 1).fillRect(20, 46, 260 * Math.min(1, this.xp / xpForLevel(this.level)), 6);
    // Boss 血条（顶部，spec §6）
    if (this.bossBarVisible && this.boss?.active) {
      g.fillStyle(0x000000, 0.7).fillRect(340, 54, 600, 16);
      g.fillStyle(0x8a1a4a, 1).fillRect(342, 56, 596 * Math.max(0, this.boss.hp / this.boss.maxHp), 12);
    }
    // 夜晚进度条（替代 emoji 月相，避免字体缺失）
    const progress = Math.min(1, this.gameTime / RUN_DURATION);
    g.fillStyle(0x000000, 0.6).fillRect(540, 42, 200, 6);
    g.fillStyle(0xc9a227, 0.9).fillRect(541, 43, 198 * progress, 4);
    const remaining = Math.max(0, RUN_DURATION - this.gameTime);
    const mm = Math.floor(remaining / 60);
    const ss = Math.floor(remaining % 60).toString().padStart(2, '0');
    this.timeText.setText(`${mm}:${ss}`);
    this.goldText.setText(`${this.gold}`);
    this.killText.setText(`收割 ${this.kills}  Lv.${this.level}`);
    // 祝福托盘（按神分组，技能名+等级）
    const byGod = new Map<string, string[]>();
    for (const [id, level] of this.pool.owned) {
      const def = BLESSING_BY_ID.get(id);
      if (!def) continue;
      const list = byGod.get(def.god) ?? [];
      list.push(level > 1 ? `${def.nameZh}${level}` : def.nameZh);
      byGod.set(def.god, list);
    }
    const lines: string[] = [];
    for (const [god, names] of byGod) {
      const label = god === 'duo' ? '双神' : god === 'generic' ? '祭品' : GOD_BY_ID.get(god as never)?.nameZh ?? god;
      lines.push(`${label}｜${names.join(' ')}`);
    }
    this.trayText.setText(lines.join('\n'));
  }

  // ─────────────────────────── 结束 ───────────────────────────

  private victory() {
    this.endRun(true);
  }

  abandonRun() {
    this.defeat();
  }

  private defeat() {
    this.endRun(false);
  }

  private endRun(won: boolean) {
    if (this.ended) return;
    this.ended = true;
    audio.stinger(won);
    audio.stopAmbient();
    const save = saveStore.load();
    save.gold += this.gold;
    save.stats.kills += this.kills;
    save.stats.runs += 1;
    if (won) save.stats.wins += 1;
    save.stats.bestTime = Math.max(save.stats.bestTime, Math.floor(this.gameTime));
    saveStore.persist(save);
    this.time.delayedCall(won ? 1200 : 600, () => {
      this.scene.stop('LevelUp');
      this.scene.stop('PauseMenu');
      this.scene.start('Result', {
        won,
        time: Math.floor(this.gameTime),
        kills: this.kills,
        gold: this.gold,
        level: this.level,
        cause: this.lastHitBy,
      });
    });
  }
}
