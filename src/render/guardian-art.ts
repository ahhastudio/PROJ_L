import * as THREE from 'three';
import type { ClassId } from '../sim/types';
import { TIGER_GAIT, TORTOISE_GAIT } from './guardian-gait';
import { guardianForm } from './guardian-forms';
import { fieldSun, DETAILED } from './art-direction';
import { INK_NOISE, PEN } from './brushwork';

export type BeastKind = 'tiger' | 'dragon' | 'phoenix' | 'tortoise';
/** body 몸, accent 무늬·갈기, glow 테두리 빛, light 나선의 색, card 홀로 나올 때 뒤에 까는 만화 칸의 색, y 달리는 높이(기술 가운데 기준 m), move 꼭짓점 움직임(GLSL). */
export interface BeastLook { kind: BeastKind; body: number; accent: number; glow: number; light: number; card: number; y: number; move: string; }

export const BEASTS: Record<ClassId, BeastLook> = {
  sword: {
    kind: 'tiger', body: 0xe9f1ff, accent: 0x1c2740, glow: 0xffffff, light: 0xe4f0ff, card: 0xe0352b, y: -1.9,
    move: TIGER_GAIT,
  },
  archer: {
    kind: 'dragon', body: 0x1064cf, accent: 0xb8f4ff, glow: 0x9fe4ff, light: 0x3aa0ff, card: 0xf2c531, y: 1.0,
    // 하늘을 헤엄치듯 위아래로 물결친다(옆으로도 조금): 머리는 곧고 꼬리로 갈수록 크게, 물결은 머리에서 꼬리로 흘러간다
    move: 'float w = smoothstep(-4.5, 0.5, q.z) * (0.45 + 0.11 * max(0.0, q.z + 1.0)); float ph = q.z * 0.5 - uTime * 5.5; q.y += sin(ph) * w * 1.25; q.x += sin(ph * 0.7 - 0.8) * w * 0.6;',
  },
  mage: {
    kind: 'phoenix', body: 0xff3d12, accent: 0xffd23a, glow: 0xffe08a, light: 0xff5a1e, card: 0x3b2fa0, y: 1.2,
    // 날갯짓: 내리칠 때 빠르고 올릴 때 느리다. 깃끝은 늦게 따라 휜다. 꼬리깃은 너울진다
    move: 'float ax = max(0.0, abs(q.x) - 0.67) * (1.0 - smoothstep(1.6, 2.8, q.z)); float fl = sin(uTime * 7.0 + 0.6 * sin(uTime * 7.0)); float tip = sin(uTime * 7.0 - 0.18 * ax + 0.6 * sin(uTime * 7.0)); q.y += (fl * 0.43 + 0.1) * ax + tip * 0.05 * ax * ax; float tl = max(0.0, q.z - 1.0); q.x += sin(q.z * 0.9 - uTime * 4.5) * 0.16 * tl; q.y += cos(q.z * 0.9 - uTime * 4.5) * 0.1 * tl;',
  },
  priest: {
    kind: 'tortoise', body: 0x24358f, accent: 0x2fd6bd, glow: 0x9fd0ff, light: 0x4a62e8, card: 0xf08a2c, y: -1.4,
    move: TORTOISE_GAIT,
  },
};

// Shorter plumes, a tighter coil, and a compact stride while still a spirit.
// Apply after the joint animation so the feet and tail stay attached.
const GROW: Record<BeastKind,string> = {
  tiger: 'q.z *= .74 + .26 * growth; q.y = mix(1.48,q.y,.85+.15*growth);',
  dragon: 'q.z *= .56 + .44*growth; q.x *= .83+.17*growth;',
  phoenix: 'q.x *= .59+.41*growth; q.z *= .59+.41*growth; q.y *= .8+.2*growth;',
  tortoise: 'q.y -= max(0.,q.y-2.)*.44*(1.-growth); q.z *= .76+.24*growth;',
};

// 장식의 뿌리는 몸에 붙여 두고 끝으로 갈수록 펼친다. mark는 bake-beasts.py의 부위별 색 번호.
const AWAKEN: Record<BeastKind,string> = {
  tiger: `if (mark == 11. || mark == 20. || mark == 31. || mark == 40.) {
    float fan = smoothstep(.67,1.26,abs(q.x));
    q.x += sign(q.x)*fan*.36;
    q.y += (q.y-2.16)*fan*.72;
  }`,
  dragon: `if (mark == 23. || mark == 33.) {
    q.y += max(0.,q.y-1.97)*.68;
    q.x *= 1.+.31*smoothstep(1.98,2.85,q.y);
  }`,
  phoenix: `if (mark == 13. || mark == 33.) q.y += max(0.,q.y-1.75)*1.33;
    if (mark == 11. || mark == 28. || mark == 31.) q.x *= 1.+.58*smoothstep(.62,1.17,abs(q.x));`,
  tortoise: `if (vAccent == 3. && mark >= 20. && q.y < 2.8) {
    float spike = smoothstep(1.77,2.66,q.y);
    q.x += sign(q.x)*.38*spike;
    q.y += .81*spike;
  }`,
};

// 개방 때는 발을 고정하고 체중과 시선만 옮긴다. 청룡의 굽이침은 목 아래에서 꼬리로 보낸다.
const REVEAL: Record<BeastKind, string> = {
  tiger: `
    float neck = 1.-smoothstep(-2.5,-.63,q.z);
    q.y += neck*(.24*lift-.17*brace+.037*sin(uTime*3.1));
    q.z -= neck*.18*lift;
    q.x += smoothstep(2.34,3.44,q.z)*.34*sin(2.8*uTime-q.z);`,
  dragon: `
    float tail = smoothstep(-3.8,5.8,q.z);
    float bend = q.z*.43-uTime*2.12;
    q.x += tail*(.81*sin(bend)+.64);
    q.y += tail*(.36*cos(bend)+.48) + .15*lift*(1.-tail);`,
  phoenix: `
    // 깃끝이 따라오는 한 번의 큰 날갯짓 뒤 활공. 날개 길이가 늘어나지 않게 어깨를 축으로 회전한다.
    float wing = max(0.,abs(q.x)-.72)*(1.-smoothstep(1.6,2.8,q.z));
    float lag = uTime-.026*wing;
    float spread = -.54+.95*smoothstep(.08,.56,lag)-.27*smoothstep(.58,1.06,lag)
                   +.13*sin(3.5*lag);
    q.x += sign(q.x)*wing*(cos(spread)-1.);
    q.y += wing*sin(spread);
    q.x += max(0.,q.z-1.)*.11*sin(q.z*.85-uTime*2.5);`,
  tortoise: `
    float snake = smoothstep(2.65,3.56,q.y);
    q.y += snake*(.42*lift-.35*brace) + (1.-smoothstep(-2.9,-1.9,q.z))*(.13*lift+.034*sin(2.8*uTime));
    q.x += snake*.17*sin(2.6*uTime-.7*q.z);`,
};

// The exporter packs ten pigments per rank in the red channel.
const VERTEX = (move: string, kind: BeastKind, reveal: boolean) => `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 color;
uniform float uTime; uniform float uExpand; uniform float uLevel;
varying float vAccent; varying vec3 vN; varying vec3 vView; varying vec3 vP;
void main() {
  vec3 q = position;
  vP = position;
  float mark = floor(color.r * 50. + .5);
  vAccent = mod(mark,10.);
  float growth = (uLevel-1.)*.25;
  if (uLevel < 3.5) {
    // 성체의 관절 대신 알뚜껑, 불꽃 끝, 새끼의 날개와 꼬리만 움직인다.
    float h = q.y - ${kind === 'tiger' || kind === 'tortoise' ? '1.4' : '0.'};
    if (uLevel < 1.5) {
      if (h > .12 && vAccent != 2. && vAccent != 4.) q.y += .06*(1.+sin(uTime*5.));
      q.x += h*.052*sin(uTime*4.);
    } else if (uLevel < 2.5) {
      q.x += smoothstep(.58,2.8,h)*.33*sin(h*2.-uTime*6.);
      q.y += .12*sin(uTime*4.+h);
    } else {
      q.x += smoothstep(1.4,3.2,q.z)*.24*sin(q.z*1.2-uTime*6.);
      ${kind === 'phoenix' ? 'q.y += max(0.,abs(q.x)-1.)*.54*sin(uTime*7.);'
        : 'q.z += sign(q.x)*.16*sin(uTime*8.)*(1.-smoothstep(-1.,-.43,h));'}
    }
  } else {
    if (uLevel == 5.) { ${AWAKEN[kind]} }
    ${reveal ? `
      float brace = smoothstep(.12,.51,uTime)*(1.-smoothstep(.51,.82,uTime));
      float lift = smoothstep(.48,.92,uTime)*(1.-.56*smoothstep(.92,1.68,uTime));
      ${REVEAL[kind]}` : move}
    ${GROW[kind]}
  }
  float width = vAccent == 5. ? .53 : vAccent == 4. ? .12 : 1.;
  if (uLevel < 3.5 && vAccent == 2.) width = .35;
  q += normal * uExpand * width;
  float size = .39 + .61*growth;
  q = vec3(0.,${kind === 'tiger' || kind === 'tortoise' ? '1.4' : '0.'},0.)*(1.-size)+q*size;
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  vN = normalMatrix * normal; vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
  // 네 번째 단계는 짧은 갈기와 민등. 다섯 번째에 뿔·볏·등가시가 한꺼번에 열린다.
  if (uLevel == 4. && mark >= 10.) gl_Position = vec4(2.,2.,2.,1.);
  #include <logdepthbuf_vertex>
}`;
// 껍질에 고정된 무늬. 원주를 정수 번 감아 등 쪽 이음매를 닫고, 틈의 눈은 별도로 그린다.
const SHELL: Record<BeastKind, string> = {
  tiger: `
    // 흰 구름 사이로 감겨 드는 돌풍과 길게 빠지는 바람 꼬리
    float curl = sin(3.*a + 1.1*h + .33*sin(uTime*2.));
    float lane = 2.74*h + .64*curl + .28*sin(5.*a-h*2.);
    float arc = fract(lane*.54 + .5);
    float w = .11+.075*sin(2.*a+h*3.);
    c = mix(vec3(.18,.53,.92), vec3(.84,.96,1.), smoothstep(.05,.55,arc));
    c = mix(c, vec3(.027,.16,.39), 1.-smoothstep(w,w+.025,arc));
    c = mix(c, vec3(.48,.98,1.), 1.-smoothstep(.02,.064,abs(arc-w)));
    c = mix(c, vec3(1.), smoothstep(.68,.72,arc));`,
  dragon: `
    // 남색 바탕 위에 꺾여 갈라지는 번개. 굵은 가지 안쪽으로만 빛이 흐른다.
    float line = fract(a*5./6.2831853+.5)-.5;
    float y = h > 0. ? h-1.08 : h+1.15;
    float slant = y-.26*line;
    float branch = min(max(abs(line-.6*y+.16), -slant), max(abs(line-.6*y-.16), slant));
    branch = min(branch, max(abs(line)-.184,abs(slant)*1.3));
    float fork = abs(line+.56*y-.19);
    float flash = .5+.5*sin(uTime*4.3+2.*a+2.*h);
    float d = min(branch, fork+.021+max(0.,y-.62)+max(0.,.31-y));
    c = mix(vec3(.014,.03,.18),vec3(.018,.16,.76),smoothstep(.05,.18,.27-d));
    c = mix(c,vec3(.025,.61,1.),1.-smoothstep(.052,.095,d));
    c = mix(c,vec3(.76,1.,1.),1.-smoothstep(.019,.038+.018*flash,d));`,
  phoenix: `
    // 붉은 껍질 위로 불꽃 안쪽의 노란 심과 주황색 불길이 차례로 솟는다.
    float wave = sin(7.*a + 1.74*h + .48*sin(3.*h-uTime*3.2));
    float tongue = .5 + .5*wave;
    float fire = (h > 0. ? h-.56 : h+1.63) - .86*pow(tongue,2.1) - .1*sin(a*3.+2.4*uTime);
    c = mix(vec3(.61,.014,.032), vec3(.99,.07,.005), 1.-smoothstep(.41,.47,fire));
    c = mix(c,vec3(1.,.33,.009),1.-smoothstep(.22,.26,fire));
    c = mix(c,vec3(1.,.77,.032),1.-smoothstep(-.035,.018,fire));
    c = mix(c,vec3(1.,.96,.49),1.-smoothstep(-.4,-.33,fire));`,
  tortoise: `
    // 굳은 황토 판과 갈라진 틈으로 비치는 현무의 물빛
    vec2 cell = vec2(a*8./6.2831853, h*1.24);
    cell.x += .5*floor(cell.y);
    vec2 tile = fract(cell)-.5;
    float edge = max(abs(tile.x), abs(tile.y)+.48*max(0.,abs(tile.x)-.23));
    float variation = inkHash(vec3(mod(floor(cell.x),8.),floor(cell.y),.8));
    c = mix(vec3(.31,.116,.044), vec3(.69,.356,.118), variation);
    c *= tile.y > .27 ? 1.28 : tile.y < -.29 ? .59 : 1.;
    c = mix(c,vec3(.054,.021,.024),smoothstep(.406,.442,edge));
    c = mix(c,vec3(.018,.78,.61),smoothstep(.46,.493,edge));`,
};

const FRAGMENT = (kind: BeastKind) => `
#include <common>
#include <logdepthbuf_pars_fragment>
#ifdef BLESSING
uniform float uOpacity;
#endif
uniform vec3 uFieldSun;
uniform float uFlight; uniform float uSweep; uniform float uLevel; uniform float uVivid; uniform vec3 uEye; uniform vec3 uBody; uniform vec3 uAccent; uniform vec3 uGlow; uniform float uLight; uniform float uTime; uniform float uHull;
varying float vAccent; varying vec3 vN; varying vec3 vView; varying vec3 vP;
${INK_NOISE}
${PEN}
float n3(vec3 p) { return fract(sin(dot(floor(p), vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() {
  #include <logdepthbuf_fragment>
  // 빛으로 풀릴 때 꼬리 쪽에서부터 알갱이로 흩어진다
  float grain = n3(vP * 7.0) * 0.55 + clamp(0.45 - vP.z * 0.06, 0.0, 0.45);
  if (grain < uLight * 1.05) discard;
  vec3 n = normalize(vN); vec3 v = normalize(vView);
  float facing = abs(dot(n, v));
  vec3 ink = vec3(.014,.008,.024);
  float pigment = floor(vAccent+.5);
  vec3 c = uBody;
  if (pigment == 1.) c = uAccent;
  if (pigment == 2.) c = ink;
  if (pigment == 3.) c = vec3(1.,.48,.039);
  if (pigment == 4.) c = uEye;
  if (pigment == 5.) c = vec3(1.,.935,.785);
  if (pigment == 6.) c = vec3(.079,.002,.016);
  if (pigment == 7.) c = vec3(.7,.028,.073);
  if (pigment == 8.) c = mix(ink,uBody,.24);
  if (uLevel == 1. && (pigment == 0. || pigment == 5.)) {
    float h = vP.y - ${kind === 'tiger' || kind === 'tortoise' ? '1.4' : '0.'};
    float a = atan(vP.x,-vP.z);
    ${SHELL[kind]}
  }
  // 툰 재질과 같은 펜촉과 반사색. 모델 좌표에 그려 달리는 동안에도 결이 따라간다.
  vec3 key = normalize(vec3(.28,.82,.48));
  // 개방과 축복에는 전용 조명을 쓴다. 필드에서는 카메라가 돌아도 해가 따라돌지 않는다.
  #if defined(FIELD_SUN) && !defined(GUARDIAN_REVEAL) && !defined(BLESSING)
    if (dot(uFieldSun,uFieldSun) > .001) key = mat3(viewMatrix) * normalize(uFieldSun);
  #endif
  float lit = dot(n, key);
  float rim = (1.-smoothstep(.22,.39,facing))*smoothstep(.03,.74,lit);
  vec2 q = vP.xy + vP.z * vec2(.74,-.26);
  float detail = 1.-smoothstep(.026,.13,length(fwidth(q)));
  float shade = 1.-smoothstep(.29,.33,lit);
  float deep = 1.-smoothstep(-.15,-.11,lit);
  vec2 pen = mat2(.84,-.54,.54,.84)*q;
  float hatch = nib(pen*6.,.093);
  if (pigment == 4.) c = uEye;
  else if (pigment == 9.) c = uGlow;
  else if (pigment != 2. && pigment != 6.) {
    c *= mix(vec3(1.06,1.,.98), vec3(.63,.62,.86), shade);
    c *= 1.-.39*deep;
    c += vec3(.012,.009,.035)*shade;
    c *= 1.+detail*(.075*(inkNoise(vP*3.7)-.5)-.23*deep*hatch);
    c += (c*vec3(.13,.105,.039)+vec3(.045,.031,.015))*smoothstep(.75,.82,lit);
    c += vec3(.24,.17,.085)*rim;
  }
  // 무늬를 남겨두고 풀려 나가는 가장자리부터 빛이 붙는다.
  float edge = (1.0 - smoothstep(0.0, 0.14, grain - uLight * 1.05)) * smoothstep(0.0, 0.18, uLight);
  c = mix(c, uGlow, min(1.0, uLight * 0.68 + edge));
  c = mix(c, vec3(1.0, 0.92, 0.69), edge * 0.68);
  // 얼굴과 먹선을 남기고 발사와 합체 순간에만 띠를 훑는다.
  if (uFlight > 0. && pigment != 2. && pigment != 6.) {
    float crest = 1.-smoothstep(.12,1.42,abs(vP.z - mix(-7.,9.,uSweep)));
    c += uGlow * (.16*rim + crest*.34) * uFlight * (1.-.55*uVivid);
  }
  #ifdef GUARDIAN_REVEAL
    float reveal = smoothstep(.23,.59,uTime-.026*vP.z);
    if (pigment != 4.) c = mix(ink + .12*c, c, reveal);
    c += uGlow*rim*.46*(1.-smoothstep(.43,.94,uTime));
  #endif
  c = mix(c, ink, uHull);
  gl_FragColor = vec4(c, 1.0);
  #ifdef BLESSING
    gl_FragColor.rgb += vec3(.04,.58,.49) * rim;
    gl_FragColor.a = uOpacity * (.78 + .22 * rim);
  #endif
  #include <colorspace_fragment>
}`;

/** 전시와 게임에서 같은 몸과 윤곽을 그린다. */
export function guardianMaterial(cls: ClassId, hull: boolean, reveal = false) {
  const look = BEASTS[cls];
  const eye = { sword: 0x28daff, archer: 0xffbc20, mage: 0xffc229, priest: 0x19ffb4 }[cls];
  const direction = new THREE.Vector3();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uFieldSun: { value: direction },
      uBody: { value: new THREE.Color(look.body) }, uAccent: { value: new THREE.Color(look.accent) },
      uGlow: { value: new THREE.Color(look.glow) }, uEye: { value: new THREE.Color(eye) },
      uLevel: { value: 5 }, uVivid: { value: 0 }, uFlight: { value: 0 }, uSweep: { value: 1 },
      uLight: { value: 0 }, uTime: { value: 0 }, uExpand: { value: hull ? .055 : 0 }, uHull: { value: Number(hull) },
    },
    defines: { ...(reveal ? { GUARDIAN_REVEAL: 1 } : {}), ...(DETAILED ? { FIELD_SUN: 1 } : {}) },
    vertexShader: VERTEX(look.move, look.kind, reveal), fragmentShader: FRAGMENT(look.kind),
    side: hull ? THREE.BackSide : THREE.FrontSide,
    transparent: true, // 만화 칸 위에 그려지게 투명한 것들과 함께 줄 세운다
  });
  if (DETAILED && !reveal) material.onBeforeRender = (_renderer, scene) => {
    const sun = fieldSun.get(scene);
    if (sun) direction.subVectors(sun.position, sun.target.position);
    else direction.setScalar(0);
  };
  return material;
}

export function guardianModel(cls: ClassId, adult: THREE.BufferGeometry, reveal = false) {
  const body = new THREE.Mesh(adult, guardianMaterial(cls, false, reveal));
  const hull = new THREE.Mesh(adult, guardianMaterial(cls, true, reveal));
  body.add(hull);
  hull.renderOrder = -1;
  hull.frustumCulled = body.frustumCulled = false;
  const uniforms = [body.material.uniforms, hull.material.uniforms];
  function setLevel(level: number) {
    body.geometry = hull.geometry = guardianForm(cls, level, adult);
    for (const u of uniforms) u.uLevel.value = level;
  }
  return { body, hull, uniforms, setLevel };
}
