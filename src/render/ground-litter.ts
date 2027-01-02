// 땅에 흩어진 것: 가을 숲의 낙엽, 풀밭의 들꽃과 토끼풀, 눈밭의 발자국과 반짝임은 카메라 둘레에만, 세계수 둘레에는 이끼가 깔린다.
// 스팀판(ground.gdshaderinc)과 같은 식. ground-detail.ts가 땅 셰이더에 끼운다.
import { GAME_DATA } from '../sim/data';

const tree = GAME_DATA.wonders.find(w => w.id === 'tree')!;
export const LITTER_HELPERS = /* glsl */ `
const vec2 GROVE_AT = vec2(${tree.x.toFixed(1)}, ${(-tree.y).toFixed(1)});
float speck(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// 땅에 흩어진 잎 한 겹: x 덮은 몫, y 저마다의 색, z 잎맥과 그늘. 잎은 제 칸을 벗어나지 않는다
vec3 leafLayer(vec2 p, float some) {
  vec2 cell = floor(p), f = fract(p) - .5; float h = speck(cell), k = speck(cell + 17.3), a = k * 6.283;
  f -= (vec2(h, speck(cell + 5.1)) - .5) * .3; f = mat2(vec2(cos(a), -sin(a)), vec2(sin(a), cos(a))) * f;
  float w = length(fwidth(p)) * .7 + .008, d = length(vec2(abs(f.x) + .22, f.y * .86)) - .355;
  return vec3((1. - smoothstep(-w, w, d)) * step(speck(cell + 41.7), some), h, mix(1., .72, (1. - smoothstep(.0, .02 + w, abs(f.x))) + .6 * smoothstep(-.06, -.01, d)));
}
`;

export const LITTER_PAINT = /* glsl */ `
  // 카메라 둘레에만: 가을 낙엽, 풀밭의 들꽃, 눈밭의 발자국과 반짝임
  float fromEye = length(vViewPosition), litter = (1. - smoothstep(70., 150., fromEye)) * smoothstep(38., 60., length(vGroundPos));
  if (litter > .01 && (land.x > .05 || land.z + land.w < .9)) {
    float fall = smoothstep(.02, .16, vColor.r - vColor.g) * (1. - land.x) * (1. - land.z - land.w), heap = smoothstep(.42, .60, texture2D(groundMap, gq / 41.).b + .5 * (mid.b - .5));
    if (fall > .01) {
      for (int i = 0; i < 3; i++) {
        float fi = float(i); vec2 p = mat2(vec2(cos(fi * 1.1), -sin(fi * 1.1)), vec2(sin(fi * 1.1), cos(fi * 1.1))) * vGroundPos / (1.45 + .4 * fi) + fi * 13.7;
        vec3 l = leafLayer(p, mix(.22, .92, heap)), under = leafLayer(p + vec2(.07, .09), mix(.22, .92, heap));
        vec3 tone = l.y < .34 ? vec3(.95, .17, .03) : l.y < .68 ? vec3(1.2, .46, .04) : l.y < .88 ? vec3(1.2, .78, .09) : vec3(.5, .20, .05);
        diffuseColor.rgb *= 1. - .35 * under.x * fall * litter; diffuseColor.rgb = mix(diffuseColor.rgb, tone * l.z * (.9 + .3 * micro.g), l.x * fall * litter);
      }
    }
    float field = (1. - vSoil) * (1. - land.x) * (1. - fall) * (1. - land.z - land.w);
    if (field > .01) {
      float bloom = smoothstep(.50, .62, texture2D(groundMap, gq / 53.).b + .3 * (mid.b - .5)) * (1. - .75 * land.y);
      vec2 p = vGroundPos / 1.25, cell = floor(p), f = fract(p) - .5; f -= (vec2(speck(cell), speck(cell + 9.)) - .5) * .4;
      float kind = speck(floor(vGroundPos / 19.) + 3.), ring = length(f), petal = .15 + .045 * cos(5. * atan(f.y, f.x) + 6. * speck(cell + 2.)), w = length(fwidth(p)) * .7 + .008, on = step(speck(cell + 31.), .07 + .5 * bloom) * field * litter;
      vec3 tone = kind < .35 ? vec3(1.05, 1.02, .92) : kind < .6 ? vec3(1.05, .72, .10) : kind < .8 ? vec3(.95, .38, .55) : vec3(.56, .48, 1.05);
      diffuseColor.rgb *= 1. - .4 * on * (1. - smoothstep(.1, .24, length(f - vec2(.04, .06)))); diffuseColor.rgb = mix(diffuseColor.rgb, tone, on * (1. - smoothstep(petal - w, petal + w, ring))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.9, .5, .05), on * (1. - smoothstep(.05 - w, .05 + w, ring)));
      // 토끼풀처럼 짙은 잎 무더기
      vec3 l = leafLayer(gq / .9, .5 * smoothstep(.50, .58, texture2D(groundMap, vGroundPos / 37.).b)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mix(vec3(.62, .78, .7), vec3(1.25, 1.2, .8), step(.5, l.y)) * l.z, l.x * field * litter * .8);
    }
    if (land.x > .05) {
      // 구불구불 이어진 발자국 줄. 왼발 오른발이 번갈아 찍힌다
      float snow = smoothstep(.05, .5, land.x) * litter;
      for (int i = 0; i < 2; i++) {
        vec2 q = i == 0 ? gq : mat2(vec2(.31, -.95), vec2(.95, .31)) * vGroundPos; float gap = i == 0 ? 17. : 26.;
        q.y += 5. * sin(q.x * .043) + 2.2 * sin(q.x * .11 + 2.); float lane = floor(q.y / gap); q.y = mod(q.y, gap) - gap * .5; q.x += lane * 7.3;
        float pace = 3.1, n = floor(q.x / pace), side = mod(n, 2.) * 2. - 1.; vec2 f = vec2(fract(q.x / pace) - .5, (q.y - side * .95) / pace); f.y += (speck(vec2(n, lane)) - .5) * .08;
        float there = step(.2, speck(vec2(lane, float(i) * 7.))) * snow, sole = min(length(f * vec2(1., 1.55)) - .2, length((f - vec2(-.3, 0.)) * vec2(1., 1.2)) - .1), w = length(fwidth(vGroundPos)) * .22 + .01;
        diffuseColor.rgb *= mix(vec3(1.), vec3(.36, .50, .78), (1. - smoothstep(-w, w, sole)) * there); diffuseColor.rgb += vec3(.20, .22, .22) * smoothstep(-w, w, sole) * (1. - smoothstep(.03, .07, sole)) * there;
      }
      vec2 p = vGroundPos / .8, cell = floor(p); float tw = speck(cell); diffuseColor.rgb += vec3(.55, .62, .70) * step(.965, tw) * (1. - smoothstep(.05, .11, length(fract(p) - .5))) * smoothstep(.1, .9, sin(uBreeze * 1.3 + tw * 900.)) * snow * (1. - smoothstep(30., 70., fromEye));
    }
  }
  float fromTree = length(vGroundPos - GROVE_AT);
  if (fromTree < 720.) {
    float mossy = smoothstep(600., 340., fromTree) + (texture2D(groundMap, gq / 97.).b - .5) * 2.2 + (mid.b - .5) * 1.1 + (micro.b - .5) * .4;
    float toneAt = texture2D(groundMap, vGroundPos.yx / 61.).b + .7 * (mid.b - .5);
    vec3 mossC = mix(vec3(.030, .085, .030), vec3(.070, .150, .032), smoothstep(.47, .50, toneAt)); mossC = mix(mossC, vec3(.15, .235, .040), smoothstep(.56, .585, toneAt + .3 * (micro.b - .5)));
    mossC *= (1. + (micro.g - .5) * .9 * nearDetail + brush * nearDetail) * mix(.6, 1., smoothstep(.42, .52, mossy));
    diffuseColor.rgb = mix(diffuseColor.rgb, mossC * 2.1, smoothstep(.40, .43, mossy));
  }
`;
