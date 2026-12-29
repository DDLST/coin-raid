/** Timings shared by the body, the held weapon and the release effects.
 * windup counts down to the damage frame. recoil counts down from that frame,
 * even when the next attack of a combo is already winding up. */
export const clamp = (v: number) => Math.min(1, Math.max(0, v));
export function ease(t: number) {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
}

export function actionFrame(windup: number, recoil: number) {
  const post = 1 - clamp(recoil);
  const settle = 1 - ease((post - 0.29) / 0.71);
  const progress = clamp((windup - 0.685) / 0.315);
  // Keep angular velocity through the damage frame, then brake past it.
  const cut = progress * progress * (2.34 - 1.34 * progress);
  const anticipation = ease(windup / 0.65);
  const follow = clamp(post / 0.68);
  const over = 6.75 * follow * (1 - follow) ** 2;
  const strike = Math.max(cut, settle);
  const gather = anticipation * (1 - strike);
  const draw = Math.max(ease(windup / 0.83), 1 - ease(post / 0.2));
  const grasp = Math.max(ease(windup / 0.83), 1 - ease((post - 0.17) / 0.66));
  // A short, damped oscillation after the fingers release the string.
  const vibration =
    post > 0.2 ? Math.sin((post - 0.2) * 31) * 0.11 * Math.exp(-6 * (post - 0.2)) * settle : 0;
  return {
    cut,
    strike,
    gather,
    over,
    grasp,
    draw,
    vibration,
    ready: Math.max(anticipation, settle),
  };
}

export function rotate(x: number, y: number, a: number) {
  return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) };
}

/** Upper arm and forearm rotate about their own joints. The blade turns at
 * the moving hand. Angles are deliberately unwrapped for the overhead cut. */
export function swordPose(
  knight: boolean,
  frame: ReturnType<typeof actionFrame>,
  pitch: number,
  idle: number,
) {
  const { gather, strike, over } = frame;
  const upper = idle + gather * 1.11 - strike * 1.4 + over * 0.27;
  const lower = idle * 1.37 + gather * 1.97 - strike * 2.07 + over * 0.48;
  const elbow = rotate(knight ? -12 : -15, knight ? 17 : 18, upper);
  const hand = rotate(knight ? -13 : -14, 30, lower);
  const rest = knight ? 1.96 : 0.845;
  const wrist =
    idle * 1.52 * (1 - strike) +
    (3.94 - rest) * gather +
    (pitch - rest) * strike +
    2 * Math.PI * frame.cut +
    over * 0.85;

  return { upper, lower, elbow, hand: { x: elbow.x + hand.x, y: elbow.y + hand.y }, wrist };
}

// Offsets measured on the archer sheet, relative to the front shoulder.
// Bow tips, fingers, arrow and string share a common transform.
export function bowPose(frame: ReturnType<typeof actionFrame>, pitch: number, idle: number) {
  const { ready, grasp, draw, vibration, over } = frame;
  const angle = 0.17 + idle * (1 - ready) + ready * (pitch - 0.415) + over * 0.088;
  const grip = rotate(37, 17, angle);
  const tension = draw + vibration;
  const angleOfArrow = angle + 0.245;
  const point = (d: number) => ({
    x: grip.x - d * Math.cos(angleOfArrow),
    y: grip.y - d * Math.sin(angleOfArrow),
  });
  const nock = point(19 + 43 * tension);
  const fingers = point(19 + 43 * grasp);
  const elbow = { x: -34 - 20 * grasp, y: 2 - 6 * grasp };
  const dx = fingers.x - elbow.x,
    dy = fingers.y - elbow.y;
  return {
    angle,
    nock,
    grip,
    elbow,
    angleOfArrow,
    arm: Math.atan2(dy, dx) - 0.16,
    span: Math.hypot(dx, dy) / 34,
    upperTip: rotate(16, -52, angle),
    lowerTip: rotate(24, 68, angle),
  };
}
