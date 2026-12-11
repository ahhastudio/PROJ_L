// 날아가는 기술의 모양: 검기(푸른 참격), 빛의 물결(금빛 참격), 화살(가는 빛과 꼬리), 파이어볼(불덩이와 불빛), 합동기(네 색 빛줄기가 나선으로 감긴 덩어리).
// 모두 원점을 기술 위치로 하는 Group이고 앞은 -z. 부르는 쪽이 Stage.place로 높이 height에 놓고 방위로 돌린다.
import * as THREE from 'three';
import { glowTexture } from './toon';
import { ARROW, FIRE, HOLY, ICE_BLADE, makeBeam, makeFlame, makeSlash, type FxColors } from './toon-fx';
import { BEASTS, BeastPack } from './beasts';
import { makeUnionBody, type UnionBody } from './union-bodies';
import { CLASS_ORDER } from '../sim/types';
import type { ClassId, ShotClass } from '../sim/types';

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

export function basic(color: number, additive: boolean, opacity = 1): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false, fog: false, side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

// ── 날아가는 기술 모양 ────────────────────────────────────────────

export interface ProjVisual {
  cls: ShotClass; group: THREE.Group; height: number; anim: THREE.Object3D[]; lastD: number; lastX: number;
  /** 속도감: 뒤로 길게 늘어나는 빛 꼬리(Effects가 붙인다) */
  streak?: THREE.Mesh;
  /** 보이는 남은 힘 1..0(실제 값을 부드럽게 따라간다) */
  life?: number;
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
  age?: number;
  /** 합동기: 튀어나오는 신수들, 나선이 터져 나갔는가, 다음 맥박까지 남은 시간(초), 지금 자리 */
  beastList?: readonly ClassId[];
  burst?: boolean;
  beatIn?: number;
  wx?: number;
  wy?: number;
  bearing?: number;
}

/** 검기와 빛의 물결: 비스듬히 누운 초승달 칼날 하나(anim[0]). */
function makeWave(cls: 'sword' | 'priest', c: FxColors): ProjVisual {
  const group = new THREE.Group();
  const blade = makeSlash(c);
  group.add(blade);
  return { cls, group, height: 0, anim: [blade], lastD: 0, lastX: 0 };
}

/** 검기의 배율: 폭은 실제로 베는 폭, 높이와 길이는 폭·카메라 거리(view)·세기(might)에 맞춰 커진다. shrink: 힘이 빠져 줄어든 크기. */
export function setWaveScale(v: ProjVisual, halfWidth: number, size: number, view: number, might = 1, shrink = 1): void {
  // 앞을 가리지 않게 높이는 상한을 둔다
  const k = Math.min(1.9, (0.75 + halfWidth * 0.13) * might * size) * Math.sqrt(view) * shrink;
  v.group.scale.set(halfWidth * size * (0.4 + 0.6 * shrink), k, k);
}

/** 남은 힘(1..0)에 따른 기술의 크기: 서서히 줄어 다할 무렵에는 절반 아래. */
export function shrinkOf(life: number): number { return 0.4 + 0.6 * Math.sqrt(Math.max(0, Math.min(1, life))); }

/** 업그레이드한 힘에 따른 기술의 크기: 기본 힘에서 1, 두 배가 될 때마다 조금씩, 두 배까지. */
export function mightOf(power: number, base: number): number {
  return Math.max(1, Math.min(2, 1 + 0.09 * Math.log2(Math.max(1, power / base))));
}

const makeSword = (): ProjVisual => makeWave('sword', ICE_BLADE);

/** 성직자의 빛의 물결: 금빛 물결. */
const makeLight = (): ProjVisual => makeWave('priest', HOLY);

/** 빛줄기가 되면 감추는 화살의 조각. */
const ARROW_PART = 'arrow';

function makeArrow(): ProjVisual {
  const group = new THREE.Group();
  // 굵은 만화 화살: 눈밭에서도 들판에서도 보이게 짙은 먹선을 두르고 색은 섞지 않는다(빛 더하기는 흰 땅에서 사라진다)
  const part = (geo: THREE.BufferGeometry, z: number, color: number): void => {
    geo.rotateX(-Math.PI / 2).translate(0, 0, z);
    geo.computeBoundingSphere();
    const c = geo.boundingSphere!.center;
    for (const ink of [true, false]) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: ink ? ARROW.ink : color, side: ink ? THREE.BackSide : THREE.FrontSide, fog: false }));
      m.name = ARROW_PART;
      if (ink) { m.scale.set(1.5, 1.5, 1.12); m.position.z = c.z * (1 - 1.12); }
      group.add(m);
    }
  };
  const ribbon = (length: number, width: number, color: number, op: number, order: number): void => {
    const m = new THREE.Mesh(trailGeometry(length, width), basic(color, false, op));
    m.name = ARROW_PART;
    m.position.z = 0.6;
    m.renderOrder = order;
    group.add(m);
  };
  ribbon(11, 0.42, ARROW.ink, 0.75, 1);
  ribbon(9.5, 0.28, ARROW.deep, 1, 2);
  ribbon(6, 0.12, 0xf4ff9a, 1, 3);
  part(new THREE.CylinderGeometry(0.09, 0.09, 1.7, 8), 0.5, 0xc98a45);
  part(new THREE.ConeGeometry(0.3, 0.75, 8), -0.6, 0xfff04a);
  part(new THREE.CylinderGeometry(0.1, 0.26, 0.55, 4), 1.3, 0x5fe02a);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xe8ff7a, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  glow.scale.setScalar(1.6);
  glow.position.z = -0.3;
  group.add(glow);
  // 굵은 빛줄기(굵기 업그레이드): 반지름 1로 만들어 setArrowWidth가 키운다
  const beam = new THREE.Group();
  beam.add(makeBeam(ARROW, BEAM_LENGTH));
  beam.visible = false;
  group.add(beam);
  return { cls: 'archer', group, height: 1.2, anim: [glow, beam], lastD: 0, lastX: 0 };
}

/** 빛줄기 길이(m)와, 화살이 빛줄기로 보이기 시작하는 반폭(m). */
const BEAM_LENGTH = 8;
const BEAM_FROM = 0.6;

/** 빛줄기의 보이는 반지름(m): 실제 반폭보다 조금 가늘게(추적 카메라가 빛줄기 속에 들어가지 않게). */
export function beamRadius(halfWidth: number): number {
  return 0.35 + halfWidth * 0.45;
}

/** 화살의 굵기(반폭 m): 굵어지면 빛줄기가 감싼다. */
export function setArrowWidth(v: ProjVisual, halfWidth: number): void {
  const beam = v.anim[1];
  beam.visible = halfWidth >= BEAM_FROM;
  for (const part of v.group.children) if (part.name === ARROW_PART) part.visible = !beam.visible;
  const r = beamRadius(halfWidth);
  beam.scale.set(r, r, 1);
  v.height = beam.visible ? Math.max(1.2, r) : 1.2;      // 굵은 빛줄기가 땅에 묻히지 않게
}

function makeFireball(): ProjVisual {
  const group = new THREE.Group();
  const glowMat = (color: number, additive: boolean) => new THREE.SpriteMaterial({
    map: glowTexture(), color, depthWrite: false, fog: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const outer = new THREE.Sprite(glowMat(0xff7a20, true));
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 1), basic(0xfff4c0, false, 1));
  const flame = makeFlame(FIRE);
  flame.scale.setScalar(0.85);
  const halo = new THREE.Sprite(glowMat(0xffb040, true));
  halo.scale.setScalar(3.2);
  core.visible = false;
  group.add(outer, core, flame, halo);
  return { cls: 'mage', group, height: 1.6, anim: [core, halo, outer], lastD: 0, lastX: 0 };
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

/** 합동기 나선 반지름(m)과 감긴 길이(m). */
export const UNION_SPIRAL_RADIUS = 1.6;
const UNION_INK = 0x2b1a20;
const UNION_SPIRAL_LENGTH = 9;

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
      const a = -k * Math.PI * 2.7;
      const r = UNION_SPIRAL_RADIUS * (0.3 + 0.8 * Math.sin(Math.min(1, k * 2) * Math.PI / 2) + 0.15 * k);
      pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, k * UNION_SPIRAL_LENGTH - 2.4));
    }
    // 먹선을 두른 굵은 색 줄기, 뒤로 갈수록 가늘어진다
    for (const [radius, color, side] of [[0.62, UNION_COLORS[c], THREE.FrontSide], [0.74, UNION_INK, THREE.BackSide]] as const) {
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
  const beam = makeBeam({ hot: 0xfffbe0, warm: 0xffe25a, deep: 0xff9a1f, ink: UNION_INK }, 6);
  beam.scale.set(0.75, 0.75, 1);
  core.add(beam);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffd88a, blending: THREE.AdditiveBlending, opacity: 0.3, depthWrite: false, fog: false }));
  halo.scale.setScalar(2.6);
  const beasts = new BeastPack();
  group.add(spin, core, halo, rush, beasts.group);
  return { cls: 'union', group, height: 2.2, anim: [spin, halo, core, rush], lastD: 0, lastX: 0, beasts, age: Infinity, bodies: new Map() };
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

/** 충격 고리의 수. */
const RUSH_RINGS = 5;

/** 나선이 나는 동안의 움직임: 맥박치듯 부풀며 빠르게 돌고, 고리가 뒤로 밀려난다. */
export function animateRush(v: ProjVisual, t: number, on: boolean): void {
  const beat = Math.max(0, 1 - ((t * 2.2) % 1) * 2.2);
  const [spin, , core, rush] = v.anim;
  rush.visible = on;
  if (!on) return;
  spin.scale.set(1 + 0.22 * beat, 1 + 0.22 * beat, 1);
  core.scale.set(1 + 0.18 * beat, 1 + 0.18 * beat, 1 + 0.12 * beat);
  core.rotation.z = -t * 16;
  rush.children.forEach((o, i) => {
    const u = (t * 1.5 + i / RUSH_RINGS) % 1, r = 1.4 + u * 4.2;
    o.position.z = -3 + u * 13;
    o.scale.set(r, r, 1);
    ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.95;
  });
}

/** 합동기 모양에서 참여자의 팔만 고르게 벌려 보인다. */
export function setUnionArms(v: ProjVisual, members: readonly ClassId[]): void {
  v.anim[0].children.forEach((arm, c) => {
    const i = members.indexOf(CLASS_ORDER[c]);
    arm.visible = i >= 0;
    arm.rotation.z = (Math.max(0, i) / Math.max(1, members.length)) * Math.PI * 2;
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

