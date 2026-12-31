// 탑뷰 배치: 아래 줄의 칸이나 마당의 포탑과 동료를 끌어 옮기거나, 골라서 땅을 누른다. 손잡이나 오른쪽 단추, Q·E로 돌린다.
// 세워 둔 동료는 우클릭하거나 칸에 도로 놓으면 풀려난다.
// 빈 땅을 누르면 여느 때처럼 쏜다.
import * as THREE from 'three';
import type { GameAudio } from './audio/mixer';
import { tr } from './i18n';
import type { CameraRig } from './render/camera';
import type { YardTurrets } from './sim/yard-turrets';
import type { InputState } from './input';
import type { ClassId } from './sim/types';
import { CLASS_LABEL } from './ui/hud';

const REACH = 26;
/** 방향 손잡이의 반지름과 물건에서 떨어진 거리(px) */
const GRIP = 13, HANDLE_NEAR = 40, HANDLE_FAR = 74;
const NAMES: Record<string, string> = { pillow: 'Pillow Cannon', clock: 'Alarm Clock', fan: 'Fan', sprinkler: 'Sprinkler', sofa: 'Sofa Barricade' };
interface Thing { key: string; x: number; y: number }

export class YardPlace {
  /** 지금 옮길 수 있는 동료와 그 자리(게임이 매 프레임 준다) */
  mates: readonly { cls: ClassId; wx: number; wy: number }[] = [];
  private readonly tip: HTMLElement;
  private readonly pause = document.createElement('div');
  private readonly arrow = document.createElement('div');
  private readonly handle = document.createElement('div');
  /** 아래 줄의 끌 수 있는 칸(HUD가 준다) */
  pads: ReadonlyMap<string, HTMLElement> = new Map();
  private moved = false;
  /** 왼쪽 단추로 손잡이를 잡았다 */
  private byLeft = false;
  /** 고른 것: 다음에 누르는 땅에 놓는다 */
  private pick: string | null = null;
  /** 마지막으로 다룬 것: 손잡이가 남고 Q·E가 돌린다 */
  private last: string | null = null;
  private over: string | null = null;
  private onPads = false;
  private swallow = false;
  private from = { x: 0, y: 0 };
  private home: ReturnType<YardTurrets['save']> = undefined;
  private drag: string | null = null;
  private turn: string | null = null;
  private grip = { x: 0, y: 0 };
  private at: { x: number; y: number } | null = null;
  private wasDown = false;
  private readonly ray = new THREE.Vector3();
  private readonly v = new THREE.Vector3();

  constructor(parent: HTMLElement, private readonly gear: YardTurrets, private readonly camera: THREE.PerspectiveCamera,
    private readonly audio: Pick<GameAudio, 'play'>, private readonly done: () => void) {
    this.tip = document.createElement('div');
    this.tip.className = 'yard-place';
    this.arrow.className = 'yard-facing';
    this.arrow.hidden = true;
    this.handle.className = 'yard-handle';
    this.handle.textContent = '↻';
    this.handle.hidden = true;
    this.pause.className = 'yard-place yard-pause';
    parent.append(this.tip, this.pause, this.arrow, this.handle);
  }

  /** 포탑이나 동료를 들고 있다 */
  get held(): boolean { return this.holding !== null; }
  get holding(): string | null { return this.drag ?? this.turn ?? this.pick; }
  get hovered(): string | null { return this.over; }
  /** 닿는 범위를 땅에 깔 때인가 */
  get ranging(): boolean { return this.holding !== null || this.over !== null || this.last !== null || this.onPads; }
  /** 탑뷰에서 게임이 멈춰 있다는 안내 */
  halted(on: boolean): void {
    this.pause.classList.toggle('on', on);
    if (on) this.pause.textContent = tr(this.held ? 'Paused while you set up' : 'Paused · Shoot or walk to go on');
  }

  /** 커서가 가리키는 땅(세계 좌표) */
  ground(): { x: number; y: number } | null { return this.at; }
  drop(): void {
    this.drag = this.turn = this.pick = this.last = this.over = null;
    this.wasDown = this.onPads = this.swallow = false;
    this.tip.classList.remove('on');
    this.arrow.hidden = this.handle.hidden = true;
  }

  private direction(key: string) {
    return this.gear.posts.get(key as ClassId) ?? this.gear.turrets.find(t => t.key === key && (t.item === 'fan' || t.item === 'pillow' || t.item === 'sofa'));
  }

  things(): Thing[] {
    return [...this.gear.turrets.map((t) => ({ key: t.key, x: t.x, y: t.y })), ...this.mates.map((m) => ({ key: m.cls, x: m.wx, y: m.wy }))];
  }

  /** 아래 줄의 칸 가운데 커서가 올라간 것. 칸 사이 틈이면 '' , 줄 밖이면 null */
  private padUnder(c: { x: number; y: number }): string | null {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const [key, box] of this.pads) {
      const q = box.getBoundingClientRect();
      if (c.x >= q.left && c.x <= q.right && c.y >= q.top && c.y <= q.bottom) return key;
      l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom);
    }
    return c.x >= l - 6 && c.x <= r + 6 && c.y >= t - 6 && c.y <= b + 6 ? '' : null;
  }
  private handleAt(rig: CameraRig, key: string): { x: number; y: number } | null {
    const t = this.direction(key);
    if (!t) return null;
    const a = this.screen(rig, t.x, t.y), b = this.screen(rig, t.x + Math.sin(t.facing) * 5, t.y + Math.cos(t.facing) * 5);
    const l = Math.max(.01, Math.hypot(b.x - a.x, b.y - a.y)), k = Math.min(HANDLE_FAR, Math.max(HANDLE_NEAR, l)) / l;
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  }
  private screen(rig: CameraRig, x: number, y: number, h = .1): { x: number; y: number } {
    this.v.set(x - rig.focusX, h, rig.focusY - y).project(this.camera);
    return { x: (this.v.x * .5 + .5) * window.innerWidth, y: (.5 - this.v.y * .5) * window.innerHeight };
  }
  /** Q·E로 한 칸(15도) 돌린다. 돌릴 것이 없으면 false */
  spin(way: number): boolean {
    const key = this.pick ?? this.last ?? this.over, t = key && this.direction(key);
    if (!key || !t) return false;
    this.gear.turn(key, t.facing + way * Math.PI / 12);
    this.last = key;
    this.done();
    return true;
  }
  private put(key: string, x: number, y: number): void {
    this.gear.place(key, x, y);
    this.last = key;
    this.audio.play('wood', .4, 1.15);
    this.done();
  }
  private free(key: string): void {
    if (!this.gear.posts.has(key as ClassId)) return;
    this.gear.release(key);
    this.audio.play('wood', .3, 1.4);
    this.done();
  }

  /** 한 프레임. 배치가 단추를 받았으면 true(쏘거나 모으지 않는다) */
  frame(cursor: { x: number; y: number } | null, rig: CameraRig, s: InputState, on: boolean): boolean {
    this.at = null;
    this.arrow.hidden = this.handle.hidden = true;
    if (!cursor) { this.tip.classList.remove('on'); return false; }
    const cam = this.camera, w = window.innerWidth, h = window.innerHeight;
    this.ray.set(cursor.x / w * 2 - 1, 1 - cursor.y / h * 2, .5).unproject(cam).sub(cam.position).normalize();
    const k = this.ray.y < -.02 ? -cam.position.y / this.ray.y : 0;
    this.at = { x: cam.position.x + this.ray.x * k + rig.focusX, y: rig.focusY - cam.position.z - this.ray.z * k };
    if (!on) { this.drop(); return false; }
    const things = this.things(), pad = this.padUnder(cursor);
    this.onPads = pad !== null;
    if ([this.drag, this.turn, this.pick, this.last].some((key) => key && !things.some((t) => t.key === key))) this.drop();
    let hover: Thing | null = null, near = REACH;
    if (!this.drag && !this.turn) {
      if (pad !== null) hover = things.find((t) => t.key === pad) ?? null;
      else for (const t of things) {
        const p = this.screen(rig, t.x, t.y, .8), d = Math.hypot(p.x - cursor.x, p.y - cursor.y);
        if (d < near) { near = d; hover = t; }
      }
    }
    this.over = hover?.key ?? null;
    const gripped = this.pick ?? this.last, knob = gripped && pad === null && !this.drag && !this.turn ? this.handleAt(rig, gripped) : null;
    const onKnob = !!knob && Math.hypot(knob.x - cursor.x, knob.y - cursor.y) < GRIP + 4;
    let took = false;
    if (s.shootPressed && !this.drag && !this.turn) {
      this.from = { ...cursor };
      this.moved = false;
      if (onKnob) { this.turn = this.last = gripped; this.pick = null; this.moved = this.byLeft = true; }
      // 고른 것을 놓는 중이면 곁에 다른 것이 있어도 그 자리에 놓는다
      else if (this.pick && pad === null && hover?.key !== this.pick) { this.put(this.pick, this.at.x, this.at.y); this.pick = null; took = true; }
      else if (hover) {
        this.drag = hover.key;
        this.home = this.gear.save(hover.key);
        this.grip = pad !== null ? { x: 0, y: 0 } : { x: hover.x - this.at.x, y: hover.y - this.at.y };
      }
      else if (pad === null) this.last = null;
    } else if (s.charging && !this.wasDown && !this.drag && !this.turn) {
      this.from = { ...cursor };
      this.moved = this.byLeft = false;
      if (this.pick) { this.pick = null; took = true; }
      else if (hover && this.direction(hover.key)) this.turn = this.last = hover.key;
    }
    if (took) this.swallow = true;
    this.wasDown = s.charging;
    if (Math.hypot(cursor.x - this.from.x, cursor.y - this.from.y) > 6) this.moved = true;
    const active = this.drag !== null || this.turn !== null || this.swallow || (pad !== null && (!!s.shooting || !!s.shootPressed || s.charging));
    if (this.drag) {
      const key = this.drag;
      if (this.moved && pad === null) this.gear.place(key, this.at.x + this.grip.x, this.at.y + this.grip.y);
      if (!s.shooting) {
        this.drag = null;
        this.last = key;
        // 거의 안 움직였으면 고른 것이다: 다음에 누르는 땅에 놓는다
        if (!this.moved) { this.pick = this.pick === key ? null : key; this.audio.play('wood', .25, 1.4); }
        else {
          this.pick = null;
          // 칸에 도로 놓으면 동료는 풀려나고 포탑은 제자리로 간다
          if (pad !== null) { if (this.gear.posts.has(key as ClassId)) this.free(key); else this.gear.restore(key, this.home); }
          else { this.audio.play('wood', .4, 1.15); this.done(); }
        }
      }
    } else if (this.turn !== null) {
      const t = this.direction(this.turn);
      if (t && this.moved && Math.hypot(this.at.x - t.x, this.at.y - t.y) > .5) this.gear.turn(this.turn, Math.atan2(this.at.x - t.x, this.at.y - t.y));
      if (this.byLeft ? !s.shooting : !s.charging) {
        if (!this.byLeft && !this.moved && this.gear.posts.has(this.turn as ClassId)) this.free(this.turn);
        else this.done();
        this.turn = null;
      }
    }
    if (this.swallow && !s.shooting && !s.charging) this.swallow = false;
    const key = this.drag ?? this.turn ?? this.pick ?? hover?.key;
    this.tip.classList.toggle('on', !!key || !this.gear.everPlaced);
    if (key) {
      const name = NAMES[key.split(':')[0]] ?? CLASS_LABEL[key as ClassId];
      const t = this.direction(key);
      if (t && this.pick !== key) {
        const p = this.screen(rig, t.x, t.y, .2), q = this.screen(rig, t.x + Math.sin(t.facing), t.y + Math.cos(t.facing), .2);
        this.arrow.hidden = false;
        this.arrow.style.left = `${p.x}px`;
        this.arrow.style.top = `${p.y}px`;
        this.arrow.style.transform = `rotate(${Math.atan2(q.y - p.y, q.x - p.x)}rad)`;
      }
      const more = this.pick === key ? tr('Click the ground to place it') : !t ? tr('Drag to move') : this.gear.posts.has(key as ClassId)
        ? tr('Right-drag to turn') + ' · ' + tr('Right-click to let go') : tr('Right-drag to turn');
      this.tip.textContent = `${tr(name)} · ${more}`;
      this.tip.style.left = `${cursor.x}px`;
      this.tip.style.top = `${cursor.y - 40}px`;
    } else {
      this.tip.textContent = tr('Drag turrets and heroes to place them');
      this.tip.style.left = '50%';
      this.tip.style.top = '18%';
    }
    const turned = this.drag ? null : this.turn ?? this.pick ?? this.last, spot = turned && this.handleAt(rig, turned);
    if (spot) {
      this.handle.hidden = false;
      this.handle.classList.toggle('lit', this.turn !== null || onKnob);
      this.handle.style.left = `${spot.x}px`;
      this.handle.style.top = `${spot.y}px`;
    }
    return active;
  }
}
