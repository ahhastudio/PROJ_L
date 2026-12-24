// 걷는 몸에 넣은 뼈대: 배, 가슴, 엉덩이와 다리 넷(위, 아래). 모형 파일에는 뼈가 하나뿐이라 가중치는 여기서 자리로 정한다.
import * as THREE from 'three';
import type { Body } from './cat-gait';

const { lerp, smoothstep } = THREE.MathUtils;
type V3 = [number, number, number];
const BELLY: V3 = [0, 1.15, -.1], CHEST: V3 = [0, 1.2, .35], HIPS: V3 = [0, 1.2, -.55], NECK: V3 = [0, 1.45, .95];
/** 다리가 몸에 붙은 자리. 앞 왼쪽·오른쪽, 뒤 왼쪽·오른쪽 */
const LEGS: V3[] = [[.584, 1.0, .85], [-.584, 1.0, .85], [.654, 1.0, -1.14], [-.654, 1.0, -1.14]];
const KNEE = .56, PAW = .20;
const LYING = .43;

/** 뼈 번호: 0 배, 1 가슴, 2 엉덩이, 3+2i 다리 위, 4+2i 다리 아래 */
export function weigh(g: THREE.BufferGeometry): void {
  if (g.userData.legs) return;
  const p = g.getAttribute('position'), index = new Uint16Array(p.count * 4), weight = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = (z < -.15 ? 2 : 0) + (x < 0 ? 1 : 0), [lx, , lz] = LEGS[n];
    const near = Math.max(1 - smoothstep(Math.hypot(x - lx, z - lz), .36, .74), 1 - smoothstep(y, .28, .38));
    const leg = near * (1 - smoothstep(y, .66, 1.18)), low = leg * (1 - smoothstep(y, .38, .74));
    const rest = 1 - leg, end = z > -.1 ? smoothstep(z, -.1, .72) : 1 - smoothstep(z, -1.0, -.1);
    index.set([0, z > -.1 ? 1 : 2, 3 + 2 * n, 4 + 2 * n], i * 4);
    weight.set([rest * (1 - end), rest * end, leg - low, low], i * 4);
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
  g.userData.legs = true;
}

export class CatRig {
  private readonly belly = new THREE.Bone();
  private readonly chest = new THREE.Bone();
  private readonly hips = new THREE.Bone();
  private readonly legs = LEGS.map(() => ({ upper: new THREE.Bone(), lower: new THREE.Bone() }));
  private readonly skeleton: THREE.Skeleton;
  private readonly m = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly at: Record<'chest' | 'hips', THREE.Matrix4> = { chest: new THREE.Matrix4(), hips: new THREE.Matrix4() };

  constructor() {
    this.belly.add(this.chest, this.hips);
    this.legs.forEach(({ upper, lower }, i) => { (i < 2 ? this.chest : this.hips).add(upper); upper.add(lower); });
    this.reset();
    this.belly.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton([this.belly, this.chest, this.hips, ...this.legs.flatMap(l => [l.upper, l.lower])]);
  }

  get root(): THREE.Object3D { return this.belly; }

  skin(g: THREE.BufferGeometry, material: THREE.Material): THREE.SkinnedMesh {
    weigh(g);
    const m = new THREE.SkinnedMesh(g, material);
    m.bind(this.skeleton, new THREE.Matrix4());
    m.frustumCulled = false;
    return m;
  }

  /** 걷는 모형을 그대로 보인다 */
  reset(): void {
    const from = (o: THREE.Object3D, a: V3, b: V3) => { o.position.set(a[0] - b[0], a[1] - b[1], a[2] - b[2]); o.rotation.set(0, 0, 0); };
    from(this.belly, BELLY, [0, 0, 0]); from(this.chest, CHEST, BELLY); from(this.hips, HIPS, BELLY);
    this.legs.forEach(({ upper, lower }, i) => { from(upper, LEGS[i], i < 2 ? CHEST : HIPS); from(lower, [LEGS[i][0], KNEE, LEGS[i][2]], LEGS[i]); });
  }

  pose(b: Body): void {
    this.reset();
    const { belly, chest, hips } = this;
    belly.rotation.x = b.pitch;
    chest.rotation.x = b.arch; hips.rotation.x = -b.arch;
    chest.position.z += b.long * .5; hips.position.z -= b.long * .5;
    hips.position.x = b.wag; hips.rotation.y = -b.wag * .9; hips.rotation.z = b.wag * .5;
    this.legs.forEach(({ upper, lower }, i) => {
      const fore = i < 2, side = i % 2 ? -1 : 1;
      upper.rotation.set((fore ? b.front : b.hind) + (fore ? side : -side) * b.split - b.pitch - (fore ? b.arch : -b.arch), 0, side * b.splay);
      lower.rotation.x = fore ? b.frontFold : b.hindFold;
      lower.position.y -= b.reach;
    });
    // 가장 낮은 발이나 배가 땅에 닿는 데까지만 내려간다
    belly.updateMatrix(); chest.updateMatrix(); hips.updateMatrix();
    this.at.chest.multiplyMatrices(belly.matrix, chest.matrix); this.at.hips.multiplyMatrices(belly.matrix, hips.matrix);
    let body = Infinity, paws = Infinity;
    for (const z of [.5, -.25, -1.0]) body = Math.min(body, this.v.set(0, LYING - BELLY[1], z - BELLY[2]).applyMatrix4(belly.matrix).y);
    this.legs.forEach(({ upper, lower }, i) => {
      upper.updateMatrix(); lower.updateMatrix();
      this.m.multiplyMatrices(i < 2 ? this.at.chest : this.at.hips, upper.matrix).multiply(lower.matrix);
      // 발바닥은 둥글다: 가운데에서 반지름만큼 아래
      for (const z of [-.05, .22]) paws = Math.min(paws, this.v.set(0, .22 - KNEE, z).applyMatrix4(this.m).y - .21);
    });
    // 발을 땅에 붙일 때는 배만 닿지 않으면 된다. 다리는 아래에서 땅에 맞춘다
    const lift = lerp(Math.max(b.y, -Math.min(body, paws)), Math.max(b.y, -body), b.plant);
    belly.position.y += lift;
    this.at.chest.elements[13] += lift; this.at.hips.elements[13] += lift;
    if (b.plant > 0) this.plant(b);
  }

  /** 무릎 아래를 옮겨 발바닥을 땅에, 좌우로는 서 있던 자리에 둔다. 엉덩이만 흔들리고 발은 미끄러지지 않는다. */
  private plant(b: Body): void {
    this.legs.forEach(({ upper, lower }, i) => {
      this.m.multiplyMatrices(i < 2 ? this.at.chest : this.at.hips, upper.matrix);
      this.v.set(0, PAW - KNEE, .06).applyMatrix4(lower.matrix).applyMatrix4(this.m);
      const dx = LEGS[i][0] * (1 + .3 * b.splay) - this.v.x, dy = PAW - this.v.y;
      this.turn.setFromRotationMatrix(this.m).invert();
      lower.position.addScaledVector(this.v.set(dx, dy, 0).applyQuaternion(this.turn), b.plant);
      // 발바닥은 땅과 나란하게
      lower.quaternion.slerp(this.turn, b.plant);
    });
  }

  /** 쉬는 자세의 점이 가슴이나 엉덩이를 따라 옮겨 간 자리 */
  follow(part: 'chest' | 'hips', p: readonly number[], out: THREE.Vector3): THREE.Vector3 {
    const o = part === 'chest' ? CHEST : HIPS;
    return out.set(p[0] - o[0], p[1] - o[1], p[2] - o[2]).applyMatrix4(this.at[part]);
  }
  /** 머리: 목을 따라가되 기울기는 스스로 정한다 */
  head(seat: readonly number[], turn: THREE.Euler, out: THREE.Vector3): THREE.Vector3 {
    this.follow('chest', NECK, out);
    return out.add(this.v.set(seat[0] - NECK[0], seat[1] - NECK[1], seat[2] - NECK[2]).applyEuler(turn));
  }
}
