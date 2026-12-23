// 엔딩 이펙트가 함께 쓰는 재료: 시계(fxTime)를 따르는 셰이더 조각, 만화풍 물보라, 사방으로 튀는 빛 바늘.
import * as T from 'three';
import { CLASS_ORDER } from '../../sim/types';
import { spiritTone } from '../spirit-rays';
import { FRAG_HEAD, FRAG_TAIL, VERT_HEAD, VERT_TAIL, uniforms, type FxColors } from '../toon-fx';

export type U = Record<string, T.IUniform>;
/** 합동기의 금빛과, 그 안에서 갈리는 네 신수의 색. */
export const GOLD: FxColors = { hot: 0xfffbe0, warm: 0xffe25a, deep: 0xff9a1f, ink: 0x2b1a20 };
export const GUARDIAN_DYES = CLASS_ORDER.map(c => new T.Color(spiritTone(c)[0]));
/** 셰이더 조각: 각진 금 */
export const SHATTER = /* glsl */ `
// 곧은 토막으로 꺾이는 선: 유리와 돌은 물결치지 않고 각지게 갈라진다
float h1(float x) { return fract(sin(x*91.7)*43758.5453); }
float jag(float x, float s) { float i = floor(x), f = x-i; return mix(h1(i+s*17.),h1(i+1.+s*17.),f)-.5; }
// 가운데에서 뻗는 lanes갈래 금까지의 거리. p: 자리, len: 뻗은 길이, step: 꺾이는 간격
float shatterLine(vec2 p, float lanes, float len, float bend, float width) {
  float m = length(p), a = atan(p.y,p.x)/6.2831853+.5, best = 1e3;
  for (int i = -1; i <= 1; i++) {
    float lane = mod(floor(a*lanes)+float(i),lanes), reach = len*(.45+.55*h1(lane+3.));
    float at = (lane+.5+.7*(h1(lane+9.)-.5))/lanes, wander = (jag(m/bend,lane)*.9+jag(m/bend*2.7,lane+40.)*.34)*min(1.,m/bend)/lanes;
    float d = abs(fract(a-at-wander+.5)-.5)*6.2831853*m;
    best = min(best,d-width*(1.-m/max(.001,reach))+step(reach,m)*1e3);
    // 곁가지 둘
    for (int j = 0; j < 2; j++) {
      float from = reach*(.22+.3*float(j)+.12*h1(lane+float(j)*7.)), way = h1(lane*3.+float(j)) > .5 ? 1. : -1., run = m-from, stop = reach*(.3+.25*h1(lane+20.+float(j)));
      if (run < 0. || run > stop) continue;
      float side = at+wander+way*(run*.62+jag(m/bend*1.9,lane+70.+float(j))*bend*.3*min(1.,run/bend))/(6.2831853*m);
      best = min(best,abs(fract(a-side+.5)-.5)*6.2831853*m-width*.62*(1.-run/stop));
    }
  }
  return best;
}
`;
export const rnd = (i: number, k: number): number => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

export function fx(geo: T.BufferGeometry, more: U, vertex: string, fragment: string, o: Partial<T.ShaderMaterialParameters> = {}, colors = GOLD): T.Mesh<T.BufferGeometry, T.ShaderMaterial> {
  const mat = new T.ShaderMaterial({
    uniforms: uniforms(colors, more), vertexShader: `${VERT_HEAD}\n${vertex}`, fragmentShader: `${FRAG_HEAD}\n${fragment}`, side: T.DoubleSide, ...o,
  });
  mat.forceSinglePass = true;
  const mesh = new T.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

/** 막힌 광선이 벽을 타고 꽃잎처럼 뒤로 젖혀지며 번지는 물보라. 앞(+z)이 광선이 온 쪽, 반지름 1. uForce: 세기 0..1 */
export function makeSplash(): T.Mesh<T.BufferGeometry, T.ShaderMaterial> {
  const pts: T.Vector2[] = [];
  for (let i = 0; i <= 26; i++) { const k = i / 26; pts.push(new T.Vector2(.12 + .88 * k, .05 + .42 * k ** 2.2)); }
  return fx(new T.LatheGeometry(pts, 128).rotateX(Math.PI / 2), { uForce: { value: 0 }, uDyes: { value: GUARDIAN_DYES } }, /* glsl */ `
uniform float uForce, uTime;
void main() {
  float r = length(position.xy), a = atan(position.y,position.x);
  float wave = n3(vec3(cos(a)*2.4,sin(a)*2.4,r*2.-uTime*7.));
  vec3 q = position;
  q.xy *= (.45+.55*uForce)*(.8+.42*wave);
  q.z = position.z*(.5+1.1*wave)*(.6+.6*uForce);
${VERT_TAIL}`, /* glsl */ `
uniform float uForce;
uniform vec3 uDyes[4];
void main() {
  float r = length(vP.xy), a = atan(vP.y,vP.x);
  // 방향마다 길이가 다른 혀가 바깥으로 달린다
  float n = n3(vec3(cos(a)*5.,sin(a)*5.,r*2.6-uTime*9.)), fine = n3(vec3(cos(a)*15.,sin(a)*15.,r*4.-uTime*15.));
  float reach = uForce*(.3+.42*n3(vec3(cos(a)*3.2+3.,sin(a)*3.2,uTime*2.6))+.62*pow(n3(vec3(cos(a)*11.,sin(a)*11.,uTime*5.)),1.6));
  float body = reach-r+.26*(n-.5)+.22*(fine-.5);
  if (body < 0. || uForce < .01) discard;
  int i = int(mod(floor((a/6.2831853+.5)*12.+1.4*n+uTime*1.5),4.));
  vec3 dye = uDyes[i];
  vec3 col = body > .34 ? uHot : body > .2 ? uWarm : body > .11 ? mix(uDeep,dye,.72) : body > .025 ? dye : uInk;
  if (fine < .3 && body > .16) col = body > .4 ? uWarm : uDeep;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}

/** 부딪힌 자리에서 사방으로 튀는 빛 바늘. 시계만으로 되풀이된다. uForce: 세기, uReach: 날아가는 거리(m) */
export function makeNeedles(count: number, cone = 1.25): T.Mesh<T.BufferGeometry, T.ShaderMaterial> {
  const g = new T.InstancedBufferGeometry(), dir = new Float32Array(count * 3), seed = new Float32Array(count * 4);
  g.setAttribute('position', new T.Float32BufferAttribute([0, -1, 0, 1, 0, 0, 0, 1, 0, -1.6, 0, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996, lean = .12 + cone * rnd(i, 1);
    dir.set([Math.cos(a) * Math.sin(lean), Math.sin(a) * Math.sin(lean), Math.cos(lean)], i * 3);
    seed.set([rnd(i, 2), rnd(i, 3), rnd(i, 4), i % 6], i * 4);
  }
  g.setAttribute('dir', new T.InstancedBufferAttribute(dir, 3));
  g.setAttribute('seed', new T.InstancedBufferAttribute(seed, 4));
  g.instanceCount = count;
  return fx(g, { uForce: { value: 0 }, uReach: { value: 60 }, uSize: { value: 1 }, uDyes: { value: GUARDIAN_DYES } }, /* glsl */ `
attribute vec3 dir; attribute vec4 seed;
uniform float uForce, uReach, uSize, uTime;
varying float vTone, vLife;
void main() {
  float life = fract(uTime*(1.5+1.3*seed.x)+seed.y), run = 1.-pow(1.-life,2.2);
  vec3 at = dir*uReach*run*(.35+.8*seed.z);
  at.y -= 14.*life*life*uReach/60.;
  vec4 mv = modelViewMatrix*vec4(at,1.), ahead = modelViewMatrix*vec4(at+dir,1.);
  vec2 along = normalize(ahead.xy-mv.xy+vec2(.0001,0.)), side = vec2(-along.y,along.x);
  float size = uSize*uForce*(1.-life)*(.35+.9*seed.x*seed.x)*step(seed.z,uForce+.15);
  mv.xy += (along*position.x*(5.+7.*seed.z)+side*position.y*.8)*size;
  vTone = seed.w; vLife = life;
  vP = position; vUv = uv; vN = vec3(0.,0.,1.); vV = vN;
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`, /* glsl */ `
uniform vec3 uDyes[4];
varying float vTone, vLife;
void main() {
  vec3 dye = vTone > 3.5 ? uWarm : uDyes[int(vTone+.5)];
  gl_FragColor = vec4(abs(vP.y) < .42 ? uHot : dye,1.);
  ${FRAG_TAIL}`);
}

/** 옆에서 본 광선의 물줄기: +z에서 달려와 0에서 막혀 나팔처럼 벌어진다. 하얀 심, 금빛 테, 네 빛의 나선. 반지름 1, 길이 1 */
export function makeTorrent(): T.Mesh<T.BufferGeometry, T.ShaderMaterial> {
  const pts: T.Vector2[] = [new T.Vector2(.001, 0)];
  for (let i = 0; i <= 60; i++) { const k = (i / 60) ** 2.2; pts.push(new T.Vector2(1, k)); }
  return fx(new T.LatheGeometry(pts, 64).rotateX(Math.PI / 2), { uLong: { value: 120 }, uPress: { value: 0 }, uDyes: { value: GUARDIAN_DYES } }, /* glsl */ `
uniform float uLong, uPress, uTime; varying float vFar;
void main() {
  // LatheGeometry를 눕히면 길이가 +z다
  float far = position.z*uLong, a = atan(position.y,position.x);
  float swell = .11*sin(far*.42+uTime*34.)+.07*sin(far*.9+uTime*51.+a*2.)+.12*(n3(vec3(cos(a)*2.5,sin(a)*2.5,far*.22+uTime*13.))-.5);
  float mouth = exp(-far/(1.6+.9*uPress));
  float r = 1.+swell*(1.-mouth)+mouth*(.08+.34*uPress)*(.8+.4*n3(vec3(cos(a)*5.,sin(a)*5.,uTime*9.)));
  vec3 q = vec3(position.xy*r,far-mouth*.9*(r-1.));
  vec4 mv = modelViewMatrix*vec4(q,1.);
  vFar = far; vP = position; vUv = uv; vN = normalize(normalMatrix*vec3(position.xy,.0001)); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`, /* glsl */ `
uniform float uPress; uniform vec3 uDyes[4]; varying float vFar;
void main() {
  float a = atan(vP.y,vP.x), face = abs(dot(normalize(vN),normalize(vV)));
  vec2 ring = vec2(cos(a),sin(a));
  float n = n3(vec3(ring*2.6,vFar*.34+uTime*24.)), fine = n3(vec3(ring*9.,vFar*.5+uTime*38.));
  float tone = face+.42*(n-.5)+.2*(fine-.5);
  vec3 col = tone > .74 ? uHot : tone > .45 ? uWarm : tone > .2 ? uDeep : uInk;
  // 물결을 가르며 마왕 쪽으로 내달리는 긴 붓자국: 멈춰 선 옆모습에서도 쏟아지는 빠르기가 보인다
  float run = n3(vec3(ring*6.5,vFar*.085+uTime*9.)), dart = n3(vec3(ring*11.+4.,vFar*.13+uTime*15.));
  if (tone > .3 && run < .3) col = run < .24 ? uDeep : uInk;
  else if (tone > .3 && dart > .73) col = vec3(1.);
  float turn = fract(a/6.2831853+vFar*.021+uTime*1.5)*4., band = abs(fract(turn)-.5);
  if (band < .085+.06*n && tone > .17) col = band < .035 ? vec3(1.) : uDyes[int(turn)];
  // 부딪히는 가장자리는 하얗게 끓는다
  if (vFar < .5+1.5*fine) col = mix(uHot,vec3(1.),.6);
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}
