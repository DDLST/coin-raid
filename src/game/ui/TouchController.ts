import { LESSONS, SKILL_TREE, ULTIMATE_MAX } from '../Constants';
import type { GameScene } from '../GameScene';
import { weaponFor } from '../progression/PlayerProgression';
import { type Point } from '../world/Navigation';

/** Pointer Events: отдельные пальцы управляют движением и действиями. */
export class TouchController {
  readonly vector: Point = { x: 0, y: 0 };
  private joystickId: number | null = null;
  private attackId: number | null = null;
  private activeTouch = false;

  constructor(private readonly context: GameScene) {}

  get enabled(): boolean {
    return this.activeTouch || matchMedia('(any-pointer: coarse)').matches;
  }

  get attacking(): boolean {
    return this.attackId !== null;
  }

  bind(signal: AbortSignal): void {
    const stick = this.context.element('touch-stick');
    const attack = this.context.element('touch-attack');
    const activate = () => {
      this.activeTouch = true;
      this.context.ui.mouse = null;
      this.sync();
    };
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch' && !this.activeTouch) activate();
      },
      { signal, capture: true },
    );
    matchMedia('(any-pointer: coarse)').addEventListener('change', () => this.sync(), { signal });
    const move = (e: PointerEvent) => {
      const r = stick.getBoundingClientRect();
      const radius = Math.min(r.width, r.height) * 0.37;
      const dx = (e.clientX - r.x - r.width / 2) / radius;
      const dy = (e.clientY - r.y - r.height / 2) / radius;
      const length = Math.hypot(dx, dy);
      const div = Math.max(1, length);
      this.vector.x = length < 0.12 ? 0 : dx / div;
      this.vector.y = length < 0.12 ? 0 : dy / div;
      this.context.element('touch-knob').style.transform =
        `translate(${this.vector.x * radius}px,${this.vector.y * radius}px)`;
    };
    stick.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.context.flow.playing || this.joystickId !== null) return;
        e.preventDefault();
        activate();
        this.context.audio.unlock();
        this.joystickId = e.pointerId;
        stick.setPointerCapture(e.pointerId);
        move(e);
      },
      { signal },
    );
    stick.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerId === this.joystickId) {
          e.preventDefault();
          move(e);
        }
      },
      { signal },
    );
    const endMove = (e: PointerEvent) => {
      if (e.pointerId === this.joystickId) this.resetMovement();
    };
    const endAttack = (e: PointerEvent) => {
      if (e.pointerId === this.attackId) {
        this.attackId = null;
        attack.classList.remove('held');
      }
    };
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      stick.addEventListener(name, endMove, { signal });
      attack.addEventListener(name, endAttack, { signal });
    }
    attack.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.context.flow.playing || this.attackId !== null) return;
        e.preventDefault();
        activate();
        this.context.audio.unlock();
        this.attackId = e.pointerId;
        attack.setPointerCapture(e.pointerId);
        attack.classList.add('held');
        this.context.player.updateAim();
        this.context.combat.attack();
      },
      { signal },
    );
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-touch-action]')) {
      button.addEventListener(
        'pointerdown',
        (e) => {
          if (button.disabled || !this.context.flow.playing) return;
          e.preventDefault();
          activate();
          this.context.audio.unlock();
          this.context.player.updateAim();
          switch (button.dataset.touchAction) {
            case 'dodge':
              this.context.player.dodge();
              break;
            case 'parry':
              this.context.combat.parry();
              break;
            case 'heavy':
              this.context.combat.secondaryAttack();
              break;
            case 'heal':
              this.context.player.heal();
              break;
            case 'potion':
              this.context.player.heal(true);
              break;
            case 'ultimate':
              this.context.ultimate.useUltimate();
              break;
            case '1':
            case '2':
            case '3':
              this.context.combat.useSkill(Number(button.dataset.touchAction));
              break;
          }
        },
        { signal },
      );
    }
    this.sync();
  }

  private resetMovement(): void {
    this.joystickId = null;
    this.vector.x = this.vector.y = 0;
    this.context.element('touch-knob').style.transform = '';
  }

  reset(preserveMovement = false): void {
    if (!preserveMovement) this.resetMovement();
    this.attackId = null;
    this.context.element('touch-attack').classList.remove('held');
  }

  sync(): void {
    document.body.classList.toggle('touch-mode', this.enabled);
    const area = this.context.worldState.area;
    document.body.classList.toggle('inside-house', area === 'interior');
    document.body.classList.toggle(
      'at-village-door',
      this.context.ui.nearestHouse >= 0 &&
        (area === 'village' ||
          (area === 'tutorial' &&
            LESSONS[this.context.journey.lessonIndex]?.event === 'smith_shop')),
    );
    const visible = this.enabled && this.context.flow.playing;
    this.context.element('touch-controls').hidden = !visible;
    if (!visible) this.reset();
    if (!visible) return;
    const { hero, journey } = this.context;
    const skillStyle = weaponFor(journey.profile).style;
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-touch-action]')) {
      const key = button.dataset.touchAction;
      if (key === 'heal') button.textContent = `Фляга ${hero.flasks}`;
      if (key === 'potion') {
        button.textContent = `Зелье ${journey.profile.potions}`;
        button.disabled = journey.profile.potions === 0;
      }
      if (key === 'ultimate') {
        button.textContent = `Ульта ${Math.floor((hero.ultimate / ULTIMATE_MAX) * 100)}%`;
        button.disabled = hero.ultimate < ULTIMATE_MAX || !hero.armed;
      }
      if (key === '1' || key === '2' || key === '3') {
        const skill = SKILL_TREE.find((s) => s.style === skillStyle && s.key === Number(key));
        const cooldown = skill ? (hero.skillCooldowns[skill.id] ?? 0) : 0;
        button.hidden =
          !skill ||
          !journey.profile.skills.includes(skill.id) ||
          journey.profile.disabledSkills.includes(skill.id);
        button.disabled = button.hidden || !hero.armed || cooldown > 0;
        button.textContent = cooldown > 0 ? `${key} · ${Math.ceil(cooldown)}с` : `Приём ${key}`;
      }
      if (key === 'heavy') button.textContent = skillStyle === 'sword' ? 'Стойка' : 'Особый';
    }
  }
}
