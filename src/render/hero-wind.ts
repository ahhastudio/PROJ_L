// 합동기의 기운이 용사를 아래에서 밀어 올리는 바람: 머리카락·모자 꼬리·수염 끝·옷자락만 뿌리를 축으로 휘어 오르며 떨린다.
// 꼭짓점마다 축점·무게·들리는 회전을 형상에 한 번 새겨 두고(bakeWind), 배우마다 제 유니폼(setWind) 하나로 본체와 외곽선을 똑같이 돌린다.
// 얼굴·피부에는 새기지 않는다. 바람이 0이면 셰이더가 아무것도 하지 않아 평소 화면은 그대로다.
import * as THREE from 'three';
import type { ClassId } from '../sim/types';
import { IGNITE_BURST } from '../union-cinema';
import { BOIL_RATE } from './battle-face';

/** 배우 하나의 바람. uWind = (세기, 떨림 위상, 기운 빛 0..1), uKi = 기운의 색 */
export interface Wind { uWind: { value: THREE.Vector3 }; uKi: { value: THREE.Color }; }
export const createWind = (): Wind => ({ uWind: { value: new THREE.Vector3() }, uKi: { value: new THREE.Color(0xffa024) } });

/** 떨림은 표정과 같은 박자(초당 12장)로 끊어 넘긴다. 한 바퀴는 네 장쯤. */
const FLUTTER_HZ = 3.1;
export function blow(w: Wind, strength: number, seconds: number, ki?: number): void {
  const s = Number.isFinite(strength) ? Math.max(0, strength) : 0;
  const at = Math.floor(Math.max(0, seconds) * BOIL_RATE + 1e-4) / BOIL_RATE;
  w.uWind.value.set(s, s ? at * FLUTTER_HZ * Math.PI * 2 : 0, Math.min(1, s));
  if (ki !== undefined) w.uKi.value.setHex(ki);
}

/** 발동 k 0..1에 부는 바람: 서서히 일다가 기운이 터질 때 확 치솟고, 그 뒤로는 세게 이어진다. */
export function auraGust(k: number): number {
  if (!(k > 0)) return 0;
  if (k < IGNITE_BURST) return Math.min(1, k / .1) * (.3 + .3 * k / IGNITE_BURST);
  const since = k - IGNITE_BURST;
  return .8 + .45 * Math.min(1, since / .02 + .4) * Math.exp(-since / .1);
}
/** 내지르는 순간(since 0)에 다시 치솟는 바람. */
export const strikeGust = (since: number): number => .8 + (since < 0 ? 0 : .5 * Math.exp(-since / .2));

// ── 꼭짓점에 새기기 ─────────────────────────────────────────────

type V3 = THREE.Vector3;
/** 축점 root를 두고 회전 벡터 lift(라디안)만큼 들리며 sway(라디안)로 떨린다. w: 뿌리 0, 끝 1 */
interface Bend { root: V3; w: number; lift: V3; sway: number; }
type Rule = (p: V3) => Bend | null;

const v = (x: number, y: number, z: number): V3 => new THREE.Vector3(x, y, z);
const UP = v(0, 1, 0);
const ss = (a: number, b: number, x: number): number => THREE.MathUtils.smoothstep(x, Math.min(a, b), Math.max(a, b)) * (a < b ? 1 : -1) + (a < b ? 0 : 1);
const mean = (ps: readonly V3[]): V3 => ps.reduce((s, p) => s.add(p), v(0, 0, 0)).divideScalar(Math.max(1, ps.length));
const farthest = (from: V3, ps: readonly V3[]): V3 => ps.reduce((a, p) => (p.distanceToSquared(from) > a.distanceToSquared(from) ? p : a), ps[0]);

/** 머리 가운데 축에서 바깥으로 기운 위쪽: 기운이 머리카락을 미는 방향. */
const draft = (at: V3, out: number): V3 => { const r = v(at.x, 0, at.z); return r.lengthSq() > 1e-6 ? r.normalize().multiplyScalar(out).add(UP).normalize() : UP.clone(); };

/** 한 가닥(뿌리는 굵고 끝은 가늘다): 뿌리를 축으로 바람 쪽으로 most(라디안)까지 휜다. */
function strand(ps: readonly V3[], most: number, sway: number, from?: V3): Rule {
  const a = farthest(mean(ps), ps), b = farthest(a, ps), len = a.distanceTo(b);
  const ends = [a, b].map((e) => { const near = ps.filter((p) => p.distanceTo(e) < len * .3), c = mean(near); return { c, r: near.reduce((s, p) => s + p.distanceTo(c), 0) / near.length }; });
  const [root, tip] = from ? (ends[0].c.distanceTo(from) < ends[1].c.distanceTo(from) ? ends : [ends[1], ends[0]]) : ends[0].r > ends[1].r ? ends : [ends[1], ends[0]];
  const dir = tip.c.clone().sub(root.c), run = Math.max(1e-6, dir.length());
  dir.divideScalar(run);
  const wind = draft(mean([...ps]), .55), axis = v(0, 0, 0).crossVectors(dir, wind);
  const lift = axis.lengthSq() < 1e-6 ? axis.set(0, 0, 0) : axis.normalize().multiplyScalar(Math.min(most, dir.angleTo(wind) * .75));
  return (p) => ({ root: root.c, w: THREE.MathUtils.clamp((p.clone().sub(root.c).dot(dir) / run - .04) / 1.1, 0, 1), lift, sway });
}

/** 둥글게 두른 자락(옷단·단발): top 높이의 둘레를 축으로 아래 끝 low가 바깥으로 들린다. share: 그 자리의 몫 */
const skirt = (top: number, low: number, most: number, sway: number, share: (p: V3) => number = () => 1): Rule => (p) => {
  const w = ss(top, low, p.y) * share(p), r = v(p.x, 0, p.z);
  if (w <= 0 || r.lengthSq() < 1e-6) return null;
  r.normalize();
  return { root: v(p.x * .96, top, p.z * .96), w, lift: v(-r.z, 0, r.x).multiplyScalar(most), sway };
};

/** 통째로 기우는 덩이(상투·머리 마는 롤): 높이나 자리에 따른 몫 w만큼 축점 둘레로 까딱인다. */
const knob = (root: V3, sway: number, w: (p: V3) => number, lift = v(0, 0, 0)): Rule => (p) => ({ root, w: w(p), lift, sway });

/** 머리카락 덩이마다의 규칙. n: 꼭짓점 수로 큰 머리통과 작은 가닥을 가른다. */
function hairRule(cls: ClassId, ps: readonly V3[], box: THREE.Box3): Rule | null {
  const mid = box.getCenter(v(0, 0, 0));
  if (cls === 'sword') return ps.length > 300 ? null : ps.length > 80 ? knob(v(mid.x, box.min.y, mid.z), .3, (p) => ss(box.min.y, box.max.y, p.y)) : strand(ps, .95, .2);
  if (cls === 'archer') {
    if (ps.length > 300) return bob(1.62, 1.2);
    if (box.min.y > 2) return bun;
    return strand(ps, .8, .2, v(mid.x, 9, mid.z));
  }
  if (cls === 'priest') {
    if (ps.length > 300) return bob(1.6, 1.3);
    return ps.length > 100 ? skirt(1.75, 1.3, .3, .06) : strand(ps, .4, .12);
  }
  // 마법사: 모자 솔기는 그대로 두고, 입을 덮은 수염은 턱 아래부터만 앞으로 들린다
  if (box.min.y > 1.9) return null;
  if (mid.y > 1.6) return strand(ps, .75, .2, v(0, mid.y, mid.z));
  if (mid.y > 1.36) return knob(v(0, 1.4, .5), .05, (p) => ss(.1, .3, Math.abs(p.x)), v(0, 0, Math.sign(mid.x) * .26));
  const side = Math.abs(mid.x) > .15 ? Math.sign(mid.x) : 0;
  return side ? knob(v(side * .2, 1.38, .3), .05, (p) => ss(.24, .5, Math.abs(p.x)) * ss(1.4, 1.2, p.y), v(0, 0, side * .32)) : knob(v(0, 1.2, .34), .22, (p) => ss(1.2, .77, p.y), v(-.48, 0, 0));
}
/** 단발의 뒤·옆 끝. 이마와 볼에 닿는 앞쪽은 그대로 둔다. */
const bob = (top: number, low: number): Rule => skirt(top, low, .34, .07, (p) => ss(.3, .02, p.z));
const bun: Rule = knob(v(.1, 2.04, -.11), .26, (p) => 1.25 * ss(2.04, 2.48, p.y));

/** 잠옷 윗단과 반바지 끈. 끈은 고리·꼬리·매듭이 따로 떨어진 덩이다. */
function shirtRule(ps: readonly V3[], box: THREE.Box3): Rule | null {
  if (box.max.y > .53) return skirt(.8, .53, .3, .08);
  if (ps.length > 50) return null;
  const knot = v(0, .49, .41), x = box.getCenter(v(0, 0, 0)).x;
  return ps.length < 40 ? knob(knot, .3, (p) => ss(.5, .35, p.y), v(-.95, 0, Math.sign(x) * .5))
    : knob(knot, .16, (p) => ss(.01, .14, Math.abs(p.x)), v(0, 0, Math.sign(x) * .55));
}

/** 이어진 덩이로 나눈다(같은 자리의 꼭짓점은 하나로 본다). */
function pieces(geo: THREE.BufferGeometry, ps: readonly V3[]): number[][] {
  const ids = new Map<string, number>(), up: number[] = [];
  const of = ps.map((p) => { const k = `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`; let i = ids.get(k); if (i === undefined) { ids.set(k, i = up.length); up.push(i); } return i; });
  const top = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const at = geo.index, n = at ? at.count : ps.length;
  for (let i = 0; i + 2 < n; i += 3) {
    const [a, b, c] = [0, 1, 2].map((j) => top(of[at ? at.getX(i + j) : i + j]));
    up[b] = a; up[top(c)] = a;
  }
  const out = new Map<number, number[]>();
  of.forEach((o, i) => { const t = top(o); let l = out.get(t); if (!l) out.set(t, l = []); l.push(i); });
  return [...out.values()];
}

/** 끝점 at에서 표면을 따라 잰 거리(모자 꼬리가 아래로 늘어져도 몸통과 헷갈리지 않는다). */
function along(geo: THREE.BufferGeometry, ps: readonly V3[], list: readonly number[], at: V3): Map<number, number> {
  const key = (p: V3) => `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`;
  const near = new Map<string, { p: V3; to: Set<string>; d: number }>();
  for (const i of list) if (!near.has(key(ps[i]))) near.set(key(ps[i]), { p: ps[i], to: new Set(), d: Infinity });
  const ix = geo.index;
  for (let i = 0; ix && i + 2 < ix.count; i += 3) {
    const t = [0, 1, 2].map((j) => key(ps[ix.getX(i + j)]));
    for (const a of t) for (const b of t) if (a !== b && near.has(b)) near.get(a)?.to.add(b);
  }
  const open = [...near.values()].sort((a, b) => a.p.distanceTo(at) - b.p.distanceTo(at)).slice(0, 1);
  open[0].d = 0;
  while (open.length) {
    open.sort((a, b) => b.d - a.d);
    const cur = open.pop()!;
    for (const k of cur.to) { const n = near.get(k)!, d = cur.d + n.p.distanceTo(cur.p); if (d < n.d - 1e-6) { n.d = d; if (!open.includes(n)) open.push(n); } }
  }
  return new Map(list.map((i) => [i, near.get(key(ps[i]))!.d]));
}

/** 잠옷 모자: 꼬리 끝(방울 자리)에서 표면을 따라 tail(m) 안쪽만 꺾인 자리를 축으로 말려 오른다. */
const POM = v(.555, 1.55, -.205), CAP = v(.27, 2.36, -.08), TAIL = .95;
const CAP_LIFT = v(-.12, 0, 1.15), CAP_SWAY = .16;

/** 머리 마는 롤 셋: 머리통에 박힌 쪽을 축으로 통째로 까딱인다. */
const ROLLS = [v(0, 1.93, .46), v(0, 2.06, .26), v(0, 1.73, -.46)];
const roll: Rule = (p) => {
  const near = ROLLS.reduce((a, r) => (r.distanceTo(p) < a.distanceTo(p) ? r : a));
  return { root: near.clone().lerp(v(0, 1.6, 0), .3), w: 1, lift: v(near.z > 0 ? -.1 : .1, 0, 0), sway: .13 };
};

/**
 * 형상에 바람을 새긴다(aRoot = 축점과 무게, aLift = 회전 벡터와 떨림). 움직일 것이 없으면 false.
 * shell: 같은 형상에서 만든 외곽선. 본체와 같은 자리의 값을 그대로 옮겨 껍데기가 어긋나지 않는다.
 */
export function bakeWind(geo: THREE.BufferGeometry, cls: ClassId, name: string, shell?: THREE.BufferGeometry): boolean {
  if (!/^(Hair|PropA|PropB|Tank|Binding)$/.test(name)) return false;
  const pos = geo.getAttribute('position'), n = pos.count;
  const ps = Array.from({ length: n }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i));
  const root = new Float32Array(n * 4), lift = new Float32Array(n * 4);
  let moved = false;
  for (const list of pieces(geo, ps)) {
    const own = list.map((i) => ps[i]), box = new THREE.Box3().setFromPoints(own);
    let rule: Rule | null = null;
    if (name === 'Hair') rule = hairRule(cls, own, box);
    else if (name === 'Tank') rule = shirtRule(own, box);
    else if (name === 'Binding') rule = box.max.y < .7 ? skirt(.8, .53, .3, .08) : null;
    else if (cls === 'priest') rule = roll;
    else if (cls === 'archer') rule = box.min.y > 2 ? bun : null;
    else if (cls === 'mage' && box.min.x > .3) rule = knob(CAP, CAP_SWAY, () => 1, CAP_LIFT);
    else if (cls === 'mage' && own.length > 300) {
      const far = along(geo, ps, list, POM);
      for (const i of list) far.set(i, THREE.MathUtils.clamp(1 - far.get(i)! / TAIL, 0, 1));
      list.forEach((i) => put(i, { root: CAP, w: far.get(i)!, lift: CAP_LIFT, sway: CAP_SWAY }));
      continue;
    }
    if (rule) for (const i of list) put(i, rule(ps[i]));
  }
  function put(i: number, b: Bend | null): void {
    if (!b || b.w <= 0) return;
    moved = true;
    root.set([b.root.x, b.root.y, b.root.z, b.w], i * 4);
    lift.set([b.lift.x, b.lift.y, b.lift.z, b.sway], i * 4);
  }
  if (!moved) return false;
  geo.setAttribute('aRoot', new THREE.BufferAttribute(root, 4));
  geo.setAttribute('aLift', new THREE.BufferAttribute(lift, 4));
  if (!shell) return true;
  const at = new Map<string, number>(), sp = shell.getAttribute('position');
  for (let i = n - 1; i >= 0; i--) at.set(`${pos.getX(i)},${pos.getY(i)},${pos.getZ(i)}`, i);
  for (const [key, src] of [['aRoot', root], ['aLift', lift]] as const) {
    const out = new Float32Array(sp.count * 4);
    for (let i = 0; i < sp.count; i++) {
      const j = at.get(`${sp.getX(i)},${sp.getY(i)},${sp.getZ(i)}`);
      if (j !== undefined) out.set(src.subarray(j * 4, j * 4 + 4), i * 4);
    }
    shell.setAttribute(key, new THREE.BufferAttribute(out, 4));
  }
  return true;
}

// ── 재질 ───────────────────────────────────────────────────────

const TURN = /* glsl */ `
uniform vec3 uWind;
attribute vec4 aRoot, aLift;
vec3 windTurn(vec3 p, vec3 spin) {
  float a = length(spin);
  if (a < 1e-5) return p;
  vec3 k = spin/a;
  return p*cos(a)+cross(k,p)*sin(a)+k*dot(k,p)*(1.-cos(a));
}
// 물결이 뿌리에서 끝으로 타고 오른다
vec3 windSpin() {
  float ph = dot(aRoot.xyz,vec3(9.1,5.3,7.7));
  float a = sin(uWind.y+ph-aRoot.w*1.9), b = sin(uWind.y*1.618+ph*2.3-aRoot.w*1.1);
  return aRoot.w*uWind.x*(aLift.xyz*(1.+.26*b)+aLift.w*vec3(.55*b,0.,a));
}
`;
/** 기운의 빛: 아래와 등 뒤에서 온다. 앞을 보는 면은 건드리지 않고 테두리에만 색면 하나를 더한다(섞으면 찬 빛이 살빛과 만나 잿빛이 된다). 살은 턱이 허옇게 뜨지 않게 가늘게만. */
const GLOW = /* glsl */ `
if (uWind.z > 0.) {
  float kiEdge = 1.-max(0.,dot(normal,normalize(vViewPosition))), kiLow = .5-.5*normal.y;
  #if defined(USE_MAP) || defined(INK_SKIN)
    float kiRim = smoothstep(.7,.75,kiEdge*(.84+.2*kiLow))*uWind.z;
  #else
    float kiRim = smoothstep(.54,.6,kiEdge*(.72+.44*kiLow))*uWind.z;
  #endif
  outgoingLight = outgoingLight*(1.-.15*kiRim)+uKi*sqrt(uKi)*.45*kiRim;
}
`;

/** 재질에 바람을 태운다. moves: 형상에 바람이 새겨져 있다(외곽선도), lit: 기운 빛을 받는다. */
function fan(m: THREE.Material, w: Wind, moves: boolean, lit: boolean): void {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, gl) => {
    before.call(m, s, gl);
    s.uniforms.uWind = w.uWind;
    if (moves) {
      s.vertexShader = s.vertexShader.replace('void main() {', `${TURN}void main() {`)
        .replace('#include <skinnormal_vertex>', 'if (uWind.x > 0. && aRoot.w > 0.) objectNormal = windTurn(objectNormal,windSpin());\n#include <skinnormal_vertex>')
        .replace('#include <skinning_vertex>', 'if (uWind.x > 0. && aRoot.w > 0.) transformed = aRoot.xyz+windTurn(transformed-aRoot.xyz,windSpin());\n#include <skinning_vertex>');
    }
    if (!lit) return;
    s.uniforms.uKi = w.uKi;
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform vec3 uWind, uKi;\nvoid main() {').replace('#include <opaque_fragment>', `${GLOW}#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `${key}|wind${+moves}${+lit}`;
}

/** 원본 재질을 이미 가져다 쓴 배우가 있으면 바람을 태우기 전의 셰이더 손질을 여기 남긴다. */
const taken = new WeakMap<THREE.Material, Pick<THREE.Material, 'onBeforeCompile' | 'customProgramCacheKey'>>();

/**
 * 배우 하나의 몸(무기는 빼고)에 바람을 단다. 재질은 같은 종류의 배우들이 나눠 쓰므로 첫 배우만 원본을 쓰고 다음부터는 복제해 끼운다
 * (three는 재질 번호 차례로 그리므로, 원본을 그대로 써야 무기와 맞닿은 화소까지 예전과 같다). own: 이미 이 배우만 쓰는 재질
 */
export function wearWind(model: THREE.Object3D, w: Wind, own?: THREE.Material): void {
  const parts: { mesh: THREE.Mesh; src: THREE.Material; moves: boolean }[] = [];
  model.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || Array.isArray(mesh.material)) return;
    const moves = !!mesh.geometry.getAttribute('aRoot');
    if (mesh.name !== 'outline' || moves) parts.push({ mesh, src: mesh.material, moves });
  });
  // 복제할 때도 원래 재질을 만든 차례를 지킨다
  parts.sort((a, b) => a.src.id - b.src.id);
  const made = new Map<string, THREE.Material>();
  for (const { mesh, src, moves } of parts) {
    const key = `${src.id}:${+moves}`;
    let m = made.get(key);
    if (!m) {
      const plain = taken.get(src), { onBeforeCompile, customProgramCacheKey } = plain ?? src;
      // 외곽선 재질은 안 움직이는 부품도 함께 쓰므로 늘 복제한다
      if (src === own || (!plain && mesh.name !== 'outline')) { m = src; taken.set(src, { onBeforeCompile, customProgramCacheKey }); }
      else {
        m = src.clone();
        if (src.defines) m.defines = { ...src.defines };
        Object.assign(m, { onBeforeCompile, customProgramCacheKey });
      }
      fan(m, w, moves, mesh.name !== 'outline');
      made.set(key, m);
    }
    mesh.material = m;
  }
}
