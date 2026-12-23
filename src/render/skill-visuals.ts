// 날아가는 기술의 모양: 검기(푸른 참격), 빛의 물결(별과 날개), 화살(가는 빛과 꼬리), 파이어볼(불덩이와 불빛), 합동기(네 색 빛줄기가 나선으로 감긴 덩어리).
// 모두 원점을 기술 위치로 하는 Group이고 앞은 -z. 부르는 쪽이 Stage.place로 높이 height에 놓고 방위로 돌린다.
import * as THREE from 'three';
import { glowTexture } from './toon';
import { SEED, vigor, type ShotGrowth } from '../shot-growth';
import { BENDS, applyGrowth, growthUniforms, makeBends, makeCrescent, makeFlame, makeLance, type BendUniforms, type GrowthUniforms } from './shot-bodies';
import { makeBeam, makeCurrent, makeHolyWave } from './toon-fx';
import type { SpiritFusion } from './spirit-fusion';
import { BEASTS, BeastPack } from './beasts';
import { SpiritRays } from './spirit-rays';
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
  /** 혼자 쏘는 기술: 노드와 신수로 자라는 모양의 값 */
  growth?: GrowthUniforms;
  /** 검기: 앞으로 눕힌 길이(m). 0이면 세운 채 난다 */
  slash?: THREE.IUniform<THREE.Vector4>;
  grew?: ShotGrowth;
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
  /** 4인 합동기: 네 신수의 색 광선 */
  rays?: SpiritRays;
  /** 합동기: 그 조합의 몸(setUnionBody가 고른다)과 커진 몫 */
  body?: UnionBody;
  bodies?: Map<string, UnionBody>;
  members?: readonly ClassId[];
  grown?: number;
  /** 좌우로 꺾느라 튼 각(라디안)과 지난 프레임에 벗어나 있던 거리(m) */
  yaw?: number;
  lastLane?: number;
  /** 지그재그의 박자: 지금 몇 번째 획(-1은 새로 쏨), 지나온 꼭짓점들(d, x: 최근 것부터)과 그 자취 */
  bolt?: { index: number; phase: number; lastD: number; lastT: number; marks: { d: number; x: number }[]; trail: THREE.Mesh; bends: BendUniforms };
  age?: number;
  /** 처음 그린 순간 이미 나아가 있던 거리(m): 빠른 기술은 첫 프레임에 멀리 가 있어도 그림은 무기 끝에서 출발한다 */
  from?: number;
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

/** 재사용한 한 발에도 지금 노드의 성장을 다시 적용한다. 신수의 몫은 합류한 뒤에 오른다(spirit-fusion.ts). */
export function setGrowth(v: ProjVisual, g: ShotGrowth): void {
  v.grew = g;
  if (v.growth) applyGrowth(v.growth, g);
}

/** 검기: 초승달 하나와 뿔에서 흐르는 자락. anim = [날, 자락]. */
function makeSword(): ProjVisual {
  const group = new THREE.Group(), growth = growthUniforms(), slash = { value: new THREE.Vector4(0, 0, 0, 1) }, { blades, wisps } = makeCrescent(growth, slash);
  group.add(blades, wisps);
  return { cls: 'sword', group, growth, slash, grew: SEED, height: .25, anim: [blades, wisps], lastD: 0, lastX: 0 };
}

function makeLight(): ProjVisual {
  const { wave, seal } = makeHolyWave();
  const current = makeCurrent();
  wave.add(current);
  return { cls: 'priest', current, group: wave, height: 0, anim: [seal], lastD: 0, lastX: 0 };
}

/** 검기의 배율: 폭은 실제로 베는 폭, 높이와 길이는 폭·카메라 거리(view)·세기(might)에 맞춰 커진다. 남은 힘과 관계없이 판정 폭을 유지한다. */
export function setWaveScale(v: ProjVisual, halfWidth: number, size: number, view: number, might = 1): void {
  if (v.cls === 'sword') {
    // 너비는 판정 폭 그대로. 폭이 넓어지면 높이와 깊이도 따라 커져 언제나 초승달로 읽히되, 앞을 가리지 않게 상한을 둔다.
    // 폭이 좁을 때 높기만 하면 땅에 꽂힌 문틀처럼 보이므로 높이를 폭에 맞춰 낮춘다.
    const width = halfWidth * size, tall = Math.min(5.8, .3 + .62 * halfWidth, (1.75 + .2 * halfWidth) * (.8 + .2 * might)) * size * view ** .4;
    v.group.scale.set(width, tall, THREE.MathUtils.clamp(width * .42, 1.3 * size, 5.5));
    v.slash!.value.set(0, 0, 0, 1);
    return;
  }
  // 앞을 가리지 않게 높이는 상한을 둔다
  const k = Math.min(1.9, (0.75 + halfWidth * 0.13) * might * size) * Math.sqrt(view);
  const width = halfWidth * size;
  v.group.scale.set(width, k, k);
  if (v.cls === 'priest') v.anim[0].scale.x = width > 0 ? k / width : 1;
}

/** 검기를 비껴 벤 초승달로 날릴 때인가: 카메라가 따라가지 않는 모든 공격. 짧게 눌러 쏜 실제 공격은 마당용 복제('yard')로 그려지므로 빠뜨리면 안 된다. */
export const flysSlanted = (mode: 'follow' | 'normal' | 'yard' | 'raid', tracking: boolean): boolean => !tracking && mode !== 'raid';

/** 등 뒤에서 보는 마당에서 모으지 않고 쏜 검기: 칼끝에서 작게 나가 나아간 거리(gone)만큼 제 폭으로 벌어진다.
 * 세운 활도 바닥에 눕힌 활도 뒤에서 보면 똑같이 문틀이 밀려가는 것 같으므로, 왼쪽 아래에서 오른쪽 위로 비껴 벤 초승달로 날린다. */
export function slashWave(v: ProjVisual, gone: number): void {
  const s = v.group.scale;
  // 칼을 떠나기 전에는 보이지 않는다(조각이 칼끝에 멈춰 있지 않게)
  if (gone < .05) { s.setScalar(.001); v.slash!.value.set(.001, 0, 0, 0); return; }
  // 멀어지는 만큼만 커지므로 아주 넓어진 뒤에도 화면을 덮지 않고, 뒤로 끌리는 자락이 카메라까지 닿지 않는다.
  const open = Math.min(1, (1.2 + .55 * gone) / s.x), wide = s.x * open;
  s.set(wide, s.y * .8 * open ** .6, Math.min(s.z * open, .5 + .25 * gone));
  v.slash!.value.set(Math.min(.85 * wide, .3 + .5 * gone, 8), Math.min(.66 * wide, .85 + .14 * wide, 3), Math.min(.32 * wide, 1.1), Math.min(1, .3 + gone / 3.2));
}

/** 따라가는 검기가 기운 정도(라디안): 좁을 때 가장 많이 기울고, 35m쯤 날면 수평이 된다. 넓은 검기는 한쪽 뿔이 하늘로 치솟지 않게 조금만 기운다. */
export const waveTilt = (halfWidth: number, d: number): number => Math.min(.5, 1.1 / Math.max(.1, halfWidth)) * (1 - THREE.MathUtils.smoothstep(d, 8, 36));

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
  if (v.cls === 'sword') lift *= .4;   // 초승달의 두 뿔이 땅을 스친다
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

// 지그재그로 나는 화살이 지나가는 꼭짓점. 첫 획은 발사점에서 출발한다.
const corner = (index: number) => index === 0 ? 0 : index % 2 ? -1 : 1;
/** 한 획의 최소 시간(초): 폭이 좁으면 이만큼, 넓어질수록 BEND_WIDE씩 는다. 60프레임에서 여섯 장 남짓이라 꺾임이 뚝뚝 보인다. */
const BEND_SECONDS = .085, BEND_WIDE = .012;
/** 한 획에서 옆으로 튀는 몫. 나머지는 곧게 난다. */
const BEND_DASH = .5;
const ARROW_GLOW = 3.4;
/** 추적하지 않을 때 앞으로 간 거리가 눌려 보이는 비율. */
const YARD_SQUASH = 4;

/**
 * 화살의 좌우 움직임: span(m)이 0이면(범위 노드 없음) 곧게 날고, 아니면 양옆을 번갈아 찍는다.
 * 번개처럼 옆으로 확 튀고 잠깐 곧게 난 뒤 반대로 튄다. 발사선 기준 화면상 옆 차이(m)를 돌려준다.
 */
export function arrowStroke(v: ProjVisual, p: Projectile, speed: number, chase: boolean, span: number, clock: number): number {
  const b = v.bolt!, lane = p.lane ?? p.x, glow = ARROW_GLOW * (.45 + .55 * vigor(v.grew ?? SEED));
  if (b.index < 0) { b.index = 0; b.phase = 0; b.lastD = p.d; b.lastT = clock; b.marks = [{ d: p.d, x: lane }]; }
  b.trail.visible = span > 0;
  if (!(span > 0)) {
    b.lastD = p.d; b.lastT = clock;
    v.anim[1].rotation.y = 0;
    v.anim[0].scale.setScalar(glow);
    return lane - p.x;
  }
  // 뒤에서 내려다보는 추적 카메라에서는 앞으로 간 거리가 (거리/높이)만큼 눌려 보인다. 그만큼 촉을 덜 틀어야 화면에서 비스듬해 보인다.
  const c = chaseView(speed), squash = chase ? THREE.MathUtils.clamp((c.back + c.ahead) / c.up, 1, 6) : YARD_SQUASH;
  const stride = 5 + 2.2 * span * Math.sqrt(squash);
  const advance = Math.max(0, p.d - b.lastD), dt = Math.max(0, clock - b.lastT);
  const step = Math.min(advance / stride, dt / (BEND_SECONDS + BEND_WIDE * span)), before = b.phase;
  b.lastD = p.d; b.lastT = clock;
  b.phase += step;
  // 지나친 꼭짓점(획의 시작과 옆으로 다 튄 자리)을 자취에 남긴다
  for (let n = Math.floor(before); n <= b.phase; n++) for (const at of [n, n + BEND_DASH]) {
    if (at <= before || at > b.phase) continue;
    b.marks.unshift({ d: p.d - advance * (b.phase - at) / step, x: lane + corner(at === n ? n : n + 1) * span });
    if (b.marks.length > BENDS - 1) b.marks.pop();
  }
  const index = b.index = Math.floor(b.phase), t = b.phase - index, rest = Math.max(0, 1 - t / BEND_DASH), from = corner(index) * span, to = corner(index + 1) * span;
  const x = THREE.MathUtils.lerp(to, from, rest ** 2.2);
  // 튀는 순간 촉이 그쪽으로 홱 돌고, 자리를 잡으며 다시 앞을 본다.
  v.anim[1].rotation.y = -Math.sign(to - from) * Math.min(.8, Math.atan2(1, squash) * 1.4) * rest ** .8;
  v.anim[0].scale.setScalar(glow + (index ? 1.9 * rest ** 2 : 0));
  // 자취: 화살의 몸 뒤쪽에서 시작해 카메라에 닿기 전에 사라진다
  const s = v.group.scale.z || 1, path = b.bends.uPath.value, last = b.marks[b.marks.length - 1];
  path[0].set(0, 0);
  for (let i = 1; i < BENDS; i++) { const m = b.marks[i - 1] ?? last; path[i].set((m.x - lane - x) / s, Math.max(0, p.d - m.d) / s); }
  b.bends.uLong.value = (chase ? .62 * c.back : 9) / s;
  b.bends.uWide.value = .08 + .07 * (v.grew?.reach ?? 0);
  return lane + x - p.x;
}

/** 빛 화살의 크기: 다 자라면 축에서 촉 끝까지 LANCE*2.95 m. */
const LANCE = 2.15;

/** 화살: 촉·살대·깃과 뚫고 지나간 바람 고리, 둘레의 빛, 지그재그의 자취. anim = [빛, 화살(함께 꺾인다)]. */
function makeArrow(): ProjVisual {
  const group = new THREE.Group(), arrow = new THREE.Group(), body = new THREE.Group(), growth = growthUniforms();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x407dff, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  const { lance, rings } = makeLance(growth);
  body.add(rings, lance);
  body.scale.setScalar(LANCE);
  arrow.add(body);
  const { mesh: trail, bends } = makeBends(growth);
  group.add(trail, glow, arrow);
  return { cls: 'archer', group, growth, grew: SEED, height: 1.2, anim: [glow, arrow], bolt: { index: -1, phase: 0, lastD: 0, lastT: 0, marks: [], trail, bends }, lastD: 0, lastX: 0 };
}

/** 후방 카메라를 가리지 않도록 폭보다 높이를 완만하게 키운다. */
export function setArrowWidth(v: ProjVisual, halfWidth: number): void {
  // 넓어진 관통 범위는 벌어지는 깃과 바람 고리가 표시한다. 몸통의 크기는 따로 제한한다.
  const width = Math.min(1.6, 1 + .3 * Math.max(0, halfWidth - .5));
  v.anim[1].scale.set(Math.sqrt(width), Math.sqrt(width), 1.25 + .5 * (width - 1));
  v.height = Math.min(Math.max(1.2, 0.35 + halfWidth * 0.45), 1.9);
}

/** 불덩이: 소용돌이치는 불의 몸, 뒤로 넘어가는 불길, 둘레의 빛 둘. anim = [몸, 안쪽 빛, 바깥 빛, 불길]. */
function makeFireball(): ProjVisual {
  const group = new THREE.Group(), growth = growthUniforms(), { orb, tongues } = makeFlame(growth);
  const glow = (color: number) => new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  const halo = glow(0xffb040), outer = glow(0xff7a20);
  group.add(outer, tongues, orb, halo);
  return { cls: 'mage', group, growth, grew: SEED, height: 1.6, anim: [orb, halo, outer, tongues], lastD: 0, lastX: 0 };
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
  const beasts = new BeastPack(), rays = new SpiritRays(CLASS_ORDER);
  group.add(spin, core, halo, rush, rays.mesh, beasts.group);
  return { cls: 'union', group, height: BODY_HEIGHT, anim: [spin, halo, core, rush], beamTail, beamImpactAge, rays, lastD: 0, lastX: 0, beasts, age: Infinity, bodies: new Map() };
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

/**
 * 네 신수의 색 광선을 지금 신수 자리에 잇는다. 신수가 보이지 않는 장면(성문·왕좌)에서는 나선의 네 팔 자리에서 나온다.
 * 광선을 감싸는 굵기와 길이는 방금 정한 에너지파(animateRush·setRushTrail)에서 읽는다.
 */
export function driveRays(v: ProjVisual, light: number, twist: number, chased = false): void {
  const rays = v.rays;
  if (!rays) return;
  const members = v.members ?? CLASS_ORDER;
  if ((v.body && !chased) || light <= 0) { rays.mesh.visible = false; return; }
  const pack = v.beasts!, live = pack.group.visible, core = v.anim[2].scale, g = pack.group.scale.x, orbit = v.body ? WAKE_ORBIT : SQUAD_ORBIT * .8;
  CLASS_ORDER.forEach((c, i) => {
    const turn = members.indexOf(c), at = live && turn >= 0 ? pack.at(c) : undefined, a = v.anim[0].rotation.z + guardianAngle(Math.max(0, turn), members.length);
    if (at) rays.head(i, at.x * g, at.y * g, (at.z + .8) * g, 1);
    else rays.head(i, Math.cos(a) * orbit, Math.sin(a) * orbit, -.6, turn >= 0 ? 1 : 0);
  });
  // 고유한 몸 뒤에는 아무것도 늘어뜨리지 않는다: 신수마다 제 색의 짧은 빛 자락만 나선을 그린다
  if (v.body) { rays.trail(THREE.MathUtils.smoothstep(light, 0, .55), WAKE_LENGTH); return; }
  rays.set(twist, THREE.MathUtils.smoothstep(light, 0, .55), core.x, 9 * (v.beamTail?.value ?? 1) * core.z * .94,
    THREE.MathUtils.smoothstep(v.beamImpactAge?.value ?? 0, .02, .3));
}

/** 2·3인: 신수 뒤로 날리는 빛 자락의 길이(m)와, 깨어나지 않은 신수의 자락이 도는 반지름(m). */
const WAKE_LENGTH = 2.6, WAKE_ORBIT = 3.2;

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
    ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (1 - u) ** 2.4 * 0.62;      // 카메라 옆을 스칠 때는 거의 사라져 화면을 뿌옇게 덮지 않는다
  });
}

/** 합동기 모양에서 참여자의 팔만 고르게 벌려 보인다. */
export function setUnionArms(v: ProjVisual, members: readonly ClassId[]): void {
  v.members = members;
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
