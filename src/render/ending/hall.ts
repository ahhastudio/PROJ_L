// 마왕의 왕좌 방: 뾰족 아치가 겹겹이 이어지는 어두운 성당. 달려오는 광선이 기둥과 천장을 훑으며 비추고,
// 마지막에 뒷벽이 뚫려 새벽빛이 들어온다. 왕좌 앞 바닥이 원점, 입구는 +z.
import * as T from 'three';
import { box, cone, cyl, limb, merge, part } from '../models';
import { addOutline, toonMaterial } from '../toon';
import { FRAG_TAIL, fxTime } from '../toon-fx';
import { fx, GUARDIAN_DYES, rnd } from './fx';

const BAY = 24, BAYS = 10, CROSS = 52, HALF = 25, SPRING = 33, TOP = 60, AISLE = 47;
/** 왕좌 단의 높이, 왕좌의 자리와 앉는 높이(m) */
export const DAIS = 3.2, SEAT = { y: 6.4, z: -11 } as const;
const STONE = 0x5b3a6e, SHADE = 0x3a2350, LIP = 0x7f5590, GOLD = 0xffb63e, RED = 0xa8143a, IRON = 0x1f1229, EMBER = 0xff6a2a;
/** 마왕을 넘어 뒷벽을 뚫는 자리 */
export const HOLE_Y = 17;

/** 뾰족 아치의 곡선: k 0(왼쪽 기둥 위) .. 1(오른쪽 기둥 위) */
function arch(k: number, half = HALF, spring = SPRING, top = TOP): readonly [number, number] {
  // 두 원호가 꼭대기에서 만난다
  const a = (1 - Math.abs(k * 2 - 1)) * Math.PI / 3;
  return [Math.sign(k - .5) * half * (2 * Math.cos(a) - 1), spring + (top - spring) * Math.sin(a) / Math.sin(Math.PI / 3)];
}

/** 끝이 뾰족한 창 모양 판 */
function lancet(w: number, h: number): T.ShapeGeometry {
  const s = new T.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h - w * .95);
  s.quadraticCurveTo(w / 2, h - w * .3, 0, h); s.quadraticCurveTo(-w / 2, h - w * .3, -w / 2, h - w * .95); s.closePath();
  return new T.ShapeGeometry(s, 8);
}

/** 한 칸: 기둥 한 쌍, 가로지르는 아치, 곁 복도의 벽과 창, 깃발과 화로. */
function bay(): { stone: T.BufferGeometry; glow: T.BufferGeometry } {
  const stone: T.BufferGeometry[] = [], glow: T.BufferGeometry[] = [];
  const rib = (z0: number, z1: number, r: number, color: number) => {
    const pts = Array.from({ length: 13 }, (_, i) => { const [x, y] = arch(i / 12); return [x, y, T.MathUtils.lerp(z0, z1, i / 12)] as const; });
    stone.push(limb(pts, () => r, color, 30, 6));
  };
  rib(0, 0, 1.5, LIP); rib(0, BAY, .7, STONE); rib(BAY, 0, .7, STONE);
  for (const s of [-1, 1]) {
    const x = s * HALF;
    stone.push(part(box(10, 2.2, 10), SHADE, { x, y: 1.1 }), part(box(8.4, 2.4, 8.4), LIP, { x, y: 3.2 }), part(cyl(2.7, 3.1, 27, 10), STONE, { x, y: 17.6 }));
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3 + Math.PI / 6;
      stone.push(part(cyl(.72, .82, 27, 7), i % 2 ? LIP : STONE, { x: x + Math.cos(a) * 3.3, y: 17.6, z: Math.sin(a) * 3.3 }));
    }
    stone.push(part(cyl(5.6, 3.3, 3.6, 8), LIP, { x, y: 32 }), part(cyl(4.3, 4.3, .9, 8), GOLD, { x, y: 17 }), part(box(9.6, 1.5, 9.6), SHADE, { x, y: 34.4 }));
    // 기둥머리에서 안쪽을 내려다보는 뿔
    for (const q of [-1, 1]) stone.push(limb([[x - s * 3.4, 31, q * 2], [x - s * 6.6, 32, q * 3.4], [x - s * 7.4, 35.4, q * 3.2]], t => 1.05 * (1 - t) + .06, 0xe8c79a, 8, 6));
    // 기둥과 기둥을 잇는 아치
    const side = Array.from({ length: 9 }, (_, i) => { const [z, y] = arch(i / 8, BAY / 2 - 3, 29, 41); return [x, y, z + BAY / 2] as const; });
    stone.push(limb(side, () => 1.1, LIP, 22, 6));
    // 곁 복도의 벽: 창을 끼운 틀
    const wall = s * AISLE;
    stone.push(part(box(2, 60, BAY), 0x2c1a3e, { x: wall + s, y: 30, z: BAY / 2 }), part(cyl(1.6, 1.9, 44, 7), STONE, { x: wall - s, y: 22 }));
    const glass = [0xc42b58, 0xff7a34, 0x7a2f9e];
    for (const dz of [-4.4, 4.4]) {
      glow.push(part(lancet(6, 24), glass[0], { x: wall - s * .1, y: 9, z: BAY / 2 + dz, ry: -s * Math.PI / 2 }));
      glow.push(part(lancet(3.6, 17), glass[1], { x: wall - s * .2, y: 11, z: BAY / 2 + dz, ry: -s * Math.PI / 2 }));
      glow.push(part(lancet(1.5, 10), 0xffd97a, { x: wall - s * .3, y: 13, z: BAY / 2 + dz, ry: -s * Math.PI / 2 }));
      for (const y of [15, 21.5]) stone.push(part(box(.5, .45, 6.4), IRON, { x: wall - s * .5, y, z: BAY / 2 + dz }));
      stone.push(part(box(.5, 24, .45), IRON, { x: wall - s * .5, y: 20, z: BAY / 2 + dz }));
    }
    glow.push(part(new T.CircleGeometry(2.6, 12), glass[2], { x: wall - s * .2, y: 38, z: BAY / 2, ry: -s * Math.PI / 2 }), part(new T.CircleGeometry(1.4, 6), glass[1], { x: wall - s * .3, y: 38, z: BAY / 2, ry: -s * Math.PI / 2 }));
    // 화로
    stone.push(part(cyl(1.9, .8, 1.6, 9), IRON, { x: s * 15, y: 6.2, z: 12 }), part(cyl(.34, .5, 5.6, 6), IRON, { x: s * 15, y: 2.8, z: 12 }), part(cyl(1.7, 2.1, .7, 9), GOLD, { x: s * 15, y: .35, z: 12 }), part(cyl(2.05, 2.05, .4, 9), GOLD, { x: s * 15, y: 7, z: 12 }));
    glow.push(part(cyl(1.65, 1.65, .3, 9), 0xffd15c, { x: s * 15, y: 7.1, z: 12 }));
  }
  return { stone: merge(stone), glow: merge(glow) };
}

function throne(): { stone: T.BufferGeometry; glow: T.BufferGeometry } {
  const p: T.BufferGeometry[] = [], g: T.BufferGeometry[] = [], z = SEAT.z;
  // 다섯 단
  for (let i = 0; i < 4; i++) {
    const w = 52 - i * 6, d = 30 - i * 3.2, y = DAIS / 4;
    p.push(part(box(w, y, d), i % 2 ? LIP : STONE, { y: y * (i + .5), z: -d / 2 - 1.5 - i * 1.5 }), part(box(w + .3, .16, .3), GOLD, { y: y * (i + 1), z: -1.4 - i * 1.5 }));
  }
  p.push(part(box(13, SEAT.y - DAIS, 9), 0x6d1238, { y: (SEAT.y + DAIS) / 2 - .4, z: z - .5 }), part(box(11.4, 1, 8.4), RED, { y: SEAT.y - .5, z: z - .1 }), part(box(13.4, .7, 9.4), GOLD, { y: DAIS + .4, z: z - .5 }));
  // 등받이: 겹친 뾰족 판과 금테
  const back = (w: number, h: number, dz: number, c: number) => {
    const e = new T.ExtrudeGeometry(new T.Shape([[-w / 2, 0], [w / 2, 0], [w * .56, h * .7], [w * .2, h * .84], [0, h], [-w * .2, h * .84], [-w * .56, h * .7]].map(([a, b]) => new T.Vector2(a, b))), { depth: 1.2, bevelEnabled: false });
    p.push(part(e, c, { y: SEAT.y - 1, z: z - 6 + dz }));
  };
  back(17.5, 27, 0, GOLD); back(16, 25, .3, IRON); back(12.6, 21, .7, RED); back(8, 14.5, 1, 0x7e0f30);
  for (const s of [-1, 1]) {
    // 등받이에서 솟는 두 뿔
    p.push(limb([[s * 7, 24, z - 5], [s * 13, 30, z - 5.5], [s * 15.5, 38, z - 5], [s * 12.6, 45, z - 4]], t => 2.3 * (1 - t) + .1, 0xf0d2a2, 18, 9));
    p.push(part(box(2.6, 5, 9), IRON, { x: s * 7.6, y: SEAT.y + 1.6, z: z + .3 }), part(box(3, .9, 10), GOLD, { x: s * 7.6, y: SEAT.y + 4.3, z: z + .3 }));
    p.push(part(new T.IcosahedronGeometry(1.7, 1), 0xf0d2a2, { x: s * 7.6, y: SEAT.y + 4.6, z: z + 5.2 }), part(cone(.5, 1.7, 6), IRON, { x: s * 8.6, y: SEAT.y + 6.4, z: z + 5, rz: -s * .5 }), part(cone(.5, 1.7, 6), IRON, { x: s * 6.6, y: SEAT.y + 6.4, z: z + 5, rz: s * .5 }));
    for (const q of [-.62, .62]) g.push(part(new T.OctahedronGeometry(.36), EMBER, { x: s * 7.6 + q, y: SEAT.y + 4.7, z: z + 6.6 }));
    // 양옆의 휘장
    for (let i = 0; i < 7; i++) {
      const x = s * (13.5 + i * 2.6);
      p.push(part(cyl(1.5, 1.9, 48, 7), i % 2 ? RED : 0x7e0f30, { x, y: 24 + DAIS, z: -31 + (i % 2) * .9 }));
    }
    p.push(part(cyl(.8, .8, 22, 8), GOLD, { x: s * 21, y: 51.4, z: -29.6, rz: Math.PI / 2 }));
    p.push(limb([[s * 31, 40, -28], [s * 26, 33, -26.6], [s * 19, 31, -26.6], [s * 13, 33, -28]], t => 1.4 + .9 * Math.sin(t * Math.PI), GOLD, 16, 7));
  }
  p.push(part(new T.OctahedronGeometry(2.8), 0xff9a3a, { y: SEAT.y + 25.4, z: z - 4.6, sz: .5, sy: 1.35 }));
  // 교차부: 큰 아치 하나가 양옆을 받치고, 높은 창 셋이 벽을 채운다
  for (const s of [-1, 1]) {
    const side = Array.from({ length: 13 }, (_, i) => { const [q, y] = arch(i / 12, 41, 6, 43); return [s * HALF, y, 9 + q] as const; });
    p.push(limb(side, () => 1.8, LIP, 34, 7), part(box(2, 66, CROSS + 36), 0x2c1a3e, { x: s * (AISLE + 1), y: 33, z: CROSS / 2 - 18 }));
    for (const wz of [-18, 6, 30]) {
      const ry = -s * Math.PI / 2, x = s * AISLE;
      g.push(part(lancet(11, 38), 0xa3245a, { x: x - s * .1, y: 6, z: wz, ry }), part(lancet(7.4, 29), 0xf0662e, { x: x - s * .2, y: 9, z: wz, ry }), part(lancet(3.4, 18), 0xffd070, { x: x - s * .3, y: 12, z: wz, ry }));
      p.push(part(box(.6, 38, .6), IRON, { x: x - s * .6, y: 24, z: wz }), part(cyl(1.7, 2.1, 46, 8), STONE, { x: x - s * 1.2, y: 23, z: wz + 12 }));
      for (const y of [13, 21, 29]) p.push(part(box(.6, .6, 11.6), IRON, { x: x - s * .6, y, z: wz }));
    }
  }
  // 뒷벽과 장미창의 틀
  p.push(part(box(2 * AISLE + 4, 66, 3), 0x2c1a3e, { y: 33, z: -35 }), part(new T.TorusGeometry(10.4, 1.1, 8, 40), LIP, { y: 46, z: -33 }));
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    p.push(part(box(.6, 10, .6), IRON, { x: Math.sin(a) * 5, y: 46 + Math.cos(a) * 5, z: -33, rz: -a }));
    g.push(part(new T.CircleGeometry(1.9, 9), i % 3 === 0 ? 0xffc04e : i % 3 === 1 ? 0xd12a5c : 0x8d3bc0, { x: Math.sin(a + .26) * 7.4, y: 46 + Math.cos(a + .26) * 7.4, z: -33.3 }));
  }
  g.push(part(new T.CircleGeometry(3.1, 12), 0xffd97a, { y: 46, z: -33.2 }), part(new T.CircleGeometry(10.2, 32), 0x641d5e, { y: 46, z: -33.45 }));
  return { stone: merge(p), glow: merge(g) };
}

/** 뾰족 천장의 둥근 면과 바닥, 양탄자. */
function shell(): T.BufferGeometry {
  const from = -36, to = CROSS + BAY * BAYS + 10, out: T.BufferGeometry[] = [];
  const at: number[] = [], idx: number[] = [];
  for (let i = 0; i <= 24; i++) { const [x, y] = arch(i / 24, HALF + 1, SPRING + 1, TOP + 2); at.push(x, y, from, x, y, to); if (i < 24) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  const vault = new T.BufferGeometry();
  vault.setAttribute('position', new T.Float32BufferAttribute(at, 3)); vault.setIndex(idx); vault.computeVertexNormals();
  out.push(part(vault, 0x2a1840));
  for (const s of [-1, 1]) out.push(part(box(AISLE - HALF + 2, 2, to - from), 0x24143a, { x: s * (AISLE + HALF) / 2, y: 44, z: (to + from) / 2 }));
  // 돌바닥: 크기는 같고 빛깔만 조금씩 다른 판
  const tile = 6, tones = [0x4a2d5c, 0x412652, 0x523465, 0x3b224b];
  for (let z = from; z < to; z += tile) for (let x = -48; x < 48; x += tile) {
    const n = rnd(x + 100, z), k = Math.floor(n * 4);
    out.push(part(new T.PlaneGeometry(tile - .16, tile - .16), tones[k], { x: x + tile / 2, y: .02 + .05 * n, z: z + tile / 2, rx: -Math.PI / 2 }));
  }
  out.push(part(new T.PlaneGeometry(100, to - from), 0x1c0f28, { y: -.04, z: (to + from) / 2, rx: -Math.PI / 2 }));
  out.push(part(box(13, .22, to), RED, { y: .1, z: to / 2 - 1 }), part(box(14.6, .18, to), GOLD, { y: .06, z: to / 2 - 1 }), part(box(10.6, .24, to), 0xb81c42, { y: .11, z: to / 2 - 1 }));
  for (let z = 10; z < to; z += 16) out.push(part(new T.CylinderGeometry(2.6, 2.6, .1, 4), GOLD, { y: .25, z }), part(new T.CylinderGeometry(1.9, 1.9, .12, 4), 0x7e0f30, { y: .27, z }));
  return merge(out);
}

/** 화로의 불: 카메라를 보는 판에 갈라지는 불길. */
function flames(at: readonly (readonly [number, number, number, number])[]): T.Mesh<T.BufferGeometry, T.ShaderMaterial> {
  const g = new T.InstancedBufferGeometry(), plane = new T.PlaneGeometry(1, 1.6).translate(0, .62, 0);
  g.setAttribute('position', plane.getAttribute('position')); g.setAttribute('uv', plane.getAttribute('uv')); g.setIndex(plane.index);
  g.setAttribute('spot', new T.InstancedBufferAttribute(new Float32Array(at.flat()), 4)); g.instanceCount = at.length;
  return fx(g, { uGust: { value: 0 } }, /* glsl */ `
attribute vec4 spot; uniform float uGust; varying float vId;
void main() {
  vP = position; vUv = uv; vN = vec3(0.,0.,1.); vV = vN; vId = spot.x+spot.z*.37;
  vec4 mv = modelViewMatrix*vec4(spot.xyz,1.);
  mv.xy += position.xy*spot.w*(1.+.2*uGust)+vec2(uGust*uv.y*uv.y*spot.w*.6*sign(spot.x),0.);
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`, /* glsl */ `
varying float vId;
void main() {
  vec2 p = vUv; p.x = (p.x-.5)*2.;
  float n = fbm(vec3(p.x*1.6,p.y*2.3-uTime*3.4,vId)), fine = n3(vec3(p.x*5.,p.y*6.-uTime*6.,vId+4.));
  float w = (1.-p.y)*.95*smoothstep(-.02,.24,p.y)-abs(p.x+.5*(n-.5)*p.y*2.)+.42*(n-.42)+.16*(fine-.5);
  if (w < .06) discard;
  vec3 col = w > .52 ? vec3(1.,.96,.68) : w > .3 ? vec3(1.,.72,.2) : w > .13 ? vec3(1.,.36,.1) : vec3(.62,.08,.17);
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}

/** 뚫린 벽 너머의 새벽하늘. */
function dawn(): T.Mesh<T.BufferGeometry, T.ShaderMaterial> {
  return fx(new T.PlaneGeometry(240, 130), { uOpen: { value: 0 } }, `void main() { vec3 q = position;
  vec4 mv = modelViewMatrix*vec4(q,1.); vP = position; vUv = uv; vN = vec3(0.,0.,1.); vV = vN; gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`, /* glsl */ `
uniform float uOpen;
void main() {
  float y = vUv.y, n = fbm(vec3(vP.x*.035+uTime*.04,vP.y*.11,2.));
  vec3 col = mix(vec3(1.,.66,.42),vec3(1.,.83,.6),smoothstep(.28,.4,y));
  col = mix(col,vec3(.56,.74,.9),smoothstep(.4,.62,y));
  float cloud = smoothstep(.55,.565,n+.1*(1.-abs(y-.46)*3.)), lit = smoothstep(.62,.635,n+.1*(1.-abs(y-.46)*3.));
  col = mix(col,vec3(1.,.8,.68),cloud); col = mix(col,vec3(1.,.95,.86),lit);
  float sun = length(vP.xy-vec2(9.,-13.));
  col = mix(col,vec3(1.,.9,.62),(1.-smoothstep(8.6,9.,sun))*.6);
  col = mix(col,vec3(1.,.99,.9),1.-smoothstep(5.6,6.,sun));
  gl_FragColor = vec4(mix(vec3(1.),col,uOpen),1.);
  ${FRAG_TAIL}`);
}

/** 뚫린 벽에서 비껴 드는 빛의 기둥. */
function shafts(): T.Mesh<T.BufferGeometry, T.ShaderMaterial> {
  const parts: T.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const g = new T.PlaneGeometry(1, 1, 1, 10).translate(0, -.5, 0), p = g.getAttribute('position'), x = (i - 3) * 5.2 + 2 * rnd(i, 2), wide = 2.4 + 3.4 * rnd(i, 5);
    for (let j = 0; j < p.count; j++) {
      const k = -p.getY(j), w = p.getX(j) * wide * (1 + 1.1 * k);
      p.setXYZ(j, x * (1 + .45 * k) + w, 27 - 3 * rnd(i, 7) - 27 * k, -31 + 62 * k);
    }
    parts.push(g);
  }
  return fx(merge(parts), { uGlow: { value: 0 } }, `void main() { vec3 q = position; ${'\n'}  vec4 mv = modelViewMatrix*vec4(q,1.); vP = position; vUv = uv; vN = vec3(0.,0.,1.); vV = vN; gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`, /* glsl */ `
uniform float uGlow;
void main() {
  float soft = 1.-pow(abs(vUv.x*2.-1.),2.), drift = .75+.25*n3(vec3(vP.x*.12,uTime*.3,1.));
  gl_FragColor = vec4(1.,.9,.66,uGlow*.3*soft*drift*smoothstep(0.,.3,vUv.y));
  ${FRAG_TAIL}`, { transparent: true, depthWrite: false, blending: T.AdditiveBlending });
}

export class ThroneHall {
  readonly root = new T.Group();
  /** 광선: 높이, 끝의 z, 밝기, 떨림 */
  readonly beam = { value: new T.Vector4(6, 500, 0, 0) };
  /** 뒷벽에 뚫린 구멍의 반지름, 새벽빛의 세기 */
  readonly hole = { value: 0 };
  readonly dawnlight = { value: 0 };
  private readonly fire;
  private readonly sky = dawn();
  private readonly rays = shafts();
  private readonly key = new T.DirectionalLight(0xffb98c, .62);
  private readonly fill = new T.HemisphereLight(0xa98cff, 0x7a2456, .82);

  constructor() {
    const stone = this.material(toonMaterial(0xffffff, { vertexColors: true })), glow = this.material(new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }));
    const b = bay(), at = new T.Matrix4();
    for (const [geo, mat] of [[b.stone, stone], [b.glow, glow]] as const) {
      const m = new T.InstancedMesh(geo, mat, BAYS);
      for (let i = 0; i < BAYS; i++) m.setMatrixAt(i, at.makeTranslation(0, 0, CROSS + i * BAY));
      m.frustumCulled = false;
      if (mat === stone) addOutline(m, .2);
      this.root.add(m);
    }
    const end = throne(), seat = new T.Mesh(end.stone, stone);
    addOutline(seat, .16);
    (seat.children[0] as T.Mesh).material = this.material(((seat.children[0] as T.Mesh).material as T.MeshBasicMaterial).clone(), true);
    const surface = new T.Mesh(shell(), stone);
    surface.material.side = T.DoubleSide;
    const spots: [number, number, number, number][] = [];
    for (let i = 0; i < BAYS; i++) for (const s of [-1, 1]) spots.push([s * 15, 6.9, CROSS + 12 + i * BAY, 4.6]);
    this.fire = flames(spots);
    this.sky.position.set(0, 30, -120);
    this.rays.renderOrder = 6;
    this.key.position.set(20, 46, 60);
    this.root.add(seat, new T.Mesh(end.glow, glow), surface, this.fire, this.sky, this.rays, this.key, this.fill);
    this.root.traverse(o => { o.castShadow = o.receiveShadow = false; });
  }

  /** 모든 돌에 같은 빛을 입힌다: 지나가는 광선이 층층이 밝히고, 뒷벽은 관통한 자리가 뚫린다. */
  private material<M extends T.Material>(m: M, outline = false): M {
    const compile = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.customProgramCacheKey = () => `throne-hall-${outline}-${key}`;
    m.onBeforeCompile = (s, gl) => {
      compile.call(m, s, gl);
      Object.assign(s.uniforms, { uBeamAt: this.beam, uHole: this.hole, uDawn: this.dawnlight, uTime: fxTime, uDyes: { value: GUARDIAN_DYES } });
      s.vertexShader = 'varying vec3 vHall;\n' + s.vertexShader.replace('#include <logdepthbuf_vertex>', '#include <logdepthbuf_vertex>\nvHall = (inverse(viewMatrix)*mvPosition).xyz;');
      s.fragmentShader = 'varying vec3 vHall; uniform vec4 uBeamAt; uniform float uHole, uDawn, uTime; uniform vec3 uDyes[4];\n' + s.fragmentShader.replace('#include <opaque_fragment>', `
        float heat = 0.;
        if (uHole > 0. && vHall.z < -1.) {
          vec2 q = vHall.xy-vec2(0.,${HOLE_Y.toFixed(1)});
          float a = atan(q.y,q.x), edge = length(q)-uHole*(1.+.09*sin(7.*a+1.)+.06*cos(17.*a)+.035*sin(41.*a))-.12*max(0.,vHall.z+24.);
          if (edge < 0.) discard;
          heat = (1.-smoothstep(0.,2.6,edge))*(1.-.62*uDawn);
        }
        ${outline ? '' : `
        vec3 n = normalize(cross(dFdx(vHall),dFdy(vHall)));
        n *= sign(dot(n,cameraPosition-vHall));
        if (uBeamAt.z > 0.) {
          vec3 to = vec3(-vHall.x,uBeamAt.x-vHall.y,max(0.,uBeamAt.y-vHall.z));
          float d = length(to), face = .22+.78*max(0.,dot(n,to/max(d,.01)));
          float lit = uBeamAt.z*face*(1.+uBeamAt.w)/(1.+pow(d/27.,2.4));
          // 만화처럼 층이 지는 빛
          lit = lit > .62 ? 1. : lit > .36 ? .66 : lit > .17 ? .34 : lit > .07 ? .14 : 0.;
          float turn = fract(atan(vHall.y-uBeamAt.x,vHall.x)/6.2831853+vHall.z*.012-uTime*1.4)*4.;
          vec3 dye = mix(vec3(1.,.78,.36),uDyes[int(turn)],.42*smoothstep(.25,.4,abs(fract(turn)-.5)));
          outgoingLight = outgoingLight*mix(vec3(1.),dye*vec3(3.4,2.9,2.5),lit)+dye*lit*lit*.16;
        }
        if (uDawn > 0.) {
          vec3 sun = vec3(0.,26.,-34.)-vHall; float d = length(sun), face = max(0.,dot(n,sun/d));
          float lit = uDawn*(.1+face)*(1.-smoothstep(30.,120.,d));
          lit = lit > .55 ? 1. : lit > .28 ? .62 : lit > .1 ? .28 : .08*uDawn;
          outgoingLight = outgoingLight*(.8+1.1*lit)+vec3(1.,.66,.36)*lit*.13;
        }`}
        outgoingLight = mix(outgoingLight,vec3(1.,.84,.45),heat);
        #include <opaque_fragment>`);
    };
    return m;
  }

  /** 광선이 없는 동안에도 멀리서 다가오는 빛이 어른거린다. */
  at(o: { y: number; tip: number; power: number; flicker?: number; hole?: number; dawn?: number; gust?: number }): void {
    this.beam.value.set(o.y, o.tip, o.power, o.flicker ?? 0);
    this.hole.value = o.hole ?? 0;
    const dawn = this.dawnlight.value = o.dawn ?? 0;
    this.sky.visible = this.hole.value > 0; this.sky.material.uniforms.uOpen.value = dawn;
    this.rays.visible = dawn > 0; this.rays.material.uniforms.uGlow.value = dawn;
    this.fire.material.uniforms.uGust.value = o.gust ?? 0;
    this.fire.visible = dawn <= 0;
    this.key.intensity = .62 + .3 * dawn; this.fill.intensity = .82 + .2 * dawn;
  }

  dispose(): void {
    this.root.traverse(o => {
      if (!(o instanceof T.Mesh)) return;
      if (o.name !== 'outline') o.geometry.dispose();
      if (o.name !== 'outline' || o.material.customProgramCacheKey().startsWith('throne-hall')) o.material.dispose();
      if (o instanceof T.InstancedMesh) o.dispose();
    });
  }
}
export const HALL_FOG = { color: 0x2b0f3a, haze: .82, scale: 190 } as const;
