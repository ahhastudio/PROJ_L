// 발사 장면에서 카메라를 덮치는 것: 궁수의 화살과 마법사·성직자의 빛덩이. 실제 기술(sim)과는 상관없는 화면용이다.
// 자리는 모두 발사 기준점에서 잰 화면 좌표(m)다.
import * as THREE from 'three';
import { ARROW_HIT } from '../union-cinema';
import { makeBall, makeGlow } from './ki-beam';
import type { Stage } from './scene';
import { FRAG_HEAD, FRAG_TAIL, VERT_HEAD, VERT_TAIL, type FxColors } from './toon-fx';
import { paint, part, type Part } from './union-fx';

export type LensMissile = 'arrow' | 'orb';
/** 화살의 길이(m, 촉 끝이 원점이고 꼬리는 -z). */
const ARROW = 1.15;

/** 화살의 색: 밝은 심·바탕·짙은 색·먹은 조합색을 따르고, 나머지는 나무와 깃의 제 색이다. */
type Tone = keyof FxColors | number;

/** 네 갈래 날과 가운데 심이 선 화살촉, 대, 깃. 앞은 +z. 정면에서는 네 모 별로, 비껴 보면 깎인 날로 보인다. */
function makeArrow(): { mesh: THREE.Mesh; dye: (p: FxColors) => void } {
  const at: number[] = [], tones: Tone[] = [];
  const tri = (tone: Tone, ...v: number[]): void => { at.push(...v); tones.push(tone); };
  const back = -.38, barb = -.54;
  const fins = [[1, 0, .18, 'warm'], [0, 1, .13, 'hot'], [-1, 0, .18, 'deep'], [0, -1, .13, 'deep']] as const;
  for (const [ex, ey, w, tone] of fins) {
    const on = (k: number, z: number): [number, number, number] => [ex * k, ey * k, z];
    // 벼린 날은 희고, 안쪽 면은 갈래마다 밝기가 다르다
    tri('hot', 0, 0, 0, ...on(w, back), ...on(w * .7, back));
    tri(tone, 0, 0, 0, ...on(w * .7, back), 0, 0, back);
    tri(tone === 'deep' ? 'ink' : 'deep', ...on(w, back), ...on(w * .86, barb), ...on(.03, back));
    // 촉을 두르는 굵은 먹선
    tri('ink', 0, 0, .05, ...on(w + .018, back - .005), ...on(w, back)); tri('ink', 0, 0, .05, ...on(w, back), 0, 0, 0);
    tri('ink', ...on(w + .018, back - .005), ...on(w * .86 + .012, barb - .05), ...on(w * .86, barb)); tri('ink', ...on(w + .018, back - .005), ...on(w * .86, barb), ...on(w, back));
  }
  // 날 사이에서 솟은 네 모 심
  const c0 = .05, core = [[c0, c0, 'hot'], [-c0, c0, 'warm'], [-c0, -c0, 'ink'], [c0, -c0, 'deep']] as const;
  core.forEach(([x, y, tone], i) => { const [x1, y1] = core[(i + 1) % 4]; tri(tone, 0, 0, -.03, x, y, back, x1, y1, back); });
  const N = 6, r = .042;
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2, b = (i + 1) / N * Math.PI * 2, wood = i % 2 ? 0xd99a55 : 0x7d4720;
    const [x0, y0, x1, y1] = [Math.cos(a) * r, Math.sin(a) * r, Math.cos(b) * r, Math.sin(b) * r];
    tri(wood, x0, y0, back, x1, y1, back, x1, y1, -ARROW); tri(wood, x0, y0, back, x1, y1, -ARROW, x0, y0, -ARROW);
  }
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2 + .5, x = Math.cos(a) * .14, y = Math.sin(a) * .14, tone: Tone = i ? 'warm' : 0xffffff;
    tri(tone, 0, 0, -ARROW + .38, x, y, -ARROW + .18, 0, 0, -ARROW); tri(tone, x, y, -ARROW + .18, x, y, -ARROW - .08, 0, 0, -ARROW);
  }
  const geo = new THREE.BufferGeometry(), color = new THREE.Float32BufferAttribute(new Float32Array(at.length), 3), c = new THREE.Color();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geo.setAttribute('color', color);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
  mesh.frustumCulled = false;
  const dye = (p: FxColors): void => {
    tones.forEach((t, i) => { c.setHex(typeof t === 'number' ? t : p[t]); for (let k = 0; k < 3; k++) color.setXYZ(i * 3 + k, c.r, c.g, c.b); });
    color.needsUpdate = true;
  };
  return { mesh, dye };
}

/** 화살을 휘감아 도는 바람. 촉에서 좁고 뒤로 갈수록 벌어진다. */
function makeSheath(): Part {
  return part(new THREE.CylinderGeometry(1, 1, 1, 28, 18, true).rotateX(Math.PI / 2).translate(0, 0, -.5), { uSeed: { value: 0 }, uTime: { value: 0 } }, /* glsl */ `
uniform float uSeed, uTime;
void main() {
  float back = -position.z, wide = .1+.3*pow(back,.7);
  vec3 q = vec3(position.xy*wide*(1.+.25*n3(vec3(position.xy*2.,back*4.-uTime*9.)+uSeed)),position.z*1.7-.34);
${VERT_TAIL}`, /* glsl */ `
uniform float uSeed;
void main() {
  float back = -vP.z, a = atan(vP.y,vP.x)/6.2831853;
  float n = n3(vec3(vP.xy*2.4,back*3.-uTime*11.)+uSeed);
  float twist = fract(a*3.+back*1.9-uTime*3.6+n*.35);
  float w = (.36-.3*back)*(.7+.6*n), k = abs(twist-.5)*2.;
  if (k > w || back > .96) discard;
  float in1 = 1.-k/w;
  vec3 col = in1 > .6 ? uHot : in1 > .3 ? uWarm : in1 > .12 ? uDeep : uInk;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}

export class LensShot {
  private readonly group = new THREE.Group();
  private readonly arrow = new THREE.Group();
  private readonly bolt = makeArrow();
  private readonly sheath = makeSheath();
  private readonly orb = makeBall();
  private readonly halo = makeGlow();
  /** 화살촉에 실린 기. 촉 뒤에서 번져 촉을 또렷하게 띄운다 */
  private readonly glow = makeGlow(0);
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly side = new THREE.Vector3();
  private readonly lift = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly turn = new THREE.Matrix4();
  private kind: LensMissile | null = null;

  constructor(stage: Stage) {
    this.arrow.add(this.bolt.mesh, this.sheath.mesh);
    // 빛덩이는 내민 지팡이보다 앞에 그린다
    this.orb.mesh.renderOrder = 5; this.halo.mesh.renderOrder = 6;
    (this.orb.mesh.material as THREE.Material).depthFunc = THREE.AlwaysDepth;
    this.group.add(this.arrow, this.orb.mesh, this.halo.mesh, this.glow.mesh);
    this.hide();
    stage.origin.add(this.group);
  }

  /** (wx, wy)에서 쏜다. from: 무기 끝. */
  fire(kind: LensMissile, wx: number, wy: number, from: THREE.Vector3, colors: FxColors): void {
    this.kind = kind;
    this.group.position.set(wx, 0, -wy);
    this.from.copy(from);
    this.bolt.dye(colors); paint(this.sheath.u, colors); for (const p of [this.orb, this.halo, this.glow]) paint(p.u, colors);
    this.sheath.u.uSeed.value = this.orb.u.uSeed.value = this.halo.u.uSeed.value = Math.random() * 20;
  }

  /** 빛덩이는 부푸는 동안 움직이는 무기 끝을 따라간다. */
  follow(from: THREE.Vector3): void { if (this.kind === 'orb') this.from.copy(from); }

  /** travel: 무기에서 렌즈까지 온 몫 0..1, t: 날아오는 시간의 진행 0..1, eye·look: 카메라의 자리와 바라보는 점, slope: 세로 화각 절반의 기울기, aspect: 화면 비율. */
  fly(travel: number, t: number, eye: THREE.Vector3, look: THREE.Vector3, slope: number, aspect: number): void {
    if (!this.kind) return;
    const arrow = this.kind === 'arrow';
    this.arrow.visible = this.glow.mesh.visible = arrow; this.orb.mesh.visible = this.halo.mesh.visible = !arrow;
    // 빛덩이는 렌즈 한가운데로, 화살은 살짝 비껴 파고든다(정면으로 겨누면 화살대가 촉 뒤에 숨는다)
    this.to.copy(look).sub(eye).normalize();
    this.axis.copy(this.to);
    this.side.crossVectors(this.axis, this.up).normalize();
    this.lift.crossVectors(this.side, this.axis);
    if (arrow) {
      this.to.addScaledVector(this.side, ARROW_HIT.x * 2 * slope).addScaledVector(this.lift, ARROW_HIT.y * 2 * slope);
    }
    this.to.multiplyScalar(arrow ? .2 : .5).add(eye);
    this.dir.copy(this.to).sub(this.from).normalize();
    const body = arrow ? this.arrow : this.orb.mesh;
    if (!arrow) {
      // 무기 끝은 화면 밖이나 렌즈 코앞일 수 있다: 그쪽 가장자리, 용사 곁의 거리에서 부풀게 한다
      const v = this.from.sub(eye), z = v.dot(this.axis), far = Math.max(1.7, z), per = Math.max(.2, z) * slope, clamp = THREE.MathUtils.clamp;
      const x = clamp(v.dot(this.side) / per, -Math.min(.62, aspect * .45), Math.min(.62, aspect * .45)), y = clamp(v.dot(this.lift) / per, -.3, .2);
      this.from.copy(eye).addScaledVector(this.axis, far).addScaledVector(this.side, x * far * slope).addScaledVector(this.lift, y * far * slope);
    }
    body.position.copy(this.from).lerp(this.to, travel);
    if (arrow) {
      // 나사처럼 돌며 온다. 활에서는 작고, 렌즈 앞에서는 화면을 덮을 만큼 크다
      this.lift.copy(eye).sub(body.position).normalize();
      this.lift.addScaledVector(this.dir, -this.dir.dot(this.lift)).normalize();
      this.side.crossVectors(this.lift, this.dir);
      body.quaternion.setFromRotationMatrix(this.turn.makeBasis(this.side, this.lift, this.dir));
      body.rotateZ(11 * (1 - t) ** 1.3 + .5);
      const size = .5 + 1.8 * t;
      body.scale.set(size, size, .55 + .75 * t);
      this.glow.mesh.position.copy(body.position).addScaledVector(this.dir, -.5 * size);
      this.glow.mesh.scale.setScalar(.16 * size);
      this.glow.u.uPower.value = .9;
    } else {
      // 천천히 부풀다가 화면을 덮친다. 가까워지면 빛살이 화면을 긋지 않게 둘레의 빛을 거둔다
      body.scale.setScalar(.08 + .26 * THREE.MathUtils.smoothstep(t, 0, .7) + .75 * travel ** 1.4);
      this.halo.u.uPower.value = .9 * (1 - THREE.MathUtils.smoothstep(travel, .15, .6));
      this.halo.mesh.position.copy(body.position);
      this.halo.mesh.scale.copy(body.scale);
    }
    this.sheath.u.uTime.value = t;
  }

  hide(): void { this.kind = null; for (const o of [this.arrow, this.orb.mesh, this.halo.mesh, this.glow.mesh]) o.visible = false; }
}
