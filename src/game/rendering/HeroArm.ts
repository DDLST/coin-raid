import type Phaser from 'phaser';
import type { Point } from '../world/Navigation';
import { armElbow } from './WeaponAnimation';

import { ARM_GRID, armFrames, flexFrame } from './textures/ArmFrames';
type Sprite = Phaser.GameObjects.Image;

export function createSleeve(scene: Phaser.Scene) {
  return scene.add.image(0, 0, armFrames(scene, 'fox'), 0).setVisible(false);
}

// Only part of the bend projects onto the screen. As the hand passes
// close to the shoulder the elbow hangs down instead of orbiting the hand.
export function projectedElbow(shoulder: Point, wrist: Point, bend: number, profile: boolean) {
  const dx = wrist.x - shoulder.x,
    dy = wrist.y - shoulder.y;
  const d = Math.hypot(dx, dy);
  const joint = armElbow(shoulder, wrist, bend);
  const u = Math.min(1, d / 14);
  const blend = u * u * (3 - 2 * u);
  const arc = profile ? 0.84 : 0.48;
  const x = dx * 0.46,
    y = dy * 0.46;
  return {
    x:
      shoulder.x +
      x +
      (joint.x - shoulder.x - x) * arc * blend -
      bend * (profile ? 2.8 : 3.4) * (1 - blend),
    y: shoulder.y + y + (joint.y - shoulder.y - y) * arc * blend + 8.4 * (1 - blend),
  };
}

// Select a whole painted pose. Exact shoulder and hand anchors stay
// continuous between drawn reaches. Reflection reuses the opposite bend.
export function sleevePose(shoulder: Point, elbow: Point, grip: Point) {
  const { cols, rows, density, minReach } = ARM_GRID;
  const x = grip.x - shoulder.x,
    y = grip.y - shoulder.y;
  const d = Math.hypot(x, y);
  const dx = elbow.x - shoulder.x,
    dy = elbow.y - shoulder.y;
  const bend = d > 0.001 ? (dx * y - dy * x) / d : 0;
  const row = Math.min(rows - 1, Math.round(Math.abs(bend) * 2));
  const col = Math.min(cols - 1, Math.max(0, Math.round(d) - minReach));
  const reach = col + minReach;
  const scaleX =
    ((bend < 0 ? -1 : 1) * (1 + (Math.min(11.5, Math.abs(bend)) - row * 0.5) / (row * 0.5 + 4))) /
    density;
  return { frame: row * cols + col, angle: Math.atan2(-x, y), scaleX, scaleY: d / reach / density };
}

export function paintSleeve(
  sprite: Sprite,
  skin: string,
  shoulder: Point,
  elbow: Point,
  grip: Point,
) {
  const { pivotX, pivotY, width, height } = ARM_GRID;
  const pose = sleevePose(shoulder, elbow, grip);
  const dx = grip.x - shoulder.x,
    dy = grip.y - shoulder.y;
  const length = Math.hypot(dx, dy);
  const ex = elbow.x - shoulder.x,
    ey = elbow.y - shoulder.y;
  const ux = length > 0.001 ? dx / length : 0;
  const uy = length > 0.001 ? dy / length : 1;
  // Let the elbow travel along the length of the arm. In a deep
  // fold this is what puts the cuff back underneath the wrist.
  const axis = Math.max(2, length);
  const along = Math.max(0.9, Math.min(axis - 0.9, ex * ux + ey * uy));
  const offset = Math.max(-12, Math.min(12, ex * uy - ey * ux));
  const dynamic = length < 5 || length > 27.5 || Math.abs(along - length * 0.455) > 0.65;
  const poseFrame = dynamic
    ? flexFrame(sprite, skin, axis, Math.abs(offset), along)
    : { key: armFrames(sprite.scene, skin), frame: pose.frame, pivotX, pivotY, width, height };
  if (sprite.texture.key !== poseFrame.key) sprite.setTexture(poseFrame.key, poseFrame.frame);
  else if (Number(sprite.frame.name) !== poseFrame.frame) sprite.setFrame(poseFrame.frame);
  sprite
    .setPosition(shoulder.x, shoulder.y)
    .setVisible(true)
    .setOrigin(poseFrame.pivotX / poseFrame.width, poseFrame.pivotY / poseFrame.height)
    .setScale(
      dynamic ? Math.sign(pose.scaleX) / ARM_GRID.density : pose.scaleX,
      dynamic ? 1 / ARM_GRID.density : pose.scaleY,
    )
    .setRotation(pose.angle);
  const joint = {
    x: shoulder.x + along * ux + offset * uy,
    y: shoulder.y + along * uy - offset * ux,
  };
  const cuff = Math.atan2(joint.y - grip.y, joint.x - grip.x) - Math.PI / 2;
  return { elbow: joint, cuff };
}
