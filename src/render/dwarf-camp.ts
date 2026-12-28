// 설원의 드워프 야영지. 무너진 옛 성 앞에서 꺼져 가는 모닥불 하나에 모여 떨고 있고, 가는 연기가 멀리서도 보인다.
// 마법사의 불이 닿으면 모닥불이 활활 타오르고, 드워프들은 몸을 녹인 뒤 용사의 집 쪽으로 이사를 떠난다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GAME_DATA } from '../sim/data';
import { DwarfModel, loadDwarf, MINER, type DwarfLook } from './dwarf-model';
import { RelicGift } from './elves';
import { box, cone, cyl, glowing, part } from './models';
import { toonMaterial } from './toon';
import { ball, body, Burst, rnd, type Geo } from './wonder-parts';

/** 불덩이가 모닥불에 닿는 때, 타오르는 때, 손을 녹이는 때, 만세를 부르는 때, 황금망치를 내어 주는 때, 떠나는 때, 끝(초) */
export const CAMP_IN = .5, CAMP_BOOM = .75, CAMP_WARM = 1.35, CAMP_CHEER = 2.5, CAMP_GIFT = 3.5, CAMP_LEAVE = 6.4, CAMP_SECONDS = 7.9;

/** 모닥불을 둘러싼 자리(집 쪽에서 잰 각도, 도)와 옷차림. 얼굴이 보이게 뒤쪽 반원에 모인다 */
const TRIBE: readonly (readonly [number, DwarfLook])[] = [
  [150, MINER], [-150, { beard: 0xf3ead6, tunic: 0xb8463a }], [108, { beard: 0x4a3328, tunic: 0x4a6fb0 }],
  [-108, { beard: 0xf0b83c, tunic: 0x7a5aa8 }], [66, { beard: 0xb9bcc6, tunic: 0xd08a34 }], [-66, { beard: 0x8c4a2a, tunic: 0x3f8f96 }],
];
/** 야영지의 크기: 드워프가 마당 광부와 같은 키(고블린보다 조금 크고 오크보다 작다)가 되는 배율, 불이 붙는 장면의 배율, 폐성의 배율 */
const SMALL = .19, SCENE = .455, RUIN = .7;
const RING = 21, DWARF = 6.6, NEAR = 1500, PUFFS = 46;
const { clamp, lerp, smoothstep } = THREE.MathUtils, PUFF = new THREE.Object3D();
/** 0에서 1로 튀어 오르며 넘쳤다가 가라앉는다 */
const pop = (u: number): number => u <= 0 ? 0 : 1 + Math.exp(-u * 5) * Math.cos(u * 15) * 1.1 - Math.exp(-u * 14) * 2.1;

/** 불꽃 한 겹: 가운데 큰 혀와 옆으로 휜 작은 혀 둘. 밑은 통통하고 끝은 뾰족하다. */
function tongues(r: number, tall: number): Geo {
  const one = (rr: number, h: number, dx: number, lean: number): Geo => {
    const g = new THREE.LatheGeometry([0, .1, .24, .4, .58, .78, 1].map((u, i) => new THREE.Vector2(rr * [.62, .92, 1, .82, .5, .2, 0][i], h * u)), 12);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) { const u = p.getY(i) / h; p.setX(i, p.getX(i) + dx + lean * u * u + rr * .22 * Math.sin(u * 5)); }
    return g;
  };
  return mergeGeometries([one(r, tall, 0, r * .25), one(r * .56, tall * .56, -r * .62, -r * .5), one(r * .5, tall * .66, r * .66, r * .55)])!;
}
export function blaze(r: number, tall: number): THREE.Group {
  const f = new THREE.Group();
  for (const [k, h, color] of [[1, 1, 0xff6a16], [.68, .68, 0xffb52a], [.36, .4, 0xfff3b0]] as const) {
    const tongue = glowing(tongues(r * k, tall * h), color, { z: r * (1 - k) * 1.1 });
    (tongue.material as THREE.MeshBasicMaterial).fog = false;
    f.add(tongue);
  }
  return f;
}
/** 눈밭에 번지는 불빛: 가운데가 진하고 가장자리는 투명하다 */
function halo(r: number): THREE.BufferGeometry {
  const g = new THREE.RingGeometry(.01, r, 40, 4).rotateX(-Math.PI / 2), p = g.getAttribute('position'), c = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) c.set([1, 1, 1, 1 - Math.hypot(p.getX(i), p.getZ(i)) / r], i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(c, 4));
  return g;
}
/** 불꽃 모양 그림(높이 약 39) */
function flameShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, -15); s.bezierCurveTo(-14, -15, -17, -2, -11, 7); s.bezierCurveTo(-9, 3, -7, 2, -6, 1);
  s.bezierCurveTo(-7, 11, -2, 17, 3, 24); s.bezierCurveTo(3, 15, 8, 12, 12, 5); s.bezierCurveTo(18, -5, 13, -15, 0, -15);
  return s;
}
/** 모닥불처럼 세운 장작. r: 밑동이 벌어진 반지름 */
export function campLogs(r: number, x = 0, z = 0): Geo[] {
  const out: Geo[] = [];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + .3, long = r * 2.5;
    for (const log of [part(cyl(r * .17, r * .21, long, 7), i % 2 ? 0xa2663a : 0x86502c), part(cyl(r * .18, r * .18, r * .16, 7), 0xe7b981, { y: long / 2 })]) {
      log.rotateX(-.42); log.rotateY(a); log.translate(x + r * .56 * Math.sin(a), long * .45, z + r * .56 * Math.cos(a)); out.push(log);
    }
  }
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; out.push(part(new THREE.IcosahedronGeometry(r * .36, 0), i % 2 ? 0x7d7a8c : 0x65627a, { x: x + Math.sin(a) * r * 1.5, y: r * .14, z: z + Math.cos(a) * r * 1.5, ry: i, sy: .8 })); }
  return out;
}

const HOME = GAME_DATA.wonders.find(w => w.id === 'dwarf')!, FAR = Math.hypot(HOME.x, HOME.y);
/** 집 쪽에서 모닥불을 보는 카메라. eye와 look은 야영지를 원점으로 한 화면 좌표(m)로 채운다. */
export function campCamera(t: number, eye: THREE.Vector3, look: THREE.Vector3): { x: number; y: number } {
  const ux = HOME.x / FAR, uy = HOME.y / FAR, u = smoothstep(t, CAMP_WARM, CAMP_CHEER);
  const put = (v: THREE.Vector3, across: number, up: number, out: number): void => { v.set(-ux * out + uy * across, up, uy * out + ux * across); };
  put(eye, 8, lerp(38, 27, u), lerp(128, 92, u) - 3 * t);
  put(look, 0, lerp(26, 14, u), 0);
  eye.multiplyScalar(SCENE); look.multiplyScalar(SCENE);
  return { x: HOME.x, y: HOME.y };
}

/** 무너진 옛 성. 가운데가 뚫려 있어 길을 막지 않는다. */
function ruin(): Geo[] {
  const stone = 0x536781, dark = 0x29253d, gold = 0xc98d2c, snow = 0xf6fbff, out: Geo[] = [];
  const cap = (x: number, y: number, z: number, r: number): void => { out.push(part(ball(1, 1), snow, { x, y, z, sx: r, sy: r * .32, sz: r })); };
  // 부서진 성벽: 가운데로 갈수록 낮다
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
    const x = s * (52 + i * 15), h = (12 + i * (s < 0 ? 9 : 5.5)) * (.75 + .6 * rnd(i, s + 3)), z = -92 - i * 3;
    out.push(part(box(15.5, h, 20), i % 2 ? stone : 0x47597a, { x, y: h / 2, z, rz: .03 * s }));
    cap(x, h, z, 10);
    if (i % 3 === 0) out.push(part(box(16.5, 5, 21.5), gold, { x, y: h * .55, z }));
  }
  // 부러진 두 탑과 떨어진 꼭대기
  for (const [x, z, r, h, tilt] of [[-168, -116, 20, 128, .04], [160, -112, 19, 62, -.05], [-96, -150, 11, 168, -.05]] as const) {
    out.push(part(cyl(r * .86, r, h, 9), dark, { x, y: h / 2, z, rz: tilt }), part(cyl(r * .95, r * .95, 7, 9), gold, { x, y: h * .7, z, rz: tilt }));
    for (let i = 0; i < 5; i++) { const a = i * 1.26, k = 8 + 18 * rnd(i, r); out.push(part(box(r * .6, k, r * .4), dark, { x: x + Math.sin(a) * r * .6 - tilt * h / 2, y: h + k / 2 - 3, z: z + Math.cos(a) * r * .6, ry: a })); }
    cap(x - tilt * h / 2, h + 1, z, r * .75);
  }
  out.push(part(cyl(17, 19, 46, 9), dark, { x: 118, y: 15, z: -66, rz: 1.42, ry: .5 }), part(cyl(20, 20, 8, 9), gold, { x: 100, y: 16, z: -57, rz: 1.42, ry: .5 }));
  cap(118, 32, -66, 19);
  // 반쯤 묻힌 드워프 석상의 머리
  const hx = -92, hz = -58;
  out.push(part(ball(17, 1), 0xa39c92, { x: hx, y: 9, z: hz, rz: .4 }), part(cyl(18, 20, 9, 10), dark, { x: hx + 5, y: 19, z: hz, rz: -.35 }), part(cone(17, 15, 9), dark, { x: hx + 9, y: 29, z: hz, rz: -.35 }),
    part(cone(12, 32, 7), 0xcfc8bb, { x: hx - 5, y: 1, z: hz + 13, rx: 2.5 }), ...[-1, 1].map(k => part(cone(4.5, 24, 6), 0xf2ead8, { x: hx + 5 + k * 20, y: 27 - k * 7, z: hz, rz: -k * .6 - .35 })));
  cap(hx + 12, 37, hz, 9);
  for (let i = 0; i < 13; i++) { const a = rnd(i, 60), s = i % 2 ? 1 : -1; out.push(part(new THREE.DodecahedronGeometry(3 + 5 * rnd(i, 61), 0), i % 3 ? stone : 0x6f8098, { x: s * (46 + 110 * a), y: 2, z: -62 + 34 * rnd(i, 62), ry: i })); }
  return out;
}

/** 드워프의 천막. 눈이 얹혀 있다 */
export function tent(x: number, z: number, r: number, color: number, snowy: boolean): Geo[] {
  const h = r * 1.45, out = [part(cone(r, h, 6), color, { x, y: h / 2, z, ry: .5 }), part(cone(r * .42, h * .62, 3), 0x2b2433, { x, y: h * .3, z: z + r * .62, rx: -.5 }), part(cyl(r * .045, r * .045, h * .4, 5), 0x7a4c2c, { x, y: h * 1.06, z })];
  if (snowy) out.push(part(cone(r * .56, h * .54, 6), 0xf6fbff, { x, y: h * .755, z, ry: .5 }), part(ball(1, 1), 0xf6fbff, { x: x - r * .8, y: 0, z: z + r * .3, sx: r * .6, sy: r * .2, sz: r * .5 }));
  return out;
}

export class DwarfCampView {
  readonly group = new THREE.Group();
  /** 이사를 떠나면 사라지는 것들 */
  private readonly camp = new THREE.Group();
  private readonly fire = blaze(10, 36);
  private readonly ember = blaze(2.3, 6);
  private readonly bolt = new THREE.Group();
  /** 불을 바라는 생각풍선 */
  private readonly wish = new THREE.Group();
  private readonly wishFlame: THREE.Mesh;
  private readonly glow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** 뭉게연기와 그 테두리 */
  private readonly smoke: THREE.InstancedMesh;
  private readonly smokeLine: THREE.InstancedMesh;
  private readonly frost: THREE.Mesh;
  private readonly gems: Burst[];
  private readonly gift = new RelicGift('dwarf_king_hammer', [0, 16, 14], [0, 29, 18], 17);
  private tribe: DwarfModel[] = [];
  private loading?: Promise<void>;
  private gone = false;
  /** 카메라까지의 거리(m) */
  private far = 0;
  /** 장면의 시계(초). 장면이 아니면 -1 */
  private t = -1;
  /** 지금 날아가는 공격이 야영지에서 멈춘다. 아니면 카메라가 지나가는 동안 비켜 둔다 */
  solid = true;
  /** 몬스터를 키워 그리는 배율. 야영지도 함께 커져 드워프와 몬스터의 키 차이가 늘 같다 */
  big = 2.4;
  private readonly at = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();

  constructor() {
    const { group: g, camp } = this;
    const castle = body(ruin(), .5, 'stone');
    castle.scale.setScalar(RUIN);
    g.add(castle, camp, this.wish);
    camp.add(body([
      ...campLogs(6), ...tent(-46, -34, 17, 0xa8553f, true), ...tent(48, -36, 19, 0x4f6f8f, true),
      // 광석을 조금 실은 광차
      part(box(13, 7, 9), 0x8a5a36, { x: 47, y: 7, z: 4, ry: -.4 }), part(box(14.4, 1.6, 10.4), 0x4a4658, { x: 47, y: 11, z: 4, ry: -.4 }),
      ...[-1, 1].flatMap(a => [-1, 1].map(b => part(cyl(2.2, 2.2, 1.4, 9), 0x4a4658, { x: 47 + a * 4.6 + b * 1.8, y: 2.2, z: 4 + b * 4.6 - a * 1.8, rx: Math.PI / 2 }))),
      ...[0, 1, 2].map(i => part(new THREE.OctahedronGeometry(3.2, 0), i % 2 ? 0x56c8ff : 0xffc02e, { x: 44 + i * 3.4, y: 12.4, z: 4 + (i % 2) * 2, ry: i })),
      // 깔고 앉은 통나무
      ...[-1, 1].map(s => part(cyl(2.3, 2.3, 17, 8), 0x74452a, { x: s * 31, y: 2.2, z: 9, rx: Math.PI / 2, ry: 0 })),
    ], .32));
    const snow = 0xf6fbff;
    this.frost = body([[0, 13.6, 0, 3.4], [-6, 3.2, 6, 3.4], [7, 3, 4, 3], [-4, 8, 3, 2.2], [4.6, 7.4, 2.6, 2]].map(([x, y, z, r]) => part(ball(1, 1), snow, { x, y, z, sx: r, sy: r * .5, sz: r })), .25);
    camp.add(this.frost, this.fire, this.ember);
    this.fire.position.y = 1; this.ember.position.set(0, 1, 5);
    this.glow = new THREE.Mesh(halo(40), new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, vertexColors: true, depthWrite: false, fog: false }));
    this.glow.position.y = .5;
    camp.add(this.glow);

    this.bolt.add(glowing(ball(5, 2), 0xfff0a0), glowing(ball(7, 2), 0xff8a1e));
    const shine = (this.bolt.children[1] as typeof this.glow).material;
    shine.transparent = true; shine.opacity = .6; shine.depthWrite = false;
    camp.add(this.bolt);

    const flat = (geo: THREE.BufferGeometry, color: number, z: number): THREE.Mesh => glowing(geo, color, { z });
    const round = (r: number, sx = 1): THREE.BufferGeometry => new THREE.CircleGeometry(r, 36).scale(sx, 1, 1);
    this.wishFlame = flat(new THREE.ShapeGeometry(flameShape(), 8).scale(.33, .33, 1), 0xff7a1c, 1);
    const core = flat(new THREE.ShapeGeometry(flameShape(), 8).scale(.5, .5, 1), 0xffd25a, .3);
    core.position.y = -5; this.wishFlame.add(core); core.scale.setScalar(.33);
    this.wish.add(flat(round(11.2, 1.18), 0x2a2030, 0), flat(round(10.2, 1.2), 0xfffaf0, .5), this.wishFlame);
    for (const [x, y, r] of [[-9, -13, 2.4], [-12, -18, 1.4]] as const) { const a = flat(round(r + .7), 0x2a2030, 0), b = flat(round(r), 0xfffaf0, .5); a.position.set(x, y, 0); b.position.set(x, y, .5); this.wish.add(a, b); }
    for (const o of [...this.bolt.children, ...this.wish.children, core]) ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).fog = false;

    const puff = mergeGeometries([[0, 0, 0, .82], [.52, .3, .2, .5], [-.5, .22, .28, .54], [.1, .5, .3, .5], [-.12, -.35, .42, .5], [.2, .1, -.5, .55]].map(([x, y, z, r]) => ball(r, 2).translate(x, y, z)))!;
    const billow = toonMaterial(0xffffff), line = new THREE.MeshBasicMaterial({ color: 0x3f3852, side: THREE.BackSide, fog: false });
    billow.fog = false;
    this.smoke = new THREE.InstancedMesh(puff, billow, PUFFS);
    this.smokeLine = new THREE.InstancedMesh(puff, line, PUFFS);
    for (let i = 0; i < PUFFS; i++) this.smoke.setColorAt(i, new THREE.Color(i % 3 ? 0xa7a1bd : 0x918ba9));
    g.add(this.smoke, this.smokeLine);
    const hoard = new THREE.Group();
    hoard.scale.setScalar(.34);
    this.gems = [0xffd23a, 0xffc12e, 0x56e0ff, 0xff5a8a, 0x8aff7a].map((c, i) => new Burst(hoard, i < 2 ? 34 : 14, c, i < 2 ? 5 : 6, false));
    camp.add(hoard, this.gift.root);
    this.rest(false);
  }

  /** 드워프 모델을 받아 둔다. 못 받으면 드워프 없이 불만 붙는다. */
  prepare(): Promise<void> {
    return this.loading ??= loadDwarf().then(rig => {
      this.tribe = TRIBE.map(([, look]) => {
        const d = new DwarfModel(rig, look, false, false);
        d.group.scale.setScalar(DWARF);
        this.camp.add(d.group);
        return d;
      });
      this.paint(0);
    }).catch(() => { this.loading = undefined; });
  }

  /** 평소 모습으로. gone: 드워프들이 이사를 떠나 폐성만 남았다 */
  rest(gone: boolean): void {
    this.gone = gone;
    this.t = -1;
    this.camp.visible = !gone;
    this.wish.visible = this.smoke.visible = this.smokeLine.visible = false;
    this.paint(0);
  }

  /** 불이 닿은 장면을 시작한다. 시계는 seek로 옮긴다. */
  play(): void { void this.prepare(); this.t = 0; }
  seek(t: number): void { if (this.t >= 0) { this.far = 0; this.t = t; this.paint(t); } }

  update(t: number, camera?: THREE.Camera): void {
    this.group.visible = this.t >= 0 || this.solid || !camera || !this.inside(camera);
    if (this.t >= 0 || this.gone || !this.group.visible) return;       // 장면은 seek가 그린다
    this.far = camera ? this.group.getWorldPosition(this.at).distanceTo(camera.getWorldPosition(this.eye)) : 0;
    this.paint(t, this.far < NEAR);
  }

  /** 카메라가 모닥불 앞에서 폐성 뒤로 빠져나갈 때까지 */
  private inside(camera: THREE.Camera): boolean {
    const { x, y, z } = this.group.worldToLocal(camera.getWorldPosition(this.eye));
    return Math.abs(x) < 145 && y < 135 && z < 45 && z > -130;
  }

  /** 멀리서도 보이는 연기 기둥. 멀리서 볼수록 굵고 높게 그려 마당에서도 눈에 띈다. thin: 1이면 그대로, 0이면 사라진다 */
  private billow(clock: number, thin: number): void {
    this.smoke.visible = this.smokeLine.visible = thin > 0;
    if (!(thin > 0)) return;
    const far = smoothstep(this.far, 300, 2000), wide = 1 + 1.1 * far, tall = 1 + .3 * far;
    for (let i = 0; i < PUFFS; i++) {
      const u = (clock * .03 + i / PUFFS) % 1, r = (.9 + 50 * u ** .85) * wide * thin * Math.min(1, u * 14) * Math.min(1, (1 - u) * 3);
      PUFF.position.set((150 * u * u + 16 * u * Math.sin(i * 2.4)) * wide, 6 + 600 * tall * u ** 1.2, -20 * u + 14 * u * Math.cos(i * 1.7));
      PUFF.rotation.set(0, 0, i * 1.9 + clock * (i % 2 ? .12 : -.12));
      PUFF.scale.setScalar(Math.max(.001, r));
      PUFF.updateMatrix();
      this.smoke.setMatrixAt(i, PUFF.matrix);
      PUFF.scale.setScalar(Math.max(.001, r * 1.07 + .25));
      PUFF.updateMatrix();
      this.smokeLine.setMatrixAt(i, PUFF.matrix);
    }
    // 매번 이동하는 연기의 바깥 선까지 한 번만 재서 화면 밖에서는 두 겹 모두 생략한다.
    this.smokeLine.computeBoundingSphere();
    this.smoke.boundingSphere = this.smokeLine.boundingSphere;
    this.smoke.instanceMatrix.needsUpdate = this.smokeLine.instanceMatrix.needsUpdate = true;
  }

  private paint(clock: number, near = true): void {
    if (this.gone) return;
    const scene = this.t >= 0, t = scene ? clock : -1, lit = scene ? t - CAMP_BOOM : -1, on = lit >= 0;
    this.fire.visible = on;
    if (on) {
      const born = Math.max(.05, pop(lit * .9) + 1.3 * Math.exp(-lit * 3.2)), wide = Math.min(1.5, born);
      this.fire.scale.set(wide * (1 + .08 * Math.sin(clock * 9)), born * (1 + .13 * Math.sin(clock * 13)), wide);
    }
    // 꺼질 듯 말 듯한 불씨
    this.ember.visible = !on;
    const weak = .55 + .3 * Math.sin(clock * 3.1) + .16 * Math.sin(clock * 11);
    this.ember.scale.set(.6 + .4 * weak, Math.max(.15, weak), .6 + .4 * weak);
    this.frost.visible = lit < .25;
    this.frost.position.y = on ? -30 * lit * lit : 0;
    this.glow.material.opacity = on ? .62 * Math.min(1, lit * 5) * (1 + .12 * Math.sin(clock * 12)) : .1 * weak;
    this.glow.scale.setScalar(on ? 1.15 : .32);
    this.bolt.visible = scene && !on;
    if (this.bolt.visible) {
      const u = Math.min(1, t / CAMP_IN), rest = Math.max(0, (t - CAMP_IN) / (CAMP_BOOM - CAMP_IN));
      this.bolt.position.set(10 * (1 - u), lerp(40, 9, u) + 8 * Math.sin(Math.PI * u), lerp(118, 2, u));
      this.bolt.scale.setScalar(lerp(1.2, 1, u) * (1 - .6 * rest) * (1 + .1 * Math.sin(t * 60)));
    }
    this.wish.visible = near && !scene;
    this.camp.scale.setScalar(scene ? SCENE : SMALL * this.big);
    this.wish.position.set(17, 27 + 1.4 * Math.sin(clock * 2.2), 0);
    this.wishFlame.scale.setScalar(1 + .12 * Math.sin(clock * 5));
    this.billow(clock, on ? Math.max(0, 1 - lit * 2.5) : 1);
    const spill = scene ? t - CAMP_CHEER : -1;
    this.gems.forEach((b, i) => b.show(spill >= 0 ? Math.min(1, spill / 2.4) : 1, (i - 2) * 10, 20, 30));
    this.gift.update(scene ? t - CAMP_GIFT + .1 : -1);
    this.tribe.forEach((d, i) => {
      const a = TRIBE[i][0] * Math.PI / 180, g = d.group, own = clock + i * .37;
      g.visible = near;
      if (!near) return;
      const close = on ? smoothstep(lit, 0, .3) * 3.5 : 0, r = RING + close;       // 확 타오르면 한 발 물러난다
      const x = r * Math.sin(a), z = r * Math.cos(a), away = clamp((t - CAMP_LEAVE - i * .06) / 1.45, 0, 1);
      g.position.set(x, 0, z);
      g.rotation.y = Math.atan2(-x, -z);
      if (!on) d.pose('shiver', own);
      else if (t < CAMP_WARM) { d.pose('stand', own); g.position.y = 8 * Math.max(0, Math.sin(Math.PI * Math.min(1, lit / .42))); }
      else if (t < CAMP_CHEER) d.pose('warm', own);
      else if (away <= 0) { d.pose('cheer', own); g.rotation.y *= 1 - smoothstep(t, CAMP_CHEER, CAMP_CHEER + .3); }
      else {
        // 짐은 나중이고 우선 따뜻한 집 옆으로
        const side = Math.sign(x), tx = side * (24 + 6 * (i % 3)), tz = 140;
        g.position.set(lerp(x, tx, Math.min(1, away * 2)), 0, lerp(z, tz, away));
        g.rotation.y = Math.atan2((tx - x) * (away < .5 ? 2 : 0), tz - z);
        d.pose('run', own);
      }
    });
  }
}
