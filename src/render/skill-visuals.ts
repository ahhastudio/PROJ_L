// 날아가는 기술의 모양: 검기(초승달), 빛의 물결(금빛 초승달과 고리), 화살(가는 빛과 꼬리), 파이어볼(불덩이와 불빛), 합동기(네 색 빛줄기가 나선으로 감긴 덩어리).
// 모두 원점을 기술 위치로 하는 Group이고 앞은 -z. 부르는 쪽이 Stage.place로 높이 height에 놓고 방위로 돌린다.
import * as THREE from 'three';
import { glowTexture } from './toon';
import { BEASTS, BeastPack } from './beasts';
import { CLASS_ORDER } from '../sim/types';
import type { ClassId, ShotClass } from '../sim/types';

// ── 형상 ──────────────────────────────────────────────────────────

/** 앞(-z)으로 볼록한 초승달. 가로 반폭 1, 앞뒤 두께 thick(바닥 평면). */
function crescentGeometry(thick: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const n = 20, span = 1.15;
  for (let i = 0; i <= n; i++) {
    const a = -span + (2 * span * i) / n;
    const x = Math.sin(a) / Math.sin(span), y = (Math.cos(a) - Math.cos(span)) / (1 - Math.cos(span));
    if (i === 0) s.moveTo(x, y * thick * 1.6); else s.lineTo(x, y * thick * 1.6);
  }
  for (let i = n; i >= 0; i--) {
    const a = -span + (2 * span * i) / n;
    const x = Math.sin(a) / Math.sin(span) * 0.92, y = (Math.cos(a) - Math.cos(span)) / (1 - Math.cos(span));
    s.lineTo(x, y * thick * 0.6 - thick * 0.05);
  }
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2);                     // 모양의 +y가 -z(앞)로
  return g;
}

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
  /** 합동기: 신수들과 튀어나온 뒤 흐른 시간(초). 끝났거나 쓰지 않으면 Infinity */
  beasts?: BeastPack;
  age?: number;
}

interface WaveColors { ghost: number; halo: number; core: number; }

/** 넓은 초승달 물결(검기와 빛의 물결의 몸). */
function makeWave(cls: 'sword' | 'priest', c: WaveColors): ProjVisual {
  const group = new THREE.Group();
  const geo = crescentGeometry(0.9);
  const tilt = new THREE.Group();
  tilt.rotation.x = 0.75;                      // 뒤(카메라 쪽)로 눕혀 위에서 봐도 넓게 보이게
  tilt.position.y = 0.9;
  group.add(tilt);
  const anim: THREE.Object3D[] = [];
  // 잔상 두 장 + 바깥 빛 + 밝은 심
  for (const [z, s, op] of [[1.6, 0.9, 0.2], [0.8, 0.95, 0.35]] as const) {
    const ghost = new THREE.Mesh(geo, basic(c.ghost, false, op));
    ghost.position.z = z;
    ghost.scale.set(s, 1, s);
    tilt.add(ghost);
  }
  const halo = new THREE.Mesh(geo, basic(c.halo, false, 0.6));
  halo.scale.set(1.06, 1, 1.25);
  halo.position.z = 0.2;
  tilt.add(halo);
  const core = new THREE.Mesh(geo, basic(c.core, false, 0.95));
  core.scale.set(0.96, 1, 0.45);
  core.position.y = 0.02;
  core.position.z = -0.25;
  tilt.add(core);
  anim.push(halo);
  return { cls, group, height: 0, anim, lastD: 0, lastX: 0 };
}

const makeSword = (): ProjVisual => makeWave('sword', { ghost: 0xd8f4ff, halo: 0x3aa0ff, core: 0xe8fcff });

/** 성직자의 빛의 물결: 금빛 초승달과 앞뒤로 겹친 고리 두 장(anim[1], anim[2]). */
function makeLight(): ProjVisual {
  const v = makeWave('priest', { ghost: 0xffe9a0, halo: 0xffc531, core: 0xfff6c8 });
  const geo = new THREE.TorusGeometry(1, 0.05, 6, 40);
  for (const [z, s, op] of [[-0.7, 0.85, 0.9], [0.9, 1, 0.55]] as const) {
    const ring = new THREE.Mesh(geo, basic(0xffc531, false, op));
    ring.position.set(0, 1, z);
    ring.scale.setScalar(s);
    v.group.add(ring);
    v.anim.push(ring);
  }
  return v;
}

function makeArrow(): ProjVisual {
  const group = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.3, 5), basic(0xfff8d0, false));
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = 0.4;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.35, 5), basic(0xffffff, false));
  head.rotation.x = -Math.PI / 2;
  head.position.z = -0.4;
  const trail = new THREE.Mesh(trailGeometry(6, 0.2), new THREE.MeshBasicMaterial({
    color: 0xc8ff4a, vertexColors: true, transparent: true, depthWrite: false, fog: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  trail.position.z = 0.2;
  const trailCore = new THREE.Mesh(trailGeometry(2.5, 0.05), basic(0xffffff, false, 0.7));
  trailCore.position.z = 0.2;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xe8ff7a, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  glow.scale.setScalar(1.6);
  glow.position.z = -0.3;
  group.add(trail, trailCore, shaft, head, glow);
  // 굵은 빛줄기(굵기 업그레이드): 반지름 1로 만들어 setArrowWidth가 키운다
  const beam = new THREE.Group();
  const layer = (radius: number, color: number, additive: boolean, opacity: number) => {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.3, radius, BEAM_LENGTH, 18, 1, true), basic(color, additive, opacity));
    tube.rotation.x = Math.PI / 2;      // 굵은 끝이 앞(-z), 가는 끝이 뒤로
    tube.position.z = BEAM_LENGTH / 2;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), basic(color, additive, opacity));
    tip.rotation.x = -Math.PI / 2;
    beam.add(tube, tip);
  };
  layer(1, 0x9cff3a, false, 0.35);
  layer(0.72, 0xd8ff6a, false, 0.6);
  layer(0.42, 0xffffff, false, 0.95);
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
  const r = beamRadius(halfWidth);
  beam.scale.set(r, r, 1);
  v.height = beam.visible ? Math.max(1.2, r) : 1.2;      // 굵은 빛줄기가 땅에 묻히지 않게
}

function makeFireball(): ProjVisual {
  const group = new THREE.Group();
  const glowMat = (color: number, additive: boolean) => new THREE.SpriteMaterial({
    map: glowTexture(), color, depthWrite: false, fog: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const outer = new THREE.Sprite(glowMat(0xff6a10, false));
  outer.material.opacity = 0.8;
  outer.scale.setScalar(2.4);
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 1), basic(0xff7a18, false, 0.7));
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 1), basic(0xfff4c0, false, 1));
  const halo = new THREE.Sprite(glowMat(0xffb040, true));
  halo.scale.setScalar(3.2);
  group.add(outer, core, shell, halo);
  return { cls: 'mage', group, height: 1.6, anim: [shell, halo, outer], lastD: 0, lastX: 0 };
}

/** 합동기의 네 색(직업 순서): 저마다의 신수의 빛. */
const UNION_COLORS = CLASS_ORDER.map((c) => BEASTS[c].light);
/** 점들을 따라가는 관: 처음 굵기 radius에서 끝으로 갈수록 0까지 가늘어진다. */
function taperedTube(pts: THREE.Vector3[], radius: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts), seg = 64, sides = 6;
  const g = new THREE.TubeGeometry(curve, seg, radius, sides, false);
  const p = g.getAttribute('position');
  const c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    curve.getPointAt(i / seg, c);
    for (let j = 0; j <= sides; j++) {
      const at = i * (sides + 1) + j;
      v.fromBufferAttribute(p, at).sub(c).multiplyScalar((1 - i / seg) ** 0.8).add(c);
      p.setXYZ(at, v.x, v.y, v.z);
    }
  }
  return g;
}

/** 합동기 나선 반지름(m)과 감긴 길이(m). */
export const UNION_SPIRAL_RADIUS = 1.3;
const UNION_SPIRAL_LENGTH = 9;

/**
 * 합동기: 흰 심 둘레로 참여자 색 빛줄기(팔, 직업 순서. setUnionArms로 고른다)가 나선으로 감겨 뒤로 끌린다. anim[0]은 나선 묶음(Effects가 앞축으로 돌린다),
 * anim[1]은 바깥 빛(맥동).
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
      const a = k * Math.PI * 3;
      const r = UNION_SPIRAL_RADIUS * (1 - k * 0.55);
      pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, k * UNION_SPIRAL_LENGTH - 0.6));
    }
    // 흰 심을 색 빛이 감싼 줄기, 뒤로 갈수록 가늘어진다
    for (const [radius, color, op] of [[0.26, UNION_COLORS[c], 0.9], [0.06, 0xffffff, 1]] as const) {
      arm.add(new THREE.Mesh(taperedTube(pts, radius), basic(color, false, op)));
    }
    const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: UNION_COLORS[c], blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    head.scale.setScalar(1.6);
    head.position.copy(pts[0]);
    arm.add(head);
    spin.add(arm);
  }
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 1), basic(0xffffff, false, 1));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xfff6e0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  halo.scale.setScalar(2.6);
  const beasts = new BeastPack();
  group.add(spin, core, halo, beasts.group);
  return { cls: 'union', group, height: 2.2, anim: [spin, halo, core], lastD: 0, lastX: 0, beasts, age: Infinity };
}

/** 합동기 모양에서 참여자의 팔만 고르게 벌려 보인다. */
export function setUnionArms(v: ProjVisual, members: readonly ClassId[]): void {
  v.anim[0].children.forEach((arm, c) => {
    const i = members.indexOf(CLASS_ORDER[c]);
    arm.visible = i >= 0;
    arm.rotation.z = (Math.max(0, i) / Math.max(1, members.length)) * Math.PI * 2;
  });
}

/** 합동기 참여자들의 색(직업 순서). */
export function unionColors(members: readonly ClassId[]): number[] {
  return CLASS_ORDER.flatMap((c, i) => (members.includes(c) ? [UNION_COLORS[i]] : []));
}

export const MAKERS: Record<ShotClass, () => ProjVisual> = { sword: makeSword, archer: makeArrow, mage: makeFireball, priest: makeLight, union: makeUnion };

