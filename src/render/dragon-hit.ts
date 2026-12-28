// 용이 맞은 자리: 쏜 영웅의 색으로 터지는 섬광과 충격 고리, 튀어 나가는 붉은 비늘, 몽글거리는 연기.
// 크기는 모두 용의 반쪽 날개 길이를 따른다. 먼 하늘의 큰 용도, 집 앞의 작은 용도 같은 그림으로 맞는다.
import * as THREE from 'three';
import { makeSmoke } from './ending/blaze';
import { rnd } from './ending/fx';
import { addOutline, toonMaterial } from './toon';
import { FRAG_HEAD, FRAG_TAIL, VERT_HEAD, uniforms, type FxColors } from './toon-fx';

const { clamp } = THREE.MathUtils;
const FLASH_SECONDS = .52, SCALE_SECONDS = 1.25;
const SCALES = 30, SPARKS = 16, PUFFS = 12;

/** 수백 미터 크기로 그리는 조각들: 안개에 묻히지 않고, 화면 밖 계산도 하지 않는다. */
export function skyBound(m: THREE.InstancedMesh): THREE.InstancedMesh {
  m.frustumCulled = m.castShadow = m.visible = false;
  (m.material as THREE.MeshToonMaterial).fog = false;
  const line = m.children.at(-1) as THREE.Mesh | undefined;
  if (!line) return m;
  const shared = line.material as THREE.Material, own = shared.clone() as THREE.MeshBasicMaterial;
  own.onBeforeCompile = shared.onBeforeCompile;
  own.customProgramCacheKey = shared.customProgramCacheKey;
  own.fog = false;
  line.material = own;
  return m;
}

function makeFlash(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: uniforms({ hot: 0xffffff, warm: 0xffc83a, deep: 0xf06a1c, ink: 0x1a1030 }, { uAge: { value: 0 }, uSeed: { value: 0 }, uSize: { value: 1 } }),
    vertexShader: `${VERT_HEAD}
uniform float uSize;
void main() {
  vP = position; vUv = uv; vN = vec3(0.,0.,1.); vV = vN;
  vec4 eye = modelViewMatrix*vec4(0.,0.,0.,1.);
  // 바로 곁에서 따라가던 카메라를 덮지 않는 크기로, 몸에 파묻히지 않게 눈 쪽으로 당긴다
  float size = min(uSize,.83*max(.01,-eye.z)/projectionMatrix[1][1]);
  eye.xyz *= 1.-min(.5,.55*size/max(.01,-eye.z));
  eye.xy += position.xy*size;
  gl_Position = projectionMatrix*eye;
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: `${FRAG_HEAD}
uniform float uAge, uSeed;
float h(float x) { return fract(sin(x*91.7+uSeed*13.1)*43758.5453); }
// 길이도 굵기도 제각각인 뾰족한 갈래. 안쪽이면 양수. 터진 뒤에는 갈래마다 다른 때에 뿌리부터 떨어져 날아간다
float star(float r, float a, float lanes, float len, float turn, float t) {
  float s = (a/6.2831853+turn)*lanes, i = mod(floor(s),lanes), k = h(i+lanes);
  float reach = len*(.3+.7*k*k), mid = .5+.24*(h(i+lanes*2.)-.5), wide = .3+.26*h(i+lanes*3.);
  float gone = 1.08*smoothstep(.12+.2*h(i+lanes*4.),.7+.3*k,t);
  return min(min(wide*(1.-r/reach)-abs(fract(s)-mid),reach-r)*(6.2831853*r/lanes+.05),(r-gone)*.6);
}
void main() {
  float t = uAge, r = length(vP.xy), a = atan(vP.y,vP.x);
  float open = 1.-pow(1.-clamp(t/.26,0.,1.),3.), out1 = 1.-pow(1.-t,3.4);
  float body = max(star(r,a,9.,open,uSeed,t),star(r,a,16.,.66*open,uSeed*3.,t));
  // 가운데는 울퉁불퉁한 하얀 덩어리로 터졌다가 금세 사라진다
  float lump = .3*open*(1.-smoothstep(.1,.42,t))*(1.+.22*sin(a*5.+uSeed*20.)+.12*sin(a*11.+uSeed*9.));
  body = max(body,(lump-r)*.8);
  // 충격 고리는 갈래보다 먼저 달려 나가며 토막토막 끊긴다
  float ring = .05*(1.-t)*step(.42,h(floor((a/6.2831853+.5)*9.+.6*sin(a*3.+uSeed*8.))+3.))-abs(r-(.34+.62*out1));
  float mark = max(body,ring*.8);
  if (mark < 0.) discard;
  vec3 col = mark > .05 ? uHot : mark > .024 ? uWarm : mark > .011 ? uDeep : uInk;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`,
  }));
  mesh.frustumCulled = mesh.visible = false;
  mesh.renderOrder = 7;
  return mesh;
}

export class DragonHit {
  private readonly group = new THREE.Group();
  private readonly flash = makeFlash();
  private readonly scales: THREE.InstancedMesh;
  private readonly sparks: THREE.InstancedMesh;
  private readonly smoke: THREE.InstancedMesh;
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly e = new THREE.Euler();
  private readonly x = new THREE.Vector3(1, 0, 0);
  private readonly go = new THREE.Vector3();
  private readonly way = new THREE.Vector3(0, 0, 1);
  private age = 9;
  private span = 1;
  private force = 1;
  private seed = 0;
  /** 연기가 피기 시작하는 때(초) */
  private late = .05;

  constructor(origin: THREE.Object3D) {
    const chip = new THREE.InstancedMesh(new THREE.CylinderGeometry(.5, .36, .2, 5), toonMaterial(0xffffff), SCALES), c = new THREE.Color();
    for (let i = 0; i < SCALES; i++) chip.setColorAt(i, c.setHex([0xe23a2c, 0xb81f2a, 0xf4672e][i % 3]));
    addOutline(chip, .07);
    this.scales = skyBound(chip);
    this.sparks = skyBound(new THREE.InstancedMesh(new THREE.OctahedronGeometry(.5, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), SPARKS));
    for (let i = 0; i < SPARKS; i++) this.sparks.setColorAt(i, c.setHex(0xffffff));
    this.smoke = skyBound(makeSmoke(PUFFS, [0xfff4e0, 0xf3dcc6, 0xffe9c8]));
    this.group.add(this.flash, this.scales, this.sparks, this.smoke);
    this.group.visible = false;
    origin.add(this.group);
  }

  /** way: 튀어 나갈 쪽(공격이 온 쪽). force: 약한 한 발 .4 … 풀차지 1 … 마지막 일격 1.5. chased: 카메라가 공격을 따라와 바로 곁에 있다(물러날 때까지 연기를 참는다). clear: 합동기의 폭발을 코앞에서 찍는다(화면을 가리는 연기를 내지 않는다) */
  strike(at: THREE.Vector3, span: number, way: THREE.Vector3, colors: FxColors, force: number, chased: boolean, clear = false): void {
    // 약한 공격이 방금 터진 큰 폭발을 지우지 않는다
    if (this.age < .3 && force < this.force) return;
    this.group.position.copy(at);
    this.way.copy(way);
    this.span = span; this.force = force; this.age = 0; this.late = clear ? Infinity : chased ? .34 : .05; this.seed = (this.seed + .618034) % 1;
    const u = this.flash.material.uniforms;
    u.uHot.value.setHex(colors.hot); u.uWarm.value.setHex(colors.warm); u.uDeep.value.setHex(colors.deep); u.uInk.value.setHex(colors.ink);
    u.uSeed.value = this.seed;
    u.uSize.value = span * (.34 + .42 * force);
    const c = new THREE.Color();
    for (let i = 0; i < SPARKS; i++) this.sparks.setColorAt(i, c.setHex(i % 3 ? colors.warm : colors.hot));
    if (this.sparks.instanceColor) this.sparks.instanceColor.needsUpdate = true;
    this.group.visible = true;
  }

  clear(): void { this.age = 9; this.group.visible = false; }

  update(dt: number): void {
    if (!this.group.visible) return;
    this.age += dt;
    const { age: t, span: S, force, m4, q, v, s, e, go } = this;
    if (t > SCALE_SECONDS) { this.clear(); return; }
    this.flash.visible = t < FLASH_SECONDS;
    this.flash.material.uniforms.uAge.value = clamp(t / FLASH_SECONDS, 0, 1);

    const chips = Math.min(SCALES, Math.round(SCALES * (.3 + .6 * force)));
    this.scales.visible = true;
    for (let i = 0; i < SCALES; i++) {
      const k = i + this.seed * 97, a = i * 2.39996, wide = .35 + .9 * rnd(k, 1), speed = S * (.55 + .9 * rnd(k, 2)) * (.6 + .4 * force);
      go.set(Math.cos(a) * wide, .55 + Math.sin(a) * wide * .8, 0).addScaledVector(this.way, .5 * rnd(k, 3)).normalize();
      v.copy(go).multiplyScalar(speed * t * (1.35 - .45 * t)); v.y -= S * .95 * t * t;
      const size = i < chips ? S * .062 * (.5 + rnd(k, 4)) * clamp((SCALE_SECONDS - t) / .3, .001, 1) : .001;
      this.scales.setMatrixAt(i, m4.compose(v, q.setFromEuler(e.set(k + t * 11, k * 2 + t * 7, t * 9)), s.setScalar(size)));
    }
    this.scales.instanceMatrix.needsUpdate = true;

    this.sparks.visible = t < .5;
    for (let i = 0; this.sparks.visible && i < SPARKS; i++) {
      const k = i + this.seed * 41 + 200, a = i * 2.39996, life = clamp(t / (.26 + .22 * rnd(k, 1)), 0, 1);
      go.set(this.way.z * Math.cos(a), Math.sin(a), -this.way.x * Math.cos(a)).addScaledVector(this.way, .22).normalize();
      v.copy(go).multiplyScalar(S * (.2 + (.5 + .7 * rnd(k, 2)) * (1 - (1 - life) ** 2.4)) * (.6 + .4 * force));
      const w = S * .044 * (1 - life) * (.6 + .4 * force);
      this.sparks.setMatrixAt(i, m4.compose(v, q.setFromUnitVectors(this.x, go), s.set(Math.max(.001, w * 8), Math.max(.001, w), Math.max(.001, w))));
    }
    this.sparks.instanceMatrix.needsUpdate = true;

    const late = this.late, end = late + .9;
    this.smoke.visible = t > late && t < end;
    for (let i = 0; this.smoke.visible && i < PUFFS; i++) {
      const k = i + this.seed * 23 + 400, a = i * 2.39996 + this.seed * 6, life = clamp((t - late) / (.9 - .25 * rnd(k, 1)), 0, 1), out = 1 - (1 - life) ** 3;
      v.set(Math.cos(a) * S * (.1 + .42 * out), Math.sin(a) * S * (.08 + .3 * out) + S * .1 * life, 0).addScaledVector(this.way, S * .12 * out).multiplyScalar(.55 + .45 * force);
      const size = S * .085 * (.55 + .45 * force) * Math.sin(Math.PI * Math.pow(life, .5)) * (.6 + .6 * rnd(k, 2));
      this.smoke.setMatrixAt(i, m4.compose(v, q.setFromEuler(e.set(k, k * 2 + life, k * 3)), s.setScalar(Math.max(.001, size))));
    }
    this.smoke.instanceMatrix.needsUpdate = true;
  }
}
