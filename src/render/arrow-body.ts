// 궁수의 입체 화살: 네 날 촉, 여덟모 살대, 두께 있는 깃 세 장이 돌면서 난다. 청룡이 깃들면 두 줄기 기운이 화살을 감는다. 앞은 -z.
// uv.x: 0 살대, 1 촉, 2 깃. uv.y: 1이면 먹선 껍데기. 기운은 uv.x가 앞에서 뒤로 0..1, uv.y가 껍데기.
import * as THREE from 'three';
import { VOLT, type GrowthUniforms } from './shot-bodies';
import { FRAG_HEAD, FRAG_TAIL, VERT_HEAD, uniforms, type FxColors } from './toon-fx';

const COIL: FxColors = { hot: 0xf6ffff, warm: 0x7ce9ff, deep: 0x388cee, ink: 0x264080 };
type Face = [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
const TAU = Math.PI * 2, V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const round = (a: number, r: number, z: number): THREE.Vector3 => V(Math.cos(a) * r, Math.sin(a) * r, z);

class Mesh {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  geo(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
  /** 세모들을 바깥을 보게 넣고, 매끈한 법선으로 부풀릴 먹선 껍데기를 겹친다. */
  solid(part: number, faces: Face[]): void {
    const smooth = new Map<string, THREE.Vector3>(), key = (v: THREE.Vector3): string => v.toArray().map((n) => n.toFixed(4)).join();
    const flat = faces.map(([a, b, c, inside]) => {
      const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize(), turn = n.dot(a.clone().add(b).add(c).divideScalar(3).sub(inside)) < 0;
      if (turn) n.negate();
      const p = turn ? [a, c, b] : [a, b, c];
      for (const v of p) smooth.set(key(v), (smooth.get(key(v)) ?? V(0, 0, 0)).add(n));
      return { p, n };
    });
    for (const hull of [0, 1]) for (const { p, n } of flat) for (const v of p) {
      this.pos.push(v.x, v.y, v.z);
      this.nor.push(...(hull ? smooth.get(key(v))!.clone().normalize() : n).toArray());
      this.uv.push(part, hull);
    }
  }
}

function arrowGeometry(): THREE.BufferGeometry {
  const m = new Mesh();
  let f: Face[] = [];
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, inside: THREE.Vector3): void => { f.push([a, b, c, inside], [a, c, d, inside]); };
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8, b = (i + 1) * TAU / 8;
    quad(round(a, .1, -1.9), round(b, .1, -1.9), round(b, .1, 1.32), round(a, .1, 1.32), V(0, 0, -.3));
    f.push([round(a, .1, 1.32), round(b, .1, 1.32), V(0, 0, 1.32), V(0, 0, 0)]);
  }
  m.solid(0, f); f = [];
  const tip = V(0, 0, -3.4), root = V(0, 0, -1.62), core = V(0, 0, -2);
  for (let i = 0; i < 4; i++) {
    const a = i * TAU / 4, half = TAU / 8, blade = round(a, .54, -1.5);
    for (const side of [round(a - half, .15, -1.78), round(a + half, .15, -1.78)]) {
      const inside = V(blade.x * .3 - side.x * .05, blade.y * .3 - side.y * .05, -2.2);
      f.push([tip, blade, side, core], [blade, side, root, inside]);
    }
  }
  m.solid(1, f); f = [];
  for (let i = 0; i < 3; i++) {
    const a = Math.PI / 2 + i * TAU / 3, across = round(a + Math.PI / 2, 1, 0);
    const p = (r: number, z: number, thick: number): THREE.Vector3 => round(a, r, z).addScaledVector(across, thick), middle = p(.24, .95, 0);
    const near = [p(.07, .3, .055), p(.36, .74, .02), p(.4, 1.62, .02), p(.07, 1.2, .055)], far = [p(.07, .3, -.055), p(.36, .74, -.02), p(.4, 1.62, -.02), p(.07, 1.2, -.055)];
    quad(near[0], near[1], near[2], near[3], middle);
    quad(far[0], far[1], far[2], far[3], middle);
    for (let k = 0; k < 4; k++) quad(near[k], near[(k + 1) % 4], far[(k + 1) % 4], far[k], middle);
  }
  m.solid(2, f);
  return m.geo();
}

const SHADE = /* glsl */ `
float lightOn(vec3 n) { return dot(normalize(n), normalize(vec3(.42, .82, .38))); }`;
/** 껍데기는 뒷면만, 몸은 앞면만 그린다. */
const SIDES = 'bool hull = vHull > .5; if (hull == gl_FrontFacing) discard;';

let arrow: THREE.BufferGeometry | null = null, coils: THREE.BufferGeometry | null = null;

export function makeArrowBody(u: GrowthUniforms): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    uniforms: uniforms(VOLT, u), side: THREE.DoubleSide,
    vertexShader: /* glsl */ `${VERT_HEAD}
uniform float uTime, uForce, uReach, uStage, uSpirit;
varying float vPart, vHull; varying vec2 vRest;
void main() {
  vec3 p = position, n = normal;
  vPart = uv.x; vHull = uv.y; vRest = vec2(length(p.xy), p.z);
  if (uv.x < .5) p.xy *= mix(.95, 1.5, uForce) * (1. + .35 * uReach);
  else if (uv.x < 1.5) { float k = 1. + .35 * uForce + .5 * uReach + .15 * uSpirit; p.xy *= k; p.z = -3.4 + (p.z + 3.4) * (1. + .3 * (k - 1.)); }
  else p.xy *= 1. + .35 * uForce + .3 * uReach;
  if (uv.y > .5) p += normalize(n + vec3(0., 0., 1e-5)) * .05;
  float s = uTime * 4.5; mat2 turn = mat2(cos(s), sin(s), -sin(s), cos(s));
  p.xy = turn * p.xy; n.xy = turn * n.xy;
  float vigor = clamp(max(.45 * uForce + .55 * uReach + .1 * uStage, step(.001, uSpirit) * (.8 + .2 * uSpirit)), 0., 1.);
  vec4 mv = modelViewMatrix * vec4(p * mix(.82, 1.2, vigor), 1.);
  vP = position; vUv = uv; vN = (modelMatrix * vec4(n, 0.)).xyz; vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
varying float vPart, vHull; varying vec2 vRest;${SHADE}
void main() {
  ${SIDES}
  vec3 col = uInk;
  if (!hull) {
    // 세 단으로 끊긴 명암: 면마다 밝기가 달라 도는 동안 입체로 읽힌다
    float l = lightOn(vN);
    vec3 lit = mix(uWarm, uHot, .72), mid = uWarm, dark = uDeep;
    if (vPart > 1.5) { lit = mix(uWarm, uHot, .4); dark = mix(uDeep, uInk, .25); }
    else if (vPart > .5) { lit = uHot; mid = mix(uWarm, uHot, .45); dark = mix(uDeep, uWarm, .25); }
    col = l > .5 ? lit : l > -.05 ? mid : dark;
    if (vPart > 1.5) { if (vRest.x > .31) col = dark; else if (fract((vRest.y - vRest.x * 1.1) * 5.5) < .16) col = mix(col, uDeep, .6); }
    if (vPart < .5 && (abs(vRest.y + 1.45) < .09 || abs(vRest.y - .22) < .06 || vRest.y > 1.22)) col = mix(uInk, uDeep, step(-.05, l));
  }
  gl_FragColor = vec4(col, 1.);
  ${FRAG_TAIL}`,
  });
  const m = new THREE.Mesh(arrow ??= arrowGeometry(), mat);
  m.renderOrder = 5;
  m.frustumCulled = false;
  return m;
}

function coilGeometry(): THREE.BufferGeometry {
  const m = new Mesh(), sides = 7, steps = 72;
  for (const hull of [0, 1]) for (let id = 0; id < 2; id++) for (let i = 0; i < steps; i++) for (let k = 0; k < sides; k++) {
    for (const [di, dk] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const a = (k + dk) * TAU / sides;
      m.pos.push(Math.cos(a), Math.sin(a), id); m.nor.push(Math.cos(a), Math.sin(a), 0); m.uv.push((i + di) / steps, hull);
    }
  }
  return m.geo();
}

/** 청룡의 기운: 용의 몸처럼 화살을 감고 앞으로 흐르는 두 줄기. own은 spirit-aura.ts의 유니폼. */
export function makeCoils(own: Record<string, THREE.IUniform>): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  return new THREE.Mesh(coils ??= coilGeometry(), new THREE.ShaderMaterial({
    uniforms: uniforms(COIL, own), side: THREE.DoubleSide,
    vertexShader: /* glsl */ `${VERT_HEAD}
uniform float uTime, uWide, uGrown, uStrength, uGround;
varying float vT, vHull;
vec3 path(float t, float id) {
  float a = id * 3.1416 + t * 11. - uTime * 7., r = (.62 + .62 * sin(3.1416 * pow(t, .7))) * (1. + .12 * sin(t * 9. + uTime * 6. + id));
  return vec3(cos(a) * r, sin(a) * r, -5.2 + 11.5 * t);
}
void main() {
  float t = uv.x * uGrown, id = position.z;
  vec3 at = path(t, id), along = normalize(path(t + .01, id) - at), side = normalize(cross(along, vec3(0., 1., .01))), up = cross(side, along);
  float w = (.085 + .055 * uStrength) * smoothstep(0., .1, uv.x) * pow(1. - uv.x, .75);
  vec3 n = side * position.x + up * position.y, p = (at + n * w * (1. + .38 * uv.y)) * uWide;
  p.y = max(p.y, uGround + .15);
  vT = t; vHull = uv.y; vP = position; vUv = uv; vN = (modelMatrix * vec4(n, 0.)).xyz;
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
uniform float uGlow; varying float vT, vHull;${SHADE}
void main() {
  // side × along으로 세운 단면이라 앞뒤가 뒤집혀 있다
  bool hull = vHull > .5; if (hull != gl_FrontFacing) discard;
  float l = lightOn(vN);
  vec3 col = l > .35 ? uHot : l > -.25 ? uWarm : uDeep;
  if (!hull && l <= .35 && fract(vT * 16. + uTime * 3.) > .78) col = mix(uWarm, uHot, .5);
  if (hull) col = uInk;
  gl_FragColor = vec4(col * (.4 + .6 * uGlow), 1.);
  ${FRAG_TAIL.replace('gl_FragColor.rgb *= 0.52 + 0.48 * uEnergy;', '')}`,
  }));
}
