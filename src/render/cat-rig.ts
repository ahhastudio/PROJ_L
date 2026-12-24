// 걷는 몸의 뼈대. 모형 파일의 걷는 몸은 뼈가 없는 한 덩이라, 어느 살이 어느 뼈를 따르는지 자리로 정한다.
// 골반, 가슴, 늘어진 배, 어깨뼈와 허벅지, 그리고 다리마다 위·아래·발. 뼈의 자리는 cat-gait.ts가 정한 발과 몸에서 거꾸로 푼다.
import * as THREE from 'three';
import { FEET, type CatGait, type Sway } from './cat-gait';

const { smoothstep, lerp, clamp } = THREE.MathUtils;
const HIPS = new THREE.Vector3(0, 1.22, -1.0), CHEST = new THREE.Vector3(0, 1.3, .72), BELLY = new THREE.Vector3(0, .95, -.28);
/** 다리뼈의 높이: 붙은 자리, 무릎, 발목 */
const TOP = 1.08, KNEE = .64, ANKLE = .30;
/** 다리의 앞뒤 자리와, 발볼이 발목보다 앞선 거리 */
const LEG_Z = [-1.14, .85], BALL = .29;
const HIP = 0, FRONT = 1, SAG = 2, BLADE = 3, UPPER = 4, LOWER = 5, PAW = 6;
/** 다리 i의 뼈 번호. 순서는 FEET와 같다 */
const bone = (part: number, i: number) => part + i * 4;
const COUNT = 3 + 4 * 4;

function weigh(g: THREE.BufferGeometry): void {
  // 파일에도 가중치가 있지만 모두 뼈 하나에 묶여 있어 새로 정한다
  if (g.userData.weighed) return;
  g.userData.weighed = true;
  const p = g.getAttribute('position'), index = new Uint16Array(p.count * 4), weight = new Float32Array(p.count * 4);
  const all = new Float32Array(COUNT);
  for (let n = 0; n < p.count; n++) {
    const x = p.getX(n), y = p.getY(n), z = p.getZ(n), fore = z > -.1 ? 1 : 0, i = fore + (x < 0 ? 2 : 0);
    const ax = Math.abs(x), lx = Math.abs(FEET[i].x), r = Math.hypot(ax - lx, (z - LEG_Z[fore]) * .92);
    all.fill(0);
    // 다리: 기둥 안은 다리뼈만, 바깥으로 갈수록 몸통
    const girth = lerp(.36, .44, smoothstep(y, .4, 1.0));
    const leg = Math.max(1 - smoothstep(r, girth, girth + .30), 1 - smoothstep(y, .30, .40)) * (1 - smoothstep(y, .62, 1.28));
    const paw = leg * (1 - smoothstep(y, .24, .46)), low = (leg - paw) * (1 - smoothstep(y, .46, .82));
    all[bone(PAW, i)] = paw; all[bone(LOWER, i)] = low; all[bone(UPPER, i)] = leg - paw - low;
    let rest = 1 - leg;
    // 어깨뼈(등 위쪽)와 허벅지(옆구리 뒤쪽)
    const hump = fore ? Math.exp(-(((ax - .46) / .34) ** 2 + ((y - 1.98) / .42) ** 2 + ((z - .30) / .42) ** 2))
      : Math.exp(-(((ax - .82) / .44) ** 2 + ((y - 1.28) / .50) ** 2 + ((z + 1.10) / .52) ** 2));
    const blade = rest * Math.min(.92, hump * (fore ? 1.0 : .85)) * smoothstep(ax, .02, .24);
    all[bone(BLADE, i)] = blade; rest -= blade;
    // 늘어진 배: 가운데 아래
    const sag = rest * (1 - smoothstep(y, .60, 1.62)) * (1 - smoothstep(Math.abs(z + .16), .22, 1.0));
    all[SAG] = sag; rest -= sag;
    const front = smoothstep(z, -1.05, .72);
    all[FRONT] = rest * front; all[HIP] = rest * (1 - front);
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      let best = 0;
      for (let b = 1; b < COUNT; b++) if (all[b] > all[best]) best = b;
      index[n * 4 + k] = best; weight[n * 4 + k] = Math.max(0, all[best]); sum += weight[n * 4 + k]; all[best] = -1;
    }
    for (let k = 0; k < 4; k++) weight[n * 4 + k] /= sum;
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
}

export class CatRig {
  readonly root = new THREE.Group();
  private readonly bones = Array.from({ length: COUNT }, () => new THREE.Bone());
  private readonly skeleton: THREE.Skeleton;
  private readonly e = new THREE.Euler();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly k = new THREE.Vector3();
  private readonly d = new THREE.Vector3();
  private readonly t = new THREE.Vector3();
  private readonly pin = new THREE.Matrix4();
  private readonly r = new THREE.Vector3();

  constructor() {
    for (const b of this.bones) { b.matrixAutoUpdate = false; this.root.add(b); }
    this.skeleton = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));
  }

  skin(g: THREE.BufferGeometry, material: THREE.Material): THREE.SkinnedMesh {
    weigh(g);
    const m = new THREE.SkinnedMesh(g, material);
    m.bind(this.skeleton, new THREE.Matrix4());
    m.frustumCulled = false;
    return m;
  }

  /** 쉬는 자리 rest에 있던 살을 to로 옮기고 돌리고 늘린다. 뼈 행렬은 쉬는 모양에서 바로 옮기는 값이다. */
  private set(n: number, rest: THREE.Vector3, to: THREE.Vector3, turn: THREE.Quaternion, size: THREE.Vector3): THREE.Matrix4 {
    const m = this.bones[n].matrix.compose(to, turn, size).multiply(this.pin.makeTranslation(-rest.x, -rest.y, -rest.z));
    this.bones[n].matrixWorldNeedsUpdate = true;
    return m;
  }

  private lump(n: number, rest: THREE.Vector3, w: Sway, wide = 1, tall = 1): THREE.Matrix4 {
    this.q.setFromEuler(this.e.set(w.pitch, w.yaw, w.roll, 'YXZ'));
    return this.set(n, rest, this.t.set(rest.x + w.x, rest.y + w.y, rest.z + w.z), this.q, this.s.set(wide, tall, 1));
  }

  pose(g: CatGait): void {
    const hips = this.lump(HIP, HIPS, g.hips), chest = this.lump(FRONT, CHEST, g.chest);
    // 배는 골반과 가슴의 가운데를 따라가며 더 늘어지고, 눌리면 옆으로 퍼진다
    const { x, y, z } = g.belly, flat = 1 - y * 1.1;
    this.q.setFromEuler(this.e.set(0, (g.hips.yaw + g.chest.yaw) / 2, (g.hips.roll + g.chest.roll) / 2 - x * .9, 'YXZ'));
    this.t.set((g.hips.x + g.chest.x) / 2 + BELLY.x + x, (g.hips.y + g.chest.y) / 2 + BELLY.y + y - .055, BELLY.z + z);
    this.set(SAG, BELLY, this.t, this.q, this.s.set(1.21 * flat, 1.06 / flat, 1.02));
    for (let i = 0; i < 4; i++) this.leg(i, g, i % 2 ? chest : hips);
  }

  private leg(i: number, g: CatGait, body: THREE.Matrix4): void {
    const f = g.feet[i], fore = i % 2, side = Math.sign(FEET[i].x), z0 = LEG_Z[fore], x0 = FEET[i].x;
    const dz = clamp(f.z - FEET[i].z, -.9, .9), load = lerp(f.load, 1, 1 - g.go);
    // 어깨뼈는 디디면 등 위로 솟고, 뜬 발은 따라 내려가 앞으로 미끄러진다. 허벅지도 다리와 함께 돈다
    const rise = g.go * (fore ? lerp(-.075, .125, load) : lerp(-.05, .055, load));
    const rest = this.a.set(side * (fore ? .46 : .82), fore ? 1.98 : 1.28, fore ? .30 : -1.10);
    this.b.copy(rest); this.b.y += rise; this.b.z += dz * (fore ? .20 : .17); this.b.x += side * (1 - load) * .03 * g.go;
    this.q.setFromEuler(this.e.set(-dz * (fore ? .10 : .22), 0, 0));
    this.set(bone(BLADE, i), rest, this.b, this.q, this.s.set(1, 1, 1)).premultiply(body);
    // 발: 발볼을 축으로 꺾인다. 실리면 납작하게 퍼진다
    const press = load * g.go, ball = this.k.set(x0, .05, z0 + BALL);
    this.q.setFromEuler(this.e.set(f.pitch, side * .05, 0));
    this.t.set(f.x, .05 + f.y, f.z);
    const paw = this.set(bone(PAW, i), ball, this.t, this.q, this.s.set(1 + .05 * press, 1 - .06 * press, 1 + .05 * press));
    const foot = this.b.set(x0, ANKLE, z0).applyMatrix4(paw);
    // 다리: 붙은 자리에서 발목까지를 무릎 하나로 잇는다. 짧고 통통해서 굽는 만큼 조금 줄기도 한다
    const top = this.a.set(x0, TOP, z0).applyMatrix4(body); top.z += dz * .30; top.y += rise * .6;
    const dir = this.d.subVectors(foot, top), far = Math.max(.2, dir.length()), upper = TOP - KNEE, lower = KNEE - ANKLE;
    const size = far > upper + lower ? far / (upper + lower) : lerp(1, far / (upper + lower), .5), u = upper * size, l = lower * size;
    const along = clamp((far * far + u * u - l * l) / (2 * far), 0, u), out = Math.sqrt(Math.max(0, u * u - along * along));
    dir.divideScalar(far);
    // 앞다리 팔꿈치는 뒤로, 뒷다리 무릎은 앞으로 굽는다
    const knee = this.k.copy(top).addScaledVector(dir, along), way = fore ? -1 : 1, n = Math.hypot(dir.y, dir.z) || 1;
    knee.y += way * dir.z / n * out; knee.z -= way * dir.y / n * out;
    this.segment(bone(UPPER, i), x0, TOP, KNEE, z0, top, knee);
    this.segment(bone(LOWER, i), x0, KNEE, ANKLE, z0, knee, foot);
  }

  /** 곧게 서 있던 토막(hi..lo)을 from..to로 옮긴다 */
  private segment(n: number, x: number, hi: number, lo: number, z: number, from: THREE.Vector3, to: THREE.Vector3): void {
    const d = this.d.subVectors(from, to), len = Math.max(.05, d.length()), k = len / (hi - lo);
    this.q.setFromUnitVectors(UP, d.divideScalar(len));
    this.set(n, this.r.set(x, hi, z), this.t.copy(from), this.q, this.s.set(k ** -.35, k, k ** -.35));
  }

  /** 쉬는 자세의 점이 골반이나 가슴을 따라 옮겨 간 자리 */
  follow(part: 'hips' | 'chest', p: readonly number[], out: THREE.Vector3): THREE.Vector3 {
    return out.set(p[0], p[1], p[2]).applyMatrix4(this.bones[part === 'hips' ? HIP : FRONT].matrix);
  }
}
const UP = new THREE.Vector3(0, 1, 0);
