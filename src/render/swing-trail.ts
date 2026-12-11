// 무기가 지나간 자리에 남는 빛 띠.
import * as THREE from 'three';

const N = 16;
/** 띠가 사라지는 시간(초). */
const LIFE = 0.2;

export class SwingTrail {
  readonly mesh: THREE.Mesh;
  private readonly pts: { a: THREE.Vector3; b: THREE.Vector3; t: number }[] = [];
  private readonly pos = new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3);
  private readonly col = new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3);
  private readonly color: THREE.Color;

  constructor(color: THREE.ColorRepresentation) {
    this.color = new THREE.Color(color);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos);
    g.setAttribute('color', this.col);
    const idx: number[] = [];
    for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** 무기의 끝과 자루 쪽 자리(부모 좌표). */
  push(tip: THREE.Vector3, grip: THREE.Vector3): void {
    const p = this.pts.length >= N ? this.pts.pop()! : { a: new THREE.Vector3(), b: new THREE.Vector3(), t: 0 };
    p.a.copy(tip);
    p.b.copy(grip).lerp(tip, 0.35);
    p.t = 0;
    this.pts.unshift(p);
  }

  update(dt: number): void {
    for (const p of this.pts) p.t += dt;
    while (this.pts.length && this.pts[this.pts.length - 1].t > LIFE) this.pts.pop();
    const n = this.pts.length;
    this.mesh.visible = n > 1;
    if (n < 2) return;
    for (let i = 0; i < N; i++) {
      const p = this.pts[Math.min(i, n - 1)], k = Math.max(0, 1 - p.t / LIFE) ** 1.5;
      this.pos.setXYZ(i * 2, p.a.x, p.a.y, p.a.z);
      this.pos.setXYZ(i * 2 + 1, p.b.x, p.b.y, p.b.z);
      this.col.setXYZ(i * 2, (this.color.r * 0.7 + 0.12) * k, (this.color.g * 0.7 + 0.12) * k, (this.color.b * 0.7 + 0.12) * k);
      this.col.setXYZ(i * 2 + 1, this.color.r * k * 0.12, this.color.g * k * 0.12, this.color.b * k * 0.12);
    }
    this.pos.needsUpdate = this.col.needsUpdate = true;
  }
}
