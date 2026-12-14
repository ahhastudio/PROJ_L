import * as THREE from 'three';
import type { Visitor } from '../sim/yard-visitors';
import type { Stage } from './scene';

function label(sleep: boolean): THREE.SpriteMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.strokeStyle = '#231c35';
  c.fillStyle = sleep ? '#e1faff' : '#ffda47';
  const letters = sleep ? [[22, 91, 31], [55, 68, 44], [94, 34, 57]] : [[64, 68, 110]];
  for (const [x, y, size] of letters) {
    c.font = 'italic 900 ' + size + 'px sans-serif';
    c.lineWidth = size * .18;
    c.strokeText(sleep ? 'Z' : '!', x, y);
    c.fillText(sleep ? 'Z' : '!', x, y);
  }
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

  show(v: Visitor, distance: number): void {
    if (this.count >= 12 || distance > 31 || typeof document === 'undefined') return;
    const sleep = v.pose === 'sleep';
    if (!sleep && v.pose !== 'startle') return;
    const dir = Math.atan2(v.monster.wx - this.stage.focusX, v.monster.wy - this.stage.focusY);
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
    sprite.scale.setScalar(size);
    this.stage.place(sprite, v.monster.wx, v.monster.wy, sleep ? 1.12 + .12 * wave : 1.94 + v.hop);
  }
}
