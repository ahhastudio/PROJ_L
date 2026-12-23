import * as THREE from 'three';
import type { CatSkin } from '../sim/cat-skins';
import type { CatModel } from './cat-model';
import { loadCat } from './yard-cat';
import type { HouseSkin } from '../options';
import { house } from './models';
import { YardRepairs } from './repairs';

/** 마당의 수리 상태와 분리된 전시용 집. 선택하거나 돌릴 때만 그린다. */
export class HousePreview {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(49, 1, .1, 100);
  private readonly renderer: THREE.WebGLRenderer;
  private cat?: CatModel;
  private pending?: Promise<void>;
  private frame = 0;
  private start = 0;
  private happy = 0;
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

  stop(): void {
    cancelAnimationFrame(this.frame);
    if (this.cat) this.cat.group.visible = false;
    this.repairs.cottage.visible = true;
    this.camera.lookAt(0, 2.6, 0);
  }

  async prepareCat(): Promise<void> {
    if (this.cat) return;
    this.pending ??= loadCat().then(cat => {
      this.cat = cat;
      cat.group.scale.setScalar(1.81);
      cat.group.visible = false;
      this.scene.add(cat.group);
    }).finally(() => { this.pending = undefined; });
    await this.pending;
  }

  showCat(skin: CatSkin): boolean {
    if (!this.cat) return false;
    this.stop();
    const cat = this.cat;
    this.repairs.cottage.visible = false;
    cat.setSkin(skin);
    cat.group.visible = true;
    cat.group.rotation.y = Math.atan2(this.camera.position.x, this.camera.position.z) + .18;
    this.start = performance.now();
    this.camera.lookAt(0, 3.35, 0);
    this.happy = 0;
    this.animate(this.start);
    return true;
  }

  pet(): void { this.happy = performance.now(); }

  private readonly animate = (now: number) => {
    const cat = this.cat!;
    const t = (now - this.start) / 1000;
    const since = this.happy ? (now - this.happy) / 1000 : Infinity;
    const hop = (u: number) => u < 0 || u > 1 ? 0 : 4 * u * (1 - u);
    cat.pose('sit', t, since < 1.14 ? 'glad' : 'play');
    cat.group.position.y = .42 * hop(t / .39) + .57 * hop(since / .38) + .18 * hop((since - .38) / .26);
    cat.group.rotation.z = since < 1.14 ? .082 * Math.sin(8 * since) * (1 - since / 1.14) : 0;
    this.renderer.render(this.scene, this.camera);
    this.frame = requestAnimationFrame(this.animate);
  };

  show(skin: HouseSkin): boolean {
    this.stop();
    if (!this.repairs.setSkin(skin)) return false;
    this.repairs.cottage.rotation.y = Math.PI / 2;
    this.rotate(0);
    return true;
  }

  rotate(delta: number): void {
    const model = this.cat?.group.visible ? this.cat.group : this.repairs.cottage;
    model.rotation.y += delta;
    this.renderer.render(this.scene, this.camera);
  }
}
