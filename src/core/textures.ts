import Phaser from 'phaser';

/**
 * 程序化运行时纹理（spec §7：特效/图标不走 AI 生图，一致性更可控）。
 * BootScene 调用一次。
 */
export function createRuntimeTextures(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  // 1x1 白像素（粒子/闪白/线条基元）
  g.fillStyle(0xffffff, 1).fillRect(0, 0, 2, 2);
  g.generateTexture('px', 2, 2);
  g.clear();

  // 柔光圆（canvas 渐变）
  makeGlow(scene, 'glow64', 64, 'rgba(255,255,255,1)');

  // 环（脉冲/光环）
  g.lineStyle(4, 0xffffff, 1).strokeCircle(32, 32, 28);
  g.generateTexture('ring64', 64, 64);
  g.clear();

  // 镰刀弧光（新月形）
  g.fillStyle(0xffffff, 1);
  g.slice(48, 48, 44, Phaser.Math.DegToRad(-55), Phaser.Math.DegToRad(55), false);
  g.fillPath();
  g.fillStyle(0x000000, 0);
  g.generateTexture('arcRaw', 96, 96);
  g.clear();

  // 落雷（锯齿竖线）
  g.lineStyle(5, 0xffffff, 1);
  g.beginPath();
  g.moveTo(20, 0);
  g.lineTo(10, 26);
  g.lineTo(22, 30);
  g.lineTo(6, 64);
  g.strokePath();
  g.generateTexture('boltStrike', 28, 66);
  g.clear();

  // 实心圆（弹幕/余烬）
  g.fillStyle(0xffffff, 1).fillCircle(12, 12, 11);
  g.generateTexture('dot24', 24, 24);
  g.clear();

  // 骷髅环绕体（简化骷髅头：圆+眼窝）
  g.fillStyle(0xffffff, 1).fillCircle(14, 12, 10);
  g.fillRect(8, 18, 12, 7);
  g.fillStyle(0x000000, 1).fillCircle(10, 11, 2.6).fillCircle(18, 11, 2.6);
  g.generateTexture('skull28', 28, 28);
  g.clear();

  // 护盾泡
  g.lineStyle(3, 0xffffff, 0.9).strokeCircle(36, 36, 32);
  g.fillStyle(0xffffff, 0.15).fillCircle(36, 36, 32);
  g.generateTexture('bubble72', 72, 72);
  g.clear();

  // 地面拼块：深色墓园草地噪声
  makeGroundTile(scene);

  g.destroy();
}

function makeGlow(scene: Phaser.Scene, key: string, size: number, color: string): void {
  const canvas = scene.textures.createCanvas(key, size, size);
  if (!canvas) return;
  const ctx = canvas.getContext();
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, color);
  grad.addColorStop(0.55, color.replace('1)', '0.35)'));
  grad.addColorStop(1, color.replace('1)', '0)'));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  canvas.refresh();
}

function makeGroundTile(scene: Phaser.Scene): void {
  const size = 256;
  const canvas = scene.textures.createCanvas('ground', size, size);
  if (!canvas) return;
  const ctx = canvas.getContext();
  ctx.fillStyle = '#141a14';
  ctx.fillRect(0, 0, size, size);
  // 伪随机噪声点（固定种子式：用确定序列，避免每次启动地面不同没意义）
  let s = 12345;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < 900; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const shade = rnd();
    if (shade < 0.5) ctx.fillStyle = 'rgba(10,13,10,0.8)';
    else if (shade < 0.85) ctx.fillStyle = 'rgba(30,40,28,0.55)';
    else ctx.fillStyle = 'rgba(52,64,44,0.4)';
    const r = 1 + rnd() * 3;
    ctx.fillRect(x, y, r, r);
  }
  // 稀疏草簇
  ctx.strokeStyle = 'rgba(58,74,48,0.5)';
  for (let i = 0; i < 60; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 2, y - 5);
    ctx.moveTo(x, y);
    ctx.lineTo(x + 2, y - 6);
    ctx.stroke();
  }
  canvas.refresh();
}

/** 各伤害类型的主题色（伤害数字/特效 tint 用） */
export const DAMAGE_COLORS: Record<string, number> = {
  melee: 0xd8d8c8,
  fire: 0xff7a3c,
  lightning: 0x6fd7ff,
  bolt: 0x9fe8ff,
  frost: 0xa8dfef,
  soul: 0xb48ce8,
  dot: 0x8fbf6a,
};
