import { tr, bindAria } from '../i18n';
// 습격 전 배치 화면: 자리 단추(화면에 비친 아홉 자리)를 누르면 그 영웅이나 물건을 들고, 다른 자리를 누르면 놓는다(있던 것과 바꾼다).
import './raid-place.css';
import type { ClassId, ItemId, Placeable } from '../sim/types';
import { CLASS_LABEL, ICON } from './hud';

/** 물건 그림(단추 안) */
const ITEM_ICON: Record<ItemId, string> = {
  pillow: '<svg viewBox="0 0 24 24"><rect x="2.5" y="6.5" width="19" height="11" rx="5.5" fill="#fffaf0" stroke="#6b5a45" stroke-width="1.5"/><path d="M7.5 12h9" stroke="#a8977e" stroke-width="1.4" stroke-linecap="round"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="6.5" cy="5.5" r="3" fill="#f2c14e" stroke="#6b5a45"/><circle cx="17.5" cy="5.5" r="3" fill="#f2c14e" stroke="#6b5a45"/><circle cx="12" cy="13.5" r="8" fill="#d8413a"/><circle cx="12" cy="13.5" r="6" fill="#fff7e0"/><path d="M12 9.5v4h3" stroke="#2a2a2a" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>',
  fan: '<svg viewBox="0 0 24 24"><rect x="10.8" y="17" width="2.4" height="5" fill="#8a8578"/><circle cx="12" cy="10.5" r="8.5" fill="#dff3f8" stroke="#2f7f99" stroke-width="1.6"/><path d="M12 10.5c-.6-3.6.6-6 2.6-6s1.6 3.9-2.6 6zM12 10.5c3.4 1.4 4.8 3.4 3.8 5.1s-3.9-.9-3.8-5.1zM12 10.5c-2.8 2.4-5.4 2.4-6.2.6s2.6-2.9 6.2-.6z" fill="#2f7f99"/></svg>',
};
const ITEM_LABEL: Record<ItemId, string> = { pillow: 'Pillow Cannon', clock: 'Alarm Clock', fan: 'Electric Fan' };
const isItem = (k: Placeable): k is ItemId => k in ITEM_ICON;

export interface PlaceView {
  /** 자리마다: 화면 위치(px)와 그 자리의 영웅이나 물건(없으면 null) */
  pads: readonly { x: number; y: number; key: Placeable | null }[];
  seconds: number;
  main?: ClassId; width?: number; height?: number;
}

export class RaidPlace {
  private readonly root = document.createElement('div');
  private readonly guide = document.createElement('strong');
  private readonly sub = document.createElement('div');
  private readonly pads: HTMLButtonElement[] = [];
  private view: PlaceView = { pads: [], seconds: 0 };
  private picked: Placeable | null = null;
  private onMove: (key: Placeable, pad: number) => void = () => {};
  private onStart: () => void = () => {};

  constructor(parent: HTMLElement, private readonly colors: Record<ClassId, string>, padCount: number, onMap: () => void) {
    this.root.className = 'place';
    this.root.hidden = true;
    const head = document.createElement('div');
    head.className = 'place-head';
    this.sub.className = 'place-sub';
    this.guide.className = 'place-guide';
    head.append(this.guide, this.sub);
    this.root.append(head);
    for (let i = 0; i < padCount; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'place-pad';
      // 탭 두 번과 드래그를 모두 받는다. 포인터 캡처 중에도 놓은 위치로 목적지를 찾는다.
      let pointer: number | undefined;
      b.addEventListener('pointerdown', e => {
        if (!e.isPrimary || e.button !== 0) return;
        pointer = e.pointerId;
        b.setPointerCapture(pointer);
        b.classList.add('held');
      });
      b.addEventListener('lostpointercapture', () => { pointer = undefined; b.classList.remove('held'); });
      b.addEventListener('pointerup', e => {
        if (pointer !== e.pointerId || !this.isOpen || this.root.inert) return;
        const dest = document.elementFromPoint(e.clientX, e.clientY)?.closest('button');
        const to = dest ? this.pads.indexOf(dest) : -1;
        const key = this.view.pads[i]?.key;
        if (to === i) this.press(i);
        else if (to >= 0 && key) { this.onMove(key, to); this.picked = null; }
      });
      b.addEventListener('click', e => { if (!e.detail) this.press(i); });
      b.append(document.createElement('span'));
      this.pads.push(b);
      this.root.append(b);
    }
    const map = document.createElement('button');
    map.type = 'button';
    map.className = 'place-map';
    map.innerHTML = ICON.map;
    bindAria(map, 'World map');
    map.addEventListener('click', onMap);
    this.root.append(map);
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'place-go';
    go.innerHTML = ICON.play;
    bindAria(go, 'Start');
    go.addEventListener('click', () => this.onStart());
    this.root.append(go);
    parent.append(this.root);
    window.addEventListener('keydown', this.onKey);
  }

  setPaused(paused: boolean): void { this.root.inert = paused; }

  get isOpen(): boolean { return !this.root.hidden; }

  open(onMove: (key: Placeable, pad: number) => void, onStart: () => void): void {
    this.onMove = onMove;
    this.onStart = onStart;
    this.picked = null;
    this.root.hidden = false;
  }

  close(): void { this.root.hidden = true; }

  update(v: PlaceView): void {
    this.view = v;
    const prompt = this.picked ? tr('{0} · Choose a post', tr(isItem(this.picked) ? ITEM_LABEL[this.picked] : CLASS_LABEL[this.picked])) : tr('Tap or drag a hero');
    if (this.guide.textContent !== prompt) this.guide.textContent = prompt;
    this.root.classList.toggle('moving', !!this.picked);
    this.root.classList.toggle('urgent', v.seconds <= 5);
    const text = `${Math.ceil(v.seconds)}s`;
    if (this.sub.textContent !== text) this.sub.textContent = text;
    const w = v.width ?? this.root.clientWidth, h = v.height ?? this.root.clientHeight;
    const size = Math.min(60, Math.floor((w - 40) / 5), Math.max(40, Math.floor(h * .12)));
    const gap = size + 9;
    const board = v.pads.some((p, i) => p.x < gap/2 || p.x > w - gap/2 || p.y > h - 76 ||
      v.pads.some((q, j) => j < i && Math.max(Math.abs(q.x - p.x), Math.abs(q.y - p.y)) < gap));
    this.root.style.setProperty('--pad', size + 'px');
    v.pads.forEach((p, i) => {
      const b = this.pads[i];
      // 작은 화면에서 투영한 자리가 겹치면 바깥 5칸과 안쪽 4칸을 같은 순서로 펼친다.
      const col = i < 5 ? i - 2 : i - 6.5;
      const x = board ? w/2 + col * gap : p.x;
      const y = board ? h * .52 + (i < 5 ? 0 : gap) + 2 * col * col : p.y;
      b.style.transform = `translate(${(x - size/2).toFixed(1)}px, ${(y - size/2).toFixed(1)}px)`;
      const k = p.key;
      const label = tr(k ? (isItem(k) ? ITEM_LABEL[k] : CLASS_LABEL[k]) : 'Empty');
      if (b.getAttribute('aria-label') !== label) {
        b.setAttribute('aria-label', label);
        const face = b.firstChild as HTMLElement;
        face.className = k && !isItem(k) ? `portrait portrait-${k}` : k ? 'place-item' : '';
        face.innerHTML = k && isItem(k) ? ITEM_ICON[k] : '';
      }
      b.classList.toggle('filled', k !== null);
      b.classList.toggle('leader', k === v.main);
      b.setAttribute('aria-pressed', String(k !== null && k === this.picked));
      b.classList.toggle('picked', k !== null && k === this.picked);
      b.style.setProperty('--c', k ? (isItem(k) ? '#c9a46a' : this.colors[k as ClassId]) : '#ffffff');
    });
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKey);
    this.root.remove();
  }

  private press(i: number): void {
    const here = this.view.pads[i]?.key ?? null;
    if (this.picked === null) { this.picked = here; return; }
    if (here !== this.picked) this.onMove(this.picked, i);
    this.picked = null;
  }

  /** Enter는 초점이 단추에 있으면 그 단추 것, 아니면 시작. */
  private readonly onKey = (e: KeyboardEvent): void => {
    if (!this.isOpen || this.root.inert || e.repeat) return;
    if (e.code === 'Escape') { this.picked = null; return; }
    if (e.code !== 'Enter') return;
    if (e.target instanceof HTMLButtonElement && this.root.contains(e.target)) return;
    e.preventDefault();
    this.onStart();
  };
}
