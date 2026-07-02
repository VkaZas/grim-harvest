import Phaser from 'phaser';
import type { EnemyDef } from '../data/enemies';
import type { StatusHost, EnemyFlags } from '../systems/StatusManager';

let nextEntityId = 1;

/**
 * 敌人（无 Arcade 物理：移动/碰撞全走手动 + 空间哈希）。
 * 对象池复用；每次激活分配新 id，避免状态黑板串档。
 */
export class Enemy extends Phaser.GameObjects.Sprite implements StatusHost {
  id = 0;
  def!: EnemyDef;
  hp = 1;
  maxHp = 1;
  atk = 1;
  baseSpeed = 10;
  isElite = false;
  isBoss = false;
  flags: EnemyFlags = {};
  /** 冻结到期时间 */
  frozenUntil = 0;
  /** 冰缓速度系数（StatusManager 之外缓存，每帧由 GameScene 刷新） */
  slowMult = 1;
  /** 击退速度分量 */
  kbX = 0;
  kbY = 0;
  /** 远程敌人下次开火 */
  nextShot = 0;
  /** 环绕体/光环对该敌人的下次可命中时间 */
  contactCooldowns = new Map<string, number>();
  private animTimer = 0;
  private frameIdx = 0;

  /** 基础 tint（怨灵紫等），受击闪白后恢复到它而非 clearTint */
  baseTint = 0xffffff;

  activate(def: EnemyDef, x: number, y: number, hpMult: number, atkMult: number): void {
    this.scene.tweens.killTweensOf(this); // 池复用：清掉上一任身上的 tween（淡出/消散）
    this.id = nextEntityId++;
    this.baseTint = 0xffffff;
    this.def = def;
    this.maxHp = Math.round(def.hp * hpMult);
    this.hp = this.maxHp;
    this.atk = Math.round(def.atk * atkMult);
    this.baseSpeed = def.speed;
    this.isElite = def.isElite ?? false;
    this.isBoss = def.isBoss ?? false;
    this.flags = def.flags;
    this.frozenUntil = 0;
    this.slowMult = 1;
    this.kbX = 0;
    this.kbY = 0;
    this.nextShot = 0;
    this.contactCooldowns.clear();
    this.setTexture(def.sprite, 0);
    this.setPosition(x, y);
    this.setActive(true).setVisible(true);
    this.setAlpha(1).setScale(1);
    this.clearTint();
    this.setDepth(10);
  }

  /** 恢复基础外观（受击闪白结束时调用） */
  restoreTint(): void {
    if (this.baseTint === 0xffffff) this.clearTint();
    else this.setTint(this.baseTint);
  }

  /** 简易两帧动画 + 走路顶伏 */
  animate(dt: number, moving: boolean): void {
    this.animTimer += dt;
    const speed = moving ? 0.22 : 0.4;
    if (this.animTimer >= speed) {
      this.animTimer = 0;
      this.frameIdx = 1 - this.frameIdx;
      this.setFrame(this.frameIdx);
    }
  }

  get radius(): number {
    return this.def.radius;
  }
}
