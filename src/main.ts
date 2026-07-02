import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { GameScene } from './scenes/GameScene';
import { LevelUpOverlay } from './scenes/LevelUpOverlay';
import { PauseMenu } from './scenes/PauseMenu';
import { ResultScene } from './scenes/ResultScene';
import { BLESSING_BY_ID } from './data/blessings';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 1280,
  height: 720,
  backgroundColor: '#0a0a10',
  pixelArt: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [BootScene, MenuScene, GameScene, LevelUpOverlay, PauseMenu, ResultScene],
});

// 调试/自动化测试句柄
(window as unknown as { __game: Phaser.Game }).__game = game;
(window as unknown as { __blessings: unknown }).__blessings = BLESSING_BY_ID;
