import * as THREE from 'three';
import type { HouseSkin } from '../options';
import { house } from './models';
import { YardRepairs } from './repairs';

/** 마당의 수리 상태와 분리된 전시용 집. 선택하거나 돌릴 때만 그린다. */
export class HousePreview {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(49, 1, .1, 100);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly repairs = new YardRepairs(house());

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, stencil: true });
    this.renderer.setSize(640, 640, false);
    this.camera.position.set(-6.1, 6.6, -12.4);
    this.camera.lookAt(0, 2.6, 0);
    const sun = new THREE.DirectionalLight(0xffedcf, 2.15);
    sun.position.set(-5, 9, -6);
    this.repairs.cottage.scale.setScalar(.9);
    this.scene.add(new THREE.HemisphereLight(0xfff9ed, 0xffcfaa, 1.75), sun, this.repairs.cottage);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(5.3, 5, .46, 48),
      new THREE.MeshStandardMaterial({ color: 0x985331 }));
    base.position.y = -.37;
    const lawn = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.32, .22, 48),
      new THREE.MeshStandardMaterial({ color: 0x99c955 }));
    lawn.position.y = -.12;
    const shade = new THREE.Mesh(new THREE.CircleGeometry(4.4, 48), new THREE.MeshBasicMaterial({ color: 0x76983e }));
    shade.rotation.x = -Math.PI / 2;
    this.scene.add(base, lawn, shade);
  }

  show(skin: HouseSkin): boolean {
    if (!this.repairs.setSkin(skin)) return false;
    this.repairs.cottage.rotation.y = Math.PI / 2;
    this.rotate(0);
    return true;
  }

  rotate(delta: number): void {
    this.repairs.cottage.rotation.y += delta;
    this.renderer.render(this.scene, this.camera);
  }
}
