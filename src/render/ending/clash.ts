// 공격이 마왕성의 결계에 부딪혀 남기는 자국과 튕겨 나온 조각. 영웅마다 결계의 둥근 겉면에 다른 그림을 그린다.
// 검사: 결계를 가로로 길게 긁는 참격(백호가 깃들면 발톱 세 줄). 궁수: 파고드는 소용돌이와 껍질을 타고 번지는 번개. 마법사: 결계를 뒤덮는 불길.
import * as T from 'three';
import { REBUFF } from '../../rebuff-cinema';
import { rush, WARD_FACE } from '../../ending-cinema';
import type { ShotClass } from '../../sim/types';
import { FRAG_TAIL, VERT_TAIL, type FxColors } from '../toon-fx';
import { makeRays, paint, type Part } from '../union-fx';
import { CELL, CENTER, HEX, RADIUS, STRIKE_HEIGHT, TALL, TOWARD } from './castle-ward';
import { fx, rnd, SHATTER } from './fx';

const KIND: Record<ShotClass, number> = { sword: 0, archer: 1, mage: 2, priest: 2, union: 2 };

/** 결계의 겉면에 바로 붙은 자국. uZeal: 노드로 자란 정도, uSpirit: 신수가 깃들었는가 */
const makeScar = (kind: number, colors: FxColors) => fx(new T.SphereGeometry(1, 96, 48, 0, Math.PI * 2, 0, Math.PI * .52), {
  uT: { value: 0 }, uZeal: { value: 1 }, uSpirit: { value: 0 }, uToward: { value: TOWARD },
}, /* glsl */ `
void main() {
  vec3 q = position;
${VERT_TAIL}`, /* glsl */ `
uniform float uT, uZeal, uSpirit; uniform vec3 uToward;
${HEX}${SHATTER}
const float OUT = ${REBUFF.out.toFixed(2)}, PUSH = ${REBUFF.push.toFixed(2)};
float opening(float at, float span) { return 1.-pow(1.-clamp((uT-at)/span,0.,1.),3.); }
void main() {
  vec3 d = normalize(vP), e1 = vec3(1.,0.,0.), e2 = cross(uToward,e1);
  float m = acos(clamp(dot(d,uToward),-1.,1.))*${RADIUS.toFixed(1)};
  vec2 dir = normalize(vec2(dot(d,e1),dot(d,e2))+.00001), p = dir*m;
  float after = max(0.,uT-OUT), again = uT > PUSH ? exp(-(uT-PUSH)*7.) : 0., big = .62+.38*uZeal;
  vec3 col = uDeep; float alpha = 0.;
${[/* glsl */ `
  // 참격: 가운데 한 획이 먼저 긋고, 발톱 두 줄이 위아래로 따라붙는다
  float cool = smoothstep(.02,.75,after), best = 1e3, lane = 1e3, reach = 0.;
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    if (i > 0 && uSpirit < .5) break;
    float open = opening(k*.05,.17), L = (i == 0 ? 178. : 128.)*big*open*(1.+.12*again);
    float off = i == 0 ? 0. : i == 1 ? 27. : -25., mid = off+7.-.0012*p.x*p.x+1.8*jag(p.x/17.,k+2.);
    float s = 1.-p.x*p.x/max(1.,L*L);
    if (s <= 0.) continue;
    float w = (i == 0 ? 10.5 : 6.)*big*pow(s,.62)*(1.+.3*again+.16*sin(p.x*.34-uT*70.)*(1.-cool))*(1.-.72*cool);
    float e = abs(p.y-mid)/max(.01,w);
    if (e < best) best = e;
    lane = min(lane,abs(p.y-mid)); reach = max(reach,L);
  }
  if (best < 1.) {
    float hot = best+cool*.9+.18*(n3(vec3(p.x*.12-sign(p.x)*uT*16.,p.y*.5,1.))-.5);
    col = hot < .42 ? uHot : hot < .7 ? uWarm : hot < 1.15 ? uDeep : uInk;
    if (best > .86) col = uInk;
    alpha = 1.-smoothstep(.55,.95,after);
  } else if (lane < 34.*big && abs(p.x) < reach*1.12) {
    // 날이 긁고 지나가며 양옆으로 튀는 쇳불
    float run = n3(vec3(p.y*.95,abs(p.x)*.03-uT*11.,3.)), thin = smoothstep(34.*big,4.,lane)*(1.-cool)*step(uT,OUT+.12);
    if (run > .9-.24*thin-.08*again) { col = run > .86-.2*thin ? uHot : uWarm; alpha = thin > .03 ? 1. : 0.; }
  }
`, /* glsl */ `
  // 번개: 박자마다 갈래가 바뀌며 껍질을 타고 번진다. 가운데는 화살이 파고드는 소용돌이
  float beat = floor(uT*17.), live = 1.-smoothstep(.12,.7,after), open = opening(0.,.26)*(.72+.28*opening(PUSH,.16));
  float turn = 1.7*h1(beat)+.6*beat, c0 = cos(turn), s0 = sin(turn);
  vec2 r = mat2(c0,-s0,s0,c0)*p;
  float gap = shatterLine(r,9.,232.*open*big,21.,(4.6+3.*again)*live*big);
  gap = min(gap,shatterLine(r.yx*vec2(1.,-1.),mix(7.,15.,uZeal),150.*open*big,12.,2.6*live)+step(live,.02)*9.);
  if (live > .02 && gap < 2.4) { col = gap < -1.1 ? uHot : gap < .3 ? uWarm : gap < 1.4 ? uDeep : uInk; alpha = 1.; }
  // 번개가 지난 판이 번쩍인다
  vec4 hex = hexAt(p/${CELL.toFixed(1)});
  float lit = step(.74-.2*again,h21(hex.zw+beat*.37))*step(length(hex.zw)*${CELL.toFixed(1)},205.*open*big)*live;
  if (alpha < .5 && lit > 0.) { col = mix(uDeep,uWarm,smoothstep(.12,.0,hexEdge(hex.xy))); alpha = .42*lit; }
  float R = (34.+26.*uZeal)*open*(1.+.35*again)*(1.-smoothstep(0.,.22,after)), arm = fract(atan(p.y,p.x)/6.2831853*3.+m*.021-uT*7.);
  if (m < R) {
    float k = m/R, edge = min(arm,1.-arm);
    col = k < .3 || edge > .33 ? uHot : edge > .2 ? uWarm : edge > .08 ? uDeep : uInk;
    if (k > .9) col = uInk;
    alpha = 1.;
  }
`, /* glsl */ `
  // 불길: 꽂힌 자리에서 혀처럼 갈라지며 피어올라 결계를 감싸고, 튕겨 난 뒤에는 가운데부터 타 들어간다
  float open = .66*opening(0.,.32)+.34*opening(PUSH,.2), a = atan(p.y,p.x);
  vec2 flow = p*.024+vec2(1.6*sin(p.y*.03+uT*5.),-uT*3.4);
  float n = fbm(vec3(flow,uT*1.6)), fine = n3(vec3(p*.085-dir*uT*9.,uT*3.));
  // 바깥으로 달리는 혀: 방향마다 길이가 크게 다르다
  float tongue = pow(n3(vec3(dir*3.4+4.,uT*2.2)),1.3)+.75*pow(n3(vec3(dir*8.5,uT*4.4-m*.02)),2.);
  float R = 172.*big*open*(.42+.86*tongue)*(1.+.34*max(0.,dir.y));
  float hole = 260.*smoothstep(0.,.8,after)*(.45+1.1*n);
  float rim = min(R-m+15.*(fine-.5),after > 0. ? (m-hole)*.8 : 1e3);
  if (rim > 0.) {
    float core = 1.-m/max(1.,R), streak = n3(vec3(a*5.5+1.4*n,m*.022-uT*8.,3.));
    float heat = .8*core+.62*(n-.5)+.5*(streak-.5)+.2*again+.14-.5*smoothstep(0.,.6,after);
    col = heat > .74 ? uHot : heat > .43 ? uWarm : heat > .17 ? uDeep : mix(uDeep,uInk,.5);
    // 불길의 겹 사이에 먹선이 흐른다
    if (abs(heat-.17) < .018 || (abs(streak-.5) < .022 && core < .75)) col = mix(uInk,uDeep,.25);
    if (rim < 11.) col = uDeep;
    if (rim < 4.) col = uInk;
    alpha = 1.;
  }
`][kind]}
  if (alpha < .01) discard;
  gl_FragColor = vec4(col,alpha);
  ${FRAG_TAIL}`, { transparent: true, depthWrite: false }, colors);

/** 튕겨 나온 기술의 조각: 검기는 길쭉한 날, 번개는 꺾인 토막, 불덩이는 뭉툭한 불똥. 카메라 쪽으로 쏟아지며 스러진다. */
function makeShards(kind: number, colors: FxColors) {
  const count = [110, 120, 150][kind], long = [9.5, 11, 4.2][kind], wide = [2, .95, 2.9][kind];
  const g = new T.InstancedBufferGeometry(), dir = new Float32Array(count * 3), seed = new Float32Array(count * 4);
  g.setAttribute('position', new T.Float32BufferAttribute(kind === 1
    ? [-1, -.5, 0, -.1, -.9, 0, -.15, .9, 0, .15, -.9, 0, .1, .9, 0, 1, .5, 0] : [-1, 0, 0, 0, -1, .25, 0, 1, .25, 1, 0, 0, 0, -1, .25, 0, 1, .25], 3));
  g.setIndex([0, 1, 2, 3, 5, 4]);
  for (let i = 0; i < count; i++) {
    // 검기의 조각은 옆으로 넓게, 나머지는 사방으로 흩어진다
    const a = i * 2.39996, lean = .25 + 1.05 * Math.sqrt(rnd(i, 1)), flat = kind ? 1 : .5;
    dir.set([Math.cos(a) * Math.sin(lean) * (kind ? 1 : 1.35), Math.sin(a) * Math.sin(lean) * flat + .16, Math.cos(lean)], i * 3);
    seed.set([rnd(i, 2), rnd(i, 3), rnd(i, 4), rnd(i, 5)], i * 4);
  }
  g.setAttribute('dir', new T.InstancedBufferAttribute(dir, 3)); g.setAttribute('seed', new T.InstancedBufferAttribute(seed, 4)); g.instanceCount = count;
  return fx(g, { uT: { value: -1 }, uZeal: { value: 1 } }, /* glsl */ `
attribute vec3 dir; attribute vec4 seed; uniform float uT, uZeal; varying float vTone, vLife;
mat3 spin(vec3 u, float a) { float c = cos(a), s = sin(a), k = 1.-c; return mat3(c+u.x*u.x*k,u.y*u.x*k+u.z*s,u.z*u.x*k-u.y*s,u.x*u.y*k-u.z*s,c+u.y*u.y*k,u.z*u.y*k+u.x*s,u.x*u.z*k+u.y*s,u.y*u.z*k-u.x*s,c+u.z*u.z*k); }
void main() {
  float life = clamp(uT/(.62+.62*seed.x),0.,1.), run = 1.-exp(-3.4*uT);
  vec3 at = dir*(26.+150.*seed.y*seed.y+60.*seed.x)*run-vec3(0.,30.*uT*uT*(.5+seed.w),0.);
  float size = (.4+.95*seed.z*seed.z)*(.6+.4*uZeal)*smoothstep(0.,.05,uT)*(1.-life*life)*step(0.,uT);
  vec3 q = at+spin(normalize(seed.xyz-.5+vec3(.01)),uT*(4.+13.*seed.w)+seed.y*6.)*(position*vec3(${long.toFixed(2)},${wide.toFixed(2)},${wide.toFixed(2)}))*size;
  vTone = seed.w; vLife = life;
${VERT_TAIL}`, /* glsl */ `
varying float vTone, vLife;
void main() {
  float e = abs(vP.y), t = vTone+vLife*.55;
  vec3 col = t < .42 ? uHot : t < .8 ? uWarm : uDeep;
  if (e > .62) col = t < .42 ? uWarm : uDeep;
  if (e > .84) col = uInk;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`, {}, colors);
}

/** 결계가 튕겨 내며 앞으로 밀어 낸 공기의 고리. 반지름 1인 판. */
const makeShock = () => fx(new T.PlaneGeometry(2, 2), { uK: { value: 0 } }, `void main() { vec3 q = position; ${VERT_TAIL}`, /* glsl */ `
uniform float uK;
void main() {
  vec2 p = vUv*2.-1.; float r = length(p), a = atan(p.y,p.x);
  float rough = n3(vec3(cos(a)*4.,sin(a)*4.,uTime*3.)), thick = .2*pow(1.-uK,1.3)*(.35+rough), e = .93-r;
  if (e < 0. || e > thick) discard;
  float k = e/thick; vec3 col = k < .13 ? uInk : k < .34 ? uDeep : k < .62 ? uWarm : uHot;
  gl_FragColor = vec4(col,k > .62 ? 1.-(k-.62)*2.4 : 1.);
  ${FRAG_TAIL}`, { transparent: true, depthWrite: false }, WARD_COLORS);

/** 결계가 되받아칠 때의 빛깔 */
export const WARD_COLORS: FxColors = { hot: 0xfff2f8, warm: 0xff8fc0, deep: 0xc02a86, ink: 0x2a0a34 };
/** 땅을 쓸며 밀려나는 먼지의 낮은 벽: 위쪽이 뭉게뭉게 찢긴 고리. 반지름 1이고 앞쪽(+z) 절반만 그린다. */
const makeGust = () => {
  const g = new T.CylinderGeometry(1, 1, 1, 220, 10, true, -Math.PI * .5, Math.PI).translate(0, .5, 0);
  return fx(g, { uK: { value: 0 }, uFar: { value: 1 } }, /* glsl */ `
uniform float uK, uFar, uTime;
void main() {
  float a = atan(position.x,position.z), y = position.y, s = a*uFar;
  float tall = (6.+15.*n3(vec3(s*.034,uK*2.2,1.))+8.*n3(vec3(s*.11,uK*4.,5.)))*sin(3.1416*pow(clamp(uK,0.,1.),.55))*(.45+.55*cos(a));
  // 벽은 앞으로 말리며 부푼다
  float lean = uFar+(9.*sin(y*3.1416)-13.*y)*tall/30.+5.*n3(vec3(s*.07,y*3.,uK*3.));
  vec3 q = vec3(sin(a)*lean,y*tall,cos(a)*lean);
${VERT_TAIL}`, /* glsl */ `
uniform float uK, uFar;
void main() {
  float s = atan(vP.x,vP.z)*uFar, y = vP.y, n = fbm(vec3(s*.055,y*2.2-uK*2.,uK*3.)), puff = abs(n3(vec3(s*.085,y*2.6-uK*3.,2.))*2.-1.);
  if (y > .5+.62*n || n < uK*1.15-.42) discard;
  float light = y*.75+.55*puff-.12;
  vec3 col = light > .62 ? uHot : light > .34 ? uWarm : light > .16 ? uDeep : uInk;
  if (y > .42+.62*n) col = uInk;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`, {}, { hot: 0xd9b6c8, warm: 0x9a6f92, deep: 0x5d3c64, ink: 0x24122e });
};

/** 자국·섬광·조각·먼지를 한데 묶는다. 결계(CastleWard)와 같은 원점을 쓴다. */
export class Clash {
  readonly root = new T.Group();
  private readonly scar;
  private readonly shards;
  private readonly shocks = [makeShock(), makeShock()];
  private readonly rays: Part[] = [makeRays(), makeRays(), makeRays()];
  private readonly gusts = [makeGust(), makeGust()];
  private readonly kind: number;

  constructor(cls: ShotClass, colors: FxColors, private readonly zeal: number, spirit: boolean) {
    const kind = this.kind = KIND[cls];
    this.scar = makeScar(kind, colors); this.shards = makeShards(kind, colors);
    this.scar.position.copy(CENTER); this.scar.scale.set(RADIUS, RADIUS * TALL, RADIUS).multiplyScalar(1.004); this.scar.renderOrder = 10;
    this.scar.material.uniforms.uZeal.value = this.shards.material.uniforms.uZeal.value = zeal;
    this.scar.material.uniforms.uSpirit.value = spirit ? 1 : 0;
    const hit = new T.Group();
    hit.position.set(0, STRIKE_HEIGHT, WARD_FACE + 3);
    this.rays.forEach((r, i) => { paint(r.u, i === 2 ? WARD_COLORS : colors); r.u.uSeed.value = 3 + i * 7; r.mesh.renderOrder = 13; r.mesh.position.z = 4 + i; hit.add(r.mesh); });
    this.shocks.forEach((m, i) => { m.renderOrder = 14; m.position.z = 6 + 10 * i; hit.add(m); });
    this.shards.renderOrder = 15;
    hit.add(this.shards);
    for (const m of this.gusts) { m.position.set(0, 0, CENTER.z); this.root.add(m); }
    this.root.add(this.scar, hit);
  }

  at(t: number): void {
    const { out, push } = REBUFF, since = t - out, big = .7 + .3 * this.zeal;
    this.scar.material.uniforms.uT.value = t;
    this.scar.visible = since < 1.1;
    this.shards.material.uniforms.uT.value = since;
    this.shards.visible = since > 0 && since < 1.3;
    [0, push, out].forEach((at, i) => {
      const age = t - at, { mesh, u } = this.rays[i];
      mesh.visible = age >= 0 && age < .3;
      u.uAge.value = Math.min(1, Math.max(0, age / .3));
      mesh.scale.setScalar([88, 72, 130][i] * big * (1 + .4 * rush(age, 0, .14)));
    });
    this.shocks.forEach((m, i) => {
      const k = (since - .07 * i) / (.5 + .1 * i);
      m.visible = k > 0 && k < 1;
      m.scale.setScalar(20 + (i ? 230 : 330) * rush(k, 0, 1)); m.material.uniforms.uK.value = Math.max(0, k);
      m.position.z = 6 + 10 * i + 60 * k;
    });
    // 충격이 결계 자락의 먼지를 집 쪽으로 밀어낸다: 박힐 때 살짝, 튕겨 낼 때 크게
    this.gusts.forEach((m, i) => {
      const k = i ? since / 1.25 : t / .6, u = m.material.uniforms;
      m.visible = k > 0 && k < 1;
      u.uK.value = Math.max(0, k); u.uFar.value = RADIUS + 4 + (i ? 125 : 30) * rush(k, 0, 1);
      m.scale.y = i ? 1 : .5;
    });
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const m of [this.scar, this.shards, ...this.shocks, ...this.gusts]) { m.geometry.dispose(); m.material.dispose(); }
    for (const { mesh } of this.rays) { mesh.geometry.dispose(); (mesh.material as T.Material).dispose(); }
  }
}
