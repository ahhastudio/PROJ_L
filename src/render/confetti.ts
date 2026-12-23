// 꽃가루와 깃털: 팡 튀어 오른 뒤 공기에 걸려 팔랑팔랑 내려앉는다(화면만). 고정 풀을 돌려 쓰므로 새로 만드는 객체가 없다.
// 좌표는 stage.origin 기준 화면 좌표다.
import * as THREE from 'three';

export const MAX_CONFETTI = 420;
export const PARTY_COLORS = [0xff4f7b, 0xffd23f, 0x3ddc97, 0x3fa9ff, 0xb46bff, 0xff8a3d, 0xffffff] as const;
const FEATHER = [0xffffff, 0xfff3d6, 0xdff1ff] as const;
/** 퍼지는 힘이 줄어드는 빠르기, 내려앉는 빠르기(m/s), 사라지는 데 쓰는 마지막 초. */
const DRAG = 2.3, SINK = 2.6, FADE = .7;

const STRIDE = 13;      // 자리 3, 속도 3, 회전 3, 회전 속도, 크기, 나이, 수명

export class Confetti {
  private readonly state: Float32Array;
  private readonly feather: Uint8Array;
  private readonly tint: Uint32Array;
  readonly meshes: [THREE.InstancedMesh, THREE.InstancedMesh];
  private next = 0;
  private alive = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();

  constructor(parent: THREE.Object3D, private readonly capacity = MAX_CONFETTI) {
    this.state = new Float32Array(capacity * STRIDE);
    this.feather = new Uint8Array(capacity);
    this.tint = new Uint32Array(capacity);
    const quill = new THREE.Shape();
    quill.moveTo(0, -.62);
    quill.bezierCurveTo(.3, -.2, .26, .36, 0, .62);
    quill.bezierCurveTo(-.26, .36, -.3, -.2, 0, -.62);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false });
    const batch = (geo: THREE.BufferGeometry): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(geo, mat, capacity);
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, this.c);
      mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.visible = false;
      parent.add(mesh);
      return mesh;
    };
    this.meshes = [batch(new THREE.PlaneGeometry(.42, .62)), batch(new THREE.ShapeGeometry(quill, 4))];
  }

  get live(): number { return this.alive; }

  /** (x, y, z)에서 speed로 사방에 count조각. up: 위로 쏠리는 정도 0..1, size: 조각 크기 배율, feathers: 깃털 비율, spread: 처음 자리가 흩어진 정도(m), shell: 가운데를 비우고 이만큼(m) 떨어진 겉에서 출발한다. */
  burst(x: number, y: number, z: number, count: number, speed: number, up: number, size: number, feathers: number, spread = 0, shell = 0): void {
    for (let n = 0; n < count; n++) {
      const i = this.next, k = i * STRIDE, a = this.state;
      this.next = (this.next + 1) % this.capacity;
      if (a[k + 12] <= a[k + 11]) this.alive++;
      const turn = Math.random() * Math.PI * 2, lift = Math.random() * 2 - 1, flat = Math.sqrt(1 - lift * lift);
      const v = speed * (.35 + .65 * Math.random());
      a[k] = x + (Math.random() - .5) * spread; a[k + 1] = y + (Math.random() - .5) * spread * .3; a[k + 2] = z + (Math.random() - .5) * spread;
      a[k + 3] = Math.cos(turn) * flat * v; a[k + 4] = (lift * (1 - up) + up) * v; a[k + 5] = Math.sin(turn) * flat * v;
      a[k] += Math.cos(turn) * flat * shell; a[k + 1] = Math.max(.1, a[k + 1] + lift * shell); a[k + 2] += Math.sin(turn) * flat * shell;
      for (let j = 6; j < 9; j++) a[k + j] = Math.random() * 6;
      const light = Math.random() < feathers;
      this.feather[i] = light ? 1 : 0;
      a[k + 9] = (Math.random() < .5 ? -1 : 1) * (light ? 1.5 : 5 + Math.random() * 6);
      a[k + 10] = size * (light ? 1.25 : .7 + Math.random() * .6);
      a[k + 11] = 0; a[k + 12] = 3.2 + Math.random() * 3.6;
      const colors = light ? FEATHER : PARTY_COLORS;
      this.tint[i] = colors[Math.floor(Math.random() * colors.length)];
    }
  }

  update(dt: number): void {
    if (!this.alive) return;
    this.alive = 0;
    for (const mesh of this.meshes) mesh.count = 0;
    const a = this.state, drag = Math.exp(-DRAG * dt);
    for (let i = 0; i < this.capacity; i++) {
      const k = i * STRIDE;
      if (a[k + 12] <= a[k + 11]) continue;
      a[k + 11] += dt;
      const left = a[k + 12] - a[k + 11];
      if (left <= 0) continue;
      this.alive++;
      const age = a[k + 11], light = this.feather[i];
      const sink = light ? SINK * .55 : SINK;
      a[k + 3] *= drag; a[k + 5] *= drag;
      a[k + 4] = (a[k + 4] + sink) * drag - sink;
      const grounded = a[k + 1] <= .06;
      if (!grounded) {
        const flutter = Math.min(1, age) * (light ? 1.7 : 1.1);
        a[k] += (a[k + 3] + Math.sin(age * 3.1 + i) * flutter) * dt;
        a[k + 1] = Math.max(.06, a[k + 1] + a[k + 4] * dt);
        a[k + 2] += (a[k + 5] + Math.cos(age * 2.6 + i * 1.7) * flutter) * dt;
        a[k + 6] += a[k + 9] * dt; a[k + 7] += a[k + 9] * .6 * dt; a[k + 8] += a[k + 9] * .3 * dt;
      } else a[k + 6] = Math.PI / 2;       // 땅에서는 납작하게 눕는다
      if (grounded) this.e.set(Math.PI / 2, 0, a[k + 8]); else this.e.set(a[k + 6], a[k + 7], a[k + 8]);
      const mesh = this.meshes[light];
      this.m.compose(this.p.set(a[k], a[k + 1], a[k + 2]), this.q.setFromEuler(this.e),
        this.s.setScalar(a[k + 10] * Math.min(1, left / FADE)));
      mesh.setMatrixAt(mesh.count, this.m);
      mesh.setColorAt(mesh.count++, this.c.setHex(this.tint[i]));
    }
    for (const mesh of this.meshes) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
    }
  }

  clear(): void {
    this.state.fill(0);
    this.alive = 0;
    for (const mesh of this.meshes) { mesh.count = 0; mesh.visible = false; }
  }
}
