// 만화풍 이펙트의 재료: 색이 또렷하게 나뉘는 불꽃·참격 물결·폭발 셰이더와, 먹선 테두리를 두른 알갱이 그림(연기·별·터짐·불똥).
import * as THREE from 'three';
import { bladePoint, ICE_BLADE, STREAKS } from './sword-wave';
export { ICE_BLADE };

/** 모든 이펙트 셰이더가 같이 쓰는 시계(초). Effects가 매 프레임 채운다. */
export const fxTime = { value: 0 };

const NOISE = /* glsl */ `
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return n3(p) * 0.6 + n3(p * 2.1 + 7.0) * 0.4; }
`;
const VERT_HEAD = /* glsl */ `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vP, vN, vV; varying vec2 vUv;
${NOISE}`;
const VERT_TAIL = /* glsl */ `
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  vP = position; vUv = uv; vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;
const FRAG_HEAD = /* glsl */ `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vP, vN, vV; varying vec2 vUv;
uniform float uTime, uEnergy; uniform vec3 uHot, uWarm, uDeep, uInk;
${NOISE}`;
const FRAG_TAIL = /* glsl */ `
  // Preserve the dark ink and cool the luminous core as the shot runs out of power.
  gl_FragColor.rgb *= 0.52 + 0.48 * uEnergy;
  #include <logdepthbuf_fragment>
  #include <colorspace_fragment>
}`;

/** 밝은 심 → 바탕 → 짙은 가장자리 → 먹선. */
export interface FxColors { hot: number; warm: number; deep: number; ink: number; }
export const FIRE: FxColors = { hot: 0xfff3a0, warm: 0xff9a1f, deep: 0xe8391a, ink: 0x4a1018 };
export const HOLY: FxColors = { hot: 0xfffde8, warm: 0xffdf6a, deep: 0xf78a16, ink: 0x54223a };
export const ARROW: FxColors = { hot: 0xfff36a, warm: 0xc4ff44, deep: 0x009655, ink: 0x102639 };

function uniforms(c: FxColors, more: Record<string, THREE.IUniform> = {}): Record<string, THREE.IUniform> {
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
function painted(geo: THREE.BufferGeometry, c: FxColors, order: number, body: string, motion = '') {
  const material = new THREE.ShaderMaterial({
    uniforms: uniforms(c), side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `${VERT_HEAD}
uniform float uTime;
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

/** 비행용 화염탄. -Z의 둥근 머리에서 +Z로 좁아지는 입체 심과 뒤로 찢어지는 다섯 줄기. */
export function makeFlyingFire(): { core: THREE.Mesh; tail: THREE.Mesh } {
  const profile: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i++) {
    const a = i / 12 * Math.PI / 2;
    profile.push(new THREE.Vector2(Math.sin(a), -Math.cos(a) * 1.15));
  }
  for (let i = 1; i <= 14; i++) {
    const t = i / 14;
    profile.push(new THREE.Vector2(Math.cos(t * Math.PI / 2), t * 2.45));
  }
  const core = painted(new THREE.LatheGeometry(profile, 32).rotateX(Math.PI / 2), FIRE, 2, /* glsl */ `
  float rim = abs(dot(normalize(vN),normalize(vV)));
  float stream = n3(vec3(vP.xy*3.,vP.z*1.2-uTime*8.));
  float heat = rim + .51*(stream-.45) - .115*max(vP.z,0.);
  vec3 col = heat > .41 ? uHot : heat > .17 ? uWarm : uDeep;
  if (rim < .18) col = uInk;
  if (rim > .22 && heat > .59) col = mix(uHot,vec3(1.),.75);
  gl_FragColor = vec4(col,1.);`);
  (core.material as THREE.ShaderMaterial).side = THREE.FrontSide;
  // 등 뒤에서도 심과 양옆의 불길이 따로 읽히도록 폭과 길이가 다른 곡면 띠를 한 번에 그린다.
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  const strands = [
    // 옆, 높이, 뒤로 뻗은 길이, 반폭, 기울기
    [0, -.22, 7.9, .89, 0], [-.75, .22, 5.8, .5, .58], [.74, .1, 6.7, .46, -.48],
    [-.54, -.4, 4.6, .42, -.75], [.46, -.23, 5.25, .39, .83],
  ];
  strands.forEach(([x, y, length, width, tilt], strand) => {
    for (let j = 0; j <= 20; j++) {
      const t = j / 20, base = pos.length / 3;
      const wave = Math.sin(t * 8 + strand * 2.8) * t;
      for (const sign of [-1, 1]) {
        const w = sign * width * (1 - t * .75);
        pos.push(x * (1 + t * .54) + .28 * wave + w, y + .22 * wave + tilt * w, t * length);
        uv.push(sign, t);
      }
      if (j > 0) index.push(base - 2, base - 1, base, base, base - 1, base + 1);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const tail = painted(geo, FIRE, 1, /* glsl */ `
  float t = vUv.y;
  float flow = vP.z*1.3-uTime*12.;
  float tear = n3(vec3(vP.xy*2.7,flow));
  float x = abs(vUv.x + t*.29*sin(flow*.9+vP.x*3.));
  float edge = x+.5*t+.7*(.48-tear)*t;
  if (edge > 1. || t > .67+.37*tear) discard;
  vec3 col = edge < .34 ? uHot : edge < .67 ? uWarm : edge < .9 ? uDeep : uInk;
  float alpha = 1.-smoothstep(.26+.29*uEnergy,.53+.47*uEnergy,t);
  gl_FragColor = vec4(col,alpha);`, /* glsl */ `
  float sweep = position.z*1.9-uTime*15.;
  q.xy += vec2(.14*sin(sweep),.085*cos(sweep*.76))*uv.y;
  q.z += .33*sin(sweep*.6+position.x*1.5)*uv.y;`);
  return { core, tail };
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

/** 추적 카메라에서도 날과 홈이 보이도록 세워 놓은 화살촉. */
export function makeArrowhead(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(1.76, 2.25).rotateX(-1.02);
  return painted(geo, ARROW, 3, /* glsl */ `
  float x = abs(vUv.x * 2.0 - 1.0), y = vUv.y;
  float edge = min(1.0 - y - 0.98 * x, y - 0.38 * (1.0 - x));
  float aa = max(fwidth(edge), 0.001);
  if (edge < -aa) discard;
  vec3 color = vUv.x < 0.5 ? uWarm : uDeep;
  if (edge < 0.115 || x < 0.07) color = uHot;
  if (vUv.x > 0.5 && edge > 0.14 && fract(y * 14.0 - x * 3.0) < 0.25) color = uInk;
  if (edge < clamp(aa * 1.15, 0.061, 0.105)) color = uInk;
  if (abs(y - 0.57) + 0.65 * x < 0.13) color = vec3(1.0);
  gl_FragColor = vec4(color, smoothstep(-aa, aa, edge));`);
}

/** 검기: 얇은 날과 갈라지는 붓자국, 바깥으로 흐르는 하이라이트. */
export function makeSlash(c: FxColors): THREE.Group {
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
    // 두 줄의 부서진 초승달 잔상. 앞날은 수평을 지키고 잔상만 뒤로 흘려 보낸다.
    painted(bladeGeometry(), c, 1, /* glsl */ `
  float x = abs(vUv.x), v = vUv.y;
  float flow = fract(uTime*3.8-v*1.72);
  float dash = sin(x*17.-uTime*10.+v*4.);
  if (flow > .20+.13*dash || x > .97-.14*v) discard;
  vec3 ink = flow < .05 ? uDeep : flow < .17 ? uHot : uWarm;
  gl_FragColor = vec4(ink, (.18+.72*uEnergy)*(1.-v)*(.72+.28*dash));`, /* glsl */ `
  q.z = 1.32 + 1.48*position.x*position.x + uv.y*3.45;
  q.y = -.21 + uv.y*.16;
  q.x *= 1.+uv.y*.18;`),
    painted(bladeGeometry(), c, 2, /* glsl */ `
  float v = vUv.y, x = abs(vUv.x);
  float phase = x * 14.0 - uTime * 14.0;
  float stroke = sin(phase) * 0.018;
  float tooth = sin(vUv.x * 32.0 + sin(phase)) * 0.032;
  float tail = 0.67 + stroke + tooth + 0.18 * x * x;
  float glint = smoothstep(0.87, 1.0, cos(phase * 0.41));
  vec3 col = uInk;
  float a = 1.0;
  if (v > tail) {
    // 칼날 사이에 여백을 둔 잔상
    float dash = sin(phase * 0.84);
    float echo = tail + 0.19 + 0.08 * cos(phase * 0.84);
    if (abs(v - echo) > 0.038 + 0.048 * dash) discard;
    col = dash > 0.6 ? uHot : uWarm;
    a = 0.86 * uEnergy;
  } else if (v > 0.078 && v < tail - 0.082) {
    float split = 0.30 + 0.08 * x + 0.044 * sin(x * 7.0 + v);
    col = v < 0.135 ? uDeep : v < split ? uHot : v < tail - 0.26 ? uWarm : uDeep;
    if (abs(v - split - 0.085) < 0.016 && x > 0.12) col = uHot;
    if (v > tail - 0.21 && fract(vUv.x * 36.0 + v * 3.0) < 0.26) col = uInk;
    col = mix(col, uHot, glint * (1.0 - v) * 0.68 * uEnergy);
  }
  gl_FragColor = vec4(col, a);`),
  );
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
export function makeBlast(): { ball: THREE.Mesh; k: THREE.IUniform<number> } {
  const k = { value: 0 }, seed = { value: Math.random() * 50 };
  const mat = new THREE.ShaderMaterial({
    uniforms: uniforms(FIRE, { uK: k, uSeed: seed, uSmoke: { value: new THREE.Color(0x544058) } }),
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `${VERT_HEAD}
uniform float uK, uSeed;
void main() {
  vec3 d = normalize(position);
  float lump = n3(d * 3.2 + uSeed + vec3(0.0, -uK * 0.8, 0.0));
  vec3 q = d * (0.78 + 0.42 * lump);
  ${VERT_TAIL}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
uniform float uK, uSeed; uniform vec3 uSmoke;
void main() {
  vec3 d = normalize(vP);
  float n = n3(d * 3.6 + uSeed + vec3(0.0, -uK * 2.0, 0.0));
  float density = n - (uK - 0.29) * 1.55;
  if (density < 0.0) discard;
  float face = abs(dot(normalize(vN), normalize(vV)));
  float heat = face * 0.78 + n * 0.66 - uK * 1.15 + 0.08;
  vec3 col = heat > 0.82 ? uHot : heat > 0.54 ? uWarm : heat > 0.19 ? uDeep : uSmoke;
  float hatch = fract(vP.x * 14.0 + vP.y * 8.0);
  if (face < 0.29 || density < 0.055 || (heat < 0.39 && hatch < 0.24)) col = uInk;
  else if (heat > 0.54 && heat < 0.565) col = uDeep;
  gl_FragColor = vec4(col, 1.0 - smoothstep(0.45, 0.95, uK));
  ${FRAG_TAIL}`,
  });
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 8), mat);
  ball.renderOrder = 1;
  return { ball, k };
}

// ── 알갱이 그림 ───────────────────────────────────────────────────

/** 알갱이 모양. puff 뭉게연기, star 네모별 반짝임, burst 만화 터짐, flare 폭발 섬광, ember 불똥 방울. */
export type FxShape = 'puff' | 'star' | 'popStar' | 'burst' | 'flare' | 'ember' | 'shock' | 'impact' | 'defeat';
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

const DRAW: Record<FxShape, (g: CanvasRenderingContext2D) => void> = {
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

// 앞날과 함께 날아가는 공기층. 여덟 붓획을 한 메시로 그리고 중심은 비워 둔다.
// position.z는 획 번호, uv.x는 붓의 진행률, uv.y는 붓의 좌우 가장자리다.
const currents = {
  sword: /* glsl */ `
    float u = t*.96+.04;
    float x = .35 + .63*u;
    float rise = sin(u*3.14159);
    q.x = side * (x + .032*lane + .12*age*u);
    q.y = rise*(.36 + .84*age + .082*lane) + edge*.105*tip;
    q.z = 1.94*x*x + age*(.78+2.4*u) + .10*lane - edge*.12*tip;`,
  archer: /* glsl */ `
    // 관통 폭 양끝까지 쐐기처럼 벌어지는 압력선.
    float x = .04 + .96*t;
    float helix = age*4.2 + t*4.9 + lane*1.57;
    q.x = x*side;
    q.y = .62*tip*sin(helix) + .085*edge*tip;
    q.z = -.75 + t*2.94 + age*(.87+3.3*t) - .135*edge*tip;`,
  mage: /* glsl */ `
    float a = side*1.57 + 1.58*lane + 2.68*t - age*1.4;
    float r = (.86+.46*sin(3.14159*t)+.22*age) * (1.-.48*t) + edge*tip*.145;
    q = vec3(cos(a)*r, .73*sin(a)*r + .39*t, -.52+age*2.34+t*4.31);`,
  priest: /* glsl */ `
    // 날개 끝에서 쌍으로 흩어지는 빛의 깃.
    float u = .26+.19*lane;
    q.x = side*(u + t*.18 + age*.22 + edge*.022*tip);
    q.y = 1.4 + .64*u + (1.18-.17*lane)*sin(2.74*t) + age*.49 - edge*tip*.107;
    q.z = u*u*1.4 + t*(3.88-.35*lane) + age*3.55;`,
};

function brushGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const points: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let strip = 0; strip < 8; strip++) {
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

export function makeCurrent(cls: keyof typeof currents): THREE.Mesh {
  const geo = brushGeometry();
  const palette = { sword: ICE_BLADE, mage: FIRE, archer: ARROW, priest: HOLY };
  const mesh = painted(geo, palette[cls], 3, /* glsl */ `
    float age = fract(uTime*2.48 + floor(vP.z*.5+.01)*.25);
    float edge = abs(vUv.y*2.-1.);
    float glow = sin(3.14159*age);
    float split = sin(vUv.x*27.-uTime*22.+vP.z*8.);
    if (vUv.x>.5 && split>.62 && edge>.34) discard;
    vec3 col = edge > .84 ? uInk : edge > .59 ? uDeep : vUv.x < .46 ? uHot : uWarm;
    gl_FragColor = vec4(col, glow*(.22+.75*uEnergy)*(1.-.46*vUv.x));`, /* glsl */ `
    float lane = floor(position.z*.5), side = mod(position.z, 2.)*2.-1.;
    float age = fract(uTime*2.48 + lane*.25);
    float t = uv.x, edge = uv.y*2.-1., tip = sin(t*3.14159);
    ${currents[cls]}`);
  // 위치는 정점 셰이더에서 결정된다.
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 3.8), 5.6);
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

// 신수 합류 후, 폭이 넓은 기술은 양끝으로 방전하고 화살·화염탄은 꼬리를 따라 감긴다.
export function makeSpiritArcs(cls: keyof typeof currents, palette: FxColors) {
  const wave = cls === 'sword' || cls === 'priest';
  const motion = wave ? `
    float x = t*(.78+.27*seed);
    q = vec3(side*x, .12 + tip*(.54+.34*lane+jag) + width*edge,
      x*x*2. + lane*.6 + age*1.64 + jag*.76);
    ${cls === 'priest' ? 'q.y += .26*x;' : ''}
  ` : `
    float a = lane*1.64 + side*1.47 + t*3.8 + seed*1.73;
    float radius = (.66 + tip*.68 + jag) * (1.-t*.32);
    q = vec3(cos(a)*radius, sin(a)*radius + width*edge, -.75 + 6.4*t + age*1.3 + jag*.46);
  `;
  const arcs = painted(brushGeometry(), palette, 5, /* glsl */ `
    float edge = abs(vUv.y*2.-1.);
    float age = fract(uTime*8. + vP.z*.31);
    float bolt = sin(3.14159*age);
    if (bolt < .28 || uEnergy < .01) discard;
    vec3 col = edge < .34 ? vec3(1.) : edge < .73 ? mix(uWarm,uDeep,.38) : uInk;
    gl_FragColor = vec4(col, smoothstep(.28,.69,bolt)*(.5+.5*uEnergy));
  `, /* glsl */ `
    float lane = floor(position.z*.5), side = mod(position.z,2.)*2.-1.;
    float tick = uTime*8. + position.z*.31;
    float age = fract(tick), t = uv.x, tip = sin(t*3.14159);
    float seed = h31(vec3(floor(tick),position.z,8.));
    float jag = (h31(vec3(floor(tick),position.z,floor(t*24.+.5)))-.5)*.74;
    float width = (.147+.074*seed)*tip;
    float edge = uv.y*2.-1.;
    ${motion}
  `);
  arcs.frustumCulled = false;
  return arcs;
}
