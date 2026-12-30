import type Phaser from 'phaser';
import { SKINS } from '../../Constants';
import { createPose } from './CharacterTextures';
import { views } from './RunCycle';

// The existing leather rim is in front of the fur, including when the
// arm crosses the chest. Both share the same atlas coordinates as the coat.
const rims = {
  side: [
    135,
    931,
    'M120 925 Q134 925 151 939 L170 917 L142 894 L119 910Z',
    'M121 925 Q136 924 151 938',
  ],
  left: [102, 119, 'M87 114 Q101 116 116 128 L135 108 L109 85 L92 96Z', 'M88 114 Q102 116 116 127'],
  right: [198, 113, 'M187 121 Q194 111 211 106 L205 83 L190 88Z', 'M187 120 Q197 110 210 106'],
} as const;

export function coatOpening(profile: boolean, index: number) {
  const key = profile ? 'side' : index === 0 ? 'right' : 'left';
  const [x, y] = rims[key];
  const v = views[profile ? 'side' : 'front'];
  return { key, x: (x - v.cx) * v.scale, y: (y - v.top) * v.scale - 55, scale: v.scale };
}

export function createCoat(scene: Phaser.Scene, id: string) {
  if (scene.textures.exists(id + '-rim-side')) return;
  const skin = SKINS.find((s) => s.id === id)!;
  const sheet = scene.textures.get('armed-motion-atlas').getSourceImage() as HTMLImageElement;
  for (const [name, [x, y, mask, seam]] of Object.entries(rims)) {
    createPose(
      scene,
      id + '-rim-' + name,
      skin,
      (c) => {
        c.translate(48 - x, 48 - y);
        c.save();
        c.clip(new Path2D(mask));
        c.drawImage(sheet, 0, 0, 1402, 1122);
        c.restore();
        c.lineCap = 'round';
        const edge = new Path2D(seam);
        c.strokeStyle = '#2d160ccc';
        c.lineWidth = 3.8;
        c.stroke(edge);
        c.translate(0, -1);
        const trim = c.createLinearGradient(x - 14, 0, x + 13, 0);
        trim.addColorStop(0, '#774125');
        trim.addColorStop(0.46, '#ecad67');
        trim.addColorStop(1, '#63331b');
        c.strokeStyle = trim;
        c.lineWidth = 1.6;
        c.stroke(edge);
        c.translate(0, -3);
        c.setLineDash([1.3, 3.4]);
        c.lineWidth = 1;
        c.strokeStyle = '#ffe6acb0';
        c.stroke(edge);
      },
      96,
    );
  }
}
