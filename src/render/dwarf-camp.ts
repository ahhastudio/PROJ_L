// 설원의 드워프 야영지. 무너진 옛 성 앞에서 꺼져 가는 모닥불 하나에 모여 떨고 있고, 가는 연기가 멀리서도 보인다.
// 마법사의 불이 닿으면 모닥불이 활활 타오르고, 드워프들은 몸을 녹인 뒤 용사의 집 쪽으로 이사를 떠난다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GAME_DATA } from '../sim/data';
import { DwarfModel, loadDwarf, MINER, type DwarfLook } from './dwarf-model';
import { makeEmbers } from './ending/blaze';
import { RelicGift } from './elves';
import { box, cone, cyl, glowing, limb, part } from './models';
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
  const ux = HOME.x / FAR, uy = HOME.y / FAR;
  const put = (v: THREE.Vector3, across: number, up: number, out: number): void => { v.set(-ux * out + uy * across, up, uy * out + ux * across); };
  const warm = smoothstep(t, .18, CAMP_WARM + .45), gift = smoothstep(t, CAMP_CHEER - .52, CAMP_GIFT + .5);
  const leave = smoothstep(t, CAMP_LEAVE - .46, CAMP_SECONDS);
  const kick = Math.sin(Math.PI * smoothstep(t, CAMP_BOOM, CAMP_BOOM + .46));
  put(eye, 31 - 39 * warm + 10 * gift + 18 * leave, 36 - 14 * warm + 7 * gift + 9 * leave,
    102 - 37 * warm + 13 * gift + 6 * kick + 29 * leave);
  put(look, 2 - 2 * warm, 17 - 9 * warm + 8 * gift - 7 * leave, 9 - 11 * warm + 10 * gift + 39 * leave);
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

/** 박음질한 천막, 밧줄과 말뚝, 눈 쌓인 처마. */
export function tent(x: number, z: number, r: number, color: number, snowy: boolean): Geo[] {
  const h = 1.48*r, wood = 0x77432b, brass = 0xf4ae37, snow = 0xf6fbff;
  const out: Geo[] = [
    part(cyl(r*.82, r, h*.35, 10),color,{x,y:h*.175,z}),
    part(cyl(r*.96, r*1.02, h*.12, 10),0x492f38,{x,y:h*.06,z}),
    part(cyl(r*.98, r, h*.04, 10),brass,{x,y:h*.126,z}),
    part(cone(r*1.08,h*.74,10),color,{x,y:h*.70,z}),
    part(cyl(r*1.04,r*1.09,r*.061,10),brass,{x,y:h*.34,z}),
    part(cyl(r*.047,r*.054,h*.38,6),wood,{x,y:h*1.08,z}),
    part(ball(r*.092,1),brass,{x,y:h*1.29,z}),
    part(box(r*.44,r*.21,.5),color,{x:x+r*.23,y:h*1.18,z,rz:-.12}),
    part(box(r*.59,r*.67,r*.24),0x321f30,{x,y:r*.33,z:z+r*.89}),
    part(box(r*.63,r*.084,r*.29),wood,{x,y:r*.69,z:z+r*.91}),
    part(box(r*.6,r*.08,r*.39),0xb8784a,{x,y:.68,z:z+r}),
  ];
  for(const s of [-1,1]) {
    out.push(part(cyl(.7,.93,r*.79,7),wood,{x:x+s*r*.29,y:r*.35,z:z+r,rz:s*.23}),
      part(box(.91,r*.69,1.7),brass,{x:x+s*r*.225,y:r*.34,z:z+r*.997,rz:s*.22}),
      limb([[x+s*r*.76,r*.77,z],[x+s*r,r*.32,z+4],[x+s*r*1.34,1.4,z+9]],()=>.32,0xe3b67f,6,4),
      part(cyl(.81,1,4.6,6),wood,{x:x+s*r*1.34,y:2.1,z:z+9,rz:-s*.25}));
  }
  for (let i=0;i<10;i++) {
    const a=(i+.5)*Math.PI/5;
    out.push(part(box(1, r*.49, 1),wood,{x:x+r*.91*Math.sin(a),y:r*.25,z:z+r*.91*Math.cos(a),ry:a}));
    if (snowy) out.push(part(ball(1,1),snow,{x:x+r*.62*Math.sin(a),y:h*.64,z:z+r*.62*Math.cos(a),sx:.23*r,sy:.073*r,sz:.17*r,ry:a,rx:.77}));
  }
  if (snowy) out.push(part(cone(r*.75,h*.52,10),snow,{x,y:h*.84,z}),
    part(ball(1,1),snow,{x:x-r*.8,y:0,z:z+r*.36,sx:r*.6,sy:r*.22,sz:r*.52}));
  return out;
}

/** 광차와 장작더미는 모닥불 양옆에만 놓아 드워프들이 뛰어갈 길을 비운다. */
function supplies(): Geo[] {
  const out: Geo[] = [], steel=0x38405b, brass=0xffbb43, snow=0xf3faff;
  const cart: Geo[] = [];
  for (let j=0;j<3;j++) cart.push(part(box(13.5+j*.55,2.15,10+j*.4),j%2?0x9e522a:0xbd7238,{y:4.5+j*2.36}));
  for (const y of [3.5,10.62]) cart.push(part(box(15.8,1.14,11.9),steel,{y}));
  for (const x of [-5.35,5.35]) for(const sign of [-1,1]) {
    const z=sign*5.55;
    cart.push(part(box(1.28,7.1,.86),steel,{x,y:7,z}),
      part(cyl(2.85,2.85,1.35,12),steel,{x,y:2.85,z,rx:Math.PI/2}),
      part(cyl(1.93,1.93,1.5,12),0xa86a46,{x,y:2.85,z,rx:Math.PI/2}),
      part(cyl(.87,.87,1.86,8),brass,{x,y:2.85,z,rx:Math.PI/2}),
      part(ball(.48,1),brass,{x,y:8.7,z:z+sign*.47}));
  }
  for(let i=0;i<10;i++){
    const x=4.8*Math.sin(i*2.4), z=3*Math.cos(i*2.4), y=11+3*rnd(i,6);
    cart.push(part(new THREE.IcosahedronGeometry(2.92,0),[0x4e657b,0x2392bc,0xe3892c][i%3],{x,y:y-1,z,ry:i}),
      part(new THREE.OctahedronGeometry(1.95),i%2?0x68e5ff:0xffd950,{x,y:y+1,z,sy:1.55,rz:.5*Math.sin(i)}));
  }
  out.push(...cart.map(piece=>piece.rotateY(-.37).translate(45,0,4)));
  function log(x:number,y:number,z:number,r:number,l:number) {
    out.push(part(cyl(r,r,l,10),0x77432a,{x,y,z,rx:Math.PI/2}));
    for(const sign of [-1,1]) {
      const end=z+sign*l*.5;
      out.push(part(cyl(r*.8,r*.8,.28,10),0xeab56c,{x,y,z:end,rx:Math.PI/2}),
        part(cyl(r*.43,r*.43,.42,9),0xb46a39,{x,y,z:end,rx:Math.PI/2}),
        part(cyl(r*1.04,r*1.04,.76,10),0x532c29,{x,y,z:end-sign*l*.18,rx:Math.PI/2}));
    }
    out.push(part(ball(1,1),snow,{x,y:y+r*.85,z:z-l*.17,sx:r*.86,sy:.5,sz:l*.29}));
  }
  for(const s of [-1,1]) log(s*31,2.45,9,2.55,17);
  for(let i=0;i<6;i++) log(-44+[0,-4,4,-2,2,0][i],i<3?2:i<5?5.5:9,-6,2,13+rnd(i,4)*4);
  // 장작을 패던 도끼
  out.push(part(cyl(3.8,4.25,5.4,10),0x784225,{x:-43,y:2.7,z:9}),
    part(cyl(3.38,3.4,.36,10),0xefbe7a,{x:-43,y:5.4,z:9}),
    part(cyl(.65,.75,13,7),0xb5642e,{x:-45,y:11,z:9,rz:.48}),
    part(box(5,4,1.5),steel,{x:-43,y:7.1,z:9,rz:.38}),
    part(box(4.6,1.2,1.6),0xc8d5e1,{x:-43,y:5.9,z:9,rz:.38}));
  return out;
}

export class DwarfCampView {
  readonly group = new THREE.Group();
  /** 이사를 떠나면 사라지는 것들 */
  private readonly camp = new THREE.Group();
  private readonly fire = blaze(6.3, 18.5);
  private readonly sparks = makeEmbers(48);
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
      ...supplies(),
    ], .32));
    const snow = 0xf6fbff;
    this.frost = body([[0, 13.6, 0, 3.4], [-6, 3.2, 6, 3.4], [7, 3, 4, 3], [-4, 8, 3, 2.2], [4.6, 7.4, 2.6, 2]].map(([x, y, z, r]) => part(ball(1, 1), snow, { x, y, z, sx: r, sy: r * .5, sz: r })), .25);
    camp.add(this.frost, this.fire, this.ember, this.sparks);
    this.fire.children[1].position.z += 1.25;
    this.fire.children[2].position.z += 1.86;
    const color = new THREE.Color();
    (this.sparks.material as THREE.MeshBasicMaterial).color.setHex(0xffffff);
    for (let i = 0; i < this.sparks.count; i++) {
      this.sparks.setColorAt(i, color.setHex(i < 16 ? 0xfff9ed : i % 2 === 0 ? 0xffbc39 : 0xffee82));
    }
    this.fire.position.set(0, 1, 1.8); this.ember.position.set(0, 1, 5);
    this.glow = new THREE.Mesh(halo(40), new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, vertexColors: true, depthWrite: false, fog: false }));
    this.glow.position.y = .5;
    camp.add(this.glow);

    this.bolt.add(glowing(ball(5, 2), 0xfff0a0), glowing(ball(7, 2), 0xff8a1e));
    const shine = (this.bolt.children[1] as typeof this.glow).material;
    shine.transparent = true; shine.opacity = .6; shine.depthWrite = false;
    for (let i = 1; i <= 5; i++) {
      const tail = glowing(ball(4.5 - i * .72, 1), i % 2 ? 0xffbe37 : 0xfff1a6, { z: i * 4.7, y: i * 1.85 });
      this.bolt.add(tail);
    }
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
    this.gems = [0xffd23a, 0xffc12e, 0x56e0ff, 0xff5a8a, 0x8aff7a].map((c, i) => new Burst(hoard, i < 2 ? 16 : 7, c, i < 2 ? 3.6 : 4.5, false));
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
    this.fire.visible = this.sparks.visible = on;
    if (on) {
      const rise = Math.max(.2, pop(lit * 1.9)), kick = Math.exp(-(((lit - .14) / .14) ** 2));
      const wide = .84 + .24 * kick + .05 * Math.sin(9 * t);
      this.fire.scale.set(wide, (.88 * rise + .69 * kick) * (1 + .08 * Math.sin(t * 11)), wide);
      this.fire.children.forEach((tongue, i) => {
        tongue.rotation.z = .1 * Math.sin(6 * t + i * 1.8);
        tongue.scale.y = 1 + .14 * Math.sin(8 * t + i * 2.1);
      });
      // 통나무 위의 눈이 튀고, 잔불이 대류를 따라 올라간다.
      for (let i = 0; i < this.sparks.count; i++) {
        const snow = i < 16, a = i * 2.4;
        const u = snow ? Math.min(1, lit / .62) : (lit * (.63 + .45 * rnd(i, 2)) + rnd(i, 3)) % 1;
        const r = snow ? 4 + 13 * u : 2 + 7 * rnd(i, 5) + 2 * Math.sin(u * 6 + a);
        const h = snow ? 6 + 28 * u * (1 - u) - 6 * u : 4 + u * (12 + 16 * rnd(i, 7));
        PUFF.position.set(r * Math.sin(a), h, r * Math.cos(a));
        PUFF.rotation.set(0, a, .4 * Math.sin(t * 5 + a));
        const size = snow ? 1.15 * (1 - u) : .42 * Math.sin(Math.PI * u) * smoothstep(lit, 0, .32);
        PUFF.scale.set(size, snow ? size : size * 2.1, size);
        PUFF.updateMatrix();
        this.sparks.setMatrixAt(i, PUFF.matrix);
      }
      this.sparks.instanceMatrix.needsUpdate = true;
    }
    // 꺼질 듯 말 듯한 불씨
    this.ember.visible = !on;
    const weak = .55 + .3 * Math.sin(clock * 3.1) + .16 * Math.sin(clock * 11);
    this.ember.scale.set(.6 + .4 * weak, Math.max(.15, weak), .6 + .4 * weak);
    this.frost.visible = lit < .25;
    this.frost.position.y = on ? -30 * lit * lit : 0;
    this.glow.material.opacity = on ? .62 * Math.min(1, lit * 5) * (1 + .12 * Math.sin(clock * 12)) : .1 * weak;
    this.glow.scale.setScalar(on ? .32 + .88 * smoothstep(lit, 0, .49) : .32);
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
    this.gems.forEach((b, i) => b.show(spill >= 0 ? Math.min(1, spill / 1.12) : 1, (i - 2) * 10, 20, 30));
    this.gift.update(scene ? t - CAMP_GIFT + .1 : -1);
    this.tribe.forEach((d, i) => {
      const a = TRIBE[i][0] * Math.PI / 180, g = d.group, own = clock + i * .37;
      g.visible = near;
      if (!near) return;
      const stagger = (i * 5 % 7) * .024, startled = lit - stagger, cheer = t - CAMP_CHEER - stagger;
      const recoil = smoothstep(startled, 0, .23), warm = smoothstep(startled, .4, .92);
      const r = RING + 4 * recoil - 5 * warm + 3 * smoothstep(cheer, -.18, .31);
      const x = r * Math.sin(a), z = r * Math.cos(a), side = Math.sign(x);
      const away = clamp((t - CAMP_LEAVE - (2 - Math.floor(i / 2)) * .12 - (i % 2) * .08) / 1.4, 0, 1);
      g.position.set(x, 0, z);
      g.rotation.y = Math.atan2(-x, -z) * (1 - smoothstep(cheer, -.26, .16));
      if (startled < 0) d.pose('shiver', own);
      else if (t < CAMP_WARM + stagger) {
        d.pose('stand', own);
        g.position.y = (4 + (i % 3)) * Math.sin(Math.PI * clamp(startled / .42, 0, 1));
      } else if (cheer < 0) d.pose('warm', own);
      else if (cheer < 2 / 1.9) d.pose('cheer', cheer);
      else if (away <= 0) d.pose(i < 2 || t > CAMP_LEAVE - .8 - stagger ? 'wave' : 'stand', own);
      else {
        // 앞줄부터 두 줄로 모여 통나무 사이를 빠져나간다.
        const turn = smoothstep(away, 0, .4);
        const lane = side * (17 + 4 * Math.sin(away * Math.PI));
        g.position.set(lerp(x, lane, turn), 0, z + 132 * away);
        g.rotation.y = Math.atan2(g.position.x - x, 21) * (1 - turn) + side * .1 * Math.cos(away * Math.PI) * turn;
        d.pose('run', own);
      }
    });
  }
}
