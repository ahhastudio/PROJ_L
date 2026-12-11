// 판 사이의 검은 화면. 자는 모습을 비출 때는 가운데에 둥근 빛이 열린다. 움직임은 nap.ts의 Blackout.
import type { Blackout } from '../nap';

export class BlackoutLayer {
  private readonly el = document.createElement('div');

  constructor(parent: HTMLElement) {
    this.el.className = 'blackout';
    this.el.style.cssText = 'position:absolute;inset:0;pointer-events:none;display:none;z-index:8;background:#000;';
    parent.append(this.el);
  }

  update(b: Blackout): void {
    const dark = b.dark, r = b.spot * 40;
    this.el.style.display = dark > 0 ? 'block' : 'none';
    if (dark <= 0) return;
    this.el.style.opacity = dark.toFixed(3);
    this.el.style.background = r > 0 ? `radial-gradient(circle at 50% 50%, transparent ${(r * 0.8).toFixed(2)}vmin, #000 ${r.toFixed(2)}vmin)` : '#000';
  }
}
