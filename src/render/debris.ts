// 파편: 부서진 소품·쓰러진 몬스터에서 튀어 떨어지는 저폴리 조각(화면만, sim과 상관없다).
// 조각은 모양별 InstancedMesh가 공유하는 고정 풀(링 버퍼)에서 꺼내 쓴다: 다 차면 가장 오래된 조각을 다시 쓰므로 살아 있는 수는 상한을 넘지 않고,
// 매 프레임 새로 만드는 객체가 없다. 상태는 Float32Array에 담는다. 무작위는 화면용(Math.random)만 쓴다.
// 좌표는 stage.origin 기준 화면 좌표(simToWorld로 바꾼 값)다.
import * as THREE from 'three';
import { box, cyl, merge, part } from './models';
import { toonMaterial } from './toon';

/** 동시에 살아 있는 조각 상한. */
export const MAX_DEBRIS = 700;
const GRAVITY = 14;
/** 수명의 마지막 이 몫 동안 작아지며 사라진다. */
const FADE_PART = 0.4;

export type Fragment = 'chunk' | 'log' | 'leaf' | 'beam' | 'tile' | 'brick' | 'bough';
/** 낼 때의 모양. glide는 기술과 함께 나아가는 잎과 깃털(그림은 leaf)이다. */
export type DebrisShape = Fragment | 'glide';

// 땅에 닿을 때 중심이 아니라 회전한 조각의 아랫면을 기준으로 삼는다.
const half: Record<Fragment, readonly [number, number, number]> = {
  chunk: [.21,.16,.25], log: [.17,.465,.17], leaf: [.18,.35,.05], beam: [.585,.095,.095],
  tile: [.32,.08,.245], brick: [.245,.14,.145], bough: [.42,.33,.34],
};

// 인스턴스 색에 곱할 나뭇결과 기와의 선. 단면이 보이면 통나무의 밝은 속살이 드러난다.
function fragmentShapes(): Record<Fragment, THREE.BufferGeometry> {
  return {
    chunk: part(new THREE.IcosahedronGeometry(0.28, 0), 0xffffff, { sy: 0.7, sz: 1.2 }),
    log: merge([
      part(cyl(0.17, 0.21, 0.93, 7), 0x85492c),
      // 길게 찢어진 껍질과 단면의 나이테
      ...[0.2, 2.45, 4.6].map(a => part(new THREE.ConeGeometry(0.049, 0.81, 3), 0x422438,
        { x: Math.cos(a) * 0.174, z: Math.sin(a) * 0.174, y: -0.05 })),
      ...[-1, 1].flatMap(d => [
        part(cyl(0.149, 0.149, 0.014, 7), 0xffcd80, { y: d * 0.466 }),
        part(cyl(0.099, 0.099, 0.016, 7), 0x84432a, { y: d * 0.468 }),
        part(cyl(0.066, 0.066, 0.018, 7), 0xffcb73, { y: d * 0.469, x: 0.012 }),
      ]),
    ]),
    // 수관이 한순간에 잎 몇 장으로 사라지지 않도록 잘린 가지째 날린다.
    bough: merge([
      part(cyl(.06,.041,.71,5),0x784728,{y:-.12,rz:.37}),
      part(new THREE.IcosahedronGeometry(.34,0),0x75945d,{x:-.11,y:-.03,sy:.76}),
      part(new THREE.IcosahedronGeometry(.31,0),0xc8d995,{x:.19,y:.06,sy:.81}),
      part(new THREE.IcosahedronGeometry(.29,0),0xffffff,{x:-.06,y:.22,z:.05,sy:.72}),
      part(new THREE.OctahedronGeometry(.14),0xfffeb0,{x:.21,y:.27,z:.13,sx:1.3,sy:.56,rz:.4}),
    ]),
    leaf: merge([
      part(new THREE.OctahedronGeometry(1), 0xffffff, { sx: 0.21, sy: 0.38, sz: 0.06 }),
      part(box(0.026,0.53,0.055), 0x57633b, { y: -0.14, z: 0.024 }),
      part(box(0.019,0.2,0.023), 0x698348, { x: 0.069, y: -0.012, z: 0.04, rz: -0.85 }),
    ]),
    beam: merge([
      part(box(1.17,0.18,0.18), 0xffffff),
      part(box(0.81,0.034,0.19), 0xb98969, { y: 0.027 }),
      part(box(0.22,0.19,0.19), 0x875d48, { x: -0.39 }),
    ]),
    tile: merge([
      part(box(0.64,0.079,0.48), 0xffffff),
      ...[-1,0,1].map(x => part(box(0.067,0.095,0.49), 0xc49087, { x: x*0.26, y: 0.046 })),
    ]),
    brick: merge([
      part(box(0.48,0.23,0.28), 0xffffff),
      part(box(0.49,0.045,0.29), 0x61515a, { y: -0.095 }),
    ]),
  };
}

export interface DebrisSpawn {
  shape?: DebrisShape;
  /** 지붕과 줄기는 부서지기 직전 방향이 남아 있다. */
  tilt?: number;
  /** 자리(화면 좌표, origin 기준) */
  x: number; y: number; z: number;
  /** 속도(화면 좌표, m/s) */
  vx: number; vy: number; vz: number;
  /** 크기 배율(조각 기본 지름 약 0.5m) */
  size: number;
  /** 색(16진) */
  color: number;
  /** 수명(초) */
  life: number;
}

export class Debris {
  readonly mesh: THREE.InstancedMesh;
  private readonly batches: Record<Fragment, THREE.InstancedMesh>;
  private readonly meshes: THREE.InstancedMesh[];
  private readonly shape: Fragment[];
  private readonly rides: Uint8Array;
  /** 합동기가 이번 프레임에 나아간 거리(화면 좌표). glide 조각을 그만큼 실어 나르고 비운다 */
  carryX = 0;
  carryZ = 0;
  /** 렌즈 앞의 조각을 줄인 크기(lensSize) */
  lens?: (at: THREE.Vector3, size: number) => number;
  private readonly previousCounts: Uint32Array;
  private readonly tint: Uint32Array;
  private readonly capacity: number;
  // 조각별 상태: 자리 3, 속도 3, 회전 3, 회전 속도 1, 크기 1, 남은 수명 1, 수명 1
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly rot: Float32Array;
  private readonly spin: Float32Array;
  private readonly size: Float32Array;
  private readonly landed: Uint8Array;
  private readonly life: Float32Array;
  onLand?: (x: number, z: number, size: number, shape: Fragment) => void;
  private readonly maxLife: Float32Array;
  private next = 0;
  private alive = 0;
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly color = new THREE.Color();

  constructor(parent: THREE.Object3D, capacity = MAX_DEBRIS) {
    this.capacity = capacity;
    this.pos = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.rot = new Float32Array(capacity * 3);
    this.spin = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.landed = new Uint8Array(capacity);
    this.rides = new Uint8Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.shape = new Array<Fragment>(capacity);
    this.tint = new Uint32Array(capacity);
    const shapes = fragmentShapes();
    const mat = toonMaterial(0xffffff, { vertexColors: true });
    this.batches = {} as Record<Fragment, THREE.InstancedMesh>;
    for (const key of Object.keys(shapes) as Fragment[]) {
      const batch = new THREE.InstancedMesh(shapes[key], mat, capacity);
      batch.name = key;
      batch.castShadow = key !== 'chunk' && key !== 'leaf';
      batch.frustumCulled = false;
      batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      batch.instanceMatrix.array.fill(0);
      batch.setColorAt(0, this.color);
      batch.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      batch.count = 0;
      batch.visible = false;
      this.batches[key] = batch;
      parent.add(batch);
    }
    this.meshes = Object.values(this.batches);
    this.previousCounts = new Uint32Array(this.meshes.length);
    this.mesh = this.batches.chunk;
  }

  /** 살아 있는 조각 수. */
  get live(): number { return this.alive; }

  /** 조각 하나. 풀이 차 있으면 가장 오래된 조각을 다시 쓴다. */
  emit(o: DebrisSpawn): void {
    const i = this.next;
    this.next = (this.next + 1) % this.capacity;
    if (this.life[i] <= 0) this.alive++;
    const k = i * 3;
    this.pos[k] = o.x; this.pos[k + 1] = o.y; this.pos[k + 2] = o.z;
    this.vel[k] = o.vx; this.vel[k + 1] = o.vy; this.vel[k + 2] = o.vz;
    this.landed[i] = 0;
    this.rides[i] = o.shape === 'glide' ? 1 : 0;
    this.shape[i] = o.shape === 'glide' ? 'leaf' : o.shape ?? 'chunk';
    this.tint[i] = o.color;
    this.rot[k] = o.tilt === undefined ? Math.random() * 6 : 0;
    this.rot[k + 1] = Math.random() * (o.tilt === undefined ? 6 : 0.6);
    this.rot[k + 2] = o.tilt ?? 0;
    this.spin[i] = (Math.random() - 0.5) * 16;
    this.size[i] = o.size;
    this.life[i] = this.maxLife[i] = Math.max(0.05, o.life);
  }

  /** 모든 조각을 거둔다. */
  clear(): void {
    if (this.alive === 0) return;
    this.life.fill(0);
    this.alive = 0;
    for (const m of this.meshes) {
      m.instanceMatrix.array.fill(0, 0, 16 * m.count);
      m.count = 0;
      m.visible = false;
    }
  }

  update(dt: number): void {
    if (this.alive === 0) return;
    for (let i = 0; i < this.meshes.length; i++) {
      this.previousCounts[i] = this.meshes[i].count;
      this.meshes[i].count = 0;
    }
    let alive = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      const k = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) continue;
      alive++;
      const shape = this.shape[i], age = this.maxLife[i] - this.life[i];
      const leaf = shape === 'leaf';
      if (this.rides[i]) {
        // 기술과 함께 나아가는 잎과 깃털은 앞으로 가던 속도를 잃지 않는다
        this.pos[k] += this.carryX;
        this.pos[k + 2] += this.carryZ;
        this.vel[k] += Math.sin(age * 9 + i) * dt * 14;
        this.vel[k + 1] = Math.max(-3, this.vel[k + 1] - 9 * dt);
      } else if (leaf) {
        // 잎은 공기 저항을 받아 속도가 줄고 좌우로 흔들리며 내려앉는다.
        const drag = Math.exp(-2.1 * dt);
        this.vel[k] = this.vel[k] * drag + Math.sin(age * 9 + i) * dt * 6;
        this.vel[k + 2] *= drag;
        this.vel[k + 1] = Math.max(-2.4, this.vel[k + 1] - 9 * dt);
      } else this.vel[k + 1] -= GRAVITY * dt;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      const fade = Math.min(1, this.life[i] / (this.maxLife[i] * FADE_PART));
      const size = this.size[i] * fade;
      if (!this.landed[i]) {
        if (shape === 'log' || shape === 'beam' || shape === 'tile') {
          this.rot[k + 2] += Math.sign(this.rot[k + 2] || 1) * dt * (.7 + Math.abs(this.spin[i])*.53);
        }
        this.rot[k] += this.spin[i] * dt * (leaf || shape === 'log' ? .3 : 1);
        this.rot[k + 1] += this.spin[i] * .7 * dt;
      } else {
        // 기와와 벽돌은 넓은 면으로, 통나무는 옆으로 눕는다.
        const settle = 1 - Math.exp(-15*dt);
        const roll = shape === 'log' ? Math.PI/2 : 0;
        const rz = this.rot[k+2], rx = this.rot[k];
        this.rot[k+2] += (roll + Math.round((rz-roll)/Math.PI)*Math.PI - rz) * settle;
        this.rot[k] += (Math.round(rx/Math.PI)*Math.PI - rx) * settle;
      }
      this.q.setFromEuler(this.e.set(this.rot[k], this.rot[k+1], this.rot[k+2], 'YXZ'));
      const [w,h,d] = half[shape], { x,y,z,w:qw } = this.q;
      const floor = size*(w*Math.abs(2*(x*y+z*qw)) + h*Math.abs(1-2*(x*x+z*z)) + d*Math.abs(2*(y*z-x*qw)));
      if (this.pos[k+1] <= floor) {
        const speed = -this.vel[k+1];
        if (!this.landed[i] && speed > 4 && size > .72 && !leaf && shape !== 'chunk') {
          this.onLand?.(this.pos[k], this.pos[k+2], size, shape);
        }
        this.pos[k+1] = floor;
        if (speed >= 0) {
          const bounce = shape === 'log' || shape === 'beam' ? .13 : .29;
          this.vel[k+1] = !this.landed[i] && speed > 2 && !leaf ? speed*bounce : 0;
          this.landed[i] = 1;
        }
      }
      if (this.landed[i]) {
        const drag = Math.exp(-11*dt);
        this.vel[k] *= drag;
        this.vel[k+2] *= drag;
      }
      this.p.set(this.pos[k], this.pos[k + 1], this.pos[k + 2]);
      const shown = this.lens ? this.lens(this.p, size) : size;
      if (shown <= .001) continue;
      const batch = this.batches[shape];
      batch.setColorAt(batch.count, this.color.setHex(this.tint[i]));
      batch.setMatrixAt(batch.count++, this.m4.compose(this.p, this.q, this.s.setScalar(shown)));
    }
    this.alive = alive;
    this.carryX = this.carryZ = 0;
    for (let i = 0; i < this.meshes.length; i++) {
      const m = this.meshes[i];
      if (m.count < this.previousCounts[i]) m.instanceMatrix.array.fill(0, 16 * m.count, 16 * this.previousCounts[i]);
      m.visible = m.count > 0;
      if (m.visible) {
        m.instanceMatrix.needsUpdate = true;
        m.instanceColor!.needsUpdate = true;
      }
    }
  }
}
