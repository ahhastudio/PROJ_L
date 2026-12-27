// 왼쪽 위의 자명종: 글자판이 미니맵이고 종이 확대·축소 단추다. 아래 길로 고블린이 집에 다가오고(닿으면 습격),
// 검기로 때리면 화나서 1분만큼 뛰어온다. 마당에서는 마우스가 조준에 잡히므로 모든 단추에 키가 있다.
import { bindAria, tr } from '../i18n';
import type { RaidNotice } from '../sim/progress';
import type { SectorDef } from '../sim/types';
import { formatClock, formatDistance } from './format';
import type { HudView } from './hud';
import { journalIcons } from './journal-icons';
import { Minimap, MINIMAP_RANGES } from './minimap';
import './raid-clock.css';

export interface RaidClockConfig {
  maxDistance: number;
  sectors: readonly SectorDef[];
  /** 검기 한 번이 당기는 시간(초) */
  raidPull: number;
  onMap?: () => void;
  onAlarm?: () => void;
  /** 검을 휘둘렀다 / 검기가 고블린에 맞았다(이때 습격이 가까워진다) */
  onSlash?: () => void;
  onPull?: () => void;
}

const INK = '#1d1420';
const FACE = `<svg class="face" viewBox="0 0 204 226" aria-hidden="true"><g stroke="${INK}" stroke-width="5" stroke-linejoin="round">
<path d="M42 194l-13 22M162 194l13 22" stroke-width="13" stroke-linecap="round"/>
<g class="bells"><g class="bell minus"><path class="dome" d="M22 66Q14 22 62 18 82 20 84 34z"/><path class="sign" d="M39 40h21" transform="rotate(-27 49.5 40)"/></g><g class="bell plus"><path class="dome" d="M182 66q8-44-40-48-20 2-22 16z"/><path class="sign" d="M144 40h21M154.5 29.5v21" transform="rotate(27 154.5 40)"/></g><path class="hammer" d="M98 34V14h-9V6h26v8h-9v20z" fill="#fffdf8"/></g>
<circle class="body" cx="102" cy="126" r="91"/><circle cx="102" cy="126" r="79" fill="#5fb3cf"/></g>
<circle class="track" cx="102" cy="126" r="83"/><circle class="left" cx="102" cy="126" r="83" pathLength="1" transform="rotate(-90 102 126)"/></svg>`;
/** 고블린 얼굴: 알람을 끄면 눈을 감고, 맞거나 울리면 입을 벌린다. */
const GOBLIN = `<svg viewBox="-3 1 46 36"><g stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"><path d="M10 16L-1 9q2 12 12 14zM30 16l11-7q-2 12-12 14z" class="skin"/><path d="M8 19Q8 4 20 4t12 15q0 15-12 15T8 19z" class="skin"/><g class="open"><circle cx="15" cy="18" r="4" fill="#fff"/><circle cx="25.5" cy="18" r="4" fill="#fff"/><path d="M16.5 18h.1M27 18h.1" stroke-width="3.6"/><path d="M10.5 11l6 2.5M30 11l-6 2.5"/></g><path class="shut" d="M11 18q4 3 8 0M22 18q4 3 8 0" fill="none"/><path class="grin" d="M14 25q6 3 12 0-1 5-6 5t-6-5z" fill="#fff"/><path class="roar" d="M13 24q7 2 14 0 0 8-7 8t-7-8z" fill="#a3231b"/></g></svg>`;
const BLADE = `<svg viewBox="0 0 24 34"><g stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"><path d="M8 24V6l4-5 4 5v18z" fill="#33477f"/><path d="M8 9h8M8 14h8" stroke="#ffc93a"/><path d="M8 24V6l4-5 4 5v18z" fill="none"/><path d="M4 23h16v4H4z" fill="#ffc93a"/><path d="M10 27h4v6h-4z" fill="#a9652f"/></g></svg>`;
const WAVE = `<svg viewBox="0 0 44 38"><path d="M20 5h20M14 19h28M20 33h20" stroke="#7ad8ff" stroke-width="3.5" stroke-linecap="round" opacity=".8"/><path d="M27 1Q-15 19 27 37 15 19 27 1z" fill="#35bfff" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/><path d="M13 12Q3 19 13 26 7 19 13 12z" fill="#fff"/></svg>`;
const POP = '<svg viewBox="0 0 40 24"><path d="M20 1l3 7 8-3-4 7 7 5-9 0-2 6-5-5-8 3 3-7-7-5 8-1z" fill="#ffc93a"/></svg>';
/** 휘두르는 시간과 검기가 닿는 시간(초) */
const SWING = .07, HIT = .2;

function add(tag: string, cls: string, parent: HTMLElement, html = ''): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls; e.innerHTML = html;
  parent.append(e);
  return e;
}
function button(cls: string, label: string, parent: HTMLElement, act: () => void): HTMLButtonElement {
  const b = add('button', cls, parent) as HTMLButtonElement;
  b.type = 'button'; b.tabIndex = -1;
  bindAria(b, label);
  b.addEventListener('click', e => { e.stopPropagation(); act(); });
  return b;
}
function restart(e: Element, cls: string): void { e.classList.remove(cls); void e.getBoundingClientRect(); e.classList.add(cls); }

interface Wave { t: number; hit: boolean; el: HTMLElement }

export class RaidClock {
  readonly el = document.createElement('div');
  private readonly map: Minimap;
  private readonly left: Element;
  private readonly target: HTMLElement;
  private readonly targetName: HTMLElement;
  private readonly targetFar: HTMLElement;
  private readonly targetTurn: HTMLElement;
  private readonly road: HTMLElement;
  private readonly lane: HTMLElement;
  private readonly gob: HTMLElement;
  private readonly blade: HTMLElement;
  private readonly pop: HTMLElement;
  private readonly alarm: HTMLButtonElement;
  private readonly call: HTMLButtonElement;
  private readonly callKey: HTMLElement;
  private readonly bells: { art: Element; button: HTMLButtonElement }[];
  private readonly waves: Wave[] = [];
  private swing = 9;
  private hurt = 9;
  private pos: number | null = null;
  private last = 0;
  private seconds = 0;
  private ready = false;

  constructor(parent: HTMLElement, private readonly cfg: RaidClockConfig) {
    this.el.className = 'hud-clock';
    this.el.innerHTML = FACE;
    parent.append(this.el);
    this.left = this.el.querySelector('.left')!;
    this.map = new Minimap(this.el, cfg.maxDistance, cfg.sectors);
    this.map.el.addEventListener('click', () => cfg.onMap?.());
    this.bells = ([['minus', 'Zoom out', -1], ['plus', 'Zoom in', 1]] as const).map(([cls, label, step]) =>
      ({ art: this.el.querySelector('.bell.' + cls)!, button: button('hud-chime ' + cls, label, this.el, () => this.zoom(step)) }));
    add('span', 'hud-key map-key', this.el).textContent = 'M';
    add('span', 'nap', this.el).textContent = 'Zz';

    this.target = add('div', 'hud-target hud-off', this.el, '<b></b><span><em></em><i></i></span>');
    this.targetName = this.target.querySelector('b')!;
    this.targetFar = this.target.querySelector('em')!;
    this.targetTurn = this.target.querySelector('i')!;
    this.road = add('div', 'hud-raid hud-off', this.el);
    this.alarm = button('hud-alarm', 'Raid alarm', this.road, () => cfg.onAlarm?.());
    add('span', 'hud-key', this.alarm).textContent = 'Z';
    this.lane = add('div', 'lane', this.road, `<em></em><span class="home">${journalIcons.house}</span>`);
    this.gob = add('span', 'gob', this.lane, GOBLIN);
    this.blade = add('span', 'blade', this.lane, BLADE);
    this.pop = add('span', 'pop', this.lane, POP);
    this.call = button('hud-call', 'Bring the raid closer', this.road, () => this.slash());
    this.callKey = add('span', 'hud-key', this.call);
    this.ends();
  }

  /** 미니맵을 한 단계 넓히거나(-1) 좁힌다(+1). 그 종이 튄다. */
  zoom(step: number): void {
    this.map.setZoom(this.map.zoom + step);
    restart(this.bells[step > 0 ? 1 : 0].art, 'ding');
    this.ends();
  }

  private ends(): void {
    const at = [this.map.zoom === 0, this.map.zoom === MINIMAP_RANGES.length - 1];
    this.bells.forEach((b, i) => { b.button.disabled = at[i]; b.art.classList.toggle('end', at[i]); });
  }

  /** 검기 한 줄을 쏜다. 쉬는 중이거나 이미 날아가는 검기로 집에 닿으면 쏘지 않는다. */
  slash(): void {
    const coming = this.waves.filter(w => !w.hit).length;
    if (!this.ready || this.seconds - coming * this.cfg.raidPull <= 0) { restart(this.blade, 'stuck'); return; }
    this.swing = 0;
    this.waves.push({ t: 0, hit: false, el: add('span', 'wave', this.lane, WAVE) });
    this.cfg.onSlash?.();
  }

  update(v: HudView, bearing: number): void {
    const now = performance.now(), dt = Math.min(.1, (now - this.last) / 1000);
    this.last = now;
    this.el.classList.toggle('hud-off', !!v.raid);
    if (v.raid) { this.clear(); return; }
    this.map.update(v, bearing);
    const goal = v.phase === 'yard' && !v.flying ? this.map.goal : null;
    this.target.classList.toggle('hud-off', !goal);
    if (goal) {
      this.target.classList.toggle('aimed', goal.aimed);
      this.target.dataset.kind = goal.kind;
      const name = tr(goal.name), far = formatDistance(goal.far);
      if (this.targetName.textContent !== name) this.targetName.textContent = name;
      if (this.targetFar.textContent !== far) this.targetFar.textContent = far;
      this.targetTurn.style.transform = `rotate(${goal.turn.toFixed(2)}rad)`;
    }
    const n = v.raidNotice ?? null, a = v.phase === 'yard' ? v.alarm ?? null : null;
    this.road.classList.toggle('hud-off', !n);
    this.seconds = n?.left ?? 0;
    this.ready = !!a?.ready;
    this.state(n, a);
    this.left.setAttribute('stroke-dasharray', `${n ? Math.max(0, 1 - n.fill).toFixed(4) : 0} 1`);
    this.run(n?.fill ?? 0, dt);
  }

  private state(n: RaidNotice | null, a: NonNullable<HudView['alarm']> | null): void {
    const ring = n?.state === 'due', off = n?.state === 'off', awake = this.hurt < .8;
    const face = this.el.classList, road = this.road.classList;
    face.toggle('ring', ring || n?.state === 'now'); face.toggle('off', off);
    road.toggle('off', off && !awake); road.toggle('wake', ring); road.toggle('cleaning', n?.state === 'cleaning');
    road.toggle('soon', ring || n?.state === 'soon' || n?.state === 'now'); road.toggle('mad', awake);
    road.toggle('armed', !!a); road.toggle('rest', !!a && !a.ready && !a.ringing);
    const pressed = String(!!a?.on), key = a && a.rest > 0 ? formatClock(a.rest) : 'R';
    if (this.alarm.getAttribute('aria-pressed') !== pressed) this.alarm.setAttribute('aria-pressed', pressed);
    if (this.callKey.textContent !== key) this.callKey.textContent = key;
  }

  /** 고블린은 남은 시간만큼 다가와 있고, 검기에 맞으면 움찔했다가 당겨진 자리까지 뛴다. */
  private run(at: number, dt: number): void {
    this.pos ??= at;
    this.swing += dt; this.hurt += dt;
    const x = 14 + this.pos * 66;
    for (const w of [...this.waves]) {
      w.t += dt;
      const k = (w.t - SWING) / (HIT - SWING);
      if (k >= 1 && !w.hit) {
        w.hit = true; this.hurt = 0;
        this.pop.style.left = `${x}px`;
        restart(this.gob, 'struck');
        const note = add('b', 'note', this.lane);
        note.textContent = tr('-{0} min', this.cfg.raidPull / 60);
        note.style.left = `${x - 4}px`;
        setTimeout(() => note.remove(), 800);
        this.cfg.onPull?.();
      }
      w.el.style.opacity = String(k < 0 ? 0 : Math.max(0, 1 - Math.max(0, k - 1) / 1.2));
      w.el.style.transform = `translate(${80 + (x - 72) * Math.min(k, 1) - Math.max(0, k - 1) * 14}px, 0) scale(${.7 + .4 * Math.min(1, k)})`;
      if (k > 2.2) { w.el.remove(); this.waves.splice(this.waves.indexOf(w), 1); }
    }
    if (this.swing < 1) {
      const s = Math.min(1, this.swing / SWING), up = 1 - Math.min(1, Math.max(0, (this.swing - HIT) / .18));
      this.blade.style.transform = `rotate(${12 + up * (40 - 128 * s)}deg) scale(${1 + .3 * up})`;
      this.blade.style.setProperty('--glow', String(up));
    }
    const dash = at - this.pos > .012;
    if (this.hurt > .12) this.pos += (at - this.pos) * (1 - Math.exp(-11 * dt));
    this.road.classList.toggle('dash', dash && this.hurt > .12);
    this.pop.classList.toggle('on', this.hurt < .22);
    const p = this.pos.toFixed(4);
    if (this.road.style.getPropertyValue('--at') !== p) this.road.style.setProperty('--at', p);
  }

  private clear(): void {
    for (const w of this.waves.splice(0)) w.el.remove();
    this.pos = null; this.hurt = this.swing = 9; this.ready = false;
  }
}
