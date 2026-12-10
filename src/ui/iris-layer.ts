// 장면을 동그랗게 닫고 여는 먹빛 가림막(HUD 아래). 움직임은 chase.ts의 Iris.
import { Iris } from '../chase';

export class IrisLayer {
  readonly iris = new Iris();
  private readonly el = document.createElement('div');
  /** 동그라미의 가운데(px) */
  private x = 0;
  private y = 0;

  constructor(private readonly parent: HTMLElement) {
    this.el.style.cssText = 'position:absolute;inset:0;pointer-events:none;display:none;z-index:3;';
    parent.prepend(this.el);
  }

  /** (x, y)px로 닫는다. */
  close(x: number, y: number): void {
    if (this.iris.shut) return;
    this.aim(x, y);
    this.iris.close();
  }

  /** (x, y)px에서 연다. */
  reopen(x: number, y: number): void {
    if (!this.iris.shut) return;
    this.aim(x, y);
    this.iris.reopen();
  }

  private aim(x: number, y: number): void {
    const w = this.parent.clientWidth, h = this.parent.clientHeight;
    this.x = Math.min(w * 0.85, Math.max(w * 0.15, x));
    this.y = Math.min(h * 0.85, Math.max(h * 0.15, y));
  }

  update(dt: number): void {
    this.iris.update(dt);
    const k = this.iris.open;
    this.el.style.display = k >= 1 ? 'none' : 'block';
    if (k >= 1) return;
    const w = this.parent.clientWidth, h = this.parent.clientHeight;
    const full = Math.hypot(Math.max(this.x, w - this.x), Math.max(this.y, h - this.y));
    const r = k * full;
    this.el.style.background = k <= 0 ? '#1d1420'
      : `radial-gradient(circle at ${this.x.toFixed(1)}px ${this.y.toFixed(1)}px, transparent ${r.toFixed(1)}px, #1d1420 ${(r + 2).toFixed(1)}px)`;
  }
}
