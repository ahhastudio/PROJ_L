// 2·3인 합동기에서 신수가 튀어나올 때의 빛: 신수가 나오는 빛의 터짐과, 몸을 감싸는 속성 기운(백호 바람, 청룡 번개, 주작 불길, 현무 물결).
// 색면을 오려 내고 먹선을 둘러 용사의 기운(union-fx)과 한 그림으로 보이게 한다. 앞은 -z.
import * as THREE from 'three';
import { guardianGrowth, guardianPivot, guardianSize } from '../guardian-size';
import type { ClassId } from '../sim/types';
import { rushClose } from '../team-rush';
import { FRAG_TAIL, VERT_TAIL, fxTime, type FxColors } from './toon-fx';
import { BILLBOARD, paint, part, type Part } from './union-fx';

const COLORS: Record<ClassId, FxColors> = {
  sword: { hot: 0xffffff, warm: 0xcfeaff, deep: 0x6fa6e8, ink: 0x18244a },
  archer: { hot: 0xf4ffff, warm: 0x7ff2ff, deep: 0x2a6cff, ink: 0x101050 },
  mage: { hot: 0xfff6b0, warm: 0xffa21f, deep: 0xe8351a, ink: 0x4a0f18 },
  priest: { hot: 0xf2fffb, warm: 0x5cf0dc, deep: 0x2763d8, ink: 0x101c50 },
};
/** 기운이 몸을 감싸는 관: 가운데 높이, 목과 꼬리의 z, 가로·세로 반지름(m, 다 자란 몸). */
const SHELL: Record<ClassId, readonly [number, number, number, number, number]> = {
  sword: [1.7, -2.2, 6.2, 1.9, 2.1], archer: [.5, -4.6, 8.4, 1.9, 1.9], mage: [.9, -2.4, 7.4, 2.4, 2.2], priest: [1.9, -2.2, 5.6, 2.7, 2.5],
};
const KIND: Record<ClassId, number> = { sword: 0, archer: 1, mage: 2, priest: 3 };

// 깊이만 몸 뒤로 미룬다: 기운이 얼굴과 몸을 덮지 않고 언제나 둘레에서만 보인다
const SUNK = VERT_TAIL.replace(/\}\s*$/, '  vFar = -mv.z;\n#ifdef USE_LOGARITHMIC_DEPTH_BUFFER\n  vFragDepth += uBack;\n#endif\n}');

/** 몸을 감싸고 뒤로 갈라지는 속성 기운. */
export function makeElement(cls: ClassId): Part {
  const [y, z0, z1, rx, ry] = SHELL[cls];
  const p = part(new THREE.CylinderGeometry(1, 1, 1, 48, 18, true).translate(0, .5, 0), {
    uK: { value: 0 }, uSeed: { value: KIND[cls] * 7.3 }, uBack: { value: 7 }, uClear: { value: 1 },
  }, /* glsl */ `
uniform float uTime, uK, uSeed, uBack;
varying float vFar;
void main() {
  float a = atan(position.x, position.z), t = uv.y;
  // 목에서 좁게 시작해 어깨에서 확 벌어지고 뒤로 갈수록 더 퍼진다: 정면에서는 얼굴 둘레로 뻗어 나온다
  float r = .5 + .62*smoothstep(0.,.3,t) + .5*t;
  float lick = n3(vec3(sin(a)*2.2, cos(a)*2.2, t*2.6-uTime*5.2)+uSeed);
  r *= 1. + .5*(lick-.5)*t;
  ${KIND[cls] === 0 ? 'a += t*1.9;' : KIND[cls] === 3 ? 'a += t*.9; r += .1*sin(a*5.+t*9.-uTime*9.);' : ''}
  vec3 q = vec3(sin(a)*r*${rx.toFixed(2)}, cos(a)*r*${ry.toFixed(2)} + ${y.toFixed(2)}, mix(${z0.toFixed(2)}, ${z1.toFixed(2)}, t*uK));
${SUNK}`, /* glsl */ `
uniform float uK, uSeed, uClear;
varying float vFar;
void main() {
  float a = atan(vP.x, vP.z), t = vUv.y, body, beat = floor(uTime*14.);
  ${[
    // 바람: 몸을 감아 도는 가는 초승달 획
    `float lane = a/6.2832*11. + t*1.6 - uTime*3.1, id = mod(floor(lane),11.), f = fract(lane)-.5;
     float len = fract(t*1.2 - uTime*2.3 + h31(vec3(id,uSeed,1.))), tip = sin(3.1416*clamp(len*1.5,0.,1.));
     body = ((.12+.26*h31(vec3(id,uSeed,2.)))*tip*tip*(1.-.5*t) - abs(f+.22*(len-.4)))*2.4;`,
    // 번개: 몸을 타고 뒤로 튀는 꺾인 가지
    `float lane = a/6.2832*13., id = floor(lane), f = fract(lane)-.5;
     float s = t*15. + h31(vec3(id,beat,2.))*8., c = floor(s), zig = mix(h31(vec3(id,c,beat)), h31(vec3(id,c+1.,beat)), fract(s))-.5;
     body = ((.17+.12*h31(vec3(id,beat,6.)))*(1.-t*.7) - abs(f-zig*.7)) * step(.3, h31(vec3(id,beat,5.))) * 5.;`,
    // 불길: 뒤로 갈라지는 혀
    `float n = fbm(vec3(sin(a)*2.6, cos(a)*2.6, t*2.1-uTime*4.4)+uSeed), tongue = .5+.5*sin(a*9.+n*6.);
     body = .28+.62*n+.26*tongue - t*(.78+.2*(1.-tongue));
     body += .3*(n3(vec3(sin(a)*8., cos(a)*8., t*3.-uTime*6.))-.5)*step(.1,body);
     // 정면에서 관 속이 둥근 판으로 비치지 않게 목 둘레를 비운다
     body -= 1.1*(1.-smoothstep(.12,.5,t));`,
    // 물결: 비늘처럼 겹친 물마루
    `float crest = sin(a*6.+t*2.) *.5+.5, w = fract(t*2.6 - uTime*1.7 + crest*.34);
     body = (.62 - abs(w-.5)*1.5)*(1.-.55*t) - .16 + .12*crest;
     body *= 1.5;`,
  ][KIND[cls]]}
  // 렌즈 곁을 스치는 부분은 잘게 흩어져 화면을 색판으로 덮지 않는다
  body -= (1.-uK)*1.1 + 1.2*(1.-smoothstep(4.5,9.,vFar/uClear));
  if (body < .002 || t > .985) discard;
  float line = min(.07, 1.6*fwidth(body));
  vec3 col = body > .42 ? uHot : body > .2 ? uWarm : body > line ? uDeep : uInk;
  gl_FragColor = vec4(col, 1.);
  ${FRAG_TAIL}`);
  p.u.uTime = fxTime;
  paint(p.u, COLORS[cls]);
  return p;
}

/** 신수의 레벨에 맞춰 기운의 크기와 세기를 정한다. 어린 신수는 가늘게 두르고, 자랄수록 거세게 휘감는다. */
export function dressElement(p: Part, cls: ClassId, level: number, energy: number): void {
  const { size, length } = guardianSize(cls, level);
  p.mesh.scale.set(size, size, length);
  p.mesh.position.y = guardianPivot(cls) * (1 - size);
  p.u.uClear.value = rushClose(cls, level);
  p.u.uK.value = energy * (.7 + .3 * guardianGrowth(level));
}

/** 신수가 뚫고 나오는 빛: 가운데의 뜨거운 심에서 붓결 같은 빛줄기가 사방으로 뻗고 충격 고리가 번진다. 테두리로 가두지 않는다. */
export function makeGate(): Part {
  const p = part(new THREE.PlaneGeometry(2, 2), { uK: { value: 0 }, uSeed: { value: 0 } }, BILLBOARD, /* glsl */ `
uniform float uK, uSeed;
void main() {
  vec2 p = vUv*2.-1.;
  float r = length(p), a = atan(p.y,p.x)/6.2832+.5;
  float open = 1.-pow(1.-clamp(uK*2.4,0.,1.),3.), gone = smoothstep(.3,1.,uK);
  float n = 30., c = a*n + .8*h31(vec3(uSeed,3.,1.)), id = floor(c), f = abs(fract(c)-.5)*2., h = h31(vec3(id,uSeed,1.)), h2 = h31(vec3(id,uSeed,2.));
  // 저마다 길이가 다른 붓결. 가운데가 굵고 양 끝이 가늘며, 안쪽부터 비워지며 바깥으로 달아난다
  float reach = (.45+.55*h)*open, from = .1+gone*(.3+.7*h2)*reach, along = (r-from)/max(.01,reach-from);
  float ray = along > 0. && along < 1. && h2 > .18 ? (.3+.62*h)*pow(sin(3.1416*pow(along,.6)),.8)*(1.-.75*gone) - f : -1.;
  float core = .17*open*(1.-gone*1.25) + .05*open*(n3(vec3(cos(a*6.2832)*3.,sin(a*6.2832)*3.,uTime*9.))-.4) - r;
  // 붓으로 한 번 두른 고리: 굵기가 고르지 않고 군데군데 끊긴다
  float wob = n3(vec3(cos(a*6.2832)*2.2+uSeed,sin(a*6.2832)*2.2,1.)), ring = .05*(wob-.34)*(1.-uK) - abs(r - .9*open*(.6+.4*uK) - .03*(wob-.5));
  vec3 col;
  if (core > 0.) col = core > .03 ? uHot : core > .01 ? uWarm : uDeep;
  else if (ring > 0. && uK < .6) col = ring > .007 ? uHot : ring > .003 ? uWarm : uDeep;
  else if (ray > 0.) col = ray > .42 ? uHot : ray > .14 ? uWarm : uDeep;
  else discard;
  gl_FragColor = vec4(col, 1.);
  ${FRAG_TAIL}`);
  p.u.uTime = fxTime;
  return p;
}
/** 함께 나오는 신수들의 색을 섞어 칠한다. */
export const paintGate = (p: Part, cast: readonly ClassId[]): void => paint(p.u, { ...COLORS[cast[0]], warm: COLORS[cast[cast.length - 1]].warm });
