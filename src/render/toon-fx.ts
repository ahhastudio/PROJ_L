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
export const ARROW: FxColors = { hot: 0xffffff, warm: 0xdcff5a, deep: 0x5fd02a, ink: 0x1f4d18 };

function uniforms(c: FxColors, more: Record<string, THREE.IUniform> = {}): Record<string, THREE.IUniform> {
  return {
    uTime: fxTime, uHot: { value: new THREE.Color(c.hot) }, uWarm: { value: new THREE.Color(c.warm) },
    uDeep: { value: new THREE.Color(c.deep) }, uInk: { value: new THREE.Color(c.ink) }, ...more,
  };
}

// ── 불덩이 ────────────────────────────────────────────────────────

/** 만화 불덩이: 늘 카메라를 보는 판에 그린다. 둥근 몸에서 불길이 위로 갈라져 일렁인다. 몸 반지름 1. */
export function makeFlame(c: FxColors): THREE.Mesh {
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

/** 굵은 빛줄기: 둥근 머리(-z), 뒤로 가늘어지는 줄기. 흰 심에서 바깥으로 색이 나뉘고 결이 뒤로 흐른다. */
export function makeBeam(c: FxColors, length: number): THREE.Mesh {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.001, Math.sin(a)), -Math.cos(a))); }
  pts.push(new THREE.Vector2(0.3, length));
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 32).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: uniforms(c), side: THREE.DoubleSide,
    vertexShader: /* glsl */ `${VERT_HEAD}
void main() { vec3 q = position; ${VERT_TAIL}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
void main() {
  // 가운데 줄 0 → 옆 둘레 1(머리에서는 앞끝이 1)
  float e = max(abs(normalize(vN).x), clamp(-vP.z * 2.6, 0.0, 1.0));
  float flow = n3(vec3(vP.x * 5.0, vP.y * 5.0, vP.z * 0.8 - uTime * 16.0)) - 0.5;
  e += flow * 0.28;
  vec3 col = e < 0.45 ? uHot : e < 0.72 ? uWarm : e < 0.95 ? uDeep : uInk;
  gl_FragColor = vec4(col, 1.0);
  ${FRAG_TAIL}`,
  }));
  m.frustumCulled = false;
  return m;
}

// ── 참격 물결 ─────────────────────────────────────────────────────

/** 솟아오른 초승달 벽: 가로 반폭 1, 가운데가 높고 앞서며 뒤로 눕는다. uv.x: -1..1(가로), uv.y: 앞날 0 → 뒤 1. */
function waveGeometry(height: number, depth: number): THREE.BufferGeometry {
  const span = 1.25, nu = 48, nv = 10;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    for (let i = 0; i <= nu; i++) {
      const u = -1 + (2 * i) / nu, a = u * span;
      const c = (Math.cos(a) - Math.cos(span)) / (1 - Math.cos(span));
      const curl = Math.sin(v * Math.PI * 0.5);
      pos.push(Math.sin(a) / Math.sin(span), 0.12 + height * c * (1 - curl * 0.95), -depth * c + v * (0.5 + 1.5 * c));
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

/** 검기·빛의 물결: 하얗게 빛나는 앞날과 뒤로 찢기는 붓질 자국. */
export function makeSlash(c: FxColors, height: number, depth: number): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: uniforms(c), side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `${VERT_HEAD}
void main() { vec3 q = position; ${VERT_TAIL}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
void main() {
  float taper = sqrt(max(0.0, 1.0 - vUv.x * vUv.x));       // 양 끝으로 갈수록 가늘다
  float v = vUv.y / max(taper, 0.02);
  float brush = n3(vec3(vUv.x * 26.0, vUv.y * 2.0 - uTime * 7.0, 1.0)) * 0.65 + n3(vec3(vUv.x * 9.0, vUv.y * 1.2 - uTime * 4.0, 5.0)) * 0.45;
  if (v > 0.3 + brush * 0.85) discard;
  vec3 col; float a = 1.0;
  if (v < 0.035) col = uInk;
  else if (v < 0.2 + brush * 0.1) col = uHot;
  else if (v < 0.36 + brush * 0.2) { col = uWarm; a = 0.95; }
  else { col = uDeep; a = 0.8; }
  gl_FragColor = vec4(col, a);
  ${FRAG_TAIL}`,
  });
  const m = new THREE.Mesh(waveGeometry(height, depth), mat);
  m.frustumCulled = false;
  return m;
}

// ── 폭발 ──────────────────────────────────────────────────────────

/** 뭉게뭉게 부풀었다 구멍 나며 흩어지는 폭발 덩어리. uK: 0(막 터짐) → 1(사라짐). */
export function makeBlast(): { group: THREE.Group; k: THREE.IUniform<number> } {
  const k = { value: 0 }, seed = { value: Math.random() * 50 };
  const geo = new THREE.IcosahedronGeometry(1, 6);
  const group = new THREE.Group();
  for (const ink of [true, false]) {
    const mat = new THREE.ShaderMaterial({
      uniforms: uniforms({ hot: 0xfff6b0, warm: 0xffa425, deep: 0xe8431c, ink: 0x3a1a20 }, { uK: k, uSeed: seed, uSmoke: { value: new THREE.Color(0x6a5458) } }),
      side: ink ? THREE.BackSide : THREE.FrontSide,
      vertexShader: /* glsl */ `${VERT_HEAD}
uniform float uK, uSeed;
void main() {
  vec3 d = normalize(position);
  float lump = 1.0 - abs(n3(d * 2.6 + uSeed + vec3(0.0, -uK * 0.8, 0.0)) * 2.0 - 1.0);
  vec3 q = d * (0.72 + 0.42 * lump ${ink ? '+ 0.045' : ''});
  ${VERT_TAIL}`,
      fragmentShader: /* glsl */ `${FRAG_HEAD}
uniform float uK, uSeed; uniform vec3 uSmoke;
void main() {
  vec3 d = normalize(vP);
  float n = n3(d * 3.6 + uSeed + vec3(0.0, -uK * 2.0, 0.0));
  if (n < (uK - 0.45) * 1.75) discard;
  ${ink ? 'vec3 col = uInk;' : /* glsl */ `
  float face = abs(dot(normalize(vN), normalize(vV)));
  float heat = face * 0.55 + n * 0.8 - uK * 1.25 + 0.15;
  vec3 col = heat > 0.78 ? uHot : heat > 0.5 ? uWarm : heat > 0.2 ? uDeep : heat > -0.1 ? uSmoke : uSmoke * 0.6;`}
  gl_FragColor = vec4(col, 1.0);
  ${FRAG_TAIL}`,
    });
    group.add(new THREE.Mesh(geo, mat));
  }
  return { group, k };
}

// ── 알갱이 그림 ───────────────────────────────────────────────────

/** 알갱이 모양. puff 뭉게연기, star 네모별 반짝임, burst 만화 터짐, ember 불똥 방울. */
export type FxShape = 'puff' | 'star' | 'burst' | 'ember';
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
