import * as THREE from 'three';
import type { Visitor } from '../sim/yard-visitors';
import type { Stage } from './scene';
import { emoteLabel } from './toon-fx';

function label(sleep: boolean): THREE.SpriteMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  emoteLabel(canvas.getContext('2d')!, sleep);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map, depthWrite: false, toneMapped: false });
}

/** 가까운 배우만. 카메라를 따라 돌고 지형 뒤에서는 가려진다. */
export class VisitorEmotes {
  private readonly pool: THREE.Sprite[] = [];
  private nap?: THREE.SpriteMaterial;
  private shock?: THREE.SpriteMaterial;
  private count = 0;
  private readonly directions: number[] = [];

  constructor(private readonly stage: Stage) {}

  clear(): void {
    for (let i = 0; i < this.count; i++) this.pool[i].visible = false;
    this.count = 0;
  }

  /** 잠든 고양이 위로 피어오르는 Z 하나(sim 좌표, 높이 h) */
  sleepy(wx: number, wy: number, h: number, size: number): void {
    if (typeof document === 'undefined' || size <= .01) return;
    const material = this.nap ??= label(true);
    let sprite = this.pool[this.count];
    if (!sprite) { sprite = new THREE.Sprite(material); this.pool.push(sprite); this.stage.origin.add(sprite); }
    this.directions[this.count++] = Infinity;
    sprite.material = material;
    sprite.visible = true;
    sprite.scale.setScalar(size);
    this.stage.place(sprite, wx, wy, h);
  }

  /** wx, wy: 선 자리, far: 이 거리(m)까지 보인다, tall: 머리 위 높이(m), large: 크기 배율 */
  show(v: Pick<Visitor, 'pose' | 'phase' | 'alertTime' | 'hop'>, wx: number, wy: number, distance: number, far = 31, tall = 1.94, large = 1): void {
    if (this.count >= 12 || distance > far || typeof document === 'undefined') return;
    const sleep = v.pose === 'sleep';
    if (!sleep && v.pose !== 'startle') return;
    const dir = Math.atan2(wx - this.stage.focusX, wy - this.stage.focusY);
    for (let i = 0; i < this.count; i++) {
      if (Math.cos(dir - this.directions[i]) > .995) return;
    }
    this.directions[this.count] = dir;
    const material = sleep ? (this.nap ??= label(true)) : (this.shock ??= label(false));
    let sprite = this.pool[this.count++];
    if (!sprite) {
      sprite = new THREE.Sprite(material);
      this.pool.push(sprite);
      this.stage.origin.add(sprite);
    }
    sprite.material = material;
    sprite.visible = true;
    const wave = Math.sin(v.phase * 3);
    const size = sleep ? .94 + wave * .06 : 1 + .36 * Math.sin(Math.min(1, v.alertTime * 5) * Math.PI);
    sprite.scale.setScalar(size * large);
    this.stage.place(sprite, wx, wy, sleep ? tall * .58 + .12 * wave : tall + v.hop);
  }
}
