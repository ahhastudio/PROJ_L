// 궁수가 낀 2인 합동기의 화살. 불화살은 숯이 된 살대, 미늘 촉, 갈라진 불꽃 깃. 별빛 화살은 수정 촉, 금장식, 날개 깃, 살대를 감는 빛줄기. 앞은 -z.
// 색은 꼭짓점에, 칠하는 법은 aPaint.x에 담는다: 0 살대, 1 금속, 2 깃, 3 빛나는 것, 4 수정. aPaint.y는 먹선 껍데기의 굵기(m)다.
import * as THREE from 'three';
import { NOISE, fxTime } from './toon-fx';

const SHAFT = 0, METAL = 1, FEATHER = 2, GLOW = 3, CRYSTAL = 4;
const TAU = Math.PI * 2;
type V = THREE.Vector3;
const at = (a: number, r: number, z: number): V => new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z);
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

const paint = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  uniforms: { uTime: fxTime },
  vertexShader: /* glsl */ `#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 aColor; attribute vec2 aPaint;
varying vec3 vN, vAt, vWorld, vPaint; varying float vPart, vHull;
void main() {
  vPart = aPaint.x; vHull = aPaint.y; vAt = position; vPaint = aColor;
  vec3 p = position + normal * aPaint.y;
  vN = normalize((modelMatrix * vec4(normal, 0.)).xyz);
  vWorld = (modelMatrix * vec4(p, 1.)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
  #include <logdepthbuf_vertex>
}`,
  fragmentShader: /* glsl */ `#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uTime;
varying vec3 vN, vAt, vWorld, vPaint; varying float vPart, vHull;
${NOISE}
void main() {
  bool hull = vHull > .001;
  if (hull == gl_FrontFacing) discard;
  vec3 col = vec3(.13, .09, .17);
  if (!hull) {
    vec3 n = normalize(vN), eye = normalize(cameraPosition - vWorld);
    float l = dot(n, normalize(vec3(.42, .82, .38))), rim = 1. - abs(dot(n, eye));
    vec3 base = vPaint, dark = base * vec3(.52, .46, .66);
    // 세 단으로 끊긴 명암
    col = l > .45 ? mix(base, vec3(1.), .2) : l > -.1 ? base : dark;
    if (vPart < .5) {
      // 살대: 어두우면 갈라진 틈으로 불씨가 숨쉬고, 밝으면 금줄이 감긴다
      float a = atan(vAt.y, vAt.x);
      if (base.r < .5) {
        float crack = abs(n3(vec3(cos(a) * 2.2, sin(a) * 2.2, vAt.z * 3.4)) - .5), heat = .55 + .45 * sin(uTime * 9. - vAt.z * 3.);
        col = crack < .045 ? mix(vec3(1., .55, .12), vec3(1., .95, .6), heat) : crack < .09 ? vec3(.93, .27, .1) : col;
      } else if (fract(a / 6.28318 * 2. + vAt.z * .62) < .2) col = l > -.1 ? vec3(1., .81, .3) : vec3(.72, .45, .2);
    } else if (vPart < 1.5) {
      // 금속: 훑고 지나가는 반짝임
      if (fract(vAt.z * .16 - uTime * .9) < .07 || rim > .82) col = mix(col, vec3(1., .98, .84), .8);
    } else if (vPart < 2.5) {
      // 깃: 비스듬한 결
      if (fract((vAt.z - length(vAt.xy) * .9) * 7.5) < .17) col = mix(col, dark, .5);
    } else if (vPart < 3.5) col = mix(base, vec3(1.), l > .2 ? .55 : .12);
    else {
      // 수정: 가장자리가 밝고 속에 푸른 층이 비친다
      float layer = fract(vAt.z * .55 + length(vAt.xy) * 1.4 - uTime * .5);
      col = mix(l > .2 ? vec3(.93, 1., 1.) : base, vec3(.36, .7, 1.), layer < .3 ? .55 : 0.);
      if (rim > .7) col = vec3(1.);
    }
  }
  gl_FragColor = vec4(col, 1.);
  #include <logdepthbuf_fragment>
  #include <colorspace_fragment>
}`,
});

/** 화살 뒤로 찢어지는 불길. 네 겹이 저마다 짧아지며, 끝은 혀처럼 갈라진다. */
function flameMaterial(colors: readonly number[], seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uTime: fxTime, uSeed: { value: seed }, uC: { value: colors.map(rgb) } },
    vertexShader: /* glsl */ `#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aShell;
uniform float uTime, uSeed;
varying float vShell, vT; varying vec2 vRound;
${NOISE}
void main() {
  float t = uv.y; vShell = aShell; vT = t; vRound = position.xy;
  // 물방울처럼 부풀었다가 가늘어진다. 뒤로 갈수록 크게 너울거린다
  float body = sin(3.14159 * pow(clamp(t * .93 + .07, 0., 1.), .55)) * .92 + .1 * (1. - t);
  float lick = n3(vec3(position.xy * 1.6, t * 5. - uTime * 9. + uSeed)) - .5;
  float r = (body + lick * .75 * t) * (1.09 - aShell * .25);
  vec2 sway = vec2(sin(t * 6. - uTime * 13. + uSeed), cos(t * 5. - uTime * 11. + uSeed * 1.7)) * .3 * t * t;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy * r + sway, t * (1. - aShell * .17), 1.);
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: /* glsl */ `#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uTime, uSeed; uniform vec3 uC[4];
varying float vShell, vT; varying vec2 vRound;
${NOISE}
void main() {
  int shell = int(vShell + .5);
  if (vT > .34 + .8 * n3(vec3(vRound * 1.9, vT * 3.2 - uTime * 7. + uSeed + float(shell)))) discard;
  // 바깥 겹은 뒷면만 그려 속을 가리지 않는다
  if (shell < 3 && gl_FrontFacing) discard;
  gl_FragColor = vec4(uC[shell], 1.);
  #include <logdepthbuf_fragment>
  #include <colorspace_fragment>
}`,
  });
}

/** 칠할 색의 세 값을 그대로 담는다(three의 색 변환을 거치지 않는다). */
function rgb(hex: number): V { return new THREE.Vector3((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255); }

/** 한 덩이씩 쌓는다. 덩이마다 바깥을 보는 면과, 매끈한 법선으로 부풀릴 먹선 껍데기를 넣는다. */
class Maker {
  private readonly faces: { p: [V, V, V]; inside: V; color: number }[] = [];
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly par: number[] = [];

  tri(a: V, b: V, c: V, inside: V, color: number): void { this.faces.push({ p: [a, b, c], inside, color }); }
  quad(a: V, b: V, c: V, d: V, inside: V, color: number): void { this.tri(a, b, c, inside, color); this.tri(a, c, d, inside, color); }

  /** 덩이를 마친다. ink: 먹선의 굵기(m) */
  done(part: number, ink: number): void {
    const smooth = new Map<string, V>(), flat: { p: V[]; n: V; color: V }[] = [];
    const key = (v: V): string => `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;
    for (const { p: [a, b, c], inside, color } of this.faces) {
      const n = b.clone().sub(a).cross(c.clone().sub(a));
      if (n.lengthSq() < 1e-12) continue;
      n.normalize();
      const turn = n.dot(a.clone().add(b).add(c).divideScalar(3).sub(inside)) < 0;
      if (turn) n.negate();
      const p = turn ? [a, c, b] : [a, b, c];
      flat.push({ p, n, color: rgb(color) });
      for (const v of p) { const k = key(v), sum = smooth.get(k); if (sum) sum.add(n); else smooth.set(k, n.clone()); }
    }
    for (const hull of [false, true]) for (const { p, n, color } of flat) for (const v of p) {
      const way = hull ? smooth.get(key(v))!.clone().normalize() : n;
      this.pos.push(v.x, v.y, v.z); this.nor.push(way.x, way.y, way.z); this.col.push(color.x, color.y, color.z); this.par.push(part, hull ? ink : 0);
    }
    this.faces.length = 0;
  }

  /** 돌려 깎은 것: 앞에서 뒤로 (반지름, 자리, 여기부터 뒤쪽의 색) */
  lathe(sides: number, ...cut: (readonly [r: number, z: number, color: number])[]): void {
    for (let s = 0; s + 1 < cut.length; s++) for (let i = 0; i < sides; i++) {
      const a = i * TAU / sides, b = (i + 1) * TAU / sides, [r, z, color] = cut[s], [q, y] = cut[s + 1];
      // 가운데보다 안쪽을 기준으로 잡아, 턱진 면도 바깥을 본다
      const mid = at((a + b) / 2, Math.min(r, q) * .3, (z + y) / 2 + (q > r ? .2 : q < r ? -.2 : 0));
      this.quad(at(a, r, z), at(b, r, z), at(b, q, y), at(a, q, y), mid, color);
    }
  }

  /** 날개 하나짜리 촉날: 등뼈가 도드라지고 끝이 뒤로 젖혀진 미늘 */
  blade(angle: number, tip: number, shoulder: number, wide: number, barb: number, root: number, thick: number, edge: number, face: number): void {
    const across = at(angle + Math.PI / 2, thick, 0), t = new THREE.Vector3(0, 0, tip), bend = at(angle, wide * .62, shoulder), point = at(angle, wide, barb);
    const notch = at(angle, wide * .34, barb - (barb - shoulder) * .45), foot = at(angle, .02, root), spine = at(angle, wide * .3, shoulder + (barb - shoulder) * .2);
    const inside = spine.clone().multiplyScalar(.8).addScaledVector(foot, .2);
    for (const s of [1, -1]) {
      const up = spine.clone().addScaledVector(across, s), low = foot.clone().addScaledVector(across, s);
      this.tri(t, bend, up, inside, edge); this.tri(bend, point, up, inside, edge);
      this.tri(point, notch, up, inside, face); this.tri(notch, low, up, inside, face); this.tri(low, t, up, inside, face);
    }
  }

  /** 깃 한 장: 가닥이 층층이 갈라져 뒤로 젖혀진다. 안쪽에서 끝으로 색이 바뀐다 */
  vane(angle: number, from: number, to: number, reach: number, sweep: number, barbs: number, inner: number, middle: number, tip: number): void {
    const across = at(angle + Math.PI / 2, 1, 0), step = (to - from) / barbs;
    for (let i = 0; i < barbs; i++) {
      const k = (i + 1) / barbs, tall = reach * (.42 + .58 * Math.sin(Math.PI * (.16 + .5 * k))), a = from + step * i, lean = sweep * (.55 + .45 * k);
      const P = (r: number, z: number, thick: number): V => at(angle, r, z).addScaledVector(across, thick);
      const rows: [r: number, a: number, b: number, t: number, color: number][] = [
        [.06, a, a + step * 1.04, .06, inner],
        [.06 + tall * .5, a + lean * .42, a + step * 1.02 + lean * .46, .045, middle],
        [.06 + tall * .86, a + lean * .84, a + step * .82 + lean * .92, .025, tip],
        [.06 + tall, a + step * .55 + lean * 1.12, a + step * .62 + lean * 1.14, .012, tip],
      ];
      const inside = P(.06 + tall * .45, a + step * .5 + lean * .4, 0);
      for (let r = 0; r < 3; r++) {
        const [pr, pa, pb, pt, color] = rows[r], [qr, qa, qb, qt] = rows[r + 1];
        for (const s of [1, -1]) this.quad(P(pr, pa, s * pt), P(qr, qa, s * qt), P(qr, qb, s * qt), P(pr, pb, s * pt), inside, color);
        this.quad(P(pr, pa, pt), P(qr, qa, qt), P(qr, qa, -qt), P(pr, pa, -pt), inside, color);
        this.quad(P(pr, pb, pt), P(qr, qb, qt), P(qr, qb, -qt), P(pr, pb, -pt), inside, color);
      }
      this.done(FEATHER, .03);      // 가닥마다 먹선을 두른다
    }
  }

  /** 모가 선 보석 */
  gem(z: number, wide: number, front: number, back: number, sides: number, color: number): void {
    const mid = new THREE.Vector3(0, 0, z), a = new THREE.Vector3(0, 0, z - front), b = new THREE.Vector3(0, 0, z + back);
    for (let i = 0; i < sides; i++) { const p = at(i * TAU / sides, wide, z), q = at((i + 1) * TAU / sides, wide, z); this.tri(a, p, q, mid, color); this.tri(b, p, q, mid, color); }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), set = (name: string, data: number[], n: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(data, n));
    set('position', this.pos, 3); set('normal', this.nor, 3); set('aColor', this.col, 3); set('aPaint', this.par, 2);
    return g;
  }
}

function fireGeometry(): THREE.BufferGeometry {
  const gold = 0xffc43a, char = 0x4a2430, m = new Maker();
  m.lathe(8, [0, -1.7, char], [.13, -1.68, char], [.115, 0, char], [.13, 1.95, char], [0, 1.96, char]); m.done(SHAFT, .035);
  m.lathe(8, [.1, -1.98, gold], [.24, -1.86, gold], [.24, -1.68, gold], [.15, -1.56, gold], [.1, -1.55, gold]);
  m.lathe(8, [.1, .2, gold], [.2, .24, gold], [.2, .36, gold], [.1, .4, gold]);
  m.lathe(8, [.1, 1.84, gold], [.21, 1.9, gold], [.17, 2.12, gold], [0, 2.04, gold]); m.done(METAL, .035);
  for (const i of range(4)) { m.blade(i * TAU / 4, -3.7, -2.35, .72, -1.5, -1.8, .11, 0xffe9a0, 0xff8a24); m.done(METAL, .04); }
  for (const i of range(3)) m.vane(Math.PI / 2 + i * TAU / 3, .5, 1.75, .78, .62, 4, 0xc8261c, 0xff6a1e, 0xffd24a);
  return m.geometry();
}

function starGeometry(): THREE.BufferGeometry {
  const gold = 0xffcf4d, deep = 0xe79a2c, wood = 0xeafaff, ice = 0x8fe6ff, sky = 0x4fb4ff, m = new Maker();
  m.lathe(10, [0, -3.1, wood], [.17, -3.08, wood], [.15, 0, wood], [.19, 3.5, wood], [0, 3.52, wood]); m.done(SHAFT, .045);
  // 금장식: 촉 받침, 가운데 마디 둘, 오늬
  m.lathe(10, [.12, -3.6, gold], [.36, -3.4, gold], [.4, -3.2, deep], [.27, -3.02, gold], [.33, -2.9, gold], [.2, -2.72, gold], [.12, -2.7, gold]);
  for (const z of [-1.15, 1.25]) m.lathe(10, [.12, z - .2, gold], [.25, z - .14, deep], [.31, z, gold], [.25, z + .14, gold], [.12, z + .2, gold]);
  m.lathe(10, [.14, 3.34, gold], [.32, 3.44, gold], [.27, 3.74, deep], [.36, 3.86, gold], [.22, 4, gold], [0, 3.9, gold]); m.done(METAL, .045);
  // 수정 촉: 큰 네 날과 사이의 금 미늘
  for (const i of range(4)) { m.blade(i * TAU / 4, -6.3, -4.5, .98, -3.2, -3.7, .2, 0xffffff, ice); m.done(CRYSTAL, .05); }
  for (const i of range(4)) { m.blade((i + .5) * TAU / 4, -4.9, -4, .56, -2.75, -3.4, .1, gold, deep); m.done(METAL, .04); }
  // 날개 깃: 긴 네 장과 앞쪽의 짧은 네 장
  for (const i of range(4)) m.vane((i + .5) * TAU / 4, 1.55, 3.3, 1.35, 1.15, 6, sky, 0xc4f2ff, 0xffffff);
  for (const i of range(4)) m.vane(i * TAU / 4, 1.5, 2.5, .62, .6, 3, deep, gold, 0xfff0a8);
  m.gem(4.25, .3, .32, .55, 6, 0x9ff4ff); m.done(GLOW, .045);
  return m.geometry();
}

/** 살대를 감아 도는 두 줄기: 금빛과 얼음빛. 뒤로 갈수록 벌어지며 가늘어진다 */
function ribbonGeometry(): THREE.BufferGeometry {
  const m = new Maker(), steps = 44;
  for (const strand of [0, 1]) {
    const point = (i: number) => {
      const k = i / steps, a = strand * Math.PI + k * 9.6;
      return { c: at(a, .5 + 1.15 * k * k, -2.6 + 9.6 * k), out: at(a, 1, 0), w: .02 + .15 * Math.sin(Math.PI * Math.min(1, k * 1.05 + .03)) };
    };
    const ring = ({ c, out, w }: ReturnType<typeof point>): V[] => [
      c.clone().addScaledVector(out, w * .55), c.clone().setZ(c.z + w * 1.5), c.clone().addScaledVector(out, -w * .55), c.clone().setZ(c.z - w * 1.5)];
    for (let i = 0; i < steps; i++) {
      const p = point(i), q = point(i + 1), x = ring(p), y = ring(q), mid = p.c.clone().add(q.c).multiplyScalar(.5);
      for (let k = 0; k < 4; k++) m.quad(x[k], x[(k + 1) % 4], y[(k + 1) % 4], y[k], mid, strand ? 0x8feaff : 0xffd75a);
    }
    m.done(GLOW, .04);
  }
  return m.geometry();
}

/** 불길의 겹: 바깥부터 짙은 색에서 흰 심까지. uv.y는 앞에서 뒤로 */
function shellGeometry(): THREE.BufferGeometry {
  const sides = 14, steps = 16, pos: number[] = [], uv: number[] = [], shells: number[] = [];
  for (let shell = 0; shell < 4; shell++) for (let i = 0; i < steps; i++) for (let k = 0; k < sides; k++)
    for (const [di, dk] of [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]]) {
      const a = (k + dk) * TAU / sides, t = (i + di) / steps;
      pos.push(Math.cos(a), Math.sin(a), t); uv.push((k + dk) / sides, t); shells.push(shell);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aShell', new THREE.Float32BufferAttribute(shells, 1));
  return g;
}

const kept = new Map<() => THREE.BufferGeometry, THREE.BufferGeometry>();
function part(parent: THREE.Object3D, make: () => THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  let geo = kept.get(make);
  if (!geo) kept.set(make, geo = make());
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  parent.add(m);
  return m;
}
function flame(parent: THREE.Object3D, colors: readonly number[], seed: number, z: number, wide: number, long: number): void {
  const m = part(parent, shellGeometry, flameMaterial(colors, seed));
  m.position.z = z;
  m.scale.set(wide, wide, long);
}

export function fireArrow(index: number): THREE.Group {
  const g = new THREE.Group();
  part(g, fireGeometry, paint);
  flame(g, [0xd8301a, 0xff7a1e, 0xffc23a, 0xfff3b0], index * 3.7, 2.1, .27, 3.6);
  return g;
}

export function starArrow(): { group: THREE.Group; arrow: THREE.Mesh; ribbon: THREE.Mesh } {
  const group = new THREE.Group();
  group.position.z = -3.1;      // 촉이 조준진을 뚫고 나온다
  group.scale.set(1.25, 1.25, 1.1);
  const arrow = part(group, starGeometry, paint), ribbon = part(group, ribbonGeometry, paint);
  flame(group, [0x4a9cf5, 0x86dcff, 0xd2f8ff, 0xffffff], 1, 4.4, .24, 4.5);
  return { group, arrow, ribbon };
}
