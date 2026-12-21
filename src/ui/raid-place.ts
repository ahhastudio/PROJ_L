import { currentLanguage, tr, bindAria } from '../i18n';
import './raid-place.css';
import { copyOf, itemOf } from '../sim/instances';
import type { ClassId, ItemId, Placeable } from '../sim/types';
import { CLASS_LABEL, ICON } from './hud';
import { MAP_NAMES } from './raid-map-names';
import { wheelTurn } from './raid-place-view';

/** 물건 그림(단추 안) */
const ITEM_ICON: Record<ItemId, string> = {
  pillow: '<svg viewBox="0 0 24 24"><rect x="2.5" y="6.5" width="19" height="11" rx="5.5" fill="#fffaf0" stroke="#6b5a45" stroke-width="1.5"/><path d="M7.5 12h9" stroke="#a8977e" stroke-width="1.4" stroke-linecap="round"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="6.5" cy="5.5" r="3" fill="#f2c14e" stroke="#6b5a45"/><circle cx="17.5" cy="5.5" r="3" fill="#f2c14e" stroke="#6b5a45"/><circle cx="12" cy="13.5" r="8" fill="#d8413a"/><circle cx="12" cy="13.5" r="6" fill="#fff7e0"/><path d="M12 9.5v4h3" stroke="#2a2a2a" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>',
  fan: '<svg viewBox="0 0 24 24"><rect x="10.8" y="17" width="2.4" height="5" fill="#8a8578"/><circle cx="12" cy="10.5" r="8.5" fill="#dff3f8" stroke="#2f7f99" stroke-width="1.6"/><path d="M12 10.5c-.6-3.6.6-6 2.6-6s1.6 3.9-2.6 6zM12 10.5c3.4 1.4 4.8 3.4 3.8 5.1s-3.9-.9-3.8-5.1zM12 10.5c-2.8 2.4-5.4 2.4-6.2.6s2.6-2.9 6.2-.6z" fill="#2f7f99"/></svg>',
  sofa: '<svg viewBox="0 0 24 24"><rect x="2" y="8" width="20" height="7" rx="2.5" fill="#c96f4a" stroke="#6b3a25" stroke-width="1.4"/><rect x="1.5" y="12" width="4.5" height="7" rx="2" fill="#de8a62" stroke="#6b3a25" stroke-width="1.4"/><rect x="18" y="12" width="4.5" height="7" rx="2" fill="#de8a62" stroke="#6b3a25" stroke-width="1.4"/><rect x="6" y="13.5" width="12" height="4.5" rx="1.5" fill="#f0a57e" stroke="#6b3a25" stroke-width="1.4"/></svg>',
  sprinkler: '<svg viewBox="0 0 24 24"><path d="M12 21v-8" stroke="#6b5a45" stroke-width="2.4" stroke-linecap="round"/><rect x="7" y="19.5" width="10" height="2.5" rx="1.2" fill="#6b5a45"/><circle cx="12" cy="11.5" r="2.6" fill="#3f9fd0" stroke="#1f5f86" stroke-width="1.2"/><path d="M8.5 9.5C6 7 4.5 6.5 2.5 6.5M15.5 9.5C18 7 19.5 6.5 21.5 6.5M12 8V3M9.6 8.2C8.6 5.6 7.6 4.4 6 3.4M14.4 8.2c1-2.6 2-3.8 3.6-4.8" stroke="#3f9fd0" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>',
};
const ITEM_LABEL: Record<ItemId, string> = { pillow: 'Pillow Cannon', clock: 'Alarm Clock', fan: 'Electric Fan', sofa: 'Sofa Barricade', sprinkler: 'Sprinkler' };
/** 놓인 것의 이름(영어 원문) */
const labelOf = (k: Placeable): string => { const item = itemOf(k); return item ? ITEM_LABEL[item] : CLASS_LABEL[k as ClassId]; };

export interface PlaceView {
  /** 놓인 영웅·물건마다: 화면 위치(px, ui 기준). handle은 돌릴 수 있는 것의 조준 손잡이 자리. */
  units: readonly { key: Placeable; x: number; y: number; handle?: { x: number; y: number } }[];
  seconds: number;
  zoom: number;
  main?: ClassId;
}

export interface PlaceHandlers {
  /** 끌거나 고른 것을 화면 (x, y) 위에 대 보는 중. key가 null이면 그만 보인다. */
  hover(key: Placeable | null, x: number, y: number): void;
  /** 화면 (x, y)의 땅에 놓는다. 놓을 수 없으면 false(제자리로 돌아간다). */
  drop(key: Placeable, x: number, y: number): boolean;
  /** 조준 손잡이를 화면 (x, y)로 끄는 중: 그 땅 쪽을 보게 돌린다. done이면 손을 뗐다. */
  turn(key: Placeable, x: number, y: number, done: boolean): void;
  /** 휠로 steps칸(한 칸 15도) 돌린다. */
  spin(key: Placeable, steps: number): void;
  pan(x0: number, y0: number, x1: number, y1: number): void;
  zoom(key: Placeable | null): void;
  start(): void;
}

/** 습격 전 배치 화면: 영웅·물건 단추를 끌어 전장의 빈 땅 아무 데나 놓는다. 눌러서 고른 뒤 땅을 눌러도 된다. */
export class RaidPlace {
  private readonly root = document.createElement('div');
  private readonly zoom = document.createElement('button');
  private readonly go = document.createElement('button');
  private readonly caption = document.createElement('span');
  private readonly ground = document.createElement('div');
  private readonly dock = document.createElement('div');
  private readonly spots = new Map<Placeable, HTMLButtonElement>();
  private pan: { id: number; x: number; y: number; moved: boolean } | null = null;
  private readonly guide = document.createElement('strong');
  private readonly sub = document.createElement('div');
  private readonly units = new Map<Placeable, HTMLButtonElement>();
  private view: PlaceView = { units: [], seconds: 0, zoom: 1 };
  private picked: Placeable | null = null;
  private dragging: Placeable | null = null;
  private readonly handles = new Map<Placeable, HTMLButtonElement>();
  private handlers: PlaceHandlers = { hover() {}, drop: () => false, turn() {}, spin() {}, pan() {}, zoom() {}, start() {} };

  constructor(parent: HTMLElement, private readonly colors: Record<ClassId, string>, onMap: () => void) {
    this.root.className = 'place';
    this.root.hidden = true;
    const head = document.createElement('div');
    head.className = 'place-head';
    this.sub.className = 'place-sub';
    this.guide.className = 'place-guide';
    head.append(this.guide, this.sub);
    this.ground.className = 'place-ground';
    this.dock.className = 'place-dock';
    this.bindGround();
    this.root.append(this.ground, head, this.dock);
    const map = document.createElement('button');
    map.type = 'button';
    map.className = 'place-map';
    map.innerHTML = ICON.map;
    bindAria(map, 'World map');
    map.addEventListener('click', onMap);
    this.root.append(map);
    this.zoom.type = 'button';
    this.zoom.className = 'place-map place-zoom';
    this.zoom.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="10" cy="10" r="7.5"/><path d="m16 16 5 5M6.5 10h7"/><path class="plus" d="M10 6.5v7"/></g></svg>';
    this.zoom.addEventListener('click', () => this.handlers.zoom(this.picked));
    this.root.append(this.zoom);
    const go = this.go;
    go.type = 'button';
    go.className = 'place-go';
    go.innerHTML = ICON.play;
    go.append(this.caption);
    go.addEventListener('click', () => this.handlers.start());
    this.root.append(go);
    parent.append(this.root);
    window.addEventListener('keydown', this.onKey);
  }

  /** ui 기준 좌표 */
  private at(e: PointerEvent): [number, number] {
    const r = this.root.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  get isManipulating(): boolean { return this.held.size > 0; }

  cancelPan(): void {
    const id = this.pan?.id;
    this.pan = null;
    this.ground.classList.remove('panning');
    if (id !== undefined && this.ground.hasPointerCapture(id)) this.ground.releasePointerCapture(id);
  }

  /** 빈 땅을 누르면 배치, 끌면 선택을 유지한 채 전장만 이동한다. */
  private bindGround(): void {
    const ground = this.ground;
    ground.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || this.isManipulating) return;
      const [x, y] = this.at(e);
      this.pan = { id: e.pointerId, x, y, moved: false };
      ground.setPointerCapture(e.pointerId);
    });
    ground.addEventListener('pointermove', e => {
      const [x, y] = this.at(e), pan = this.pan;
      if (!pan) {
        if (this.picked && !e.buttons) this.handlers.hover(this.picked, x, y);
        return;
      }
      if (pan.id !== e.pointerId || (!pan.moved && Math.hypot(x - pan.x, y - pan.y) < 6)) return;
      if (!pan.moved) {
        pan.moved = true;
        ground.classList.add('panning');
        this.handlers.hover(null, 0, 0);
      }
      this.handlers.pan(pan.x, pan.y, x, y);
      pan.x = x;
      pan.y = y;
    });
    ground.addEventListener('pointerup', e => {
      if (this.pan?.id !== e.pointerId) return;
      const tap = !this.pan.moved;
      this.cancelPan();
      if (!tap || !this.picked || !this.isOpen || this.root.inert) return;
      if (this.handlers.drop(this.picked, ...this.at(e))) this.picked = null;
      this.handlers.hover(null, 0, 0);
    });
    ground.addEventListener('lostpointercapture', e => {
      if (this.pan?.id === e.pointerId) this.cancelPan();
    });
    ground.addEventListener('pointerleave', () => {
      if (this.picked) this.handlers.hover(null, 0, 0);
    });
  }

  private unit(key: Placeable): HTMLButtonElement {
    let b = this.units.get(key);
    if (b) return b;
    b = document.createElement('button');
    b.type = 'button';
    b.className = 'place-pad filled';
    const item = itemOf(key);
    if (item) b.classList.add('item');
    const face = document.createElement('span');
    face.className = item ? 'place-item' : `portrait portrait-${key}`;
    face.innerHTML = item ? ITEM_ICON[item] : '';
    b.append(face);
    b.setAttribute('aria-label', tr(labelOf(key)));
    b.style.setProperty('--c', item ? '#c9a46a' : this.colors[key as ClassId]);
    this.units.set(key, b);
    this.dock.append(b);
    const spot = document.createElement('button');
    spot.type = 'button';
    spot.className = 'place-spot' + (item ? ' item' : '');
    spot.tabIndex = -1;
    spot.setAttribute('aria-label', tr(labelOf(key)));
    spot.style.setProperty('--c', item ? '#ffe79b' : this.colors[key as ClassId]);
    this.spots.set(key, spot);
    this.root.append(spot);
    this.bindUnit(key, b);
    this.bindUnit(key, spot);
    return b;
  }

  /** 하단 단추와 전장의 실제 유닛에서 같은 동작으로 배치한다. */
  private bindUnit(key: Placeable, b: HTMLButtonElement): void {
    const mark = (on: boolean) => {
      this.spots.get(key)!.classList.toggle('linked', on);
      this.units.get(key)!.classList.toggle('linked', on);
    };
    b.addEventListener('pointerenter', () => mark(true));
    b.addEventListener('pointerleave', () => mark(false));
    let pointer: number | undefined, sx = 0, sy = 0, moved = false;
    b.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0) return;
      pointer = e.pointerId;
      b.setPointerCapture(pointer);
      this.held.add(pointer);
      [sx, sy] = this.at(e);
      moved = false;
      b.classList.add('held');
    });
    b.addEventListener('pointermove', e => {
      if (pointer !== e.pointerId || !this.isOpen || this.root.inert) return;
      const [x, y] = this.at(e);
      if (!moved && Math.hypot(x - sx, y - sy) < 8) return;
      moved = true;
      this.dragging = key;
      this.picked = null;
      this.handlers.hover(key, x, y);
    });
    b.addEventListener('lostpointercapture', e => {
      this.held.delete(e.pointerId);
      pointer = undefined;
      b.classList.remove('held');
      // 끌기가 끊기면(시스템 제스처·창 전환·배치 끝) 단추는 제자리로, 원은 걷는다
      if (this.dragging === key) {
        this.dragging = null;
        moved = false;
        this.handlers.hover(null, 0, 0);
      }
    });
    b.addEventListener('pointerup', e => {
      if (pointer !== e.pointerId || !this.isOpen || this.root.inert) return;
      if (moved) {
        const under = document.elementFromPoint(e.clientX, e.clientY);
        if (under && !under.closest('.place-dock, .place-go, .place-map')) this.handlers.drop(key, ...this.at(e));
      }
      else this.picked = this.picked === key ? null : key;
      this.dragging = null;
      this.handlers.hover(null, 0, 0);
    });
    b.addEventListener('click', e => { if (!e.detail) this.picked = this.picked === key ? null : key; });
  }

  /** 조준 손잡이: 끌면 그쪽을 본다 */
  private handle(key: Placeable): HTMLButtonElement {
    let b = this.handles.get(key);
    if (b) return b;
    b = document.createElement('button');
    b.type = 'button';
    b.className = 'place-handle';
    b.setAttribute('aria-label', tr('{0} · Aim', tr(labelOf(key))));
    const item = itemOf(key);
    b.style.setProperty('--c', item ? '#c9a46a' : this.colors[key as ClassId]);
    // last: 끄는 중 마지막으로 돌린 자리. 손을 떼면(또는 끌기가 끊기면) 그 방향을 저장하게 알린다.
    let pointer: number | undefined, last: [number, number] | null = null;
    b.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0) return;
      pointer = e.pointerId;
      b.setPointerCapture(pointer);
      this.held.add(pointer);
      // 고르던 것은 내려놓는다(땅의 미리보기도 걷는다)
      this.picked = null;
      this.handlers.hover(null, 0, 0);
      b.classList.add('held');
    });
    b.addEventListener('pointermove', e => {
      if (pointer !== e.pointerId || !this.isOpen || this.root.inert) return;
      last = this.at(e);
      this.handlers.turn(key, ...last, false);
    });
    b.addEventListener('pointerup', e => {
      if (pointer !== e.pointerId || !this.isOpen || this.root.inert) return;
      this.handlers.turn(key, ...this.at(e), true);
      last = null;
    });
    b.addEventListener('lostpointercapture', e => {
      this.held.delete(e.pointerId);
      pointer = undefined;
      b.classList.remove('held');
      // 끌기가 끊겼다(시스템 제스처·창 전환·배치 끝): 돌려 둔 데까지는 저장한다
      if (last) this.handlers.turn(key, ...last, true);
      last = null;
    });
    this.handles.set(key, b);
    this.root.append(b);
    return b;
  }

  /** 휠: 끌거나 고른 것, 아니면 커서 밑의 단추·손잡이의 주인을 돌린다. 돌릴 것이 없으면 false(화면 당기기에 쓴다). */
  wheel(e: WheelEvent): boolean {
    if (!this.isOpen || this.root.inert) return false;
    let key = this.dragging ?? this.picked;
    if (!key && e.target instanceof Node) {
      for (const m of [this.units, this.spots, this.handles]) for (const [k, b] of m) if (b.contains(e.target)) key = k;
    }
    if (!key || !this.turnable.has(key)) return false;
    // 줄 단위로 알려 주는 휠은 한 줄을 한 칸의 1/3로 본다. 굴림이 끊겼다 이어지면 모아 둔 것은 버린다.
    const delta = e.deltaMode === 1 ? e.deltaY * 34 : e.deltaY;
    const t = wheelTurn(e.timeStamp - this.wheelAt > 300 ? 0 : this.wheelCarry, delta);
    this.wheelAt = e.timeStamp;
    this.wheelCarry = t.carry;
    if (t.steps) this.handlers.spin(key, t.steps);
    return true;
  }
  private wheelCarry = 0;
  private wheelAt = 0;
  private turnable = new Set<Placeable>();

  private size = 36;
  private move(b: HTMLElement, x: number, y: number): void {
    const size = this.size;
    b.style.transform = `translate(${(x - size / 2).toFixed(1)}px, ${(y - size / 2).toFixed(1)}px)`;
  }

  setPaused(paused: boolean): void { this.root.inert = paused; if (paused) this.cancelPan(); }

  get isOpen(): boolean { return !this.root.hidden; }

  open(handlers: PlaceHandlers, mapId: string, count: number, side: -1 | 0 | 1 = 0, max = false): void {
    this.root.classList.add('overview');
    this.root.classList.toggle('wide', side !== 0);
    this.root.style.opacity = '';
    this.root.classList.remove('moving', 'urgent');
    this.ground.classList.remove('on');
    this.guide.textContent = (max ? 'MAX · ' : '') + tr(MAP_NAMES[mapId as keyof typeof MAP_NAMES] ?? mapId);
    this.sub.textContent = tr('{0} incoming', count.toLocaleString(currentLanguage()));
    this.caption.textContent = tr('Deploy');
    bindAria(this.go, 'Deploy');
    this.handlers = handlers;
    this.picked = this.dragging = null;
    this.root.hidden = false;
  }

  close(): void {
    this.cancelPan();
    this.root.hidden = true;
    for (const b of [...this.units.values(), ...this.spots.values(), ...this.handles.values()]) for (const id of [...this.held]) if (b.hasPointerCapture(id)) b.releasePointerCapture(id);
    this.held.clear();
    this.picked = this.dragging = null;
    this.handlers.hover(null, 0, 0);
  }

  approach(progress: number): void {
    this.root.style.opacity = String(progress);
  }

  /** 단추가 잡고 있는 포인터들 */
  private readonly held = new Set<number>();

  update(v: PlaceView): void {
    if (this.root.classList.contains('overview')) {
      this.root.classList.remove('overview');
      this.root.style.opacity = '';
      this.caption.textContent = tr('Start battle');
      bindAria(this.go, 'Start battle');
    }
    const full = v.zoom === 1;
    if ((this.view.zoom === 1) !== full || !this.zoom.hasAttribute('aria-label')) {
      this.zoom.classList.toggle('full', full);
      bindAria(this.zoom, full ? 'Zoom in' : 'Zoom out');
      this.zoom.title = tr(full ? 'Zoom in' : 'Zoom out');
    }
    this.view = v;
    const picked = this.picked ?? this.dragging;
    const prompt = picked ? tr('{0} · Choose a spot', tr(labelOf(picked))) : tr('Drag units to deploy · Drag ground to pan');
    if (this.guide.textContent !== prompt) this.guide.textContent = prompt;
    this.root.classList.toggle('moving', !!picked);
    this.ground.classList.toggle('on', !!this.picked);
    this.ground.classList.toggle('full', full);
    this.root.classList.toggle('urgent', v.seconds <= 5);
    const text = `${Math.ceil(v.seconds)}s`;
    if (this.sub.textContent !== text) this.sub.textContent = text;
    const h = this.root.clientHeight;
    this.size = Math.min(44, Math.max(18, Math.round(h * .016 / v.zoom)));
    this.root.style.setProperty('--spot', this.size + 'px');
    const shown = new Set(v.units.map(u => u.key));
    for (const [k, b] of this.units) b.hidden = this.spots.get(k)!.hidden = !shown.has(k);
    this.turnable = new Set(v.units.filter(u => u.handle).map(u => u.key));
    for (const [k, b] of this.handles) if (!this.turnable.has(k)) b.hidden = true;
    for (const u of v.units) {
      const b = this.unit(u.key);
      b.hidden = false;
      const spot = this.spots.get(u.key)!;
      this.move(spot, u.x, u.y);
      spot.classList.toggle('picked', u.key === picked);
      const item = itemOf(u.key);
      if (item && shown.has(item + ':1')) {
        const copy = String(copyOf(u.key) + 1);
        if (b.dataset.copy !== copy) b.dataset.copy = copy;
      } else if (b.dataset.copy) delete b.dataset.copy;
      b.classList.toggle('leader', u.key === v.main);
      b.classList.toggle('picked', u.key === picked);
      b.setAttribute('aria-pressed', String(u.key === this.picked));
      if (!u.handle) continue;
      const hd = this.handle(u.key);
      hd.hidden = this.picked !== u.key && !hd.classList.contains('held');
      // 확대율이 바뀌어도 손잡이가 유닛과 겹치거나 화면 멀리 나가지 않게 한다.
      const dx = u.handle.x - u.x, dy = u.handle.y - u.y;
      const d = Math.max(.01, Math.hypot(dx, dy)), k = Math.min(76, Math.max(42, d)) / d;
      hd.style.transform = `translate(${u.x + dx * k}px, ${u.y + dy * k}px) translate(-50%, -50%)`;
    }
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKey);
    this.root.remove();
  }

  /** Enter는 초점이 단추에 있으면 그 단추 것, 아니면 시작. Esc는 고른 것을 내려놓는다. */
  private readonly onKey = (e: KeyboardEvent): void => {
    if (!this.isOpen || this.root.inert || e.repeat) return;
    if (e.code === 'Escape') { this.picked = null; this.handlers.hover(null, 0, 0); return; }
    if (e.code !== 'Enter') return;
    if (e.target instanceof HTMLButtonElement && this.root.contains(e.target)) return;
    e.preventDefault();
    this.handlers.start();
  };
}
