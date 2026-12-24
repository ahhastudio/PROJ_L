// 마왕의 얼굴: 숫자 몇 개로 그리는 표정이라 비웃음에서 경악, 이 악물기, 아파서 질끈 감은 눈까지 끊기지 않고 이어진다.
import * as T from 'three';
import { mix } from '../../ending-cinema';

export interface Mood {
  /** 눈썹 안쪽 끝과 바깥 끝의 높이(위가 +) */
  browIn: number; browOut: number;
  /** 윗눈꺼풀이 열린 정도(0 감음, 1 보통, 1.5 부릅뜸), 아랫눈꺼풀이 올라온 정도 */
  lid: number; under: number;
  /** 눈동자의 폭과 높이(px), 눈길 */
  pupilW: number; pupilH: number; lookX: number; lookY: number;
  /** 흰자의 빛깔: 0 금빛, 1 하얗게 질림 */
  pale: number;
  /** 입의 반폭(px), 벌린 정도 0..1, 입꼬리(위가 +), 이를 악문 정도, 한쪽으로 치우친 비웃음 */
  mouthW: number; open: number; smile: number; grit: number; sneer: number;
  sweat: number; shake: number;
  /** 아파서 두 눈을 > < 모양으로 질끈 감는다(0 뜸, 1 감음). 맞는 동안 눈을 뜨거나 한쪽만 감지 않는다 */
  wince: number;
}
const base: Mood = { browIn: 0, browOut: 0, lid: 1, under: 0, pupilW: 7, pupilH: 22, lookX: 0, lookY: 0, pale: 0, mouthW: 100, open: 0, smile: 0, grit: 0, sneer: 0, sweat: 0, shake: 0, wince: 0 };
export const MOODS = {
  smug: { ...base, browIn: -16, browOut: 22, lid: .62, under: .3, mouthW: 96, open: .3, smile: .95, sneer: .8 },
  shock: { ...base, browIn: 26, browOut: 4, lid: 1.5, under: -.12, pupilW: 6, pupilH: 7, pale: 1, mouthW: 62, open: 1, smile: -.35, sweat: 1, shake: .5 },
  grit: { ...base, browIn: -30, browOut: 26, lid: .84, under: .45, pupilW: 8, pupilH: 12, pale: .7, mouthW: 104, open: .5, smile: -.3, grit: 1, sweat: 1, shake: 1, wince: 1 },
  /** 으악: 두 눈을 질끈 감고 입이 벌어진다 */
  scream: { ...base, browIn: 20, browOut: -4, lid: 1.05, pupilW: 7, pupilH: 11, pale: .45, mouthW: 66, open: .72, smile: -.3, sweat: .5, shake: .5, wince: 1 },
  /** 두 눈을 질끈 감고 이를 악문다 */
  hurt: { ...base, browIn: 16, browOut: -6, lid: .8, under: .2, pupilW: 8, pupilH: 13, pale: .4, mouthW: 76, open: .42, smile: -.35, grit: 1, sweat: .8, shake: .7, wince: 1 },
  /** 두 눈을 꼭 감고 마지막 소리를 낸다 */
  wail: { ...base, browIn: 22, browOut: -8, lid: .8, under: .2, pupilW: 8, pupilH: 13, pale: .4, mouthW: 64, open: .7, smile: -.4, sweat: .6, shake: .7, wince: 1 },
} satisfies Record<string, Mood>;
const KEYS = Object.keys(base) as (keyof Mood)[];
/** 두 표정 사이 k 0..1 */
export function blendMood(a: Mood, b: Mood, k: number, out: Mood): Mood {
  for (const key of KEYS) out[key] = mix(a[key], b[key], k);
  return out;
}
export const newMood = (): Mood => ({ ...base });

const INK = '#211026';

export class LordFace {
  readonly texture: T.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = 1024; canvas.height = 768;
    this.g = canvas.getContext('2d')!;
    this.texture = new T.CanvasTexture(canvas);
    this.texture.repeat.x = 6; this.texture.flipY = false; this.texture.colorSpace = T.SRGBColorSpace;
    this.texture.anisotropy = 4;
  }

  draw(m: Mood, t: number): void {
    const g = this.g;
    g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, 512, 384);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const jolt = m.shake * Math.sin(t * 53) * 2.4;
    for (const side of [-1, 1]) this.eye(m, side, jolt);
    this.mouth(m, t, jolt);
    if (m.sweat > .05) this.drops(m.sweat, t);
    this.texture.needsUpdate = true;
  }

  private eye(m: Mood, side: number, jolt: number): void {
    const g = this.g;
    g.save(); g.translate(256 + side * 112, 170 + jolt * .6); g.scale(side, 1);
    // 눈썹: 안쪽이 두껍고 바깥으로 가늘어진다. 비웃을 때는 한쪽만 치켜든다
    const lift = side > 0 ? m.sneer * 18 : 0;
    g.fillStyle = INK;
    g.beginPath();
    g.moveTo(-70, -64 - m.browIn - lift * .4); g.quadraticCurveTo(-6, -84 - (m.browIn + m.browOut) / 2 - lift, 66, -72 - m.browOut - lift);
    g.quadraticCurveTo(-2, -58 - (m.browIn + m.browOut) / 2 - lift, -66, -38 - m.browIn - lift * .4);
    g.closePath(); g.fill();
    if (m.wince > .5) {
      // 질끈 감은 눈: 바깥에서 코 쪽으로 모이는 꺾쇠
      g.strokeStyle = INK; g.lineWidth = 15;
      g.beginPath(); g.moveTo(48, -30); g.lineTo(-36, 3); g.lineTo(46, 34); g.stroke();
      g.restore(); return;
    }
    if (m.lid < .1) {
      // 감은 눈: 아래로 처진 속눈썹
      g.strokeStyle = INK; g.lineWidth = 12;
      g.beginPath(); g.moveTo(-54, 2); g.quadraticCurveTo(0, 34, 54, 0); g.stroke();
      g.lineWidth = 6;
      g.beginPath(); g.moveTo(-30, 18); g.lineTo(-36, 30); g.moveTo(2, 24); g.lineTo(2, 37); g.moveTo(32, 15); g.lineTo(40, 26); g.stroke();
      g.restore(); return;
    }
    const top = 46 * Math.min(1.5, m.lid), low = 38 * (1 - m.under), slant = -m.browIn * .35;
    const shape = new Path2D();
    shape.moveTo(-56, 6 - slant * .4);
    shape.bezierCurveTo(-40, -top + slant * .6, 26, -top * 1.12, 58, -8);
    shape.bezierCurveTo(50, low, -30, low * 1.12, -56, 6 - slant * .4);
    const white = Math.round(mix(69, 236, m.pale));
    g.fillStyle = `rgb(255,${Math.round(mix(204, 250, m.pale))},${white})`;
    g.fill(shape);
    g.save(); g.clip(shape);
    // 윗눈꺼풀의 그늘
    g.fillStyle = 'rgba(120,40,60,.34)';
    g.beginPath(); g.ellipse(0, -top * 1.02, 74, 26, 0, 0, Math.PI * 2); g.fill();
    const x = m.lookX * side * .8 + jolt * .7, y = 4 + m.lookY * .7 + jolt * .4;
    g.fillStyle = INK;
    g.beginPath(); g.ellipse(x, y, m.pupilW * 1.15, m.pupilH * 1.05, 0, 0, Math.PI * 2); g.fill();
    if (m.pupilW > 8.5) { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x - 3, y - m.pupilH * .4, 3.6, 4.6, 0, 0, Math.PI * 2); g.fill(); }
    g.restore();
    g.strokeStyle = INK;
    g.lineWidth = 11; g.beginPath(); g.moveTo(-58, 7 - slant * .4); g.bezierCurveTo(-40, -top + slant * .6, 26, -top * 1.12, 60, -9); g.stroke();
    g.lineWidth = 5; g.beginPath(); g.moveTo(-54, 8 - slant * .4); g.bezierCurveTo(-30, low * 1.12, 50, low, 58, -8); g.stroke();
    // 질린 눈가의 잔주름
    if (m.pale > .8 && m.lid > 1) {
      g.lineWidth = 4;
      g.beginPath(); g.moveTo(-40, low + 12); g.lineTo(-22, low + 20); g.moveTo(20, low + 14); g.lineTo(44, low + 6); g.stroke();
    }
    g.restore();
  }

  private mouth(m: Mood, t: number, jolt: number): void {
    const g = this.g, w = m.mouthW, tall = 86 * m.open * (1 + .05 * m.shake * Math.sin(t * 31)), up = 26 * m.smile;
    g.save(); g.translate(256 + m.sneer * 8 + jolt, 290 + jolt * .5);
    g.strokeStyle = INK;
    const lift = m.sneer * 16, line = new Path2D();
    line.moveTo(-w, -up * .9); line.quadraticCurveTo(0, up * .75 - 6, w, -up - lift);
    if (m.open < .09) {
      g.lineWidth = 11; g.stroke(line);
      g.restore(); return;
    }
    const box = m.grit, mouth = new Path2D();
    const left = -up * .9 - box * 10, arch = up * .75 - 14 - tall * .32, right = -up - lift - box * 10;
    mouth.moveTo(-w, left);
    mouth.quadraticCurveTo(0, arch, w, right);
    mouth.bezierCurveTo(w * (1 + .1 * box), tall * .55, w * .62, tall * .82, 0, tall * .8 + up * .3);
    mouth.bezierCurveTo(-w * .62, tall * .82, -w * (1 + .1 * box), tall * .55, -w, -up * .9 - box * 10);
    g.fillStyle = '#461325'; g.fill(mouth);
    g.save(); g.clip(mouth);
    g.fillStyle = '#ff7a82'; g.beginPath(); g.ellipse(0, tall * .92, w * .62, tall * .34, 0, 0, 2 * Math.PI); g.fill();
    // 윗입술의 곡선을 따라 길이가 다른 이와 안으로 굽은 송곳니를 놓는다.
    // 악물 때는 같은 윤곽에 아랫니가 맞물리고, 입을 벌리면 아래턱만 내려간다.
    const lip = (x: number) => {
      const u = (x + 1) * .5;
      return mix(mix(left, arch, u), mix(arch, right, u), u);
    };
    const bite = new Path2D(), unit = mix(.9, tall / 42, box);
    const tip = (x: number, depth: number) => bite.lineTo(w * x, lip(x) + depth * unit);
    bite.moveTo(-w, left);
    tip(-.76, 8);
    bite.quadraticCurveTo(-.72 * w, lip(-.72) + 22 * unit, -.51 * w, lip(-.51) + 33 * unit);
    tip(-.44, 14); tip(-.23, 24 + 3 * box); tip(-.10, 14 + 3 * box);
    tip(.06, 26 + 3 * box); tip(.24, 12 + 3 * box); tip(.38, 22 + 3 * box); tip(.45, 12);
    bite.quadraticCurveTo(.45 * w, lip(.45) + 23 * unit, .51 * w, lip(.51) + 35 * unit);
    tip(.78, 8); tip(1, 0);
    const upper = new Path2D(bite), lower = new Path2D(bite);
    upper.lineTo(w, -100); upper.lineTo(-w, -100);
    lower.lineTo(w, 120); lower.lineTo(-w, 120);
    g.fillStyle = '#ebd6b9'; g.fill(upper);
    g.save();
    g.translate(0, (1 - box) * tall * 1.1);
    g.fillStyle = '#c4a5a1'; g.fill(lower);
    g.lineWidth = 5; g.stroke(bite);
    g.restore();
    g.lineWidth = 5; g.stroke(bite);
    g.restore();
    g.lineWidth = 13; g.strokeStyle = INK; g.stroke(mouth);
    g.restore();
  }

  private drops(amount: number, t: number): void {
    const g = this.g;
    for (const [x, y, s, phase] of [[36, 92, 1, 0], [478, 118, .8, .45], [92, 40, .6, .7]] as const) {
      const run = (t * .7 + phase) % 1, k = Math.min(1, amount * 1.4) * Math.sin(Math.PI * Math.min(1, run * 1.15)) * s;
      if (k <= .05) continue;
      g.save(); g.translate(x, y + run * 46); g.scale(k, k);
      const drop = new Path2D('M0 -26C10 -8 15 2 15 11A15 15 0 0 1 -15 11C-15 2 -10 -8 0 -26Z');
      g.fillStyle = '#a9e6ff'; g.strokeStyle = INK; g.lineWidth = 5; g.fill(drop); g.stroke(drop);
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-5, 8, 3, 6, .3, 0, 7); g.fill();
      g.restore();
    }
  }

  dispose(): void { this.texture.dispose(); }
}
