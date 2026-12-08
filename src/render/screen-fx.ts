// 화면 덧그림 한 장: 화면 전체를 덮는 사각형 하나(셰이더)로 집중선·속도선·하늘 어둡게(색 보정)·번쩍임·가장자리 맥동,
// 그리고 발사 컷인 패널(비스듬한 만화 칸, 망점·속도선 바탕, 굵은 먹선 테두리, 실제 배우 얼굴)을 그린다.
// 장면 맨 마지막에 그려지고 깊이를 보지 않는다. HTML이 아니라 캔버스 안이므로 포인터 입력을 가로채지 않는다.
// 모든 층이 0이면 사각형을 숨겨 비용이 없다.
import * as THREE from 'three';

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
  cutCount: number; cutAppear: number[]; cutColors: THREE.Color[]; cutOut: number;
  /** 용사 자리 비우기: 숄더뷰의 파티가 선 화면 영역(uv 가운데 x·y, 반지름 x·y)에서 가장자리 빛·집중선·빛줄기를 이만큼(0..1) 걷어 낸다 */
  keep: number; keepRect: THREE.Vector4;
}

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const FRAG = /* glsl */ `
varying vec2 vUv;
uniform vec2 uRes;
uniform float uTime, uFocus, uSpeed, uDark, uFlash, uPulse, uGather, uEdge, uDpr, uCutN, uCutOut;
uniform vec3 uTint, uFlashColor, uGrade;
uniform vec4 uCutAppear, uKeepRect;
uniform float uKeep;
uniform vec3 uCutCol[4];
uniform sampler2D uCutTex;

float hash(float n) { return fract(sin(n) * 43758.5453123); }
// 미리 곱한 알파로 쌓는다
vec4 over(vec4 d, vec3 c, float a) { a = clamp(a, 0.0, 1.0); return vec4(c * a + d.rgb * (1.0 - a), a + d.a * (1.0 - a)); }
vec4 addc(vec4 d, vec3 c, float a) { return vec4(d.rgb + c * max(a, 0.0), d.a); }
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float appearOf(int i) { return i == 0 ? uCutAppear.x : i == 1 ? uCutAppear.y : i == 2 ? uCutAppear.z : uCutAppear.w; }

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
    acc = addc(acc, uTint, g * (0.2 + 0.45 * uEdge));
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

  // 속도선: 가운데에서 바깥으로 흘러가는 흰 줄
  if (uSpeed > 0.0) {
    float a = ang * 110.0;
    float cell = floor(a);
    float rnd = hash(cell * 2.31);
    float ph = fract(r * 1.4 - uTime * (1.8 + 2.4 * rnd) + hash(cell * 9.13));
    float dash = smoothstep(0.0, 0.04, ph) * (1.0 - smoothstep(0.2, 0.5, ph));
    float w = 0.06 + 0.16 * hash(cell * 4.71);
    float on = step(1.0 - uSpeed * 0.8, hash(cell * 7.77));
    float line = on * step(abs(fract(a) - 0.5), w) * dash * smoothstep(0.22, 0.7, r);
    acc = addc(acc, vec3(1.0), line * (0.35 + 0.5 * uSpeed));
    acc = over(acc, vec3(0.0), uSpeed * 0.18 * smoothstep(0.7, 1.2, r));
  }

  if (uFlash > 0.0) acc = over(acc, uFlashColor, uFlash);

  // 발사 컷인: 비스듬한 칸 n개를 위에서부터 쌓는다(조각마다 번갈아 왼쪽·오른쪽에서 베듯 들어온다)
  if (uCutN > 0.5) {
    float n = uCutN;
    float total = n < 1.5 ? 0.42 : min(0.66, 0.16 * n + 0.1);
    float bandH = total / n;
    float slope = -0.14;
    float ink = 7.0 * uDpr / uRes.y;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= n) break;
      float ap = appearOf(i);
      if (ap <= 0.0) continue;
      float e = 1.0 - pow(1.0 - ap, 3.0);
      float dir = mod(float(i), 2.0) < 0.5 ? 1.0 : -1.0;
      float xs = dir > 0.0 ? uv.x : 1.0 - uv.x;
      if (xs > e * 1.3 - 0.05) continue;          // 베는 칼끝이 아직 닿지 않은 곳
      float open = mix(0.12, 1.0, e) * (1.0 - uCutOut);
      float yc = 0.47 + total * 0.5 - bandH * (float(i) + 0.5) + slope * (uv.x - 0.5);
      float hh = bandH * 0.5 * open - ink * 0.5;
      float dy = uv.y - yc;
      if (abs(dy) > hh + ink) continue;
      if (abs(dy) > hh) { acc = over(acc, vec3(0.03, 0.02, 0.04), 1.0); continue; }
      vec3 col = uCutCol[i];
      float vfull = 0.5 + dy / bandH;
      // 망점(45° 격자, 들어온 쪽이 굵다)
      vec2 g = mat2(0.7071, -0.7071, 0.7071, 0.7071) * px / (8.0 * uDpr);
      float dotR = 0.16 + 0.34 * clamp(1.0 - xs * 1.1, 0.0, 1.0);
      float dotm = step(length(fract(g) - 0.5), dotR);
      vec3 bg = mix(col * 1.1 + 0.12, col * 0.42, dotm);
      // 칸 안의 가로 속도선
      float row = floor(vfull * 46.0) + float(i) * 13.0;
      float streak = step(0.78, hash(row)) * step(0.55, fract(uv.x * (1.5 + hash(row + 1.0)) * dir - uTime * 5.0 + hash(row + 2.0)));
      bg = mix(bg, vec3(1.0), streak * 0.6);
      // 얼굴: 들어오며 조금 미끄러진다
      float u = uv.x - dir * (1.0 - e) * 0.18;
      vec4 face = texture2D(uCutTex, vec2(u, (float(i) + clamp(vfull, 0.0, 1.0)) / 4.0));
      vec3 c = mix(bg, toSRGB(face.rgb) * 1.08, step(0.5, face.a));
      // 안쪽 흰 테
      c = mix(c, vec3(1.0), smoothstep(hh - 4.0 * uDpr / uRes.y, hh - 1.0 * uDpr / uRes.y, abs(dy)));
      acc = over(acc, c, 1.0);
    }
  }
  gl_FragColor = acc;
}`;

export class ScreenFx {
  readonly state: ScreenFxState = {
    focus: 0, speed: 0, dark: 0, flash: 0, pulse: 0, gather: 0, edge: 0,
    tint: new THREE.Color(1, 1, 1), flashColor: new THREE.Color(1, 1, 1),
    cutCount: 0, cutAppear: [0, 0, 0, 0], cutOut: 0,
    cutColors: [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()],
    keep: 0, keepRect: new THREE.Vector4(0.25, 0.3, 0.25, 0.35),
  };
  private readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly size = new THREE.Vector2();
  private time = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer, scene: THREE.Scene, cutTexture: THREE.Texture) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        uRes: { value: new THREE.Vector2(1280, 720) }, uTime: { value: 0 },
        uFocus: { value: 0 }, uGather: { value: 0 }, uEdge: { value: 0 }, uDpr: { value: 1 }, uSpeed: { value: 0 }, uDark: { value: 0 }, uFlash: { value: 0 }, uPulse: { value: 0 },
        uTint: { value: new THREE.Vector3() }, uFlashColor: { value: new THREE.Vector3() },
        uGrade: { value: new THREE.Vector3(0.05, 0.02, 0.1) },
        uCutN: { value: 0 }, uCutOut: { value: 0 }, uCutAppear: { value: new THREE.Vector4() },
        uCutCol: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },
        uCutTex: { value: cutTexture },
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
    u.uCutN.value = s.cutCount;
    u.uCutOut.value = s.cutOut;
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
