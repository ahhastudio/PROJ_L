// 발사 장면에서 카메라를 덮치는 것: 궁수의 화살과 마법사·성직자의 빛덩이. 실제 기술(sim)과는 상관없는 화면용이다.
// 자리는 모두 발사 기준점에서 잰 화면 좌표(m)다.
import * as THREE from 'three';
import { ARROW_HIT } from '../union-cinema';
import type { Stage } from './scene';
import { FRAG_HEAD, FRAG_TAIL, VERT_HEAD, VERT_TAIL, type FxColors } from './toon-fx';
import { paint, part, type Part } from './union-fx';

export type LensMissile = 'arrow' | 'orb';
/** 화살의 길이(m, 촉 끝이 원점이고 꼬리는 -z). */
const ARROW = 1.05;

/** 화살의 색: 밝은 심·바탕·짙은 색·먹은 조합색을 따르고, 나머지는 나무와 깃의 제 색이다. */
type Tone = keyof FxColors | number;

/** 두 톤으로 깎인 네 모 화살촉과 대, 깃. 앞은 +z. */
function makeArrow(): { mesh: THREE.Mesh; dye: (p: FxColors) => void } {
  const at: number[] = [], tones: Tone[] = [];
  const tri = (tone: Tone, ...v: number[]): void => { at.push(...v); tones.push(tone); };
  const w = .17, thin = .07, back = -.38, barb = -.52;
  for (const s of [-1, 1]) for (const u of [-1, 1]) {
    // 날은 가운데 등뼈에서 두 색으로 꺾인다
    const lit = s * u > 0;
    tri(lit ? 'hot' : 'deep', 0, 0, 0, s * w, 0, back + .05, 0, u * thin, back);
    tri(lit ? 'warm' : 'ink', s * w, 0, back + .05, s * w * .72, 0, barb, 0, u * thin, back);
    tri('ink', s * w * .72, 0, barb, 0, 0, back + .03, 0, u * thin, back);
  }
  // 촉을 두르는 굵은 먹선: 가운데 면에 놓인 조금 더 큰 실루엣
  for (const s of [-1, 1]) {
    tri('ink', 0, 0, .05, s * (w + .035), 0, back + .035, 0, 0, back); tri('ink', s * (w + .035), 0, back + .035, s * w * .8, 0, barb - .05, 0, 0, back);
  }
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

/** 앞으로 달려드는 빛덩이: 가운데 흰 심에서 붓결이 뒤로 흐르고, 테두리는 혀처럼 갈라진다. 반지름 1. */
function makeOrb(): Part {
  return part(new THREE.IcosahedronGeometry(1, 6), { uSeed: { value: 0 }, uTime: { value: 0 } }, /* glsl */ `
uniform float uSeed, uTime;
varying vec3 vOut;
void main() {
  vec3 d = normalize(position);
  float lick = n3(vec3(d*2.7)+vec3(0.,0.,uTime*5.)+uSeed), fine = n3(d*7.+vec3(0.,0.,uTime*9.)+uSeed);
  // 옆구리는 뒤로 끌리며 불꽃 혀가 된다
  float side = smoothstep(.55,-.3,d.z);
  vec3 q = d*(.8+.3*lick+.12*fine)+vec3(0.,0.,-1.)*side*(.5+1.5*lick*lick);
  vOut = d;
${VERT_TAIL}`, /* glsl */ `
uniform float uSeed;
varying vec3 vOut;
void main() {
  vec3 d = normalize(vOut);
  float r = acos(clamp(d.z,-1.,1.));
  // 한가운데서 솟아 소용돌이치며 뒤로 넘어가는 불길
  float sw = r*1.4-uTime*6.;
  vec2 s = mat2(cos(sw),sin(sw),-sin(sw),cos(sw))*d.xy;
  float n = fbm(vec3(s*4.6,uTime*5.)+uSeed), fine = n3(vec3(s*13.,uTime*8.)+uSeed);
  float heat = 1.2-r*.52+(n-.5)*1.7+(fine-.5)*.7;
  vec3 col = heat > .74 ? uHot : heat > .43 ? uWarm : heat > .13 ? uDeep : uInk;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}

export class LensShot {
  private readonly group = new THREE.Group();
  private readonly arrow = new THREE.Group();
  private readonly bolt = makeArrow();
  private readonly sheath = makeSheath();
  private readonly orb = makeOrb();
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly front = new THREE.Vector3(0, 0, 1);
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly side = new THREE.Vector3();
  private readonly lift = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly turn = new THREE.Matrix4();
  private kind: LensMissile | null = null;

  constructor(stage: Stage) {
    this.arrow.add(this.bolt.mesh, this.sheath.mesh);
    this.group.add(this.arrow, this.orb.mesh);
    this.arrow.visible = this.orb.mesh.visible = false;
    stage.origin.add(this.group);
  }

  /** (wx, wy)에서 쏜다. from: 무기 끝. */
  fire(kind: LensMissile, wx: number, wy: number, from: THREE.Vector3, colors: FxColors): void {
    this.kind = kind;
    this.group.position.set(wx, 0, -wy);
    this.from.copy(from);
    this.bolt.dye(colors); paint(this.sheath.u, colors); paint(this.orb.u, colors);
    this.sheath.u.uSeed.value = this.orb.u.uSeed.value = Math.random() * 20;
  }

  /** travel: 무기에서 렌즈까지 온 몫 0..1, t: 흐른 초, eye·look: 카메라의 자리와 바라보는 점, slope: 세로 화각 절반의 기울기. */
  fly(travel: number, t: number, eye: THREE.Vector3, look: THREE.Vector3, slope: number): void {
    if (!this.kind) return;
    const arrow = this.kind === 'arrow';
    this.arrow.visible = arrow; this.orb.mesh.visible = !arrow;
    // 빛덩이는 렌즈 한가운데로, 화살은 살짝 비껴 파고든다(정면으로 겨누면 화살대가 촉 뒤에 숨는다)
    this.to.copy(look).sub(eye).normalize();
    this.axis.copy(this.to);
    if (arrow) {
      this.side.crossVectors(this.to, this.up).normalize();
      this.lift.crossVectors(this.side, this.to);
      this.to.addScaledVector(this.side, ARROW_HIT.x * 2 * slope).addScaledVector(this.lift, ARROW_HIT.y * 2 * slope);
    }
    this.to.multiplyScalar(arrow ? .24 : .5).add(eye);
    // 화살대가 활 쪽으로 비스듬히 물러나 보이게, 꼬리는 실제보다 옆으로 치우친 자리에서 온 것처럼 겨눈다
    this.dir.copy(this.to).sub(this.from);
    if (arrow) this.dir.addScaledVector(this.side, .42).addScaledVector(this.lift, -.3);
    this.dir.normalize();
    const body = arrow ? this.arrow : this.orb.mesh;
    body.position.copy(this.from).lerp(this.to, travel);
    if (arrow) {
      // 넓은 날이 카메라를 보게 하고, 돌면서 오다가 박힐 때 멎는다
      this.lift.copy(eye).sub(body.position).normalize();
      this.lift.addScaledVector(this.dir, -this.dir.dot(this.lift)).normalize();
      this.side.crossVectors(this.lift, this.dir);
      body.quaternion.setFromRotationMatrix(this.turn.makeBasis(this.side, this.lift, this.dir));
      body.rotateZ(7 * (1 - travel) ** 1.6 + .25); body.scale.setScalar(.8 + 1.1 * travel);
    } else {
      // 무기에서 솟아 화면 한가운데로 휘어 들어온다
      const near = this.lift.copy(body.position).sub(eye).dot(this.axis), bend = THREE.MathUtils.smoothstep(travel, .06, .45);
      body.position.lerp(this.lift.copy(eye).addScaledVector(this.axis, near), bend);
      body.quaternion.setFromUnitVectors(this.front, this.dir);
      body.scale.setScalar(.05 + .12 * Math.min(1, t / .12) + .7 * travel ** 1.3);
    }
    this.sheath.u.uTime.value = this.orb.u.uTime.value = t;
  }

  hide(): void { this.kind = null; this.arrow.visible = this.orb.mesh.visible = false; }
}
