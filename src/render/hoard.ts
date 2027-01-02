// 용이 깔고 자는 금은보화: 테와 도안이 있는 금화, 포개 쌓은 금화, 깎은 보석, 잔·왕관·궤짝·금괴·진주.
// 밟고 오르는 높이(pile)는 둥근 더미의 것을 쓴다. 더미의 좌표는 둥지(wonders.ts)의 제 좌표다.
import * as THREE from 'three';
import { DAYLIGHT } from './art-direction';
import { addOutline } from './toon';
import { rnd } from './wonder-parts';

type V = THREE.Vector3;
export type Color = readonly [number, number, number, number];
export interface Spot { at: THREE.Matrix4; own: Color }
/** 더미의 꼭짓점 수(세 점씩): 비탈, 큰 금화 하나와 그 수, 보석 하나와 그 수 */
const MOUND = 1920, COIN = 108, COINS = 120, GEM = 24, GEMS = 16, TAU = Math.PI * 2;
/** 이보다 멀면 작은 것은 그리지 않는다(m) */
const NEAR = 1500;
const JEWELS = [[.02, .62, .60], [.80, .035, .16], [.26, .10, .86], [.03, .60, .20], [.06, .22, .92], [.92, .22, .52]] as const;
const v3 = (x: number, y: number, z: number): V => new THREE.Vector3(x, y, z);
const X = v3(1, 0, 0), Y = v3(0, 1, 0), Z = v3(0, 0, 1);
const turn = (axis: V, a: number): THREE.Quaternion => new THREE.Quaternion().setFromAxisAngle(axis, a);
const place = (q: THREE.Quaternion, s: V | number, p: V): THREE.Matrix4 => new THREE.Matrix4().compose(p, q, typeof s === 'number' ? v3(s, s, s) : s);

/** 비탈의 높이(두 타원체) */
function slope(x: number, z: number): number {
  const a = 1 - (x / 214) ** 2 - (z / 190) ** 2, b = 1 - ((x - 30) / 128) ** 2 - ((z - 40) / 100) ** 2;
  return Math.max(0, a > 0 ? -6 + 30 * Math.sqrt(a) : 0, b > 0 ? -4 + 44 * Math.sqrt(b) : 0);
}

const STEP = 2, HALF = 116;
/** 더미의 삼각형을 위에서 내려다본 높이로 펴, (동, 북)의 땅 높이를 답한다. 더미 밖은 0 */
export function pile(faces: readonly V[], nest: { x: number; y: number; size: number }): (wx: number, wy: number) => number {
  const n = 2 * HALF + 1, yaw = Math.atan2(-nest.x, nest.y), c = Math.cos(yaw), s = Math.sin(yaw);
  let top: Float32Array | undefined;
  const build = (): Float32Array => {
    const out = new Float32Array(n * n);
    const v = faces.map(p => [(p.x * c + p.z * s) * nest.size / STEP + HALF, p.y * nest.size, -(p.z * c - p.x * s) * nest.size / STEP + HALF]);
    for (let i = 0; i + 2 < v.length; i += 3) {
      const [a, b, d] = [v[i], v[i + 1], v[i + 2]], area = (b[2] - d[2]) * (a[0] - d[0]) + (d[0] - b[0]) * (a[2] - d[2]);
      if (Math.abs(area) < 1e-6) continue;
      for (let x = Math.max(0, Math.ceil(Math.min(a[0], b[0], d[0]))); x <= Math.min(n - 1, Math.max(a[0], b[0], d[0])); x++) {
        for (let y = Math.max(0, Math.ceil(Math.min(a[2], b[2], d[2]))); y <= Math.min(n - 1, Math.max(a[2], b[2], d[2])); y++) {
          const u = ((b[2] - d[2]) * (x - d[0]) + (d[0] - b[0]) * (y - d[2])) / area, w = ((d[2] - a[2]) * (x - d[0]) + (a[0] - d[0]) * (y - d[2])) / area;
          if (u >= 0 && w >= 0 && u + w <= 1) out[y * n + x] = Math.max(out[y * n + x], u * a[1] + w * b[1] + (1 - u - w) * d[1]);
        }
      }
    }
    return out;
  };
  return (wx, wy) => {
    const gx = (wx - nest.x) / STEP + HALF, gy = (wy - nest.y) / STEP + HALF, x = Math.floor(gx), y = Math.floor(gy);
    if (!(x >= 0 && y >= 0 && x < 2 * HALF && y < 2 * HALF)) return 0;
    const t = top ??= build(), u = gx - x, w = gy - y, i = y * n + x;
    return (t[i] * (1 - u) + t[i + 1] * u) * (1 - w) + (t[i + n] * (1 - u) + t[i + n + 1] * u) * w;
  };
}

// ── 형상 ──
// 색의 네 번째 수: 1 금, .75 보석, .5 진주, .25 나무
const srgb = (r: number, g: number, b: number, a: number): Color => { const c = new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace); return [c.r, c.g, c.b, a]; };
const GOLD: Color = [1, .5, .05, 1], WOOD = srgb(.46, .24, .13, .25), DARK = srgb(.25, .11, .09, .25), PEARL: Color = [1, 1, 1, .5], FACET: Color = [1, 1, 1, .75];
const jewel = (i: number): Color => [...JEWELS[i % JEWELS.length], .75];

/** 면마다 법선을 갖는 삼각형 모음 */
export class Shape {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly c: number[] = [];
  private readonly e: number[] = [];
  /** way 쪽이 앞면. hide: 모서리 선을 긋지 않을 변(점 a, b, c의 맞은편이 1, 2, 4) */
  tri(a: V, b: V, c: V, way: V, color: Color, hide = 0, smooth?: readonly [V, V, V]): void {
    const cross = b.clone().sub(a).cross(c.clone().sub(a));
    if (cross.lengthSq() < 1e-12) return;
    const flat = way.clone().normalize(), add = [hide & 1, hide >> 1 & 1, hide >> 2 & 1];
    const points: [V, V, number][] = [[a, smooth?.[0] ?? flat, 0], [b, smooth?.[1] ?? flat, 1], [c, smooth?.[2] ?? flat, 2]];
    if (cross.dot(way) < 0) points.push(points.splice(1, 1)[0]);
    for (const [p, n, k] of points) {
      this.p.push(p.x, p.y, p.z);
      const o = n.clone().normalize();
      this.n.push(o.x, o.y, o.z);
      this.c.push(...color);
      for (let i = 0; i < 3; i++) this.e.push((i === k ? 1 : 0) + add[i]);
    }
  }
  /** 원점을 등진 면 */
  face(a: V, b: V, c: V, color: Color, hide = 0): void {
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    if (n.dot(a.clone().add(b).add(c)) < 0) n.negate();
    this.tri(a, b, c, n, color, hide);
  }
  quad(a: V, b: V, c: V, d: V, way: V, color: Color): void {
    let n = b.clone().sub(a).cross(d.clone().sub(a));
    if (n.lengthSq() < 1e-12) n = c.clone().sub(b).cross(d.clone().sub(b));
    if (n.dot(way) < 0) n.negate();
    this.tri(a, b, c, n, color, 2);
    this.tri(a, c, d, n, color, 4);
  }
  /** 아래 축에서 밖을 돌아 위로 이어지는 옆선을 돌린다 */
  lathe(line: readonly (readonly [number, number])[], around: number, color: Color, q = new THREE.Quaternion(), at = v3(0, 0, 0)): void {
    for (let i = 0; i + 1 < line.length; i++) {
      const [p, r] = [line[i], line[i + 1]], dx = r[0] - p[0], dy = r[1] - p[1];
      const P = (o: readonly [number, number], g: number): V => v3(Math.sin(g) * o[0], o[1], Math.cos(g) * o[0]).applyQuaternion(q).add(at);
      const N = (g: number): V => v3(Math.sin(g) * dy, -dx, Math.cos(g) * dy).applyQuaternion(q).normalize();
      for (let k = 0; k < around; k++) {
        const a = k * TAU / around, b = (k + 1) * TAU / around, mid = N((a + b) / 2);
        this.tri(P(p, a), P(p, b), P(r, b), mid, color, 0, [N(a), N(b), N(b)]);
        this.tri(P(p, a), P(r, b), P(r, a), mid, color, 0, [N(a), N(b), N(a)]);
      }
    }
  }
  ball(at: V, r: number, around: number, rows: number, color: Color): void {
    const D = (i: number, k: number): V => { const v = Math.PI * i / rows, a = TAU * k / around; return v3(Math.sin(v) * Math.sin(a), -Math.cos(v), Math.sin(v) * Math.cos(a)); };
    const on = (d: V): V => d.clone().multiplyScalar(r).add(at);
    for (let i = 0; i < rows; i++) for (let k = 0; k < around; k++) {
      const a = D(i, k), b = D(i, k + 1), c = D(i + 1, k + 1), d = D(i + 1, k), m = a.clone().add(b).add(c).add(d);
      if (color[3] === .75) { this.quad(on(a), on(b), on(c), on(d), m, color); continue; }      // 보석은 면을 깎는다
      this.tri(on(a), on(b), on(c), m, color, 7, [a, b, c]);
      this.tri(on(a), on(c), on(d), m, color, 7, [a, c, d]);
    }
  }
  box(at: V, size: readonly [number, number, number], color: Color, q = new THREE.Quaternion()): void {
    const P = (x: number, y: number, z: number): V => v3(x * size[0] / 2, y * size[1] / 2, z * size[2] / 2).applyQuaternion(q).add(at);
    for (const s of [-1, 1]) {
      const way = (a: V): V => a.clone().multiplyScalar(s).applyQuaternion(q);
      this.quad(P(s, -1, -1), P(s, -1, 1), P(s, 1, 1), P(s, 1, -1), way(X), color);
      this.quad(P(-1, s, -1), P(-1, s, 1), P(1, s, 1), P(1, s, -1), way(Y), color);
      this.quad(P(-1, -1, s), P(1, -1, s), P(1, 1, s), P(-1, 1, s), way(Z), color);
    }
  }
  geo(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(this.c, 4));
    g.setAttribute('aEdge', new THREE.Float32BufferAttribute(this.e, 3));
    return g;
  }
}
export const shape = (make: (s: Shape) => void): THREE.BufferGeometry => { const s = new Shape(); make(s); return s.geo(); };

const coin = (around: number, fine: boolean): THREE.BufferGeometry => shape(s => s.lathe(fine
  ? [[0, -.18], [.8, -.18], [.84, -.215], [.965, -.215], [1, -.18], [1, .18], [.965, .215], [.84, .215], [.8, .18], [0, .18]]
  : [[0, -.18], [1, -.18], [1, .18], [.90, .215], [.82, .18], [0, .18]], around, GOLD));
/** 브릴리언트: 넓은 윗면, 비스듬한 두 단, 뾰족한 아래 */
const gem = (): THREE.BufferGeometry => shape(s => {
  const n = 8, P = (r: number, y: number, k: number): V => v3(Math.sin(k / n * TAU) * r, y, Math.cos(k / n * TAU) * r), c = FACET, tip = v3(0, -1.02, 0);
  for (let k = 0; k < n; k++) {
    const t0 = P(.56, .42, k), t1 = P(.56, .42, k + 1), m = P(.84, .24, k + .5), m0 = P(.84, .24, k - .5), g0 = P(1, .04, k), g1 = P(1, .04, k + 1);
    const h0 = P(1, -.05, k), h1 = P(1, -.05, k + 1), low = P(.5, -.55, k + .5), next = P(.5, -.55, k + 1.5);
    s.tri(v3(0, .42, 0), t0, t1, Y, c, 0b010); s.face(t0, t1, m, c); s.face(t0, m, g0, c, 0b100); s.face(t0, g0, m0, c, 0b010); s.face(m, g0, g1, c);
    s.face(g0, h0, h1, c, 0b001); s.face(g0, h1, g1, c, 0b100); s.face(h0, h1, low, c); s.face(h1, low, next, c); s.face(low, next, tip, c);
  }
});
const cup = (): THREE.BufferGeometry => shape(s => {
  s.lathe([[0, 0], [.36, 0], [.36, .05], [.27, .1], [.08, .16], [.06, .34], [.13, .4], [.06, .46], [.09, .52], [.3, .62], [.4, .82], [.43, 1.1], [.46, 1.12], [.46, 1.17], [.4, 1.17], [.36, .84], [0, .66]], 24, GOLD);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; s.ball(v3(Math.sin(a) * .405, .86, Math.cos(a) * .405), .066, 8, 5, jewel(i % 2 ? 4 : 1)); }
});
const crown = (): THREE.BufferGeometry => shape(s => {
  const n = 60, top = (k: number): number => { const u = k / n * 6 % 1; return .5 + .62 * (1 - Math.abs(u * 2 - 1)) ** 1.3; };
  const P = (r: number, y: number, k: number): V => { const a = k / n * TAU, lean = 1 + .13 * y; return v3(Math.sin(a) * r * lean, y, Math.cos(a) * r * lean); };
  for (let k = 0; k < n; k++) {
    const y0 = top(k), y1 = top(k + 1), way = P(1, 0, k + .5);
    s.quad(P(1, .24, k), P(1, .24, k + 1), P(1, y1, k + 1), P(1, y0, k), way, GOLD);
    s.quad(P(.9, .02, k), P(.9, .02, k + 1), P(.9, y1, k + 1), P(.9, y0, k), way.clone().negate(), GOLD);
    s.quad(P(1, y0, k), P(1, y1, k + 1), P(.9, y1, k + 1), P(.9, y0, k), Y, GOLD);
  }
  s.lathe([[.9, 0], [1.05, 0], [1.1, .05], [1.1, .2], [1.05, .25], [.98, .25]], n, GOLD);
  for (let i = 0; i < 6; i++) {
    const k = (i + .5) * 10;
    s.ball(P(.95, 1.18, k), .1, 10, 7, GOLD); s.ball(P(1, .52, k), .13, 8, 5, jewel(1));
    s.ball(P(1.1, .125, k + 5), .075, 8, 5, jewel(i % 2 ? 3 : 4)); s.ball(P(1.1, .125, k), .06, 8, 5, PEARL);
  }
});
const bar = (): THREE.BufferGeometry => shape(s => {
  const A = (x: number, y: number, z: number): V => v3(x * (y > 0 ? .62 : .8), y > 0 ? .5 : -.5, z * (y > 0 ? 1.62 : 1.8));
  s.quad(A(-1, 1, -1), A(1, 1, -1), A(1, 1, 1), A(-1, 1, 1), Y, GOLD);
  for (const d of [-1, 1]) {
    s.quad(A(d, 0, -1), A(d, 0, 1), A(d, 1, 1), A(d, 1, -1), v3(d, 0, 0), GOLD);
    s.quad(A(-1, 0, d), A(1, 0, d), A(1, 1, d), A(-1, 1, d), v3(0, 0, d), GOLD);
  }
  s.box(v3(0, .52, 0), [.34, .05, 1], GOLD);
});
/** 열린 궤짝: 널빤지 벽, 금 테, 넘치는 금화 */
const chest = (): THREE.BufferGeometry => shape(s => {
  for (let i = 0; i < 3; i++) {
    const y = .16 + i * .27;
    for (const d of [-1, 1]) { s.box(v3(0, y, d * .56), [1.8, .25, .1], WOOD); s.box(v3(d * .86, y, 0), [.1, .25, 1.06], WOOD); }
  }
  s.box(v3(0, .4, 0), [1.68, .72, 1.06], DARK);
  for (const x of [-.86, -.3, .3, .86]) s.box(v3(x, .42, .6), [.13, .86, .1], GOLD);
  for (const x of [-.92, .92]) for (const z of [-.56, .56]) s.box(v3(x, .42, z), [.1, .88, .16], GOLD);
  s.box(v3(0, .84, .59), [1.92, .1, .12], GOLD); s.box(v3(0, .66, .66), [.3, .34, .08], GOLD); s.ball(v3(0, .66, .72), .07, 8, 5, DARK);
  const lid = turn(X, -1.15), hinge = v3(0, .86, -.56);
  for (let i = 0; i < 6; i++) {
    const a = (i + .5) / 6 * Math.PI, c = v3(0, Math.sin(a) * .5, .58 - Math.cos(a) * .58), q = lid.clone().multiply(turn(X, a - Math.PI / 2));
    s.box(c.clone().applyQuaternion(lid).add(hinge), [1.8, .09, .33], WOOD, q);
    for (const x of [-.86, 0, .86]) s.box(v3(0, c.y * 1.06, c.z).applyQuaternion(lid).add(hinge).add(v3(x, 0, 0)), [.13, .13, .35], GOLD, q);
  }
  for (let i = 0; i < 30; i++) {
    const x = (rnd(i, 61) - .5) * 1.5, z = (rnd(i, 62) - .5) * .9;
    s.lathe([[0, -.025], [.17, -.025], [.17, .025], [0, .025]], 12, GOLD, turn(X, (rnd(i, 63) - .5) * 1.3).multiply(turn(Z, (rnd(i, 64) - .5) * 1.3)), v3(x, .8 + .2 * (1 - x * x) * (1 - z * z * 2) + rnd(i, 65) * .06, z));
  }
  for (let i = 0; i < 5; i++) s.ball(v3((rnd(i, 66) - .5) * 1.3, 1, (rnd(i, 67) - .3) * .6), .1, 6, 4, jewel(i));
});

// ── 그리기 ──
const SUN = new THREE.Vector3(DAYLIGHT.x, DAYLIGHT.y, DAYLIGHT.z).normalize();
const VERT = /* glsl */`
#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
attribute vec4 aColor; attribute vec3 aEdge;
#ifdef USE_INSTANCING
attribute vec4 aOwn;
#endif
uniform vec3 uSun;
varying vec3 vAt, vN, vLn, vEye, vC, vEdge; varying float vK; flat varying vec4 vOwn; flat varying vec3 vSun;
void main() {
  mat4 m = modelMatrix;
  vOwn = vec4(1., 1., 1., .5);
#ifdef USE_INSTANCING
  m = m * instanceMatrix; vOwn = aOwn;
#endif
  vec3 s = vec3(length(m[0].xyz), length(m[1].xyz), length(m[2].xyz));
  vec4 w = m * vec4(position, 1.);
  vAt = position; vLn = normal; vN = normalize(mat3(m) * (normal / (s * s))); vEye = cameraPosition - w.xyz;
  vC = aColor.rgb; vK = aColor.a; vEdge = aEdge; vSun = normalize(transpose(mat3(m)) * uSun);
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
#include <common>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
uniform vec3 uSun;
varying vec3 vAt, vN, vLn, vEye, vC, vEdge; varying float vK; flat varying vec4 vOwn; flat varying vec3 vSun;
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h2(vec2 p) { return vec2(h1(p), h1(p + 71.3)); }
float cover(float d, float w) { return 1. - smoothstep(-w, w, d); }
// 금: 해와 반사로 고른 네 단의 색면
vec3 gold(vec3 n, vec3 eye, vec3 tone) {
  vec3 r = reflect(-eye, n);
  float lit = dot(n, uSun) * .5 + .5, sky = r.y * .5 + .5, m = .56 * lit + .44 * smoothstep(.18, .82, sky);
  m += .07 * (.5 * sin(sky * 11. + r.x * 2.));
  vec3 c = mix(vec3(.235, .062, .022), vec3(.56, .185, .018), smoothstep(.26, .33, m));
  c = mix(c, vec3(.90, .37, .022), smoothstep(.50, .57, m));
  c = mix(c, vec3(1., .56, .062), smoothstep(.77, .84, m));
  c = mix(c, vec3(1., .90, .50), smoothstep(.962, .978, dot(n, normalize(uSun + eye))));
  c += vec3(.20, .10, .02) * smoothstep(.62, .9, 1. - max(0., dot(n, eye))) * lit;
  return c * tone;
}
// 게임 코인의 조는 얼굴(ui/coin-art.ts와 같은 치수, 반지름 1). 음수가 파인 곳. p.y는 아래쪽
float sleepy(vec2 p) {
  vec2 q = vec2(abs(p.x) - .32, p.y + .18); float a = atan(q.x, q.y);
  float lid = abs(a) < 1.09956 ? abs(length(q) - .22) : length(vec2(abs(q.x), q.y) - .22 * vec2(.89101, .45399));
  return min(lid - .07, (length((p - vec2(0., .36)) / vec2(.12, .16)) - 1.) * .13);
}
void main() {
  #include <logdepthbuf_fragment>
  vec3 eye = normalize(vEye), n = normalize(vN), c;
  vec2 toSun = normalize(vSun.xz + 1e-4);
#if KIND == 1
  vec3 tone = vOwn.rgb; vec2 p = vAt.xz; float w = fwidth(p.x) + fwidth(p.y);
  c = gold(n, eye, tone);
  if (abs(vLn.y) > .9 && length(p) < .82) {
    float near = 1. - smoothstep(.05, .16, w), fw = max(w * .6, .004); vec2 to = toSun * .024;
    float cut = cover(sleepy(p), fw), toward = cover(sleepy(p + to), fw), away = cover(sleepy(p - to), fw);
    c *= 1. - .5 * smoothstep(.70, .80, length(p)) * smoothstep(-.35, .7, dot(normalize(p + 1e-4), toSun));      // 테두리가 드리운 그늘
    vec3 carved = vec3(.275, .073, .006) * tone;
    c = mix(c, carved, cut * near);
    c = mix(c, carved * .45, max(0., cut - toward) * near);                 // 해 쪽 벽은 그늘지고
    c = mix(c, vec3(1., .84, .36), max(0., toward - cut) * .8 * near);      // 맞은편 가장자리는 빛을 받는다
    c = mix(c, vec3(1., .84, .36), max(0., away - cut) * .15 * near);
  } else if (abs(vLn.y) < .5) {
    float a = atan(vAt.z, vAt.x) * 60. / 6.2831853, aw = fwidth(a); if (aw > 20.) aw = 1.;
    c *= 1. - .42 * cover(abs(fract(a) - .5) - .17, aw * .7) * (1. - smoothstep(.25, .6, aw));
  }
#elif KIND == 2
  // 비탈: 겹친 금화. 위에 놓인 것이 아래 것을 가리고 그늘을 드리운다
  vec2 q = vAt.xz / 4.2; float w = length(fwidth(q)), near = 1. - smoothstep(.16, .55, w);
  vec2 cell = floor(q), at = vec2(0.), id = vec2(0.); float best = -1., rad = 1., under = 0.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    vec2 g = cell + vec2(float(x), float(y)), o = g + .5 + (h2(g) - .5) * .8; float r = mix(.60, .82, h1(g + 9.1)), z = h1(g + 40.7);
    if (length(q - o) < r && z > best) { best = z; at = (q - o) / r; id = g; rad = r; }
  }
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    vec2 g = cell + vec2(float(x), float(y)), o = g + .5 + (h2(g) - .5) * .8; float r = mix(.60, .82, h1(g + 9.1)), z = h1(g + 40.7);
    if (z > best + .001) under = max(under, cover(length(q + toSun * .15 - o) - r, max(w, .02)));
  }
  float kindOf = h1(id + 5.5), d = length(at), aw = w / rad;
  vec3 tone = kindOf < .16 ? vec3(1.03, .78, .62) : kindOf < .36 ? vec3(1.04, 1.14, 1.7) : vec3(1., .96, .9);
  vec2 lean = (h2(id + 3.3) - .5) * .85;
  float bevel = smoothstep(.80, .88, d) * (1. - smoothstep(.92, 1., d) * 2.);
  c = gold(normalize(n + vec3(lean.x, 0., lean.y) + vec3(at.x, 0., at.y) * bevel * -.55 * near), eye, tone);
  float a = h1(id + 77.) * 6.2831853; mat2 spin = mat2(cos(a), sin(a), -sin(a), cos(a)); vec2 p = spin * at;
  float fine = 1. - smoothstep(.10, .30, w), cut = cover(sleepy(p), max(aw * .6, .01)), toward = cover(sleepy(p + spin * toSun * .04), max(aw * .6, .01));
  c = mix(c, vec3(.275, .073, .006) * tone, cut * fine * .92);
  c = mix(c, vec3(1., .82, .34), max(0., toward - cut) * .6 * fine);
  c *= 1. - .30 * smoothstep(.74, .77, d) * (1. - smoothstep(.79, .82, d)) * near;
  c *= 1. - .55 * smoothstep(.93, .985, d) * near;
  c *= 1. - .46 * under * near;
  if (best < 0.) c = vec3(.17, .05, .02);
  c = mix(gold(n, eye, vec3(.86, .79, .74)) * (1. - .16 * smoothstep(.4, .7, h1(floor(vAt.xz / 13.)))), c, near);
#else
  if (vK > .87) c = gold(n, eye, vec3(1.));
  else if (vK > .62) {
    // 보석: 깎인 면마다 다른 밝기, 안쪽에서 꺾여 나오는 빛, 모서리의 흰 선
    vec3 tone = vOwn.rgb * vC, fn = normalize(vLn); float id = h1(floor(fn.xz * 23.) + floor(fn.y * 17.) + vOwn.a * 19.);
    float m = .62 * (dot(n, uSun) * .5 + .5) + .38 * id;
    c = tone * mix(.16, .95, smoothstep(.2, .9, floor(m * 6.) / 6. + .06));
    vec3 into = refract(-eye, n, .62);
    c += (tone + .03) * .55 * smoothstep(.62, .72, dot(into, -uSun) * .5 + .5) * id;
    c = mix(c, c * 1.55 + tone * .10 + .01, cover(abs(fract(dot(into, vec3(2.3, 3.1, 1.7)) * 1.6 + id) - .5) - .11, .02) * .6);
    float line = min(vEdge.x, min(vEdge.y, vEdge.z)), lw = max(fwidth(line), 1e-4);
    c = mix(c, tone * .75 + .22, (1. - smoothstep(lw * .5, lw * 1.6 + .02, line)) * .75);
    c = mix(c, vec3(1.), smoothstep(.90, .93, dot(n, normalize(uSun + eye))) * (.10 + .75 * cover(abs(fract(dot(vAt.xy + vAt.zz * .6, vec2(.9, .7)) + .35) - .5) - .075, .012)));
    c += (tone * .3 + vec3(.02, .03, .05)) * smoothstep(.55, .95, 1. - max(0., dot(n, eye)));
  } else if (vK > .37) {
    float lit = dot(n, uSun) * .5 + .5;
    c = mix(mix(vec3(.42, .36, .50), vec3(.93, .86, .82), smoothstep(.34, .42, lit)), vec3(1., .97, .94), smoothstep(.68, .74, lit));
    c += vec3(.12, .02, .10) * smoothstep(.5, .9, 1. - max(0., dot(n, eye)));
    c = mix(c, vec3(1.), smoothstep(.96, .975, dot(n, normalize(uSun + eye))));
  } else {
    float lit = dot(n, uSun) * .5 + .5;
    c = vC * mix(.36, 1., smoothstep(.36, .44, lit) * .6 + smoothstep(.68, .74, lit) * .4) * (.86 + .24 * h1(floor(vec2(vAt.y * 6. + vAt.z * 5., 1.))));
  }
#endif
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
const paint = (kind: number): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uSun: { value: SUN } }, vertexShader: VERT, fragmentShader: FRAG, fog: true, defines: { KIND: kind, GIANT_NEAR: '.04' },
});
/** 보물 위에서 번갈아 반짝이는 별빛. 멀어도 가까워도 화면에서 비슷한 크기다 */
const glintMaterial = (time: THREE.IUniform<number>): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  uniforms: { uTime: time }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aOwn; uniform float uTime; varying float vOn; varying vec2 vUv; varying vec3 vTone;
void main() {
  vOn = pow(max(0., sin(uTime * aOwn.x + aOwn.y * 6.2831853)), 14.); vUv = uv * 2. - 1.; vTone = mix(vec3(1., .86, .5), vec3(1.), aOwn.z);
  vec3 at = (viewMatrix * vec4((modelMatrix * instanceMatrix)[3].xyz, 1.)).xyz; float far = -at.z;
  at -= normalize(at) * 2.5;
  at.xy += position.xy * clamp(far * .020, .9, 9.) * mix(.6, 1.25, aOwn.w) * vOn * (1. - smoothstep(900., 1500., far));
  gl_Position = projectionMatrix * vec4(at, 1.);
  #include <logdepthbuf_vertex>
}`,
  fragmentShader: /* glsl */`
#include <logdepthbuf_pars_fragment>
varying float vOn; varying vec2 vUv; varying vec3 vTone;
void main() {
  #include <logdepthbuf_fragment>
  vec2 a = abs(vUv); float s = max(0., 1. - (a.x + a.y + 9. * a.x * a.y)), core = max(0., 1. - length(vUv) * 2.6);
  gl_FragColor = vec4(vTone * (smoothstep(0., .22, s) * .9 + core * .6) * vOn, 1.);
}`,
});

export class Hoard {
  readonly root = new THREE.Group();
  /** 가까이에서만 그리는 작은 것들 */
  private readonly fine: THREE.Object3D[] = [];
  private readonly time = { value: 0 };
  private readonly v = new THREE.Vector3();

  /** faces: 둥근 더미의 삼각형(비탈, 큰 금화, 보석 차례). cat: 고양이가 올라와 자는 큰 금화의 자리. 그 둘레와 올라오는 쪽에는 높은 것을 놓지 않는다 */
  constructor(faces: readonly V[], cat: V) {
    this.root.name = 'hoard';
    let seed = 23;
    const R = (): number => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const any = (tilt: number): THREE.Quaternion => turn(Y, R() * TAU).multiply(turn(X, (R() - .5) * 2 * tilt)).multiply(turn(Y, R() * TAU));
    // 비탈
    this.lay(shape(s => {
      for (let i = 0; i + 2 < MOUND; i += 3) {
        const [a, b, c] = [faces[i], faces[i + 1], faces[i + 2]], mid = v3(0, 0, 0);
        const smooth = [a, b, c].map(p => {
          // 두 타원체의 매끄러운 법선
          const one = v3(p.x / 214 ** 2, (p.y + 6) / 900, p.z / 190 ** 2), two = v3((p.x - 30) / 128 ** 2, (p.y + 4) / 44 ** 2, (p.z - 40) / 100 ** 2);
          return (i < MOUND / 2 ? one : two).normalize();
        }) as [V, V, V];
        s.tri(a, b, c, mid.copy(smooth[0]).add(smooth[1]), PEARL, 0, smooth);
      }
    }), 2, null, 1.2);

    const big: Spot[] = [], small: Spot[] = [], jewels: Spot[] = [];
    const tone = (i: number): Color => { const t = i % 5 === 1 ? [1.04, 1.14, 1.7] : i % 3 === 0 ? [1.02, .78, .62] : [1, .97, .92]; return [t[0], t[1], t[2], R()]; };
    // 자리를 차지한 것들. 보석과 물건은 서로 파고들지 않게 빈 데에만 놓는다
    const taken: { x: number; z: number; r: number }[] = [];
    const free = (x: number, z: number, r: number): boolean => taken.every(t => Math.hypot(t.x - x, t.z - z) >= t.r + r);
    const mean = (from: number, count: number): V => { const s = v3(0, 0, 0); for (let i = 0; i < count; i++) s.add(faces[from + i]); return s.divideScalar(count); };
    // 큰 금화. 얼굴은 더미 밖에서 보는 쪽으로 바로 선다. 두꺼운 원통은 금화 여러 닢을 포갠 기둥이 된다
    for (let c = 0; c < COINS; c++) {
      const o = MOUND + c * COIN;
      let a = mean(o + 54, 27), b = mean(o + 81, 27);
      if (a.y < b.y) [a, b] = [b, a];
      const axis = a.clone().sub(b), tall = axis.length();
      axis.normalize();
      const side = axis.clone().cross(v3(0, 0, -1)).normalize(), ahead = side.clone().cross(axis), stand = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, axis, ahead));
      const n = Math.max(1, Math.round(tall / 4)), each = tall / n, out = v3(b.x, 0, b.z).normalize(), front = Math.atan2(out.dot(side), out.dot(ahead));
      taken.push({ x: a.x, z: a.z, r: n > 1 ? 11.5 : 10.8 });
      for (let k = 0; k < n; k++) {
        const at = b.clone().addScaledVector(axis, each * (k + .5));
        if (k < n - 1) at.addScaledVector(side, (R() - .5) * 1.7).addScaledVector(ahead, (R() - .5) * 1.7);
        big.push({ at: place(stand.clone().multiply(turn(Y, front + (R() - .5) * 1.1)), v3(11, each / .36, 11), at), own: tone(c + k * 2) });
      }
    }
    // 큰 보석. 처음 자리에서 시작해 서로, 그리고 금화 기둥과 고양이 자리에서 밀어낸다
    const stones = Array.from({ length: GEMS }, (_, g) => {
      const o = MOUND + COINS * COIN + g * GEM, at = mean(o, GEM);
      let size = 0;
      for (let i = 0; i < GEM; i++) size = Math.max(size, faces[o + i].distanceTo(at));
      return { x: at.x, z: at.z, r: size / 1.34 * 1.05, hue: 0 };
    });
    for (let pass = 0; pass < 400; pass++) for (const o of stones) {
      let px = 0, pz = 0;
      const shove = (x: number, z: number, room: number): void => {
        const dx = o.x - x, dz = o.z - z, l = Math.hypot(dx, dz);
        if (l < room) { px += (l > .01 ? dx / l : 1) * (room - l) * .5; pz += (l > .01 ? dz / l : 0) * (room - l) * .5; }
      };
      for (const h of stones) if (h !== o) shove(h.x, h.z, (o.r + h.r) * 1.12 + 1);
      for (const t of taken) shove(t.x, t.z, o.r + t.r - (t.r > 11 ? 0 : 2));
      shove(cat.x, cat.z, o.r + 17);
      o.x += px; o.z += pz;
      const far = Math.hypot(o.x, o.z / .9);
      if (far > 200) { o.x *= 200 / far; o.z *= 200 / far; }
    }
    stones.forEach((o, g) => {
      taken.push(o);
      // 가까운 보석끼리는 다른 색. 루비와 분홍은 한 색으로 친다
      let best = -1;
      for (let c = 0; c < JEWELS.length; c++) {
        let near = 1e9;
        for (let h = 0; h < g; h++) if (stones[h].hue === c || stones[h].hue + c === 6 && (c === 1 || c === 5)) near = Math.min(near, Math.hypot(stones[h].x - o.x, stones[h].z - o.z));
        near += (c * 7 + g * 5) % 6;
        if (near > best) { best = near; o.hue = c; }
      }
      jewels.push({ at: place(turn(Y, R() * TAU).multiply(turn(X, .35 + R() * .4)).multiply(turn(Y, R())), o.r, v3(o.x, slope(o.x, o.z) + o.r * .5, o.z)), own: [...JEWELS[o.hue], R()] });
    });

    // 비탈에 흩어진 것들
    const away = Math.hypot(cat.x, cat.z), ox = cat.x / away, oz = cat.z / away;
    const clear = (x: number, z: number, room: number): boolean => {
      const dx = x - cat.x, dz = z - cat.z, along = dx * ox + dz * oz;
      return Math.hypot(dx, dz) > room && !(along > 0 && Math.abs(dx * oz - dz * ox) < room * .8 + along * .3);
    };
    const on = (x: number, z: number, up = 0): V => v3(x, slope(x, z) + up, z);
    const scatter = (lo: number, hi: number): [number, number] => { const a = R() * TAU, r = Math.sqrt(lo * lo + (hi * hi - lo * lo) * R()); return [Math.sin(a) * r, Math.cos(a) * r * .9]; };
    for (let i = 0; i < 620; i++) {
      const [x, z] = scatter(60, 226), r = 2.4 + 3.2 * R() * R();
      if (clear(x, z, 12)) small.push({ at: place(any(Math.hypot(x, z) > 205 ? .06 : .5), v3(r, r * .9, r), on(x, z, r * .22)), own: tone(i) });
    }
    for (let i = 0; i < 26; i++) {
      // 작은 금화 기둥
      const [x, z] = scatter(120, 212), r = 3.4 + R() * 1.8;
      if (!clear(x, z, 20) || !free(x, z, r * 1.2)) continue;
      taken.push({ x, z, r: r * 1.2 });
      const n = 3 + Math.floor(R() * 7), foot = on(x, z, -1);
      for (let k = 0; k < n; k++) small.push({ at: place(turn(Y, R() * 6), v3(r, r * .9, r), v3((R() - .5) * r * .24, r * .324 * (k + .5), (R() - .5) * r * .24).add(foot)), own: tone(i + k) });
    }
    this.lay(coin(36, true), 1, big, .7);
    this.lay(coin(18, false), 1, small, .5, true);

    const cups: Spot[] = [], crowns: Spot[] = [], chests: Spot[] = [], bars: Spot[] = [], pearls: Spot[] = [], white: Color = [1, 1, 1, .5];
    const put = (to: Spot[], x: number, z: number, size: number, tilt: number, sink: number): void => { to.push({ at: place(any(tilt), size, on(x, z, -sink * size)), own: white }); };
    // 고양이 양옆에는 골라 놓는다
    const near = (side: number, out: number, r: number): [number, number] => {
      const x = cat.x + oz * side + ox * out, z = cat.z - ox * side + oz * out;
      for (let i = 0; i < 3000; i++) {
        const d = 1.1 * Math.sqrt(i), qx = x + Math.sin(i * 2.4) * d, qz = z + Math.cos(i * 2.4) * d;
        if (free(qx, qz, r) && clear(qx, qz, 17 + r * .5)) { taken.push({ x: qx, z: qz, r }); return [qx, qz]; }
      }
      return [x, z];
    };
    put(crowns, ...near(25, -2, 7), 6.4, .22, .1); put(cups, ...near(-24, 1, 5), 9.5, .16, .05); put(chests, ...near(-45, -8, 12), 11, .1, .1);
    for (let i = 0, k = 0; i < 700 && k < 70; i++) {
      const [x, z] = scatter(140, 210), what = k % 10, room = what === 0 ? 12 : what < 3 ? 7.5 : what < 6 ? 5.5 : what < 8 ? 7.5 : 8;
      if (!clear(x, z, 30) || !free(x, z, room)) continue;
      taken.push({ x, z, r: room }); k++;
      if (what === 0) put(chests, x, z, 9.5 + 2.5 * R(), .12, .12);
      else if (what < 3) put(crowns, x, z, 5 + 2.4 * R(), .5, .12);
      else if (what < 6) put(cups, x, z, 7 + 4 * R(), what === 5 ? 1.35 : .3, .04);
      else if (what < 8) for (let b = 0; b < 6; b++) {
        const q = turn(Y, i * 1.3), row = b < 3 ? 0 : b < 5 ? 1 : 2;
        bars.push({ at: place(q, 2.3, v3((b < 3 ? b - 1 : b < 5 ? b - 3.5 : 0) * 3.9, row * 2.3 + .4, 0).applyQuaternion(q).add(on(x, z))), own: white });
      } else {
        // 진주 목걸이
        const bend = R() * 6, wide = 5 + 3 * R();
        for (let b = 0; b < 26; b++) {
          const a = b / 26 * TAU;
          pearls.push({ at: place(new THREE.Quaternion(), .66 + .26 * Math.cos(a), on(x + Math.cos(a + bend) * wide * (1 + .25 * Math.sin(2 * a)), z + Math.sin(a + bend) * wide * .8, .8)), own: white });
        }
      }
    }
    for (let i = 0; i < 420; i++) {
      const [x, z] = scatter(70, 222), r = 1.7 + 3 * R() * R();
      if (!clear(x, z, 13) || !free(x, z, r * 1.1)) continue;
      taken.push({ x, z, r: r * 1.1 });
      jewels.push({ at: place(any(1.1), r, on(x, z, r * .4)), own: [...JEWELS[Math.floor(R() * JEWELS.length)], R()] });
    }
    this.lay(gem(), 0, jewels, .5);
    this.lay(cup(), 0, cups, .35); this.lay(crown(), 0, crowns, .35); this.lay(chest(), 0, chests, .45); this.lay(bar(), 0, bars, .3, true);
    this.lay(shape(s => s.ball(v3(0, 0, 0), 1, 10, 6, PEARL)), 0, pearls, .2, true);

    // 반짝임: 금화의 테와 보석 끝에서
    const glints = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), glintMaterial(this.time), 96), own = new Float32Array(96 * 4);
    for (let i = 0; i < 96; i++) {
      const from = i % 3 === 0 ? jewels : i % 3 === 1 ? big : small, a = R() * TAU;
      glints.setMatrixAt(i, new THREE.Matrix4().setPosition(v3(Math.cos(a) * .85, .24, Math.sin(a) * .85).applyMatrix4(from[Math.floor(R() * from.length)].at)));
      own.set([.7 + .9 * R(), R(), i % 3 === 0 ? 1 : .2, R()], i * 4);
    }
    glints.geometry.setAttribute('aOwn', new THREE.InstancedBufferAttribute(own, 4));
    glints.renderOrder = 3;
    this.root.add(glints);
    this.fine.push(glints);
  }

  /** 형상 하나를 여러 자리에 놓고 외곽선을 두른다. fine: 멀면 그리지 않는다 */
  private lay(geo: THREE.BufferGeometry, kind: number, spots: Spot[] | null, line: number, fine = false): void {
    let m: THREE.Mesh;
    if (spots) {
      const many = new THREE.InstancedMesh(geo, paint(kind), spots.length), own = new Float32Array(spots.length * 4);
      spots.forEach((s, i) => { many.setMatrixAt(i, s.at); own.set(s.own, i * 4); });
      geo.setAttribute('aOwn', new THREE.InstancedBufferAttribute(own, 4));
      m = many;
    } else m = new THREE.Mesh(geo, paint(kind));
    addOutline(m, line, undefined, true);
    m.castShadow = false;
    this.root.add(m);
    if (fine) this.fine.push(m);
  }

  update(t: number, camera: THREE.Camera): void {
    this.time.value = t;
    const near = this.root.getWorldPosition(this.v).distanceTo(camera.position) < NEAR;
    for (const o of this.fine) o.visible = near;
  }
}
