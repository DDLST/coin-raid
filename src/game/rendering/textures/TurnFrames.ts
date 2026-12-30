import type Phaser from 'phaser';
import { SKINS } from '../../Constants';
import { BODY_PIVOT, createPose } from './CharacterTextures';
import { views, type View } from './RunCycle';
import { spriteSheet } from './SpriteFrames';

// All cut lines are in the design coordinates of the original painting.
// The muzzle and the eyes always come from the very same, undivided cel.
export const necks = {
  side: { x: 1, y: -33, cut: 'M124 877Q157 876 184 896L204 909L209 899L252 900V815H124Z' },
  front: { x: 2, y: -32, cut: 'M103 65Q133 85 161 98Q179 86 203 67V0H103Z' },
  back: { x: 1, y: -34, cut: 'M95 353Q126 332 195 351V280H95Z' },
};

// The overlap at the waist lives behind the belt. The inside edge of
// the collar also continues under the head, even in profile.
const coats = {
  side: 'M138 873L190 875L224 918L205 968L134 969L128 950L120 938L121 920Q128 900 141 893Z',
  front: 'M114 62H221V140L185 149H116L102 126L84 115Q95 92 119 82Z',
  back: 'M80 301H209L220 352L161 350Q179 386 204 401L183 429L102 428L72 405Z',
};
const underArmor = {
  side: 'M149 874Q169 875 198 894L212 918L204 970H128L136 929Q142 905 149 874Z',
  front: 'M102 56H216L188 108L187 161H113L114 111Z',
  back: 'M105 310H189L188 406L178 439H97L109 390Z',
};
const ears = {
  front: [
    { x: 132, y: 35, cut: 'M112 38Q126 34 145 24L139 2H110Z' },
    { x: 184, y: 35, cut: 'M171 24Q183 36 201 39V3H183Z' },
  ],
  back: [
    { x: 119, y: 313, cut: 'M102 319Q117 310 133 307L129 280H97Z' },
    { x: 171, y: 313, cut: 'M157 305Q177 312 190 320V279H161Z' },
  ],
  side: [
    { x: 187, y: 847, cut: 'M170 848Q184 856 201 847L201 820H181Z' },
    { x: 205, y: 848, cut: 'M200 846L216 853L215 820H200Z' },
  ],
};
export const RIG_SIZE = 208;
export const RIG_SCALE = 0.5;
export const RIG_EXTENT = RIG_SIZE * RIG_SCALE;

export function earRoot(view: View, i: number) {
  const art = views[view],
    root = ears[view][i];
  return { x: (root.x - art.cx) * art.scale, y: (root.y - art.top) * art.scale - 55 };
}

export function prepareLayers(scene: Phaser.Scene, id: string, view: View) {
  const base = id + '-rig-' + view;
  if (scene.textures.exists(base + '-head')) return;
  const skin = SKINS.find((s) => s.id === id)!;
  const sheet = spriteSheet(scene, 'armed-motion-atlas', true);
  const art = views[view];
  const neck = necks[view];
  const layer = (key: string, draw: (c: CanvasRenderingContext2D) => void) => {
    createPose(
      scene,
      base + '-' + key,
      skin,
      (c) => {
        c.translate(RIG_SIZE / 2, RIG_SIZE * BODY_PIVOT - 55 / RIG_SCALE);
        c.scale(art.scale / RIG_SCALE, art.scale / RIG_SCALE);
        c.translate(-art.cx, -art.top);
        c.clip(new Path2D(art.body));
        draw(c);
      },
      RIG_SIZE,
    );
  };
  const draw = (c: CanvasRenderingContext2D) => c.drawImage(sheet, 0, 0, 1402, 1122);
  // Round the underlap beneath each ear with the original fur, so that
  // opening the ears never reveals the background between them.
  layer('head', (c) => {
    c.clip(new Path2D(neck.cut));
    const face = new Path2D('M0 0H1402V1122H0Z');
    // Only remove the tips. Overlap the moving art by seven design
    // pixels instead of butting two anti-aliased edges against each other.
    for (const e of ears[view]) face.addPath(new Path2D(e.cut), new DOMMatrix().translate(0, -7));
    c.clip(face, 'evenodd');
    draw(c);
  });
  for (const [i, e] of ears[view].entries())
    layer('ear' + i, (c) => {
      c.clip(new Path2D(e.cut));
      draw(c);
    });
  for (const fitted of [false, true])
    layer(fitted ? 'lining' : 'coat', (c) => {
      c.save();
      c.clip(new Path2D(coats[view]));
      if (fitted) c.clip(new Path2D(underArmor[view]));
      const body = new Path2D('M0 0H1402V1122H0Z');
      body.addPath(new Path2D(neck.cut), new DOMMatrix().translate(0, -2.5));
      c.clip(body, 'evenodd');
      draw(c);
      c.restore();
      c.globalCompositeOperation = 'destination-over';
      const x = art.cx + neck.x / art.scale,
        y = art.top + (55 + neck.y) / art.scale;
      const shadow = c.createLinearGradient(x, y - 17, x - 3, y + 21);
      shadow.addColorStop(0, '#15222b');
      shadow.addColorStop(0.64, '#374248');
      shadow.addColorStop(1, '#251a17');
      c.fillStyle = shadow;
      c.beginPath();
      c.ellipse(x, y + 4, 29, 19, 0, 0, Math.PI * 2);
      c.fill();
    });
}
