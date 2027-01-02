// 세계수 밑의 숲: 빛나는 버섯, 꽃과 고사리, 가지에 걸린 등불 줄과 엘프들의 빨래, 흩날리는 잎.
// 좌표는 미터이고 +z가 집 쪽(계단 앞)이다. 계단 왼편의 납작한 버섯 셋은 고양이가 뛰어올라 자는 자리다.
// 이끼 바닥은 땅 셰이더(ground-litter.ts)가 칠한다.
import * as THREE from 'three';
import { DAYLIGHT } from './art-direction';
import { shape, type Color, type Shape, type Spot } from './hoard';
import { addOutline } from './toon';

type V = THREE.Vector3;
type Own = Spot['own'];
const TAU = Math.PI * 2;
const v3 = (x: number, y: number, z: number): V => new THREE.Vector3(x, y, z);
const X = v3(1, 0, 0), Y = v3(0, 1, 0), Z = v3(0, 0, 1);
const turn = (axis: V, a: number): THREE.Quaternion => new THREE.Quaternion().setFromAxisAngle(axis, a);
const place = (q: THREE.Quaternion, s: V, p: V): THREE.Matrix4 => new THREE.Matrix4().compose(p, q, s);

/** 밟고 오르는 버섯: 자리, 갓 반지름, 높이 */
export const STEPS = [{ x: -62, z: 330, r: 11, h: 7 }, { x: -84, z: 322, r: 12, h: 15 }, { x: -110, z: 312, r: 21, h: 24 }] as const;
/** (x, z) 미터 자리의 버섯갓 높이. 없으면 0 */
export function groveHeight(x: number, z: number): number {
  for (const s of STEPS) {
    const d = Math.hypot(x - s.x, z - s.z) / s.r;
    if (d < 1) return s.h * (1 - .05 * d * d);
  }
  return 0;
}

// ── 형상(높이 1) ──
// 색의 네 번째 수: 1 그냥, .75 제 빛을 내는 것, .5 저마다의 색을 입는 것, .25 버섯갓
const paint = (r: number, g: number, b: number, a = 1): Color => { const c = new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace); return [c.r, c.g, c.b, a]; };
const CAP: Color = [1, 1, 1, .25], DYE: Color = [1, 1, 1, .5], STEM = paint(.90, .82, .68), GREEN = paint(.30, .55, .16);
const cap = (n: number, glow: boolean): THREE.BufferGeometry => shape(s => {
  s.lathe([[.17, 0], [.13, .2], [.11, .55], [.15, .66]], n / 2, STEM);
  s.lathe([[.15, .5], [.27, .44], [.13, .56]], n / 2, STEM);
  s.lathe([[.12, .68], [.5, .58], [.56, .57], [.58, .62], [.53, .74], [.41, .87], [.24, .96], [0, 1]], n, glow ? paint(.16, .62, .60, .75) : CAP);
});
const flatCap = (): THREE.BufferGeometry => shape(s => {
  s.lathe([[.5, 0], [.36, .2], [.3, .6], [.42, .8]], 24, STEM);
  s.lathe([[.35, .8], [.94, .64], [1, .66], [1.02, .76], [.99, .9], [.9, .95], [.6, .985], [0, 1]], 48, CAP);
});
const stone = (R: () => number): THREE.BufferGeometry => shape(s => {
  const rock = paint(.50, .47, .52), moss = paint(.36, .55, .16);
  const at = Array.from({ length: 6 }, (_, i) => {
    const row = Array.from({ length: 10 }, (_, k) => {
      const v = i / 5 * 1.75, a = k / 10 * TAU, r = .86 + .26 * R();
      return i ? v3(Math.sin(v) * Math.sin(a) * r, Math.max(-.1, Math.cos(v) * r), Math.sin(v) * Math.cos(a) * r) : v3(0, .95, 0);
    });
    return [...row, row[0]];
  });
  for (let i = 0; i < 5; i++) for (let k = 0; k < 10; k++) {
    const c = i < 2 || i === 2 && k % 3 ? moss : rock;
    s.face(at[i][k], at[i + 1][k], at[i + 1][k + 1], c);
    if (i) s.face(at[i][k], at[i + 1][k + 1], at[i][k + 1], c);
  }
});
const fern = (): THREE.BufferGeometry => shape(s => {
  for (let f = 0; f < 7; f++) {
    const a = f / 7 * TAU, o = v3(Math.sin(a), 0, Math.cos(a)), side = v3(o.z, 0, -o.x), way = Y.clone().addScaledVector(o, .3);
    const P = (u: number): V => o.clone().multiplyScalar(.1 + .85 * u).addScaledVector(Y, 1.25 * u - .95 * u ** 4);
    for (let i = 0; i < 11; i++) {
      const u = (i + .5) / 11, w = .30 * Math.sin(Math.PI * Math.min(1, u * 1.05 + .1)) + .03, p = P(u), q = P(u + .1), c = paint(.20 + .16 * u, .38 + .16 * u, .15, .5);
      for (const k of [1, -1]) s.tri(p, q, q.clone().sub(p).multiplyScalar(.9).add(p).addScaledVector(side, k * w).addScaledVector(Y, -.055), way, c);
    }
  }
});
const flower = (): THREE.BufferGeometry => shape(s => {
  s.lathe([[.035, 0], [.025, .9]], 4, GREEN);
  const leaf = (a: number, foot: number, [o1, w, y1]: readonly number[], [o2, y2]: readonly number[], c: Color): void => {
    const o = v3(Math.sin(a), 0, Math.cos(a)), d = v3(o.z, 0, -o.x), m = v3(0, foot, 0);
    const P = (out: number, side: number, up: number): V => m.clone().addScaledVector(o, out).addScaledVector(d, side).addScaledVector(Y, up);
    s.quad(m, P(o1, w, y1), P(o2, 0, y2), P(o1, -w, y1), Y, c);
  };
  for (const a of [.4, 3.3]) leaf(a, .1, [.2, .08, .24], [.4, .32], GREEN);
  for (let i = 0; i < 6; i++) leaf(i / 6 * TAU, .9, [.2, .13, .07], [.34, .03], DYE);
  s.ball(v3(0, .94, 0), .09, 8, 4, paint(.98, .74, .16));
});
const leaf = (): THREE.BufferGeometry => shape(s => {
  const tip = v3(0, .05, 1), tail = v3(0, 0, -.8), rib = v3(0, -.08, .1);
  for (const k of [-1, 1]) {
    const w = v3(k * .5, .1, .1), v = v3(k * .36, .08, -.4), c = k > 0 ? DYE : paint(.86, .86, .86, .5);
    s.tri(tip, w, rib, Y, c); s.tri(rib, w, v, Y, c); s.tri(rib, v, tail, Y, c);
  }
});
const lamp = (): THREE.BufferGeometry => shape(s => {
  const iron = paint(.24, .17, .20);
  s.lathe([[.03, -.3], [.03, 0]], 4, iron);
  s.lathe([[0, -.28], [.34, -.42], [.36, -.47], [0, -.47]], 8, iron);
  s.lathe([[.2, -1.02], [.32, -.8], [.28, -.47]], 8, paint(1, .80, .42, .75));
  s.lathe([[0, -1.14], [.24, -1.08], [.24, -1], [0, -1]], 8, iron);
});
/** 셔츠, 바지, 담요 */
const cloth = (kind: number): THREE.BufferGeometry => shape(s => {
  const flat = (c: Color, ...p: readonly (readonly [number, number])[]): void => {
    for (let i = 1; i + 1 < p.length; i++) s.tri(v3(...p[0], 0), v3(...p[i], 0), v3(...p[i + 1], 0), Z, c);
  };
  if (kind === 0) {
    flat(DYE, [-.3, 0], [.3, 0], [.3, -.95], [-.3, -.95]);
    flat(DYE, [-.3, 0], [-.3, -.32], [-.62, -.5], [-.7, -.26]);
    flat(DYE, [.3, 0], [.7, -.26], [.62, -.5], [.3, -.32]);
  } else if (kind === 1) {
    flat(DYE, [-.33, 0], [.33, 0], [.33, -.35], [-.33, -.35]);
    flat(DYE, [-.33, -.35], [0, -.35], [-.08, -1.1], [-.4, -1.1]);
    flat(DYE, [0, -.35], [.33, -.35], [.4, -1.1], [.08, -1.1]);
  } else for (let i = 0; i < 5; i++) {
    const y = -i * .24;
    flat(i % 2 ? paint(.97, .93, .84) : DYE, [-.55, y], [.55, y], [.55, y - .24], [-.55, y - .24]);
  }
});

// ── 그리기 ──
const SUN = new THREE.Vector3(DAYLIGHT.x, DAYLIGHT.y, DAYLIGHT.z).normalize();
const VERT = /* glsl */`
#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
attribute vec4 aColor;
#ifdef USE_INSTANCING
attribute vec4 aOwn;
#endif
uniform float uTime, uSway;
varying vec3 vAt, vN, vEye, vC; varying float vK; flat varying vec4 vOwn;
void main() {
  mat4 m = modelMatrix;
  vOwn = vec4(1., 1., 1., .5);
#ifdef USE_INSTANCING
  m = m * instanceMatrix; vOwn = aOwn;
#endif
  vec3 at = position, n = normal;
  float r = vOwn.a * 43.7;
#if DRIFT == 1
  // 나뭇잎이 팔랑이며 내려온다. 떨어지는 길은 세상의 미터로 잰다
  float u = fract(uTime * (.018 + .012 * fract(r * 3.1)) + r), a = uTime * (.7 + fract(r)) + r * 9.;
  mat3 spin = mat3(vec3(cos(a), 0., sin(a)), vec3(0., 1., 0.), vec3(-sin(a), 0., cos(a))) * mat3(vec3(1., 0., 0.), vec3(0., cos(a * 1.3), sin(a * 1.3)), vec3(0., -sin(a * 1.3), cos(a * 1.3)));
  at = spin * at * smoothstep(0., .04, u) * (1. - smoothstep(.97, 1., u)); n = spin * n;
  vec3 off = vec3(18. * sin(a * .6), 320. * (1. - u), 14. * cos(a * .47));
#elif DRIFT == 2
  at *= .35 + .65 * smoothstep(-.3, .8, sin(uTime * (1.2 + fract(r)) + r * 7.));
  vec3 off = vec3(7. * sin(uTime * .31 + r * 5.), 5. * sin(uTime * .43 + r * 3.), 7. * cos(uTime * .27 + r * 8.));
#endif
  vec3 s = vec3(length(m[0].xyz), length(m[1].xyz), length(m[2].xyz));
  vec4 w = m * vec4(at, 1.);
#if DRIFT > 0
  w.xyz += off;
#endif
  vec2 still = w.xz - modelMatrix[3].xz;      // 떠다니는 원점이 움직여도 바람결은 그대로다
  float push = sin(dot(still, vec2(.045, .03)) - uTime * 1.7) + .4 * sin(dot(still, vec2(.19, -.13)) + uTime * 3.1);
  w.xz += vec2(1., .5) * push * uSway * max(0., uSway < 0. ? -position.y : position.y) * s.y;
  vAt = position; vN = normalize(mat3(m) * (n / (s * s))); vEye = cameraPosition - w.xyz; vC = aColor.rgb; vK = aColor.a;
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
#include <common>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
uniform vec3 uSun; uniform float uTime;
varying vec3 vAt, vN, vEye, vC; varying float vK; flat varying vec4 vOwn;
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  #include <logdepthbuf_fragment>
  vec3 eye = normalize(vEye), n = normalize(vN) * (gl_FrontFacing ? 1. : -1.);
  float lit = dot(n, uSun) * .5 + .5, edge = 1. - max(0., dot(n, eye));
  vec3 tone = vK > .62 ? vC : vC * vOwn.rgb;
  if (vK < .37) {
    // 버섯갓: 위에는 크고 작은 점, 밑에는 주름
    float a = atan(vAt.z, vAt.x), d = length(vAt.xz);
    if (vAt.y > .62 && vN.y > -.1) {
      vec2 p = vec2(a * 2.2282, d * 3.4), cell = floor(p), f = fract(p) - .5;
      cell.x = mod(cell.x, 14.); f -= (vec2(h1(cell + vOwn.a * 31.), h1(cell + 7.)) - .5) * .24;
      f.x *= max(d, .2) * 1.5;
      float r = .13 + .14 * h1(cell + 3.3), w = min(.05, length(fwidth(vAt)) * 3.4) + .01;
      float spot = cell.y > 1.5 ? (1. - smoothstep(r - w, r + w, length(f))) * step(.25, h1(cell + 19.)) : 1. - smoothstep(.16 - w, .16 + w, d);
      tone = mix(tone, vec3(.93, .86, .70), spot);
      tone *= 1. - .25 * smoothstep(.86, .99, d);
    } else {
      float g = abs(fract(a * 7.64) - .5), w = fwidth(a * 7.64);
      tone = vec3(.72, .52, .36) * (w > .6 ? .75 : mix(.5, 1., smoothstep(.12 - w, .12 + w, g)));
    }
  }
  vec3 c = mix(tone * vec3(.40, .46, .66) + vec3(.004, .008, .02), tone * vec3(.82, .82, .84), smoothstep(.44, .47, lit));
  c = mix(c, tone * vec3(1.13, 1.06, .92) + .012, smoothstep(.70, .73, lit));
  c += vec3(.16, .12, .05) * smoothstep(.62, .7, edge) * smoothstep(.4, .7, lit) * (tone + .15);
  if (vK > .62 && vK < .87) c = tone * (1.25 + .12 * sin(uTime * 1.6 + vOwn.a * 40.)) + .25 * (1. - smoothstep(.1, .5, edge)) * tone;
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

interface Look { line?: number; /** 이보다 멀면 그리지 않는다(m) */ far?: number; sway?: number; /** 1 떨어지는 잎, 2 반딧불 */ drift?: number }

export class TreeGrove {
  readonly root = new THREE.Group();
  private readonly fine: { mesh: THREE.Object3D; far: number }[] = [];
  private readonly time = { value: 0 };
  private readonly v = new THREE.Vector3();

  /** solid: 나무 모형. size: 모형 한 칸의 미터. 모형이 차지한 땅(10m 칸)은 비운다 */
  constructor(solid: readonly THREE.Mesh[], size: number) {
    this.root.name = 'grove';
    const full = new Set<number>(), key = (x: number, z: number): number => (Math.round(x / 10) + 500) * 1000 + Math.round(z / 10) + 500;
    for (const { geometry } of solid) {
      const p = geometry.getAttribute('position'), index = geometry.index, n = index ? index.count : p.count, at = (i: number): number => index ? index.getX(i) : i;
      for (let i = 0; i + 2 < n; i += 3) {
        const t = [at(i), at(i + 1), at(i + 2)], ys = t.map(k => p.getY(k) * size);
        if (Math.min(...ys) > 30) continue;
        const xs = t.map(k => p.getX(k) * size), zs = t.map(k => p.getZ(k) * size);
        for (let a = 0; a <= 4; a++) for (let b = 0; a + b <= 4; b++) {
          const mix = (o: number[]): number => (o[0] * a + o[1] * b + o[2] * (4 - a - b)) / 4, y = mix(ys);
          if (y > .5 && y < 40) full.add(key(mix(xs), mix(zs)));
        }
      }
    }
    let seed = 41;
    const R = (): number => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const taken: { x: number; z: number; r: number }[] = STEPS.map(s => ({ x: s.x, z: s.z, r: s.r + 2 }));
    const open = (x: number, z: number, r: number): boolean => {
      if (Math.abs(x) < 34 && z > 0) return false;                        // 계단 앞길
      if (Math.hypot(x + 60, z - 352) < 24 + r) return false;             // 버섯으로 오르는 길
      const k = Math.ceil(r / 10);
      for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) if (full.has(key(x + i * 10, z + j * 10))) return false;
      return taken.every(t => Math.hypot(t.x - x, t.z - z) >= t.r + r);
    };
    const ring = (lo: number, hi: number): [number, number] => { const a = R() * TAU, d = lo + (hi - lo) * R() ** 1.4; return [Math.sin(a) * d, Math.cos(a) * d]; };
    const stand = (x: number, z: number, scale: V, lean = .12): THREE.Matrix4 => place(turn(v3(R() - .5, 0, R() - .5).normalize(), R() * lean).multiply(turn(Y, R() * TAU)), scale, v3(x, 0, z));
    const own = (c: readonly number[], k = 1): Own => [c[0] * k, c[1] * k, c[2] * k, R()];

    // 버섯. 밟는 셋은 갓이 납작하다
    const caps = [[.60, .045, .03], [.03, .30, .33], [.70, .24, .03], [.52, .30, .13], [.60, .045, .03], [.24, .09, .40]];
    this.lay(flatCap(), STEPS.map((s, i) => {
      const c = caps[i === 2 ? 1 : 0];
      return { at: place(turn(Y, i * 2), v3(s.r, s.h, s.r), v3(s.x, 0, s.z)), own: [c[0], c[1], c[2], .2 + i * .3] as const };
    }), { line: .3 });
    const shrooms: Spot[] = [], small: Spot[] = [], glow: Spot[] = [];
    for (let i = 0, k = 0; i < 4000 && k < 50; i++) {
      const [x, z] = ring(200, 470), h = (7 + 21 * R() * R()) * (Math.hypot(x, z) < 300 ? .7 : 1);
      if (!open(x, z, h * .42)) continue;
      k++;
      taken.push({ x, z, r: h * .42 });
      const tone = caps[k % 6], w = h * (.62 + .3 * R());
      shrooms.push({ at: stand(x, z, v3(w, h, w), .18), own: own(tone) });
      for (let c = 0, n = 2 + Math.floor(R() * 5); c < n; c++) {
        const a = R() * TAU, d = h * .5 + 3 + 5 * R(), sh = h * (.16 + .2 * R()), qx = x + Math.sin(a) * d, qz = z + Math.cos(a) * d;
        if (open(qx, qz, .5)) (k % 6 === 1 ? glow : small).push({ at: stand(qx, qz, v3(sh * .8, sh, sh * .8), .3), own: own(tone) });
      }
    }
    this.lay(cap(28, false), shrooms, { line: .3 });
    this.lay(cap(14, false), small, { line: .18, far: 1100 });
    this.lay(cap(14, true), glow, { line: .18, far: 1100 });

    // 이끼 낀 돌, 고사리, 꽃, 떨어진 잎
    const stones: Spot[] = [], ferns: Spot[] = [], flowers: Spot[] = [], litter: Spot[] = [];
    for (let i = 0; i < 260 && stones.length < 60; i++) {
      const [x, z] = ring(210, 520), r = 2.5 + 6 * R() * R();
      if (!open(x, z, r)) continue;
      taken.push({ x, z, r });
      stones.push({ at: stand(x, z, v3(r, r * (.6 + .3 * R()), r * .85)), own: own([1, 1, 1]) });
    }
    for (let i = 0; i < 1600 && ferns.length < 420; i++) {
      const [x, z] = ring(190, 540), h = 2 + 2.4 * R();
      if (open(x, z, 2)) ferns.push({ at: stand(x, z, v3(h, h * (.8 + .4 * R()), h), .2), own: own([.75 + .5 * R(), .85 + .35 * R(), .8]) });
    }
    const petals = [[.95, .93, .86], [.93, .24, .42], [.98, .66, .08], [.46, .28, .88], [.28, .56, .96]];
    for (let patch = 0; patch < 130; patch++) {
      const [cx, cz] = ring(215, 530), tone = petals[Math.floor(R() * 5)];
      for (let i = 0, n = 5 + Math.floor(R() * 9); i < n; i++) {
        const x = cx + (R() - .5) * 30, z = cz + (R() - .5) * 30, h = 3 + 3.4 * R();
        if (open(x, z, 1.2)) flowers.push({ at: stand(x, z, v3(h, h, h), .25), own: own(tone, .85 + .25 * R()) });
      }
    }
    const fall = [[.42, .60, .05], [.85, .48, .04], [.80, .22, .03], [.20, .42, .05]];
    for (let i = 0; i < 620; i++) {
      const [x, z] = ring(190, 560), s = .9 + 1.1 * R();
      if (open(x, z, .5)) litter.push({ at: place(turn(Y, R() * TAU).multiply(turn(X, (R() - .5) * .5)), v3(s, s, s), v3(x, .25, z)), own: own(fall[Math.floor(R() * 4)]) });
    }
    this.lay(stone(R), stones, { line: .22 });
    this.lay(fern(), ferns, { far: 1000, sway: .05 });
    this.lay(flower(), flowers, { far: 1000, sway: .05 });
    this.lay(leaf(), litter, { far: 800 });

    // 전망대 사이의 등불 줄과, 그 아래 엘프들의 빨래
    const left = v3(-196, 196, 128), mid0 = v3(-74, 222, 118), mid1 = v3(74, 222, 118), right = v3(196, 256, 128);
    const lamps: Spot[] = [], cloths: Spot[][] = [[], [], []], ink = paint(.34, .22, .15);
    const light = (p: V, _way: V, i: number): void => { lamps.push({ at: place(new THREE.Quaternion(), v3(6.4, 6.4, 6.4), p), own: own([[1, .60, .12], [1, .36, .16], [.45, .85, .55]][i % 3]) }); };
    const wash = (p: V, way: V, i: number): void => {
      const s = 9 + 3 * R();
      cloths[i % 3].push({ at: place(turn(Y, Math.atan2(-way.z, way.x)), v3(s, s, s), p), own: own(petals[i % 5], .9) });
    };
    const rope = (s: Shape, a: V, b: V, sag: number, hang: number, put: (p: V, way: V, i: number) => void): void => {
      const at = (u: number): V => a.clone().lerp(b, u).addScaledVector(Y, -sag * 4 * u * (1 - u)), n = 26, t = .45;
      for (let i = 0; i < n; i++) {
        const p = at(i / n), q = at((i + 1) / n), y = q.clone().sub(p).normalize(), x = y.clone().cross(Z).normalize(), z = x.clone().cross(y);
        const sides = [x, z, x.clone().negate(), z.clone().negate()];
        for (let k = 0; k < 4; k++) {
          const e = sides[k], f = sides[(k + 1) % 4], on = (o: V, d: V): V => o.clone().addScaledVector(d, t);
          s.quad(on(p, e), on(p, f), on(q, f), on(q, e), e.clone().add(f), ink);
        }
      }
      for (let i = 0; i < hang; i++) { const u = (i + .5) / hang; put(at(u), at(Math.min(1, u + .02)).sub(at(Math.max(0, u - .02))), i); }
    };
    const ropes = shape(s => {
      rope(s, left, mid0, 24, 9, light); rope(s, right, mid1, 30, 9, light); rope(s, mid0, mid1, 15, 9, light);
      rope(s, left.clone().add(v3(8, -14, 2)), v3(-66, 178, 120), 13, 11, wash);
      rope(s, right.clone().add(v3(-8, -14, 2)), v3(66, 190, 120), 18, 12, wash);
    });
    this.lay(ropes, null, { line: .12 });
    this.lay(lamp(), lamps, { line: .2 });
    cloths.forEach((spots, kind) => this.lay(cloth(kind), spots, { sway: -.045 }));

    // 떨어지는 잎과 반딧불
    const air: Spot[] = [], flies: Spot[] = [];
    for (let i = 0; i < 170; i++) { const [x, z] = ring(150, 520), s = 2.4 + 2 * R(); air.push({ at: place(new THREE.Quaternion(), v3(s, s, s), v3(x, 0, z)), own: own(fall[Math.floor(R() * 4)]) }); }
    for (let i = 0; i < 130; i++) { const [x, z] = ring(200, 450), s = .5 + .5 * R(); flies.push({ at: place(new THREE.Quaternion(), v3(s, s, s), v3(x, 8 + 34 * R(), z)), own: own([1, .85, .3]) }); }
    this.lay(leaf(), air, { drift: 1 });
    this.lay(shape(s => s.ball(v3(0, 0, 0), 1, 6, 4, paint(1, .93, .55, .76))), flies, { far: 1100, drift: 2 });
  }

  /** 형상 하나를 여러 자리에 놓는다. 자리마다 한 번에 그린다 */
  private lay(geo: THREE.BufferGeometry, spots: readonly Spot[] | null, { line = 0, far = 0, sway = 0, drift = 0 }: Look): void {
    const material = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uSun: { value: SUN }, uTime: this.time, uSway: { value: sway } },
      vertexShader: VERT, fragmentShader: FRAG, fog: true, side: THREE.DoubleSide, defines: { DRIFT: drift, GIANT_NEAR: '.04' },
    });
    geo.deleteAttribute('aEdge');
    let m: THREE.Mesh, size = 1;
    if (spots) {
      const many = new THREE.InstancedMesh(geo, material, spots.length), own = new Float32Array(spots.length * 4);
      spots.forEach((s, i) => { many.setMatrixAt(i, s.at); own.set(s.own, i * 4); });
      geo.setAttribute('aOwn', new THREE.InstancedBufferAttribute(own, 4));
      // 늘여 놓은 모형이라 외곽선 굵기는 평균 크기로 나눈다
      size = spots.reduce((sum, s) => sum + this.v.setFromMatrixColumn(s.at, 1).length(), 0) / spots.length;
      many.frustumCulled = !drift;
      m = many;
    } else m = new THREE.Mesh(geo, material);
    if (line) addOutline(m, line / size, undefined, true);
    m.castShadow = false;
    this.root.add(m);
    if (far) this.fine.push({ mesh: m, far });
  }

  update(t: number, camera: THREE.Camera): void {
    this.time.value = t;
    const d = this.root.getWorldPosition(this.v).distanceTo(camera.position);
    for (const f of this.fine) f.mesh.visible = d < f.far;
  }
}
