// 만화풍 폭발: 삐죽한 별을 여러 색으로 겹치고 둘레로 빛줄기가 뻗는다. 늘 카메라를 본다.
import * as THREE from 'three';

const POP_SECONDS = .5;

/** 삐죽삐죽한 만화 폭발 별(반지름 1). */
export function spikyStar(points: number, inner: number, jag = .16): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i <= points * 2; i++) {
    const a = i / points * Math.PI, r = i % 2 ? inner : 1 - jag * ((i * 7) % 3) / 2;
    if (i) s.lineTo(Math.sin(a) * r, Math.cos(a) * r); else s.moveTo(Math.sin(a) * r, Math.cos(a) * r);
  }
  return s;
}

export const flat = (color: number, opacity = 1) =>
  new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });

export class ComicPop {
  readonly root = new THREE.Group();
  private readonly layers: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; size: number; delay: number }[] = [];
  private readonly rays: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private age = Infinity;
  private size = 1;

  /** colors: 바깥부터 네 겹의 색. rays: 빛줄기 색(차례로 돌려 쓴다). */
  constructor(colors: readonly [number, number, number, number], rays: readonly number[], private readonly seconds = POP_SECONDS) {
    const spikes = new THREE.ShapeGeometry(spikyStar(13, .62));
    const sizes = [1.1, 1, .8, .55], delays = [0, 0, .03, .06];
    colors.forEach((color, i) => {
      const mesh = new THREE.Mesh(spikes, flat(color));
      mesh.renderOrder = 20 + i;
      this.layers.push({ mesh, size: sizes[i], delay: delays[i] });
      this.root.add(mesh);
    });
    const ray = new THREE.PlaneGeometry(.12, 1);
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(ray, flat(rays[i % rays.length]));
      mesh.renderOrder = 19;
      mesh.rotation.z = -i / 16 * Math.PI * 2;
      this.rays.push(mesh);
      this.root.add(mesh);
    }
    this.root.visible = false;
  }

  /** 부모 좌표의 at에서 반지름 size로 터진다. */
  burst(at: THREE.Vector3, size: number, camera: THREE.Camera): void {
    this.root.position.copy(at);
    this.size = size;
    this.age = 0;
    this.root.visible = true;
    this.update(0, camera);
  }

  update(dt: number, camera: THREE.Camera): void {
    if (!this.root.visible) return;
    this.age += dt;
    const t = this.age / this.seconds;
    if (t >= 1) { this.root.visible = false; return; }
    this.root.quaternion.copy(camera.quaternion);
    for (const { mesh, size, delay } of this.layers) {
      const k = Math.max(0, (this.age - delay) / (this.seconds - delay));
      // 순식간에 커졌다가(0.08초) 안에서부터 사라진다
      const grow = Math.min(1, k * 6);
      mesh.scale.setScalar(Math.max(.001, this.size * size * (.35 + .65 * grow) * (1 + k * .25)));
      mesh.material.opacity = 1 - THREE.MathUtils.smoothstep(k, .35, .85);
    }
    this.rays.forEach((ray, i) => {
      const out = 1 - (1 - t) ** 3, len = (1 - t) * (i % 2 ? .9 : 1.5) * this.size;
      const r = this.size * (.7 + out * (i % 2 ? 1.5 : 2)), a = i / 16 * Math.PI * 2;
      ray.position.set(Math.sin(a) * r, Math.cos(a) * r, 0);
      ray.scale.set(this.size * (1 - t * .6), Math.max(.001, len), 1);
      ray.material.opacity = 1 - t * t;
    });
  }

  clear(): void { this.root.visible = false; }
}
