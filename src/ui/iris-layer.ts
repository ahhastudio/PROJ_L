// 장면을 화면 한가운데로 동그랗게 닫고 여는 먹빛 가림막(HUD 아래). 움직임은 chase.ts의 Iris.
import { Iris } from '../chase';

export class IrisLayer {
  private readonly iris = new Iris();
  private readonly el = document.createElement('div');

  constructor(private readonly parent: HTMLElement) {
    this.el.style.cssText = 'position:absolute;inset:0;pointer-events:none;display:none;z-index:3;';
    parent.prepend(this.el);
  }

  close(): void { this.iris.close(); }
  reopen(): void { this.iris.reopen(); }

  update(dt: number): void {
    this.iris.update(dt);
    const k = this.iris.open;
    this.el.style.display = k >= 1 ? 'none' : 'block';
    if (k >= 1) return;
    const r = k * Math.hypot(this.parent.clientWidth, this.parent.clientHeight) / 2;
    this.el.style.background = k <= 0 ? '#1d1420' : `radial-gradient(circle at center, transparent ${r.toFixed(1)}px, #1d1420 ${(r + 2).toFixed(1)}px)`;
  }
}
