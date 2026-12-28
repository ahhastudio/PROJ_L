// 합동기의 명중: 인원수마다 터지는 모양이 다르다. 멀리서 윤곽만 보아도 갈린다.
// 2인: 둥근 기의 돔이 부풀었다가 한 점으로 쪼그라들고, 십자 섬광과 함께 땅을 쓴다(공).
// 3인: 빛줄기 셋이 교차해 가른 자리에서 왼쪽·오른쪽·한가운데가 저마다의 색으로 잇따라 터진다(넓게 셋).
// 4인: 하늘을 뚫는 빛기둥을 네 신수의 색 광선이 감고 오르고, 버섯구름이 피며 한 번 더 터진다(높은 탑).
// 시간은 실제 시간이고 모든 부품은 처음에 한 벌만 만들어 다시 쓴다.
import * as THREE from 'three';
import { NOVA_BEATS } from '../union-cinema';
import { CLASS_ORDER, type ClassId } from '../sim/types';
import type { Stage } from './scene';
import { SpiritRays, spiritTone } from './spirit-rays';
import { FRAG_HEAD, FRAG_TAIL, VERT_HEAD, VERT_TAIL, uniforms, type FxColors } from './toon-fx';
import { BILLBOARD, clamp01, clock, flatRing, makeRays, out3, paint, part, ramp, ring, rnd, unionPalette, type Part } from './union-fx';

type U = Record<string, THREE.IUniform>;

// ── 부품 ──────────────────────────────────────────────────────────

const LUMPS = 104;

/** 불덩이가 식어 연기가 되는 뭉게구름. 덩이마다 aData = 씨앗, 나이(0 불 → 1 재), 폭심의 빛, aSlot = 불의 색(0 조합의 빛, 1~3 참여자의 색). */
export function makeLumps(count = LUMPS): { mesh: THREE.InstancedMesh; u: U; data: THREE.InstancedBufferAttribute; slot: THREE.InstancedBufferAttribute } {
  const geo = new THREE.IcosahedronGeometry(1, 5);
  const data = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  data.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aData', data);
  const slot = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  geo.setAttribute('aSlot', slot);
  const u = uniforms(unionPalette('sword_mage'), { uTime: clock, uLit: { value: new THREE.Color(0xd9c3c4) }, uShade: { value: new THREE.Color(0x4a3a5c) }, uBody: { value: [0, 1, 2, 3].map(() => new THREE.Color()) }, uDark: { value: [0, 1, 2, 3].map(() => new THREE.Color()) } });
  const mat = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: /* glsl */ `${VERT_HEAD}
attribute vec3 aData;
attribute float aSlot;
uniform vec3 uBody[4], uDark[4];
varying vec3 vData, vWorldN, vBody, vDark;
varying float vBump;
void main() {
  vec3 d = normalize(position);
  vec3 at = d*1.75 + aData.x*19. + vec3(0.,-aData.y*1.1,0.);
  // 둥근 봉우리들이 날카로운 골로 맞닿는 뭉게구름
  float b = min(1.,abs(n3(at)*2.-1.)*2.1);
  float s = min(1.,abs(n3(at*2.2+5.)*2.-1.)*1.9);
  vBump = .66*sqrt(b)+.34*sqrt(s);
  vec3 q = d*(.7+.24*sqrt(b)+.12*sqrt(s));
  vData = aData; vP = d; vUv = uv;
  int slot = int(aSlot+.5);
  vBody = uBody[slot]; vDark = uDark[slot];
  mat3 turn = mat3(instanceMatrix);
  vWorldN = normalize(mat3(modelMatrix)*turn*d);
  vN = normalize(mat3(viewMatrix)*vWorldN);
  vec4 mv = modelViewMatrix*instanceMatrix*vec4(q,1.);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
varying vec3 vData, vWorldN, vBody, vDark;
varying float vBump;
uniform vec3 uLit, uShade;
void main() {
  float age = vData.y;
  float tear = n3(vP*3.3+vData.x*31.);
  if (tear < (age-.8)*4.) discard;
  // 골이 뜨겁고 봉우리가 먼저 식는다. 위에서 내리는 빛과 폭심의 빛
  float sun = dot(vWorldN,normalize(vec3(-.35,.82,.4)));
  float heat = 1.1-age*2.25+(.66-vBump)*1.15+vData.z*(.42-.36*vWorldN.y);
  float grain = n3(vP*8.+vData.x*11.)-.5;
  float tone = sun*.75+(vBump-.5)*1.1+grain*.13;
  vec3 smoke = tone > .5 ? uLit : tone > .12 ? mix(uLit,uShade,.45) : uShade;
  vec3 col = heat > .98 ? uHot : heat > .6 ? vBody : heat > .3 ? vDark : heat > .19 ? uInk : smoke;
  float face = dot(normalize(vN),normalize(vV));
  if ((face < .17 || vBump < .3) && heat <= .6) col = uInk;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  return { mesh, u, data, slot };
}

/** 폭심에서 부푸는 빛의 껍질: 테두리와 갈라진 번개만 남기고 가운데를 비운다. */
function makeShell(): Part {
  return part(new THREE.IcosahedronGeometry(1, 7), { uAge: { value: 0 }, uSeed: { value: 0 } }, /* glsl */ `
uniform float uAge, uSeed;
void main() {
  vec3 d = normalize(position);
  vec3 q = d*(1.+.09*(n3(d*3.+uSeed+vec3(0.,uAge*3.,0.))-.5));
${VERT_TAIL}`, /* glsl */ `
uniform float uAge, uSeed;
void main() {
  vec3 d = normalize(vP);
  float rim = 1.-abs(dot(normalize(vN),normalize(vV)));
  float beat = floor(uTime*17.);
  float bolt = abs(fbm(d*3.6+uSeed+beat*2.7)-.5);
  float vein = abs(n3(d*9.+uSeed-beat*1.9)-.5);
  float n = fbm(d*2.6+uSeed+vec3(0.,-uAge*2.4,0.));
  float gone = smoothstep(.2,1.,uAge);
  float band = rim+.3*(n-.5)-gone*.62;
  bool arc = bolt < .017*(1.-gone) || (vein < .02 && bolt < .06);
  // 껍질은 붓으로 그은 둥근 테두리, 안쪽에는 흐르는 획만 듬성듬성
  float swirl = fract(n*4.5+d.y*1.6-uAge*1.7);
  bool stroke = swirl < .13*(1.-gone) && rim > .34;
  if (band < .7 && !arc && !stroke) discard;
  vec3 col = arc || band > .9 ? uHot : band > .77 || stroke ? uWarm : uDeep;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}

/** 하늘로 꽂히는 빛기둥(세로 축만 고정하고 카메라를 본다). scale = 반폭, 높이. */
function makePillar(): Part {
  return part(new THREE.PlaneGeometry(2, 1, 1, 24).translate(0, .5, 0), { uAge: { value: 0 }, uSeed: { value: 0 } }, /* glsl */ `
uniform float uAge, uSeed, uTime;
void main() {
  vec4 foot = modelViewMatrix*vec4(0.,position.y,0.,1.);
  vec3 up = normalize(modelViewMatrix[1].xyz);
  vec3 side = normalize(cross(up,-foot.xyz));
  float flare = 1.+1.5*exp(-uv.y*13.);
  foot.xyz += side*position.x*length(modelMatrix[0].xyz)*flare;
  vP = position; vUv = uv; vN = vec3(0.,0.,1.); vV = vN;
  gl_Position = projectionMatrix*foot;
  #include <logdepthbuf_vertex>
}`, /* glsl */ `
uniform float uAge, uSeed;
void main() {
  float x = abs(vUv.x*2.-1.), y = vUv.y;
  float n = fbm(vec3(vUv.x*5.,y*9.-uTime*7.,uSeed));
  float thin = smoothstep(.45,1.,uAge);
  float w = 1.-x-.34*(n-.32)-thin*(.62+.5*n)-smoothstep(.75,1.,y)*.6;
  if (w < 0.) discard;
  float flow = fract(vUv.x*9.+n*2.5);
  vec3 col = w > .3 ? uHot : w > .14 ? uWarm : uDeep;
  if (w > .3 && flow < .1) col = uWarm;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}

/** 땅을 훑고 퍼지는 충격파의 벽. */
function makeSkirt(): Part {
  return part(new THREE.CylinderGeometry(1, .93, 1, 96, 5, true).translate(0, .5, 0), { uAge: { value: 0 }, uSeed: { value: 0 } }, /* glsl */ `
uniform float uAge, uSeed;
void main() {
  float a = atan(position.x,position.z);
  float curl = n3(vec3(sin(a)*9.,cos(a)*9.,uSeed+uAge*2.));
  vec3 q = vec3(position.x*(1.+.13*uv.y*curl),position.y*(.55+.75*curl),position.z*(1.+.13*uv.y*curl));
${VERT_TAIL}`, /* glsl */ `
uniform float uAge, uSeed;
void main() {
  float a = atan(vP.x,vP.z), y = vUv.y;
  float n = fbm(vec3(sin(a)*13.,cos(a)*13.,y*1.1+uSeed-uAge*3.));
  float fang = pow(abs(fract(a*9.5+n*1.6)-.5)*2.,1.6);
  float body = .12+.62*n+.42*fang-y*.95-uAge*uAge*1.05;
  if (body < 0.) discard;
  vec3 col = body > .46 ? uHot : body > .27 ? uWarm : body > .07 ? uDeep : uInk;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}

/** 폭심에서 땅이 갈라지며 새어 나오는 빛. */
function makeCracks(): Part {
  return part(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), { uAge: { value: 0 }, uSeed: { value: 0 }, uGrow: { value: 0 } }, /* glsl */ `
uniform float uAge, uSeed;
void main() {
  vec3 q = position;
${VERT_TAIL}`, /* glsl */ `
uniform float uAge, uSeed, uGrow;
void main() {
  vec2 p = vP.xz;
  float r = length(p), a = atan(p.y,p.x);
  float bend = (n3(vec3(p*5.,uSeed))-.5)*1.1+(n3(vec3(p*13.,uSeed+3.))-.5)*.35;
  float k = (a/6.2831853+.5)*17., id = mod(floor(k+bend),17.);
  float off = abs(fract(k+bend)-.5)*r*.37;
  float len = uGrow*(.42+.58*h31(vec3(id,uSeed,1.)));
  float w = .017*(1.-r/max(.01,len));
  float fork = abs(n3(vec3(p*6.5,uSeed+9.))-.5)*.12;
  bool hot = off < w || (fork < w*.32 && r < len*.8);
  bool rim = off < w*2.2+.003 && r < len;
  float soot = r-uGrow*(.42+.13*n3(vec3(a*3.,uSeed,2.)));
  if (!hot && !rim && soot > 0.) discard;
  float cool = uAge;
  vec3 col = hot ? (cool < .45 ? uHot : cool < .75 ? uWarm : uDeep) : uInk;
  gl_FragColor = vec4(col, hot ? 1.-smoothstep(.85,1.,cool) : (rim ? .9 : .62*smoothstep(0.,.1,-soot))*(1.-smoothstep(.8,1.,cool)));
  ${FRAG_TAIL}`, { transparent: true, depthWrite: false });
}

/** 2인: 두 사람의 기가 소용돌이치며 부푸는 둥근 돔. uGone: 가장자리부터 찢어져 사라진 정도 */
function makeDome(): Part {
  return part(new THREE.IcosahedronGeometry(1, 18), { uSeed: { value: 0 }, uGone: { value: 0 } }, /* glsl */ `
uniform float uSeed, uTime;
void main() {
  vec3 d = normalize(position);
  vec3 q = d*(1.+.075*(n3(d*3.6+uSeed+vec3(0.,-uTime*3.2,0.))-.5)+.03*(n3(d*11.+uSeed-uTime*5.)-.5));
${VERT_TAIL}`, /* glsl */ `
uniform float uSeed, uGone;
void main() {
  vec3 d = normalize(vP);
  float face = abs(dot(normalize(vN),normalize(vV)));
  float n = fbm(d*2.7+uSeed+vec3(0.,-uTime*1.3,0.)), grain = n3(d*8.+uSeed-uTime*2.);
  if (n3(d*5.+uSeed*2.) < uGone*1.15-.08) discard;
  // 하얀 심에서 색 테로 번지는 기의 공. 표면을 감아 도는 결이 심의 가장자리를 소용돌이로 찢는다
  float turn = atan(d.x,d.z)/6.2831853*3.+d.y*2.2-uTime*1.5+(n-.5)*.7;
  float lane = abs(fract(turn)-.5)*2.;
  float tone = face+.26*(lane-.5)*(1.-face*.5)+.2*(n-.5)+.08*(grain-.5);
  vec3 col = tone > .66 ? uHot : tone > .5 ? mix(uWarm,uHot,.45) : tone > .32 ? uWarm : tone > .15 ? uDeep : uInk;
  // 결을 따라 달리는 가는 붓자국
  if (lane < .07 && tone > .3) col = tone > .66 ? uWarm : uHot;
  // 겉을 기는 번개
  float beat = floor(uTime*17.);
  float bolt = abs(fbm(d*3.4+uSeed+beat*2.7)-.5);
  if (bolt < .009) col = tone > .66 ? uWarm : uHot;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}

/** 2인: 돔이 쪼그라든 한 점에서 뻗는 십자 섬광(카메라를 본다). */
function makeCross(): Part {
  return part(new THREE.PlaneGeometry(2, 2), { uAge: { value: 0 } }, BILLBOARD, /* glsl */ `
uniform float uAge;
void main() {
  vec2 p = abs(vUv*2.-1.);
  float open = 1.-pow(1.-min(1.,uAge*5.),3.), thin = 1.-smoothstep(.25,1.,uAge);
  // 가로가 긴 네 갈래 별: 팔은 가늘고 가운데가 볼록하다
  float d = pow(p.x/max(.01,open),.52)+pow(p.y/max(.01,open*.62),.52)+.05*(n3(vec3(vUv*24.,uTime*9.))-.5);
  float w = .97*(.35+.65*thin);
  if (d > w || thin <= 0.) discard;
  float k = d/w;
  gl_FragColor = vec4(k < .8 ? uHot : k < .9 ? uWarm : k < .965 ? uDeep : uInk, 1.);
  ${FRAG_TAIL}`);
}

/** 3인: 폭심을 가르는 빛줄기 하나. scale = 반길이, 반폭. 뭉게구름에 묻히지 않게 화면 자리는 그대로 두고 눈앞으로 당겨 그린다. */
function makeScar(): Part {
  return part(new THREE.PlaneGeometry(2, 2, 1, 1), { uTurn: { value: 0 }, uDraw: { value: 0 }, uGone: { value: 0 }, uSeed: { value: 0 } }, /* glsl */ `
uniform float uTurn;
void main() {
  vP = position; vUv = uv; vN = vec3(0.,0.,1.); vV = vN;
  vec4 mv = modelViewMatrix*vec4(0.,0.,0.,1.);
  vec2 r = position.xy*vec2(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz));
  float c = cos(uTurn), s = sin(uTurn);
  mv.xy += vec2(c*r.x-s*r.y,s*r.x+c*r.y);
  mv.xyz *= .3;
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`, /* glsl */ `
uniform float uDraw, uGone, uSeed;
void main() {
  float x = vUv.x*2.-1., y = abs(vUv.y*2.-1.), run = vUv.x;
  if (run > uDraw) discard;
  float w = pow(max(0.,1.-x*x),.8)*(1.-uGone);
  w *= smoothstep(0.,.12,uDraw-run+.02);
  float n = n3(vec3(x*9.-uTime*14.,vUv.y*2.,uSeed));
  float k = y/max(.001,w)+.3*(n-.5);
  if (w < .01 || k > 1.) discard;
  gl_FragColor = vec4(k < .5 ? uHot : k < .74 ? uWarm : k < .9 ? uDeep : uInk, 1.);
  ${FRAG_TAIL}`);
}

/** 명중 연출 전체 길이(실제 초). */
export const NOVA_SECONDS = 3;

/** 덩이 하나의 자리. lumpsAt이 덩이마다 다시 채운다. */
interface Lump { life: number; size: number; x: number; y: number; z: number; glow: number; slot: number; }

/** 3인의 세 폭심: 화면 오른쪽(+)·안쪽(-) 자리와 크기(반지름의 몫). 터지는 때는 NOVA_BEATS[3]. */
const TRIAD = [[-.92, .12, .62], [.95, .02, .66], [0, -.3, 1]] as const;
/** 3인의 빛줄기가 그어지는 때(명중한 뒤 초)와 기울기(라디안). */
const SCARS = [[.02, .5], [.1, -.44], [.18, 1.42]] as const;
/** 2인의 돔이 쪼그라들기 시작하는 때(부풀기 시작한 뒤 초). 다 쪼그라든 때가 NOVA_BEATS[2]의 두 번째 박자다. */
const COLLAPSE = .92;

export class UnionNova {
  /** 터지는 모양(인원수) */
  kind: 2 | 3 | 4 = 3;
  private readonly group = new THREE.Group();
  private readonly lumps = makeLumps();
  private readonly embers = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({ fog: false }), 48);
  private readonly shells = [makeShell(), makeShell(), makeShell()];
  private readonly rays = [makeRays(), makeRays(), makeRays()];
  private readonly skirts = [makeSkirt(), makeSkirt(), makeSkirt()];
  private readonly rings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly halos: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly pillar = makePillar();
  private readonly cracks = makeCracks();
  private readonly dome = makeDome();
  private readonly cross = makeCross();
  private readonly scars = SCARS.map(makeScar);
  private readonly helix = new SpiritRays(CLASS_ORDER);
  private readonly lump: Lump = { life: 0, size: 0, x: 0, y: 0, z: 0, glow: 0, slot: 0 };
  private readonly m = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly e = new THREE.Euler();
  private seed = 1;
  private radius = 15;
  private air = false;

  constructor(private readonly stage: Stage) {
    const flat = flatRing();
    for (let i = 0; i < 3; i++) { this.rings.push(ring(flat)); this.halos.push(ring(flat)); }
    this.cracks.mesh.renderOrder = -1;
    // 광선은 뒤(+z)로 뻗는 모양이라 하늘로 세운다
    this.helix.mesh.rotation.x = -Math.PI / 2;
    this.helix.mesh.material.uniforms.uTime = clock;
    this.embers.frustumCulled = false;
    this.group.add(this.lumps.mesh, this.embers, this.pillar.mesh, this.cracks.mesh, this.dome.mesh, this.cross.mesh, this.helix.mesh, ...this.rings, ...this.halos,
      ...[...this.shells, ...this.rays, ...this.skirts, ...this.scars].map((x) => x.mesh));
    this.group.visible = false;
    stage.origin.add(this.group);
  }

  get active(): boolean { return this.group.visible; }
  hide(): void { this.group.visible = false; }

  /** 폭발을 놓는다. h: 터진 높이(m), radius: 보이는 반지름(m), bearing: 날아온 방향(좌우를 화면에 맞춘다). */
  detonate(wx: number, wy: number, h: number, radius: number, id: string, members: readonly ClassId[], bearing: number): void {
    const pal = unionPalette(id);
    this.kind = members.length >= 4 ? 4 : members.length === 3 ? 3 : 2;
    this.seed = Math.random() * 40;
    this.radius = radius;
    this.air = h > radius * .8;
    this.stage.place(this.group, wx, wy, this.air ? h : 0, bearing);
    if (this.air) {
      const color = new THREE.Color();
      for (let i = 0; i < this.embers.count; i++) this.embers.setColorAt(i, color.setHex(i % 3 ? pal.hot : pal.warm));
      this.embers.instanceColor!.needsUpdate = true;
    }
    const every = [this.lumps, this.pillar, this.cracks, this.dome, this.cross, ...this.shells, ...this.rays, ...this.skirts, ...this.scars];
    every.forEach((x, i) => { paint(x.u, pal); if (x.u.uSeed) x.u.uSeed.value = this.seed + i * 3.7; });
    const u = this.lumps.u;
    (u.uShade.value as THREE.Color).setHex(pal.ink).lerp(new THREE.Color(0x63506f), .72);
    (u.uLit.value as THREE.Color).setHex(pal.warm).lerp(new THREE.Color(0xc9b4bf), .88);
    (u.uBody.value as THREE.Color[])[0].setHex(pal.warm);
    (u.uDark.value as THREE.Color[])[0].setHex(pal.deep);
    this.rings.forEach((r, i) => r.material.color.setHex([pal.hot, pal.warm, pal.deep][i]));
    this.halos.forEach((r, i) => r.material.color.setHex([pal.warm, pal.hot, pal.warm][i]));
    // 3인은 폭심마다 참여자의 색으로 터진다
    if (this.kind === 3) members.forEach((c, i) => {
      const [body, deep] = spiritTone(c), own: FxColors = { hot: 0xffffff, warm: body, deep, ink: pal.ink };
      for (const x of [this.shells[i], this.rays[i], this.skirts[i], this.scars[i]]) paint(x.u, own);
      (u.uBody.value as THREE.Color[])[i + 1].setHex(body);
      (u.uDark.value as THREE.Color[])[i + 1].setHex(deep);
      this.rings[i].material.color.setHex(body);
    });
    this.group.visible = true;
    this.at(0);
  }

  /** 명중한 뒤 t초(실제 시간), freeze: 폭발이 부풀기 시작하는 때. */
  at(t: number, freeze = 0): void {
    if (!this.group.visible) return;
    if (t >= NOVA_SECONDS) { this.group.visible = false; return; }
    for (const x of this.group.children) x.visible = false;
    const s = Math.max(0, t - freeze), R = this.radius;
    if (!this.air) {
      const c = this.cracks;
      c.mesh.visible = true;
      c.mesh.position.y = .1;
      c.mesh.scale.setScalar(R * (this.kind === 4 ? 1.8 : 1.45));
      c.u.uGrow.value = .25 + .75 * out3(s / .35);
      c.u.uAge.value = clamp01(t / NOVA_SECONDS);
    }
    if (this.kind === 2) this.ball(t, s, freeze, R);
    else if (this.kind === 3) this.triad(t, s, freeze, R);
    else this.tower(t, s, freeze, R);
    if (this.air) this.embersAt(s, R, t / NOVA_SECONDS);
    else this.lumpsAt(s, R);
  }

  // 공중 폭발은 중앙을 비우고 빛 조각만 바깥으로 퍼지다가 떨어진다.
  private embersAt(s: number, radius: number, age: number): void {
    const mesh = this.embers;
    mesh.visible = true;
    for (let i = 0; i < mesh.count; i++) {
      const a = i * 2.4 + this.seed, speed = .8 + .48 * Math.sin(i * 36.7);
      const r = radius * (.19 + speed * (1 - Math.exp(-s * 2.8)));
      this.p.set(Math.cos(a) * r, Math.sin(a) * r - radius * .12 * s * s, .38 * r * Math.sin(i * 7));
      const size = radius * .029 * (1 - age) * (1 + .32 * Math.sin(i + 17 * s));
      this.s.set(size * (1.5 + 4 * Math.exp(-s * 4)), size, size);
      this.q.setFromEuler(this.e.set(0, 0, a + s * speed));
      mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  // ── 부품 하나씩 ──

  private shell(i: number, x: number, y: number, z: number, size: number, age: number): void {
    const p = this.shells[i];
    if (!(p.mesh.visible = age > 0 && age < 1)) return;
    p.mesh.position.set(x, y, z);
    p.mesh.scale.setScalar(size);
    p.u.uAge.value = age;
  }
  private burst(i: number, x: number, y: number, z: number, size: number, age: number): void {
    const p = this.rays[i];
    if (!(p.mesh.visible = age > 0 && age < 1)) return;
    p.mesh.position.set(x, y, z);
    p.mesh.scale.setScalar(size);
    p.u.uAge.value = age;
  }
  private skirt(i: number, x: number, z: number, size: number, tall: number, age: number): void {
    const p = this.skirts[i];
    if (!(p.mesh.visible = !this.air && age > 0 && age < 1)) return;
    p.mesh.position.set(x, 0, z);
    p.mesh.scale.set(size, tall, size);
    p.u.uAge.value = age;
  }
  private wave(r: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>, x: number, y: number, z: number, size: number, opacity: number): void {
    if (!(r.visible = opacity > .01)) return;
    r.position.set(x, y, z);
    r.scale.setScalar(size);
    r.material.opacity = opacity;
  }

  // ── 2인: 공 ──

  private ball(t: number, s: number, freeze: number, R: number): void {
    const snap = NOVA_BEATS[2][1][0], fall = clamp01((s - COLLAPSE) / (snap - COLLAPSE)), after = s - snap;
    const swell = 1 - Math.exp(-s / .15);
    const size = R * (.14 + .2 * clamp01(t / Math.max(.01, freeze)) + .74 * swell + .2 * ramp(.15, COLLAPSE, s)) * (1 + .025 * Math.sin(t * 34)) * (1 - .95 * fall ** 2.4);
    const y = this.air ? 0 : Math.max(R * .16, size * .5);
    this.dome.mesh.visible = after < 0;
    this.dome.mesh.position.y = y;
    this.dome.mesh.scale.setScalar(size);
    this.dome.u.uGone.value = 0;
    this.burst(0, 0, R * .4, 0, R * (1.6 + 1.1 * swell), clamp01(t / (freeze + .55)));
    this.skirt(0, 0, 0, R * (.5 + 1.25 * out3(s / .8)), R * .3 * (1 - .4 * clamp01(s / .8)), clamp01(s / .8));
    this.wave(this.rings[0], 0, .14, 0, R * (.3 + 2.2 * out3(s / .7)), (1 - clamp01(s / .7)) ** 1.3 * +(s > 0));
    // 돔이 쪼그라들 때 둘레의 땅빛까지 빨려 든다
    this.wave(this.rings[1], 0, .2, 0, R * (2.3 * (1 - fall) ** 1.4 + .1), fall > 0 && fall < 1 ? .9 * Math.sin(Math.PI * Math.min(1, fall * 1.2 + .1)) : 0);
    this.shell(0, 0, y, 0, size * 1.09, fall > 0 ? 0 : clamp01(s / COLLAPSE) * .6);
    if (after < 0) return;
    // 한 점에서 십자로 터져 나간다
    const k = clamp01(after / .62);
    this.cross.mesh.visible = k < 1;
    this.cross.mesh.position.y = R * .3;
    this.cross.mesh.scale.setScalar(R * 3.1);
    this.cross.u.uAge.value = k;
    this.burst(1, 0, R * .3, 0, R * 1.7, clamp01(after / .5));
    this.shell(1, 0, R * .16, 0, R * (.2 + 1.65 * out3(after / .8)), clamp01(after / .8));
    this.skirt(1, 0, 0, R * (.3 + 1.7 * out3(after / .9)), R * .42 * (1 - .5 * clamp01(after / .9)), clamp01(after / .9));
    this.wave(this.rings[2], 0, .16, 0, R * (.2 + 2.9 * out3(after / .8)), (1 - clamp01(after / .8)) ** 1.3);
  }

  // ── 3인: 셋 ──

  private triad(t: number, s: number, freeze: number, R: number): void {
    SCARS.forEach(([at, turn], i) => {
      const scar = this.scars[i], b = NOVA_BEATS[3][i][0], k = clamp01((t - at) / .07), open = s - b;
      const wide = open > 0 ? 1 + 2.6 * out3(open / .1) : .8 + .5 * clamp01((t - at) / (freeze + b));
      scar.mesh.visible = k > 0 && open < .42;
      scar.mesh.position.y = this.air ? 0 : R * .48;
      scar.mesh.scale.set(R * 2.9, R * .075 * wide, 1);
      scar.u.uTurn.value = turn;
      scar.u.uDraw.value = k * 1.03;
      scar.u.uGone.value = clamp01(open / .42) ** 1.5;
    });
    TRIAD.forEach(([x, z, size], i) => {
      const a = s - NOVA_BEATS[3][i][0], r = R * size, y = this.air ? 0 : r * .16, px = x * R, pz = z * R;
      if (a <= 0) return;
      const grow = 1 - Math.exp(-a / .11);
      this.shell(i, px, y, pz, r * (.25 + .85 * grow + .35 * out3(a / .8)), clamp01(a / .8));
      this.burst(i, px, y + r * .3, pz, r * (1.5 + .9 * grow), clamp01(a / .5));
      this.skirt(i, px, pz, r * (.35 + 1.25 * out3(a / .8)), r * .36 * (1 - .4 * clamp01(a / .8)), clamp01(a / .8));
      this.wave(this.rings[i], px, .14 + i * .05, pz, r * (.3 + 2.3 * out3(a / .75)), (1 - clamp01(a / .75)) ** 1.3);
    });
  }

  // ── 4인: 탑 ──

  private tower(t: number, s: number, freeze: number, R: number): void {
    const y = this.air ? 0 : R * .1, again = s - NOVA_BEATS[4][1][0], grow = 1 - Math.exp(-s / .13);
    this.shell(0, 0, y, 0, R * (.16 + .2 * clamp01(t / Math.max(.01, freeze)) + .84 * grow), Math.max(.001, clamp01(s / .72)));
    this.shell(1, 0, y, 0, R * (.3 + 1.5 * out3((s - .1) / .85)), clamp01((s - .1) / .85));
    this.burst(0, 0, R * .3, 0, R * (1.9 + 1.3 * grow), clamp01(t / (freeze + .55)));
    this.skirt(0, 0, 0, R * (.35 + 1.4 * out3(s / .8)), R * .4 * (1 - .4 * clamp01(s / .8)), clamp01(s / .8));
    // 하늘을 뚫는 기둥: 가늘게 꽂혔다가 두 번째로 터질 때 한 번 더 굵어진다
    const beam = clamp01((s - .03) / 2.15), kick = again > 0 ? Math.exp(-again / .25) : 0;
    this.pillar.mesh.visible = !this.air && beam > 0 && beam < 1;
    this.pillar.mesh.scale.set(R * (.12 + .2 * out3(beam * 8) + .12 * kick - .1 * beam), R * 9 * out3(beam * 12) + .01, 1);
    this.pillar.u.uAge.value = beam;
    // 네 신수의 색 광선이 기둥을 감고 치솟는다
    if (!this.air) {
      CLASS_ORDER.forEach((_, i) => this.helix.head(i, Math.cos(i * Math.PI / 2 + s * 3) * 7.2, Math.sin(i * Math.PI / 2 + s * 3) * 7.2, 0, 1));
      // 광선의 감김은 길이마다 정해져 있다: 크게 늘려 기둥을 성큼성큼 감게 한다
      const big = R / 9;
      this.helix.mesh.scale.setScalar(big);
      this.helix.set(1, ramp(.02, .5, s), R * (.3 + .07 * kick) / big, R * 6.5 / big, ramp(1.55, 2.2, s));
    }
    // 기둥을 따라 층층이 퍼지는 고리
    this.halos.forEach((r, i) => {
      const k = clamp01((s - .16 - i * .13) / .95);
      this.wave(r, 0, R * (1.15 + i * .8), 0, R * (.3 + (1.25 - i * .22) * out3(k)), k > 0 && !this.air ? (1 - k) ** 1.1 : 0);
    });
    this.rings.forEach((r, i) => {
      const k = clamp01((i < 2 ? s - i * .07 : again) / (.7 + i * .15));
      this.wave(r, 0, .14 + i * .05, 0, R * (.3 + (2.5 + i * .5) * out3(k)), k > 0 ? (1 - k) ** 1.3 : 0);
    });
    if (again <= 0) return;
    this.shell(2, 0, y, 0, R * (.7 + 1.25 * out3(again / .8)), clamp01(again / .8));
    this.burst(1, 0, R * .55, 0, R * 2.3, clamp01(again / .5));
    this.skirt(1, 0, 0, R * (.6 + 1.7 * out3(again / .95)), R * .5 * (1 - .45 * clamp01(again / .95)), clamp01(again / .95));
  }

  // ── 뭉게구름 ──

  private lumpsAt(s: number, R: number): void {
    const d = this.lumps.data, o = this.lump, seed = this.seed;
    for (let i = 0; i < LUMPS; i++) {
      const j = rnd(i, seed), k = rnd(i, seed + 1), l = rnd(i, seed + 2);
      o.x = o.y = o.z = o.glow = o.slot = o.life = o.size = 0;
      if (this.kind === 2) this.sweep(i, s - NOVA_BEATS[2][1][0], R, j, k, l);
      else if (this.kind === 3) this.trefoil(i, s, R, j, k, l);
      else this.mushroom(i, s, R * 1.12, j, k, l);
      const on = o.life > 0 && o.life < 1;
      this.p.set(o.x, o.y, o.z);
      this.q.setFromEuler(this.e.set(j * 6 + s * (.5 - k), k * 6, l * 6 + s * .4 * (.5 - j)));
      this.lumps.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.setScalar(on ? o.size * (1 - .75 * ramp(.6, 1, o.life)) : 0)));
      d.setXYZ(i, j, clamp01(o.life), o.glow * ramp(1, .5, o.life));
      this.lumps.slot.setX(i, o.slot);
    }
    this.lumps.mesh.visible = true;
    d.needsUpdate = true;
    this.lumps.slot.needsUpdate = true;
    this.lumps.mesh.instanceMatrix.needsUpdate = true;
  }

  /** 2인: 섬광이 지나간 자리에서 낮게 땅을 쓸며 멀리 퍼지는 고리 두 겹. 위로는 솟지 않는다. */
  private sweep(i: number, s: number, R: number, j: number, k: number, l: number): void {
    const o = this.lump, outer = i < 62, n = outer ? i / 62 : (i - 62) / (LUMPS - 62), t = s - .05 * j;
    const a = n * Math.PI * 2 + j * .4, r = R * (outer ? .2 + (1.35 + .3 * k) * out3(t / .95) : .1 + (.62 + .25 * k) * out3(t / .8));
    o.life = t / (outer ? .85 + .5 * k : 1.1 + .5 * k);
    o.x = Math.cos(a) * r; o.z = Math.sin(a) * r;
    o.y = R * (.05 + (outer ? .13 : .1) * l * out3(t / .7)) + (this.air ? (j - .5) * R * .8 : 0);
    o.size = R * (outer ? .07 + .09 * l : .09 + .1 * l) * (.3 + .7 * out3(t / .35));
    o.glow = .9 * (1 - out3(t / .9));
  }

  /** 3인: 폭심 셋이 저마다 제 색의 둥근 불덩이로 부푼다. 가운데가 가장 크다. */
  private trefoil(i: number, s: number, R: number, j: number, k: number, l: number): void {
    const o = this.lump, c = i < 30 ? 0 : i < 60 ? 1 : 2, n = c === 2 ? (i - 60) / (LUMPS - 60) : (i % 30) / 30;
    const [x, z, size] = TRIAD[c], r = R * size, t = s - NOVA_BEATS[3][c][0] - .07 * j, a = n * Math.PI * 2 * 2.6 + j;
    if (n < .4) {
      const out = r * (.25 + (.55 + .5 * k) * out3(t / 1.05));
      o.life = t / (1.05 + .7 * k);
      o.x = Math.cos(a) * out; o.z = Math.sin(a) * out;
      o.y = r * (.05 + .14 * l * out3(t / .8));
      o.size = r * (.1 + .11 * l) * (.35 + .65 * out3(t / .4));
      o.glow = .7 * (1 - out3(t / 1.1));
    } else {
      // 위로 둥글게 부푸는 봉우리
      const lift = (n - .4) / .6, out = r * (.12 + .5 * Math.sin(Math.PI * (.25 + .75 * lift))) * out3(t / .5);
      o.life = t / (1.5 + .7 * l);
      o.x = Math.cos(a) * out; o.z = Math.sin(a) * out;
      o.y = r * (.14 + (.2 + .85 * lift) * out3(t / .85));
      o.size = r * (.17 + .13 * k) * (.25 + .75 * out3(t / .32));
      o.glow = 1 - out3(t / 1.35);
    }
    o.x += x * R; o.z += z * R; o.slot = c + 1;
    if (this.air) o.y -= r * .4;
  }

  /** 4인: 바닥을 구르는 고리(40) → 폭심 덩이(20) → 솟는 기둥(18) → 높이 피는 버섯 갓(26). */
  private mushroom(i: number, s: number, R: number, j: number, k: number, l: number): void {
    const o = this.lump;
    if (i < 40) {
      const t = s - .02 - .14 * j, big = i % 4 === 0, a = (i / 40) * Math.PI * 2 + j * .6, r = R * (.25 + (.62 + .62 * k) * out3(t / 1.15));
      o.life = t / (.95 + .75 * k);
      o.x = Math.cos(a) * r; o.z = Math.sin(a) * r;
      o.y = R * (.04 + (big ? .16 : .09) * (.4 + l) * out3(t / .8)) + (this.air ? (j - .5) * R : 0);
      o.size = R * (big ? .13 + .07 * l : .06 + .08 * l) * (.35 + .65 * out3(t / .45));
      o.glow = .6 * (1 - out3(t / 1.1));
    } else if (i < 60) {
      const t = s - .1 * j, a = j * 40 + i, r = R * .4 * Math.sqrt(k) * out3(t / .3);
      o.life = t / (1.45 + .7 * l);
      o.x = Math.cos(a) * r; o.z = Math.sin(a) * r;
      o.y = R * (.1 + (.12 + .45 * l) * out3(t / .55));
      o.size = R * (.15 + .17 * k) * (.25 + .75 * out3(t / .28));
      o.glow = 1 - out3(t / 1.25);
    } else if (i < 78) {
      const n = (i - 60) / 18, t = s - .1 - .28 * n, a = i * 2.4 + t * 1.2, r = R * (.07 + .12 * k);
      o.life = t / (1.8 + .55 * l);
      o.x = Math.cos(a) * r; o.z = Math.sin(a) * r;
      o.y = R * (.2 + (.25 + 1.15 * n) * out3(t / 1.3));
      o.size = R * (.1 + .1 * j) * (.3 + .7 * out3(t / .4));
      o.glow = .9 * (1 - out3(t / 1.35));
    } else {
      const t = s - .14 - .14 * j, a = ((i - 78) / 26) * Math.PI * 4 + k, r = R * (.1 + .85 * out3((t - .1) / 1.3)) * (.35 + .65 * l);
      o.life = t / (2 + .5 * k);
      o.x = Math.cos(a) * r; o.z = Math.sin(a) * r;
      o.y = R * (.35 + (1.3 + .3 * j) * out3(t / 1.15) - .2 * l * l);
      o.size = R * (.19 + .16 * j) * (.3 + .7 * out3(t / .6));
      o.glow = 1 - out3(t / 1.5);
    }
  }
}
