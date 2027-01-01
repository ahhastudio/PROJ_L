// 둘·셋 합동기 열 가지가 나는 동안 끌고 가는 저마다의 효과. 회오리는 바람과 나뭇잎, 불바퀴는 불똥, 성검은 깃털, 해는 졸음, 자명종은 소리 고리, 등불은 번개를 낸다.
// 알갱이는 기술과 함께 나아가다 조금씩 뒤처진다. 땅에 세워 두면 빠를 때 한 프레임 만에 지나쳐 보이지 않는다.
import * as THREE from 'three';
import type { FxShape } from './toon-fx';

const TAU = Math.PI * 2;
const WHITE = 0xffffff, WIND = 0xd9fff2, TEAL = 0x5fe0c0, LEAF = 0x7cc64a, LEAF_B = 0xc7a63c, FIRE = 0xff8a1f, FIRE_B = 0xffd24a, FIRE_C = 0xf0401a, SMOKE = 0x8a7a86;
const GOLD = 0xffd45e, FEATHER = 0xfffaf0, ICE = 0x8fe4ff, VIOLET = 0xa884ff;
const CANDY = [0xffe04a, 0xff8ab0, 0x8adcff, 0xb8f080];

/** 알갱이 하나. 자리는 세계 좌표와 높이(m), 속도는 화면 좌표 방향(m/s) */
export interface TrailBit {
  wx: number; wy: number; h: number; color: number; life: number; vx: number; vy: number; vz: number;
  shape: FxShape; s0: number; s1: number; grav: number; op: number; turn?: number;
}
export interface TrailSink {
  bit(b: TrailBit): void;
  /** 팔랑이며 함께 나는 잎과 깃털 */
  leaf(wx: number, wy: number, h: number, vx: number, vy: number, vz: number, size: number, color: number, life: number): void;
}
interface Spot { ahead?: number; right?: number; up?: number }
interface Way { life: number; s0: number; s1: number; va?: number; vr?: number; vu?: number; grav?: number; op?: number; turn?: number }

const R = Math.random;
const mid = (): number => R() * 2 - 1;
const pick = (n: number): number => Math.floor(R() * n);

export class UnionTrail {
  /** 등불의 번개. 몸과 함께 움직인다(앞은 -z) */
  readonly bolts?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly due = [0, 0, 0, 0];
  private wx = 0;
  private wy = 0;
  private h = 0;
  private fx = 0;
  private fy = 1;
  private k = 1;
  private redraw = 0;
  private turn = 0;

  constructor(private readonly id: string, private readonly out: TrailSink) {
    if (id !== 'sword_mage_priest') return;
    const geo = new THREE.BufferGeometry();
    for (const name of ['position', 'color']) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(MAX_BOLT * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.bolts = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
    this.bolts.frustumCulled = false;
  }

  /** 초당 rate번 가운데 이번 프레임의 몫만큼 부른다 */
  private each(slot: number, dt: number, rate: number, act: (n: number) => void): void {
    this.due[slot] += dt * rate;
    const n = Math.min(8, Math.floor(this.due[slot]));
    this.due[slot] = Math.min(1, this.due[slot] - n);
    for (let i = n; i > 0; i--) act(i);
  }

  /** 기술의 가운데에서 (앞, 오른쪽, 위)만큼 떨어진 알갱이. 속도는 기술에서 본 것(m/s) */
  private bit(shape: FxShape, color: number, { ahead = 0, right = 0, up = 0 }: Spot, { life, s0, s1, va = 0, vr = 0, vu = 0, grav = 0, op = 1, turn }: Way): void {
    const { k, fx, fy } = this, star = shape === 'star', along = va * k, side = vr * k, a = ahead * k, r = right * k;
    if (shape === 'ember') { s0 *= .45; s1 *= .45; }      // 불똥 그림은 칸을 꽉 채워 그려져 있다
    if (star) s0 *= 1.7;      // 가느다란 네모별은 밝은 하늘에 묻힌다
    this.out.bit({
      wx: this.wx + fx * a + fy * r, wy: this.wy + fy * a - fx * r, h: Math.max(star ? .15 + .45 * s0 * k : .15, this.h + up * k),
      color, shape, life, s0: s0 * k, s1: s1 * k, vx: fx * along + fy * side, vy: vu * k, vz: -(fy * along - fx * side), grav: grav * k, op, turn,
    });
  }

  private leafy(color: number, { ahead = 0, right = 0, up = 0 }: Spot, size: number, life: number, va: number, vr: number, vu: number): void {
    const { k, fx, fy } = this, along = va * k, side = vr * k, a = ahead * k, r = right * k;
    this.out.leaf(this.wx + fx * a + fy * r, this.wy + fy * a - fx * r, Math.max(.4, this.h + up * k), fx * along + fy * side, vu * k, -(fy * along - fx * side), size * k, color, life);
  }

  /** 몸이 맺히는 순간 한꺼번에 터뜨린다 */
  burst(): void { for (let i = 0; i < 4; i++) this.due[i] += 7; }

  /**
   * t: 몸의 동작 시각(초). 날과 종의 흔들림에 맞춘다. moved: 이번 프레임에 나아간 거리(m), scale: 기술의 크기.
   * 새 알갱이도 이번 프레임에 함께 실려 가므로 그만큼 뒤에서 낸다.
   */
  update(dt: number, t: number, wx: number, wy: number, h: number, bearing: number, moved: number, scale: number): void {
    this.h = h; this.k = scale;
    this.fx = Math.sin(bearing); this.fy = Math.cos(bearing);
    this.wx = wx - this.fx * moved; this.wy = wy - this.fy * moved;
    this.emit[this.id]?.(dt, t);
  }

  private readonly emit: Record<string, (dt: number, t: number) => void> = {
    // 회오리: 둘레를 휘도는 바람과 위로 뿜는 나뭇잎
    sword_archer: (dt) => {
      this.each(0, dt, 46, n => {
        const k = R(), a = R() * TAU, r = 1.5 + k * 4.4, v = 15 + 7 * k, c = Math.cos(a), s = Math.sin(a);
        this.bit('star', n % 2 ? TEAL : WIND, { ahead: s * r, right: c * r, up: -1.8 + k * 6.4 }, { life: .32, s0: 1.5, s1: .1, va: c * v, vr: -s * v, vu: 3 });
      });
      this.each(3, dt, 5, () => this.bit('shock', TEAL, { ahead: -.5, up: 1.8 }, { life: .4, s0: 5, s1: 12.5, vu: 2 }));
      this.each(1, dt, 26, () => { const c = Math.cos(R() * TAU); this.leafy(R() < .7 ? LEAF : LEAF_B, { right: c * 3.8, up: 1 + R() * 4 }, 2.6 + R() * 1.6, 1.1, -5 - R() * 7, c * (6 + R() * 6), 4 + R() * 5); });
      this.each(2, dt, 16, () => { const a = R() * TAU; this.bit('puff', WIND, { ahead: Math.sin(a) * 1.8, right: Math.cos(a) * 1.8, up: -1.9 }, { life: .5, s0: 1.3, s1: 3.1, va: -9, vr: Math.cos(a) * 11, vu: 2.5 }); });
    },
    // 불바퀴: 날끝에서 도는 쪽으로 뿌려지는 불똥
    sword_mage: (dt, t) => {
      this.each(0, dt, 90, () => {
        const a = -t * 3.25 + this.turn++ % 6 * TAU / 6 + mid() * .16, r = 3.3 + R() * .5, v = 9 + R() * 7, c = Math.cos(a), s = Math.sin(a);
        this.bit('ember', [FIRE_B, FIRE, FIRE_C][this.turn % 3], { ahead: -.4, right: c * r, up: 1.54 + s * r }, { life: .42 + R() * .2, s0: 1.9, s1: .2, va: -11, vr: s * v + c * 3, vu: -c * v + s * 3 });
      });
      this.each(1, dt, 14, () => this.bit('puff', SMOKE, { ahead: -1.5, right: mid() * 2.2, up: 1.5 + mid() * 2.2 }, { life: .5, s0: .7, s1: 2, va: -26, vr: mid() * 2, vu: 4, op: .6 }));
    },
    // 날개 성검: 날개에서 흩날리는 깃털, 칼끝의 광채
    sword_priest: (dt) => {
      this.each(0, dt, 26, () => { const side = this.side(), k = .3 + .7 * R(); this.leafy(R() < .7 ? FEATHER : GOLD, { ahead: -.6, right: side * 6.6 * k, up: .8 + 3.2 * k }, 3.6 + R() * 1.6, 1.2, -4 - R() * 6, side * (2 + R() * 4), 4 + R() * 4); });
      this.each(1, dt, 30, () => { const side = this.side(); this.bit('star', R() < .5 ? GOLD : WHITE, { ahead: -.3, right: side * (1 + 5.6 * R()), up: .2 + 3 * R() }, { life: .4, s0: 1.3, s1: .1, va: -18, vr: side * 2, vu: 2 }); });
      this.each(3, dt, 3.5, () => this.bit('shock', GOLD, { ahead: -.2, up: 2 }, { life: .5, s0: 3, s1: 11 }));
      this.each(2, dt, 5, () => this.bit('flare', WHITE, { ahead: .4, up: 4.4 }, { life: .26, s0: 2, s1: 6.4 }));
    },
    // 유성우: 아홉 발마다 끌리는 불티와 연기
    archer_mage: (dt) => {
      this.each(0, dt, 46, () => { const x = (this.turn++ % 9 - 4) * 1.48; this.bit('ember', this.turn % 2 ? FIRE : FIRE_B, { ahead: -4.5, right: x + mid() * .3, up: mid() * .4 }, { life: .4, s0: .8, s1: .1, va: -20, vr: mid() * 1.6, vu: 1 + R() * 3 }); });
      this.each(1, dt, 18, () => this.bit('puff', SMOKE, { ahead: -6, right: (pick(9) - 4) * 1.48, up: .2 }, { life: .5, s0: .8, s1: 2.2, va: -22, vu: 3, op: .7 }));
    },
    // 별빛 화살: 화살을 감아 도는 두 줄기 별과 앞에서 갈라지는 빛
    archer_priest: (dt, t) => {
      this.each(0, dt, 44, () => {
        const a = t * 11 + this.turn++ % 2 * Math.PI - R() * dt * 11, c = Math.cos(a), s = Math.sin(a);
        this.bit(this.turn % 9 ? 'star' : 'popStar', this.turn % 2 ? ICE : WHITE, { right: c * 3.1, up: 1.25 + s * 3.1 }, { life: .5, s0: 1.5, s1: .2, va: -15, vr: c * 1.5, vu: s * 1.5 });
      });
      this.each(1, dt, 6, () => this.bit('shock', WHITE, { ahead: .5, up: 1.25 }, { life: .42, s0: 3, s1: 11, va: -4 }));
    },
    // 졸린 해: 둥실둥실 떠오르는 Zzz와 따뜻한 햇살
    mage_priest: (dt) => {
      this.each(0, dt, 3.6, () => { const side = this.side(); this.bit('nap', WHITE, { ahead: -.2, right: side * (1.8 + R()), up: 2 + R() * .8 }, { life: 1.1, s0: 1.5, s1: 3.8, va: -5, vr: side * (2.2 + R() * 2), vu: 4.2, turn: side * .14 - .05 }); });
      this.each(1, dt, 26, () => { const a = R() * TAU, c = Math.cos(a), s = Math.sin(a); this.bit('star', R() < .6 ? GOLD : 0xffa9d8, { right: c * 2.7, up: .85 + s * 2.7 }, { life: .55, s0: 1.1, s1: .1, va: -9, vr: c * 5, vu: s * 5 }); });
      this.each(2, dt, 3, () => this.bit('shock', GOLD, { ahead: -.3, up: .85 }, { life: .7, s0: 2.6, s1: 8.4 }));
    },
    // 폭탄: 심지에서 튀는 불꽃과 꼬불거리는 연기
    sword_archer_mage: (dt, t) => {
      const hop = t * 1.08 % 1, lift = 4 * hop * (1 - hop) * 1.65, sway = Math.sin(t * 9);
      this.each(0, dt, 60, () => { const a = R() * Math.PI, v = 5 + R() * 8; this.bit('star', R() < .5 ? FIRE_B : WHITE, { right: .95, up: 2.75 + lift }, { life: .34 + R() * .15, s0: 1.4, s1: .1, va: -4, vr: Math.cos(a) * v, vu: Math.sin(a) * v, grav: 14 }); });
      this.each(1, dt, 17, () => this.bit('puff', SMOKE, { ahead: -.4, right: .95 + .7 * sway, up: 3.1 + lift }, { life: .9, s0: 1, s1: 3, va: -8, vr: 1.6 * sway, vu: 4, op: .8 }));
    },
    // 자명종: 양쪽 종에서 번갈아 퍼지는 소리 고리와 느낌표
    sword_archer_priest: (dt) => {
      this.each(0, dt, 9, () => { const side = this.side(); this.bit('shock', side > 0 ? GOLD : 0xff8a7a, { ahead: -.2, right: side * 1.7, up: 2.9 }, { life: .5, s0: 1.6, s1: 9, vr: side * 5, vu: 2 }); });
      this.each(1, dt, 7, () => { const side = pick(2) * 2 - 1; this.bit('bang', WHITE, { right: side * (2.4 + R()), up: 3 + R() }, { life: .55, s0: 2.1, s1: 2.6, va: -4, vr: side * (7 + R() * 4), vu: 5 + R() * 3, grav: 10, turn: -side * .35 }); });
      this.each(2, dt, 22, () => { const side = pick(2) * 2 - 1; this.bit('star', GOLD, { right: side * 2.6, up: .6 + mid() * 2 }, { life: .28, s0: 1.1, s1: .1, va: -8, vr: side * (9 + R() * 5), vu: mid() * 4 }); });
    },
    // 등불: 사방으로 튀는 번개와 보랏빛 불씨
    sword_mage_priest: (dt) => {
      if ((this.redraw -= dt) <= 0) { this.redraw = .045; this.strike(); }
      this.each(0, dt, 40, () => { const a = R() * TAU, r = 1.2 + R() * 1.6, c = Math.cos(a), s = Math.sin(a); this.bit('star', R() < .5 ? VIOLET : GOLD, { right: c * r, up: s * r }, { life: .4, s0: 1.2, s1: .1, va: -16, vr: c * 5, vu: s * 5 + 2 }); });
      this.each(1, dt, 5, () => this.bit('shock', VIOLET, { ahead: -.3 }, { life: .34, s0: 2, s1: 8, op: .7 }));
    },
    // 큰 별: 무지개를 따라 쏟아지는 별사탕
    archer_mage_priest: (dt) => {
      this.each(0, dt, 30, () => { const a = R() * TAU, r = .6 + R() * 2, c = Math.cos(a), s = Math.sin(a); this.bit('popStar', CANDY[this.turn++ % 4], { ahead: -1, right: c * r, up: s * r }, { life: .65 + R() * .2, s0: 2.1, s1: .4, va: -12, vr: c * 7, vu: 4 + s * 6, grav: 13 }); });
      this.each(1, dt, 34, () => { const a = R() * TAU, c = Math.cos(a), s = Math.sin(a); this.bit('star', R() < .4 ? WHITE : CANDY[pick(4)], { right: c * 3, up: s * 3 }, { life: .35, s0: 1.3, s1: .1, va: -14, vr: c * 3, vu: s * 3 }); });
    },
  };

  private side(): 1 | -1 { return this.turn++ % 2 ? 1 : -1; }

  /** 등불에서 땅과 옆으로 갈라지는 번개를 새로 그린다: 먹선, 보라, 흰 심 */
  private strike(): void {
    const geo = this.bolts!.geometry, pos = geo.getAttribute('position') as THREE.BufferAttribute, col = geo.getAttribute('color') as THREE.BufferAttribute, back = new THREE.Vector3(0, 0, 1);
    let n = 0;
    const count = 3 + pick(2);
    for (let b = 0; b < count; b++) {
      const side = b % 2 * 2 - 1;
      const from = new THREE.Vector3(side * .9, mid() * 1.1, 0);
      const to = b < 2 ? new THREE.Vector3(side * (2.6 + R() * 3.4), -Math.min(4.2, this.h / Math.max(.1, this.k)), mid() * 1.5)
        : new THREE.Vector3(side * (4 + R() * 3), 1.4 + R() * 3.4, mid());
      const across = to.clone().sub(from).cross(back).normalize();
      const at = Array.from({ length: BOLT_STEPS + 1 }, (_, i) => from.clone().lerp(to, i / BOLT_STEPS).addScaledVector(across, i % BOLT_STEPS ? mid() * .75 : 0));
      for (const [wide, z, color] of BOLT_LAYERS) for (let i = 0; i < BOLT_STEPS; i++) {
        const p = at[i], q = at[i + 1], way = q.clone().sub(p).normalize(), side3 = way.clone().cross(back).normalize();
        const wa = wide * (1 - .75 * i / BOLT_STEPS), wb = wide * (1 - .75 * (i + 1) / BOLT_STEPS);
        const foot = p.clone().addScaledVector(way, -wa * .5);
        for (const [o, w] of [[foot, wa], [foot, -wa], [q, wb], [q, wb], [foot, -wa], [q, -wb]] as const) {
          pos.setXYZ(n, o.x + side3.x * w, o.y + side3.y * w, o.z + side3.z * w + z);
          col.setXYZ(n++, color.r, color.g, color.b);
        }
      }
    }
    geo.setDrawRange(0, n);
    pos.needsUpdate = col.needsUpdate = true;
  }
}

const BOLT_STEPS = 6, MAX_BOLT = 4 * 3 * BOLT_STEPS * 6;
const BOLT_LAYERS: readonly (readonly [wide: number, z: number, color: THREE.Color])[] = [
  [.46, 0, new THREE.Color(0x1d0f55)], [.32, .03, new THREE.Color(0xa884ff)], [.17, .06, new THREE.Color(0xfffbe0)],
];
