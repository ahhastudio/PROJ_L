// 습격 배치 중 끌고 있는 영웅·물건의 사거리 원. 놓을 수 있으면 밝은 초록, 없으면 붉은색.
import * as THREE from 'three';
import type { Stage } from './scene';

export class PlaceRing {
  private readonly root = new THREE.Group();
  private readonly edge = new THREE.MeshBasicMaterial({ color: 0x8dff7a, transparent: true, opacity: .9, depthWrite: false, fog: false });
  private readonly fill = new THREE.MeshBasicMaterial({ color: 0x8dff7a, transparent: true, opacity: .14, depthWrite: false, fog: false });
  private readonly dot = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .95, depthWrite: false, fog: false });

  constructor(stage: Stage) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(.97, 1, 96).rotateX(-Math.PI / 2), this.edge);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2), this.fill);
    const foot = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.6, 32).rotateX(-Math.PI / 2), this.dot);
    for (const m of [ring, disc, foot]) m.renderOrder = 5;
    ring.name = 'range';
    disc.name = 'range';
    this.root.add(disc, ring, foot);
    this.root.visible = false;
    stage.origin.add(this.root);
  }

  /** (x, y)를 가운데로 반지름 radius(m)의 원을 보인다. */
  show(x: number, y: number, radius: number, ok: boolean): void {
    this.root.visible = true;
    this.root.position.set(x, .12, -y);
    for (const c of this.root.children) if (c.name === 'range') c.scale.setScalar(radius);
    const color = ok ? 0x8dff7a : 0xff5a4e;
    this.edge.color.setHex(color);
    this.fill.color.setHex(color);
  }

  hide(): void { this.root.visible = false; }
}
