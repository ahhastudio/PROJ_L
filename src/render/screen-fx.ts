// 화면 덧그림 한 장: 화면 전체를 덮는 사각형 하나(셰이더)로 집중선·속도선·하늘 어둡게(색 보정)·번쩍임·가장자리 맥동,
// 그리고 발사 컷인(화면을 비스듬히 나눈 잉크 만화 칸과 실제 배우 얼굴)을 그린다.
// 장면 맨 마지막에 그려지고 깊이를 보지 않는다. HTML이 아니라 캔버스 안이므로 포인터 입력을 가로채지 않는다.
// 모든 층이 0이면 사각형을 숨겨 비용이 없다.
import * as THREE from 'three';
import { CUT_ART, DUO_SHADER, duoFront } from './duo-cut';
import { SQUAD_SHADER, layoutSquad, squadLayout } from './squad-cut';
import { TRIO_SHADER } from './trio-cut';
import { CUT_FAR, CUT_SLANT } from './cut-in';
import { breaking } from '../spectacle';

/** 컷인 조각 최대 수(파티 인원). */
export const MAX_CUT_SLIVERS = 4;

/** 연출이 매 프레임 채우는 값(0..1, 색은 0..1 sRGB). */
export interface ScreenFxState {
  focus: number; speed: number; dark: number; flash: number; pulse: number;
  /** 화면 가장자리에서 가운데로 빨려 드는 직업 색 빛줄기(차지 먼지 층) */
  gather: number;
  /** 단계 1: 화면 가장자리에서 안쪽으로 차오르는 직업 색 빛(차지만큼) */
  edge: number;
  tint: THREE.Color; flashColor: THREE.Color;
  /** 컷인 조각 수(0이면 없음), 조각별 들어온 정도·색, 빠져나가기 */
  cutProgress: number;
  /** 집중선·불꽃이 흐르는 시계. 얼굴이 멈춰 있는 동안에도 배경은 계속 흐른다 */
  cutClock: number;
  squadHands: THREE.Vector4[]; palmDepth: THREE.Vector2[]; cutClasses: THREE.Vector4; squadLight: THREE.Color[];
  cutCount: number; cutAppear: number[]; cutColors: THREE.Color[]; cutOut: number;
  /** 컷인의 박자: 당김 배율(1 이상), 떨림 uv */
  cutPunch: THREE.Vector3;
  /** 발동의 마지막 화면(주인공 얼굴)에 붙어 있는 정도 0..1, 주인공의 칸 번호(-1이면 없음)와 그 칸의 가로/세로와 넓힌 배율, 그 화면이 세로로 담는 폭(m) */
  hug: number; lead: number; leadAspect: number; leadGrow: number; hugSpan: number;
  /** 2인 컷인에서 앞 영웅의 칸: 가운데 xy와 크기(duo-cut.ts duoFront) */
  front: THREE.Vector3;
  /** 배우마다 컷인 그림 안에서 놓인 자리(왼쪽 아래 xy, 크기 zw) */
  sheet: THREE.Vector4[];
  /** 조합의 빛(sRGB): 밝은 심, 바탕, 짙은 가장자리, 먹 */
  blaze: THREE.Color[];
  /** 용사 자리 비우기: 숄더뷰의 파티가 선 화면 영역(uv 가운데 x·y, 반지름 x·y)에서 가장자리 빛·집중선·빛줄기를 이만큼(0..1) 걷어 낸다 */
  keep: number; keepRect: THREE.Vector4;
}

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const TEAM_FADE_IN = 0.075;
/** 실제 1초에 cutClock이 흐르는 양 */
export const CUT_CLOCK = .45;

/** 컷 시작과 종료의 투명 구간에는 뒤쪽 장면도 보여야 한다. */
export function coversScene(s: Pick<ScreenFxState, 'cutCount' | 'cutProgress' | 'cutOut'> & { hug?: number }): boolean {
  if (s.cutOut > 0 || breaking(s.cutCount, s.cutProgress)) return false;
  // 발동의 마지막 화면에서 그대로 이어지면 겹쳐 녹이지 않는다
  if (s.hug) return true;
  if (s.cutCount === 4) return s.cutProgress >= TEAM_FADE_IN;
  return (s.cutCount === 2 || s.cutCount === 3) && s.cutProgress >= TEAM_FADE_IN;
}

const FRAG = /* glsl */ `
#define CUT_SLANT ${CUT_SLANT.toFixed(3)}
#define CUT_LOG ${Math.log2(CUT_FAR + 1).toFixed(6)}
varying vec2 vUv;
uniform vec2 uRes;
uniform vec4 uSquadHands[4];
uniform vec2 uPalmDepth[4];
uniform vec4 uCutClasses;
uniform vec4 uFrame[4];
#ifdef EDIT_BOARD
uniform bool uPick;
float picked = 0.;
#endif
uniform vec3 uSquadLight[4];
uniform float uCutProgress, uCutClock;
uniform vec3 uCutPunch;
uniform float uTime, uFocus, uSpeed, uDark, uFlash, uPulse, uGather, uEdge, uDpr, uCutN, uCutOut;
uniform vec3 uTint, uFlashColor, uGrade;
uniform vec4 uCutAppear, uKeepRect;
uniform float uKeep;
uniform vec3 uCutCol[4];
uniform sampler2D uCutTex, uCutDepth;

float hash(float n) { return fract(sin(n) * 43758.5453123); }
// 미리 곱한 알파로 쌓는다
vec4 over(vec4 d, vec3 c, float a) { a = clamp(a, 0.0, 1.0); return vec4(c * a + d.rgb * (1.0 - a), a + d.a * (1.0 - a)); }
vec4 addc(vec4 d, vec3 c, float a) { return vec4(d.rgb + c * max(a, 0.0), d.a); }
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float cutHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cutNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cutHash(i), cutHash(i + vec2(1, 0)), f.x), mix(cutHash(i + vec2(0, 1)), cutHash(i + vec2(1, 1)), f.x), f.y); }
float cutDist(vec2 uv) { return exp2(texture2D(uCutDepth, uv).x * CUT_LOG) - 1.0; }
float appearOf(int i) { return i == 0 ? uCutAppear.x : i == 1 ? uCutAppear.y : i == 2 ? uCutAppear.z : uCutAppear.w; }

${CUT_ART}
${DUO_SHADER}
${TRIO_SHADER}
${SQUAD_SHADER}
void main() {
  vec2 uv = vUv;
  vec2 px = uv * uRes;
  float aspect = uRes.x / uRes.y;
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
  float r = length(p) / length(vec2(aspect, 1.0) * 0.5);   // 가운데 0, 모서리 1
  float ang = atan(p.y, p.x) / 6.2831853 + 0.5;
  vec4 acc = vec4(0.0);
  // 파티가 선 자리(숄더뷰 왼쪽 아래)는 차지 덧그림을 걷어 내 용사들의 자세가 보이게
  float keep = 1.0 - uKeep * (1.0 - smoothstep(0.55, 1.0, length((uv - uKeepRect.xy) / max(uKeepRect.zw, vec2(1e-3)))));

  // 하늘 어둡게·색 보정(위로 갈수록 짙게) + 직업 색 가장자리
  if (uDark > 0.0) {
    acc = over(acc, uGrade, uDark * (0.12 + 0.72 * uv.y * uv.y) + uDark * 0.25 * smoothstep(0.6, 1.1, r));
    acc = addc(acc, uTint, uDark * 0.18 * smoothstep(0.75, 1.2, r));
  }
  // 가장자리 빛: 차지가 오를수록 안쪽으로 차오르고 밝아진다(가운데 조준 자리는 비운다), 살짝 일렁인다
  if (uEdge > 0.0) {
    // 네 변 모두에서(직사각형 거리) 안쪽으로 차오르는 테두리
    vec2 q = abs(uv - 0.5) * 2.0;
    float e = max(q.x, q.y);
    float inner = mix(0.97, 0.72, uEdge);
    float wob = 0.02 * sin(ang * 6.2831853 * 11.0 + uTime * 6.0) * uEdge;
    float g = smoothstep(inner + wob, 1.0, e) * keep;
    acc = addc(acc, uTint, g * 0.65 * uEdge);
    acc = over(acc, uTint * 0.35, g * 0.25 * uEdge);
  }
  if (uPulse > 0.0) acc = addc(acc, uTint, uPulse * 0.4 * smoothstep(0.6, 1.15, r));

  // 빨려 드는 빛줄기: 바깥에서 가운데로 흐른다(가운데 조준 자리는 비운다)
  if (uGather > 0.0) {
    float a = ang * 72.0;
    float cell = floor(a);
    float rnd = hash(cell * 3.71);
    float ph = fract(r * 1.3 + uTime * (0.9 + 1.4 * rnd) + hash(cell * 8.17));
    float dash = smoothstep(0.0, 0.03, ph) * (1.0 - smoothstep(0.08, 0.22, ph));
    float on = step(1.0 - uGather * 0.55, hash(cell * 5.53));
    float line = on * step(abs(fract(a) - 0.5), 0.1) * dash * smoothstep(0.32, 0.75, r);
    acc = addc(acc, uTint * 1.3 + 0.15, line * uGather * keep);
  }

  // 집중선(먹선): 가장자리에서 가운데로 모이는 쐐기, 매 1/14초 다시 그린다
  if (uFocus > 0.0) {
    float a = ang * 150.0;
    float cell = floor(a);
    float j = floor(uTime * 14.0);
    float rnd = hash(cell * 1.731 + j * 31.37);
    float start = mix(0.98, 0.38, uFocus) + hash(cell * 3.17 + j) * 0.22;
    float w = (0.12 + 0.55 * hash(cell * 5.31 + j * 1.3)) * clamp((r - start) * 2.2, 0.0, 1.0);
    float line = step(0.4, rnd) * step(abs(fract(a) - 0.5), w * 0.5) * step(start, r);
    acc = over(acc, vec3(0.04, 0.02, 0.05), line * min(1.0, uFocus * 1.5) * keep);
    acc = addc(acc, uTint, uFocus * 0.45 * smoothstep(0.65, 1.2, r) * keep);
  }

  // 빠를수록 화면 가장자리에서 굵어지는 붓획. 조준점과 기술이 보이는 가운데는 비운다.
  if (uSpeed > 0.0) {
    float a = ang * 110.0;
    float cell = floor(a);
    float rnd = hash(cell * 2.31);
    float ph = fract(r * 1.4 - uTime * (1.8 + 2.4 * rnd) + hash(cell * 9.13));
    float dash = smoothstep(0.0, 0.04, ph) * (1.0 - smoothstep(0.2, 0.5, ph));
    float w = 0.06 + 0.16 * hash(cell * 4.71);
    float on = step(1.0 - uSpeed * 0.8, hash(cell * 7.77));
    float tip = smoothstep(.34,.82,r);
    float edge = abs(fract(a)-.5);
    float line = on * step(edge,w * (.27+tip)) * dash * tip;
    float ink = on * step(edge,w * (.39+tip)) * dash * tip;
    float fringe = smoothstep(.48,.91,r) * uSpeed;
    acc = over(acc, vec3(.018,.009,.055), .23 * fringe + ink*.8*uSpeed);
    acc = over(acc, mix(uTint,vec3(1.),.7), line*(.3+.62*uSpeed));
    float broken = step(.76, rnd) * step(abs(fract(a)-.86),.035*tip);
    acc = addc(acc, uTint, broken * fringe * dash * .76);
  }

  if (uFlash > 0.0) acc = over(acc, uFlashColor, uFlash);

  // 박자마다 칸 전체를 당기고 흔든다(당긴 만큼만 흔들어 가장자리가 비지 않는다)
  if (uCutN > 1.5) uv = clamp(.5+(uv-.5)/uCutPunch.x+uCutPunch.yz,.001,.999);
  // 네 신수가 전투 장면으로 넘어가는 동안 당긴 배율을 풀어, 마지막 장이 실제 카메라와 겹치게 한다
  if (uCutN == 4.0) uv = mix(uv,vUv,smoothstep(0.,1.,uCutOut));
  float seamless = step(.0001,uHug);

  // 발사 컷인: 화면을 비스듬히 나눈 잉크 만화 칸 n개(칸마다 번갈아 위·아래에서 내리꽂힌다)
  if (uCutN == 4.0) {
    if (joinedSquad(uCutProgress)) {
      acc = squadBreak(acc, uv, aspect);
    } else {
      // 일부만 개방된 파티는 기존처럼 칸을 양옆으로 연다.
      vec2 offset = uv - .5;
      vec2 shift = sign(offset) * uCutOut * .51;
      vec2 panelUV = clamp(uv - shift, .001, .999);
      vec2 seam = abs(offset) - abs(shift);
      float edge = min(seam.x * aspect, seam.y);
      float split = step(1., uCutProgress) * smoothstep(0., .12, uCutOut);
      vec3 panel = squadCut(mix(uv, panelUV, split), aspect, uCutProgress);
      float mask = mix(1., smoothstep(-.032,.004,edge), split);
      acc = over(acc, panel, mask * max(seamless,smoothstep(0.0, ${TEAM_FADE_IN}, uCutProgress)) * (1. - uCutOut * uCutOut));
      acc = addc(acc, vec3(1.,.84,.52), split * (1.-uCutOut) * exp(-abs(edge)*70.));
    }
  } else if (uCutN == 2.0 || uCutN == 3.0) {
    float opacity = max(seamless, smoothstep(0.0, ${TEAM_FADE_IN}, uCutProgress)) * (1.0 - uCutOut * uCutOut);
    vec3 panel = uCutN == 3.0 ? trioCut(uv, aspect, uCutProgress) : duoCut(uv, aspect, uCutProgress);
    acc = over(acc, panel, opacity * (1.0 - cutHole));
  } else if (uCutN == 1.0) {
    acc = soloCut(acc,uv,aspect,uCutProgress);
  } else if (uCutN > 0.5) {
    float n = uCutN;
    bool wide = aspect >= 1.0;
    // along = 칸이 늘어선 방향, span = 그 방향의 화면 길이(짧은 변 = 1인 길이), q = 가로지르는 방향
    float along = wide ? uv.x : 1.0 - uv.y, q = wide ? uv.y : uv.x;
    float shift = CUT_SLANT * (wide ? 1.0 / aspect : aspect);
    float wob = (cutNoise(px / uDpr * 0.045) - 0.5) * 5.0 * uDpr / (wide ? uRes.x : uRes.y);
    // 양 끝 칸이 화면 가장자리까지 덮게 늘려 잡는다
    float lane = (along - shift * (q - 0.5) + wob) * n;
    float fi = clamp(floor(lane), 0.0, n - 1.0);
    int i = int(fi);
    float ap = appearOf(i);
    float e = 1.0 - pow(1.0 - ap, 3.0);
    float dir = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
    float slide = dir * (1.0 - e) * 1.05 - dir * uCutOut * uCutOut * 1.05;
    float qq = q - slide;
    if (ap > 0.0 && qq >= 0.0 && qq <= 1.0) {
      vec3 col = uCutCol[i];
      vec3 inkCol = vec3(0.06, 0.04, 0.06);
      float tw = 1.0 / n + shift;
      float local = (along - (fi + 0.5) / n) / tw + 0.5;
      vec2 lp = wide ? vec2(local, qq) : vec2(qq, 1.0 - local);      // 칸 안의 자리(0..1)
      vec2 cp = (lp - vec2(0.5, 0.58)) * (wide ? vec2(tw * aspect, 1.0) : vec2(aspect, tw));
      float cr = length(cp);
      // 바탕: 얼굴 뒤가 밝고 가장자리로 짙어지는 색, 모여드는 먹 쐐기, 아래쪽의 펜 빗금
      vec3 c = mix(mix(col, vec3(1.0, 0.95, 0.82), 0.5), col * 0.8, smoothstep(0.05, 0.5, cr));
      float wa = (atan(cp.y, cp.x) / 6.2831853 + 0.5) * 64.0, wc = floor(wa), beat = floor(uTime * 14.0);
      float from = 0.26 + 0.22 * hash(wc * 1.7 + beat);
      float wedge = step(abs(fract(wa) - 0.5), clamp((cr - from) * 1.3, 0.0, 0.4)) * step(0.3, hash(wc * 3.3 + beat * 1.9 + fi));
      c = mix(c, inkCol, wedge * 0.92);
      vec2 hp = px / uDpr;
      float hatch = abs(fract((hp.x * 0.8 + hp.y) / 11.0 + (cutNoise(hp * 0.02) - 0.5) * 0.9) - 0.5) * 2.0;
      c = mix(c, c * 0.35, step(hatch, 0.34 * smoothstep(0.5, 0.0, lp.y) * (0.5 + cutNoise(hp * 0.08))));
      // 얼굴: 깊이·색이 갈리는 곳에 먹선
      vec2 tuv = wide ? vec2((fi + clamp(lp.x, 0.0, 1.0)) / n, lp.y) : vec2(lp.x, (fi + clamp(lp.y, 0.0, 1.0)) / n);
      vec2 st = 1.0 / uRes * uDpr, sw = (vec2(cutNoise(hp * 0.06), cutNoise(hp * 0.06 + 40.0)) - 0.5) * st * 2.0;
      vec2 t0 = tuv + sw, el = st * (1.3 + 1.1 * cutNoise(hp * 0.02 + 9.0));
      vec4 face = texture2D(uCutTex, tuv);
      vec4 fa = texture2D(uCutTex, t0 + el), fb = texture2D(uCutTex, t0 - el), fc = texture2D(uCutTex, t0 + vec2(el.x, -el.y)), fd = texture2D(uCutTex, t0 + vec2(-el.x, el.y));
      float solid = max(max(max(fa.a, fb.a), max(fc.a, fd.a)), face.a);
      if (solid > 0.01) {
        float hole = min(min(fa.a, fb.a), min(fc.a, fd.a));
        float z = cutDist(t0), zl = cutDist(t0 - vec2(el.x, 0.0)), zr = cutDist(t0 + vec2(el.x, 0.0)), zd = cutDist(t0 - vec2(0.0, el.y)), zu = cutDist(t0 + vec2(0.0, el.y));
        float lap = (abs(1.0 / zl + 1.0 / zr - 2.0 / z) + abs(1.0 / zd + 1.0 / zu - 2.0 / z)) * z;
        float line = smoothstep(0.012, 0.04, lap);
        vec3 s1 = toSRGB(fa.rgb), s2 = toSRGB(fb.rgb), s3 = toSRGB(fc.rgb), s4 = toSRGB(fd.rgb);
        line = max(line, smoothstep(0.16, 0.36, max(distance(s1, s2), distance(s3, s4))) * 0.8);
        line = max(line, 1.0 - smoothstep(0.35, 0.65, hole));
        vec3 f = toSRGB(face.rgb);
        float y = dot(f, vec3(0.299, 0.587, 0.114));
        f = mix(vec3(y), f, 0.92);
        f = mix(f, f * f * (3.0 - 2.0 * f), 0.4);
        c = mix(c, f, step(0.5, face.a));
        c = mix(c, inkCol, line);
      }
      // 종이 결과 칸 테두리
      c *= vec3(1.02, 0.99, 0.93) * (0.95 + 0.09 * cutNoise(hp * 0.8));
      float gap = min(fract(lane), 1.0 - fract(lane)) / n * (wide ? uRes.x : uRes.y) / uDpr;
      bool outer = lane < 0.5 || lane > n - 0.5;
      if (!(outer && (lane <= 0.0 || lane >= n))) {
        float rim = (lane < 0.5 && fi < 0.5) || (lane > n - 0.5) ? 99.0 : gap;
        c = mix(c, inkCol, 1.0 - smoothstep(4.5, 6.5, rim));
      }
      float lip = min(qq, 1.0 - qq) * (wide ? uRes.y : uRes.x) / uDpr;
      if (abs(slide) > 0.001) c = mix(c, inkCol, 1.0 - smoothstep(5.0, 7.0, lip));
      acc = over(acc, c, 1.0);
    }
  }
  gl_FragColor = acc;
#ifdef EDIT_BOARD
  if (uPick) gl_FragColor = vec4(picked/8.,0.,0.,1.);
#endif
}`;

export class ScreenFx {
  readonly state: ScreenFxState = {
    focus: 0, speed: 0, dark: 0, flash: 0, pulse: 0, gather: 0, edge: 0,
    tint: new THREE.Color(1, 1, 1), flashColor: new THREE.Color(1, 1, 1),
    cutProgress: 0, cutClock: 0, cutPunch: new THREE.Vector3(1, 0, 0),
    cutClasses: new THREE.Vector4(),
    palmDepth: Array.from({ length: 4 }, () => new THREE.Vector2()),
    squadHands: Array.from({ length: 4 }, () => new THREE.Vector4()),
    squadLight: Array.from({ length: 4 }, () => new THREE.Color()),
    cutCount: 0, cutAppear: [0, 0, 0, 0], cutOut: 0,
    hug: 0, lead: -1, leadAspect: 1, leadGrow: 1, hugSpan: 1, front: new THREE.Vector3(0, 0, 1),
    sheet: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 1, 1)),
    blaze: [0xfff6b8, 0xffa024, 0xe5331a, 0x430d1c].map((h) => new THREE.Color().setRGB((h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255, THREE.LinearSRGBColorSpace)),
    cutColors: [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()],
    keep: 0, keepRect: new THREE.Vector4(0.25, 0.3, 0.25, 0.35),
  };
  readonly frames = Array.from({length: 4}, () => new THREE.Vector4(0,0,1,0));
  private readonly squad = squadLayout();
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly size = new THREE.Vector2();
  private time = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer, scene: THREE.Scene, cut: THREE.WebGLRenderTarget, editor = false) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      defines: editor ? { EDIT_BOARD: 1 } : {},
      uniforms: {
        uRes: { value: new THREE.Vector2(1280, 720) }, uTime: { value: 0 },
        uFocus: { value: 0 }, uGather: { value: 0 }, uEdge: { value: 0 }, uDpr: { value: 1 }, uSpeed: { value: 0 }, uDark: { value: 0 }, uFlash: { value: 0 }, uPulse: { value: 0 },
        uTint: { value: new THREE.Vector3() }, uFlashColor: { value: new THREE.Vector3() },
        uGrade: { value: new THREE.Vector3(0.05, 0.02, 0.1) },
        uCutClasses: { value: this.state.cutClasses },
        uPalmDepth: { value: this.state.palmDepth },
        uSquadHands: { value: this.state.squadHands }, uSquadLight: { value: this.state.squadLight },
        uCutProgress: { value: 0 }, uCutClock: { value: 0 }, uCutPunch: { value: this.state.cutPunch }, uFrame: { value: this.frames }, uPick: { value: false },
        uHug: { value: 0 }, uLead: { value: -1 }, uLeadAspect: { value: 1 }, uLeadGrow: { value: 1 }, uHugSpan: { value: 1 }, uFront: { value: this.state.front }, uSheet: { value: this.state.sheet }, uBlaze: { value: this.state.blaze },
        uCell: { value: this.squad.cell }, uGate: { value: this.squad.gate }, uBeat: { value: this.squad.beat }, uJoint: { value: this.squad.joint }, uDrive: { value: this.squad.drive },
        uCutN: { value: 0 }, uCutOut: { value: 0 }, uCutAppear: { value: new THREE.Vector4() },
        uCutCol: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },
        uCutTex: { value: cut.texture }, uCutDepth: { value: cut.depthTexture },
        uKeep: { value: 0 }, uKeepRect: { value: new THREE.Vector4(0.25, 0.3, 0.25, 0.35) },
      },
      transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true,
      blending: THREE.NormalBlending, fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10000;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  // 편집기에서만 손가락 아래의 불투명한 배우를 읽는다. 조합에 따라 겹치는 순서도 그대로 따른다.
  pick(camera: THREE.Camera, x: number, y: number): number {
    const r = this.renderer, pixel = new Uint8Array(4), gl = r.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    this.mat.uniforms.uPick.value = true;
    try {
      r.render(this.mesh,camera);
      gl.readPixels(Math.min(w-1,Math.floor(x*w)),Math.min(h-1,Math.floor((1-y)*h)),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      return Math.round(pixel[0]*8/255)-1;
    } finally {
      this.mat.uniforms.uPick.value = false;
      r.render(this.mesh,camera);
    }
  }

  /** 셰이더를 미리 컴파일해 처음 켤 때 멈칫하지 않게 한다. */
  warmUp(camera: THREE.Camera, scene: THREE.Scene): void {
    this.mesh.visible = true;
    this.renderer.compile(scene, camera);
    this.mesh.visible = false;
  }

  /** 상태를 셰이더로 옮긴다(렌더 직전, 프레임마다). */
  apply(dt: number): void {
    const s = this.state;
    this.time += dt;
    const on = s.edge > 0.001 || s.gather > 0.001 || s.focus > 0.001 || s.speed > 0.001 || s.dark > 0.001 || s.flash > 0.001 || s.pulse > 0.001 || s.cutCount > 0;
    this.mesh.visible = on;
    if (!on) return;
    const u = this.mat.uniforms;
    this.renderer.getDrawingBufferSize(this.size);
    (u.uRes.value as THREE.Vector2).copy(this.size);
    u.uTime.value = this.time % 1000;
    u.uFocus.value = s.focus; u.uGather.value = s.gather; u.uEdge.value = s.edge;
    u.uDpr.value = this.renderer.getPixelRatio(); u.uSpeed.value = s.speed; u.uDark.value = s.dark;
    u.uFlash.value = Math.min(1, s.flash); u.uPulse.value = s.pulse;
    (u.uTint.value as THREE.Vector3).set(s.tint.r, s.tint.g, s.tint.b);
    (u.uFlashColor.value as THREE.Vector3).set(s.flashColor.r, s.flashColor.g, s.flashColor.b);
    u.uKeep.value = s.keep;
    (u.uKeepRect.value as THREE.Vector4).copy(s.keepRect);
    u.uCutProgress.value = s.cutProgress;
    u.uCutClock.value = s.cutClock;
    u.uCutN.value = s.cutCount;
    u.uHug.value = s.hug; u.uLead.value = s.lead; u.uLeadAspect.value = s.leadAspect; u.uLeadGrow.value = s.leadGrow; u.uHugSpan.value = s.hugSpan;
    u.uCutOut.value = s.cutOut;
    if (s.cutCount === 2) duoFront(s.cutProgress, this.size.x, this.size.y, s.squadHands[0].x, s.hug, this.frames[0], s.front);
    if (s.cutCount === 4) layoutSquad(s.cutProgress, s.lead, s.hug, this.size.x / this.size.y, s.cutAppear.every((v) => v > .5), this.squad);
    (u.uCutAppear.value as THREE.Vector4).set(s.cutAppear[0], s.cutAppear[1], s.cutAppear[2], s.cutAppear[3]);
    const cols = u.uCutCol.value as THREE.Vector3[];
    for (let i = 0; i < MAX_CUT_SLIVERS; i++) cols[i].set(s.cutColors[i].r, s.cutColors[i].g, s.cutColors[i].b);
  }
}

/** '#rrggbb' → 0..1 sRGB 값 그대로(색 관리 변환 없이: 덧그림 셰이더는 sRGB로 바로 쓴다). */
export function srgbColor(hex: string, out: THREE.Color): THREE.Color {
  const v = parseInt(hex.replace('#', ''), 16) || 0;
  return out.setRGB(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255, THREE.LinearSRGBColorSpace);
}
