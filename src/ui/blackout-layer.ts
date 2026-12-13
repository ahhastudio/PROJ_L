// 판 사이의 검은 화면. 움직임은 nap.ts의 Blackout.
import type { Blackout } from '../nap';

export class BlackoutLayer {
  private readonly el = document.createElement('div');

  constructor(parent: HTMLElement) {
    this.el.className = 'blackout';
    this.el.style.cssText = 'position:absolute;inset:0;pointer-events:none;display:none;z-index:8;background:#000;';
    parent.append(this.el);
  }

  update(b: Blackout): void {
    const dark = b.dark;
    this.el.style.display = dark > 0 ? 'block' : 'none';
    if (dark > 0) this.el.style.opacity = dark.toFixed(3);
  }
}
