import { ENEMY_ATTACK_CONFIG } from '../Constants';
import { type EnemyAttack, type EnemyKind } from '../world/WorldLayout';

export function enemyChargeSpeed(kind: EnemyKind, phase2 = false): number {
  if (kind === 'boss') return phase2 ? 480 : 415;
  return kind === 'vampire' ? 405 : kind === 'dragon' ? 370 : 300;
}

// Rendering and firing use the same number and directions of projectiles.
type Volley = 'nova' | 'snipe' | 'breath' | 'fan';
export function volleySize(move: Volley, rage: boolean): number {
  const a = ENEMY_ATTACK_CONFIG;
  switch (move) {
    case 'nova':
      return rage ? a.rageNovaShots : a.novaShots;
    case 'breath':
      return rage ? a.rageBreathShots : a.breathShots;
    case 'fan':
      return a.fanShots;
    case 'snipe':
      return 1;
  }
}
export function shotAngle(move: Volley, angle: number, n: number, count: number): number {
  const a = ENEMY_ATTACK_CONFIG;
  return move === 'nova'
    ? angle + (n * Math.PI * 2) / count
    : angle + (n - (count - 1) / 2) * (move === 'breath' ? a.breathSpread : a.fanSpread);
}

export function enemyMeleeReach(kind: EnemyKind): number {
  return kind === 'zombie'
    ? ENEMY_ATTACK_CONFIG.zombieReach
    : kind === 'knight'
      ? ENEMY_ATTACK_CONFIG.knightReach
      : ENEMY_ATTACK_CONFIG.slashReach;
}
/** Радиусы обычных зон и их предварительного рисунка. */
export function enemyAreaRadius(move: EnemyAttack): number {
  switch (move) {
    case 'slam':
      return ENEMY_ATTACK_CONFIG.slamRadius;
    case 'curse':
      return ENEMY_ATTACK_CONFIG.curseRadius;
    case 'poison':
      return ENEMY_ATTACK_CONFIG.poisonRadius;
    case 'meteor':
    case 'blink':
      return ENEMY_ATTACK_CONFIG.meteorRadius;
    case 'nova':
      return ENEMY_ATTACK_CONFIG.novaPreviewRadius;
    case 'quake':
      return ENEMY_ATTACK_CONFIG.quakePreviewRadius;
    default:
      return ENEMY_ATTACK_CONFIG.summonWarningRadius;
  }
}
