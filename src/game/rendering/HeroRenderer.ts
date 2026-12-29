import Phaser from 'phaser';
import {
  DODGE_TIME,
  UPPER_ARM_LENGTH,
  FOREARM_LENGTH,
  INTRO_DURATION,
  PLAYER_CONFIG,
  ROLL_GRIPS,
  ULTIMATE_CONFIG,
  WEAPON_ART,
  WEAPON_STEAL_AT,
} from '../Constants';
import { type GameScene } from '../GameScene';
import { weaponFor } from '../progression/PlayerProgression';
import { type Point } from '../world/Navigation';
import {
  ARM_SCALE,
  ARM_PIVOT,
  HAND_PIVOT,
  BODY_PIVOT,
  BODY_SIZE,
  BODY_SCALE,
  createArmedMotionArtwork,
  createRollArtwork,
} from './textures/CharacterTextures';
import { ARMOR_SCALE } from './textures/GroveTextures';
import { footAt, prepareRun, rise, RUN_FRAMES, STRIDE } from './textures/RunCycle';
import { armElbow, weaponPose, weaponTexture } from './WeaponAnimation';

/** Поза героя, броня, хват оружия, руки и визуальные зоны его атак. */
export class HeroRenderer {
  constructor(private readonly context: GameScene) {}

  hideArms(): void {
    const { visuals } = this.context;
    for (const arm of visuals.arms) {
      for (const part of [arm.upper, arm.forearm, arm.hand, arm.shoulder]) {
        part.setVisible(false);
      }
    }
  }

  bodyPoint(x: number, y: number, lift: number): Point {
    const { visuals } = this.context;
    const a = visuals.player.rotation;
    return {
      x: visuals.player.x + Math.cos(a) * x - Math.sin(a) * y,
      y: visuals.player.y - lift + Math.sin(a) * x + Math.cos(a) * y,
    };
  }

  reachableGrip(grip: Point, shoulder: Point, rotation: number): Point {
    const angle = rotation - Math.PI / 2;
    const ox = Math.cos(angle) * 1.5;
    const oy = Math.sin(angle) * 1.5;
    const dx = grip.x - ox - shoulder.x;
    const dy = grip.y - oy - shoulder.y;
    const d = Math.hypot(dx, dy);
    const scale = Math.min(1, (UPPER_ARM_LENGTH + FOREARM_LENGTH - 0.05) / Math.max(d, 0.01));
    return { x: shoulder.x + dx * scale + ox, y: shoulder.y + dy * scale + oy };
  }

  drawArm(
    index: number,
    shoulder: Point,
    grip: Point,
    rotation: number,
    depth: number,
    open = false,
    side = 1,
    restingElbow?: Point,
  ): void {
    const { hero, visuals } = this.context;
    const parts = visuals.arms[index];
    const angle = rotation - Math.PI / 2;
    const wrist = {
      x: grip.x - Math.cos(angle) * 1.5,
      y: grip.y - Math.sin(angle) * 1.5,
    };
    // В профиль обе лапы сгибаются к поясу. В анфас локти направлены в стороны.
    const elbow = restingElbow ?? armElbow(shoulder, wrist, (index === 0 ? -1 : 1) * side);
    const alpha = visuals.player.alpha;
    // Используем живописные части одного атласа. Концы скрыты под наплечником и манжетой.
    const segment = (
      image: Phaser.GameObjects.Image,
      from: Point,
      to: Point,
      width: number,
      inset: number,
    ) => {
      const angle = Math.atan2(to.y - from.y, to.x - from.x);
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      image
        .setVisible(true)
        .setPosition(from.x - Math.cos(angle) * inset, from.y - Math.sin(angle) * inset)
        .setOrigin(0.5, ARM_PIVOT)
        .setDisplaySize(
          width * ARM_SCALE,
          (length + inset + (image === parts.upper ? 1.1 : 2.2)) * ARM_SCALE,
        )
        .setRotation(angle - Math.PI / 2)
        .setDepth(depth)
        .setAlpha(alpha);
    };
    parts.upper.setTexture(this.context.journey.profile.skin + '-arm-upper');
    segment(parts.upper, shoulder, elbow, 10.4, 3.4);
    segment(parts.forearm, elbow, wrist, 9.3, 2.0);
    const armor = this.context.journey.profile.armor;
    const outward = elbow.x - shoulder.x;
    const cap = armor === 'iron' ? 15 : 13;
    parts.shoulder
      .setTexture('pauldron-' + armor)
      .setVisible(armor !== 'travel')
      .setFlipX(outward > 0)
      .setDisplaySize(cap * ARMOR_SCALE, cap * ARMOR_SCALE)
      .setPosition(shoulder.x + outward * 0.23, shoulder.y + (elbow.y - shoulder.y) * 0.22)
      .setRotation(-outward * 0.034 + visuals.player.rotation)
      .setDepth(depth + 0.025)
      .setAlpha(alpha);
    const cuff = Math.atan2(elbow.y - grip.y, elbow.x - grip.x) - Math.PI / 2;
    parts.hand
      .setVisible(true)
      .setTexture(open ? 'hand-open' : index === 0 ? 'hand-grip' : 'hand-palm')
      .setOrigin(0.5, HAND_PIVOT)
      .setPosition(grip.x, grip.y)
      .setDisplaySize((open ? 10.5 : 8.8) * ARM_SCALE, 12 * ARM_SCALE)
      .setFlipX(index === 1)
      .setRotation(cuff)
      .setDepth(depth + (index === 0 || (!open && depth > visuals.player.depth) ? 0.28 : 0.04))
      .setAlpha(alpha);
    for (const part of [parts.upper, parts.forearm, parts.hand, parts.shoulder]) {
      if (hero.hurtFlash > 0) {
        part.setTint(0xff8c92);
      } else {
        part.clearTint();
      }
    }
  }

  drawBody() {
    const { hero, worldState, journey, visuals } = this.context;
    createArmedMotionArtwork(this.context, journey.profile.skin);
    prepareRun(this.context, journey.profile.skin);
    createRollArtwork(this.context, journey.profile.skin);
    const t = visuals.animationTime;
    const item = weaponFor(journey.profile);
    const spec = this.context.combat.currentAttackSpec();
    const w = { ...item, ...spec };
    const moving = Math.hypot(hero.velocity.x, hero.velocity.y) > 10;
    const running = moving && hero.dodgeLeft <= 0 && this.context.flow.state !== 'dying';
    const phase = (hero.strideDistance % STRIDE) / STRIDE;
    const step = Math.round(phase * RUN_FRAMES) % RUN_FRAMES;
    const facing =
      hero.dodgeLeft > 0
        ? Math.atan2(hero.dodgeVector.y, hero.dodgeVector.x)
        : hero.ultimateLeft > 0
          ? hero.ultimateAngle
          : hero.attackTime >= 0
            ? hero.attackAngle
            : running && hero.guardLeft <= 0
              ? Math.atan2(hero.velocity.y, hero.velocity.x)
              : hero.face;
    const direction =
      Math.abs(Math.cos(facing)) > 0.72
        ? Math.cos(facing) < 0
          ? 'left'
          : 'right'
        : Math.sin(facing) < 0
          ? 'back'
          : 'front';
    const rollPhase = Math.min(3, Math.floor((1 - hero.dodgeLeft / DODGE_TIME) * 4));
    const held =
      hero.armed &&
      this.context.flow.state !== 'dying' &&
      !(
        this.context.flow.state === 'intro' && INTRO_DURATION - journey.introLeft >= WEAPON_STEAL_AT
      );
    let poseTime = hero.attackTime;
    const profile = direction === 'left' || direction === 'right';
    const side = direction === 'left' || direction === 'back' ? -1 : 1;
    let poseAngle = hero.attackTime >= 0 ? hero.attackAngle : facing;
    let poseSpec = {
      windup: w.windup,
      activeEnd: w.activeEnd,
      duration: w.duration,
      arc: w.arc,
    };
    let poseHeavy = hero.heavyAttack;
    let poseCombo = hero.combo;
    let chain = false;
    if (spec.pulses > 1 && poseTime >= w.windup && poseTime <= w.activeEnd) {
      const pulse = Math.min(
        spec.pulses - 0.00001,
        ((poseTime - w.windup) / Math.max(0.01, w.activeEnd - w.windup)) * spec.pulses,
      );
      poseCombo = Math.floor(pulse);
      poseTime = pulse % 1;
      poseSpec = { windup: 0, activeEnd: 1, duration: 1, arc: w.arc };
      chain = true;
    }
    if (hero.ultimateLeft > 0) {
      const total = ULTIMATE_CONFIG.duration - hero.ultimateLeft;
      const cycle =
        w.style === 'axe' || w.style === 'sword'
          ? ULTIMATE_CONFIG.animationCycle
          : ULTIMATE_CONFIG.duration;
      poseTime = total % cycle;
      poseAngle = hero.ultimateAngle;
      poseSpec = {
        windup: cycle * 0.2,
        activeEnd: cycle * 0.7,
        duration: cycle,
        arc: w.style === 'spear' ? ULTIMATE_CONFIG.spearArc : 1.4,
      };
      poseHeavy = w.style === 'axe';
    }
    const pose = weaponPose(
      w.id,
      poseAngle,
      poseTime,
      poseSpec.windup,
      poseSpec.activeEnd,
      poseSpec.duration,
      poseSpec.arc,
      poseHeavy,
      {
        combo: poseCombo,
        skill: hero.activeSkill,
        guard: hero.guardLeft > 0,
        runPhase: running ? phase * Math.PI * 2 : undefined,
        side,
        roll: hero.dodgeLeft > 0 ? 1 - hero.dodgeLeft / DODGE_TIME : undefined,
        chain,
      },
    );
    if (hero.dodgeLeft > 0) {
      const [x, y] = ROLL_GRIPS[direction][rollPhase];
      pose.handX = (x - 64) * BODY_SCALE;
      pose.handY = (y - 128 * 0.68) * BODY_SCALE;
      pose.rotation =
        facing + Math.PI / 2 + Math.sin((1 - hero.dodgeLeft / DODGE_TIME) * Math.PI * 2) * 0.4;
    }
    const modular = this.context.flow.state !== 'dying' && hero.dodgeLeft <= 0;
    const key =
      hero.dodgeLeft > 0
        ? `${journey.profile.skin}-${direction}-roll-${rollPhase}`
        : running
          ? journey.profile.skin + '-gait'
          : modular
            ? `${journey.profile.skin}-armed-${direction}`
            : direction === 'front'
              ? journey.profile.skin
              : journey.profile.skin + '-' + direction;
    const bounce = running
      ? rise(step / RUN_FRAMES)
      : hero.dodgeLeft > 0
        ? 0
        : 0.48 * Math.sin(t * 2.5);
    const reach = running ? footAt(phase).x / 16 : 0;
    const swingArm = running ? footAt(phase + 0.5).x / 16 : 0;
    const relaxed = hero.attackTime < 0 && hero.guardLeft <= 0 && hero.ultimateLeft <= 0;
    if (running && relaxed && held) {
      pose.handX += side * (profile ? swingArm * (pose.both ? 1.6 : 3) : 1.4 * swingArm);
      pose.handY += profile ? -1 : 2 * swingArm;
      pose.rotation += side * (pose.both ? 0.05 : 0.095) * swingArm;
    }
    const lift =
      bounce +
      (hero.activeSkill === 'axe_leap' && hero.attackTime >= 0
        ? Math.sin(Math.min(1, hero.attackTime / w.duration) * Math.PI) * 12
        : 0);
    visuals.player
      .setTexture(key, running ? (profile ? 'side' : direction) + step : undefined)
      .setOrigin(0.5, BODY_PIVOT + (lift - (running ? bounce : 0)) / (BODY_SIZE * BODY_SCALE))
      .setFlipX(running && direction === 'left')
      .setAngle(
        (held ? pose.lean : 0) + (running && relaxed ? (profile ? side * 3.4 : swingArm * 1.3) : 0),
      )
      .setScale(
        BODY_SCALE,
        BODY_SCALE * (moving || hero.dodgeLeft > 0 ? 1 : 1 + Math.sin(t * 2.5) * 0.004),
      )
      .setDepth(20 + visuals.player.y * 0.01);
    visuals.playerShadow
      .setDepth(worldState.area === 'interior' ? 15 : 8)
      .setPosition(visuals.player.x, visuals.player.y + 27)
      .setScale(hero.dodgeLeft > 0 ? 1.3 : running ? 1.04 - bounce * 0.045 : 1);
    if (hero.hurtFlash > 0) {
      visuals.player.setTint(0xff8c92);
    } else {
      visuals.player.clearTint();
    }
    visuals.player.setAlpha(
      hero.hurtLeft > 0 && this.context.flow.state === 'playing'
        ? 0.84 + Math.sin(t * 32) * 0.1
        : 1,
    );

    const armor = journey.profile.armor;
    // Кадры переката уже содержат согнутые лапы. Привязываем ткань к спине в каждом кадре.
    const roll = hero.dodgeLeft > 0;
    const anchor =
      direction === 'front'
        ? [
            [51, 52],
            [43, 56],
            [53, 67],
            [65, 55],
          ]
        : direction === 'back'
          ? [
              [46, 45],
              [39, 68],
              [53, 66],
              [51, 47],
            ]
          : [
              [53, 43],
              [55, 50],
              [47, 62],
              [54, 44],
            ];
    const [rx, ry] = anchor[rollPhase] ?? [0, 0];
    const torso = roll
      ? this.bodyPoint(
          ((direction === 'left' ? 97 - rx : rx) - 48.5) * 0.948,
          (ry - 66) * 0.948,
          lift,
        )
      : this.bodyPoint(profile ? side * 1.1 : 0, direction === 'back' ? -20 : -16, lift);
    const width = profile ? (held ? 24 : 20) : held ? 34 : 27;
    const height = direction === 'back' ? 26 : armor === 'robe' ? 34 : 30;
    visuals.armorSprite
      .setVisible(this.context.flow.state !== 'dying' && armor !== 'travel')
      .setTexture(
        `armor-${armor}-${roll && rollPhase > 0 && rollPhase < 3 ? 'back' : profile ? 'side' : direction}`,
      )
      .setPosition(torso.x, torso.y)
      .setDisplaySize((roll ? 21 : width) * ARMOR_SCALE, (roll ? 17 : height) * ARMOR_SCALE)
      .setFlipX(direction === 'left')
      .setAngle(roll ? side * [12, 83, 160, 15][rollPhase] : visuals.player.angle)
      .setAlpha(visuals.player.alpha)
      .setDepth(visuals.player.depth + 0.1);
    if (hero.hurtFlash > 0) visuals.armorSprite.setTint(0xff8c92);
    else visuals.armorSprite.clearTint();
    const swing = pose.angle;
    const art = WEAPON_ART[w.id];
    const rotation = pose.rotation + visuals.player.rotation;
    const weaponDepth = visuals.player.depth + (direction === 'back' && pose.behind ? -0.35 : 0.5);
    const socket = profile ? -6.4 : 11.3;
    const shoulders = [
      this.bodyPoint(side * (socket + swingArm * 1.1), -25.4 + reach * 0.7, lift),
      this.bodyPoint(side * ((profile ? 3 : -socket) + reach * 1.1), -25.4 + swingArm * 0.7, lift),
    ];
    const relaxedHand = (index: number) => {
      const phaseX = index ? reach : swingArm;
      const across = index ? -side : side;
      return this.bodyPoint(
        profile ? side * ((index ? 9 : 3) + phaseX * 10.5) : across * (13.5 - phaseX * 3),
        -4.5 -
          Math.max(0, phaseX) * (profile ? 9 : 7) +
          Math.min(0, phaseX) * 2 +
          Math.sin(t * 2.5) * 0.45,
        lift,
      );
    };
    const freeElbow = (index: number) => {
      const motion = index ? reach : swingArm;
      const lateral = profile
        ? (index ? 3 : -6) + 7.5 * motion
        : (index ? -1 : 1) * (15 + 1.3 * Math.abs(motion));
      return this.bodyPoint(side * lateral, -14.1 - 3.1 * motion * motion, lift);
    };
    let hand = this.bodyPoint(pose.handX, pose.handY, lift);
    let other = this.bodyPoint(
      profile && !pose.both && !pose.casting ? side * 8 : pose.otherX,
      pose.otherY,
      lift,
    );
    if (!pose.both && !pose.casting) other = relaxedHand(1);
    if (hero.dodgeLeft <= 0) {
      if (!held) {
        hand = relaxedHand(0);
        other = relaxedHand(1);
      } else if (pose.both) {
        const distance = w.style === 'spear' ? -12 : w.style === 'axe' ? -8 : -6;
        const dx = Math.cos(rotation - Math.PI / 2) * distance;
        const dy = Math.sin(rotation - Math.PI / 2) * distance;
        for (let n = 0; n < 4; n++) {
          hand = this.reachableGrip(hand, shoulders[0], rotation);
          other = { x: hand.x + dx, y: hand.y + dy };
          const clamped = this.reachableGrip(other, shoulders[1], rotation);
          hand.x += clamped.x - other.x;
          hand.y += clamped.y - other.y;
        }
        other = { x: hand.x + dx, y: hand.y + dy };
      } else {
        hand = this.reachableGrip(hand, shoulders[0], rotation);
        other = this.reachableGrip(
          other,
          shoulders[1],
          pose.casting
            ? pose.otherAngle + visuals.player.rotation
            : Math.PI + visuals.player.rotation,
        );
      }
    }
    visuals.sword
      .setVisible(held)
      .setTexture(weaponTexture(w.id))
      .clearTint()
      .setDisplaySize(art.size, art.size)
      .setOrigin(art.gripX, art.gripY)
      .setPosition(hand.x, hand.y)
      .setRotation(rotation)
      .setDepth(weaponDepth)
      .setAlpha(visuals.player.alpha);
    this.hideArms();
    if (modular && !held) {
      const depth = visuals.player.depth;
      for (let i = 0; i < 2; i++) {
        const z = profile ? (i === 0 ? 0.25 : -0.25) : direction === 'back' ? -0.2 : 0.2;
        const angle = Math.PI + visuals.player.rotation;
        const grip = this.reachableGrip(i ? other : hand, shoulders[i], angle);
        this.drawArm(
          i,
          shoulders[i],
          grip,
          angle,
          depth + z,
          false,
          profile ? -side : side,
          freeElbow(i),
        );
      }
    } else if (held) {
      if (hero.dodgeLeft > 0) {
        visuals.arms[0].hand
          .setVisible(true)
          .setTexture('hand-grip')
          .setFlipX(false)
          .setOrigin(0.5, HAND_PIVOT)
          .setPosition(hand.x, hand.y)
          .setDisplaySize(10 * ARM_SCALE, 15 * ARM_SCALE)
          .setRotation(rotation)
          .setDepth(weaponDepth + 0.08)
          .setAlpha(visuals.player.alpha);
      } else {
        this.drawArm(
          0,
          shoulders[0],
          hand,
          rotation,
          weaponDepth - 0.24,
          false,
          profile ? -side : side,
        );
        this.drawArm(
          1,
          shoulders[1],
          other,
          pose.both
            ? rotation
            : pose.casting
              ? pose.otherAngle + visuals.player.rotation
              : Math.PI + visuals.player.rotation,
          pose.both
            ? weaponDepth - 0.25
            : visuals.player.depth + (direction === 'back' || profile ? -0.2 : 0.18),
          pose.casting,
          side,
          pose.both || pose.casting ? undefined : freeElbow(1),
        );
      }
    }

    return { t, w, poseTime, poseSpec, held, art, rotation, hand, swing };
  }

  drawOverlays(frame: ReturnType<HeroRenderer['drawBody']>): void {
    const { hero, worldState, ui, visuals } = this.context;
    const t = visuals.animationTime;
    const g = visuals.combatInk;
    const { w, poseTime, poseSpec, held, art, rotation, hand, swing } = frame;
    const active =
      (hero.attackTime >= w.windup && hero.attackTime <= w.activeEnd) ||
      (hero.ultimateLeft > 0 && poseTime >= poseSpec.windup && poseTime <= poseSpec.activeEnd);
    const tipDistance = (art.gripY - art.tipY) * art.size;
    const tip = {
      x: hand.x + Math.cos(rotation - Math.PI / 2) * tipDistance,
      y: hand.y + Math.sin(rotation - Math.PI / 2) * tipDistance,
    };
    if (!held || !active || visuals.trailWeapon !== w.id || hero.attackTime < visuals.trailAttack) {
      visuals.weaponTrail = [];
    }
    visuals.trailWeapon = w.id;
    visuals.trailAttack = hero.attackTime;
    if (held && active) {
      const last = visuals.weaponTrail.at(-1);
      if (!last || Math.hypot(tip.x - last.x, tip.y - last.y) > 0.5) {
        visuals.weaponTrail.push(tip);
      }
      if (visuals.weaponTrail.length > 7) {
        visuals.weaponTrail.shift();
      }
      for (let i = 1; i < visuals.weaponTrail.length; i++) {
        const from = visuals.weaponTrail[i - 1];
        const to = visuals.weaponTrail[i];
        g.lineStyle(2 + i * 0.7, w.color, (i / visuals.weaponTrail.length) * 0.45);
        g.lineBetween(from.x, from.y, to.x, to.y);
      }
    }
    if (held && w.style === 'staff' && (hero.attackTime >= 0 || hero.ultimateLeft > 0)) {
      this.context.effects.drawCombatImage(
        w.id === 'runicstaff' ? 'shot-spirit' : 'shot-violet',
        tip.x,
        tip.y,
        25 + Math.sin(t * 30) * 3,
        swing,
        active ? 0.75 : 0.3,
      );
    }
    for (const fx of visuals.effects) {
      const fade = fx.life / fx.max;
      const reach = fx.radius * (1 + (1 - fade) * 0.25);
      g.lineStyle(9 * fade + 1, fx.color, fade * 0.65);
      if (fx.kind === 'slash') {
        this.context.effects.drawCombatImage(
          'fx-slash',
          fx.x + Math.cos(fx.angle) * reach * 0.52,
          fx.y + Math.sin(fx.angle) * reach * 0.52,
          reach * 1.2,
          fx.angle,
          fade * 0.75,
        );
      }
      if (fx.kind === 'ring') {
        g.strokeCircle(fx.x, fx.y, reach);
      } else if (fx.kind === 'thrust') {
        g.lineBetween(
          fx.x,
          fx.y,
          fx.x + Math.cos(fx.angle) * reach,
          fx.y + Math.sin(fx.angle) * reach,
        );
      } else {
        g.beginPath();
        g.arc(fx.x, fx.y, reach, fx.angle - 0.8, fx.angle + 0.8, false);
        g.strokePath();
      }
    }
    if (hero.counterLeft > 0) {
      const e = worldState.enemies.find((e) => e.id === hero.counterTarget && !e.dead);
      if (e) {
        g.lineStyle(3, 0xffe4a0, 0.8);
        g.strokeCircle(e.sprite.x, e.sprite.y, e.radius + 20 + Math.sin(t * 16) * 3);
        g.lineBetween(visuals.player.x, visuals.player.y, e.sprite.x, e.sprite.y);
      }
    }
    if (hero.shieldLeft > 0) {
      g.lineStyle(3, 0xb1e8ec, 0.6);
      g.strokeCircle(visuals.player.x, visuals.player.y, 43 + Math.sin(t * 5) * 3);
    }
    if (hero.guardLeft > 0) {
      this.context.effects.cone(
        g,
        visuals.player,
        hero.face,
        60,
        PLAYER_CONFIG.parryFrontArc,
        0xffe3a1,
        0.22,
      );
    }
    this.context.tutorial.drawTeachingCue();
    if (ui.mouse && this.context.flow.state === 'playing') {
      const at = this.context.cameras.main.getWorldPoint(ui.mouse.x, ui.mouse.y);
      g.lineStyle(1, 0xb7f0e9, 0.62);
      g.strokeCircle(at.x, at.y, 6);
      g.lineBetween(at.x - 10, at.y, at.x - 3, at.y);
      g.lineBetween(at.x + 3, at.y, at.x + 10, at.y);
    }
    if (hero.attackTime >= 0) {
      const active = hero.attackTime >= w.windup && hero.attackTime <= w.activeEnd;
      const alpha = active
        ? 0.5
        : hero.attackTime < w.windup
          ? 0.08
          : Math.max(0, 0.24 * (1 - (hero.attackTime - w.activeEnd) / (w.duration - w.activeEnd)));
      if (w.type === 'thrust' || hero.activeSkill === 'axe_fault') {
        g.lineStyle(active ? 2 : 1, w.color, alpha * 0.4);
        g.lineBetween(
          hand.x,
          hand.y,
          visuals.player.x + Math.cos(hero.attackAngle) * w.reach,
          visuals.player.y + Math.sin(hero.attackAngle) * w.reach,
        );
      } else if (w.type !== 'magic') {
        g.lineStyle(active ? 4 : 2, w.color, alpha * 0.55);
        g.beginPath();
        g.arc(
          visuals.player.x,
          visuals.player.y,
          w.reach * 0.8,
          hero.attackAngle - w.arc,
          hero.attackAngle + w.arc,
          false,
        );
        g.strokePath();
        if (active) {
          g.lineStyle(1, 0xf5ffeb, 0.4);
          g.lineBetween(hand.x, hand.y, tip.x, tip.y);
        }
      }
    }
    if (hero.ultimateLeft > 0) {
      g.lineStyle(5, w.color, (hero.ultimateLeft / ULTIMATE_CONFIG.duration) * 0.75);
      if (w.style === 'spear') {
        g.lineBetween(
          visuals.player.x,
          visuals.player.y,
          visuals.player.x + Math.cos(hero.ultimateAngle) * ULTIMATE_CONFIG.spearReach,
          visuals.player.y + Math.sin(hero.ultimateAngle) * ULTIMATE_CONFIG.spearReach,
        );
      } else {
        g.strokeCircle(
          visuals.player.x,
          visuals.player.y,
          (w.style === 'axe' ? ULTIMATE_CONFIG.axeReach : ULTIMATE_CONFIG.swordReach) *
            (1 - (hero.ultimateLeft / ULTIMATE_CONFIG.duration) * 0.4),
        );
      }
    }
  }
}
