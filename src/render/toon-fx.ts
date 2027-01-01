// 만화풍 이펙트의 재료: 색이 또렷하게 나뉘는 불꽃·참격 물결·폭발 셰이더와, 먹선 테두리를 두른 알갱이 그림(연기·별·터짐·불똥).
import * as THREE from 'three';
import { bladePoint, ICE_BLADE, STREAKS } from './sword-wave';
export { ICE_BLADE };

/** 모든 이펙트 셰이더가 같이 쓰는 시계(초). Effects가 매 프레임 채운다. */
export const fxTime = { value: 0 };

export const NOISE = /* glsl */ `
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return n3(p) * 0.6 + n3(p * 2.1 + 7.0) * 0.4; }
`;
export const VERT_HEAD = /* glsl */ `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vP, vN, vV; varying vec2 vUv;
${NOISE}`;
export const VERT_TAIL = /* glsl */ `
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  vP = position; vUv = uv; vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;
export const FRAG_HEAD = /* glsl */ `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vP, vN, vV; varying vec2 vUv;
uniform float uTime, uEnergy; uniform vec3 uHot, uWarm, uDeep, uInk;
${NOISE}`;
export const FRAG_TAIL = /* glsl */ `
  // Preserve the dark ink and cool the luminous core as the shot runs out of power.
  gl_FragColor.rgb *= 0.52 + 0.48 * uEnergy;
  #include <logdepthbuf_fragment>
  #include <colorspace_fragment>
}`;

/** 밝은 심 → 바탕 → 짙은 가장자리 → 먹선. */
export interface FxColors { hot: number; warm: number; deep: number; ink: number; }
export const FIRE: FxColors = { hot: 0xfff3a0, warm: 0xff9a1f, deep: 0xe8391a, ink: 0x4a1018 };
export const HOLY: FxColors = { hot: 0xfffde8, warm: 0xffdf6a, deep: 0xf78a16, ink: 0x54223a };
export const ARROW: FxColors = { hot: 0xf2ffff, warm: 0x66eaff, deep: 0x244afe, ink: 0x13105c };

export function uniforms(c: FxColors, more: Record<string, THREE.IUniform> = {}): Record<string, THREE.IUniform> {
  return {
    uTime: fxTime, uEnergy: { value: 1 }, uHot: { value: new THREE.Color(c.hot) }, uWarm: { value: new THREE.Color(c.warm) },
    uDeep: { value: new THREE.Color(c.deep) }, uInk: { value: new THREE.Color(c.ink) }, ...more,
  };
}

// ── 불덩이 ────────────────────────────────────────────────────────

/** 만화 불덩이: 늘 카메라를 보는 판에 그린다. 둥근 몸에서 불길이 위로 갈라져 일렁인다. 몸 반지름 1. */
export function makeFlame(c: FxColors): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(4, 5).translate(0, 1, 0), new THREE.ShaderMaterial({
    uniforms: uniforms(c), side: THREE.DoubleSide,
    vertexShader: /* glsl */ `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vQ;
void main() {
  vQ = position.xy;
  mat4 local = modelMatrix;
  #ifdef USE_INSTANCING
    local *= instanceMatrix;
  #endif
  float s = length(local[0].xyz);
  vec4 mv = viewMatrix * local[3];
  mv.xy += position.xy * s;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: /* glsl */ `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vQ;
uniform float uTime, uEnergy; uniform vec3 uHot, uWarm, uDeep, uInk;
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
  if (col == uDeep && vQ.y < 0.25 && fract(vQ.x * 9.0 + vQ.y * 5.0) < 0.22) col = uInk;
  gl_FragColor = vec4(col, 1.0);
  ${FRAG_TAIL}`,
  }));
  m.frustumCulled = false;
  return m;
}

/** 몸 뒤에서만 흐르는 속성 잔광. 시선에 수직으로 폭을 잡아 측면에서도 얇아지지 않는다. */
export function makeGuardianTrail(color: number): THREE.Mesh {
  const trail = new THREE.Mesh(new THREE.PlaneGeometry(1,1), new THREE.ShaderMaterial({
    uniforms: { uTime: fxTime, uTint: { value: new THREE.Color(color) } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vTrail;
void main() {
  vTrail = vec2(uv.x,uv.y*2.-1.);
  vec3 axis = modelViewMatrix[2].xyz;
  vec3 across = cross(normalize(axis),normalize(-modelViewMatrix[3].xyz));
  across /= max(.08,length(across));
  vec4 mv = modelViewMatrix[3];
  mv.xyz += axis * (uv.x*16.) + across * (vTrail.y*3.4*length(modelViewMatrix[0].xyz));
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vTrail;
uniform vec3 uTint;
uniform float uTime;
void main() {
  float t = vTrail.x;
  float y = vTrail.y/(1.-.82*t);
  float flow = t*19.-uTime*17.;
  float d = abs(y+.026*sin(flow));
  float flare = exp(-d*d*3.7);
  float core = 1.-smoothstep(.08,.24,d+.04*sin(flow*1.3));
  float lines = 1.-smoothstep(.012,.058,abs(d-.47-.05*sin(flow*.5)));
  lines *= smoothstep(-.45,.64,sin(flow+4.*y));
  float a = (flare*.54 + lines + core)*smoothstep(0.,.14,t)*(1.-smoothstep(.2,1.,t));
  gl_FragColor = vec4(mix(uTint,vec3(1.),.94*max(core,lines)),min(.93,a));
  #include <logdepthbuf_fragment>
  #include <colorspace_fragment>
}`,
  }));
  trail.material.forceSinglePass = true;
  trail.frustumCulled = false;
  return trail;
}

/** 굵은 빛줄기: 둥근 머리(-z), 뒤로 가늘어지다 불길처럼 갈라지는 줄기. 흰 심에서 바깥으로 색이 나뉘고 결이 뒤로 흐른다. */
export function makeBeam(c: FxColors, length: number, tailScale = { value: 1 }, impactAge = { value: 0 }): THREE.Mesh {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.001, Math.sin(a)), -Math.cos(a))); }
  for (let i = 1; i <= 16; i++) { const k = i / 16; pts.push(new THREE.Vector2(Math.max(0.001, (1 - k) ** 0.75), k * length)); }
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 32).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: uniforms(c, { uLength: { value: length }, uTailScale: tailScale, uImpactAge: impactAge }), side: THREE.DoubleSide,
    vertexShader: /* glsl */ `${VERT_HEAD}
uniform float uTailScale, uLength, uImpactAge;
void main() {
  vec3 q = position;
  // 긴 합체 광선은 카메라와의 거리와 화각이 달라져도 화면 짧은 변 기준으로 같은 굵기다.
  // 송곳 머리와의 접점 및 뒤로 사라지는 끝부분은 기존 형상을 살린다.
  float contact = smoothstep(.0,.36,uImpactAge);
  if ((q.z > 0. || contact > 0.) && uTailScale > 1.) {
    float tail = max(0., q.z) / uLength;
    if (q.z > 0.) q.z *= uTailScale;
    float depth = -(modelViewMatrix[3].z + modelViewMatrix[2].z * q.z);
    float lens = max(projectionMatrix[0][0], projectionMatrix[1][1]);
    float unit = max(.0001, length(modelViewMatrix[0].xyz));
    float radius = min(1.42, .20 * max(0.,depth) / (lens * unit));
    float join = smoothstep(1.,4.,uTailScale) * mix(smoothstep(.0,.07,tail), 1., contact);
    // 카메라가 확대돼도 몸통을 덮는 반경을 지킨다. 얼굴이 재로 흩어질 때 빛이 솟구친다.
    float surge = smoothstep(1.55,2.86,uImpactAge);
    // 머리가 지나가기 전에 꼬리가 양 뿔·망토와 발끝까지 덮는다.
    float width = 16.5 + 2.*smoothstep(.36,1.65,uImpactAge) + 12.*surge;
    radius = mix(radius, max(radius, width / unit), contact);
    float taper = q.z <= 0. ? length(q.xy) : 1.-(1.-contact)*smoothstep(.38,1.,tail);
    q.xy = mix(q.xy, normalize(q.xy) * radius * taper, join);
  }
  ${VERT_TAIL}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
uniform float uLength, uImpactAge;
void main() {
  // 마왕을 관통할 때는 끝이 갈라지지 않고 온전한 줄기가 계속 흐른다.
  float tail = clamp(vP.z / uLength, 0.0, 1.0) * (1.-smoothstep(.0,.36,uImpactAge));
  float turn = atan(vP.y, vP.x);
  float torn = n3(vec3(cos(turn) * 1.6, sin(turn) * 1.6, vP.z * 0.55 - uTime * 9.0)) * 1.25 + 0.1 - smoothstep(0.2, 0.95, tail) * 1.2;
  if (torn < 0.0) discard;
  // 가운데 줄 0 → 옆 둘레 1(머리에서는 앞끝이 1)
  float e = max(abs(normalize(vN).x), clamp(-vP.z * 2.6, 0.0, 1.0));
  float flow = n3(vec3(vP.x * 5.0, vP.y * 5.0, vP.z * 0.8 - uTime * 16.0)) - 0.5;
  e += flow * 0.28;
  vec3 col = e < 0.45 ? uHot : e < 0.72 ? uWarm : e < 0.95 ? uDeep : uInk;
  float cut = fract(vP.z * 2.8 + vP.x * 5.0 + vP.y * 4.0 - uTime * 3.0);
  if (e > 0.76 && cut < 0.18) col = uInk;
  if (tail > 0.2 && torn < 0.09) col = uInk; else if (tail > 0.2 && torn < 0.2) col = uDeep;
  col = mix(col, vec3(1.,.95,.81), smoothstep(1.57,2.94,uImpactAge));
  gl_FragColor = vec4(col, 1.0);
  ${FRAG_TAIL}`,
  }));
  m.frustumCulled = false;
  return m;
}

// ── 참격 물결 ─────────────────────────────────────────────────────

/** 진행 방향은 -Z. 날은 수평이고 뒤쪽으로 얇은 사면만 둬 낮은 시점에서도 단면이 읽힌다. */
function bladeGeometry(): THREE.BufferGeometry {
  const nu = 64, nv = 3;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    for (let i = 0; i <= nu; i++) {
      const u = -1 + (2 * i) / nu;
      pos.push(...bladePoint(u, v));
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

function streakGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [];
  for (const [x, z, y, len, w] of STREAKS) {
    // 끝으로 갈수록 가늘어지는 두 삼각형. 뒤쪽은 살짝 들려 낮은 각도에서도 보인다.
    const tip = x * 1.14;
    pos.push(x-w,y,z, x+w,y,z, tip+.003,y+.24,z+len,
      x-w,y,z, tip+.003,y+.24,z+len, tip-.003,y+.24,z+len);
    uv.push(0,0, 1,0, 1,1, 0,0, 1,1, 0,1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** 붓으로 그린 효과는 자체 먹선을 쓴다. 깊이를 검사하되 기록하지 않아 뒤쪽 경계가 잉크 후처리로 다시 그려지지 않는다. */
function painted(geo: THREE.BufferGeometry, c: FxColors, order: number, body: string, motion = '', vertexParams = '') {
  const material = new THREE.ShaderMaterial({
    uniforms: uniforms(c), side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `${VERT_HEAD}
uniform float uTime;
${vertexParams}
void main() { vec3 q = position; ${motion} ${VERT_TAIL}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
void main() {
  ${body}
  ${FRAG_TAIL}`,
  });
  material.forceSinglePass = true;
  const mesh = new THREE.Mesh(geo, material);
  mesh.renderOrder = order;
  return mesh;
}

/** 뒤로 흐르는 잔광. 빛의 심 양쪽에 가느다란 획이 갈라져 나가며 끊긴다. */
export function makeWake(c: FxColors, width: number, length: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(width, length).rotateX(-Math.PI / 2).translate(0, 0, length / 2);
  return painted(geo, c, 1, /* glsl */ `
  float t = 1.0 - vUv.y, x = vUv.x * 2.0 - 1.0;
  float flow = t * 17.0 - uTime * 12.0;
  float d = abs(x + 0.09 * sin(flow * 0.55) * t);
  float w = (0.55 + 0.055 * sin(flow) + 0.035 * sin(flow * 2.2)) * (1.0 - t);
  float ribbon = abs(d - 0.51 - 0.24 * t - 0.11 * sin(flow * 0.48 + x * 2.0));
  float stripe = sin(flow + sign(x) * 2.4);
  float a = 1.0 - smoothstep(0.12 + 0.06 * uEnergy, 0.4 + 0.6 * uEnergy, t);
  vec3 col = d < w * 0.33 ? uHot : d < w * 0.72 ? uWarm : d < w * 0.9 ? uDeep : uInk;
  if (d > w) {
    if (ribbon > 0.055 + 0.065 * stripe) discard;
    col = ribbon > 0.07 ? uInk : stripe > 0.45 ? uHot : uDeep;
    a *= 0.8;
  }
  gl_FragColor = vec4(col, a);`);
}

/** 화살촉 안에서 압축된 방전. 여덟 갈래가 각자 다른 시점에 분기해 뒤쪽으로 끌린다. */
export function makeDischarge() {
  const mesh = painted(brushGeometry(24), ARROW, 5, /* glsl */ `
  float x = abs(2.*vUv.y-1.), t = vUv.x;
  float age = fract(uTime*8.7 + mod(vP.z,8.)*.373);
  float charge = sin(3.14159*age);
  vec3 col = x<.43 ? vec3(1.) : x<.74 ? uWarm : uDeep;
  float alpha = (1.-smoothstep(.55,1.,t)) * (.24+.76*charge) * (.28+.72*uEnergy);
  gl_FragColor=vec4(col,alpha);`, /* glsl */ `
  float id = position.z, lane = mod(id,8.), fork = floor(id*.125);
  float t = uv.x, edge = 2.*uv.y-1.;
  float seed = floor(uTime*8.7 + lane*.373)*.473 + lane*1.716;
  float a = lane*2.39996 + .77*sin(seed*8.);
  vec2 dir = vec2(cos(a),sin(a)), normal2 = vec2(-dir.y,dir.x);
  // 나뭇가지는 주 전광의 꼭짓점에서 뻗는다.
  float split = fork<.5 ? 0. : (fork<1.5 ? .25 : .5);
  float u = split + t*(1.-split);
  float i = floor(u*24.+.5);
  float kink = (h31(vec3(seed, i, 1.))-.5) * min(1.,u*10.);
  float radius = (2.4+2.7*fract(seed)) * u;
  float branch = fork<.5 ? 0. : (fork<1.5 ? -1. : 1.)*t*(2.+sin(seed));
  vec2 p = dir*(radius + kink*.72) + normal2*(branch + kink*.94);
  float w = edge * (fork<.5 ? .126 : .067)*(1.-t*.83);
  q = vec3(p.x + normal2.x*w, p.y*.79 + normal2.y*w,
           u*(.75+3.8*fract(seed*.719)) + kink*.92 - w);
  `);
  mesh.frustumCulled = false;
  return mesh;
}

/** 한 줄의 굵은 심과 갈라지는 전기. 구간마다 꼭짓점에 정점을 배정한다. */
export function makeBoltTrail(path: THREE.Vector4, reach: THREE.IUniform<number>) {
  const geo = brushGeometry(5);
  const mesh = painted(geo, ARROW, 2, /* glsl */ `
  float edge = abs(vUv.y*2.-1.), id = vP.z;
  float d = vUv.x;
  vec3 col = edge<.45 ? vec3(1.) : edge<.77 ? uWarm : edge<.93 ? uDeep : uInk;
  float fade = 1.-smoothstep(.16,.94,d);
  if(id>=2.) col = edge<.58 ? uHot : uWarm;
  gl_FragColor = vec4(col,fade*(id<1.5 ? 1. : .80)*(.18+.82*uEnergy));`, /* glsl */ `
  float id = position.z, side = 2.*uv.y-1.;
  float s = uv.x*2.;
  float u = s<1. ? s : s-1.;
  vec2 a = s<1. ? vec2(0.) : uPath.xy;
  vec2 b = s<1. ? uPath.xy : uPath.zw;
  vec2 point = mix(a,b,u);
  if (point.y > uReach) point *= uReach/point.y;
  float d = clamp(point.y/uReach,0.,1.);
  float width = side*(1.-d);
  q = vec3(point.x,0.,point.y);
  if (id<1.5) {
    q.x += id<.5 ? .29*width : 0.;
    q.y += id<.5 ? 0. : .27*width;
  } else {
    float seed = fract(floor(s*6.+.5)*.38197+id*.731+floor(uTime*12.)*.221);
    float amp = (1.-d)*sin(u*3.14159)*min(1.,length(b-a)*.6);
    float signY = id==3. ? -1. : 1.;
    q.x += (.75-seed*1.52)*amp+width*.062;
    q.y += signY*(.14+.81*seed)*amp+width*.064;
    q.z += (seed-.5)*amp*2.6;
  }`, 'uniform vec4 uPath; uniform float uReach;');
  mesh.material.uniforms.uPath = { value: path };
  mesh.material.uniforms.uReach = reach;
  mesh.frustumCulled = false;
  return mesh;
}

/** 검기: 얇은 날과 갈라지는 붓자국, 바깥으로 흐르는 하이라이트. */
export function makeSlash(c: FxColors, afterimage = false): THREE.Group {
  const group = new THREE.Group();
  group.add(
    // 비행 중 양옆으로 흘러나가는 흰 심과 푸른 속도선.
    painted(streakGeometry(), c, 1, /* glsl */ `
  float t = vUv.y;
  float dash = sin(vP.z * 2.7 - uTime * 31.0 + vP.x * 24.0);
  float edge = abs(2.0*vUv.x-1.0);
  if (dash < -.52 && t > .18) discard;
  vec3 col = edge > .82 ? uDeep : edge > .5 ? uWarm : dash > -.1 ? uHot : uWarm;
  gl_FragColor = vec4(col, (1.-smoothstep(.12,.95,t))*(.10+.78*uEnergy));`, /* glsl */ `
  q.z += uv.y * (.72*sin(uTime*18.+position.x*11.));
  q.x += uv.y * .045*cos(uTime*16.+position.x*12.);`),
    painted(bladeGeometry(), c, 2, /* glsl */ `
  float v = vUv.y, x = abs(vUv.x);
  float phase = x * 21. - uTime * 24.;
  float flow = n3(vec3(vUv.x*26.,v*2.-uTime*9.,.43));
  float tail = .68 + (flow-.5)*.52 + .041*sin(phase);
  float filament = .15 + .14*flow;
  float mixEdge = smoothstep(tail-.32,tail+.13,v);
  vec3 col = mix(uHot,uWarm,smoothstep(.22,.46,v));
  float glint = 1.-smoothstep(.0,.18,abs(x-fract(2.85*uTime)));
  if(v<.054) col = uDeep;
  if(v>.37 && v<.46+.13*sin(phase*.45)) col = vec3(1.);
  if(v>tail-.11) col = uDeep;
  if(v>tail-.03) col = mix(uDeep,uInk,.36);
  float a = (1.-mixEdge*.38)*(1.-smoothstep(tail,tail+.06,v));
  if(abs(v-tail-filament)<.027) {
    col = mix(uWarm,uHot,flow);
    a = .95*uEnergy;
  }
  gl_FragColor = vec4(mix(col,vec3(1.),glint*uEnergy*.86), a);`),
  );
  // 가운데에서 양 끝으로 달리는 섬광. 판 전체를 밝히지 않고 날을 따라 반복한다.
  if (!afterimage) {
    const glints = painted(brushGeometry(6), c, 5, /* glsl */ `
    float t = fract(uTime*2.85);
    float d = abs(vUv.y*2.-1.);
    vec3 col = d<.49 ? vec3(1.) : mix(uHot,uWarm,d);
    gl_FragColor=vec4(col,sin(3.14159*t)*(.35+.65*uEnergy));`, /* glsl */ `
    float id = position.z, side = mod(id,2.)*2.-1.;
    float t = fract(uTime*2.85), x = .025+.94*t;
    float along = 2.*uv.x-1., width = (2.*uv.y-1.)*(1.-abs(along));
    float z = 2.13*x*x;
    if (id<2.) {
      q = vec3(side*(x+.25*along), .28+.16*width, z+.12+along*x-.32*width);
    } else {
      float tilt = id<4. ? 1. : -1.;
      q = vec3(side*(x+.06*tilt*along+.013*width),.29+along*(id<4. ? 1.92 : 1.15),z+.12-.34*along);
    }`);
    glints.frustumCulled = false;
    group.add(glints);
  }
  // 아침 햇살 베기의 금빛 잔상만 유지한다.
  if (afterimage) group.add(painted(bladeGeometry(), c, 1, /* glsl */ `
  float x = abs(vUv.x), v = vUv.y;
  float flow = fract(uTime*3.8-v*1.72);
  float dash = sin(x*17.-uTime*10.+v*4.);
  if (flow > .20+.13*dash || x > .97-.14*v) discard;
  vec3 ink = flow < .05 ? uDeep : flow < .17 ? uHot : uWarm;
  gl_FragColor = vec4(ink, (.18+.72*uEnergy)*(1.-v)*(.72+.28*dash));`, /* glsl */ `
  q.z = 1.32 + 1.48*position.x*position.x + uv.y*3.45;
  q.y = -.21 + uv.y*.16;
  q.x *= 1.+uv.y*.18;`));
  return group;
}

/** 성직자의 빛의 물결. 양 날개는 공격 폭을 따르고 중앙의 별과 광륜은 원형을 유지한다. */
export function makeHolyWave(): { wave: THREE.Group; seal: THREE.Mesh } {
  const wave = new THREE.Group();
  const wings = painted(new THREE.PlaneGeometry(2, 2.6, 36, 1), HOLY, 2, /* glsl */ `
  float x = abs(vUv.x * 2.0 - 1.0), y = vUv.y;
  float edge = -1.0;
  vec3 col = uInk;
  for (int i = 0; i < 4; ++i) {
    float j = float(i), t = x / (1.0 - j * 0.15);
    float mid = 0.55 - 0.047 * j + (0.36 - j * 0.22 + 0.062 * sin(uTime * 5.0)) * t * t;
    float width = (0.07 + 0.16 * sin(t * 3.14)) * (1.0 - t * t);
    float d = width - abs(y - mid);
    if (d < 0.0 || t > 1.0) continue;
    edge = d;
    col = d < 0.018 ? uInk : d < 0.047 ? uDeep : y < mid - 0.012 ? uWarm : uHot;
    if (d > 0.02) col = mix(col, uHot, smoothstep(0.78, 1.0, cos(t * 6.28 - uTime * 5.0)));
    if (y < mid && d < 0.082 && fract(t * 26.0 + y * 5.0) < 0.2) col = uInk;
  }
  if (edge < 0.0) discard;
  gl_FragColor = vec4(col, 1.0);`);
  // 양 끝이 뒤로 휘어져 측면에서도 진행 방향을 읽을 수 있다.
  const p = wings.geometry.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getX(i) ** 2 * 1.4);
  wings.position.y = 1.4;
  const seal = painted(new THREE.PlaneGeometry(2.55, 2.55), HOLY, 3, /* glsl */ `
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p), angle = atan(p.y, p.x);
  float ray = abs(fract(angle * 1.27324 + uTime * 0.28) - 0.5);
  float star = pow(abs(p.x) * 1.2, 0.62) + pow(abs(p.y), 0.62);
  vec3 col;
  if (star < 0.99) col = star < 0.73 ? uHot : star < 0.9 ? uWarm : uInk;
  else if (r < 0.65) col = r < 0.49 ? uDeep : r < 0.54 || r > 0.61 ? uInk : uHot;
  else if (abs(r - 0.8) * 8.0 + ray * 7.0 < 1.0) col = ray > 0.06 ? uDeep : uHot;
  else discard;
  gl_FragColor = vec4(col, 1.0);`);
  seal.position.set(0, 1.4, 0.18);
  const trails = painted(streakGeometry(), HOLY, 1, /* glsl */ `
  float t = vUv.y;
  float glow = sin(t * 14.0 - uTime * 9.0 + 11.0 * vP.x);
  if (t > 0.24 && glow < -0.42) discard;
  gl_FragColor = vec4(glow > 0.3 ? uHot : uDeep, 1.0 - t);`);
  trails.position.y = 1.55;
  wave.add(wings, seal, trails);
  return { wave, seal };
}

// ── 폭발 ──────────────────────────────────────────────────────────

/** 불덩이의 가장자리와 열기가 식는 연기를 한 번에 그린다. uK는 0(충돌)에서 1(소멸)까지. */
/** 합동기를 바싹 쫓는 동안 1: 렌즈 코앞에서 터진 불덩이는 잘게 흩어져 화면을 덮지 않는다. */
export const lensClear = { value: 0 };

export function makeBlast(): { ball: THREE.Mesh; k: THREE.IUniform<number> } {
  const k = { value: 0 }, seed = { value: Math.random() * 50 };
  const mat = new THREE.ShaderMaterial({
    uniforms: uniforms(FIRE, { uK: k, uSeed: seed, uSmoke: { value: new THREE.Color(0x544058) }, uClear: lensClear }),
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `${VERT_HEAD}
uniform float uK, uSeed;
varying float vFar;
void main() {
  vec3 d = normalize(position);
  float lump = n3(d * 2.45 + uSeed + vec3(0.,-uK*1.8,0.));
  vec3 q = d * (.57 + 1.23*lump);
  q.y *= 1.+.52*uK;
  vFar = -(modelViewMatrix * vec4(q, 1.0)).z;
  ${VERT_TAIL}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
uniform float uK, uSeed, uClear; uniform vec3 uSmoke;
varying float vFar;
void main() {
  vec3 d = normalize(vP);
  float n = fbm(d*5.+uSeed+vec3(0.,-uK*5.,0.));
  float density = n - (uK - 0.29) * 1.55 - 1.3 * uClear * (1. - smoothstep(6., 16., vFar));
  if (density < 0.0) discard;
  float face = abs(dot(normalize(vN), normalize(vV)));
  float heat = face * .73 + n*.82 - uK * 1.23 + .34;
  vec3 col = heat > 0.82 ? uHot : heat > 0.54 ? uWarm : heat > 0.19 ? uDeep : uSmoke;
  if (heat>1.) col = vec3(1.,.98,.69);
  if (uK>.12 && n+.035*face<.17+uK*.69) col = face>.52 ? vec3(.135,.073,.084) : vec3(.038,.023,.054);
  if (face<.18 || density <.05) col = mix(uDeep,uInk,smoothstep(.04,.39,uK));
  gl_FragColor = vec4(col, 1.0 - smoothstep(0.45, 0.95, uK));
  ${FRAG_TAIL}`,
  });
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 8), mat);
  ball.renderOrder = 1;
  return { ball, k };
}

// ── 알갱이 그림 ───────────────────────────────────────────────────

/** 알갱이 모양. puff 뭉게연기, star 네모별 반짝임, burst 만화 터짐, flare 폭발 섬광, ember 불똥 방울. */
export type FxShape = 'puff' | 'star' | 'popStar' | 'burst' | 'flare' | 'ember' | 'shock' | 'impact' | 'defeat' | 'note' | 'note2' | 'nap' | 'bang';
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

/** 음표. 검은 테두리를 두른 흰 그림이라 물들일 수 있다. */
function musicNote(g: CanvasRenderingContext2D, pair: boolean): void {
  const heads = pair ? [[34, 96], [86, 86]] : [[48, 96]];
  g.lineJoin = g.lineCap = 'round';
  for (const ink of [true, false]) {
    g.strokeStyle = g.fillStyle = ink ? INK : '#fff';
    for (const [x, y] of heads) {
      g.beginPath(); g.ellipse(x, y, ink ? 24 : 17, ink ? 19 : 12, -.35, 0, Math.PI * 2); g.fill();
      g.lineWidth = ink ? 21 : 8; g.beginPath(); g.moveTo(x + 13, y - 5); g.lineTo(x + 13, pair ? y - 62 : 24); g.stroke();
    }
    g.lineWidth = ink ? 27 : 14; g.beginPath();
    if (pair) { g.moveTo(47, 37); g.lineTo(99, 27); } else { g.lineWidth = ink ? 23 : 10; g.moveTo(61, 26); g.quadraticCurveTo(66, 46, 88, 58); }
    g.stroke();
  }
}

/** 졸음(Zzz)과 느낌표. 검은 테두리를 두른다. */
export function emoteLabel(c: CanvasRenderingContext2D, sleep: boolean): void {
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.strokeStyle = '#231c35';
  c.fillStyle = sleep ? '#e1faff' : '#ffda47';
  const letters = sleep ? [[22, 91, 31], [55, 68, 44], [94, 34, 57]] : [[64, 68, 110]];
  for (const [x, y, size] of letters) {
    c.font = 'italic 900 ' + size + 'px sans-serif';
    c.lineWidth = size * .18;
    c.strokeText(sleep ? 'Z' : '!', x, y);
    c.fillText(sleep ? 'Z' : '!', x, y);
  }
}

const DRAW: Record<FxShape, (g: CanvasRenderingContext2D) => void> = {
  note: (g) => musicNote(g, false),
  note2: (g) => musicNote(g, true),
  nap: (g) => emoteLabel(g, true),
  bang: (g) => emoteLabel(g, false),
  // 충격파는 바깥 반지름을 유지하고, 안쪽을 붓이 마른 것처럼 끊는다.
  shock(g) {
    const arc = (start: number, span: number, r: number, width: number, color: string) => {
      g.beginPath();
      for (let j = 0; j <= 64; j++) {
        const t = j <= 32 ? j / 32 : (64 - j) / 32;
        const a = start + span * t;
        const taper = Math.sin(Math.PI * t) ** 0.65;
        const d = r - (j > 32 ? width * taper * (1 + 0.12 * Math.sin(a * 17)) : 0);
        g.lineTo(64 + Math.cos(a) * d, 64 + Math.sin(a) * d);
      }
      g.fillStyle = color; g.fill();
    };
    for (const [a, span, w] of [[0, 1.86, 9], [1.93, 1.16, 6], [3.21, 2.05, 10], [5.31, 0.9, 5]]) {
      arc(a, span, 63, w + 2, INK);
      arc(a + 0.02, span * 0.94, 62, w * 0.9, '#fff');
      arc(a + 0.12, span * 0.56, 60 - w, 2.2, '#fff');
    }
  },
  defeat(g) {
    // 일반 피격선과 구분되는 작은 해골. 밝은 기술 위에서도 외곽선이 남게 한다.
    g.lineJoin = g.lineCap = 'round';
    spiky(g, 9, 61, 35, .27);
    g.strokeStyle = INK; g.lineWidth = 6; g.stroke();
    g.fillStyle = '#ffad27'; g.fill();
    g.beginPath();
    g.moveTo(46, 84);
    g.bezierCurveTo(10, 68, 25, 25, 64, 25);
    g.bezierCurveTo(103, 25, 118, 68, 82, 84);
    g.lineTo(80, 98); g.lineTo(48, 98); g.closePath();
    g.fillStyle = '#fff9db'; g.fill(); g.stroke();
    g.lineWidth = 7;
    for (const x of [48, 80]) {
      g.beginPath();
      g.moveTo(x - 6, 53); g.lineTo(x + 6, 66);
      g.moveTo(x + 6, 53); g.lineTo(x - 6, 66);
      g.stroke();
    }
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(58, 98); g.lineTo(58, 89);
    g.moveTo(70, 98); g.lineTo(70, 89); g.stroke();
  },
  impact(g) {
    // 타격 중심은 비워 둬 몬스터의 색과 표정이 남는다.
    spiky(g, 8, 61, 25, 0.43);
    g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
    g.fillStyle = '#ff992d'; g.fill();
    spiky(g, 8, 48, 21, 0.43); g.fillStyle = '#fff5b8'; g.fill();
    g.globalCompositeOperation = 'destination-out';
    spiky(g, 8, 30, 16, 0.43); g.fill();
    g.globalCompositeOperation = 'source-over';
  },
  puff(g) {
    const lobes = [[64, 62, 34], [36, 72, 22], [92, 72, 22], [48, 44, 23], [82, 46, 22], [64, 84, 24]];
    const blob = (grow: number, dy: number) => { for (const [x, y, r] of lobes) { g.beginPath(); g.arc(x, y + dy, r + grow, 0, 7); g.fill(); } };
    g.fillStyle = INK; blob(5, 0);
    g.fillStyle = '#8a7988'; blob(0, 0);
    g.fillStyle = '#fff5dd'; blob(-5, -6);
    g.strokeStyle = '#584654'; g.lineWidth = 2.4; g.beginPath();
    g.arc(44, 55, 13, 3, 4.85); g.stroke();
    for (let j = 0; j < 4; j++) {
      g.beginPath(); g.moveTo(65 + j * 5, 89); g.lineTo(59 + j * 5, 98 - j); g.stroke();
    }
  },
  popStar(g) {
    spiky(g, 5, 56, 28, 0);
    g.lineJoin = 'round';
    g.lineWidth = 9; g.strokeStyle = INK; g.stroke();
    g.fillStyle = '#fff'; g.fill();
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
  flare(g) {
    spiky(g, 9, 61, 12, 0.38);
    g.lineJoin = 'round';
    g.lineWidth = 3; g.strokeStyle = '#ff8c23'; g.stroke();
    g.fillStyle = '#fff'; g.fill();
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
    const scale = shape === 'shock' ? 4 : 2;
    c.width = c.height = 128 * scale;
    const g = c.getContext('2d')!;
    g.scale(scale, scale);
    DRAW[shape](g);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    textures.set(shape, t);
  }
  return t;
}

// 성직자의 물결에서 한 쌍씩 좌우로 뻗는 입체 붓획. 가장자리의 깨진 테두리와 흰 심을 같은 메시로 그린다.
const PRIEST_CURRENT = /* glsl */ `
    float u = .26+.19*lane;
    q.x = side*(u + t*.18 + age*.22 + edge*.022*tip);
    q.y = 1.4 + .64*u + (1.18-.17*lane)*sin(2.74*t) + age*.49 - edge*tip*.107;
    q.z = u*u*1.4 + t*(3.88-.35*lane) + age*3.55;`;

function brushGeometry(strips = 8): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const points: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let strip = 0; strip < strips; strip++) {
    for (let i = 0; i <= 24; i++) {
      const j = points.length / 3;
      points.push(0, 0, strip, 0, 0, strip);
      uv.push(i / 24, 0, i / 24, 1);
      if (i > 0) idx.push(j-2, j-1, j, j, j-1, j+1);
    }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/** 시간차를 두고 치솟는 화염과 지면을 긁는 불티를 한 번에 그린다. */
export function makeBlastCrown(k: THREE.IUniform<number>): THREE.Mesh {
  const geo = brushGeometry(26);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .6, 0), 3.4);
  const mat = new THREE.ShaderMaterial({
    uniforms: uniforms(FIRE, { uK: k }), transparent: true, side: THREE.DoubleSide, depthWrite: false,
    vertexShader: /* glsl */ `${VERT_HEAD}
uniform float uK;
void main(){
  float id = position.z;
  float seed = fract(.317*id+.53);
  float angle = 2.39996*id + seed*.72;
  vec2 radial = vec2(cos(angle),sin(angle));
  vec2 lateral = vec2(-radial.y,radial.x);
  float t = uv.x, side = uv.y*2.-1.;
  float a = clamp((uK-.145*seed)*1.84,0.,1.);
  float open = 1.-pow(1.-a,3.);
  float tip = sin(t*3.141593);
  float lip = pow(max(0.,tip),.62);
  float d, h, w;
  if(id<12.) {
    d = .16 + (.55+1.05*t*t+1.24*(1.-seed)*t)*open;
    h = .05 + t*open*(.67+seed*3.72) + .21*tip - a*t*.44;
    w = (.15+.43*seed)*lip*(1.-a)*(.86+.17*sin(t*27.+id*3.));
  } else {
    d = .33+open*(1.12+1.76*seed+.83*t);
    h = .03+open*(.18+1.04*t+seed*.56);
    w = .081*lip*(1.-a);
  }
  vec2 p = radial*d + lateral*(w*side+tip*seed*sin(t*5.+id+a*4.)*.64+.07*t*sin(t*26.+id));
  vec3 q = vec3(p.x,h,p.y);
  ${VERT_TAIL}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
uniform float uK;
void main() {
  float t = vUv.x, edge = abs(2.*vUv.y-1.);
  float rake = fract(vP.z*.37 + vUv.y*2. + .29*sin(t*6.+vP.z));
  if(t < uK*1.24 || t>.58+.39*rake+.19*(1.-edge)) discard;
  float soot = edge*.68 + .21*t + uK*.16 + .13*rake;
  vec3 c = soot<.42 ? vec3(1.,1.,.87) : soot<.64 ? uHot : soot<.82 ? uWarm : soot<1.04 ? uDeep : uInk;
  gl_FragColor = vec4(c,1.-smoothstep(.22,.59,uK));
  ${FRAG_TAIL}`,
  });
  mat.forceSinglePass = true;
  const mesh = new THREE.Mesh(geo,mat);
  mesh.renderOrder = 2;
  return mesh;
}

export function makeCurrent(): THREE.Mesh {
  const mesh = painted(brushGeometry(8), HOLY, 3, /* glsl */ `
    float lane = floor(vP.z*.5+.01);
    float age = fract(uTime*2.48 + lane*.347 + mod(floor(vP.z+.01),2.)*.13);
    float edge = abs(vUv.y*2.-1.);
    float pulse = sin(3.14159*age);
    float split = sin(vUv.x*27.-uTime*22.+vP.z*8.);
    if (vUv.x>.46 && split>.57 && edge>.23 && edge<.79) discard;
    vec3 col = edge>.84 ? mix(uDeep,uInk,.27) : edge>.63 ? uWarm : uHot;
    gl_FragColor = vec4(col, pulse*(1.-.3*vUv.x)*(.15+.85*uEnergy));`, /* glsl */ `
    float lane = floor(position.z*.5), side = mod(position.z, 2.)*2.-1.;
    float age = fract(uTime*2.48 + lane*.347 + mod(position.z,2.)*.13);
    float t = uv.x, edge = uv.y*2.-1., tip = sin(t*3.14159);
    ${PRIEST_CURRENT}`);
  mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 3.8), 7);
  return mesh;
}

// 신수의 몸을 감싸며 뒤로 빠지는 획. 등 쪽은 열어 두고, 얼굴 앞을 가로지르지 않는다.
// 셋은 좌우 한 쌍씩 속성을 표현하고 마지막 한 쌍이 어깨에서 퍼지는 충격파를 그린다.
const mantle = {
  sword: /* glsl */ `
    float sweep = sin(t*2.71);
    q.x = side * (1.06 + lane*.34 + 1.04*sweep + .38*age + edge*width);
    q.y = .54 - lane*.56 - .91*sweep + edge*width;
    q.z = -2.7 + lane*.54 + age*2.54 + t*7.8;`,
  archer: /* glsl */ `
    float a = side*1.57 + lane*2.09 + t*4.92 - age*2.1;
    float zig = abs(fract(t*5.+lane*.24)-.5);
    float r = 1.46 + .75*tip + age*.59 + .54*zig + width*edge;
    q = vec3(cos(a)*r, sin(a)*r*.85, -3.44 + t*10.8 + age*2.7);`,
  mage: /* glsl */ `
    float feather = t*5.6 - age*3.1 + lane;
    q.x = side*(2.5 + lane*1.15 + .64*tip - 2.35*t*t + width*edge*1.46);
    q.y = .85 + lane*.7 + .7*sin(feather)*t - t*.64 - width*edge*1.68;
    q.z = .47 + age*2.27 + t*(9.6-1.28*lane);`,
  priest: /* glsl */ `
    float a = t*2.54 - 1.27;
    float r = (2.36 + .58*age + lane*.21 + edge*width) / cos(mod(a+.5236,1.0472)-.5236);
    q = vec3(side*r*cos(a), .17 + .82*r*sin(a), -1.52+lane*1.2+age*3.6+.74*edge*width);`,
};

export function makeSpiritMantle(cls: keyof typeof mantle, order: number) {
  const palette = {
    sword: ICE_BLADE, archer: { ...ARROW, warm: 0x74ffdf, deep: 0x188fe8 },
    mage: FIRE, priest: { ...HOLY, warm: 0x54ffe2, deep: 0x2356bf },
  };
  const mesh = painted(brushGeometry(), palette[cls], order, /* glsl */ `
    float age = fract(uTime*1.78 + floor(vP.z*.5+.01)*.25);
    float edge = abs(2.*vUv.y-1.);
    float ray = vP.z > 5.5 ? .85 : 1.;
    float dash = sin(vUv.x*19. - uTime*15. + vP.z*2.);
    if (vUv.x > .52 && dash < -.5 && edge > .24) discard;
    vec3 col = edge > .84 ? uInk : edge > .56 ? uDeep : dash > .2 ? uHot : uWarm;
    gl_FragColor = vec4(col, sin(3.14159*age)*ray*(1.-.44*vUv.x)*uEnergy);`, /* glsl */ `
    float lane = floor(position.z*.5), side = mod(position.z,2.)*2.-1.;
    float age = fract(uTime*1.78 + lane*.25);
    float t = uv.x, edge = uv.y*2.-1., tip = sin(3.14159*t);
    float width = tip*(.16-.06*age);
    if (lane < 2.5) {
      ${mantle[cls]}
    } else {
      float a = (t-.5)*2.46;
      float r = 1.76 + age*2.15 + edge*width;
      q = vec3(side*cos(a)*r, sin(a)*r*.86, -1.76 + age*6.2 - edge*width);
    }`);
  mesh.frustumCulled = false;
  return mesh;
}

