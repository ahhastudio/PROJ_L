// 늦잠 자던 용. 둥지에서 자는 모습과 깨어나 날아다니는 모습이 같은 몸이다(public/assets/dragon.glb, tools/sculpt-dragon.py).
// 앞은 +z, 반쪽 날개 길이가 WINGSPAN인 모형 단위다. 크기는 부르는 쪽이 정한다. 모든 뼈의 기본 자세는 회전이 없다.
import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { DETAILED } from './art-direction';
import { cone, merge, part } from './models';
import { bakedDragon } from './prop-assets';
import { addOutline, toonMaterial } from './toon';

export const WINGSPAN = 4;

export interface DragonPose {
  /** 날갯짓: 몇 번째 짓인가(1이 한 번)와 세기 */
  beat: number; power: number;
  /** 0 앞으로 나는 자세 … 1 제자리에서 몸을 세우고 버티는 자세 */
  upright: number;
  /** 목: -1 앞으로 길게 뻗음 … 1 뒤로 한껏 젖힘 */
  rear: number;
  /** 고개를 숙이는 각(라디안) */
  nod: number;
  jaw: number;
  /** 목구멍에 차오른 불 0..1 */
  glow: number;
  eyes: 'open' | 'shut' | 'wince';
  /** 날개를 접고 웅크려 누운 정도 0..1 */
  curl: number;
  /** 꼬리가 흔들리는 시각(초) */
  t: number;
  roll: number;
}
/** 둥지에서 웅크려 자는 자세. 땅은 모형 단위로 몸 가운데에서 .56 아래다. */
export const ASLEEP: Partial<DragonPose> = { curl: 1, power: 0, jaw: 0, eyes: 'shut' };
export const CRUISE: DragonPose = { beat: 0, power: 1, upright: 0, rear: 0, nod: 0, jaw: .12, glow: 0, eyes: 'open', curl: 0, t: 0, roll: 0 };

/** 자는 자세. 몸이 왼쪽으로 말려 머리와 꼬리가 만난다. 각은 모형 기준(좌우로 튼 각, 숙인 각, 기운 각)이라 읽기 쉽다. */
const LAIR = (() => {
  const local = new Map<string, THREE.Quaternion>(), world = new Map<string, THREE.Quaternion>([['', new THREE.Quaternion()]]);
  const lay = (n: string, parent: string, yaw: number, pitch: number, roll = 0) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
    world.set(n, q);
    local.set(n, world.get(parent)!.clone().invert().multiply(q));
  };
  lay('hips', '', 0, 0); lay('spine', 'hips', .22, .02); lay('chest', 'spine', .46, .04);
  lay('neck1', 'chest', .85, 1.02); lay('neck2', 'neck1', 1.45, 1.52); lay('neck3', 'neck2', 2.0, 1.32); lay('head', 'neck3', 2.42, .03, -.04);
  for (let i = 1; i <= 8; i++) lay(`tail${i}`, i > 1 ? `tail${i - 1}` : 'hips', -.42 * i, i < 4 ? -.12 : 0);
  for (const [S, s] of [['L', 1], ['R', -1]] as const) {
    const b = .46;
    lay('wing' + S, 'chest', b + s * 1.05, 0, s * .42); lay('fore' + S, 'wing' + S, b - s * 1.30, 0, s * .10); lay('wrist' + S, 'fore' + S, b * .5 + s * .10, -.22, s * -.25);
    [1.12, .66, .28, -.05].forEach((y, i) => lay(`f${i + 1}${S}`, 'wrist' + S, b * .5 + s * (.10 + y), -.24 + .03 * i, s * -.25));
    lay('arm' + S, 'chest', b, .5); lay('elbow' + S, 'arm' + S, b, -.75); lay('paw' + S, 'elbow' + S, b, .05);
    lay('thigh' + S, 'hips', s * .2, -.35); lay('shin' + S, 'thigh' + S, s * .2, .6); lay('foot' + S, 'shin' + S, s * .2, -.7);
  }
  return local;
})();

const INK = new Set(['rim', 'lash', 'wince', 'eye']);
const EYES = { open: ['eye', 'rim'], shut: ['shut', 'lash'], wince: ['shut', 'wince'] } as const;

/** 먼 하늘에서도 안개에 묻히지 않게 한다. haze 1이면 곁의 산과 같이 흐려지고 0이면 또렷하다. */
function clearAir(shader: { vertexShader: string; uniforms: Record<string, THREE.IUniform> }, haze: THREE.IUniform<number>): void {
  shader.uniforms.uHaze = haze;
  shader.vertexShader = shader.vertexShader.replace('void main() {', 'uniform float uHaze;\nvoid main() {').replace('#include <fog_vertex>', `#include <fog_vertex>
    #ifdef USE_FOG
      vFogDepth = mix(min(vFogDepth, 12. + vFogDepth * .012), vFogDepth * mix(.28, 1., smoothstep(1300., 4200., vFogDepth)), uHaze);
    #endif`);
}

/** 모형을 아직 못 받았을 때의 실루엣. */
function silhouette(): THREE.Group {
  const g = new THREE.Group(), red = 0xd92d2a;
  const m = new THREE.Mesh(merge([part(new THREE.IcosahedronGeometry(.6, 1), red, { sz: 1.7 }), part(new THREE.IcosahedronGeometry(.45, 1), red, { y: 1.1, z: 1.3 }),
    part(cone(.35, 3.4, 6), red, { z: -2.4, rx: -Math.PI / 2 }), ...[-1, 1].map(s => part(cone(1.1, 3.6, 3), 0xf27a35, { x: s * 2.1, y: .5, rz: s * -Math.PI / 2, sz: .06 }))].map(p => p.index ? p.toNonIndexed() : p)), toonMaterial(0xffffff, { vertexColors: true }));
  addOutline(m, .02);
  g.add(m);
  return g;
}

export class DragonModel {
  readonly group = new THREE.Group();
  readonly haze = { value: 0 };
  /** 입 앞, 불이 뿜어져 나오는 자리 */
  private readonly muzzle = new THREE.Object3D();
  private readonly throat = new THREE.Mesh(new THREE.IcosahedronGeometry(.17, 2), new THREE.MeshBasicMaterial({ color: 0xffb52e }));
  private readonly parts = new Map<string, THREE.Object3D>();
  private readonly bones = new Map<string, THREE.Object3D>();
  private readonly idle = new THREE.Object3D();
  private readonly skins: THREE.MeshToonMaterial[] = [];

  constructor() {
    const rig = bakedDragon();
    const body = rig ? clone(rig) : silhouette();
    this.group.add(body);
    const meshes: THREE.Mesh[] = [];
    body.traverse(o => { if (o instanceof THREE.Mesh && rig) meshes.push(o); else if (o.name) this.bones.set(o.name, o); });
    for (const m of meshes) {
      const name = m.name, ink = INK.has(name);
      this.parts.set(name, m);
      const mat = ink ? new THREE.MeshBasicMaterial({ vertexColors: true }) : toonMaterial(0xffffff, { vertexColors: true });
      if (DETAILED && !ink) mat.defines = { ...mat.defines, ...(name === 'hide' || name === 'jaw' ? { INK_WYRM: 1, GIANT_NEAR: '.2' } : name === 'film' ? { INK_WEB: 1, GIANT_NEAR: '.2' } : {}) };
      mat.onBeforeCompile = shader => clearAir(shader, this.haze);
      m.material = mat;
      if (mat instanceof THREE.MeshToonMaterial) this.skins.push(mat);
      if (ink || name === 'shut') continue;
      addOutline(m, name === 'trim' || name === 'limb' ? .014 : .02, undefined, true);
      const line = m.children.at(-1) as THREE.Mesh, shared = line.material as THREE.Material, own = shared.clone();
      own.onBeforeCompile = (shader, renderer) => { shared.onBeforeCompile(shader, renderer); clearAir(shader, this.haze); };
      own.customProgramCacheKey = () => shared.customProgramCacheKey() + '-dragon';
      line.material = own;
    }
    // 자세가 바뀔 때마다 다시 재지 않게 넉넉한 구로 화면 밖을 가린다
    body.traverse(o => { if (o instanceof THREE.SkinnedMesh) { o.frustumCulled = true; o.boundingSphere = new THREE.Sphere(new THREE.Vector3(), WINGSPAN * 1.45); } });
    const head = this.bone('head');
    this.throat.position.set(0, -.12, .62);
    this.muzzle.position.set(0, -.10, 1.24);
    head.add(this.throat, this.muzzle);
    this.pose(CRUISE);
  }

  private bone(name: string): THREE.Object3D { return this.bones.get(name) ?? this.idle; }

  /** 맞은 순간 온몸이 하얗게 번쩍인다. k: 0 … 1 */
  flash(k: number): void { for (const m of this.skins) m.emissive.setRGB(k, k * .94, k * .84); }

  pose(p: DragonPose): void {
    const a = p.beat * 2 * Math.PI, up = p.upright, wave = Math.sin(a), c = p.curl, breath = c * Math.sin(p.t * 1.3);
    /** 나는 자세의 각을 정하고, 웅크린 만큼 자는 자세로 옮긴다. */
    const turn = (n: string, x: number, y = 0, z = 0) => {
      const b = this.bone(n), q = LAIR.get(n);
      b.rotation.set(x, y, z);
      if (c > 0 && q) b.quaternion.slerp(q, c);
    };
    turn('hips', -.98 * up, 0, p.roll);
    // 내리칠 때 몸이 떠오르고, 올릴 때 가라앉는다
    this.bone('hips').position.y = -.22 * p.power * wave * (1 - c);
    turn('spine', .06 * wave * p.power + .1 * up); turn('chest', -.04 * wave * p.power + .1 * up);
    // 잘 때는 숨을 쉴 때마다 가슴이 부푼다
    this.bone('chest').scale.setScalar(1 + .022 * breath);
    const flap = p.power, lag = Math.sin(a - .9), tip = Math.sin(a - 1.6);
    for (const [S, s] of [['L', 1], ['R', -1]] as const) {
      turn('wing' + S, 0, s * .12 * up, s * (.16 + .62 * flap * wave));
      turn('fore' + S, 0, 0, s * (-.05 + .34 * flap * lag));
      turn('wrist' + S, 0, 0, s * .30 * flap * tip);
      for (let i = 1; i <= 4; i++) turn(`f${i}${S}`, 0, 0, s * .10 * flap * Math.sin(a - 1.95 - i * .15));
      // 앞발은 가슴에 붙이고 뒷발은 뒤로 접는다
      turn('arm' + S, .55 - .45 * up, 0, s * .1); turn('elbow' + S, .75 - .25 * up); turn('paw' + S, .5);
      turn('thigh' + S, .95 - .7 * up + .05 * Math.sin(p.t * 2.1)); turn('shin' + S, .5 - .3 * up); turn('foot' + S, .8 - .3 * up);
    }
    const back = Math.max(0, p.rear), out = Math.max(0, -p.rear);
    const neck = [.42 + .30 * up - .62 * back + .5 * out, .22 + .10 * up - .5 * back + .3 * out, .12 + .1 * up - .1 * back + .1 * out];
    neck.forEach((x, i) => turn(`neck${i + 1}`, x, .05 * Math.sin(p.t * 1.3 - i)));
    // 목과 몸이 어떻게 서 있든 얼굴은 앞을 본다
    turn('head', .98 * up - .02 * wave * p.power - .2 * up - neck[0] - neck[1] - neck[2] + p.nod - .25 * back);
    turn('jaw', .62 * p.jaw);
    for (let i = 1; i <= 8; i++) turn(`tail${i}`, .05 + .16 * up * (i < 5 ? 1 : -.8) + .07 * Math.sin(p.t * 2.3 - i * .7), .10 * Math.sin(p.t * 1.7 - i * .65));
    if (c) this.bone('tail8').rotateY(.25 * c * Math.max(0, Math.sin(p.t * .9)));
    this.throat.visible = p.glow > .02;
    this.throat.scale.set(p.glow, .7 * p.glow, 1.5 * p.glow);
    for (const name of ['eye', 'rim', 'shut', 'lash', 'wince']) { const o = this.parts.get(name); if (o) o.visible = (EYES[p.eyes] as readonly string[]).includes(name); }
  }

  mouth(out: THREE.Vector3): THREE.Vector3 { return this.muzzle.getWorldPosition(out); }
}
