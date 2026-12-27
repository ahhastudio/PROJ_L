// 탑뷰 배치: 포탑과 동료를 왼쪽 단추로 끌어 옮기고, 선풍기는 오른쪽 단추로 끌어 돌리고, 세워 둔 동료는 오른쪽 단추로 풀어 준다.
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
const NAMES: Record<string, string> = { pillow: 'Pillow Cannon', clock: 'Alarm Clock', fan: 'Fan', sprinkler: 'Sprinkler' };
interface Thing { key: string; x: number; y: number }

export class YardPlace {
  /** 지금 옮길 수 있는 동료와 그 자리(게임이 매 프레임 준다) */
  mates: readonly { cls: ClassId; wx: number; wy: number }[] = [];
  private readonly tip: HTMLElement;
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
    parent.appendChild(this.tip);
  }

  /** 커서가 가리키는 땅(세계 좌표) */
  ground(): { x: number; y: number } | null { return this.at; }
  drop(): void { this.drag = this.turn = null; this.wasDown = false; this.tip.classList.remove('on'); }

  private things(): Thing[] {
    return [...this.gear.turrets.map((t) => ({ key: t.key, x: t.x, y: t.y })), ...this.mates.map((m) => ({ key: m.cls, x: m.wx, y: m.wy }))];
  }

  /** 한 프레임. 배치가 단추를 받았으면 true(쏘거나 모으지 않는다) */
  frame(cursor: { x: number; y: number } | null, rig: CameraRig, s: InputState, on: boolean): boolean {
    this.at = null;
    if (!cursor) { this.tip.classList.remove('on'); return false; }
    const cam = this.camera, w = window.innerWidth, h = window.innerHeight;
    this.ray.set(cursor.x / w * 2 - 1, 1 - cursor.y / h * 2, .5).unproject(cam).sub(cam.position).normalize();
    const k = this.ray.y < -.02 ? -cam.position.y / this.ray.y : 0;
    this.at = { x: cam.position.x + this.ray.x * k + rig.focusX, y: rig.focusY - cam.position.z - this.ray.z * k };
    if (!on) { this.drop(); return false; }
    let hover: Thing | null = null, near = REACH;
    if (!this.drag && !this.turn) for (const t of this.things()) {
      this.v.set(t.x - rig.focusX, .8, rig.focusY - t.y).project(cam);
      const d = Math.hypot((this.v.x * .5 + .5) * w - cursor.x, (.5 - this.v.y * .5) * h - cursor.y);
      if (d < near) { near = d; hover = t; }
    }
    if (hover && s.shootPressed) { this.drag = hover.key; this.grip = { x: hover.x - this.at.x, y: hover.y - this.at.y }; }
    else if (hover && s.charging && !this.wasDown) {
      if (hover.key.startsWith('fan')) this.turn = hover.key;
      else if (this.gear.posts.has(hover.key as ClassId)) { this.gear.release(hover.key); this.audio.play('wood', .3, 1.4); this.done(); this.turn = ''; }
    }
    this.wasDown = s.charging;
    const held = this.drag ?? this.turn, active = held !== null;
    if (this.drag) {
      this.gear.place(this.drag, this.at.x + this.grip.x, this.at.y + this.grip.y);
      if (!s.shooting) { this.drag = null; this.audio.play('wood', .4, 1.15); this.done(); }
    } else if (this.turn !== null) {
      const t = this.gear.turrets.find((g) => g.key === this.turn);
      if (t) this.gear.turn(t.key, Math.atan2(this.at.x - t.x, this.at.y - t.y));
      if (!s.charging) { this.turn = null; this.done(); }
    }
    const key = held || hover?.key;
    this.tip.classList.toggle('on', !!key || !this.gear.everPlaced);
    if (key) {
      const name = NAMES[key.split(':')[0]] ?? CLASS_LABEL[key as ClassId];
      const more = key.startsWith('fan') ? tr('Right-drag to turn') : this.gear.posts.has(key as ClassId) ? tr('Right-click to let go') : tr('Drag to move');
      this.tip.textContent = `${tr(name)} · ${more}`;
      this.tip.style.left = `${cursor.x}px`;
      this.tip.style.top = `${cursor.y - 40}px`;
    } else {
      this.tip.textContent = tr('Drag turrets and heroes to place them');
      this.tip.style.left = '50%';
      this.tip.style.top = '18%';
    }
    return active;
  }
}
