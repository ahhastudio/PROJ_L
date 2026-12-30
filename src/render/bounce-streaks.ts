// 튕긴 화살이 지나온 길에 잠깐 남는 초록 빛줄기.
import * as THREE from 'three';

const SECONDS = .35, MOST = 24;
const LAYERS: [number, number, number][] = [[.42, 0x1ff266, .6], [.15, 0xf2ffd9, .95]];

export class BounceStreaks {
  private readonly box = new THREE.BoxGeometry(1, 1, 1);
  private readonly live: { t: number; parts: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>[] }[] = [];
  private readonly spare: { t: number; parts: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>[] }[] = [];

  constructor(private readonly parent: THREE.Object3D) {}

  add(x0: number, y0: number, x1: number, y1: number): void {
    if (this.live.length >= MOST) return;
    const s = this.spare.pop() ?? { t: 0, parts: LAYERS.map(([, color]) => new THREE.Mesh(this.box, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }))) };
    s.t = 0;
    s.parts.forEach((m, i) => {
      const w = LAYERS[i][0];
      m.scale.set(w, w * .5, Math.max(.1, Math.hypot(x1 - x0, y1 - y0)));
      m.rotation.y = -Math.atan2(x1 - x0, y1 - y0);
      m.position.set((x0 + x1) / 2, 1.3, -(y0 + y1) / 2);
      this.parent.add(m);
    });
    this.live.push(s);
  }

  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const s = this.live[i], k = (s.t += dt) / SECONDS;
      s.parts.forEach((m, j) => { m.material.opacity = LAYERS[j][2] * Math.max(0, 1 - k); });
      if (k < 1) continue;
      for (const m of s.parts) m.removeFromParent();
      this.live.splice(i, 1);
      this.spare.push(s);
    }
  }
}
