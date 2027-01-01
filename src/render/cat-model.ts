// 거인의 고양이. 머리 하나에 자세마다 몸이 따로 있고(tools/sculpt-cat.py), 꼬리는 여기서 관으로 만들어 구부린다.
// 앞은 +z, 땅은 y=0, 머리 너비가 약 3.3인 모형 단위다. 크기는 부르는 쪽이 정한다.
import * as THREE from 'three';
import type { CatSkin } from '../sim/cat-skins';
import { CatCoat, COATS } from './cat-coat';
import { CatGait, type Motion } from './cat-gait';
import { CatRig } from './cat-rig';
import { addOutline, toonMaterial } from './toon';

export type CatPose = 'sit' | 'loaf' | 'curl' | 'crouch' | 'leap' | 'walk';
/** play 놀 때 커진 눈동자, lazy 졸린 반눈, shut 잠, glad 웃는 눈 */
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
/** 볼이 몸보다 살짝 넓게 나온다. sculpt-cat.py에서 접촉 그림자를 구울 때도 같은 배율을 쓴다. */
const HEAD = 1.27;

export const SEATS: Record<CatPose, Seat> = {
  walk: { head: [0, 2.025, 1.264], tilt: [0, 0, 0], collar: [0, 1.46, .98], lean: .27, ring: .86, eyes: 'play',
    tail: [[0, 1.27, -1.56], [.12, 1.65, -2.04], [.2, 2.30, -2.17], [.14, 2.84, -1.98], [-.27, 3.01, -1.85]] },
  sit: { head: [0, 2.51, .42], tilt: [-.025, 0, -.045], collar: [0, 1.65, .29], lean: .15, ring: .984, eyes: 'play',
    tail: [[.35, .36, -1.20], [1.35, .32, -1.34], [2.06, .30, -.50], [2.10, .29, .50], [1.72, .29, 1.34], [1.06, .30, 1.80]] },
  loaf: { head: [0, 1.62, .86], tilt: [.025, 0, .075], collar: [0, .81, .59], lean: .13, ring: .944, eyes: 'lazy',
    tail: [[-.1, .46, -1.45], [1.0, .32, -2.06], [1.92, .30, -1.2], [1.96, .29, -.15], [1.64, .30, .84], [1.03, .31, 1.46]] },
  curl: { head: [-.52, 1.053, .88], tilt: [.07, .16, .14], collar: [-.40, .66, .36], lean: 1.1, ring: .74, eyes: 'shut',
    tail: [[1.3, .46, -.90], [2.04, .36, -.40], [2.14, .32, .62], [1.62, .31, 1.50], [.70, .31, 1.92], [-.30, .32, 2.06]] },
  crouch: { head: [0, 1.249, 1.20], tilt: [-.045, 0, 0], collar: [0, .80, .62], lean: .25, ring: .77, eyes: 'play',
    tail: [[0, 1.70, -2.00], [.02, 2.30, -2.40], [.08, 2.98, -2.42], [.24, 3.56, -2.14], [.60, 3.80, -1.86]] },
  leap: { head: [0, 2.61, 1.04], tilt: [-.10, 0, 0], collar: [0, 1.76, .65], lean: .56, ring: .91, eyes: 'play',
    tail: [[0, 1.05, -1.90], [0, 1.50, -2.52], [.05, 2.20, -2.86], [.18, 2.86, -2.76], [.44, 3.24, -2.46]] },
};
const RINGS = 48, SIDES = 20, CAP = 10, LINE = .030;

/** 통통한 꼬리. 점들이 바뀌면 제자리에서 다시 굽는다. */
class Tail {
  readonly mesh: THREE.Mesh;
  private readonly pos = new THREE.BufferAttribute(new Float32Array((RINGS + 1) * SIDES * 3), 3);
  private readonly nor = new THREE.BufferAttribute(new Float32Array((RINGS + 1) * SIDES * 3), 3);
  private readonly curve = new THREE.CatmullRomCurve3([]);

  constructor(coat: CatCoat) {
    const g = new THREE.BufferGeometry(), col = new Float32Array((RINGS + 1) * SIDES * 3), index: number[] = [];
    for (let i = 0; i <= RINGS; i++) for (let j = 0; j < SIDES; j++) {
      const u = Math.min(1, i / (RINGS - CAP) * .92), band = Math.abs((u * 6.2 + .35) % 1 - .5);
      col.set([u > .80 ? 0 : .5 + (.23 - band) * 1.6, .5 + (u - .845 + .013 * Math.cos(4 * j * 2 * Math.PI / SIDES)) * 6, 1], (i * SIDES + j) * 3);
      if (i < RINGS) { const a = i * SIDES + j, b = i * SIDES + (j + 1) % SIDES; index.push(a, b, b + SIDES, a, b + SIDES, a + SIDES); }
    }
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(index);
    this.mesh = new THREE.Mesh(g, coat.fur('tail'));
    this.mesh.frustumCulled = false;
    // 외곽선도 같은 관을 그대로 부풀린다(모양이 계속 바뀌므로 합친 사본을 쓰지 않는다)
    addOutline(this.mesh, LINE);
    (this.mesh.children[0] as THREE.Mesh).geometry = g;
    this.mesh.children[0].frustumCulled = false;
  }

  bend(points: readonly V3[], t: number, sway: number): void {
    const last = points.length - 1;
    this.curve.points.length = points.length;
    points.forEach(([x, y, z], i) => {
      const k = (i / last) ** 1.6 * sway;
      const point = this.curve.points[i] ??= new THREE.Vector3();
      point.set(x + k * Math.sin(t * 2.1 - i * .7), y + .5 * k * Math.max(0, Math.sin(t * 2.1 - i * .7 - .8)), z);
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

// 가만히 있을 때의 작은 동작. 같은 시각이면 프레임 속도와 관계없이 같은 자세다.
function pulse(t: number, center: number, width: number): number {
  return 1 - THREE.MathUtils.smoothstep(Math.abs(t - center), 0, width);
}

function blink(eyes: CatEyes, phase: number): CatEyes {
  if (eyes !== 'play' && eyes !== 'lazy') return eyes;
  const distance = Math.min(Math.abs(phase - 2.26), Math.abs(phase - 5.81));
  if (eyes === 'lazy') return distance < .19 ? 'shut' : 'lazy';
  return distance < .052 ? 'shut' : distance < .106 ? 'lazy' : 'play';
}

/** 귀 끝과 엉덩이만 움직인다. 외곽선과 털을 같은 위치로 보낸다. */
function flex(mesh: THREE.Mesh, ears: boolean): number[] {
  const g = mesh.geometry;
  if (!g.morphAttributes.position) {
    const p = g.getAttribute('position');
    g.morphTargetsRelative = true;
    g.morphAttributes.position = (ears ? [-1, 1, 0] : [1]).map(side => {
      const delta = new THREE.BufferAttribute(new Float32Array(3 * p.count), 3);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) * side, y = p.getY(i), z = p.getZ(i);
        if (side === 0) {
          // 폴드 귀는 밑동을 고정하고 끝을 앞쪽으로 말아 접는다.
          const ax = Math.abs(p.getX(i));
          const weight = THREE.MathUtils.smoothstep(ax, .49, .72) * (1 - THREE.MathUtils.smoothstep(Math.abs(z), .24, .5));
          const h = Math.max(0, y - .54);
          const a = THREE.MathUtils.smoothstep(h, 0, .67) * 1.98;
          delta.setXYZ(i, Math.sign(p.getX(i)) * .12 * h * weight,
            ((Math.cos(a) - 1) * h - Math.sin(a) * z) * weight,
            (Math.sin(a) * h + (Math.cos(a) - 1) * z) * weight);
        } else if (ears) {
          const w = THREE.MathUtils.smoothstep(x, .53, .83) * THREE.MathUtils.smoothstep(y, .60, 1.12);
          delta.setXYZ(i, side * w * .086, -w * .079, -w * .091);
        } else {
          // 뒤꿈치와 앞발은 제자리에 두고 등 위쪽만 흔든다.
          const w = THREE.MathUtils.smoothstep(y, .28, 1.22) * THREE.MathUtils.smoothstep(-z, -.56, 1.18);
          delta.setX(i, w * .185);
        }
      }
      return delta;
    });
  }
  mesh.updateMorphTargets();
  return mesh.morphTargetInfluences!;
}

// 접힌 귀의 아래 테두리. 귀 끝이 이마에 닿는 곳에서도 선이 끊기지 않게 표면을 따라 그린다.
function foldInk(side: number): THREE.Mesh {
  const rim: V3[] = [
    [.609, .831, .158], [.674, .737, .283], [.729, .651, .398], [.79, .574, .491],
    [.859, .494, .555], [.933, .432, .589], [.985, .409, .59], [1.035, .432, .592],
    [1.078, .484, .585], [1.104, .568, .55], [1.115, .699, .448],
  ];
  const curve = new THREE.CatmullRomCurve3(rim.map(([x, y, z]) => new THREE.Vector3(side * x, y, z)));
  const g = new THREE.TubeGeometry(curve, 40, .016, 8);
  const p = g.getAttribute('position'), uv = g.getAttribute('uv'), center = new THREE.Vector3(), point = new THREE.Vector3();
  const flick = new THREE.BufferAttribute(new Float32Array(3 * p.count), 3);
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i);
    curve.getPointAt(u, center);
    point.fromBufferAttribute(p, i).lerp(center, 1 - THREE.MathUtils.smoothstep(Math.min(u, 1 - u), 0, .21));
    p.setXYZ(i, point.x, point.y, point.z);
    const w = THREE.MathUtils.smoothstep(u, .02, .55);
    // 까딱일 때 볼에 닿는 안쪽 선은 털에 묻히지 않도록 깊이 이동을 줄인다.
    const depth = THREE.MathUtils.lerp(.012, .091, THREE.MathUtils.smoothstep(u, .38, .64));
    flick.setXYZ(i, side * w * .086, -w * .079, -w * depth);
  }
  g.morphTargetsRelative = true;
  g.morphAttributes.position = [flick];
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x301929 }));
}

export class CatModel {
  readonly group = new THREE.Group();
  /** 몸 전체. 자세를 바꿀 때 눌렸다 펴진다 */
  private readonly flesh = new THREE.Group();
  /** 입에 문 것이 매달릴 자리 */
  readonly head = new THREE.Group();
  private readonly bodies = new Map<string, THREE.Object3D>();
  private readonly eyes = new Map<string, THREE.Object3D>();
  private readonly coat = new CatCoat();
  private readonly tail = new Tail(this.coat);
  private readonly strap = toonMaterial(0x2f8f88);
  private readonly collar = new THREE.Group();
  private readonly foldedRims = [-1, 1].map(foldInk);
  private readonly rig = new CatRig();
  readonly gait = new CatGait();
  private readonly spot = new THREE.Vector3();
  private readonly tailAt: V3[] = SEATS.walk.tail.map(() => [0, 0, 0]);
  private readonly ears: number[][] = [];
  private readonly haunches: number[][] = [];
  private now: CatPose = 'sit';
  /** 웅크렸을 때 엉덩이를 흔드는 크기의 배율 */
  wiggle = 1;

  constructor(rig: THREE.Object3D) {
    const found: THREE.Mesh[] = [];
    rig.traverse(o => { if (o instanceof THREE.Mesh) found.push(o); });
    for (const src of found) {
      const eye = src.name.startsWith('eye_');
      const flat = src.name === 'face' || eye || src.name.startsWith('ink_');
      const material = eye ? this.coat.eyes() : flat ? new THREE.MeshBasicMaterial({ vertexColors: true })
        : this.coat.fur(src.name === 'head' ? 'head' : 'body');
      const walks = src.name === 'walk' || src.name === 'ink_walk';
      const m = walks ? this.rig.skin(src.geometry, material) : new THREE.Mesh(src.geometry, material);
      m.name = src.name;
      if (!flat) addOutline(m, LINE);
      if (src.name === 'head' || src.name === 'crouch' || src.name === 'ink_crouch') {
        const ears = src.name === 'head';
        m.traverse(o => {
          if (o instanceof THREE.Mesh) (ears ? this.ears : this.haunches).push(flex(o, ears));
        });
      }
      if (src.name === 'head' || src.name === 'face' || src.name.startsWith('eye_')) this.head.add(m); else { this.bodies.set(src.name, m); this.flesh.add(m); }
      if (src.name.startsWith('eye_')) this.eyes.set(src.name.slice(4), m);
    }
    const strap = new THREE.Mesh(new THREE.TorusGeometry(1, .15, 12, 56), this.strap), bell = new THREE.Mesh(new THREE.SphereGeometry(.27, 24, 16), toonMaterial(0xffc93c));
    strap.rotation.x = Math.PI / 2;
    strap.name = 'strap'; bell.name = 'bell';
    const slot = new THREE.Mesh(new THREE.BoxGeometry(.30, .045, .05), new THREE.MeshBasicMaterial({ color: 0x1d1420 })), hole = new THREE.Mesh(new THREE.SphereGeometry(.055, 10, 8), slot.material);
    slot.position.set(0, -.04, .252); hole.position.set(0, -.115, .240);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.268, .018, 8, 32), toonMaterial(0xffb42e));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = .018;
    const glint = new THREE.Mesh(new THREE.SphereGeometry(.046, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff8cf }));
    glint.position.set(-.10, .133, .215);
    glint.scale.set(1.28, .68, .36);
    glint.rotation.set(-.50, -.44, .50);
    addOutline(strap, .03); addOutline(bell, .026);
    bell.add(slot, hole, rim, glint);
    this.collar.add(strap, bell);
    for (const rim of this.foldedRims) { rim.visible = false; this.head.add(rim); }
    this.head.scale.setScalar(HEAD);
    this.flesh.add(this.head, this.tail.mesh, this.collar, this.rig.root);
    this.group.add(this.flesh);
    this.pose('sit', 0);
  }

  setSkin(id: CatSkin): void {
    const c = COATS[id];
    this.coat.set(id);
    for (const rim of this.foldedRims) rim.visible = id === 'fold';
    this.head.scale.x = HEAD * (c.width ?? 1);
    this.strap.color.setHex(c.collar);
    for (const w of this.ears) w[2] = c.ears ?? 0;
  }

  /** 두 귀를 쫑긋한다(0..1). pose() 다음에 부른다. */
  perk(k: number): void {
    for (const w of this.ears) { w[0] = Math.max(w[0], k); w[1] = Math.max(w[1], k); }
    this.foldedRims.forEach(rim => { rim.morphTargetInfluences![0] = Math.max(rim.morphTargetInfluences![0], k); });
  }

  /** 자세를 바꾼다. t: 시각(초). 숨, 꼬리, 엉덩이 씰룩임이 이것으로 움직인다. */
  pose(pose: CatPose, t: number, eyes: CatEyes = SEATS[pose].eyes): void {
    if (pose === 'walk') { this.gait.settle(t * 1.6, { side: 0, ahead: 3, spin: 0 }); this.show(t, eyes); return; }
    this.now = pose;
    const s = SEATS[pose], asleep = eyes === 'shut', breath = Math.sin(t * (asleep ? 1.5 : 2.4)) * (asleep ? .022 : .010);
    const idle = pose === 'sit' || pose === 'loaf';
    const phase = t % 7.4;
    const curious = idle && eyes === 'play' ? pulse(phase, 3.63, 1.1) : 0;
    const nod = idle && eyes === 'lazy' ? pulse(phase, 2.26, .76) + pulse(phase, 5.81, .96) : 0;
    const flick = asleep ? .28 : 1;
    const left = flick * (pulse(phase, 1.12, .14) + .60 * pulse(phase, 1.37, .115));
    const right = flick * (pulse(phase, 4.83, .16) + .26 * pulse(phase, 1.24, .13));
    for (const w of this.ears) { w[0] = left; w[1] = right; }
    this.foldedRims[0].morphTargetInfluences![0] = left;
    this.foldedRims[1].morphTargetInfluences![0] = right;
    const wag = pose === 'crouch' && !asleep ? Math.sin(t * 13) * this.wiggle : 0;
    for (const w of this.haunches) w[0] = wag;
    for (const [n, m] of this.bodies) {
      m.visible = n === pose || n === 'ink_' + pose;
      m.scale.set(1 - breath * .4, 1 + breath, 1 - breath * .4);
    }
    const expression = pose === 'leap' ? eyes : blink(eyes, phase);
    for (const [n, m] of this.eyes) m.visible = n === expression;
    this.head.position.set(s.head[0], s.head[1] * (1 + breath * .8), s.head[2]);
    this.head.rotation.set(s.tilt[0] + nod * .094 - curious * .045, s.tilt[1] + curious * .104,
      s.tilt[2] + curious * .18 + (idle && !asleep ? .012 * Math.sin(t * 1.9) : 0), 'YXZ');
    this.collar.visible = pose !== 'curl' && pose !== 'crouch';
    this.collar.position.set(...s.collar);
    this.collar.position.y += breath * s.collar[1];
    this.collar.rotation.set(s.lean, s.tilt[1], s.tilt[2]);
    const strap = this.collar.getObjectByName('strap')!, bell = this.collar.getObjectByName('bell')!;
    strap.scale.set(s.ring, s.ring, 1);
    bell.scale.setScalar(pose === 'loaf' ? .84 : 1);
    const swing = pose === 'sit' && !asleep
      ? .038 * Math.sin(3.8 * t) + .15 * (pulse(phase, 3.72, .66) - pulse(phase, 4.34, .48)) * curious : 0;
    bell.position.set(.25 * Math.sin(swing), -.17, s.ring + .20);
    bell.rotation.set(-s.lean, 0, swing);
    const sway = pose === 'crouch' || pose === 'leap' ? .30 : .12;
    this.tail.bend(s.tail, t, asleep ? .04 : sway);
    this.tail.mesh.position.x = wag * .185;
  }

  private dip = 0;
  private rise = 9;
  /** 다른 자세로 옮겨 앉는다: 몸을 낮췄다가 털썩 바꾸고, 살이 한 번 출렁인다. 바뀐 뒤면 참. 매 프레임 그 프레임의 자세를 정하기 전에 부른다 */
  shift(dt: number, to: CatPose, seconds = .13): boolean {
    const now = this.now === to || (this.dip += dt / seconds) >= 1;
    if (this.now !== to && now) { this.rise = 0; this.dip = 0; }
    else if (now) this.dip = Math.max(0, this.dip - dt / seconds);
    this.rise += dt;
    const k = THREE.MathUtils.smoothstep(this.dip, 0, 1), flat = .15 * k + (k ? 0 : .15 * Math.exp(-6.5 * this.rise) * Math.cos(15 * this.rise));
    this.flesh.scale.set(1 + flat * .55, 1 - flat, 1 + flat * .45);
    return now;
  }
  /** 눌린 몸을 바로 편다(다른 곳에서 몸을 움직이기 시작할 때) */
  ease(): void { this.dip = 0; this.rise = 9; this.flesh.scale.setScalar(1); }

  /** 걷는다. 서 있다가 떠나고, 돌고, 멈춰 발을 모으는 것까지 이어진다. to: 몸이 실제로 움직이는 빠르기(모형 단위/초) */
  walk(dt: number, to: Motion, t: number, eyes: CatEyes = 'play'): void {
    this.gait.update(dt, to);
    this.show(t, eyes);
  }

  private show(t: number, eyes: CatEyes): void {
    this.now = 'walk';
    const s = SEATS.walk, g = this.gait, { rig, spot } = this, phase = t % 7.4, sin = Math.sin;
    rig.pose(g);
    for (const [n, m] of this.bodies) { m.visible = n === 'walk' || n === 'ink_walk'; m.scale.set(1, 1, 1); }
    const expression = blink(eyes, phase);
    for (const [n, m] of this.eyes) m.visible = n === expression;
    const left = pulse(phase, 1.12, .14), right = pulse(phase, 4.83, .16);
    for (const w of this.ears) { w[0] = left; w[1] = right; }
    this.foldedRims[0].morphTargetInfluences![0] = left;
    this.foldedRims[1].morphTargetInfluences![0] = right;
    const h = g.head;
    this.head.position.set(s.head[0] + h.x + sin(h.yaw) * .55, s.head[1] + h.y, s.head[2] + (Math.cos(h.yaw) - 1) * .55);
    this.head.rotation.set(h.pitch, h.yaw, h.roll, 'YXZ');
    rig.follow('chest', s.collar, spot);
    this.collar.visible = true;
    this.collar.position.copy(spot);
    this.collar.rotation.set(s.lean, g.chest.yaw * .6 + h.yaw * .4, g.chest.roll, 'YXZ');
    const strap = this.collar.getObjectByName('strap')!, bell = this.collar.getObjectByName('bell')!;
    strap.scale.set(s.ring, s.ring, 1);
    bell.scale.setScalar(1);
    bell.position.set(g.bell.x * .55, -.17 + g.bell.y, s.ring + .20);
    bell.rotation.set(-s.lean, 0, g.bell.x * 1.6);
    // 꼬리는 세운 채, 밑동은 엉덩이를 따라가고 끝으로 갈수록 한 박자씩 늦게 반대로 흔들린다
    const last = s.tail.length - 1, tau = 2 * Math.PI;
    s.tail.forEach((p, i) => {
      const k = i / last, at = this.tailAt[i];
      rig.follow('hips', p, spot);
      const stiff = 1 - .55 * k, late = g.phase - .10 - .15 * i;
      at[0] = p[0] + (spot.x - p[0]) * stiff - k ** 1.3 * g.go * .26 * sin(tau * late) - k * k * g.bend * 1.5 + k ** 1.6 * .10 * sin(t * 1.7 - i * .7);
      at[1] = p[1] + (spot.y - p[1]) * stiff + k * k * g.go * .05 * sin(tau * 2 * (g.phase - .07 * i));
      at[2] = p[2] + (spot.z - p[2]) * stiff + k * k * g.go * .07 * sin(tau * 2 * (g.phase - .1 - .07 * i));
    });
    this.tail.bend(this.tailAt, t, 0);
    this.tail.mesh.position.x = 0;
  }

  get current(): CatPose { return this.now; }
}
