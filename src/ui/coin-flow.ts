// 금화 연출: 몬스터가 터진 자리에서 금화가 튀어나와 골드 표시로 빨려 들어간다.
// CoinFlow는 순수한 움직임·셈(단위 테스트 대상), CoinLayer는 그것을 화면 위 캔버스에 그린다.
import { coinUrl, drawCoin } from './coin-art';

/** 한꺼번에 나는 금화: 부서지는 장면을 덮지 않을 만큼만. */
export const MAX_COINS = 18;
/** 튀어나오는 시간, 빨려 가는 시간(초) */
const BURST = 0.22;
const PULL = 0.4;
/** 튀어나오는 거리(px) */
const SPREAD = 130;

export interface Coin { x0: number; y0: number; bx: number; by: number; t: number; pull: number; amount: number; size: number; }

export class CoinFlow {
  readonly coins: Coin[] = [];
  /** 날고 있어 아직 골드 표시에 더하지 않은 금액 */
  pending = 0;

  constructor(private readonly random: () => number = Math.random) {}

  /** 화면 자리 (x, y)px에서 금화 하나. 너무 많으면 마지막 금화에 합친다. */
  add(amount: number, x: number, y: number, size = 1): void {
    if (!(amount > 0)) return;
    this.pending += amount;
    if (this.coins.length >= MAX_COINS) { this.coins[MAX_COINS - 1].amount += amount; return; }
    const a = this.random() * Math.PI * 2, r = SPREAD * (0.4 + this.random() * 0.6);
    this.coins.push({ x0: x, y0: y, bx: Math.cos(a) * r, by: Math.sin(a) * r - SPREAD * 0.5, t: 0, pull: PULL * (0.8 + this.random() * 0.5), amount, size });
  }

  /** 한 프레임. 이번에 골드 표시에 닿은 금액. */
  update(dt: number): number {
    let got = 0;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.t += dt;
      if (c.t < BURST + c.pull) continue;
      got += c.amount;
      this.coins.splice(i, 1);
    }
    // 남은 금화가 없으면 소수 오차를 지운다
    this.pending = this.coins.length === 0 ? 0 : this.pending - got;
    return got;
  }

  /** 금화의 지금 자리와 크기 배율. (tx, ty)는 골드 표시. */
  at(c: Coin, tx: number, ty: number): { x: number; y: number; scale: number } {
    const u = Math.min(1, c.t / BURST);
    const out = 1 - (1 - u) * (1 - u);
    const bx = c.x0 + c.bx * out, by = c.y0 + c.by * out;
    const v = Math.min(1, Math.max(0, (c.t - BURST) / c.pull));
    const k = v * v;
    return { x: bx + (tx - bx) * k, y: by + (ty - by) * k, scale: (0.5 + 0.5 * out) * (1 - 0.35 * k) };
  }

  clear(): void {
    this.coins.length = 0;
    this.pending = 0;
  }
}

/** 한 프레임에 새로 뿌리는 금화 수의 상한 */
const PER_FRAME = 8;
const ON_SCREEN = 11;

export class CoinLayer {
  readonly flow = new CoinFlow();
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d')!;
  private budget = PER_FRAME;
  private drawn = false;

  /** target: 골드 표시의 금화 그림. 금화가 닿으면 톡 튄다. */
  constructor(parent: HTMLElement, private readonly target: HTMLElement, private readonly onCollect?: () => void) {
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
    parent.appendChild(this.canvas);
    document.documentElement.style.setProperty('--coin', `url(${coinUrl()})`);
  }

  /** 금액을 화면 자리 (x, y)px에서 금화로 뿌린다. 많이 벌수록 여럿. 화면 밖이면 가장자리에서. */
  drop(amount: number, x: number, y: number, count = 1): void {
    if (!(amount > 0)) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const px = Math.min(w - 10, Math.max(10, x)), py = Math.min(h - 10, Math.max(10, y));
    const n = Math.max(1, Math.min(count, this.budget, ON_SCREEN - this.flow.coins.length));
    if ((this.budget <= 0 || this.flow.coins.length >= ON_SCREEN) && this.flow.coins.length > 0) {
      // 이번 프레임에 뿌릴 만큼 뿌렸다: 마지막 금화에 얹는다
      this.flow.coins[this.flow.coins.length - 1].amount += amount;
      this.flow.pending += amount;
      return;
    }
    this.budget -= n;
    for (let i = 0; i < n; i++) this.flow.add(amount / n, px, py, n > 1 ? 1.2 : 1);
  }

  update(dt: number): void {
    this.budget = PER_FRAME;
    if (this.flow.update(dt) > 0) {
      this.onCollect?.();
      this.target.getAnimations().forEach((a) => a.cancel());
      this.target.animate([{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 160 });
    }
    const n = this.flow.coins.length;
    if (n === 0 && !this.drawn) return;
    this.drawn = n > 0;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    // 고해상도 화면에서 흐려지지 않게
    const dpr = Math.min(window.devicePixelRatio || 1, 2), cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
    const c = this.ctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    if (n === 0) return;
    const box = this.target.getBoundingClientRect(), base = this.canvas.getBoundingClientRect();
    const tx = box.left + box.width / 2 - base.left, ty = box.top + box.height / 2 - base.top;
    for (const coin of this.flow.coins) {
      const p = this.flow.at(coin, tx, ty);
      const r = (n > 6 ? 9 : 12) * coin.size * p.scale;
      drawCoin(c, p.x, p.y, r, coin.t * 8 + coin.bx);
    }
  }

  clear(): void {
    this.flow.clear();
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
