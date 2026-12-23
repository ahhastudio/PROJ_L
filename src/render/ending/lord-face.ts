// 마왕의 얼굴: 숫자 몇 개로 그리는 표정이라 비웃음에서 경악, 이 악물기, 숨넘어가는 비명까지 끊기지 않고 이어진다.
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
  /** 고통: 한쪽 눈만 튀어나오고 얼굴이 뒤틀린 정도, 빼문 혀, 솟은 핏줄 */
  twist: number; tongue: number; vein: number;
}
const base: Mood = { browIn: 0, browOut: 0, lid: 1, under: 0, pupilW: 7, pupilH: 22, lookX: 0, lookY: 0, pale: 0, mouthW: 100, open: 0, smile: 0, grit: 0, sneer: 0, sweat: 0, shake: 0, twist: 0, tongue: 0, vein: 0 };
export const MOODS = {
  smug: { ...base, browIn: -16, browOut: 22, lid: .62, under: .3, mouthW: 96, open: .3, smile: .95, sneer: .8 },
  doubt: { ...base, browIn: 12, browOut: 8, lid: 1.05, under: .05, pupilW: 7, pupilH: 13, pale: .4, lookY: -4, mouthW: 78, open: .12, smile: .1, sneer: .3, sweat: .7 },
  shock: { ...base, browIn: 26, browOut: 4, lid: 1.5, under: -.12, pupilW: 6, pupilH: 7, pale: 1, mouthW: 62, open: 1, smile: -.35, sweat: 1, shake: .5 },
  grit: { ...base, browIn: -30, browOut: 26, lid: .84, under: .45, pupilW: 8, pupilH: 12, pale: .7, mouthW: 104, open: .5, smile: -.3, grit: 1, sweat: 1, shake: 1 },
  scream: { ...base, browIn: -22, browOut: 26, lid: 1.45, under: -.1, pupilW: 5, pupilH: 6, pale: 1, mouthW: 90, open: 1.2, smile: -.5, sweat: .6, shake: 1.2, twist: .35, tongue: .6, vein: .7 },
  /** 이럴 수가: 튀어나온 눈, 점이 된 눈동자, 뒤틀린 입 */
  disbelief: { ...base, browIn: 40, browOut: -18, lid: 1.5, under: -.3, pupilW: 4, pupilH: 4.5, pale: 1, lookY: 3, mouthW: 94, open: 1.16, smile: -.9, sweat: 1, shake: 1.4, twist: .8, tongue: .35, vein: 1 },
  /** 한쪽 눈을 질끈 감고 악을 쓴다 */
  agony: { ...base, browIn: -30, browOut: 30, lid: 1.3, under: .1, pupilW: 4, pupilH: 5, pale: 1, lookY: -6, mouthW: 96, open: 1.25, smile: -.7, sweat: .8, shake: 1.6, twist: 1, tongue: 1, vein: 1 },
  /** 마지막 비명: 눈이 뒤집힌다 */
  wail: { ...base, browIn: 38, browOut: -10, lid: 1.5, under: -.2, pupilW: 4, pupilH: 5, pale: 1, lookY: -24, mouthW: 98, open: 1.32, smile: -.8, sweat: .5, shake: 1.8, twist: .45, tongue: .9, vein: 1 },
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
    if (m.vein > .05) this.veins(m.vein, jolt);
    if (m.sweat > .05) this.drops(m.sweat, t);
    this.texture.needsUpdate = true;
  }

  private eye(m: Mood, side: number, jolt: number): void {
    const g = this.g;
    g.save(); g.translate(256 + side * 112, 170 + jolt * .6); g.scale(side, 1);
    // 뒤틀린 얼굴: 한쪽 눈은 튀어나오고 다른 쪽은 찌그러진다
    const bulge = 1 + m.twist * (side > 0 ? .2 : -.1), open = side > 0 ? m.lid : m.lid * (1 - .62 * Math.max(0, m.twist - .45) / .55);
    g.scale(bulge, bulge); g.rotate(-.12 * m.twist * side);
    // 눈썹: 안쪽이 두껍고 바깥으로 가늘어진다. 비웃을 때는 한쪽만 치켜든다
    const lift = side > 0 ? m.sneer * 18 : 0;
    g.fillStyle = INK;
    g.beginPath();
    g.moveTo(-70, -64 - m.browIn - lift * .4); g.quadraticCurveTo(-6, -84 - (m.browIn + m.browOut) / 2 - lift, 66, -72 - m.browOut - lift);
    g.quadraticCurveTo(-2, -58 - (m.browIn + m.browOut) / 2 - lift, -66, -38 - m.browIn - lift * .4);
    g.closePath(); g.fill();
    if (open < .1) {
      // 감은 눈: 아래로 처진 속눈썹
      g.strokeStyle = INK; g.lineWidth = 12;
      g.beginPath(); g.moveTo(-54, 2); g.quadraticCurveTo(0, 34, 54, 0); g.stroke();
      g.lineWidth = 6;
      g.beginPath(); g.moveTo(-30, 18); g.lineTo(-36, 30); g.moveTo(2, 24); g.lineTo(2, 37); g.moveTo(32, 15); g.lineTo(40, 26); g.stroke();
      g.restore(); return;
    }
    const top = 46 * Math.min(1.5, open), low = 38 * (1 - m.under), slant = -m.browIn * .35;
    const shape = new Path2D();
    shape.moveTo(-56, 6 - slant * .4);
    shape.bezierCurveTo(-40, -top + slant * .6, 26, -top * 1.12, 58, -8);
    shape.bezierCurveTo(50, low, -30, low * 1.12, -56, 6 - slant * .4);
    const white = Math.round(mix(69, 236, m.pale));
    g.fillStyle = `rgb(255,${Math.round(mix(204, 250, m.pale))},${white})`;
    g.fill(shape);
    g.save(); g.clip(shape);
    if (m.vein > .05) {
      // 흰자에 선 핏발
      g.strokeStyle = `rgba(226,40,58,${.9 * m.vein})`; g.lineWidth = 3;
      for (const [x, y, u, v, p, q] of [[-56, 4, -36, -6, -24, 2], [-52, 14, -34, 16, -22, 12], [58, -8, 38, -14, 24, -8], [54, 4, 36, 10, 22, 6], [8, 40, 4, 26, 10, 18]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(u, v); g.lineTo(p, q); g.stroke(); }
    }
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
    if (m.twist > .3) {
      // 일그러진 눈 밑과 미간의 깊은 주름
      g.lineWidth = 5 * Math.min(1, m.twist * 1.4);
      for (const [x, y, u, v, p, q] of [[-46, low + 10, -8, low + 30, 40, low + 14], [-34, low + 24, -2, low + 42, 28, low + 30], [-78, -34, -70, -14, -76, 8], [-92, -26, -84, -10, -90, 4]]) { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(u, v, p, q); g.stroke(); }
    }
    g.restore();
  }

  /** 이마와 관자놀이에 불거진 핏줄 */
  private veins(amount: number, jolt: number): void {
    const g = this.g;
    g.strokeStyle = INK; g.lineWidth = 7 * amount;
    for (const [x, y, s] of [[440, 60 + jolt, 1], [70, 52 - jolt, -.9], [452, 250 + jolt, .8]] as const) {
      g.save(); g.translate(x, y); g.scale(s, Math.abs(s));
      g.stroke(new Path2D('M34 -30L18 -16L22 0L4 8L6 24L-14 32M18 -16L4 -20L-6 -14M4 8L-10 2')); g.restore();
    }
  }

  private mouth(m: Mood, t: number, jolt: number): void {
    const g = this.g, w = m.mouthW, tall = 86 * m.open * (1 + .05 * m.shake * Math.sin(t * 31)), up = 26 * m.smile;
    g.save(); g.translate(256 + m.sneer * 8 + jolt, 290 + jolt * .5 - 10 * m.twist);
    // 비명에 턱이 비뚤어진다
    g.transform(1, .07 * m.twist, -.13 * m.twist, 1, 0, 0);
    g.strokeStyle = INK;
    const lift = m.sneer * 16, line = new Path2D();
    line.moveTo(-w, -up * .9); line.quadraticCurveTo(0, up * .75 - 6, w, -up - lift);
    if (m.open < .09) {
      g.lineWidth = 11; g.stroke(line);
      // 다문 입에서도 송곳니 하나가 비어져 나온다
      g.fillStyle = '#fff1da'; g.lineWidth = 4;
      const fang = new Path2D(`M${w * .42} ${-up * .2}L${w * .52} ${15 - up * .2}L${w * .63} ${-up * .42}Z`);
      g.fill(fang); g.stroke(fang);
      g.restore(); return;
    }
    const box = m.grit, mouth = new Path2D();
    mouth.moveTo(-w, -up * .9 - box * 10);
    mouth.quadraticCurveTo(0, up * .75 - 14 - tall * .32, w, -up - lift - box * 10);
    mouth.bezierCurveTo(w * (1 + .1 * box), tall * .55, w * .62, tall * .82, 0, tall * .8 + up * .3);
    mouth.bezierCurveTo(-w * .62, tall * .82, -w * (1 + .1 * box), tall * .55, -w, -up * .9 - box * 10);
    g.fillStyle = '#461325'; g.fill(mouth);
    g.save(); g.clip(mouth);
    g.fillStyle = '#ff7a82'; g.beginPath(); g.ellipse(0, tall * (.92 - .3 * m.tongue), w * (.62 - .16 * m.tongue), tall * (.34 + .16 * m.tongue), .1 * m.tongue, 0, 2 * Math.PI); g.fill();
    if (m.tongue > .2) { g.strokeStyle = '#b83252'; g.lineWidth = 5; g.beginPath(); g.moveTo(-2, tall * .4); g.quadraticCurveTo(6, tall * .6, 2, tall * .86); g.stroke(); }
    g.fillStyle = '#fff1da'; g.strokeStyle = INK;
    if (box > .5) {
      // 악문 이: 두 줄이 맞물린다
      g.fillRect(-w * 1.2, -70, w * 2.4, 190);
      g.lineWidth = 7; g.beginPath(); g.moveTo(-w * 1.1, tall * .22); g.quadraticCurveTo(0, tall * .3 + 6, w * 1.1, tall * .16); g.stroke();
      g.lineWidth = 4;
      for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(i * w * .23, -70); g.lineTo(i * w * .22, 120); g.stroke(); }
    } else {
      g.beginPath(); g.moveTo(-w * 1.1, -90); g.lineTo(w * 1.1, -90); g.lineTo(w * 1.1, -up - lift + 4); g.quadraticCurveTo(0, up * .75 - 2 - tall * .26, -w * 1.1, -up + 6); g.closePath(); g.fill();
      g.lineWidth = 5;
      for (const s of [-1, 1]) {
        const x = s * w * .52, y = -tall * .2 - up * .35 - (s > 0 ? lift * .5 : 0);
        const fang = new Path2D(`M${x - 13} ${y - 16}L${x} ${y + 26}L${x + 13} ${y - 18}Z`);
        g.fill(fang); g.stroke(fang);
      }
    }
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
