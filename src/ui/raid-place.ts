// 습격 전 동료 배치 화면: 자리 단추(화면에 비친 다섯 자리)를 누르면 그 동료를 들고, 다른 자리를 누르면 놓는다(있던 동료와 바꾼다).
import './raid-place.css';
import type { ClassId } from '../sim/types';
import { CLASS_LABEL, ICON } from './hud';

export interface PlaceView {
  /** 자리마다: 화면 위치(px)와 그 자리의 동료(없으면 null) */
  pads: readonly { x: number; y: number; cls: ClassId | null }[];
  seconds: number;
}

export class RaidPlace {
  private readonly root = document.createElement('div');
  private readonly sub = document.createElement('div');
  private readonly pads: HTMLButtonElement[] = [];
  private view: PlaceView = { pads: [], seconds: 0 };
  private picked: ClassId | null = null;
  private onMove: (cls: ClassId, pad: number) => void = () => {};
  private onStart: () => void = () => {};

  constructor(parent: HTMLElement, private readonly colors: Record<ClassId, string>, padCount: number, onMap: () => void) {
    this.root.className = 'place';
    this.root.hidden = true;
    const head = document.createElement('div');
    head.className = 'place-head';
    this.sub.className = 'place-sub';
    head.append(this.sub);
    this.root.append(head);
    for (let i = 0; i < padCount; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'place-pad';
      b.addEventListener('click', () => this.press(i));
      b.append(document.createElement('span'));
      this.pads.push(b);
      this.root.append(b);
    }
    const map = document.createElement('button');
    map.type = 'button';
    map.className = 'place-map';
    map.innerHTML = ICON.map;
    map.setAttribute('aria-label', 'World map');
    map.addEventListener('click', onMap);
    this.root.append(map);
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'place-go';
    go.innerHTML = ICON.play;
    go.setAttribute('aria-label', 'Start');
    go.addEventListener('click', () => this.onStart());
    this.root.append(go);
    parent.append(this.root);
    window.addEventListener('keydown', this.onKey);
  }

  setPaused(paused: boolean): void { this.root.inert = paused; }

  get isOpen(): boolean { return !this.root.hidden; }

  open(onMove: (cls: ClassId, pad: number) => void, onStart: () => void): void {
    this.onMove = onMove;
    this.onStart = onStart;
    this.picked = null;
    this.root.hidden = false;
  }

  close(): void { this.root.hidden = true; }

  update(v: PlaceView): void {
    this.view = v;
    const text = `${Math.ceil(v.seconds)}s`;
    if (this.sub.textContent !== text) this.sub.textContent = text;
    v.pads.forEach((p, i) => {
      const b = this.pads[i];
      b.style.transform = `translate(${(p.x - 30).toFixed(1)}px, ${(p.y - 30).toFixed(1)}px)`;
      const label = p.cls ? CLASS_LABEL[p.cls] : 'Empty';
      if (b.getAttribute('aria-label') !== label) {
        b.setAttribute('aria-label', label);
        (b.firstChild as HTMLElement).className = p.cls ? `portrait portrait-${p.cls}` : '';
      }
      b.classList.toggle('filled', p.cls !== null);
      b.classList.toggle('picked', p.cls !== null && p.cls === this.picked);
      b.style.setProperty('--c', p.cls ? this.colors[p.cls] : '#ffffff');
    });
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKey);
    this.root.remove();
  }

  private press(i: number): void {
    const here = this.view.pads[i]?.cls ?? null;
    if (this.picked === null) { this.picked = here; return; }
    if (here !== this.picked) this.onMove(this.picked, i);
    this.picked = null;
  }

  /** Enter는 초점이 단추에 있으면 그 단추 것, 아니면 시작. */
  private readonly onKey = (e: KeyboardEvent): void => {
    if (!this.isOpen || this.root.inert || e.repeat || e.code !== 'Enter') return;
    if (e.target instanceof HTMLButtonElement && this.root.contains(e.target)) return;
    e.preventDefault();
    this.onStart();
  };
}
