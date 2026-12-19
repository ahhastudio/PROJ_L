// 날아가는 기술의 모양: 검기(푸른 참격), 빛의 물결(별과 날개), 화살(가는 빛과 꼬리), 파이어볼(불덩이와 불빛), 합동기(네 색 빛줄기가 나선으로 감긴 덩어리).
// 모두 원점을 기술 위치로 하는 Group이고 앞은 -z. 부르는 쪽이 Stage.place로 높이 height에 놓고 방위로 돌린다.
import * as THREE from 'three';
import { glowTexture } from './toon';
import { ICE_BLADE, makeArrowhead, makeBeam, makeCurrent, makeFlyingFire, makeHolyWave, makeSlash } from './toon-fx';
import type { SpiritFusion } from './spirit-fusion';
import { BEASTS, BeastPack } from './beasts';
import { BODY_HEIGHT, makeUnionBody, type UnionBody } from './union-bodies';
import { CLASS_ORDER } from '../sim/types';
import { guardianAngle } from '../beast-phase';
import { chaseView } from '../chase';
import type { ClassId, Projectile, ShotClass } from '../sim/types';

// ── 형상 ──────────────────────────────────────────────────────────

/** 십자로 엇갈린 두 장의 꼬리 띠(+z 방향으로 length, 끝으로 갈수록 가늘고 어두워진다). */
export function trailGeometry(length: number, width: number): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [];
  const quad = (ax: number, ay: number) => {
    pos.push(-ax, -ay, 0, ax, ay, 0, 0, 0, length);
    col.push(1, 1, 1, 1, 1, 1, 0, 0, 0);
  };
  quad(width, 0);
  quad(0, width);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// ── 날아가는 기술 모양 ────────────────────────────────────────────

export interface ProjVisual {
  cls: ShotClass; group: THREE.Group; height: number; anim: THREE.Object3D[]; lastD: number; lastX: number;
  /** 속도감: 뒤로 길게 늘어나는 빛 꼬리(Effects가 붙인다) */
  streak?: THREE.Mesh;
  current?: THREE.Mesh;
  /** 4인 광선의 입체 꼬리 길이 배율. */
  beamTail?: THREE.IUniform<number>;
  /** 마왕 피격 후 경과 시간(초). 비행 중과 성문에서는 0. */
  beamImpactAge?: THREE.IUniform<number>;
  /** 보이는 남은 힘 1..0(실제 값을 부드럽게 따라간다) */
  life?: number;
  powerAt?: number;
  energy?: THREE.IUniform<number>;
  /** 땅에 비치는 빛(Effects가 붙인다) */
  light?: THREE.Mesh;
  /** 합동기: 신수들과 튀어나온 뒤 흐른 시간(초). 끝났거나 쓰지 않으면 Infinity */
  beasts?: BeastPack;
  /** 합동기: 그 조합의 몸(setUnionBody가 고른다)과 커진 몫 */
  body?: UnionBody;
  bodies?: Map<string, UnionBody>;
  grown?: number;
  /** 좌우로 꺾느라 튼 각(라디안)과 지난 프레임에 벗어나 있던 거리(m) */
  yaw?: number;
  lastLane?: number;
  /** 화살의 좌우 흔들림: 지금 획의 번호와 진행(획 단위), 지난 프레임의 d와 시각 */
  bolt?: { index: number; phase: number; lastD: number; lastT: number };
  age?: number;
  /** 단독 풀차지의 신수 추격과 합류 후 잔광. */
  fusion?: SpiritFusion;
  /** 합동기: 튀어나오는 신수들, 나선이 터져 나갔는가, 다음 맥박까지 남은 시간(초), 지금 자리 */
  beastList?: readonly ClassId[];
  burst?: boolean;
  beatIn?: number;
  wx?: number;
  wy?: number;
  bearing?: number;
}

function makeSword(): ProjVisual {
  const group = makeSlash(ICE_BLADE);
  const current = makeCurrent('sword');
  group.add(current);
  return { cls: 'sword', current, group, height: 1.02, anim: [], lastD: 0, lastX: 0 };
}

function makeLight(): ProjVisual {
  const { wave, seal } = makeHolyWave();
  const current = makeCurrent('priest');
  wave.add(current);
  return { cls: 'priest', current, group: wave, height: 0, anim: [seal], lastD: 0, lastX: 0 };
}

/** 검기의 배율: 폭은 실제로 베는 폭, 높이와 길이는 폭·카메라 거리(view)·세기(might)에 맞춰 커진다. 남은 힘과 관계없이 판정 폭을 유지한다. */
export function setWaveScale(v: ProjVisual, halfWidth: number, size: number, view: number, might = 1): void {
  // 앞을 가리지 않게 높이는 상한을 둔다
  const k = Math.min(1.9, (0.75 + halfWidth * 0.13) * might * size) * Math.sqrt(view);
  const width = halfWidth * size;
  // 폭이 좁을 때도 고속 추적 배율 때문에 칼날이 길쭉한 화살 모양이 되지 않는다.
  if (v.cls === 'sword') {
    v.group.scale.set(width, Math.min(1.4, k), Math.min(width * 0.55, k));
    return;
  }
  v.group.scale.set(width, k, k);
  if (v.cls === 'priest') v.anim[0].scale.x = width > 0 ? k / width : 1;
}

/** 수평 추적 때만 확대된 형상의 아랫면과 지면 사이에 간격을 둔다.
 * 발사구에서 자연스럽게 분리한 뒤에는 카메라의 후퇴량과 함께 상한에 도달한다. */
export function flightLift(v: ProjVisual, distance: number, view: number): number {
  if (v.cls === 'union') return 0; // 합동기는 각 기술의 minHeight와 관통 구도를 유지한다.
  const gap = .36 + .72 * (view - 1);
  const scale = v.group.scale.y;
  let lift = gap;
  if (v.cls === 'mage') lift = Math.max(gap, .94 * scale + gap - v.height);
  if (v.cls === 'archer') lift = Math.max(gap, .59 * scale * v.anim[1].scale.y + gap - v.height);
  if (v.cls === 'priest') lift *= .58; // 날개와 문양 자체가 이미 지면 위에 있다.
  return lift * THREE.MathUtils.smoothstep(distance, 6, 42);
}

/** 비행 중에는 밝기와 잔광만 약해진다. 재사용한 기술의 새 재질도 같은 값을 보게 한다. */
export function bindEnergy(v: ProjVisual): void {
  const energy = v.energy ??= { value: 1 };
  energy.value = 1;
  // 신수의 잔광은 따로 감쇠한다. 풀에서 재사용할 때 그 밝기가 발사체까지 바뀌지 않도록 한다.
  for (const child of v.group.children) {
    if (child === v.beasts?.group || child === v.fusion?.group) continue;
    child.traverse(o => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial && o.material.uniforms.uEnergy) {
        o.material.uniforms.uEnergy = energy;
      }
    });
  }
}

export function flightEnergy(v: ProjVisual, remaining: number, now: number): number {
  const dt = Math.max(0, now - (v.powerAt ?? now));
  v.powerAt = now;
  const life = THREE.MathUtils.damp(v.life ?? 1, remaining, 10, dt);
  v.life = life;
  return v.energy!.value = THREE.MathUtils.smoothstep(life, 0, 0.95);
}

/** 업그레이드한 힘에 따른 기술의 크기: 기본 힘에서 1, 두 배가 될 때마다 조금씩, 두 배까지. */
export function mightOf(power: number, base: number): number {
  return Math.max(1, Math.min(2, 1 + 0.09 * Math.log2(Math.max(1, power / base))));
}

// 흔들리며 나는 화살이 지나가는 꼭짓점. 첫 획은 발사점에서 출발한다.
const corner = (index: number) => index === 0 ? 0 : index % 2 ? -1 : 1;

/** 좌우로 흔들리며 나는 화살: span(m)만큼 양옆을 번갈아 찍으며 화살촉을 꺾는 쪽으로 돌린다. 발사선 기준 화면상 옆 차이(m)를 돌려준다. */
export function arrowStroke(v: ProjVisual, p: Projectile, speed: number, chase: boolean, span: number, clock: number): number {
  // 꺾는 각도는 화면에서 45°로 보이게 한다: 뒤에서 내려다보는 추적 카메라에서는 앞으로 간 거리가 (거리/높이)만큼
  // 눌려 보이므로 그만큼 더 앞으로 가며 꺾어야 옆으로 누운 화살이 되지 않는다. 아주 빨라져도 한 번 꺾는 데
  // 최소 ZIG_SECONDS가 걸려 한 프레임에 한 획을 넘어 좌우로 떨지 않는다.
  const b = v.bolt!;
  const c = chaseView(speed), squash = chase ? THREE.MathUtils.clamp((c.back + c.ahead) / c.up, 1, 6) : 1;
  const stride = 2 * Math.max(0.5, span) * squash;
  if (b.index < 0) { b.index = 0; b.phase = 0; b.lastD = p.d; b.lastT = clock; }
  const advance = Math.max(0, p.d - b.lastD) / stride, dt = Math.max(0, clock - b.lastT);
  b.lastD = p.d; b.lastT = clock;
  b.phase += Math.min(advance, dt / ZIG_SECONDS);
  const index = Math.floor(b.phase), t = b.phase - index;
  const from = corner(index) * span, to = corner(index + 1) * span;
  b.index = index;
  const x = THREE.MathUtils.lerp(from, to, t);
  // 촉을 회전축으로 두고 깃털 꼬리는 그 뒤에서 함께 돈다.
  const grade = Math.hypot(1, p.slope);
  v.anim[1].rotation.y = -Math.atan2(to - from, stride * grade);
  const flare = index ? Math.max(0, 1 - t * 4) : 0;
  v.anim[0].scale.setScalar(ARROW_GLOW + 1.7 * flare);
  return (p.lane ?? p.x) + x - p.x;
}

/** 곧게 나는 화살(보조 화살·튕긴 화살): 흔들림 없이 촉이 정면을 본다. 발사선 기준 화면상 옆 차이(m)를 돌려준다. */
export function arrowStraight(v: ProjVisual, p: Projectile): number {
  v.anim[1].rotation.y = 0;
  v.anim[0].scale.setScalar(ARROW_GLOW);
  return (p.lane ?? p.x) - p.x;
}
const ZIG_SECONDS = 0.3;
const ARROW_GLOW = 4.1;
/** 굵은 활시위(look.thick)의 화살 굵기 배율 */
export const THICK_ARROW = 1.4;

/** 화살 뒤로 끌리는 짧은 깃털 잔상: 촉 뒤의 깃 두 쌍과, 끝으로 갈수록 어두워져 사라지는 십자 띠. 앞은 -z, 촉 끝이 원점. */
function makeFeatherTail(color: number, length: number, width: number): THREE.Mesh {
  const start = 4.4;
  const pos: number[] = [], col: number[] = [];
  // 깃: 촉 뒤에서 양옆·위아래로 비스듬히 벌어진 네 장
  for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    pos.push(0, 0, start, ax * width, ay * width, start + .7, ax * width * .8, ay * width * .8, start + 1.5);
    pos.push(0, 0, start, ax * width * .8, ay * width * .8, start + 1.5, 0, 0, start + 1.2);
    col.push(1, 1, 1, .8, .8, .8, .55, .55, .55, 1, 1, 1, .55, .55, .55, .7, .7, .7);
  }
  const ribbon = trailGeometry(length, width * .55).translate(0, 0, start + .6);
  pos.push(...ribbon.getAttribute('position').array);
  col.push(...Array.from(ribbon.getAttribute('color').array, c => c * .8));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
    color, vertexColors: true, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  return mesh;
}

/** 화살: 빛의 화살촉, 짧은 깃털 잔상(또는 매 깃털 꼬리), 둘레의 빛. anim = [빛, 화살(촉과 꼬리), 깃털 꼬리, 매 깃털 꼬리]. */
function makeArrow(): ProjVisual {
  const group = new THREE.Group(), arrow = new THREE.Group();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x407dff, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  const feathers = makeFeatherTail(0x8fc8ff, 2.4, .42);
  const hawk = makeFeatherTail(0xffc06a, 4.6, .78);
  hawk.visible = false;
  arrow.add(makeArrowhead(), feathers, hawk);
  group.add(arrow, glow);
  return { cls: 'archer', group, height: 1.2, anim: [glow, arrow, feathers, hawk], bolt: { index: -1, phase: 0, lastD: 0, lastT: 0 }, lastD: 0, lastX: 0 };
}

/** 보스에 박힌 화살(Siege Pin): 촉 끝이 원점, 깃털이 +z 뒤로 비스듬히 솟는다. 부르는 쪽이 박힌 자리에 놓고 쏜 방위로 돌린다. */
export function makePinnedArrow(): THREE.Group {
  const group = new THREE.Group(), tilt = new THREE.Group();
  tilt.add(makeArrowhead(), makeFeatherTail(0x8fc8ff, 1.2, .42));
  tilt.rotation.x = -.45;
  tilt.scale.setScalar(.42);
  group.add(tilt);
  return group;
}

/** 후방 카메라를 가리지 않도록 폭보다 높이를 완만하게 키운다. thick이면 화살이 1.4배 굵다. */
export function setArrowWidth(v: ProjVisual, halfWidth: number, thick = false): void {
  // 중심 화살촉과 잔광은 따로 제한한다.
  const width = Math.min(1.95, 1 + .49 * Math.max(0, halfWidth - .5));
  v.anim[1].scale.set(width * (thick ? THICK_ARROW : 1), Math.min(Math.sqrt(width), 1.38), 1);
  v.height = Math.min(Math.max(1.2, 0.35 + halfWidth * 0.45), 1.9);
}

/** 매 깃털 꼬리(look.tail)를 달면 기본 깃털 잔상 대신 길고 넓은 금빛 꼬리가 끌린다. */
export function setArrowTail(v: ProjVisual, hawk: boolean): void {
  v.anim[2].visible = !hawk;
  v.anim[3].visible = hawk;
}

function makeFireball(): ProjVisual {
  const group = new THREE.Group();
  const glowMat = (color: number, additive: boolean) => new THREE.SpriteMaterial({
    map: glowTexture(), color, depthWrite: false, fog: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const outer = new THREE.Sprite(glowMat(0xff7a20, true));
  const { core, tail } = makeFlyingFire();
  core.scale.setScalar(.85);
  const halo = new THREE.Sprite(glowMat(0xffb040, true));
  halo.scale.setScalar(3.2);
  group.add(outer, tail, core, halo);
  const current = makeCurrent('mage');
  group.add(current);
  return { cls: 'mage', current, group, height: 1.6, anim: [core, halo, outer, tail], lastD: 0, lastX: 0 };
}

/** 합동기의 네 색(직업 순서): 저마다의 신수의 빛. */
const UNION_COLORS = CLASS_ORDER.map((c) => BEASTS[c].light);
/** 점들을 따라가는 관: 처음 굵기 radius에서 끝으로 갈수록 0까지 가늘어진다(both면 처음도 뾰족하게). */
function taperedTube(pts: THREE.Vector3[], radius: number, both = false): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts), seg = 64, sides = 6;
  const g = new THREE.TubeGeometry(curve, seg, radius, sides, false);
  const p = g.getAttribute('position');
  const c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    curve.getPointAt(i / seg, c);
    for (let j = 0; j <= sides; j++) {
      const at = i * (sides + 1) + j;
      v.fromBufferAttribute(p, at).sub(c).multiplyScalar((1 - i / seg) ** (both ? 1.4 : 0.8) * (both ? Math.min(1, 0.05 + (i / seg) * 5) : 1)).add(c);
      p.setXYZ(at, v.x, v.y, v.z);
    }
  }
  return g;
}

/** 4인기는 합체 후 광선의 폭과 신수 궤도를 함께 넓힌다. */
export const SQUAD_BEAM_WIDTH = 3.35, SQUAD_ORBIT = 4.85;
/** 합동기 나선 반지름(m)과 감긴 길이(m). */
export const UNION_SPIRAL_RADIUS = 1.6;
const UNION_INK = 0x2b1a20;
const UNION_SPIRAL_LENGTH = 7;

/**
 * 합동기: 금빛 줄기 둘레로 참여자 색 빛줄기(팔, 직업 순서. setUnionArms로 고른다)가 나선으로 감겨 뒤로 끌린다. anim[0]은 나선 묶음(Effects가 앞축으로 돌린다),
 * anim[1]은 바깥 빛(맥동), anim[2]는 줄기와 송곳 머리, anim[3]은 충격 고리.
 */
function makeUnion(): ProjVisual {
  const group = new THREE.Group();
  const spin = new THREE.Group();
  const steps = 40;
  for (let c = 0; c < UNION_COLORS.length; c++) {
    const arm = new THREE.Group();
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      // 송곳 끝에서 벌어졌다가 뒤로 휘날리는 소용돌이
      const a = -k * Math.PI * 2.1;
      const r = UNION_SPIRAL_RADIUS * (0.3 + 0.8 * Math.sin(Math.min(1, k * 2) * Math.PI / 2) + 0.15 * k);
      pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, k * UNION_SPIRAL_LENGTH - 2.4));
    }
    // 먹선을 두른 굵은 색 줄기, 뒤로 갈수록 가늘어진다
    for (const [radius, color, side] of [[0.38, UNION_COLORS[c], THREE.FrontSide], [0.45, UNION_INK, THREE.BackSide]] as const) {
      const mat = new THREE.MeshBasicMaterial({ color, side, fog: false });
      arm.add(new THREE.Mesh(taperedTube(pts, radius, true), mat));
    }
    spin.add(arm);
  }
  const core = new THREE.Group();
  core.add(makeDrill());
  // 뒤로 밀려나며 퍼지는 충격 고리
  const rush = new THREE.Group();
  for (let i = 0; i < RUSH_RINGS; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.045, 5, 40), new THREE.MeshBasicMaterial({ color: UNION_COLORS[i % UNION_COLORS.length], transparent: true, depthWrite: false, fog: false }));
    rush.add(ring);
  }
  const beamTail = { value: 1 }, beamImpactAge = { value: 0 };
  const beam = makeBeam({ hot: 0xfffbe0, warm: 0xffe25a, deep: 0xff9a1f, ink: UNION_INK }, 9, beamTail, beamImpactAge);
  beam.scale.set(0.94, 0.94, 1);
  core.add(beam);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffd88a, blending: THREE.AdditiveBlending, opacity: 0.3, depthWrite: false, fog: false }));
  halo.scale.setScalar(2.6);
  const beasts = new BeastPack();
  group.add(spin, core, halo, rush, beasts.group);
  return { cls: 'union', group, height: BODY_HEIGHT, anim: [spin, halo, core, rush], beamTail, beamImpactAge, lastD: 0, lastX: 0, beasts, age: Infinity, bodies: new Map() };
}

/** 앞을 뚫는 송곳: 하얗게 달군 뿔에 먹선 나사날이 감긴다. */
function makeDrill(): THREE.Group {
  const g = new THREE.Group(), L = 4.2, R = 1.25;
  for (const [grow, color, side] of [[1, 0xfff6cf, THREE.FrontSide], [1.14, UNION_INK, THREE.BackSide]] as const) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(R * grow, L * grow, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, side, fog: false }));
    cone.position.z = -L / 2 + 0.4;
    g.add(cone);
  }
  for (let blade = 0; blade < 2; blade++) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 30; i++) {
      const k = i / 30, a = blade * Math.PI + k * Math.PI * 4, r = R * 1.05 * (1 - k);
      pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0.4 - k * L));
    }
    g.add(new THREE.Mesh(taperedTube(pts, 0.2), new THREE.MeshBasicMaterial({ color: blade ? 0xff8a1f : UNION_INK, fog: false })));
  }
  return g;
}

/** 광선이 합쳐질 때부터 왕좌까지 광선의 심과 바깥 잔광을 함께 잇는다. */
export function setRushTrail(v: ProjVisual, amount: number): void {
  if (v.beamTail) v.beamTail.value = THREE.MathUtils.lerp(1, 7, amount);
  if (v.streak) {
    v.streak.visible = amount > 0;
    v.streak.scale.set(SQUAD_BEAM_WIDTH, 1, THREE.MathUtils.lerp(9, 48, amount));
  }
}

/** 충격 고리의 수. */
const RUSH_RINGS = 5;

/** 나선이 나는 동안의 움직임: 맥박치듯 부풀며 빠르게 돌고, 고리가 뒤로 밀려난다. */
export function animateRush(v: ProjVisual, t: number, twist: number, width = 1, steady = false): void {
  const beat = steady ? 0 : Math.max(0, 1 - ((t * 2.2) % 1) * 2.2);
  const [spin, , core, rush] = v.anim;
  // 추적 화면에서는 단면만 키운다. 길이까지 늘리면 합체 직후 꼬리가 카메라를 덮는다.
  const size = v.body ? 1 : 0.78 + 0.1 * beat;
  const spiral = 0.4 + (size - 0.4) * twist;
  const radius = spiral * (1 + (width - 1) * .56);
  spin.scale.set(radius, radius, spiral);
  const beam = Math.max(0.001, twist * (v.body ? 1 : 0.79 + 0.12 * beat));
  core.scale.set(beam * width, beam * width, beam);
  rush.visible = !v.body && twist >= 1;
  if (!rush.visible) return;
  core.rotation.z = -t * 16;
  rush.children.forEach((o, i) => {
    const u = (t * 1.5 + i / RUSH_RINGS) % 1, r = 1.4 + (width - 1) + u * 4.2;
    o.position.z = -3 + u * 13;
    o.scale.set(r, r, 1);
    ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.55;
  });
}

/** 합동기 모양에서 참여자의 팔만 고르게 벌려 보인다. */
export function setUnionArms(v: ProjVisual, members: readonly ClassId[]): void {
  v.anim[0].children.forEach((arm, c) => {
    const i = members.indexOf(CLASS_ORDER[c]);
    arm.visible = i >= 0;
    arm.rotation.z = guardianAngle(Math.max(0, i), members.length);
  });
}

/** 합동기 모양을 그 조합의 몸으로 바꾼다. */
export function setUnionBody(v: ProjVisual, id: string): void {
  if (v.body) v.body.group.visible = false;
  let body = v.bodies!.get(id);
  if (!body) {
    body = makeUnionBody(id) ?? undefined;
    if (body) { v.bodies!.set(id, body); v.group.add(body.group); }
  }
  v.body = body;
  v.grown = 0;
}

/** 합동기 참여자들의 색(직업 순서). */
export function unionColors(members: readonly ClassId[]): number[] {
  return CLASS_ORDER.flatMap((c, i) => (members.includes(c) ? [UNION_COLORS[i]] : []));
}

export const MAKERS: Record<ShotClass, () => ProjVisual> = { sword: makeSword, archer: makeArrow, mage: makeFireball, priest: makeLight, union: makeUnion };
