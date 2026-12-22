// 합동기에서 맨손으로 다루는 기. 2인: 두 사람이 모은 기가 앞사람의 손바닥에서 렌즈를 스쳐 지나가다 화면을 삼키는 에네르기파.
// 3인: 두 동료의 손에서 주인공의 무기로 흘러드는 빛줄기.
// 실제 기술(sim)과는 상관없는 화면용이다. 자리는 모두 발사 기준점에서 잰 화면 좌표(m)다.
import * as THREE from 'three';
import type { Stage } from './scene';
import { FRAG_TAIL, VERT_TAIL, type FxColors } from './toon-fx';
import { makeRays, paint, part, type Part } from './union-fx';

/** 손에 쥔 기: 흰 심에 색 테를 두른 공. 반지름 1. */
function makeBall(): Part {
  return part(new THREE.IcosahedronGeometry(1, 5), { uSeed: { value: 0 } }, /* glsl */ `
uniform float uSeed, uTime;
void main() {
  vec3 d = normalize(position);
  vec3 q = d*(.94+.14*n3(d*3.+vec3(0.,-uTime*7.,uSeed)));
${VERT_TAIL}`, /* glsl */ `
uniform float uSeed;
void main() {
  float f = abs(dot(normalize(vN),normalize(vV)));
  float n = n3(vP*3.4+vec3(uSeed,-uTime*8.,uTime*3.));
  float e = f+.26*(n-.5);
  vec3 col = e > .55 ? uHot : e > .36 ? uWarm : e > .2 ? uDeep : uInk;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}

/** 기를 감싸고 도는 굵은 붓획. 공보다 조금 큰 껍질에서 획만 남긴다. */
function makeWisps(): Part {
  return part(new THREE.IcosahedronGeometry(1, 5), { uSeed: { value: 0 } }, /* glsl */ `
uniform float uSeed, uTime;
void main() {
  vec3 q = normalize(position);
${VERT_TAIL}`, /* glsl */ `
uniform float uSeed;
void main() {
  vec3 d = normalize(vP);
  float best = 0.;
  // 서로 다른 축으로 도는 세 획: 머리는 굵고 꼬리는 가늘게 끊긴다
  for (int i = 0; i < 3; i++) {
    float s = float(i)*2.1+uSeed, c1 = cos(s), s1 = sin(s);
    vec3 e = vec3(d.x*c1-d.y*s1,d.x*s1+d.y*c1,d.z);
    float ph = fract(atan(e.z,e.x)/6.2831853+uTime*(1.7+.4*float(i))+.31*float(i));
    float w = .3*smoothstep(0.,.1,ph)*(1.-smoothstep(.12,.6,ph));
    best = max(best,1.-abs(e.y-.18*sin(ph*9.))/max(w,.001));
  }
  if (best <= 0.) discard;
  gl_FragColor = vec4(best > .55 ? uHot : best > .24 ? uWarm : uInk,1.);
  ${FRAG_TAIL}`);
}

/** 빛줄기: 앞은 +z, 길이와 반지름 1. 가운데는 희고, 달리는 붓결과 두 사람의 색이 휘감으며 테두리에 먹이 선다. */
function makeBeam(): Part {
  return part(new THREE.CylinderGeometry(1, 1, 1, 48, 40, true).rotateX(Math.PI / 2).translate(0, 0, .5), {
    uSeed: { value: 0 }, uLong: { value: 1 }, uTwin: { value: new THREE.Color() },
  }, /* glsl */ `
uniform float uSeed, uLong, uTime;
void main() {
  float z = position.z, m = z*uLong;
  // 손바닥에서 터져 나오며 벌어지고, 굵기가 앞으로 밀려 나가며 울컥거린다
  float girth = mix(.42,1.,smoothstep(0.,.3,m))*(1.+.1*sin(m*9.-uTime*52.)+.16*(n3(vec3(position.xy*2.,m*3.-uTime*17.)+uSeed)-.5));
  // 앞머리는 둥글다
  girth *= sqrt(max(0.,1.-pow(max(0.,z-.86)/.14,2.)));
  vec3 q = vec3(position.xy*girth,z);
${VERT_TAIL}`, /* glsl */ `
uniform float uSeed, uLong;
uniform vec3 uTwin;
void main() {
  float a = atan(vP.y,vP.x), m = vP.z*uLong;
  float f = abs(dot(normalize(vN),normalize(vV)));
  float n = n3(vec3(cos(a)*3.,sin(a)*3.,m*1.3-uTime*15.)+uSeed), fine = n3(vec3(cos(a)*9.,sin(a)*9.,m*1.7-uTime*24.)+uSeed);
  float e = f+.62*(n-.5)+.5*(fine-.5);
  vec3 col = e > .5 ? uHot : e > .32 ? uWarm : e > .15 ? uDeep : uInk;
  // 동료의 기가 나선으로 감긴다
  float twist = fract(a/6.2831853*2.+m*1.05-uTime*4.6), w = .2+.12*n, k = abs(twist-.5);
  if (k < w) col = k < w*.3 ? uHot : k < w*.68 ? uTwin : uInk;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);

export class KiBeam {
  private readonly group = new THREE.Group();
  private readonly balls = [makeBall(), makeBall()];
  private readonly wisps = [makeWisps(), makeWisps()];
  private readonly rays = makeRays();
  private readonly beam = makeBeam();
  /** 동료의 두 손에서 주인공에게 흘러드는 기 */
  private readonly feeds = [makeBeam(), makeBeam()];
  private readonly dir = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly lift = new THREE.Vector3();
  private readonly front = new THREE.Vector3(0, 0, 1);
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor(stage: Stage) {
    this.wisps[1].u.uSeed.value = this.balls[1].u.uSeed.value = 3.7;
    this.group.add(this.rays.mesh, this.beam.mesh, ...this.feeds.map((f) => f.mesh), ...this.balls.map((b) => b.mesh), ...this.wisps.map((w) => w.mesh));
    this.hide();
    stage.origin.add(this.group);
  }

  /** (wx, wy)에서 쏜다. colors: 조합의 빛, own: 기를 쥔 두 사람(hold·link의 번호)의 대표색. */
  begin(wx: number, wy: number, colors: FxColors, own: readonly [number, number]): void {
    this.group.position.set(wx, 0, -wy);
    paint(this.beam.u, colors); paint(this.rays.u, colors);
    const c = new THREE.Color(), white = new THREE.Color(0xffffff), black = new THREE.Color(0x0b0716);
    const shade = own.map((hex): FxColors => ({
      hot: 0xfffdf2, warm: c.setHex(hex).lerp(white, .42).getHex(), deep: hex, ink: c.setHex(hex).lerp(black, .8).getHex(),
    }));
    shade.forEach((s, i) => { for (const p of [this.balls[i], this.wisps[i], this.feeds[i]]) paint(p.u, s); (this.feeds[i].u.uTwin.value as THREE.Color).setHex(own[i]); });
    (this.beam.u.uTwin.value as THREE.Color).setHex(own[1]);
    this.beam.u.uSeed.value = Math.random() * 20;
  }

  /** i번째 사람의 손에 기를 쥐인다. size: 반지름(m), t: 흐른 초. */
  hold(i: 0 | 1, at: THREE.Vector3, size: number, t: number): void {
    const b = this.balls[i].mesh, w = this.wisps[i].mesh, on = size > .004;
    b.visible = w.visible = on;
    if (!on) return;
    b.position.copy(at); w.position.copy(at);
    b.scale.setScalar(size * (1 + .06 * Math.sin(t * 61 + i)));
    w.scale.setScalar(size * 1.55);
    w.rotation.set(t * 3 + i, t * 5, i);
  }

  /** 기 뒤에서 번쩍이는 별빛. open: 벌어진 정도 0..1. */
  flare(at: THREE.Vector3, size: number, open: number): void {
    const r = this.rays.mesh;
    r.visible = size > 0;
    r.position.copy(at); r.scale.setScalar(size);
    this.rays.u.uAge.value = open;
  }

  /** i번째 사람의 기가 from에서 to로 흘러든다. k: 이어진 몫 0..1. */
  link(i: 0 | 1, from: THREE.Vector3, to: THREE.Vector3, k: number, width: number): void {
    this.stretch(this.feeds[i], from, this.dir.copy(to).sub(from), k * 1.05, width);
  }

  /**
   * 빛줄기를 쏜다. since: 내지른 뒤 흐른 초, cover: 렌즈를 다 삼키는 때(초), eye·look: 카메라의 자리와 바라보는 점.
   * 처음에는 렌즈 왼쪽 아래를 스쳐 지나가 내지른 얼굴이 보이고, 굵어지며 화면을 삼킨다.
   */
  fire(palm: THREE.Vector3, since: number, cover: number, eye: THREE.Vector3, look: THREE.Vector3): void {
    this.axis.copy(look).sub(eye).normalize();
    this.side.crossVectors(this.axis, this.up).normalize();
    this.lift.crossVectors(this.side, this.axis);
    const swell = clamp01((since - cover * .42) / (cover * .58)) ** 2;
    const aside = 1 - .75 * swell;
    this.dir.copy(eye).addScaledVector(this.side, -.24 * aside).addScaledVector(this.lift, -.42 * aside).sub(palm);
    this.stretch(this.beam, palm, this.dir, 1.6 * clamp01(since / .075), .1 + .07 * clamp01(since / .06) + .75 * swell);
  }

  private stretch(p: Part, from: THREE.Vector3, to: THREE.Vector3, k: number, width: number): void {
    const length = to.length() * k, m = p.mesh;
    m.visible = length > .02 && width > 0;
    if (!m.visible) return;
    m.position.copy(from);
    m.quaternion.setFromUnitVectors(this.front, this.axis2.copy(to).normalize());
    m.scale.set(width, width, length);
    p.u.uLong.value = length;
  }
  private readonly axis2 = new THREE.Vector3();

  hide(): void { for (const o of this.group.children) o.visible = false; }
}
