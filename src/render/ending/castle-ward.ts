// 성을 감싼 결계(마왕성의 자줏빛, 인간 성의 푸른빛). 합동기가 꽂힌 자리에서 육각 판이 물결치며 드러나고, 네 신수의 봉인이 하나씩 깨질 때마다 금이 번지다가,
// 마지막에 판 하나하나가 유리 조각이 되어 날아간다. 판의 자리는 껍질과 조각이 같은 셈을 쓰므로 금 간 그대로 부서진다.
import * as T from 'three';
import { ENDING, STRIKE_OUT, WARD_FACE, clamp01, kick, ramp, rush } from '../../ending-cinema';
import { BEATS, repelAt, siegeCrack, SIEGE, type SiegeKind } from '../../siege-cinema';
import { REBUFF, rebuffCrack, rebuffForce, rebuffMend } from '../../rebuff-cinema';
import { CLASS_ORDER } from '../../sim/types';
import { GUARDIANS } from '../../ui/seals';
import { FRAG_TAIL, VERT_TAIL, type FxColors } from '../toon-fx';
import { makeRays, paint, type Part } from '../union-fx';
import { fx, GUARDIAN_DYES, makeNeedles, makeSplash, rnd, SHATTER } from './fx';

/** 결계의 가운데와 반지름(성 앞 바닥이 원점, m). 첨탑까지 덮게 위로 길쭉하다. */
export const CENTER = new T.Vector3(0, 0, -90), RADIUS = 240, TALL = 1.25;
export const STRIKE_HEIGHT = 26;
/** 광선이 꽂힌 쪽(가운데에서 본 방향). */
export const TOWARD = new T.Vector3(0, STRIKE_HEIGHT / (RADIUS * TALL), 0);
TOWARD.z = Math.sqrt(1 - TOWARD.y ** 2);
/** 육각 판의 폭(m)과, 조각이 되어 날아가는 판이 있는 둘레(m) */
export const CELL = 15;
const SHARDS_TO = 235;

/** 봉인의 반지름과 자리(꽂힌 자리에서 오른쪽·위·앞, m): 광선이 부딪히는 바로 위에 넷이 한 줄로 맞붙어 선다. */
const SEAL_SIZE = 17;
export const SEALS_AT: readonly (readonly [number, number, number])[] = [-3, -1, 1, 3].map(k => [k * SEAL_SIZE, 53, 14]);
/** 봉인이 놓인 쪽(결계 가운데에서 본 방향). */
function fromCenter([x, y]: readonly [number, number, number]): T.Vector3 {
  const v = new T.Vector3(x / RADIUS, (STRIKE_HEIGHT + y) / (RADIUS * TALL), 0);
  v.z = Math.sqrt(1 - v.lengthSq());
  return v;
}

type Rgb = readonly [number, number, number];
/** 결계의 빛깔: 판(어두운 쪽·밝은 쪽), 선, 유리 조각(짙은 쪽·밝은 쪽), 마법진 */
export interface WardTone { low: Rgb; high: Rgb; pale: Rgb; glassDeep: Rgb; glass: Rgb; sigil: string; holy: boolean; }
export const DEMON_WARD: WardTone = { low: [.42, .05, .44], high: [1, .16, .42], pale: [1, .74, .86], glassDeep: [.55, .1, .5], glass: [1, .36, .58], sigil: '#ff8fb4', holy: false };
export const HOLY_WARD: WardTone = { low: [.03, .12, .52], high: [.12, .5, 1], pale: [.86, .97, 1], glassDeep: [.08, .25, .74], glass: [.4, .78, 1], sigil: '#ffe9a0', holy: true };
const rgb = (c: Rgb): T.Vector3 => new T.Vector3(...c);

/** 봉인 하나의 모습. show: 떠오른 정도, pop: 떠오르며 넘친 정도, lead: 달아오른 정도, out: 깨진 뒤 흐른 초(음수면 온전하다), lit: 신수가 깃든 정도, flash: 섬광이 터진 뒤 흐른 초 */
export interface SealPose { show: number; pop: number; lead: number; out: number; lit: number; flash: number; }
/** 결계의 한순간. burst: 산산조각 난 뒤 흐른 초(음수면 온전하다), power: 신수의 힘으로 두꺼워진 정도, boil: 꽂힌 자리가 달아오른 정도, dyed: 신수마다 빛이 번지기 시작한 뒤 흐른 초(음수면 아직) */
export interface WardPose { t: number; jolt: number; crack: number; burst: number; force: number; hush: number; turned: number; power: number; boil: number; dyed: readonly number[]; seals: readonly SealPose[]; /** 판이 비쳐 안쪽의 성이 드러나는 정도 0..1(없으면 0) */ clear?: number; /** 금이 가늘어지며 아문 정도 0..1(없으면 0) */ mend?: number; }

export const HEX = /* glsl */ `
const vec2 HEX_S = vec2(1.,1.7320508);
// 가장 가까운 육각 판의 가운데(zw)와 그 가운데에서 벗어난 자리(xy)
vec4 hexAt(vec2 p) {
  vec4 c = floor(vec4(p,p-vec2(.5,1.))/HEX_S.xyxy)+.5;
  vec4 h = vec4(p-c.xy*HEX_S,p-(c.zw+.5)*HEX_S);
  return dot(h.xy,h.xy) < dot(h.zw,h.zw) ? vec4(h.xy,c.xy*HEX_S) : vec4(h.zw,(c.zw+.5)*HEX_S);
}
float hexEdge(vec2 p) { p = abs(p); return .5-max(dot(p,HEX_S*.5),p.x); }
float h21(vec2 p) { return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
`;

function makeShell(tone: WardTone) {
  return fx(new T.SphereGeometry(1, 96, 48, 0, Math.PI * 2, 0, Math.PI * .52), {
    uAge: { value: 0 }, uCrack: { value: 0 }, uMend: { value: 0 }, uBreak: { value: 0 }, uJolt: { value: 0 }, uToward: { value: TOWARD },
    uLow: { value: rgb(tone.low) }, uHigh: { value: rgb(tone.high) }, uPale: { value: rgb(tone.pale) },
    uPower: { value: 0 }, uClear: { value: 0 }, uBoil: { value: 1 }, uDyed: { value: [-1, -1, -1, -1] }, uFrom: { value: SEALS_AT.map(fromCenter) }, uDyes: { value: GUARDIAN_DYES },
  }, /* glsl */ `
void main() {
  vec3 q = position;
${VERT_TAIL}`, /* glsl */ `
uniform float uAge, uCrack, uMend, uBreak, uJolt, uPower, uClear, uBoil;
uniform float uDyed[4];
uniform vec3 uToward, uLow, uHigh, uPale, uFrom[4], uDyes[4];
${HEX}${SHATTER}
void main() {
  vec3 d = normalize(vP), e1 = vec3(1.,0.,0.), e2 = cross(uToward,e1);
  float m = acos(clamp(dot(d,uToward),-1.,1.))*${RADIUS.toFixed(1)};
  vec2 dir = normalize(vec2(dot(d,e1),dot(d,e2))+.00001), p = dir*m;
  // 부딪힌 자리에서 판이 차례로 드러난다
  vec4 hex = hexAt(p/${CELL.toFixed(1)});
  float id = h21(hex.zw), cell = length(hex.zw)*${CELL.toFixed(1)};
  float shown = smoothstep(0.,26.,uAge*520.-cell-30.*id);
  if (shown <= 0.) discard;
  if (uBreak > 0. && uBreak*330. > cell+26.*id) discard;
  float edge = hexEdge(hex.xy)*${CELL.toFixed(1)}, near = exp(-m/62.);
  float rim = pow(1.-abs(dot(normalize(vN),normalize(vV))),1.6);
  float wave = 0.;
  for (int i = 0; i < 3; i++) { float at = fract(uAge*.72+float(i)/3.)*260.; wave += exp(-pow((m-at)/15.,2.))*(1.-at/260.); }
  wave += uJolt*exp(-pow((m-uJolt*20.-90.*(1.-uJolt))/22.,2.))*1.4;
  float flick = step(.72,fract(id*7.+floor(uTime*9.)*.37))*near;
  float line = 1.-smoothstep(.25+.7*near,.6+.9*near,edge);
  // 금: 꽂힌 자리에서 각지게 뻗고, 그 둘레의 판은 거미줄처럼 가로로도 깨진다
  float gap = uCrack > .01 ? shatterLine(p,15.,uCrack*205.,17.,1.5+.5*uCrack) : 1e3;
  float web = uCrack*92.-m, a0 = atan(p.y,p.x)/6.2831853*15., ring = m/19.+jag(a0*2.,floor(m/19.))*.42;
  if (web > 0. && uCrack > .3) gap = min(gap,abs(fract(ring)-.5)*19.-.9*min(1.,web/20.)+step(.62,h1(floor(ring)*7.+floor(a0)))*1e3);
  // 아물 때는 길이를 두고 가늘어진다(짧아지면 가운데에 한 덩이로 뭉친다)
  gap += uMend*(3.+18.*exp(-m/9.));
  bool hot = gap < 0., ink = gap < 1.1+.6*uCrack;
  float glow = clamp(.1+.24*wave+.5*near*(.4+.6*flick)+.36*rim,0.,1.);
  vec3 col = mix(uLow,uHigh,clamp(glow*1.5,0.,1.));
  float alpha = .15+.5*glow+.2*rim;
  col = mix(col,mix(uHigh,uPale,clamp(near*1.4+wave,0.,1.)),line);
  // 깃든 신수마다 제 봉인에서 빛이 번져 나가, 지나간 자리의 판을 제 색으로 물들인다
  for (int i = 0; i < 4; i++) {
    if (uDyed[i] < 0.) continue;
    float far = acos(clamp(dot(d,uFrom[i]),-1.,1.))*${RADIUS.toFixed(1)}, reach = uDyed[i]*420.;
    if (far > reach) continue;
    float crest = exp(-(reach-far)/16.)*step(reach,900.);
    if (int(id*3.999) == i) { col = mix(col,mix(uDyes[i],vec3(1.),line*.5),.82); alpha = max(alpha,.4+.25*line); }
    col = mix(col,mix(uDyes[i],vec3(1.),.6),crest); alpha = max(alpha,crest);
  }
  alpha = mix(alpha,max(alpha,.48+.35*line+.25*rim),uPower);
  alpha = max(alpha*(1.-.8*uClear*(1.-rim)),line*(.42+.55*clamp(near+wave+rim,0.,1.))*(1.-.62*uClear*(1.-rim)));
  // 꽂힌 자리는 달아올라 하얗게 끓는다
  float boil = (22.+16.*n3(vec3(dir*6.,uTime*6.))+12.*uJolt)*uBoil-m;
  if (boil > 0.) { col = boil > 9. ? uHot : boil > 4. ? uWarm : uDeep; alpha = 1.; }
  if (ink) { col = uInk; alpha = max(alpha,.85); }
  if (hot) { col = uHot; alpha = 1.; }
  // 땅에 닿는 자락
  col = mix(col,uPale,smoothstep(.045,.0,vP.y)*.7);
  gl_FragColor = vec4(col,alpha*shown);
  ${FRAG_TAIL}`, { transparent: true, depthWrite: false });
}

/** 판마다 마름모 셋. 껍질에서 그 판이 사라지는 바로 그 순간 떨어져 나온다. */
function makeShards(tone: WardTone) {
  const cells: number[] = [], S = Math.sqrt(3), n = Math.ceil(SHARDS_TO / CELL) + 1;
  for (let half = 0; half < 2; half++) for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const x = (i + .5 + half * .5) * CELL, y = (j + .5 + half * .5) * S * CELL;
    if (Math.hypot(x, y) < SHARDS_TO) for (let r = 0; r < 3; r++) cells.push(x, y, r);
  }
  const g = new T.InstancedBufferGeometry(), R = CELL / S;
  // 육각형의 가운데와 이웃한 세 꼭짓점이 이루는 마름모
  const corner = (k: number) => [Math.sin(k * Math.PI / 3) * R, Math.cos(k * Math.PI / 3) * R, 0];
  g.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, ...corner(0), ...corner(1), ...corner(2)], 3));
  g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('cell', new T.InstancedBufferAttribute(new Float32Array(cells), 3));
  g.instanceCount = cells.length / 3;
  return fx(g, { uBreak: { value: 0 }, uToward: { value: TOWARD }, uGlassDeep: { value: rgb(tone.glassDeep) }, uGlass: { value: rgb(tone.glass) }, uPale: { value: rgb(tone.pale) } }, /* glsl */ `
attribute vec3 cell;
uniform float uBreak;
uniform vec3 uToward;
varying float vGlint, vSeed, vFade;
${HEX}
mat3 spin(vec3 u, float a) { float c = cos(a), s = sin(a), k = 1.-c; return mat3(c+u.x*u.x*k,u.y*u.x*k+u.z*s,u.z*u.x*k-u.y*s,u.x*u.y*k-u.z*s,c+u.y*u.y*k,u.z*u.y*k+u.x*s,u.x*u.z*k+u.y*s,u.y*u.z*k-u.x*s,c+u.z*u.z*k); }
void main() {
  vec2 c = cell.xy;
  float m = length(c), id = h21(c/${CELL.toFixed(1)}), seed = h21(c+cell.z*17.+3.), two = h21(c*1.7+cell.z*5.);
  float t = max(0.,uBreak-(m+26.*id)/330.), life = 1.05+.8*seed, k = t/life;
  // 판이 놓인 자리: 껍질 위의 거리와 방향을 되돌린다
  vec3 e1 = vec3(1.,0.,0.), e2 = cross(uToward,e1);
  vec2 dir = c/max(m,.001);
  vec3 out3 = cos(m/${RADIUS.toFixed(1)})*uToward+sin(m/${RADIUS.toFixed(1)})*(dir.x*e1+dir.y*e2);
  vec3 at = out3*vec3(1.,${TALL},1.)*${RADIUS.toFixed(1)};
  vec3 tx = normalize(e1-out3*dot(e1,out3)), ty = cross(out3,tx);
  mat3 turn = mat3(tx,ty,out3)*spin(normalize(vec3(seed-.5,two-.5,.35*(id-.5))),t*(3.+13.*two))*spin(vec3(0.,0.,1.),cell.z*2.0943951);
  float jet = exp(-m/70.);
  // 가운데 조각은 광선에 떠밀려 성 쪽으로 쏟아지고, 바깥 조각은 튕겨 나온다
  vec3 fly = out3*mix(34.+60.*seed,-210.*(.25+seed),jet)+(dir.x*e1+dir.y*e2)*(26.+90.*jet*(.3+two));
  vec3 q = at+fly*(1.-exp(-1.9*t))*.9-vec3(0.,24.*t*t,0.);
  float size = step(.0001,uBreak)*step(.0001,t)*(1.-smoothstep(.55,1.,k))*(.62+.5*two);
  vec4 mv = modelViewMatrix*vec4(q+turn*position*size,1.);
  vN = normalize(normalMatrix*turn*vec3(0.,0.,1.)); vV = normalize(-mv.xyz);
  vGlint = seed; vSeed = two; vFade = k;
  vP = position; vUv = uv;
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`, /* glsl */ `
varying float vGlint, vSeed, vFade;
uniform vec3 uGlassDeep, uGlass, uPale;
void main() {
  vec2 e = min(vUv,1.-vUv);
  float rim = min(e.x,e.y), face = abs(dot(normalize(vN),normalize(vV)));
  // 유리: 각도에 따라 하얗게 번뜩이는 판과 짙은 빛깔의 판이 갈린다
  float band = fract(vUv.x*.7+vUv.y*.9+face*2.3+vSeed);
  vec3 col = face > .9 || band < .13 ? vec3(1.,.96,.98) : face > .55 ? uGlass : uGlassDeep;
  if (vGlint > .86) col = mix(col,uWarm,.7);
  float a = face > .9 || band < .13 ? .95 : .62;
  if (rim < .07) { col = mix(uPale,vec3(1.),.45); a = 1.; }
  gl_FragColor = vec4(col,a);
  ${FRAG_TAIL}`, { transparent: true, depthWrite: false });
}

function canvas(size: number, paint: (g: CanvasRenderingContext2D) => void): T.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!; g.translate(size / 2, size / 2); paint(g);
  const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
  return map;
}

/** 꽂힌 자리에 떠오르는 마법진: 바깥 룬 고리와 안쪽 별 고리가 반대로 돈다. 마왕은 뿔 달린 왕관, 인간 성은 해와 왕관이다. */
function sigil(outer: boolean, tone: WardTone): T.CanvasTexture {
  return canvas(1024, g => {
    g.strokeStyle = g.fillStyle = tone.sigil; g.lineJoin = 'round';
    const ring = (r: number, w: number) => { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); };
    if (outer) {
      ring(498, 9); ring(470, 4); ring(396, 7);
      for (let i = 0; i < 24; i++) {
        g.save(); g.rotate(i * Math.PI / 12); g.translate(0, -433); g.lineWidth = 8;
        g.stroke(new Path2D(['M-16 22L0 -22L16 22M-9 6L9 6', 'M-14 -22L-14 22M-14 -22L14 -4L-14 6', 'M0 -22L16 0L0 22L-16 0Z', 'M-15 -22L15 22M15 -22L-15 22M0 -22L0 22', 'M-14 22L-14 -22L14 22L14 -22'][i % 5]));
        g.restore();
      }
    } else {
      ring(470, 10); ring(300, 6);
      g.lineWidth = 12;
      if (tone.holy) {
        // 성문의 해 시계를 닮은 열여섯 갈래 햇살
        for (let i = 0; i < 16; i++) { g.save(); g.rotate(i * Math.PI / 8); const long = i % 2 ? 392 : 456; g.fill(new Path2D(`M-34 -318L0 -${long}L34 -318Z`)); g.restore(); }
        g.scale(1.55, 1.55);
        g.fill(new Path2D('M-84 36L-98 -44L-50 -6L0 -70L50 -6L98 -44L84 36ZM-80 52L80 52L80 76L-80 76Z'));
        return;
      }
      g.beginPath();
      for (let i = 0; i <= 7; i++) { const a = i * 3 * Math.PI * 2 / 7; g.lineTo(Math.sin(a) * 466, -Math.cos(a) * 466); }
      g.stroke();
      // 가운데 뿔 달린 왕관
      g.scale(1.55, 1.55);
      g.fill(new Path2D('M-70 40L-92 -30L-46 2L0 -58L46 2L92 -30L70 40ZM-64 56L64 56L64 76L-64 76Z'));
    }
  });
}

/** 봉인 하나: 신수의 문양을 마왕의 사슬이 묶고 있다. */
function sealMap(i: number): T.CanvasTexture {
  const [, color, shape] = GUARDIANS[CLASS_ORDER[i]];
  return canvas(512, g => {
    g.fillStyle = '#1d0f2b'; g.beginPath(); g.arc(0, 0, 226, 0, 7); g.fill();
    g.strokeStyle = color; g.lineWidth = 20; g.stroke();
    g.lineWidth = 6; g.beginPath(); g.arc(0, 0, 190, 0, 7); g.stroke();
    g.save(); g.scale(9.6, 9.6); g.fillStyle = color; g.fill(new Path2D(shape), 'evenodd'); g.restore();
  });
}
/** 문양이 그려진 둥근 판. 들이받히면 그림 그대로 조각나 날아간다. uOut: 깨진 뒤 흐른 초(그 전에는 음수), uLead: 깨지기 직전 달아오른 정도 */
function sealPlate(i: number, color: T.Color) {
  const at: number[] = [], heart: number[] = [], corner: number[] = [], rings = [0, .34, .68, 1], lanes = 11;
  const node = (r: number, a: number): [number, number] => {
    const w = r > 0 && r < 3 ? .5 : 0, n = r * 31 + (a % lanes), q = (a + w * (rnd(n, 1) - .5)) / lanes * Math.PI * 2, far = rings[r] + w * .22 * (rnd(n, 2) - .5);
    return [Math.sin(q) * far, Math.cos(q) * far];
  };
  let n = 0;
  for (let r = 0; r < 3; r++) for (let a = 0; a < lanes; a++) {
    const p = node(r, a), q = node(r, a + 1), u = node(r + 1, a), v = node(r + 1, a + 1);
    for (const tri of r ? [[p, u, v], [p, v, q]] : [[p, u, v]]) {
      const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
      tri.forEach((e, k) => { at.push(e[0], e[1], 0); heart.push(cx, cy, rnd(n, 3), rnd(n, 4)); corner.push(+(k === 0), +(k === 1), +(k === 2)); });
      n++;
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(new Float32Array(at.length), 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(at.length / 3 * 2), 2));
  g.setAttribute('heart', new T.Float32BufferAttribute(heart, 4));
  g.setAttribute('corner', new T.Float32BufferAttribute(corner, 3));
  return fx(g, { tSeal: { value: sealMap(i) }, uTint: { value: color }, uOut: { value: -1 }, uLead: { value: 0 }, uLit: { value: 1 } }, /* glsl */ `
attribute vec4 heart; attribute vec3 corner;
uniform float uOut; varying vec3 vCorner; varying vec2 vAt; varying float vAge;
mat3 spin(vec3 u, float a) { float c = cos(a), s = sin(a), k = 1.-c; return mat3(c+u.x*u.x*k,u.y*u.x*k+u.z*s,u.z*u.x*k-u.y*s,u.x*u.y*k-u.z*s,c+u.y*u.y*k,u.z*u.y*k+u.x*s,u.x*u.z*k+u.y*s,u.y*u.z*k-u.x*s,c+u.z*u.z*k); }
void main() {
  float k = max(0.,uOut-.03*length(heart.xy)), size = 1.-smoothstep(.42,.8,k);
  vec2 away = heart.xy/max(.12,length(heart.xy));
  // 부딪힌 힘으로 확 벌어졌다가 렌즈 쪽으로 구르며 떨어진다
  vec3 q = vec3(heart.xy+away*(.9+1.7*heart.z)*(1.-exp(-6.*k)),(.4+2.6*heart.w)*(1.-exp(-4.*k)));
  q.y -= 2.6*k*k;
  q += spin(normalize(vec3(heart.z-.5,heart.w-.5,.3)),k*(5.+11.*heart.z))*(position-vec3(heart.xy,0.))*size*(1.+.5*heart.w*min(1.,k*4.));
  vCorner = corner; vAt = position.xy; vAge = k;
${VERT_TAIL}`, /* glsl */ `
uniform sampler2D tSeal; uniform vec3 uTint; uniform float uOut, uLead, uLit;
varying vec3 vCorner; varying vec2 vAt; varying float vAge;
void main() {
  vec4 s = texture2D(tSeal,.5+.46*vAt);
  if (s.a < .5) discard;
  float rim = min(vCorner.x,min(vCorner.y,vCorner.z));
  vec3 col = s.rgb*(.8+.9*uLead);
  // 신수가 깃들지 않은 봉인은 빛을 잃은 돌이다
  col = mix(mix(vec3(.1,.13,.24),vec3(.5,.56,.68),smoothstep(.12,.5,dot(s.rgb,vec3(.33))))*(1.+.5*uLead),col,uLit);
  // 깨진 결은 하얗게 달아올랐다가 신수의 색으로 식는다
  if (uOut >= 0.) { col = mix(col,uTint,.35); if (rim < .1) col = rim < .055 ? mix(vec3(1.),uTint,smoothstep(.1,.4,vAge)) : vec3(.07,.03,.1); }
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}

export class CastleWard {
  readonly root = new T.Group();
  private readonly shell;
  private readonly shards;
  private readonly splash = makeSplash();
  private readonly needles = makeNeedles(150);
  private readonly circles: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>[] = [];
  private readonly seals: { disc: ReturnType<typeof sealPlate>; flash: Part; ring: T.Mesh<T.RingGeometry, T.MeshBasicMaterial> }[] = [];

  /** tints: 봉인이 깨지거나 빛날 때의 색(직업 순서), dyes: 꽂힌 자리에서 튀는 네 빛. 없으면 저마다의 신수의 색 */
  constructor(tone = DEMON_WARD, tints?: readonly number[], dyes?: readonly number[]) {
    this.shell = makeShell(tone); this.shards = makeShards(tone);
    for (const m of [this.shell, this.shards]) { m.position.copy(CENTER); m.renderOrder = 8; }
    this.shell.scale.set(RADIUS, RADIUS * TALL, RADIUS);
    this.shards.renderOrder = 12;
    const hit = new T.Group();
    hit.position.set(0, STRIKE_HEIGHT, WARD_FACE + 1.5);
    hit.rotation.x = -Math.asin(TOWARD.y);
    for (const outer of [true, false]) {
      const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ map: sigil(outer, tone), transparent: true, depthWrite: false, fog: false, side: T.DoubleSide }));
      m.renderOrder = 9; m.position.z = outer ? .8 : 1.6;
      this.circles.push(m); hit.add(m);
    }
    if (dyes) this.splash.material.uniforms.uDyes.value = this.needles.material.uniforms.uDyes.value = dyes.map(c => new T.Color(c));
    this.splash.scale.setScalar(52); this.splash.position.z = 2;
    this.needles.position.z = 3;
    hit.add(this.splash, this.needles);
    const flat = new T.RingGeometry(.86, 1, 48);
    CLASS_ORDER.forEach((c, i) => {
      const color = new T.Color(tints?.[i] ?? GUARDIANS[c][1]);
      const disc = sealPlate(i, color), flash = makeRays();
      const ring = new T.Mesh(flat, new T.MeshBasicMaterial({ color, transparent: true, depthWrite: false, fog: false, side: T.DoubleSide }));
      paint(flash.u, { hot: 0xffffff, warm: color.clone().lerp(new T.Color(1, 1, 1), .6).getHex(), deep: color.getHex(), ink: 0x160a24 });
      flash.u.uSeed.value = i * 5.7;
      for (const m of [disc, flash.mesh, ring]) m.position.set(...SEALS_AT[i]);
      ring.position.z += 1; flash.mesh.position.z -= 2;
      flash.mesh.renderOrder = 11; disc.renderOrder = 12; ring.renderOrder = 12;
      hit.add(flash.mesh, disc, ring);
      this.seals.push({ disc, flash, ring });
    });
    this.root.add(this.shell, this.shards, hit);
  }

  /** 부딪힌 자리의 물보라와 빛 바늘을 공격의 색으로 물들인다. */
  tint(colors: FxColors): void { for (const m of [this.splash, this.needles]) paint(m.material.uniforms, colors); }

  /** t: 엔딩이 시작된 뒤 흐른 초 */
  at(t: number): void { this.show(demonPose(t)); }

  show(p: WardPose): void {
    const { t, jolt, burst, hush } = p, u = this.shell.material.uniforms;
    u.uAge.value = t; u.uJolt.value = jolt; u.uCrack.value = p.crack; u.uPower.value = p.power; u.uClear.value = p.clear ?? 0; u.uMend.value = p.mend ?? 0; u.uBoil.value = p.boil; u.uDyed.value = p.dyed;
    u.uBreak.value = this.shards.material.uniforms.uBreak.value = Math.max(0, burst);
    this.shell.visible = burst < .9; this.shards.visible = burst > 0 && burst < 2;

    this.splash.material.uniforms.uForce.value = Math.min(1.25, p.force);
    this.splash.rotation.z = t * 1.7;
    this.splash.visible = p.force > .02;
    const n = this.needles.material.uniforms;
    n.uForce.value = Math.min(1, burst > 0 ? 1.2 * Math.exp(-burst * 5) : p.force); n.uReach.value = 78 + 60 * jolt; n.uSize.value = .95;
    this.circles.forEach((c, i) => {
      const open = rush(t, .05 + i * .07, .42 + i * .07);
      c.visible = burst < 0;
      c.scale.setScalar((i ? 35 : 58) * (.3 + .7 * open) * (1 + .06 * jolt - .1 * hush));
      c.rotation.z = (i ? -1 : 1) * (.5 * t + .9 * open + .16 * p.turned);
      c.material.opacity = open * (.8 + .2 * jolt) * (.75 + .25 * Math.sin(t * 23 + i));
    });
    this.seals.forEach(({ disc, flash, ring }, i) => {
      const { show, pop, lead, out, lit, flash: age } = p.seals[i], u = disc.material.uniforms;
      // 문양은 떠오르며 살짝 넘쳤다가 자리 잡고, 부딪히기 직전에 달아오르며 떤다
      disc.visible = show > 0 && out < .85;
      disc.scale.setScalar(SEAL_SIZE * show * (1 + .35 * pop + .08 * lead));
      disc.rotation.z = out < 0 ? .06 * lead * Math.sin(t * 80) : 0;
      u.uOut.value = out; u.uLead.value = out < 0 ? lead : 1; u.uLit.value = lit;
      ring.visible = age >= 0 && age < .42;
      const open = rush(age, 0, .4);
      ring.scale.setScalar(SEAL_SIZE * (.8 + 2.6 * open)); ring.material.opacity = 1 - open;
      flash.mesh.visible = age >= 0 && age < .4;
      flash.u.uAge.value = clamp01(age / .4); flash.mesh.scale.setScalar(SEAL_SIZE * (2.2 + 1.5 * rush(age, 0, .12)));
    });
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse(o => {
      if (!(o instanceof T.Mesh)) return;
      o.geometry.dispose(); (o.material as T.MeshBasicMaterial).map?.dispose(); (o.material as T.ShaderMaterial).uniforms?.tSeal?.value.dispose(); o.material.dispose();
      if (o instanceof T.InstancedMesh) o.dispose();
    });
  }
}

/** 봉인 넷이 차례로 떠오르는 모습. */
const rise = (t: number, i: number): { show: number; pop: number } => ({ show: rush(t, ENDING.mark + i * .06, ENDING.mark + .16 + i * .06), pop: kick(t, ENDING.mark + .1 + i * .06, .1) });
const NO_DYE = [-1, -1, -1, -1] as const;

/** 마왕성: 처음 박힐 때 실금이 가고, 봉인이 하나 깨질 때마다 훌쩍 번진다. 깨지기 직전에는 온통 금이고, 한 박자 숨을 죽인다. */
function demonPose(t: number): WardPose {
  const { seals, shatter } = ENDING, burst = t - shatter, hush = ramp(t, seals[3] + .08, shatter - .05);
  return {
    t, burst, hush, power: 0, boil: 1, dyed: NO_DYE, turned: seals.filter(at => t >= at).length,
    jolt: Math.max(kick(t, 0, .22), ...seals.map(at => kick(t, at, .11))),
    crack: .1 * ramp(t, .1, .6) + seals.reduce((sum, at) => sum + .2 * rush(t, at, at + .12), 0) + .5 * ramp(t, seals[3] + .06, shatter),
    force: burst < 0 ? ramp(t, 0, .1) * (.7 + .08 * Math.sin(t * 31) + .3 * kick(t, 0, .22)) * (1 - .45 * hush) : 0,
    seals: seals.map((at, i) => ({ ...rise(t, i), lead: ramp(t, at - STRIKE_OUT, at), out: t - at, lit: 1, flash: t - at })),
  };
}

/** 인간 성. order: 박자마다 깃드는 신수의 번호(직업 순서), 신수가 없으면 0..3. ratio: 뚫는 데 드는 힘에 견준 힘 */
export function siegePose(kind: SiegeKind, order: readonly number[], t: number, ratio: number): WardPose {
  const beats = order.length, joined = kind === 'guardians', broke = kind === 'break', at = broke ? SIEGE.shatter : repelAt(beats), whole = !broke || t < at;
  const times = BEATS.slice(0, beats), hush = broke ? ramp(t, BEATS[3] + .08, at - .05) : 0;
  const since = (i: number) => { const k = order.indexOf(i); return k < 0 ? -1 : t - BEATS[k]; };
  const live = whole && (broke || t < at + .2);
  return {
    t, hush, burst: broke ? t - at : -1, turned: times.filter(b => t >= b).length, crack: siegeCrack(kind, beats, t, ratio),
    jolt: Math.max(kick(t, 0, .22), ...times.map(b => kick(t, b, .11)), broke ? 0 : 1.6 * kick(t, at, .3)),
    // 튕겨 내는 순간 물보라가 크게 터졌다가 스러진다
    force: live ? ramp(t, 0, .1) * (.7 + .08 * Math.sin(t * 31) + .3 * kick(t, 0, .22)) * (1 - .45 * hush) + (broke ? 0 : .7 * kick(t, at, .1)) : 0,
    power: joined ? times.reduce((sum, b) => sum + .8 / beats * rush(t, b, b + .3), 0) + .2 * rush(t, at, at + .2) : broke ? 0 : .55 * kick(t, at, .5),
    boil: broke ? 1 : 1 - rush(t, at + .04, at + .42),
    dyed: joined ? [0, 1, 2, 3].map(since) : NO_DYE,
    seals: [0, 1, 2, 3].map(i => {
      const age = since(i), lead = age < -STRIKE_OUT || order.indexOf(i) < 0 ? 0 : ramp(age, -STRIKE_OUT, 0);
      return { ...rise(t, i), lead: age < 0 ? lead : 1 - ramp(age, .1, .5) * .7, out: broke ? age : -1, lit: joined && age >= 0 ? rush(age, 0, .12) : 0, flash: order.indexOf(i) < 0 ? -1 : age };
    }),
  };
}

/** 마왕성의 결계가 공격을 튕겨 낸다. awake: 깨어난 신수(직업 순서). 깨어난 신수의 봉인만 빛나고 나머지는 돌로 남는다. */
export function rebuffPose(t: number, awake: readonly boolean[]): WardPose {
  const { push, out } = REBUFF;
  return {
    t: t + .12, burst: -1, hush: 0, turned: t < out ? 0 : -2 * rush(t, out, out + .4), dyed: NO_DYE,
    crack: rebuffCrack(t, awake.filter(Boolean).length), mend: rebuffMend(t), force: rebuffForce(t),
    jolt: Math.max(kick(t, 0, .2), kick(t, push, .12), 1.5 * kick(t, out, .42)),
    power: .8 * kick(t, out, .22), clear: rush(t, out + .1, out + .7), boil: 1 - rush(t, out + .02, out + .3),
    seals: awake.map((on, i) => {
      const at = out + .3 + i * .07;
      return { show: rush(t, at, at + .16), pop: kick(t, at + .08, .1), lead: 0, out: -1, lit: on ? 1 : 0, flash: -1 };
    }),
  };
}

/**
 * 들판에서 본 인간 성의 결계: 가까이 가면 옅은 둥근 막이 보이고, 맞으면 맞은 자리에서 물결이 번진다.
 * 원점은 성 앞 바닥, +z가 집 쪽이다. uFade: 보이는 정도, uHit: 맞은 뒤 흐른 초, uAt: 맞은 쪽(가운데에서 본 방향)
 */
export function makeVeil(tone = HOLY_WARD) {
  const m = fx(new T.SphereGeometry(1, 96, 48, 0, Math.PI * 2, 0, Math.PI * .52), {
    uFade: { value: 0 }, uHit: { value: 9 }, uAt: { value: TOWARD.clone() }, uLow: { value: rgb(tone.low) }, uHigh: { value: rgb(tone.high) }, uPale: { value: rgb(tone.pale) },
  }, /* glsl */ `
void main() {
  vec3 q = position;
${VERT_TAIL}`, /* glsl */ `
uniform float uFade, uHit; uniform vec3 uAt, uLow, uHigh, uPale;
${HEX}
void main() {
  vec3 d = normalize(vP), e1 = vec3(1.,0.,0.), t0 = normalize(vec3(0.,${(STRIKE_HEIGHT / (RADIUS * TALL)).toFixed(4)},1.)), e2 = cross(t0,e1);
  float m = acos(clamp(dot(d,t0),-1.,1.))*${RADIUS.toFixed(1)};
  vec4 hex = hexAt(normalize(vec2(dot(d,e1),dot(d,e2))+.00001)*m/${CELL.toFixed(1)});
  float edge = hexEdge(hex.xy)*${CELL.toFixed(1)}, rim = pow(1.-abs(dot(normalize(vN),normalize(vV))),2.2);
  float hit = acos(clamp(dot(d,uAt),-1.,1.))*${RADIUS.toFixed(1)}, left = exp(-uHit*2.6);
  float wave = (exp(-pow((hit-uHit*260.)/16.,2.))+exp(-hit/38.))*left;
  float drift = .5+.5*sin(d.y*9.-uTime*1.3), line = 1.-smoothstep(.2,.55,edge);
  vec3 col = mix(mix(uLow,uHigh,rim+.3*drift),uPale,max(line*.7,min(1.,wave)));
  float alpha = .05+.05*drift+.42*rim+line*(.1+.1*drift+.3*rim)+wave*(.35+.6*line);
  col = mix(col,uPale,smoothstep(.03,.0,vP.y)*.6);
  gl_FragColor = vec4(col,min(1.,alpha)*uFade);
  ${FRAG_TAIL}`, { transparent: true, depthWrite: false });
  m.position.copy(CENTER); m.scale.set(RADIUS, RADIUS * TALL, RADIUS); m.renderOrder = 7;
  return m;
}
