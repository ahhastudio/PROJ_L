// 거인의 고양이. 머리 하나에 자세마다 몸이 따로 있고(tools/sculpt-cat.py), 꼬리는 여기서 관으로 만들어 구부린다.
// 앞은 +z, 땅은 y=0, 머리 너비가 약 2인 모형 단위다. 크기는 부르는 쪽이 정한다.
import * as THREE from 'three';
import { addOutline, toonMaterial } from './toon';

export type CatPose = 'sit' | 'loaf' | 'curl' | 'crouch' | 'leap';
/** play 놀 때 커진 눈동자, lazy 시큰둥한 반눈, shut 잠, glad 웃는 눈 */
export type CatEyes = 'play' | 'lazy' | 'shut' | 'glad';

type V3 = [number, number, number];
interface Seat {
  /** 머리의 자리와 기울기(tools/sculpt-cat.py의 값과 같다) */
  head: V3; tilt: V3;
  /** 목걸이의 가운데, 앞으로 숙인 각, 반지름 */
  collar: V3; lean: number; ring: number;
  /** 꼬리가 지나는 점들. 첫 점은 몸 안에 묻힌다. */
  tail: V3[];
  eyes: CatEyes;
}

export const SEATS: Record<CatPose, Seat> = {
  sit: { head: [0, 2.52, .30], tilt: [0, 0, 0], collar: [0, 1.88, .22], lean: .16, ring: .80, eyes: 'play',
    tail: [[.35, .34, -1.05], [1.15, .27, -1.12], [1.74, .25, -.42], [1.80, .24, .45], [1.34, .24, 1.20], [.66, .25, 1.52]] },
  loaf: { head: [0, 1.50, .72], tilt: [0, 0, 0], collar: [0, .98, .56], lean: .42, ring: .82, eyes: 'lazy',
    tail: [[.2, .32, -1.7], [1.05, .27, -1.76], [1.62, .25, -1.02], [1.66, .24, -.1], [1.36, .24, .72]] },
  curl: { head: [-.52, .74, .82], tilt: [.10, -.10, .16], collar: [-.30, .66, .42], lean: 1.1, ring: .70, eyes: 'shut',
    tail: [[1.1, .40, -.72], [1.72, .30, -.30], [1.80, .27, .55], [1.30, .26, 1.28], [.45, .26, 1.66], [-.35, .27, 1.82]] },
  crouch: { head: [0, 1.12, 1.02], tilt: [.06, 0, 0], collar: [0, .84, .66], lean: 1.0, ring: .64, eyes: 'play',
    tail: [[0, 1.45, -1.72], [.02, 1.95, -2.08], [.08, 2.55, -2.10], [.22, 3.05, -1.86], [.52, 3.22, -1.62]] },
  leap: { head: [0, 2.30, .98], tilt: [-.06, 0, 0], collar: [0, 1.86, .60], lean: .75, ring: .66, eyes: 'play',
    tail: [[0, 1.05, -1.60], [0, 1.45, -2.12], [.05, 2.05, -2.42], [.18, 2.62, -2.34], [.40, 2.96, -2.10]] },
};
const EYES = ['play', 'lazy', 'shut', 'glad'] as const;
const RINGS = 48, SIDES = 20, CAP = 10, GINGER = new THREE.Color(0xf8a63f), STRIPE = new THREE.Color(0xd9702a), CREAM = new THREE.Color(0xfff3dc);

/** 통통한 꼬리. 점들이 바뀌면 제자리에서 다시 굽는다. */
class Tail {
  readonly mesh: THREE.Mesh;
  private readonly pos = new THREE.BufferAttribute(new Float32Array((RINGS + 1) * SIDES * 3), 3);
  private readonly nor = new THREE.BufferAttribute(new Float32Array((RINGS + 1) * SIDES * 3), 3);
  private readonly curve = new THREE.CatmullRomCurve3([]);

  constructor() {
    const g = new THREE.BufferGeometry(), col = new Float32Array((RINGS + 1) * SIDES * 3), index: number[] = [], c = new THREE.Color();
    for (let i = 0; i <= RINGS; i++) for (let j = 0; j < SIDES; j++) {
      const u = Math.min(1, i / (RINGS - CAP) * .92);
      c.copy(u > .86 ? CREAM : Math.floor(u * 11.6) % 2 ? STRIPE : GINGER).toArray(col, (i * SIDES + j) * 3);
      if (i < RINGS) { const a = i * SIDES + j, b = i * SIDES + (j + 1) % SIDES; index.push(a, b, b + SIDES, a, b + SIDES, a + SIDES); }
    }
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(index);
    this.mesh = new THREE.Mesh(g, toonMaterial(0xffffff, { vertexColors: true }));
    this.mesh.frustumCulled = false;
    // 외곽선도 같은 관을 그대로 부풀린다(모양이 계속 바뀌므로 합친 사본을 쓰지 않는다)
    addOutline(this.mesh, .026);
    (this.mesh.children[0] as THREE.Mesh).geometry = g;
    this.mesh.children[0].frustumCulled = false;
  }

  bend(points: readonly V3[], t: number, sway: number): void {
    const last = points.length - 1;
    this.curve.points = points.map(([x, y, z], i) => {
      const k = (i / last) ** 1.6 * sway;
      return new THREE.Vector3(x + k * Math.sin(t * 2.1 - i * .7), y + .5 * k * Math.max(0, Math.sin(t * 2.1 - i * .7 - .8)), z);
    });
    const p = new THREE.Vector3(), d = new THREE.Vector3(), x = new THREE.Vector3(.13, .31, .94).normalize(), y = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i <= RINGS; i++) {
      // 끝의 둥근 마개에는 고리를 촘촘히 놓는다
      const k = (i - (RINGS - CAP)) / CAP, u = k <= 0 ? i / (RINGS - CAP) * .92 : .92 + .08 * Math.sin(k * Math.PI / 2);
      this.curve.getPoint(u, p); this.curve.getTangent(u, d);
      x.addScaledVector(d, -x.dot(d)).normalize(); y.crossVectors(d, x);
      // 끝은 둥글게 닫힌다
      const cap = Math.sqrt(Math.max(0, 1 - Math.max(0, (u - .92) / .08) ** 2)), r = (.215 + .03 * Math.sin(u * Math.PI)) * cap;
      for (let j = 0; j < SIDES; j++) {
        const a = j / SIDES * 2 * Math.PI;
        n.copy(x).multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a));
        this.pos.setXYZ(i * SIDES + j, p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
        n.multiplyScalar(cap + .01).addScaledVector(d, 1 - cap).normalize();
        this.nor.setXYZ(i * SIDES + j, n.x, n.y, n.z);
      }
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
  }
}

export class CatModel {
  readonly group = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly bodies = new Map<string, THREE.Object3D>();
  private readonly eyes = new Map<string, THREE.Object3D>();
  private readonly tail = new Tail();
  private readonly collar = new THREE.Group();
  private now: CatPose = 'sit';

  constructor(rig: THREE.Object3D) {
    const found: THREE.Mesh[] = [];
    rig.traverse(o => { if (o instanceof THREE.Mesh) found.push(o); });
    for (const src of found) {
      const flat = src.name === 'face' || src.name.startsWith('eye_');
      const m = new THREE.Mesh(src.geometry, flat ? new THREE.MeshBasicMaterial({ vertexColors: true }) : toonMaterial(0xffffff, { vertexColors: true }));
      m.name = src.name;
      if (!flat) addOutline(m, .028);
      if (src.name === 'head' || flat) this.head.add(m); else { this.bodies.set(src.name, m); this.group.add(m); }
      if (src.name.startsWith('eye_')) this.eyes.set(src.name.slice(4), m);
    }
    const strap = new THREE.Mesh(new THREE.TorusGeometry(1, .13, 10, 48), toonMaterial(0x2f8f88)), bell = new THREE.Mesh(new THREE.SphereGeometry(.21, 20, 14), toonMaterial(0xffc93c));
    strap.rotation.x = Math.PI / 2;
    strap.name = 'strap'; bell.name = 'bell';
    const slot = new THREE.Mesh(new THREE.BoxGeometry(.24, .035, .05), new THREE.MeshBasicMaterial({ color: 0x1d1420 })), hole = new THREE.Mesh(new THREE.SphereGeometry(.045, 10, 8), slot.material);
    slot.position.set(0, -.03, .195); hole.position.set(0, -.09, .185);
    addOutline(strap, .03); addOutline(bell, .026);
    bell.add(slot, hole);
    this.collar.add(strap, bell);
    this.group.add(this.head, this.tail.mesh, this.collar);
    this.pose('sit', 0);
  }

  /** 자세를 바꾼다. t: 시각(초). 숨, 꼬리, 엉덩이 씰룩임이 이것으로 움직인다. */
  pose(pose: CatPose, t: number, eyes: CatEyes = SEATS[pose].eyes): void {
    this.now = pose;
    const s = SEATS[pose], asleep = eyes === 'shut', breath = Math.sin(t * (asleep ? 1.5 : 2.4)) * (asleep ? .022 : .010);
    const wag = pose === 'crouch' ? Math.sin(t * 13) * .07 : 0;
    for (const [n, m] of this.bodies) {
      m.visible = n === pose;
      m.scale.set(1 - breath * .4, 1 + breath, 1 - breath * .4);
      m.rotation.y = wag;
    }
    for (const n of EYES) { const m = this.eyes.get(n); if (m) m.visible = n === eyes; }
    this.head.position.set(s.head[0], s.head[1] * (1 + breath * .8), s.head[2]);
    this.head.rotation.set(s.tilt[0], s.tilt[1], s.tilt[2], 'YXZ');
    this.collar.position.set(...s.collar);
    this.collar.rotation.set(s.lean, s.tilt[1], s.tilt[2]);
    const strap = this.collar.getObjectByName('strap')!, bell = this.collar.getObjectByName('bell')!;
    strap.scale.set(s.ring, s.ring, 1);
    bell.position.set(0, -.17, s.ring + .19);
    bell.rotation.x = -s.lean;
    this.tail.bend(s.tail, t, pose === 'crouch' || pose === 'leap' ? .30 : asleep ? .04 : .12);
    this.tail.mesh.rotation.y = wag * 1.4;
  }

  get current(): CatPose { return this.now; }
}
