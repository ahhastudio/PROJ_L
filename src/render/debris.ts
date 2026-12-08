// 파편: 부서진 소품·쓰러진 몬스터에서 튀어 떨어지는 저폴리 조각(화면만, sim과 상관없다).
// 조각은 InstancedMesh 하나의 고정 풀(링 버퍼)에서 꺼내 쓴다: 다 차면 가장 오래된 조각을 다시 쓰므로 살아 있는 수는 상한을 넘지 않고,
// 매 프레임 새로 만드는 객체가 없다. 상태는 Float32Array에 담는다. 무작위는 화면용(Math.random)만 쓴다.
// 좌표는 stage.origin 기준 화면 좌표(simToWorld로 바꾼 값)다.
import * as THREE from 'three';
import { toonMaterial } from './toon';

/** 동시에 살아 있는 조각 상한. */
export const MAX_DEBRIS = 700;
const GRAVITY = 14;
/** 수명의 마지막 이 몫 동안 작아지며 사라진다. */
const FADE_PART = 0.4;

export interface DebrisSpawn {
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
  private readonly capacity: number;
  // 조각별 상태: 자리 3, 속도 3, 회전 3, 회전 속도 1, 크기 1, 남은 수명 1, 수명 1
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly rot: Float32Array;
  private readonly spin: Float32Array;
  private readonly size: Float32Array;
  private readonly life: Float32Array;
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
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    // 모난 조각(정이십면체를 납작하게): 빛을 받아 면이 갈라져 보인다
    const geo = new THREE.IcosahedronGeometry(0.28, 0);
    geo.scale(1, 0.7, 1.2);
    this.mesh = new THREE.InstancedMesh(geo, toonMaterial(0xffffff), capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.m4.makeScale(0, 0, 0);
    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, this.m4);
      this.mesh.setColorAt(i, this.color.setHex(0xffffff));
    }
    this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = capacity;
    parent.add(this.mesh);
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
    this.rot[k] = Math.random() * 6; this.rot[k + 1] = Math.random() * 6; this.rot[k + 2] = 0;
    this.spin[i] = (Math.random() - 0.5) * 16;
    this.size[i] = o.size;
    this.life[i] = this.maxLife[i] = Math.max(0.05, o.life);
    this.mesh.setColorAt(i, this.color.setHex(o.color));
    this.mesh.instanceColor!.needsUpdate = true;
  }

  /** 모든 조각을 거둔다. */
  clear(): void {
    if (this.alive === 0) return;
    this.m4.makeScale(0, 0, 0);
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] = 0;
      this.mesh.setMatrixAt(i, this.m4);
    }
    this.alive = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void {
    if (this.alive === 0) return;
    let alive = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      const k = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.mesh.setMatrixAt(i, this.m4.makeScale(0, 0, 0));
        continue;
      }
      alive++;
      this.vel[k + 1] -= GRAVITY * dt;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      if (this.pos[k + 1] < 0.08) {
        // 땅에 닿으면 조금 튀고 미끄러지다 멈춘다
        this.pos[k + 1] = 0.08;
        this.vel[k] *= 0.45; this.vel[k + 2] *= 0.45;
        this.vel[k + 1] = Math.abs(this.vel[k + 1]) > 1.5 ? -this.vel[k + 1] * 0.3 : 0;
        this.spin[i] *= 0.6;
      }
      this.rot[k] += this.spin[i] * dt;
      this.rot[k + 1] += this.spin[i] * 0.7 * dt;
      const fade = Math.min(1, this.life[i] / (this.maxLife[i] * FADE_PART));
      this.q.setFromEuler(this.e.set(this.rot[k], this.rot[k + 1], this.rot[k + 2]));
      this.p.set(this.pos[k], this.pos[k + 1], this.pos[k + 2]);
      this.mesh.setMatrixAt(i, this.m4.compose(this.p, this.q, this.s.setScalar(this.size[i] * fade)));
    }
    this.alive = alive;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
