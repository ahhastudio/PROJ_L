// 만화풍 이펙트의 재료: 색이 또렷하게 나뉘는 불꽃·참격 물결·폭발 셰이더와, 먹선 테두리를 두른 알갱이 그림(연기·별·터짐·불똥).
import * as THREE from 'three';

/** 모든 이펙트 셰이더가 같이 쓰는 시계(초). Effects가 매 프레임 채운다. */
export const fxTime = { value: 0 };

const NOISE = /* glsl */ `
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return n3(p) * 0.6 + n3(p * 2.1 + 7.0) * 0.4; }
`;
const VERT_HEAD = /* glsl */ `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vP, vN, vV; varying vec2 vUv;
${NOISE}`;
const VERT_TAIL = /* glsl */ `
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  vP = position; vUv = uv; vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;
const FRAG_HEAD = /* glsl */ `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vP, vN, vV; varying vec2 vUv;
uniform float uTime; uniform vec3 uHot, uWarm, uDeep, uInk;
${NOISE}`;
const FRAG_TAIL = /* glsl */ `
  #include <logdepthbuf_fragment>
  #include <colorspace_fragment>
}`;

/** 밝은 심 → 바탕 → 짙은 가장자리 → 먹선. */
export interface FxColors { hot: number; warm: number; deep: number; ink: number; }
export const FIRE: FxColors = { hot: 0xfff3a0, warm: 0xff9a1f, deep: 0xe8391a, ink: 0x4a1018 };
export const ICE_BLADE: FxColors = { hot: 0xffffff, warm: 0x8fe6ff, deep: 0x2f8dff, ink: 0x143a7a };
export const HOLY: FxColors = { hot: 0xfffde8, warm: 0xffdf6a, deep: 0xffa928, ink: 0x8a4a10 };
export const ARROW: FxColors = { hot: 0xfff36a, warm: 0xc2f02e, deep: 0x5fd02a, ink: 0x1f4d18 };

function uniforms(c: FxColors, more: Record<string, THREE.IUniform> = {}): Record<string, THREE.IUniform> {
  return {
    uTime: fxTime, uHot: { value: new THREE.Color(c.hot) }, uWarm: { value: new THREE.Color(c.warm) },
    uDeep: { value: new THREE.Color(c.deep) }, uInk: { value: new THREE.Color(c.ink) }, ...more,
  };
}

// ── 불덩이 ────────────────────────────────────────────────────────

/** 만화 불덩이: 늘 카메라를 보는 판에 그린다. 둥근 몸에서 불길이 위로 갈라져 일렁인다. 몸 반지름 1. */
export function makeFlame(c: FxColors): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(4, 5).translate(0, 1, 0), new THREE.ShaderMaterial({
    uniforms: uniforms(c), side: THREE.DoubleSide,
    vertexShader: /* glsl */ `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vQ;
void main() {
  vQ = position.xy;
  float s = length(modelMatrix[0].xyz);
  vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mv.xy += position.xy * s;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: /* glsl */ `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vQ;
uniform float uTime; uniform vec3 uHot, uWarm, uDeep, uInk;
${NOISE}
// 불길 안이면 양수. s는 크기(안쪽 색일수록 작다)
float flame(vec2 p, float s) {
  p.y += (1.0 - s) * 0.35;
  p /= s;
  float up = max(p.y, 0.0);
  p.x += (n3(vec3(p.y * 1.3 - uTime * 6.0, uTime * 1.5, 2.0)) - 0.5) * 0.9 * up;
  float tongue = n3(vec3(p.x * 2.6, uTime * 3.0, p.y * 0.8 - uTime * 5.0));
  float top = 1.5 + 1.7 * tongue;
  float w = p.y < 0.0 ? sqrt(max(0.0, 1.0 - p.y * p.y)) : pow(max(0.0, 1.0 - p.y / top), 0.75);
  return w - abs(p.x);
}
void main() {
  if (flame(vQ, 1.0) < 0.0) discard;
  vec3 col = flame(vQ, 0.4) > 0.0 ? uHot : flame(vQ, 0.66) > 0.0 ? uWarm : flame(vQ, 0.91) > 0.0 ? uDeep : uInk;
  gl_FragColor = vec4(col, 1.0);
  ${FRAG_TAIL}`,
  }));
  m.frustumCulled = false;
  return m;
}

/** 굵은 빛줄기: 둥근 머리(-z), 뒤로 가늘어지다 불길처럼 갈라지는 줄기. 흰 심에서 바깥으로 색이 나뉘고 결이 뒤로 흐른다. */
export function makeBeam(c: FxColors, length: number): THREE.Mesh {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.001, Math.sin(a)), -Math.cos(a))); }
  for (let i = 1; i <= 16; i++) { const k = i / 16; pts.push(new THREE.Vector2(Math.max(0.001, (1 - k) ** 0.75), k * length)); }
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 32).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: uniforms(c, { uLength: { value: length } }), side: THREE.DoubleSide,
    vertexShader: /* glsl */ `${VERT_HEAD}
void main() { vec3 q = position; ${VERT_TAIL}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
uniform float uLength;
void main() {
  // 꼬리는 불길처럼 갈라져 흩어진다
  float tail = clamp(vP.z / uLength, 0.0, 1.0), turn = atan(vP.y, vP.x);
  float torn = n3(vec3(cos(turn) * 1.6, sin(turn) * 1.6, vP.z * 0.55 - uTime * 9.0)) * 1.25 + 0.1 - smoothstep(0.2, 0.95, tail) * 1.2;
  if (torn < 0.0) discard;
  // 가운데 줄 0 → 옆 둘레 1(머리에서는 앞끝이 1)
  float e = max(abs(normalize(vN).x), clamp(-vP.z * 2.6, 0.0, 1.0));
  float flow = n3(vec3(vP.x * 5.0, vP.y * 5.0, vP.z * 0.8 - uTime * 16.0)) - 0.5;
  e += flow * 0.28;
  vec3 col = e < 0.45 ? uHot : e < 0.72 ? uWarm : e < 0.95 ? uDeep : uInk;
  if (tail > 0.2 && torn < 0.09) col = uInk; else if (tail > 0.2 && torn < 0.2) col = uDeep;
  gl_FragColor = vec4(col, 1.0);
  ${FRAG_TAIL}`,
  }));
  m.frustumCulled = false;
  return m;
}

// ── 참격 물결 ─────────────────────────────────────────────────────

/** 초승달 칼날: 가로 반폭 1, 가운데가 앞서고 솟으며 두 뿔은 뒤로 뾰족하다. uv.x: -1..1(가로), uv.y: 앞날 0 → 안쪽 날 1. */
function bladeGeometry(): THREE.BufferGeometry {
  const span = 1.4, base = 0.5, height = 1.6, depth = 2.6, hollow = 0.4, nu = 64, nv = 10;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    for (let i = 0; i <= nu; i++) {
      const u = -1 + (2 * i) / nu, a = u * span;
      const c = (Math.cos(a) - Math.cos(span)) / (1 - Math.cos(span));   // 가운데 1, 두 뿔 0
      const k = c * (1 - (1 - hollow) * v);                              // 안쪽 날은 덜 솟고 덜 앞선다
      pos.push(Math.sin(a) / Math.sin(span), base + height * k + Math.sin(v * Math.PI) * 0.15 * c, depth * (1 - k));
      uv.push(u, v);
    }
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + nu + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 칼날에서 뒤로 곧게 뻗는 줄기들: [가로 자리, 시작 z, 높이, 길이, 굵기]. 두 뿔의 것이 가장 길다. */
const STREAKS: readonly (readonly [number, number, number, number, number])[] = [
  [-0.97, 2.45, 0.6, 9, 0.06], [0.97, 2.45, 0.6, 9, 0.06], [-0.55, 1.4, 1.05, 4.5, 0.022], [0.62, 1.6, 0.95, 5.5, 0.022], [0.12, 0.9, 1.35, 4, 0.018],
];

function streakGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [];
  for (const [x, z, y, len, w] of STREAKS) {
    pos.push(x - w, y, z, x + w, y, z, x, y, z + len);
    uv.push(0, 0, 1, 0, 0.5, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** 붓으로 그린 효과는 자체 먹선을 쓴다. 깊이를 검사하되 기록하지 않아 뒤쪽 경계가 잉크 후처리로 다시 그려지지 않는다. */
function painted(geo: THREE.BufferGeometry, c: FxColors, order: number, body: string): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    uniforms: uniforms(c), side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `${VERT_HEAD}
void main() { vec3 q = position; ${VERT_TAIL}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
void main() {
  ${body}
  ${FRAG_TAIL}`,
  });
  material.forceSinglePass = true;
  const mesh = new THREE.Mesh(geo, material);
  mesh.renderOrder = order;
  return mesh;
}

/** 뒤로 흐르는 잔광. 빛의 심 양쪽에 가느다란 획이 갈라져 나가며 끊긴다. */
export function makeWake(c: FxColors, width: number, length: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(width, length).rotateX(-Math.PI / 2).translate(0, 0, length / 2);
  return painted(geo, c, 1, /* glsl */ `
  float t = 1.0 - vUv.y, x = vUv.x * 2.0 - 1.0;
  float flow = t * 17.0 - uTime * 12.0;
  float d = abs(x + 0.09 * sin(flow * 0.55) * t);
  float w = (0.52 + 0.055 * sin(flow)) * (1.0 - t);
  float ribbon = abs(d - 0.51 - 0.24 * t - 0.11 * sin(flow * 0.48 + x * 2.0));
  float stripe = sin(flow + sign(x) * 2.4);
  float a = 1.0 - smoothstep(0.18, 1.0, t);
  vec3 col = d < w * 0.33 ? uHot : d < w * 0.72 ? uWarm : d < w * 0.9 ? uDeep : uInk;
  if (d > w) {
    if (ribbon > 0.055 + 0.065 * stripe) discard;
    col = stripe > 0.45 ? uHot : uWarm;
    a *= 0.8;
  }
  gl_FragColor = vec4(col, a);`);
}

/** 추적 카메라에서도 날과 홈이 보이도록 세워 놓은 화살촉. */
export function makeArrowhead(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(1.54, 2.15).rotateX(-1.02);
  return painted(geo, ARROW, 3, /* glsl */ `
  float x = abs(vUv.x * 2.0 - 1.0), y = vUv.y;
  float edge = min(1.0 - y - 0.98 * x, y - 0.38 * (1.0 - x));
  float aa = max(fwidth(edge), 0.001);
  if (edge < -aa) discard;
  vec3 color = vUv.x < 0.5 ? uWarm : uDeep;
  if (edge < 0.115 || x < 0.07) color = uHot;
  if (edge < 0.042) color = uInk;
  if (abs(y - 0.57) + 0.65 * x < 0.13) color = vec3(1.0);
  gl_FragColor = vec4(color, smoothstep(-aa, aa, edge));`);
}

/** 검기: 얇은 날과 갈라지는 붓자국, 바깥으로 흐르는 하이라이트. */
export function makeSlash(c: FxColors): THREE.Group {
  const group = new THREE.Group();
  group.add(
    painted(streakGeometry(), c, 1, /* glsl */ `
  float t = vUv.y;
  float spark = sin(t * 17.0 - uTime * 16.0 + vP.x * 23.0);
  if (spark < -0.65 && t > 0.2) discard;
  gl_FragColor = vec4(mix(uWarm, uHot, 0.5 + 0.5 * spark), (1.0 - t) * 0.88);`),
    painted(bladeGeometry(), c, 2, /* glsl */ `
  float v = vUv.y, x = abs(vUv.x);
  float phase = x * 14.0 - uTime * 7.0;
  float stroke = sin(phase) * 0.018;
  float tail = 0.56 + stroke + 0.38 * x * x;
  float glint = smoothstep(0.87, 1.0, cos(phase * 0.41));
  vec3 col = uInk;
  float a = 1.0;
  if (v > tail) {
    // 칼날 사이에 여백을 둔 잔상
    float dash = sin(phase * 0.84);
    float echo = tail + 0.19 + 0.08 * cos(phase * 0.84);
    if (abs(v - echo) > 0.038 + 0.048 * dash) discard;
    col = dash > 0.6 ? uHot : uWarm;
    a = 0.86;
  } else if (v > 0.055 && v < tail - 0.035) {
    float split = 0.27 + 0.11 * x + 0.055 * sin(x * 7.0 + v);
    col = v < 0.1 ? uDeep : v < split ? uHot : v < tail - 0.14 ? uWarm : uDeep;
    if (abs(v - split - 0.085) < 0.016 && x > 0.12) col = uHot;
    col = mix(col, uHot, glint * (1.0 - v));
  }
  gl_FragColor = vec4(col, a);`),
  );
  return group;
}

/** 성직자의 빛의 물결. 양 날개는 공격 폭을 따르고 중앙의 별과 광륜은 원형을 유지한다. */
export function makeHolyWave(): { wave: THREE.Group; seal: THREE.Mesh } {
  const wave = new THREE.Group();
  const wings = painted(new THREE.PlaneGeometry(2, 2.6, 36, 1), HOLY, 2, /* glsl */ `
  float x = abs(vUv.x * 2.0 - 1.0), y = vUv.y;
  float edge = -1.0;
  vec3 col = uInk;
  for (int i = 0; i < 4; ++i) {
    float j = float(i), t = x / (1.0 - j * 0.15);
    float mid = 0.55 - 0.047 * j + (0.36 - j * 0.22 + 0.062 * sin(uTime * 5.0)) * t * t;
    float width = (0.07 + 0.16 * sin(t * 3.14)) * (1.0 - t * t);
    float d = width - abs(y - mid);
    if (d < 0.0 || t > 1.0) continue;
    edge = d;
    col = d < 0.018 ? uInk : d < 0.047 ? uDeep : y < mid - 0.012 ? uWarm : uHot;
    if (d > 0.02) col = mix(col, uHot, smoothstep(0.78, 1.0, cos(t * 6.28 - uTime * 5.0)));
  }
  if (edge < 0.0) discard;
  gl_FragColor = vec4(col, 1.0);`);
  // 양 끝이 뒤로 휘어져 측면에서도 진행 방향을 읽을 수 있다.
  const p = wings.geometry.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getX(i) ** 2 * 1.4);
  wings.position.y = 1.4;
  const seal = painted(new THREE.PlaneGeometry(2.55, 2.55), HOLY, 3, /* glsl */ `
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p), angle = atan(p.y, p.x);
  float ray = abs(fract(angle * 1.27324 + uTime * 0.28) - 0.5);
  float star = pow(abs(p.x) * 1.2, 0.62) + pow(abs(p.y), 0.62);
  vec3 col;
  if (star < 0.99) col = star < 0.73 ? uHot : star < 0.9 ? uWarm : uInk;
  else if (r < 0.65) col = r < 0.49 ? uDeep : r < 0.54 || r > 0.61 ? uInk : uHot;
  else if (abs(r - 0.8) * 8.0 + ray * 7.0 < 1.0) col = ray > 0.06 ? uDeep : uHot;
  else discard;
  gl_FragColor = vec4(col, 1.0);`);
  seal.position.set(0, 1.4, 0.18);
  wave.add(wings, seal);
  return { wave, seal };
}

// ── 폭발 ──────────────────────────────────────────────────────────

/** 불덩이의 가장자리와 열기가 식는 연기를 한 번에 그린다. uK는 0(충돌)에서 1(소멸)까지. */
export function makeBlast(): { ball: THREE.Mesh; k: THREE.IUniform<number> } {
  const k = { value: 0 }, seed = { value: Math.random() * 50 };
  const mat = new THREE.ShaderMaterial({
    uniforms: uniforms(FIRE, { uK: k, uSeed: seed, uSmoke: { value: new THREE.Color(0x6a5458) } }),
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `${VERT_HEAD}
uniform float uK, uSeed;
void main() {
  vec3 d = normalize(position);
  float lump = n3(d * 3.2 + uSeed + vec3(0.0, -uK * 0.8, 0.0));
  vec3 q = d * (0.78 + 0.42 * lump);
  ${VERT_TAIL}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
uniform float uK, uSeed; uniform vec3 uSmoke;
void main() {
  vec3 d = normalize(vP);
  float n = n3(d * 3.6 + uSeed + vec3(0.0, -uK * 2.0, 0.0));
  float density = n - (uK - 0.29) * 1.55;
  if (density < 0.0) discard;
  float face = abs(dot(normalize(vN), normalize(vV)));
  float heat = face * 0.78 + n * 0.66 - uK * 1.15 + 0.08;
  vec3 col = heat > 0.82 ? uHot : heat > 0.54 ? uWarm : heat > 0.19 ? uDeep : uSmoke;
  if (face < 0.25 || density < 0.045) col = uInk;
  gl_FragColor = vec4(col, 1.0 - smoothstep(0.45, 0.95, uK));
  ${FRAG_TAIL}`,
  });
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 8), mat);
  ball.renderOrder = 1;
  return { ball, k };
}

// ── 알갱이 그림 ───────────────────────────────────────────────────

/** 알갱이 모양. puff 뭉게연기, star 네모별 반짝임, burst 만화 터짐, flare 폭발 섬광, ember 불똥 방울. */
export type FxShape = 'puff' | 'star' | 'popStar' | 'burst' | 'flare' | 'ember';
const textures = new Map<FxShape, THREE.Texture>();
const INK = '#2b1a20';

function spiky(g: CanvasRenderingContext2D, points: number, outer: number, inner: number, jitter: number): void {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? inner : outer * (1 - jitter * ((i * 7) % 5) / 5);
    g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
  }
  g.closePath();
}

const DRAW: Record<FxShape, (g: CanvasRenderingContext2D) => void> = {
  puff(g) {
    const lobes = [[64, 62, 34], [36, 72, 22], [92, 72, 22], [48, 44, 23], [82, 46, 22], [64, 84, 24]];
    const blob = (grow: number, dy: number) => { for (const [x, y, r] of lobes) { g.beginPath(); g.arc(x, y + dy, r + grow, 0, 7); g.fill(); } };
    g.fillStyle = INK; blob(5, 0);
    g.fillStyle = '#b9b2b6'; blob(0, 0);
    g.fillStyle = '#ffffff'; blob(-7, -5);
  },
  popStar(g) {
    spiky(g, 5, 56, 28, 0);
    g.lineJoin = 'round';
    g.lineWidth = 9; g.strokeStyle = INK; g.stroke();
    g.fillStyle = '#fff'; g.fill();
  },
  star(g) {
    spiky(g, 4, 60, 11, 0); g.fillStyle = '#fff'; g.fill();
  },
  burst(g) {
    g.lineJoin = 'round';
    spiky(g, 11, 58, 30, 0.35);
    g.lineWidth = 8; g.strokeStyle = INK; g.stroke();
    g.fillStyle = '#ffb347'; g.fill();
    spiky(g, 11, 42, 22, 0.35); g.fillStyle = '#ffffff'; g.fill();
  },
  flare(g) {
    spiky(g, 9, 61, 12, 0.38);
    g.lineJoin = 'round';
    g.lineWidth = 3; g.strokeStyle = '#ff8c23'; g.stroke();
    g.fillStyle = '#fff'; g.fill();
  },
  ember(g) {
    g.fillStyle = '#c88a80'; spiky(g, 5, 58, 30, 0.3); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(64, 64, 24, 0, 7); g.fill();
  },
};

export function shapeTexture(shape: FxShape): THREE.Texture {
  let t = textures.get(shape);
  if (!t) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    g.scale(2, 2);
    DRAW[shape](g);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    textures.set(shape, t);
  }
  return t;
}
