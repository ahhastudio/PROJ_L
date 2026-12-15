// 습격 배치 중 끌고 있는 영웅·물건의 발밑 원과 사거리 원. 놓을 수 있으면 밝은 초록, 없으면 붉은색.
import * as THREE from 'three';
import type { Stage } from './scene';

export class PlaceRing {
  private readonly root = new THREE.Group();
  private readonly edge = new THREE.MeshBasicMaterial({ color: 0x8dff7a, transparent: true, opacity: .9, depthWrite: false, fog: false });
  private readonly fill = new THREE.MeshBasicMaterial({ color: 0x8dff7a, transparent: true, opacity: .06, depthWrite: false, fog: false });
  private readonly dot = new THREE.MeshBasicMaterial({ color: 0x8dff7a, transparent: true, opacity: .55, depthWrite: false, fog: false });

  constructor(stage: Stage) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(.97, 1, 96).rotateX(-Math.PI / 2), this.edge);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2), this.fill);
    const foot = new THREE.Mesh(new THREE.CircleGeometry(2.2, 32).rotateX(-Math.PI / 2), this.dot);
    const edge = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.9, 32).rotateX(-Math.PI / 2), this.edge);
    for (const m of [ring, disc, foot, edge]) m.renderOrder = 5;
    ring.name = 'range';
    disc.name = 'range';
    this.root.add(disc, ring, foot, edge);
    this.root.visible = false;
    stage.origin.add(this.root);
    // 놓을 수 있는 구역(집 둘레 placeRange)
    const zone = new THREE.Mesh(new THREE.RingGeometry(.985, 1, 128).rotateX(-Math.PI / 2), this.zoneMat);
    const zoneFill = new THREE.Mesh(new THREE.CircleGeometry(1, 128).rotateX(-Math.PI / 2), this.zoneFill);
    zone.renderOrder = zoneFill.renderOrder = 4;
    this.zone.add(zoneFill, zone);
    this.zone.position.y = .1;
    this.zone.visible = false;
    stage.origin.add(this.zone);
  }

  private readonly zone = new THREE.Group();
  private readonly zoneMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .7, depthWrite: false, fog: false });
  private readonly zoneFill = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .07, depthWrite: false, fog: false });

  /** 놓을 수 있는 구역을 보인다(집 가운데, 반지름 m) */
  showZone(radius: number): void {
    this.zone.visible = true;
    this.zone.scale.setScalar(radius);
  }

  /** (x, y)를 가운데로 반지름 radius(m)의 원을 보인다. */
  show(x: number, y: number, radius: number, ok: boolean): void {
    this.root.visible = true;
    this.root.position.set(x, .12, -y);
    for (const c of this.root.children) if (c.name === 'range') c.scale.setScalar(radius);
    const color = ok ? 0x8dff7a : 0xff5a4e;
    this.edge.color.setHex(color);
    this.fill.color.setHex(color);
    this.dot.color.setHex(color);
  }

  hide(): void { this.root.visible = this.zone.visible = false; }
}
