// 스킬 화면 오른쪽의 큰 영웅 그림. 영웅 색 판, 그림, 이름표가 차례로 밀려 들어오고 이름표는 마지막에 털썩 기운다.
// 그림은 public/assets/cards/{영웅}.webp (투명 배경, 2:3).
import { tr } from '../i18n';
import type { ClassId } from '../sim/types';

const COLOR: Record<ClassId, string> = { sword: '#e23b30', archer: '#46a552', mage: '#7a55cf', priest: '#ffc93a' };
// 왼쪽 영웅 아이콘의 배경색. 이름표와 아래쪽 판은 기존 직업 색을 쓴다.
const PORTRAIT_BG: Record<ClassId, string> = { sword: '#92c0fa', archer: '#92e886', mage: '#faa448', priest: '#fee57b' };
// 원화의 눈높이와 가로 중심(마법사는 찻잔 쪽으로 조금 이동). 낮은 카드에서도 얼굴 높이를 맞춘다.
const EYES: Record<ClassId, [number, number]> = {
  sword: [.65, .29], archer: [.41, .245], mage: [.415, .27], priest: [.61, .28],
};
const INK = '#1d1420', SETTLE = .8;
const cl = (t: number): number => Math.min(1, Math.max(0, t));
const out = (t: number): number => 1 - (1 - cl(t)) ** 3;
const back = (t: number): number => { const u = cl(t) - 1; return 1 + 2.1 * u * u * u + 1.1 * u * u; };
const clock = (): number => performance.now() / 1000;
const pictures = new Map<ClassId, HTMLImageElement>();
function picture(cls: ClassId): HTMLImageElement {
  let p = pictures.get(cls);
  if (!p) { p = new Image(); p.src = `assets/cards/${cls}.webp`; pictures.set(cls, p); }
  return p;
}

export class HeroCard {
  readonly el = document.createElement('canvas');
  private cls: ClassId | null = null;
  private was: ClassId | null = null;
  private at = -9;
  private bought = -9;
  private hired = true;
  private name = '';
  private rate = '';
  private high = 380;
  private running = 0;
  private readonly still = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor() {
    this.el.className = 'tree-hero';
    this.el.setAttribute('role', 'img');
    this.el.setAttribute('aria-hidden', 'true');
  }

  /** room: 능력치 줄을 빼고 그림에 줄 수 있는 높이(px) */
  show(cls: ClassId | null, name: string, hired: boolean, rate: string, room: number): void {
    if (cls !== this.cls) { this.was = this.cls; this.cls = cls; this.at = this.still.matches ? -9 : clock(); }
    this.name = name; this.hired = hired; this.rate = rate;
    this.high = Math.min(400, Math.max(190, room));
    this.el.style.height = this.high + 'px';
    if (cls && !this.running) this.frame();
  }
  bump(): void { this.bought = clock(); }
  stop(): void { cancelAnimationFrame(this.running); this.running = 0; this.cls = this.was = null; }

  private readonly frame = (): void => {
    this.running = this.cls ? requestAnimationFrame(this.frame) : 0;
    const { cls, el } = this, w = el.clientWidth;
    if (!cls || !w) return;
    const d = Math.min(2, window.devicePixelRatio || 1), W = Math.round(w * d), H = Math.round(this.high * d);
    if (el.width !== W || el.height !== H) { el.width = W; el.height = H; }
    const g = el.getContext('2d')!, h = this.high - 30, age = clock() - this.at, since = clock() - this.bought;
    const moving = age < SETTLE, pop = since < .45 ? (1 - since / .45) ** 2 : 0, color = this.hired ? COLOR[cls] : '#9aa6bf';
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, w, this.high);
    g.lineJoin = 'round'; g.strokeStyle = INK;
    const plate = (low: number, high: number, dx: number): Path2D => {
      const r = 12, y = (x: number): number => h - 2 + low + (high - low) * x / w, p = new Path2D();
      p.moveTo(2 + r + dx, 2); p.arcTo(w - 2 + dx, 2, w - 2 + dx, h / 2, r); p.arcTo(w - 2 + dx, y(w), dx, y(0), r);
      p.arcTo(2 + dx, y(0), 2 + dx, h / 2, r); p.arcTo(2 + dx, 2, w / 2 + dx, 2, r); p.closePath();
      return p;
    };
    const edge = (p: Path2D): void => { g.lineWidth = 3; g.stroke(p); };
    const art = (who: ClassId, lit: boolean, dx: number, glow: number): void => {
      const i = picture(who), p = plate(12, -14, dx);
      g.save(); g.clip(p);
      g.fillStyle = PORTRAIT_BG[who];
      g.fillRect(0, 0, w, this.high);
      if (i.complete && i.naturalWidth) {
        const [ex, ey] = EYES[who];
        const z = 1.19 + (this.still.matches ? 0 : .012 * Math.sin(clock() * 1.1)) + .05 * glow;
        const scale = Math.max(w * z / i.naturalWidth, (h + 16) / i.naturalHeight);
        const iw = i.naturalWidth * scale, ih = i.naturalHeight * scale;
        const x = Math.max(w - iw, Math.min(0, w * .5 - iw * ex));
        const y = Math.max(h + 16 - ih, Math.min(0, h * .375 - ih * ey));
        g.drawImage(i, x + dx, y, iw, ih);
        if (!lit) { g.globalCompositeOperation = 'multiply'; g.fillStyle = '#2b3350'; g.fillRect(0, 0, w, h + 40); g.globalCompositeOperation = 'source-over'; }
        if (glow) { g.fillStyle = `rgba(255,255,255,${.4 * glow})`; g.fillRect(0, 0, w, h + 40); }
      }
      g.restore(); edge(p);
    };
    if (moving && this.was) art(this.was, true, -.3 * w * out(age / .3), 0);
    const under = plate(24, 4, moving ? (1 - out(age / .2)) * w * 1.05 : 0);
    g.fillStyle = color; g.fill(under); edge(under);
    art(cls, this.hired, moving ? (1 - back((age - .07) / .32)) * w * 1.05 : 0, pop);

    // 이름표: 왼쪽에서 들어와 한쪽이 털썩 내려앉는다
    const fall = Math.max(0, age - .4), font = getComputedStyle(el).fontFamily;
    g.font = `900 25px ${font}`;
    const wide = Math.min(w * .74, g.measureText(this.name).width + 40);
    const tag = (dy: number, fill: string): void => { g.beginPath(); g.roundRect(0, -20 + dy, wide, 40, [0, 13, 13, 0]); g.fillStyle = fill; g.fill(); g.lineWidth = 3; g.stroke(); };
    g.save();
    g.translate((moving ? (1 - out((age - .2) / .2)) * -w : 0) - 2, h - 2);
    g.rotate(-.085 + (moving ? -.07 * Math.exp(-fall * 9) * Math.cos(fall * 22) : 0));
    tag(4, INK); tag(0, this.hired ? COLOR[cls] : '#7c879f');
    g.lineWidth = 6; g.strokeText(this.name, 18, 9, wide - 30); g.fillStyle = '#fff'; g.fillText(this.name, 18, 9, wide - 30);
    g.restore();
    if (!this.rate || !this.hired) return;
    g.font = `900 14px ${font}`;
    const label = this.rate, m = g.measureText(label).width + 20, x = w - m - 6, y = h - 4;
    g.beginPath(); g.roundRect(x, y, m, 26, 13); g.fillStyle = '#fffdf8'; g.fill(); g.lineWidth = 2.5; g.stroke();
    g.fillStyle = INK; g.fillText(label, x + 10, y + 18);
  };
}

/** 카드에 적는 초당 골드 */
export const earning = (text: string): string => '+' + tr('{0}/s', text);
