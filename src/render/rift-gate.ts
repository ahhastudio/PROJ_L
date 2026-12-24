// 몬스터가 쏟아지는 균열문: 계단 제단에서 솟은 흑요석 뿔 한 쌍이 소용돌이를 물고, 그 둘레를 룬 석판이 돈다.
// 꼭대기의 눈은 집 쪽을 노려보며 이따금 깜박인다. 하늘에는 문 위로 빛줄기와 구름 소용돌이가 떠 멀리서도 자리를 알린다.
import * as THREE from 'three';
import { fx } from './ending/fx';
import { cone, cyl, limb, merge, part } from './models';
import { group, newRig, type Rig } from './primitive-rigs';
import { addOutline, toonMaterial } from './toon';
import type { FxColors } from './toon-fx';

const VOID: FxColors = { hot: 0xfff0ff, warm: 0xff62dc, deep: 0x7426f2, ink: 0x190833 };
/** 소용돌이의 반지름과 가운데 높이(m) */
const R = 8.4, Y = 13.2;
const OBSIDIAN = 0x3b2a58, SLATE = 0x6a5a86, BONE = 0xe6d3b4, GOLD = 0xe0a43e;

/** 룬처럼 스스로 빛나는 조각 */
const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
const stone = toonMaterial(0xffffff, { vertexColors: true, emissive: 0x140822 });

function solid(parent: THREE.Object3D, parts: THREE.BufferGeometry[], line: number, mat: THREE.Material = stone): THREE.Mesh {
  const mesh = new THREE.Mesh(merge(parts), mat);
  if (line > 0) addOutline(mesh, line);
  parent.add(mesh);
  return mesh;
}
const gem = (color: number, x: number, y: number, z: number, w: number, h: number, rz = 0) =>
  part(new THREE.OctahedronGeometry(1), color, { x, y, z, sx: w, sy: h, sz: w * .7, rz });

/** 팔각 계단 제단과 그 위의 룬 고리, 바닥으로 번진 균열 */
function dais(parent: THREE.Object3D): void {
  const steps = [[12, 12.6, .5, .2, 0x4a3b66], [10.4, 11, .45, .6, 0x5b4a7b], [8.9, 9.4, .4, .98, 0x74629a]] as const;
  solid(parent, [
    ...steps.map(([a, b, h, y, c]) => part(cyl(a, b, h, 8), c, { y, ry: Math.PI / 8 })),
    // 모서리마다 부러진 돌기둥
    ...[0, 1, 2, 3].map(i => { const a = Math.PI / 4 + i * Math.PI / 2, h = [3.2, 2.4, 4.4, 3.6][i]; return part(cyl(.75, 1, h, 5), SLATE, { x: Math.cos(a) * 11.4, y: .6 + h / 2, z: Math.sin(a) * 11.4, rz: .1 * (i % 2 ? 1 : -1) }); }),
  ], .13);
  const runes: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; runes.push(part(new THREE.BoxGeometry(i % 2 ? .5 : 1.3, .08, .34), i % 2 ? 0xffb0f4 : 0xc65cff, { x: Math.sin(a) * 9.7, y: .86, z: Math.cos(a) * 9.7, ry: a })); }
  // 땅이 갈라진 자리: 문에서 멀어질수록 가늘어지는 꺾인 틈
  const crack: number[] = [];
  for (let i = 0; i < 11; i++) {
    let a = i / 11 * Math.PI * 2 + .3 * Math.sin(i * 5.1), r = 11.6, w = .75 + .35 * Math.sin(i * 2.3);
    const n = 3 + i % 3;
    for (let k = 0; k < n; k++) {
      const a2 = a + (k % 2 ? .13 : -.12) * (1 + .5 * Math.sin(i * 3 + k)), r2 = r + 3 + 1.4 * Math.sin(i * 7 + k), w2 = k === n - 1 ? 0 : w * .62;
      const p = (rr: number, aa: number, side: number) => [Math.sin(aa) * rr + Math.cos(aa) * side, .1, Math.cos(aa) * rr - Math.sin(aa) * side];
      crack.push(...p(r, a, -w), ...p(r, a, w), ...p(r2, a2, w2), ...p(r, a, -w), ...p(r2, a2, w2), ...p(r2, a2, -w2));
      a = a2; r = r2; w = w2;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(crack, 3));
  g.computeVertexNormals();
  runes.push(part(g, 0xb23dff));
  const lit = solid(parent, runes, 0, glow);
  (lit.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
}

/** 소용돌이를 물고 있는 한쪽 뿔. s: 오른쪽 1, 왼쪽 -1 */
function horn(parent: THREE.Object3D, s: number): void {
  const main = [[8.6, .8, 0], [11.4, 6.5, .3], [12, 13.5, .4], [9.8, 20.4, .7], [5, 25, 1.3], [1.9, 26.2, 1.9]].map(([x, y, z]) => [x * s, y, z] as const);
  const back = [[7.8, 1, -3], [12.2, 7, -3.4], [14.2, 13.4, -3.6], [14, 19.6, -3]].map(([x, y, z]) => [x * s, y, z] as const);
  const front = [[6.6, 1, 3.6], [9, 4.6, 4.8], [9.4, 8.4, 5.2], [7.9, 11.4, 5]].map(([x, y, z]) => [x * s, y, z] as const);
  const curve = new THREE.CatmullRomCurve3(main.map(p => new THREE.Vector3(...p)));
  const parts = [
    limb(main, t => 2.15 * (1 - t) ** .62 + .06, OBSIDIAN, 30, 7),
    limb(back, t => 1.35 * (1 - t) ** .7 + .04, 0x2c1f45, 18, 6),
    limb(front, t => 1.05 * (1 - t) ** .75 + .04, 0x4c3870, 16, 6),
  ];
  const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), e = new THREE.Euler(), lights: THREE.BufferGeometry[] = [];
  for (const t of [.17, .4, .63]) {
    // 금테와, 그 바깥으로 돋은 뼈 가시
    const p = curve.getPointAt(t), d = curve.getTangentAt(t), w = 2.15 * (1 - t) ** .62;
    e.setFromQuaternion(q.setFromUnitVectors(up, d));
    parts.push(part(cyl(w * 1.12, w * 1.18, .75, 7), GOLD, { x: p.x, y: p.y, z: p.z, rx: e.x, ry: e.y, rz: e.z }));
    const out = new THREE.Vector3(p.x, p.y - Y, 0).normalize();
    e.setFromQuaternion(q.setFromUnitVectors(up, out));
    parts.push(part(cone(w * .42, 3.4 - 1.6 * t, 5), BONE, { x: p.x + out.x * (w + .9), y: p.y + out.y * (w + .9), z: p.z, rx: e.x, ry: e.y, rz: e.z }));
  }
  for (const t of [.08, .28, .51, .73, .84]) {
    // 앞면에 박힌 룬 보석
    const p = curve.getPointAt(t), w = 2.15 * (1 - t) ** .62;
    lights.push(gem(0xff86ec, p.x, p.y, p.z + w * .95, .5 * w ** .5, .95 * w ** .5, s * (t - .4) * 1.4));
  }
  solid(parent, parts, .15);
  solid(parent, lights, .06, glow);
}

const TAIL = /* glsl */ `
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  vP = position; vUv = uv; vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;
const END = /* glsl */ `
  #include <logdepthbuf_fragment>
  #include <colorspace_fragment>
}`;

function vortex(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  // 뒤로 빨려 드는 깔때기. 옆에서 보아도 깊이가 있다
  const pts = Array.from({ length: 15 }, (_, i) => { const k = i / 14; return new THREE.Vector2(R * k, -5.6 * (1 - k) ** 2.2); });
  return fx(new THREE.LatheGeometry(pts, 72).rotateX(Math.PI / 2), { uTime: { value: 0 } }, 'void main() { vec3 q = position;\n' + TAIL, /* glsl */ `
void main() {
  float a = atan(vP.y,vP.x), r = length(vP.xy)/${R.toFixed(1)};
  float s = a+4.6*log(r+.1)+uTime*1.5;
  float arm = .5+.5*sin(s*4.+1.3*n3(vec3(vP.xy*.32,uTime*.6)));
  float mist = n3(vec3(cos(s)*2.4,sin(s)*2.4,r*5.-uTime));
  float v = arm*.5+mist*.62+.5*(1.-r)*(1.-r)-.22*smoothstep(.72,1.,r);
  vec3 col = v < .36 ? uInk : v < .5 ? mix(uInk,uDeep,.55) : v < .76 ? uDeep : v < .98 ? uWarm : uHot;
  if (r < .13+.025*sin(uTime*5.)+.03*mist) col = uHot;
  gl_FragColor = vec4(col,1.);
${END}`, {}, VOID);
}

/** 소용돌이 가장자리에서 바깥으로 핥아 나오는 불길 */
function corona(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  return fx(new THREE.RingGeometry(R - .5, R + 3.9, 96, 4), { uTime: { value: 0 } }, 'void main() { vec3 q = position;\n' + TAIL, /* glsl */ `
void main() {
  float r = length(vP.xy), a = atan(vP.y,vP.x)+uTime*.3+(r-${R.toFixed(1)})*.09, u = (r-${(R - .5).toFixed(1)})/4.4;
  float n = n3(vec3(cos(a)*5.2,sin(a)*5.2,u*1.5-uTime*1.8))*.75+n3(vec3(cos(a)*11.,sin(a)*11.,u*3.-uTime*2.6))*.4;
  float h = n*1.12-u;
  if (h < .1) discard;
  gl_FragColor = vec4(h < .19 ? uInk : h < .37 ? uDeep : h < .6 ? uWarm : uHot,1.);
${END}`, {}, VOID);
}

/** 뿔 끝 사이에 박힌 눈. 눈동자는 looker가 굴린다. */
function eye(parent: THREE.Object3D): { looker: THREE.Group; lids: THREE.Group[] } {
  const at = group(parent, 0, 23.6, 1.5);
  // 뼈 눈두덩과 뿔, 아래로 처진 이빨
  solid(at, [
    part(new THREE.TorusGeometry(2.35, .62, 6, 10), OBSIDIAN),
    ...[-1, 1].flatMap(s => [
      part(cone(.55, 3.6, 6), BONE, { x: s * 1.9, y: 2.9, z: -.2, rz: -s * .45 }),
      part(cone(.38, 1.7, 5), BONE, { x: s * .95, y: -2.9, z: .3, rz: Math.PI + s * .12 }),
    ]),
    part(cone(.5, 2.6, 5), BONE, { y: -3.3, z: .3, rz: Math.PI }),
    part(cone(.7, 2.8, 5), GOLD, { y: 3.6 }),
  ], .11);
  const looker = group(at);
  solid(looker, [part(new THREE.SphereGeometry(2.1, 18, 12), 0xffd84a, {}), part(new THREE.SphereGeometry(1.2, 14, 10), 0xff5a2c, { z: 1.12, sz: .9 })], 0, glow);
  solid(looker, [part(new THREE.SphereGeometry(1, 10, 8), 0x1a0626, { z: 1.62, sx: .3, sy: 1, sz: .66 })], 0, glow);
  solid(looker, [part(new THREE.SphereGeometry(.24, 8, 6), 0xffffff, { x: .62, y: .72, z: 2.06 })], 0, glow);
  const lids = [1, -1].map(s => {
    const lid = group(at);
    solid(lid, [part(new THREE.SphereGeometry(2.24, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2), s > 0 ? 0x55407c : 0x46346a, { rx: s > 0 ? 0 : Math.PI })], .05);
    return lid;
  });
  return { looker, lids };
}

/** 균열문. 충돌 반지름 12m, 높이 27m 안팎에 맞춘다. +z가 집 쪽이다. */
export function buildRiftGate(): Rig {
  const rig = newRig('beast');
  rig.height = 27;
  rig.hipsY = 0;
  // 숨쉬기·기우뚱 자세가 걸리는 hips가 아니라 땅에 박힌 pose에 세운다
  const body = rig.pose;
  dais(body);
  horn(body, 1); horn(body, -1);
  const mouth = group(body, 0, Y, 0), hole = vortex(), fire = corona();
  fire.position.z = -.35;
  mouth.add(hole, fire);
  // 소용돌이 둘레를 도는 룬 석판: 군데군데 이가 빠져 있다
  const ring = group(mouth, 0, 0, .9), slabs: THREE.BufferGeometry[] = [], marks: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 15; i++) {
    if (i === 4 || i === 9 || i === 10) continue;
    const a = i / 15 * Math.PI * 2, r = R + .55 + .35 * Math.sin(i * 4.7), x = Math.sin(a) * r, y = Math.cos(a) * r;
    slabs.push(part(new THREE.CylinderGeometry(1.75, 1.45, 1.5 + .4 * Math.sin(i * 2.9), 4, 1).rotateY(Math.PI / 4).scale(1, 1, .5), i % 3 ? SLATE : 0x86749f, { x, y, rz: -a + .1 * Math.sin(i * 3.3) }));
    marks.push(gem(i % 2 ? 0xff9cf2 : 0xd070ff, x, y, .72, .34, .5, -a));
  }
  solid(ring, slabs, .1);
  solid(ring, marks, 0, glow);
  // 떠다니는 수정과 바윗돌
  const drift = Array.from({ length: 9 }, (_, i) => {
    const g = group(body), size = .55 + .5 * Math.abs(Math.sin(i * 2.7));
    if (i % 3) solid(g, [part(new THREE.OctahedronGeometry(size), 0xb45cff, { sy: 1.9 }), part(new THREE.OctahedronGeometry(size * .5), 0xffb6f8, { z: size * .55, sy: 1.9 })], .06, glow);
    else solid(g, [part(new THREE.DodecahedronGeometry(size * 1.25, 0), 0x574670)], .08);
    return g;
  });
  const { looker, lids } = eye(body);
  rig.extra = t => {
    hole.material.uniforms.uTime.value = fire.material.uniforms.uTime.value = t;
    ring.rotation.z = t * .16;
    drift.forEach((g, i) => {
      const a = i * .7 + t * (.22 + .03 * (i % 4)), r = 13 + 2.2 * Math.sin(i * 1.9);
      g.position.set(Math.cos(a) * r, 6 + 15 * ((i * .37) % 1) + Math.sin(t * 1.3 + i) * .7, Math.sin(a) * r * .55);
      g.rotation.set(t * .5 + i, t * .8, 0);
    });
    // 눈은 잠깐씩 멈춰 가며 둘러보고, 4초 남짓마다 깜박인다
    const step = Math.floor(t / 1.7), look = (k: number) => Math.sin(k * 12.9) * .42, ease = Math.min(1, (t / 1.7 - step) * 7);
    looker.rotation.set(.12 + .14 * Math.sin(step * 5.3), look(step - 1) + (look(step) - look(step - 1)) * ease, 0);
    const blink = Math.max(0, 1 - Math.abs((t % 4.3) - .13) / .13);
    lids[0].rotation.x = -.62 + 1.9 * blink * .72;
    lids[1].rotation.x = .8 - .55 * blink;
  };
  rig.extra(0, rig);
  return rig;
}

/** 균열문 위 하늘의 표식: 문 꼭대기에서 솟는 빛줄기와 그 끝의 구름 소용돌이. clock은 함께 쓰는 시계 */
export function riftSky(clock: { value: number }): THREE.Group {
  const g = new THREE.Group(), LOW = 25, HIGH = 215;
  const beam = fx(new THREE.CylinderGeometry(6.5, 1.5, HIGH - LOW, 18, 24, true).translate(0, (HIGH + LOW) / 2, 0), { uTime: clock }, 'void main() { vec3 q = position;\n' + TAIL, /* glsl */ `
void main() {
  float k = (vP.y-${LOW.toFixed(1)})/${(HIGH - LOW).toFixed(1)}, a = atan(vP.z,vP.x)+vP.y*.06-uTime*1.6;
  float n = n3(vec3(cos(a)*1.8,sin(a)*1.8,vP.y*.045-uTime*1.7));
  float rim = 1.-abs(dot(normalize(vN),normalize(vV)));
  vec3 col = n > .66 ? uHot : n > .47 ? uWarm : uDeep;
  gl_FragColor = vec4(col,(n > .47 ? .72 : .42)*smoothstep(0.,.07,k)*(1.-.35*rim));
${END}`, { transparent: true, depthWrite: false }, VOID);
  const whirl = fx(new THREE.CircleGeometry(1, 72).rotateX(Math.PI / 2), { uTime: clock }, 'void main() { vec3 q = position;\n' + TAIL, /* glsl */ `
void main() {
  float a = atan(vP.z,vP.x), r = length(vP.xz), s = a+3.1*log(r+.06)+uTime*.42;
  float n = n3(vec3(cos(s)*2.1,sin(s)*2.1,r*4.-uTime*.4)), v = .55*(.5+.5*sin(s*3.))+.6*n-.62*smoothstep(.35,1.,r);
  if (v < .24 && r > .1) discard;
  vec3 col = r < .1 ? uHot : v < .32 ? uInk : v < .56 ? uDeep : v < .82 ? uWarm : uHot;
  gl_FragColor = vec4(col,.9*(1.-smoothstep(.8,1.,r)));
${END}`, { transparent: true, depthWrite: false }, VOID);
  whirl.scale.set(74, 1, 74);
  whirl.position.y = HIGH;
  beam.renderOrder = 6; whirl.renderOrder = 6;
  g.add(beam, whirl);
  return g;
}
