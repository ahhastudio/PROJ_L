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
/** 머리는 몸보다 조금 크게 얹는다. */
const HEAD = 1.1;

export const SEATS: Record<CatPose, Seat> = {
  sit: { head: [0, 2.42, .42], tilt: [.05, 0, 0], collar: [0, 1.74, .26], lean: .14, ring: .98, eyes: 'lazy',
    tail: [[.35, .36, -1.20], [1.35, .32, -1.34], [2.06, .30, -.50], [2.10, .29, .50], [1.72, .29, 1.34], [1.06, .30, 1.80]] },
  loaf: { head: [0, 1.52, .86], tilt: [.06, 0, 0], collar: [0, 1.00, .66], lean: .36, ring: .94, eyes: 'lazy',
    tail: [[-.1, .46, -1.45], [1.0, .32, -2.06], [1.92, .30, -1.2], [1.96, .29, -.15], [1.62, .29, .80]] },
  curl: { head: [-.52, .93, .90], tilt: [.10, -.10, .13], collar: [-.40, .66, .36], lean: 1.1, ring: .74, eyes: 'shut',
    tail: [[1.3, .46, -.90], [2.04, .36, -.40], [2.14, .32, .62], [1.62, .31, 1.50], [.70, .31, 1.92], [-.30, .32, 2.06]] },
  crouch: { head: [0, 1.12, 1.20], tilt: [.04, 0, 0], collar: [0, .82, .78], lean: 1.0, ring: .80, eyes: 'play',
    tail: [[0, 1.70, -2.00], [.02, 2.30, -2.40], [.08, 2.98, -2.42], [.24, 3.56, -2.14], [.60, 3.80, -1.86]] },
  leap: { head: [0, 2.40, 1.04], tilt: [-.10, 0, 0], collar: [0, 1.84, .66], lean: .70, ring: .86, eyes: 'play',
    tail: [[0, 1.05, -1.90], [0, 1.50, -2.52], [.05, 2.20, -2.86], [.18, 2.86, -2.76], [.44, 3.24, -2.46]] },
};
const EYES = ['play', 'lazy', 'shut', 'glad'] as const;
const RINGS = 48, SIDES = 20, CAP = 10, LINE = .030;

/** 무늬는 꼭짓점 색에 담긴 거리로 그린다(붉은 값 줄무늬, 초록 값 흰 털, 둘 다면 분홍 살, 푸른 값 그늘). 아무리 가까이 봐도 가장자리가 흐려지지 않는다. */
function fur(): THREE.MeshToonMaterial {
  const m = toonMaterial(0xffffff, { vertexColors: true });
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      vec2 edge = max(fwidth(vColor.rg), vec2(1e-4));
      vec2 on = clamp((vColor.rg - .5) / edge + .5, 0., 1.);
      vec3 coat = mix(vec3(.945, .381, .050), vec3(.60, .150, .022), on.x);
      coat = mix(coat, mix(vec3(1., .896, .716), vec3(.88, .195, .235), on.x), on.y);
      // 무늬 가장자리의 가는 붓 자국
      coat *= 1. - .30 * on.x * (1. - on.y) * (1. - smoothstep(.03, .13, vColor.r - .5));
      diffuseColor.rgb *= coat * pow(vec3(.40 + .60 * vColor.b), vec3(.55, 1.1, 1.1));`);
  };
  m.customProgramCacheKey = () => 'cat-fur';
  return m;
}

/** 통통한 꼬리. 점들이 바뀌면 제자리에서 다시 굽는다. */
class Tail {
  readonly mesh: THREE.Mesh;
  private readonly pos = new THREE.BufferAttribute(new Float32Array((RINGS + 1) * SIDES * 3), 3);
  private readonly nor = new THREE.BufferAttribute(new Float32Array((RINGS + 1) * SIDES * 3), 3);
  private readonly curve = new THREE.CatmullRomCurve3([]);

  constructor() {
    const g = new THREE.BufferGeometry(), col = new Float32Array((RINGS + 1) * SIDES * 3), index: number[] = [];
    for (let i = 0; i <= RINGS; i++) for (let j = 0; j < SIDES; j++) {
      const u = Math.min(1, i / (RINGS - CAP) * .92), band = Math.abs((u * 6.2 + .35) % 1 - .5);
      col.set([u > .80 ? 0 : .5 + (.23 - band) * 1.6, .5 + (u - .845 + .022 * (j % 4 < 2 ? 1 : -1)) * 6, 1], (i * SIDES + j) * 3);
      if (i < RINGS) { const a = i * SIDES + j, b = i * SIDES + (j + 1) % SIDES; index.push(a, b, b + SIDES, a, b + SIDES, a + SIDES); }
    }
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(index);
    this.mesh = new THREE.Mesh(g, fur());
    this.mesh.frustumCulled = false;
    // 외곽선도 같은 관을 그대로 부풀린다(모양이 계속 바뀌므로 합친 사본을 쓰지 않는다)
    addOutline(this.mesh, LINE);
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
      const cap = Math.sqrt(Math.max(0, 1 - Math.max(0, (u - .92) / .08) ** 2)), r = (.25 + .055 * THREE.MathUtils.smoothstep(u, .35, .85)) * (1 - .42 * THREE.MathUtils.smoothstep(u, .86, 1)) * cap;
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
      const flat = src.name === 'face' || src.name.startsWith('eye_') || src.name.startsWith('ink_');
      const m = new THREE.Mesh(src.geometry, flat ? new THREE.MeshBasicMaterial({ vertexColors: true }) : fur());
      m.name = src.name;
      if (!flat) addOutline(m, LINE);
      if (src.name === 'head' || src.name === 'face' || src.name.startsWith('eye_')) this.head.add(m); else { this.bodies.set(src.name, m); this.group.add(m); }
      if (src.name.startsWith('eye_')) this.eyes.set(src.name.slice(4), m);
    }
    const strap = new THREE.Mesh(new THREE.TorusGeometry(1, .15, 12, 56), toonMaterial(0x2f8f88)), bell = new THREE.Mesh(new THREE.SphereGeometry(.27, 24, 16), toonMaterial(0xffc93c));
    strap.rotation.x = Math.PI / 2;
    strap.name = 'strap'; bell.name = 'bell';
    const slot = new THREE.Mesh(new THREE.BoxGeometry(.30, .045, .05), new THREE.MeshBasicMaterial({ color: 0x1d1420 })), hole = new THREE.Mesh(new THREE.SphereGeometry(.055, 10, 8), slot.material);
    slot.position.set(0, -.04, .252); hole.position.set(0, -.115, .240);
    addOutline(strap, .03); addOutline(bell, .026);
    bell.add(slot, hole);
    this.collar.add(strap, bell);
    this.head.scale.setScalar(HEAD);
    this.group.add(this.head, this.tail.mesh, this.collar);
    this.pose('sit', 0);
  }

  /** 자세를 바꾼다. t: 시각(초). 숨, 꼬리, 엉덩이 씰룩임이 이것으로 움직인다. */
  pose(pose: CatPose, t: number, eyes: CatEyes = SEATS[pose].eyes): void {
    this.now = pose;
    const s = SEATS[pose], asleep = eyes === 'shut', breath = Math.sin(t * (asleep ? 1.5 : 2.4)) * (asleep ? .022 : .010);
    const wag = pose === 'crouch' ? Math.sin(t * 13) * .12 : 0;
    for (const [n, m] of this.bodies) {
      m.visible = n === pose || n === 'ink_' + pose;
      m.scale.set(1 - breath * .4, 1 + breath, 1 - breath * .4);
      m.rotation.y = wag;
    }
    for (const n of EYES) { const m = this.eyes.get(n); if (m) m.visible = n === eyes; }
    this.head.position.set(s.head[0], s.head[1] * (1 + breath * .8), s.head[2]);
    this.head.rotation.set(s.tilt[0], s.tilt[1], s.tilt[2], 'YXZ');
    this.collar.visible = pose !== 'curl';
    this.collar.position.set(...s.collar);
    this.collar.rotation.set(s.lean, s.tilt[1], s.tilt[2]);
    const strap = this.collar.getObjectByName('strap')!, bell = this.collar.getObjectByName('bell')!;
    strap.scale.set(s.ring, s.ring, 1);
    bell.position.set(0, -.17, s.ring + .20);
    bell.rotation.x = -s.lean;
    this.tail.bend(s.tail, t, pose === 'crouch' || pose === 'leap' ? .30 : asleep ? .04 : .12);
    this.tail.mesh.rotation.y = wag * 1.4;
  }

  get current(): CatPose { return this.now; }
}
