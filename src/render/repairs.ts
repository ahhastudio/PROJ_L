import { DETAILED } from './art-direction';
// 집의 각 단계는 같은 문 위치와 외곽선 스텐실을 쓴다. 잔해는 마당 원점 기준이다.
import * as THREE from 'three';
import { bakedProp } from './prop-assets';
import { addOutline, toonMaterial } from './toon';

const debris = [
  ['yardSpill', 0.31, 1.4],
  ['yardRubble', 0.66, 0.74],
  ['yardMud', 0.83, 0.12],
  ['yardLeaves', 1, 0.32],
] as const;

function model(name: string, isHouse = false): THREE.Mesh | null {
  const geo = bakedProp(name);
  if (!geo) return null;
  const mesh = new THREE.Mesh(geo, toonMaterial(0xffffff, { vertexColors: true }));
  mesh.name = name;
  if (DETAILED && isHouse) mesh.material.defines!.INK_COTTAGE = 1;
  if (isHouse) addOutline(mesh, 0.05, 'house');
  else if (name !== 'yardMud') addOutline(mesh, 0.018);
  return mesh;
}

function sparkles(): THREE.InstancedMesh {
  const star = new THREE.Shape();
  for (let i = 0; i < 8; i++) {
    const a = Math.PI * i / 4, r = i % 2 ? 0.32 : 1;
    const x = Math.cos(a) * r, y = Math.sin(a) * r * 1.28;
    if (i) star.lineTo(x, y); else star.moveTo(x, y);
  }
  const mesh = new THREE.InstancedMesh(new THREE.ShapeGeometry(star),
    new THREE.MeshBasicMaterial({ color: 0xfff1a0, side: THREE.DoubleSide }), 18);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

export class YardRepairs {
  readonly cottage = new THREE.Group();
  readonly ground = new THREE.Group();
  private readonly wreck = model('houseWreck', true);
  private readonly patch = model('housePatch', true);
  private readonly piles = debris.map(([name, until, height]) => ({ mesh: model(name), until, height }));
  private readonly stars = sparkles();
  private readonly point = new THREE.Object3D();
  private progress = 1;
  private shine = 0;

  constructor(private readonly intact: THREE.Group) {
    this.cottage.add(intact);
    for (const part of [this.wreck, this.patch]) if (part) this.cottage.add(part);
    for (const { mesh } of this.piles) if (mesh) this.ground.add(mesh);
    this.ground.add(this.stars);
    this.update(0, 1, 0);
  }

  update(remaining: number, duration: number, dt: number): void {
    const p = remaining > 0 ? Math.max(0, 1 - remaining / Math.max(remaining, duration)) : 1;
    if (p === 1 && this.progress === 1 && !this.ground.visible) return;
    const finished = this.progress < 1 && p === 1;
    if (finished || (this.progress < 0.46 && p >= 0.46)) this.shine = 0.85;
    if (p < this.progress) this.shine = 0;
    this.progress = p;
    const current = p < 0.46 ? this.wreck : p < 1 ? this.patch : this.intact;
    this.intact.visible = !current || current === this.intact;
    if (this.wreck) this.wreck.visible = current === this.wreck;
    if (this.patch) this.patch.visible = current === this.patch;
    this.shine = Math.max(0, this.shine - dt);
    this.ground.visible = p < 1 || this.shine > 0;
    for (const { mesh, until, height } of this.piles) {
      if (!mesh) continue;
      mesh.visible = p < until;
      mesh.position.y = -height * THREE.MathUtils.smoothstep(p, until - 0.035, until);
    }
    this.stars.visible = this.shine > 0;
    if (!this.stars.visible) return;
    const t = 1 - this.shine / 0.85;
    for (let i = 0; i < this.stars.count; i++) {
      const a = 2.4 * i, k = Math.max(0, Math.min(1, t * 1.4 - (i % 5) * 0.1));
      const r = 3.4 + k * 0.8;
      this.point.position.set(r * Math.sin(a), 1.6 + i % 6 + k, r * Math.cos(a));
      this.point.rotation.set(0, a, 0.8 * k);
      this.point.scale.setScalar((0.15 + 0.06 * (i % 3)) * Math.sin(k * Math.PI));
      this.point.updateMatrix();
      this.stars.setMatrixAt(i, this.point.matrix);
    }
    this.stars.instanceMatrix.needsUpdate = true;
  }
}
