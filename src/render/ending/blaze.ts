// 용이 뿜는 불과 집을 삼키는 불길: 입에서 뻗는 화염 줄기, 저마다 다르게 일렁이는 불꽃, 연기, 불티, 그을린 땅.
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FIRE, FRAG_TAIL, uniforms, NOISE } from '../toon-fx';
import { addOutline, toonMaterial } from '../toon';
import { fx, rnd } from './fx';

/** 입(원점)에서 +z로 뻗는 화염. uLong: 닿는 거리(m), uWide: 끝 반지름, uGo: 앞머리가 나아간 몫, uCut: 꼬리가 끊긴 몫. inner면 속의 밝은 심이다. */
export function makeBreath(inner: boolean): T.Mesh<T.BufferGeometry, T.ShaderMaterial> {
  const pts: T.Vector2[] = [];
  for (let i = 0; i <= 72; i++) pts.push(new T.Vector2(1, i / 72));
  return fx(new T.LatheGeometry(pts, 48).rotateX(Math.PI / 2), { uLong: { value: 30 }, uWide: { value: 5 }, uGo: { value: 0 }, uCut: { value: 0 } }, /* glsl */ `
uniform float uLong, uWide, uTime, uGo; varying float vFar, vRag;
void main() {
  float k = position.z, a = atan(position.y,position.x), far = k*uLong;
  vec2 ring = vec2(cos(a),sin(a));
  // 뭉게뭉게 부푼 덩어리가 앞으로 내달린다
  float lump = n3(vec3(ring*1.5,far*.23-uTime*7.5)), fine = n3(vec3(ring*3.6,far*.55-uTime*15.));
  float r = uWide*mix(.16,1.,pow(k,.85))*${inner ? '.52' : '1.'}*(.62+.62*lump+.22*(fine-.5));
  float head = smoothstep(0.,.10,uGo-k+.02);
  r *= mix(.25,1.,sqrt(clamp(head,0.,1.)));
  vec3 q = vec3(position.xy*r,far);
  // 무거운 불은 끝에서 위로 말려 오른다
  q.y += k*k*uWide*.35*(lump-.2);
  vec4 mv = modelViewMatrix*vec4(q,1.);
  vFar = k; vRag = lump; vP = vec3(position.xy,far); vUv = uv; vN = normalize(normalMatrix*vec3(position.xy,-.12)); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`, /* glsl */ `
uniform float uGo, uCut; varying float vFar, vRag;
void main() {
  float a = atan(vP.y,vP.x), face = abs(dot(normalize(vN),normalize(vV)));
  vec2 ring = vec2(cos(a),sin(a));
  float n = n3(vec3(ring*2.2,vP.z*.42-uTime*13.)), fine = n3(vec3(ring*6.5,vP.z*.8-uTime*21.));
  if (vFar > uGo-.03*fine || (uCut > 0. && vFar < uCut+.08*n)) discard;
  // 끝으로 갈수록 갈라진 혀가 된다
  float hole = smoothstep(.55,1.,vFar)*(.30+.35*fine);
  // 입에서 지붕으로 흘러가는 뜨거운 심과 휘감기는 두 줄기
  float streak = sin(a*3. + 13.*vFar - uTime*18. + n*2.);
  float tone = face+.69*(n-.5)+.29*(fine-.5)-hole*.7 + .13*streak${inner ? '+.42' : ''};
  if (tone < ${inner ? '.42' : '.02'}) discard;
  vec3 col = tone > 1.04 ? vec3(1.,.99,.81) : tone > .81 ? uHot : tone > .54 ? uWarm : tone > .21 ? uDeep : uInk;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`, {}, FIRE);
}

/** 불꽃 하나하나가 다르게 흔들리는 무리. 크기는 인스턴스 행렬로 정한다. */
export function makeFlames(count: number): T.InstancedMesh<T.PlaneGeometry, T.ShaderMaterial> {
  const geo = new T.PlaneGeometry(4, 5).translate(0, 1, 0), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) seed[i] = rnd(i, 7) * 40;
  geo.setAttribute('seed', new T.InstancedBufferAttribute(seed, 1));
  const m = new T.InstancedMesh(geo, new T.ShaderMaterial({
    uniforms: uniforms(FIRE), side: T.DoubleSide,
    vertexShader: /* glsl */ `#include <common>
#include <logdepthbuf_pars_vertex>
attribute float seed; varying vec2 vQ; varying float vSeed;
void main() {
  vQ = position.xy; vSeed = seed;
  mat4 local = modelMatrix*instanceMatrix;
  float s = length(local[0].xyz);
  vec4 mv = viewMatrix*local[3];
  mv.xy += position.xy*s;
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: /* glsl */ `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vQ; varying float vSeed;
uniform float uTime, uEnergy; uniform vec3 uHot, uWarm, uDeep, uInk;
${NOISE}
float flame(vec2 p, float s) {
  float t = uTime*(.85+.3*fract(vSeed))+vSeed;
  p.y += (1.-s)*.35; p /= s;
  float up = max(p.y,0.);
  p.x += (n3(vec3(p.y*1.3-t*6.,t*1.5,2.+vSeed))-.5)*1.05*up;
  float tongue = n3(vec3(p.x*2.6+vSeed,t*3.,p.y*.8-t*5.)), top = 1.4+2.*tongue;
  float w = p.y < 0. ? sqrt(max(0.,1.-p.y*p.y)) : pow(max(0.,1.-p.y/top),.72);
  return w-abs(p.x);
}
void main() {
  if (flame(vQ,1.) < 0.) discard;
  vec3 col = flame(vQ,.4) > 0. ? uHot : flame(vQ,.68) > 0. ? uWarm : flame(vQ,.92) > 0. ? uDeep : uInk;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`,
  }), count);
  m.frustumCulled = false;
  return m;
}

/** 뭉게구름 한 덩이: 큰 공에 작은 공들이 볼록볼록 붙어 있다. */
function puff(): T.BufferGeometry {
  const ball = (r: number, x: number, y: number, z: number) => new T.SphereGeometry(r, 14, 10).translate(x, y, z);
  return mergeGeometries([ball(.74, 0, 0, 0), ball(.5, .52, .22, .18), ball(.46, -.5, .28, .1), ball(.44, .1, .56, -.12), ball(.42, -.18, -.12, .58), ball(.44, .2, .05, -.58), ball(.36, -.55, -.24, -.3), ball(.36, .5, -.32, -.2)])!;
}

/** 뭉게뭉게 피어오르는 연기: 덩어리가 저마다 다른 짙기로 겹친다. */
export function makeSmoke(count: number, colors: readonly number[] = [0x4a3e4a, 0x5f505c, 0x776470, 0x3c323e]): T.InstancedMesh {
  const geo = puff();
  const m = new T.InstancedMesh(geo, toonMaterial(0xffffff), count), c = new T.Color();
  for (let i = 0; i < count; i++) m.setColorAt(i, c.setHex(colors[i % colors.length]));
  addOutline(m, .05);
  m.frustumCulled = m.castShadow = false;
  return m;
}

export function makeEmbers(count: number): T.InstancedMesh {
  const m = new T.InstancedMesh(new T.OctahedronGeometry(1, 0), new T.MeshBasicMaterial({ color: 0xffa02a, fog: false }), count);
  m.frustumCulled = false;
  return m;
}

/** 까맣게 그을린 땅. 반지름 1. uBurn: 번진 정도 0..1, uGlow: 가장자리에 남은 불씨 */
export function makeScorch(): T.Mesh<T.BufferGeometry, T.ShaderMaterial> {
  return fx(new T.CircleGeometry(1, 64).rotateX(-Math.PI / 2), { uBurn: { value: 0 }, uGlow: { value: 1 } }, /* glsl */ `
void main() {
  vP = position; vUv = uv; vN = normalize(normalMatrix*vec3(0.,1.,0.)); vec4 mv = modelViewMatrix*vec4(position,1.); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`, /* glsl */ `
uniform float uBurn, uGlow;
void main() {
  float r = length(vP.xz), a = atan(vP.z,vP.x);
  float n = n3(vec3(cos(a)*3.2,sin(a)*3.2,r*4.)), fine = n3(vec3(vP.xz*17.,3.)), edge = uBurn*(.62+.42*n)-r;
  if (edge < 0. || uBurn < .01) discard;
  vec3 col = edge < .03 ? mix(vec3(.05,.03,.04),uDeep,uGlow*step(.35,fine)) : mix(vec3(.055,.035,.04),vec3(.12,.075,.065),step(.55,fine));
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }, FIRE);
}
