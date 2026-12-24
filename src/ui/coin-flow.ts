// 금화 연출: 몬스터가 터진 자리에서 금화가 톡 튀었다가 그 자리에서 사라진다. 화면을 가로지르지 않는다.
// 얼마나 벌었는지는 골드 칸이 보여 준다: 보유 골드는 굴러 올라가고(GoldRoll), 그 아래 번 돈이 불어난다(hud.ts의 gain).
import { coinUrl, drawCoin } from './coin-art';

/** 한꺼번에 튀는 금화: 부서지는 장면을 덮지 않을 만큼만. */
export const MAX_COINS = 10;
/** 튀었다가 사라지기까지(초), 튀어 오르는 높이와 옆으로 벌어지는 거리(px) */
export const COIN_LIFE = .55;
const RISE = 52, SPREAD = 38;

export interface Coin { x: number; y: number; dx: number; up: number; t: number }

export class CoinFlow {
  readonly coins: Coin[] = [];

  constructor(private readonly random: () => number = Math.random) {}

  /** 화면 자리 (x, y)px에서 금화 하나. 이미 많으면 더 뿌리지 않는다. */
  add(x: number, y: number): void {
    if (this.coins.length >= MAX_COINS) return;
    this.coins.push({ x, y, dx: (this.random() * 2 - 1) * SPREAD, up: RISE * (.7 + this.random() * .6), t: 0 });
  }

  update(dt: number): void {
    for (let i = this.coins.length - 1; i >= 0; i--) if ((this.coins[i].t += dt) >= COIN_LIFE) this.coins.splice(i, 1);
  }

  /** 금화의 지금 자리와 크기 배율: 튀어 올랐다가 꼭대기를 지나며 작아져 사라진다. */
  at(c: Coin): { x: number; y: number; scale: number } {
    const u = Math.min(1, c.t / COIN_LIFE), out = 1 - (1 - u) ** 2, fade = Math.max(0, (u - .6) / .4);
    return { x: c.x + c.dx * out, y: c.y - c.up * Math.sin(Math.PI * .7 * u), scale: Math.min(1, .5 + u * 4) * (1 - fade * fade) };
  }

  clear(): void { this.coins.length = 0; }
}

/** 보유 골드 숫자: 벌면 빠르게 굴러 올라가고, 쓰면 바로 줄어든다. */
export class GoldRoll {
  private shown = NaN;
  private wait = 0;

  /** onTick: 구르는 동안 일정한 박자로 부른다(소리와 금화 그림의 두근거림). */
  constructor(private readonly onTick?: () => void) {}

  step(gold: number, dt: number): number {
    this.wait = Math.max(0, this.wait - dt);
    if (!(gold > this.shown)) return this.shown = gold;
    this.shown += (gold - this.shown) * (1 - Math.exp(-9 * dt));
    if (gold - this.shown < 1) this.shown = gold;
    if (!this.wait) { this.wait = .12; this.onTick?.(); }
    return this.shown;
  }

  /** 다음 값은 구르지 않고 바로 보인다(새 게임, 불러오기). */
  snap(): void { this.shown = NaN; }
}

/** 번 돈이 얼마나 뜨거운가 0..3: 벌기 전에 가진 돈에 견주어 본다. */
export function gainHeat(gain: number, gold: number): 0 | 1 | 2 | 3 {
  const share = gain / Math.max(100, gold - gain);
  return share >= 1 ? 3 : share >= .3 ? 2 : share >= .08 ? 1 : 0;
}

/** 한 프레임에 새로 뿌리는 금화 수의 상한 */
const PER_FRAME = 3;

export class CoinLayer {
  readonly flow = new CoinFlow();
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d')!;
  private budget = PER_FRAME;
  private drawn = false;

  constructor(parent: HTMLElement) {
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
    parent.appendChild(this.canvas);
    document.documentElement.style.setProperty('--coin', `url(${coinUrl()})`);
  }

  /** 화면 자리 (x, y)px에서 금화를 톡 튀긴다. 화면 밖에서 번 돈은 골드 칸에서만 보인다. */
  drop(x: number, y: number, count = 1): void {
    if (!(x >= 0 && y >= 0 && x <= this.canvas.clientWidth && y <= this.canvas.clientHeight)) return;
    for (let n = Math.min(count, this.budget); n > 0; n--) { this.budget--; this.flow.add(x, y); }
  }

  update(dt: number): void {
    this.budget = PER_FRAME;
    this.flow.update(dt);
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
    for (const coin of this.flow.coins) {
      const p = this.flow.at(coin);
      if (p.scale > .02) drawCoin(c, p.x, p.y, 11 * p.scale, coin.t * 9 + coin.dx);
    }
  }

  clear(): void {
    this.flow.clear();
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
