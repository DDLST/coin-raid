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
import { prepareRun, rise, STRIDE } from './textures/RunCycle';
import { HeroMotion } from './HeroMotion';
import { armElbow, weaponPose, weaponTexture } from './WeaponAnimation';

/** Поза героя, броня, хват оружия, руки и визуальные зоны его атак. */
export class HeroRenderer {
  private readonly motion = new HeroMotion();
  private lastTrace = 0;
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
    y -= lift;
    return {
      x: visuals.player.x + Math.cos(a) * x - Math.sin(a) * y,
      y: visuals.player.y + Math.sin(a) * x + Math.cos(a) * y,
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
    reach = 0,
  ): void {
    const { hero, visuals } = this.context;
    const parts = visuals.arms[index];
    const angle = rotation - Math.PI / 2;
    const wrist = {
      x: grip.x - Math.cos(angle) * 1.5,
      y: grip.y - Math.sin(angle) * 1.5,
    };
    // В профиль обе лапы сгибаются к поясу. В анфас локти направлены в стороны.
    let elbow = restingElbow;
    if (!elbow || reach > 0) {
      const target = armElbow(shoulder, wrist, (index === 0 ? -1 : 1) * side);
      elbow = elbow
        ? { x: elbow.x + (target.x - elbow.x) * reach, y: elbow.y + (target.y - elbow.y) * reach }
        : target;
    }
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
    parts.forearm.setTexture(this.context.journey.profile.skin + '-arm-bracer');
    segment(parts.upper, shoulder, elbow, 11.4, 4.2);
    segment(parts.forearm, elbow, wrist, 10.1, 2.6);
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
        part.setTint(0xa4eaff);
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
    const velocity = this.context.flow.state === 'playing' ? hero.velocity : { x: 0, y: 0 };
    const running = Math.hypot(velocity.x, velocity.y) > 5;
    const phase = (hero.strideDistance % STRIDE) / STRIDE;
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
    const roll = hero.dodgeLeft > 0;
    const { direction, stride, turn, dt, brace } = this.motion.sample(
      visuals.player,
      t,
      facing,
      velocity,
      roll,
      hero.attackTime >= 0 || hero.ultimateLeft > 0 || hero.guardLeft > 0,
      hero.guardLeft > 0 && hero.ultimateLeft <= 0 && hero.attackTime < 0 && !roll,
    );
    const rollTime = 1 - hero.dodgeLeft / DODGE_TIME;
    const rollPhase = Math.min(3, Math.floor(rollTime * 4));
    const tuck = roll ? Math.sin(Math.PI * rollTime) : 0;
    const held =
      hero.armed &&
      this.context.flow.state !== 'dying' &&
      !(
        this.context.flow.state === 'intro' && INTRO_DURATION - journey.introLeft >= WEAPON_STEAL_AT
      );
    const profile = direction === 'left' || direction === 'right';
    const view = profile ? 'side' : direction;
    const side = direction === 'left' || direction === 'back' ? -1 : 1;
    const cycle =
      w.style === 'axe' || w.style === 'sword'
        ? ULTIMATE_CONFIG.animationCycle
        : ULTIMATE_CONFIG.duration;
    const ultimate = hero.ultimateLeft > 0;
    const poseTime = ultimate
      ? (ULTIMATE_CONFIG.duration - hero.ultimateLeft) % cycle
      : hero.attackTime;
    const poseSpec = ultimate
      ? {
          windup: cycle * 0.2,
          activeEnd: cycle * 0.7,
          duration: cycle,
          arc: w.style === 'spear' ? ULTIMATE_CONFIG.spearArc : 1.4,
        }
      : w;
    const pose = weaponPose(
      w.id,
      facing,
      poseTime,
      poseSpec.windup,
      poseSpec.activeEnd,
      poseSpec.duration,
      poseSpec.arc,
      ultimate ? w.style === 'axe' : hero.heavyAttack,
      {
        combo: ultimate || hero.activeSkill ? 0 : hero.combo,
        skill: hero.activeSkill,
        brace,
        pulses: ultimate ? 1 : spec.pulses,
        side,
        profile,
      },
    );
    // The final left-facing source painting actually faces east. Mirror the
    // right landing with its own grip to avoid a one-frame reversal.
    const mirrorLanding = roll && direction === 'left' && rollPhase === 3;
    const rollView = mirrorLanding ? 'right' : direction;
    const modular = this.context.flow.state !== 'dying' && !roll;
    const key = roll
      ? `${journey.profile.skin}-${rollView}-roll-${rollPhase}`
      : modular
        ? `${journey.profile.skin}-torso-${view}`
        : direction === 'front'
          ? journey.profile.skin
          : journey.profile.skin + '-' + direction;
    const breath = Math.sin(t * 2.5) * (1 - stride);
    const bounce = modular ? rise(phase) * stride + 0.44 * breath : 0;
    const reach = Math.cos((phase + 0.057) * 2 * Math.PI) * stride;
    const swingArm = -reach;
    const relaxed = poseTime < 0 && hero.guardLeft <= 0;
    if (relaxed && held) {
      pose.handX += side * (profile ? swingArm * (pose.both ? 1.1 : 2.2) : 0.85 * swingArm);
      pose.handY += 0.8 * reach - stride;
      pose.rotation += side * ((pose.both ? 0.03 : 0.056) * swingArm + 0.014 * breath);
    }
    if (roll) {
      const [x, y] = ROLL_GRIPS[rollView][rollPhase];
      pose.handX = (x - 64) * BODY_SCALE * (mirrorLanding ? -1 : 1);
      pose.handY = (y - 128 * 0.68) * BODY_SCALE;
      // Keep long weapons outside the face on the landing frame. Carry this
      // last wrist angle into the next stance so the blade does not snap upright.
      pose.rotation += side * 0.48 * tuck;
      if (rollPhase === 0 && (w.style === 'axe' || w.style === 'staff'))
        pose.rotation = side * (1.04 + 0.2 * tuck);
      if (rollPhase === 3) {
        const carried = w.style === 'axe' || !profile ? 1.32 : 0.78;
        pose.rotation = side * (carried + 0.12 * tuck);
        this.motion.easeWeapon(pose.rotation, { x: pose.handX, y: pose.handY }, dt, true);
      }
    } else if (held) {
      const smooth = this.motion.easeWeapon(
        pose.rotation,
        { x: pose.handX, y: pose.handY },
        dt,
        poseTime >= poseSpec.windup,
      );
      pose.handX = smooth.x;
      pose.handY = smooth.y;
      pose.rotation = smooth.angle;
    }
    const jump =
      hero.activeSkill === 'axe_leap' && hero.attackTime >= 0
        ? Math.sin(Math.min(1, hero.attackTime / w.duration) * Math.PI) * 12
        : 0;
    const lift = bounce + jump + (roll ? 1.6 * tuck - 4.8 : 0);
    // Keep the collision pivot fixed, rotating the tucked paintings between key poses.
    const rollAngle =
      (rollTime * 4 - rollPhase - 0.5) * (rollPhase === 1 || rollPhase === 2 ? 53 : 21);
    const lean = roll
      ? side * rollAngle
      : (held ? pose.lean : 0) +
        (profile ? side * 2.9 * stride : 0.82 * swingArm) -
        side * turn * 2.2;
    visuals.player
      .setTexture(key)
      .setOrigin(0.5, BODY_PIVOT + lift / (BODY_SIZE * BODY_SCALE))
      .setFlipX(mirrorLanding || (modular && direction === 'left'))
      .setAngle(lean)
      .setScale(BODY_SCALE)
      .setDepth(20 + visuals.player.y * 0.01);
    visuals.playerShadow
      .setDepth(worldState.area === 'interior' ? 15 : 8)
      .setPosition(visuals.player.x, visuals.player.y + 25)
      .setScale(1 + 0.13 * tuck - bounce * 0.035 - jump * 0.012);
    if (hero.hurtFlash > 0) {
      visuals.player.setTint(0xa4eaff);
    } else {
      visuals.player.clearTint();
    }
    visuals.player.setAlpha(
      hero.hurtLeft > 0 && this.context.flow.state === 'playing'
        ? 0.84 + Math.sin(t * 32) * 0.1
        : 1,
    );

    if (modular)
      this.motion.draw(journey.profile.skin, view, phase, bounce, jump, hero.hurtFlash > 0);
    else this.motion.hide();
    if (roll && t - this.lastTrace >= 0.053) {
      this.lastTrace = t;
      const p = visuals.player;
      const echo = this.context.add
        .image(p.x, p.y, key)
        .setOrigin(p.originX, p.originY)
        .setScale(BODY_SCALE)
        .setRotation(p.rotation)
        .setFlipX(p.flipX)
        .setDepth(9)
        .setTint(0xa6ede0)
        .setAlpha(0.15 * tuck);
      this.context.tweens.add({
        targets: echo,
        alpha: 0,
        duration: 115,
        onComplete: () => echo.destroy(),
      });
    }
    const armor = journey.profile.armor;
    // Кадры переката уже содержат согнутые лапы. Привязываем ткань к спине в каждом кадре.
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
    const width = profile ? 22 : 29;
    const height = direction === 'back' ? 26 : armor === 'robe' ? 34 : 30;
    visuals.armorSprite
      .setVisible(this.context.flow.state !== 'dying' && armor !== 'travel')
      .setTexture(
        `armor-${armor}-${roll && rollPhase > 0 && rollPhase < 3 ? 'back' : profile ? 'side' : direction}`,
      )
      .setPosition(torso.x, torso.y)
      .setDisplaySize((roll ? 21 : width) * ARMOR_SCALE, (roll ? 17 : height) * ARMOR_SCALE)
      .setFlipX(direction === 'left')
      .setAngle(visuals.player.angle + (roll ? side * [12, 83, 160, 15][rollPhase] : 0))
      .setAlpha(visuals.player.alpha)
      .setDepth(visuals.player.depth + 0.1);
    if (hero.hurtFlash > 0) visuals.armorSprite.setTint(0xa4eaff);
    else visuals.armorSprite.clearTint();
    const swing = pose.rotation - Math.PI / 2 + visuals.player.rotation;
    const art = WEAPON_ART[w.id];
    const rotation = pose.rotation + visuals.player.rotation;
    const weaponDepth = visuals.player.depth + (direction === 'back' && pose.behind ? -0.35 : 0.5);
    // The painted sleeves have asymmetric openings. Their anchors stay
    // fixed on the torso; only the elbow and cuff follow the hand.
    const shoulders = profile
      ? [this.bodyPoint(-side * 5.5, -24.3, lift), this.bodyPoint(side * 5, -24.8, lift)]
      : direction === 'back'
        ? [this.bodyPoint(-12.3, -23.8, lift), this.bodyPoint(11.6, -24, lift)]
        : [this.bodyPoint(12.4, -24.8, lift), this.bodyPoint(-11.6, -24.1, lift)];
    const relaxedHand = (index: number) => {
      const motion = index ? reach : swingArm;
      const across = index ? -side : side;
      return this.bodyPoint(
        profile
          ? side * ((index ? 8.6 : 0) + motion * 8.5 + 2 * stride)
          : across * (13.6 - motion * 1.8),
        -4.4 - 3.4 * stride - motion * (profile ? 4.6 : 3.6) + breath * 0.28,
        lift,
      );
    };
    const freeElbow = (index: number) => {
      const motion = index ? reach : swingArm;
      const lateral = profile
        ? (index ? 4.8 : -6.1) + 5.4 * motion - 1.65 * stride
        : (index ? -1 : 1) * (14.1 + 0.72 * motion);
      return this.bodyPoint(side * lateral, -13.3 - 1.15 * stride - 1.3 * motion, lift);
    };
    let hand = this.bodyPoint(pose.handX, pose.handY, lift);
    let other = pose.casting ? this.bodyPoint(pose.otherX, pose.otherY, lift) : relaxedHand(1);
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
    if (held && modular && (pose.both || pose.casting)) {
      const rest = relaxedHand(1);
      const assist = pose.both ? pose.assist : pose.ready;
      other = { x: rest.x + (other.x - rest.x) * assist, y: rest.y + (other.y - rest.y) * assist };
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
      .setAlpha(visuals.player.alpha * (1 - tuck * tuck) ** 2);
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
          .setDisplaySize(8 * ARM_SCALE, 11 * ARM_SCALE)
          .setRotation(rotation)
          .setDepth(weaponDepth + 0.08)
          .setAlpha(visuals.sword.alpha);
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
          freeElbow(1),
          pose.both ? pose.assist : pose.casting ? pose.ready : 0,
        );
      }
    }

    return { t, w, poseTime, poseSpec, held, art, rotation, hand, swing, lift };
  }

  drawOverlays(frame: ReturnType<HeroRenderer['drawBody']>): void {
    const { hero, worldState, ui, visuals } = this.context;
    const t = visuals.animationTime;
    const g = visuals.combatInk;
    const { w, poseTime, poseSpec, held, art, rotation, hand, swing } = frame;
    const active =
      hero.dodgeLeft <= 0 && poseTime >= poseSpec.windup && poseTime <= poseSpec.activeEnd;
    const tipDistance = (art.gripY - art.tipY) * art.size;
    const tip = {
      x: hand.x + Math.cos(rotation - Math.PI / 2) * tipDistance,
      y: hand.y + Math.sin(rotation - Math.PI / 2) * tipDistance,
    };
    const trail = visuals.weaponTrail;
    if (
      !held ||
      hero.dodgeLeft > 0 ||
      visuals.trailWeapon !== w.id ||
      (poseTime >= 0 && poseTime < visuals.trailAttack)
    ) {
      trail.length = 0;
    }
    visuals.trailWeapon = w.id;
    visuals.trailAttack = poseTime;
    const lifetime = 0.102;
    while (trail.length && t - trail[0].at > lifetime) trail.shift();
    if (held && active) {
      const last = trail.at(-1);
      if (!last || t - last.at >= 0.006) trail.push({ ...hand, angle: swing, at: t });
    }
    // Connect tip samples along the actual arc. A straight chord would cut
    // through the player on low frame rates and fast axe swings.
    for (let i = 1; i < trail.length; i++) {
      const from = trail[i - 1],
        to = trail[i];
      const glow = 1 - (t - from.at) / lifetime;
      const delta = Math.atan2(Math.sin(to.angle - from.angle), Math.cos(to.angle - from.angle));
      const steps = Math.max(1, Math.ceil(Math.abs(delta) / 0.2));
      g.lineStyle(1 + 3.5 * glow, w.color, 0.42 * glow * glow);
      g.beginPath();
      g.moveTo(
        from.x + Math.cos(from.angle) * tipDistance,
        from.y + Math.sin(from.angle) * tipDistance,
      );
      for (let j = 1; j <= steps; j++) {
        const u = j / steps;
        const a = from.angle + delta * u;
        g.lineTo(
          from.x + (to.x - from.x) * u + Math.cos(a) * tipDistance,
          from.y + (to.y - from.y) * u + Math.sin(a) * tipDistance,
        );
      }
      g.strokePath();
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
      // Centre the ward on the moving torso, clear of the eyes and ears.
      const centre = this.bodyPoint(0, -14, frame.lift);
      const radius = 51 + Math.sin(t * 5) * 1.4;
      const shine = Math.min(1, hero.shieldLeft / 0.2);
      g.lineStyle(5, 0x78d6f4, 0.13 * shine);
      g.strokeCircle(centre.x, centre.y, radius);
      g.lineStyle(1.65, 0xb1e8ec, 0.68 * shine);
      g.strokeCircle(centre.x, centre.y, radius);
      g.lineStyle(2.3, 0xe0faff, 0.77 * shine);
      for (let i = 0; i < 3; i++) {
        const start = t * 1.6 + (i * Math.PI * 2) / 3;
        g.beginPath();
        g.arc(centre.x, centre.y, radius, start, start + 0.36);
        g.strokePath();
      }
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
