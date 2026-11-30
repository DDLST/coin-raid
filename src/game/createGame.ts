import Phaser from 'phaser';
import { GAME_CONFIG } from './Constants';
import { GameScene, type StartAction } from './GameScene';
import { type ForestAudio } from './audio/GameAudio';
import { type LoadedArtwork } from './rendering/ArtworkAssets';

export type { StartAction } from './GameScene';

export function createGame(
  parent: string,
  action: StartAction,
  artwork: LoadedArtwork[],
  audio: ForestAudio,
): Phaser.Game {
  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent,
    width: document.getElementById(parent)?.clientWidth || GAME_CONFIG.fallbackWidth,
    height: document.getElementById(parent)?.clientHeight || GAME_CONFIG.fallbackHeight,
    backgroundColor: GAME_CONFIG.backgroundColor,
    scene: [new GameScene(action, artwork, audio)],
    fps: { target: GAME_CONFIG.targetFps },
    audio: { noAudio: true },
    render: { powerPreference: 'high-performance' },
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
  };

  return new Phaser.Game(config);
}
