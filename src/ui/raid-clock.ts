// 왼쪽 위의 자명종: 글자판이 미니맵이고 종이 확대·축소 단추다. 고블린이 12시에서 떠나 한 바퀴 돌아 12시에 닿으면 습격이고,
// 검기로 때리면 화나서 1분만큼 뛰어온다. 바로 아래 칸은 집의 남은 힘이다. 마당에서는 마우스가 조준에 잡히므로 모든 단추에 키가 있다.
import { bindAria, tr } from '../i18n';
import type { RaidNotice } from '../sim/progress';
import type { SectorDef } from '../sim/types';
import { formatClock, formatDistance } from './format';
import type { HudView } from './hud';
import { CREST, FACE, GOBLIN } from './clock-art';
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
const WAVE = `<svg viewBox="0 0 44 38"><path d="M20 5h20M14 19h28M20 33h20" stroke="#7ad8ff" stroke-width="3.5" stroke-linecap="round" opacity=".8"/><path d="M27 1Q-15 19 27 37 15 19 27 1z" fill="#35bfff" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/><path d="M13 12Q3 19 13 26 7 19 13 12z" fill="#fff"/></svg>`;
const POP = '<svg viewBox="0 0 40 24"><path d="M20 1l3 7 8-3-4 7 7 5-9 0-2 6-5-5-8 3 3-7-7-5 8-1z" fill="#ffc93a"/></svg>';
/** 글자판의 가운데와 테두리의 반지름, 검기가 시작하는 자리(시계 좌표, px) */
const UNIT = 154 / 204, HUB = [102 * UNIT, 126 * UNIT] as const, RIM = 83 * UNIT, SWORD = HUB;
/** 고블린이 있는 방위(도, 위가 0, 시계 방향): 12시에서 떠나 한 바퀴 돌아 12시에 닿는다 */
const rimTurn = (fill: number): number => 360 * Math.max(0, Math.min(1, fill));
const onRim = (deg: number): [number, number] => [HUB[0] + Math.sin(deg * Math.PI / 180) * RIM, HUB[1] - Math.cos(deg * Math.PI / 180) * RIM];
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
  private readonly trail: Element;
  private readonly ways: Element;
  private readonly target: HTMLElement;
  private readonly targetName: HTMLElement;
  private readonly targetFar: HTMLElement;
  private readonly targetTurn: HTMLElement;
  private readonly road: HTMLElement;
  private readonly house: HTMLElement;
  private readonly houseText: HTMLElement;
  private life = 1;
  private readonly gob: HTMLButtonElement;
  private readonly pop: HTMLElement;
  private readonly alarm: HTMLButtonElement;
  private readonly callKey: HTMLElement;
  private readonly bells: { art: Element; button: HTMLButtonElement }[];
  private readonly waves: Wave[] = [];
  private hurt = 9;
  private pos: number | null = null;
  private last = 0;
  private seconds = 0;
  private ready = false;

  constructor(parent: HTMLElement, private readonly cfg: RaidClockConfig) {
    this.el.className = 'hud-clock';
    this.el.innerHTML = FACE;
    parent.append(this.el);
    this.trail = this.el.querySelector('.trail')!;
    this.trail.setAttribute('transform', 'rotate(-90 102 126)');
    // 남은 길의 화살표가 도는 쪽을 가리킨다
    this.ways = this.el.querySelector('.ways')!;
    this.ways.innerHTML = [1, 2, 3, 4, 5].map(i => `<path transform="rotate(${rimTurn((i - .25) / 6)} 102 126)" d="M100 40l4 3-4 3"/>`).join('');
    this.map = new Minimap(this.el, cfg.maxDistance, cfg.sectors);
    this.map.el.addEventListener('click', () => cfg.onMap?.());
    this.bells = ([['minus', 'Zoom out', -1], ['plus', 'Zoom in', 1]] as const).map(([cls, label, step]) =>
      ({ art: this.el.querySelector('.bell.' + cls)!, button: button('hud-chime ' + cls, label, this.el, () => this.zoom(step)) }));

    this.target = add('div', 'hud-target hud-off', this.el, '<b></b><span><em></em><i></i></span>');
    this.targetName = this.target.querySelector('b')!;
    this.targetFar = this.target.querySelector('em')!;
    this.targetTurn = this.target.querySelector('i')!;
    // 꼭지는 늘 보인다. 첫 습격을 치르기 전에는 잿빛이다
    this.alarm = button('hud-alarm', 'Raid alarm', this.el, () => cfg.onAlarm?.());
    this.road = add('div', 'hud-raid hud-off', this.el);
    this.alarm.setAttribute('aria-keyshortcuts', 'Z');
    add('span', 'hud-key', this.alarm).textContent = 'Z';
    const call = add('span', 'hud-call', this.road);
    this.gob = button('gob', 'Bring the raid closer', call, () => this.slash());
    this.gob.setAttribute('aria-keyshortcuts', 'R');
    this.gob.innerHTML = GOBLIN;
    this.pop = add('span', 'pop', this.road, POP);
    this.callKey = add('span', 'hud-key', call);
    this.house = add('div', 'hud-house', this.el, `${CREST}<div><b></b></div>`);
    this.houseText = this.house.querySelector('b')!;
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
    if (!this.ready || this.seconds - coming * this.cfg.raidPull <= 0) { restart(this.gob, 'stuck'); return; }
    this.waves.push({ t: 0, hit: false, el: add('span', 'wave', this.road, WAVE) });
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
    this.keepHouse(v);
    const n = v.raidNotice ?? null, a = v.phase === 'yard' ? v.alarm ?? null : null;
    this.road.classList.toggle('hud-off', !n);
    this.seconds = n?.left ?? 0;
    this.ready = !!a?.ready;
    this.state(n, a);
    this.run(n?.fill ?? 0, dt);
    const gone = n && n.state !== 'off' ? this.pos ?? 0 : 0;
    this.trail.setAttribute('stroke-dasharray', `${gone.toFixed(4)} 1`);
    this.ways.classList.toggle('hud-off', !n);
    for (const [i, e] of [...this.ways.children].entries()) e.classList.toggle('past', (i + .75) / 6 < (this.pos ?? 0) + .05);
    this.alarm.classList.toggle('hud-off', v.phase !== 'yard');
    this.alarm.classList.toggle('locked', !a);
    if (this.alarm.disabled === !!a) this.alarm.disabled = !a;
  }

  /** 집의 남은 힘. 맞으면 움찔하고, 무너져 치우는 동안에는 고쳐진 만큼 찬다. */
  private keepHouse(v: HudView): void {
    const h = v.home;
    this.house.classList.toggle('hud-off', !h);
    if (!h) return;
    const life = Math.max(0, Math.min(1, h.life)), text = `${h.fixing ? tr('Cleaning') + ' ' : ''}${Math.ceil(life * 100)}%`;
    if (!h.fixing && life < this.life - .002) restart(this.house, 'hit');
    this.life = life;
    this.house.classList.toggle('fixing', !!h.fixing);
    this.house.classList.toggle('low', !h.fixing && life < .35);
    const left = (life * 100).toFixed(1) + '%';
    if (this.house.style.getPropertyValue('--life') !== left) this.house.style.setProperty('--life', left);
    if (this.houseText.textContent !== text) this.houseText.textContent = text;
  }

  private state(n: RaidNotice | null, a: NonNullable<HudView['alarm']> | null): void {
    const ring = n?.state === 'due', off = n?.state === 'off', awake = this.hurt < .8;
    const face = this.el.classList, road = this.road.classList;
    face.toggle('soon', ring || n?.state === 'soon' || n?.state === 'now');
    face.toggle('ring', ring || n?.state === 'now'); face.toggle('off', off);
    road.toggle('off', off && !awake); road.toggle('wake', ring); road.toggle('cleaning', n?.state === 'cleaning');
    road.toggle('soon', ring || n?.state === 'soon' || n?.state === 'now'); road.toggle('mad', awake);
    road.toggle('armed', !!a); road.toggle('rest', !!a && !a.ready && !a.ringing);
    if (this.gob.disabled === !!a) this.gob.disabled = !a;
    if (this.gob.getAttribute('aria-disabled') !== String(!a?.ready)) this.gob.setAttribute('aria-disabled', String(!a?.ready));
    const pressed = String(!!a?.on), key = a && a.rest > 0 ? formatClock(a.rest) : '';
    if (this.alarm.getAttribute('aria-pressed') !== pressed) this.alarm.setAttribute('aria-pressed', pressed);
    if (this.callKey.textContent !== key) this.callKey.textContent = key;
  }

  /** 고블린은 남은 시간만큼 다가와 있고, 검기에 맞으면 움찔했다가 당겨진 자리까지 뛴다. */
  private run(at: number, dt: number): void {
    // 새 주기에는 고블린이 거꾸로 한 바퀴 달리지 않게 한다.
    if (this.pos === null || at < this.pos - .05) this.pos = at;
    this.hurt += dt;
    const [x, y] = onRim(rimTurn(this.pos)), dx = x - SWORD[0], dy = y - SWORD[1], far = Math.hypot(dx, dy) || 1, turn = Math.atan2(dy, dx) - Math.PI;
    for (const w of [...this.waves]) {
      w.t += dt;
      const k = (w.t - SWING) / (HIT - SWING);
      if (k >= 1 && !w.hit) {
        w.hit = true; this.hurt = 0;
        this.pop.style.left = `${x - 22}px`; this.pop.style.top = `${y - 34}px`;
        restart(this.gob, 'struck');
        const note = add('b', 'note', this.road);
        note.textContent = tr('-{0} min', this.cfg.raidPull / 60);
        note.style.left = `${x - 14}px`; note.style.top = `${y - 26}px`;
        setTimeout(() => note.remove(), 800);
        this.cfg.onPull?.();
      }
      w.el.style.opacity = String(k < 0 ? 0 : Math.max(0, 1 - Math.max(0, k - 1) / 1.2));
      const go = Math.min(k, 1), past = Math.max(0, k - 1) * 14 / far;
      w.el.style.transform = `translate(${SWORD[0] - 19 + dx * (go + past)}px, ${SWORD[1] - 16.5 + dy * (go + past)}px) rotate(${turn}rad) scale(${.7 + .4 * go})`;
      if (k > 2.2) { w.el.remove(); this.waves.splice(this.waves.indexOf(w), 1); }
    }
    const dash = at - this.pos > .012;
    if (this.hurt > .12) this.pos += (at - this.pos) * (1 - Math.exp(-11 * dt));
    this.road.classList.toggle('dash', dash && this.hurt > .12);
    this.pop.classList.toggle('on', this.hurt < .22);
    const [gx, gy] = onRim(rimTurn(this.pos)), p = `${(gx - 24).toFixed(1)}px ${(gy - 16).toFixed(1)}px`;
    if (this.gob.style.translate !== p) this.gob.style.translate = p;
  }

  private clear(): void {
    for (const w of this.waves.splice(0)) w.el.remove();
    this.pos = null; this.hurt = 9; this.ready = false;
  }
}
