// 다친 울타리: 남은 힘만큼 금이 가고(70%), 판자 끝이 부러지고(40%), 판자가 빠진다(15%). 몸과 외곽선이 같은 자리를 잘라 낸다.
import * as THREE from 'three';

const HARM = /* glsl */ `
varying vec3 vRailAt;
uniform vec2 uRail;      // 다친 정도 0..1, 칸마다 다른 씨앗
const float PLANK = .36;
float rail_hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float rail_zig(float x) { return abs(fract(x) - .5) * 4. - 1.; }
// 집을 두른 둘레를 편 자리: x 둘레(m), y 높이
vec2 rail_flat(vec3 p) { return vec2(atan(p.x, -p.z) * 14., p.y); }
// 부러진 선보다 위로 나온 길이. 0보다 크면 없어진 곳
float rail_gone(vec2 p) {
  if (uRail.x < .6) return -9.;
  float cell = floor(p.x / PLANK), at = p.x / PLANK - cell - .5, a = rail_hash(vec2(cell, uRail.y)), b = rail_hash(vec2(cell + 7.3, uRail.y + 3.1));
  if (uRail.x < .6 + max(0., a - .22) * .6) return -9.;
  float top = uRail.x > .85 && b < .55 ? .14 + .2 * b : .36 + .44 * b;
  return p.y - top - .07 * rail_zig(p.x / .13 + a) - .3 * at * (a > .3 ? 1. : -1.);
}
// 금의 진하기 0..1
float rail_crack(vec2 p) {
  float aa = max(.004, fwidth(p.y) + fwidth(p.x)) * .6;
  if (uRail.x < .3) return 0.;
  float ink = 0.;
  // 판자마다 세로로 갈라진다
  float cell = floor(p.x / PLANK), a = rail_hash(vec2(cell, uRail.y + 11.)), b = rail_hash(vec2(cell + 3.7, uRail.y));
  float grow = smoothstep(.3 + .3 * a, .9, uRail.x + .12);
  float x = (fract(p.x / PLANK) - .5) * PLANK - .05 * rail_zig(p.y * 2.7 + a) - .025 * rail_zig(p.y * 6.1 + b), reach = .22 + .6 * grow, mid = .25 + .6 * b;
  float w = (.014 + .019 * grow) * (1. - smoothstep(.3 * reach, reach, abs(p.y - mid))) * step(.001, grow);
  ink = max(ink, w > .001 ? 1. - smoothstep(w, w + aa, abs(x)) : 0.);
  // 판자들을 가로지르는 큰 금 두 줄
  for (int i = 0; i < 2; i++) {
    float n = float(i), go = smoothstep(.3 + .25 * n, .8, uRail.x + .1);
    float y = p.y - (.36 + .34 * n + .12 * sin(uRail.y * 5. + n)) - .09 * rail_zig(p.x * .83 + uRail.y + .4 * n) - .035 * rail_zig(p.x * 2.9 + n);
    float cut = step(rail_hash(vec2(floor(p.x / .55), uRail.y + n)), .35 + .6 * go);
    float t = (.013 + .016 * go) * cut * step(.001, go);
    ink = max(ink, t > .001 ? 1. - smoothstep(t, t + aa, abs(y)) : 0.);
  }
  return ink;
}
`;

function carve(mat: THREE.Material, uRail: { value: THREE.Vector2 }, body: boolean): void {
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, gl) => {
    before.call(mat, shader, gl);
    shader.uniforms.uRail = uRail;
    shader.vertexShader = 'varying vec3 vRailAt;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRailAt = position;');
    shader.fragmentShader = HARM + shader.fragmentShader.replace('void main() {', `void main() {
      vec2 railAt = rail_flat(vRailAt); float railGone = rail_gone(railAt);
      ${body ? 'float railInk = rail_crack(railAt);' : ''}
      if (railGone > 0.) discard;`);
    if (body) shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .36, .15), max(.8 * smoothstep(-.1, -.085, railGone), gl_FrontFacing ? 0. : .7));')
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, vec3(.02, .011, .024), railInk);\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => `${key}|rail${body ? 1 : 0}`;
}

/** 울타리 한 칸에 다친 모습을 입힌다. 돌려준 값의 x가 다친 정도다. */
export function harmRail(rail: THREE.Mesh, seed: number, harm = 0): THREE.Vector2 {
  const uRail = { value: new THREE.Vector2(harm, seed * 1.37) }, mat = rail.material as THREE.Material;
  mat.side = THREE.DoubleSide;
  carve(mat, uRail, true);
  for (const o of rail.children) if (o.name === 'outline' && o instanceof THREE.Mesh) {
    // 외곽선 재질은 다른 물건과 함께 쓰므로 이 칸의 것을 따로 만든다
    const from = o.material as THREE.Material, own = from.clone();
    own.onBeforeCompile = from.onBeforeCompile;
    own.customProgramCacheKey = from.customProgramCacheKey;
    carve(own, uRail, false);
    o.material = own;
  }
  return uRail.value;
}
