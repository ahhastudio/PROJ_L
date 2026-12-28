// 코드로 만든 도형 배우의 모양(뼈대와 소품): 네 직업과 몬스터 10종. 이벤트 대상(중간보스·보물상자)은 primitive-landmarks.ts.
// 모든 배우는 +z를 바라보게 만든다(몬스터는 그대로 집 쪽을, 용사는 부르는 쪽이 돌려서 길 쪽을 본다).
// 캐릭터 기준 오른쪽은 -x, 왼쪽은 +x. 움직임은 primitive-actors.ts가 맡는다.
import * as THREE from 'three';
import { DETAILED } from './art-direction';
import { addOutline, toonMaterial } from './toon';
import { FACE_SOCKET, WEAPON_TIP } from './assets';
import { PART, WEAPON_CORE, buildGreatBow, buildGreatSceptre, buildGreatStaff, buildGreatSword } from './hero-weapons';
// ── 재질·형상 공유 ────────────────────────────────────────────────

const mats = new Map<number, THREE.Material>();
const glowMats = new Map<number, THREE.Material>();
const geos = new Map<string, THREE.BufferGeometry>();

function mat(color: number): THREE.Material {
  let m = mats.get(color);
  if (!m) { m = toonMaterial(color); mats.set(color, m); }
  return m;
}

function glowMat(color: number): THREE.Material {
  let m = glowMats.get(color);
  if (!m) { m = new THREE.MeshBasicMaterial({ color }); glowMats.set(color, m); }
  return m;
}

export function shared(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geos.get(key);
  if (!g) { g = make(); geos.set(key, g); }
  return g;
}

export const box = (w: number, h: number, d: number) => shared(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
export const ball = (r: number, seg = 10) => shared(`s${r},${seg}`, () => new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.7 | 0)));
export const cyl = (rt: number, rb: number, h: number, seg = 8) =>
  shared(`c${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
export const cone = (r: number, h: number, seg = 8) => shared(`k${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg));

export interface At { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number; }

/** 형상 + 툰 재질 + 외곽선 메시를 parent에 붙인다. outline = 0이면 외곽선 없음, glow면 빛나는 단색. */
export function add(
  parent: THREE.Object3D, g: THREE.BufferGeometry, color: number, at: At = {},
  outline = 0.03, glow = false,
): THREE.Mesh {
  const m = new THREE.Mesh(g, glow ? glowMat(color) : mat(color));
  m.position.set(at.x ?? 0, at.y ?? 0, at.z ?? 0);
  m.rotation.set(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0);
  m.scale.set(at.sx ?? 1, at.sy ?? 1, at.sz ?? 1);
  if (outline > 0) addOutline(m, outline);
  parent.add(m);
  return m;
}

export function group(parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

// ── 뼈대 ──────────────────────────────────────────────────────────

export type Style = 'slash' | 'bow' | 'staff' | 'pray' | 'swing' | 'beast';

export interface Leg { g: THREE.Group; phase: number; axis: 'x' | 'z'; /** 몸에서 벌어진 방향(달리는 동안 돌렸다가 되돌린다) */ yaw?: number; }

export interface Rig {
  root: THREE.Group;         // 부르는 쪽이 옮기고 돌린다
  pose: THREE.Group;         // 쓰러짐·가라앉음
  hips: THREE.Group;         // 상체 흔들림·기울기
  head: THREE.Group | null;
  eyes?: ((variant: number) => void)[];
  armL: THREE.Group | null;
  armR: THREE.Group | null;
  handL: THREE.Group | null;
  handR: THREE.Group | null;
  legs: Leg[];
  hipsY: number;
  height: number;
  style: Style;
  weapon: THREE.Object3D | null;   // 빗자루질 때 숨긴다
  broom: THREE.Object3D | null;
  extra: ((t: number, rig: Rig) => void) | null;   // 망토·꼬리 같은 부가 움직임
  /** 차지에 따라 바뀌는 소품(시위 당김·구슬·후광): pull 0..1(쏘면 바로 0), t 초 */
  charge: ((pull: number, t: number) => void) | null;
}

export interface HumanoidSpec {
  legLen: number; legW: number; torsoW: number; torsoH: number; torsoD: number;
  armLen: number; armW: number; headR: number;
  skin: number; torso: number; legs: number; arms?: number; boots?: number;
  outline?: number; style: Style;
}

export function newRig(style: Style): Rig {
  const root = new THREE.Group();
  const pose = group(root);
  const hips = group(pose);
  return {
    root, pose, hips, head: null, armL: null, armR: null, handL: null, handR: null, legs: [],
    hipsY: 0, height: 1, style, weapon: null, broom: null, extra: null, charge: null,
  };
}

export function humanoid(s: HumanoidSpec): Rig {
  const rig = newRig(s.style);
  const o = s.outline ?? 0.03;
  rig.hipsY = s.legLen;
  rig.hips.position.y = s.legLen;
  add(rig.hips, box(s.torsoW, s.torsoH, s.torsoD), s.torso, { y: s.torsoH / 2 }, o);
  const head = group(rig.hips, 0, s.torsoH + s.headR * 0.15, 0);
  add(head, ball(s.headR, 12), s.skin, { y: s.headR }, o);
  rig.head = head;
  group(head, 0, s.headR * 1.0, s.headR * 0.3).name = FACE_SOCKET;
  for (const side of [1, -1]) {
    const arm = group(rig.hips, side * (s.torsoW / 2 + s.armW / 2 + 0.01), s.torsoH * 0.9, 0);
    add(arm, box(s.armW, s.armLen, s.armW), s.arms ?? s.torso, { y: -s.armLen / 2 }, o);
    add(arm, ball(s.armW * 0.62, 8), s.skin, { y: -s.armLen }, o);
    const hand = group(arm, 0, -s.armLen, 0);
    if (side > 0) { rig.armL = arm; rig.handL = hand; } else { rig.armR = arm; rig.handR = hand; }
    const leg = group(rig.pose, side * s.torsoW * 0.25, s.legLen, 0);
    add(leg, box(s.legW, s.legLen, s.legW), s.legs, { y: -s.legLen / 2 }, o);
    add(leg, box(s.legW * 1.1, s.legW * 0.6, s.legW * 1.5), s.boots ?? s.legs, { y: -s.legLen + s.legW * 0.3, z: s.legW * 0.2 }, o);
    rig.legs.push({ g: leg, phase: side > 0 ? 0 : Math.PI, axis: 'x' });
  }
  rig.height = s.legLen + s.torsoH + s.headR * 2;
  return rig;
}

/** 눈 한 쌍(머리 앞면). */
export function eyes(
  head: THREE.Group, headR: number, color: number,
  y = headR * 1.1, size = headR * 0.16, spread = headR * 0.38, z = headR * 0.88,
): void {
  for (const s of [1, -1]) add(head, ball(size, 6), color, { x: s * spread, y, z }, 0, color !== 0x1a1418);
}

function tip(parent: THREE.Object3D, x: number, y: number, z: number): void {
  const t = group(parent, x, y, z);
  t.name = WEAPON_TIP;
}

// ── 용사 ──────────────────────────────────────────────────────────

/**
 * root 아래 소품 조각(시위·걸어 둔 화살·구슬·홀의 빛·후광)을 이름으로 찾아 차지 함수로 묶는다. 하나도 없으면 null.
 * 시위는 차지만큼 뒤(-z)로 당겨지고 화살이 걸리며, 구슬은 부풀고 맥동하고, 홀의 빛·후광은 커진다.
 */
export function bindWeaponCharge(root: THREE.Object3D): ((pull: number, t: number) => void) | null {
  const s0 = root.getObjectByName(PART.string0), s1 = root.getObjectByName(PART.string1);
  const arrow = root.getObjectByName(PART.arrow), orb = root.getObjectByName(PART.orb);
  const relic = root.getObjectByName(PART.relic), halo = root.getObjectByName(PART.halo);
  if (!s0 && !s1 && !arrow && !orb && !relic && !halo) return null;
  const half = (s0?.userData.bowHalf as number | undefined) ?? 0.68;
  return (pull, t) => {
    const p = pull * 0.5;                     // 시위를 당긴 거리(m)
    const len = Math.hypot(half, p);
    const ang = Math.atan2(p, half);
    if (s0) { s0.rotation.x = ang; s0.scale.y = len; }
    if (s1) { s1.rotation.x = -ang; s1.scale.y = len; }
    if (arrow) { arrow.visible = pull > 0.03; arrow.position.z = -p; }
    if (orb) { orb.scale.setScalar(1 + pull * 0.45 + (pull > 0 ? Math.sin(t * 14) * 0.08 * pull : 0)); orb.rotation.y = t * (0.8 + pull * 6); }
    if (relic) relic.scale.setScalar(1 + pull * 0.4);
    if (halo) { halo.scale.setScalar(1 + pull * 0.9); halo.rotation.z = t * pull * 3; }
  };
}

const SKIN = 0xffd2b0;
const HERO_BODY = { legLen: 0.55, legW: 0.17, torsoW: 0.46, torsoH: 0.52, torsoD: 0.28, armLen: 0.5, armW: 0.14, headR: 0.24 };

/** 빗자루: 오른손에 쥐고 비스듬히 바닥으로(정리 중일 때만 보인다). */
function broom(rig: Rig): void {
  const b = group(rig.handR!, 0, 0, 0);
  b.rotation.set(0.5, 0, 0);
  add(b, cyl(0.025, 0.025, 1.2, 6), 0xb07a3c, { y: -0.35 }, 0.02);
  add(b, cyl(.069, .23, .36, 9), 0xf5b53d, { y: -1.0, sz: .56 }, .018);
  add(b, cyl(.082, .103, .065, 9), 0xc83c27, { y: -.866, sz: .78 }, .014);
  for (const d of [-1, 0, 1]) add(b, box(.043, .12, .17), 0xffdf78, { x: .118 * d, y: -1.13, rz: .26 * d }, .008);
  b.visible = false;
  rig.broom = b;
}

function hair(head: THREE.Group, r: number, color: number): void {
  add(head, ball(r * 1.04, 12), color, { y: r * 1.12, z: -r * 0.1, sy: 0.8 }, 0.025);
}

function buildSword(): Rig {
  const rig = humanoid({ ...HERO_BODY, skin: SKIN, torso: 0x2f6fd6, legs: 0x3a3550, arms: 0x2f6fd6, boots: 0x5a3a24, style: 'slash' });
  const head = rig.head!;
  hair(head, HERO_BODY.headR, 0x8a4a22);
  eyes(head, HERO_BODY.headR, 0x1a1418);
  add(rig.hips, box(0.5, 0.08, 0.3), 0x6a3e1e, { y: 0.06 });                       // 허리띠
  add(rig.hips, box(0.5, 0.14, 0.3), 0xd8dde8, { y: 0.48 }, 0.025);                  // 어깨 갑옷
  add(rig.hips, box(0.06, 0.5, 0.06), 0xc8202a, { x: 0, y: 0.25, z: -0.16, rz: 0.6 }, 0); // 등 망토끈
  add(rig.hips, box(0.42, 0.55, 0.04), 0xc8202a, { y: 0.15, z: -0.17, rx: 0.12 }, 0.025);  // 짧은 망토
  // 칼집(왼허리) + 검(오른손)
  add(rig.hips, box(0.07, 0.08, 0.7), 0x4a2e1a, { x: 0.27, y: 0.04, z: -0.05, rx: -0.5 }, 0.02);
  const sword = group(rig.handR!, 0, -0.02, 0.02);
  sword.rotation.x = Math.PI / 2 - 0.25;          // 칼날이 앞으로
  const blade = group(sword);
  blade.rotation.x = Math.PI;                     // 칼날이 손 아래쪽으로
  buildGreatSword(blade);
  rig.weapon = sword;
  broom(rig);
  return rig;
}

function buildArcher(): Rig {
  const rig = humanoid({ ...HERO_BODY, torsoW: 0.42, skin: SKIN, torso: 0x3f9a4a, legs: 0x6a5232, arms: 0x3f9a4a, boots: 0x4a3420, style: 'bow' });
  const head = rig.head!;
  add(head, ball(HERO_BODY.headR * 1.08, 12), 0x2f7a38, { y: HERO_BODY.headR * 1.15, z: -0.03, sy: 0.85 }, 0.025);   // 두건
  add(head, cone(0.1, 0.35, 6), 0x2f7a38, { y: 0.32, z: -0.22, rx: -1.1 }, 0.02);                                     // 두건 꼬리
  eyes(head, HERO_BODY.headR, 0x1a1418);
  add(rig.hips, box(0.46, 0.07, 0.3), 0x7a5228, { y: 0.06 });
  // 등의 화살통
  const quiver = group(rig.hips, -0.08, 0.32, -0.2);
  quiver.rotation.z = -0.35;
  add(quiver, cyl(0.08, 0.07, 0.5, 8), 0x8a5a2c, {}, 0.02);
  for (const dx of [-0.03, 0.03]) add(quiver, box(0.04, 0.08, 0.04), 0xf2f2f2, { x: dx, y: 0.29 }, 0);
  // 왼손의 활: 팔을 앞으로 뻗으면 활이 서고(y 위) 등이 앞(+z)으로 휜다. 시위는 두 가닥이라 차지만큼 뒤(-z)로 당겨진다.
  const bow = group(rig.handL!, 0, 0, 0.04);
  bow.rotation.x = Math.PI / 2;
  buildGreatBow(bow);
  rig.charge = bindWeaponCharge(rig.root);
  rig.weapon = bow;
  broom(rig);
  return rig;
}

function buildMage(): Rig {
  const rig = humanoid({ ...HERO_BODY, legLen: 0.5, skin: SKIN, torso: 0x6a3fb5, legs: 0x4a2a80, arms: 0x6a3fb5, boots: 0x3a2060, style: 'staff' });
  const head = rig.head!;
  const r = HERO_BODY.headR;
  hair(head, r, 0xe8e8f0);
  eyes(head, r, 0x1a1418);
  // 챙 넓은 고깔모자
  add(head, cyl(0.42, 0.42, 0.04, 14), 0x3a2470, { y: r * 1.55 }, 0.025);
  add(head, cone(0.26, 0.62, 10), 0x4a2c90, { y: r * 1.55 + 0.3, rx: -0.15, z: -0.03 }, 0.025);
  add(head, cyl(0.27, 0.27, 0.06, 12), 0xf0c040, { y: r * 1.6 }, 0);
  // 로브 자락
  add(rig.hips, cone(0.42, 0.62, 10), 0x6a3fb5, { y: -0.18, rx: Math.PI }, 0.03);
  add(rig.hips, box(0.48, 0.07, 0.3), 0xf0c040, { y: 0.04 }, 0);
  // 지팡이: 오른손에 세로로, 위에 빛나는 구슬
  const staff = group(rig.handR!, 0, 0, 0.05);
  buildGreatStaff(staff);
  rig.weapon = staff;
  rig.charge = bindWeaponCharge(rig.root);
  broom(rig);
  return rig;
}

function buildPriest(): Rig {
  const rig = humanoid({ ...HERO_BODY, legLen: 0.5, skin: SKIN, torso: 0xf4f0e6, legs: 0xf4f0e6, arms: 0xf4f0e6, boots: 0xc8b890, style: 'pray' });
  const head = rig.head!;
  const r = HERO_BODY.headR;
  hair(head, r, 0xf2c84a);
  eyes(head, r, 0x1a1418);
  add(head, shared('halo', () => new THREE.TorusGeometry(0.2, 0.025, 5, 16)), 0xffe27a, { y: r * 2.35, rx: Math.PI / 2 }, 0, true).name = PART.halo;
  // 긴 로브 + 금빛 테
  add(rig.hips, cone(0.46, 0.75, 12), 0xf4f0e6, { y: -0.2, rx: Math.PI }, 0.03);
  add(rig.hips, cyl(0.46, 0.46, 0.05, 12), 0xe0b030, { y: -0.56 }, 0);
  add(rig.hips, box(0.1, 0.5, 0.02), 0xe0b030, { y: 0.24, z: 0.15 }, 0);
  add(rig.hips, box(0.3, 0.1, 0.02), 0xe0b030, { y: 0.36, z: 0.15 }, 0);
  // 홀: 짧은 금빛 막대 위에 고리와 빛
  const sceptre = group(rig.handR!, 0, 0, 0.05);
  buildGreatSceptre(sceptre);
  rig.weapon = sceptre;
  rig.charge = bindWeaponCharge(rig.root);
  broom(rig);
  return rig;
}

// ── 몬스터 ────────────────────────────────────────────────────────

/** 파편 색 등에 쓰는 종류별 대표 색. */
export const ACTOR_COLORS: Record<string, number> = {
  sword: 0x2f6fd6, archer: 0x3f9a4a, mage: 0x6a3fb5, priest: 0xf4f0e6,
  goblin: 0x6cbf3a, wolf: 0x7f8aa4, orc: 0x7a8f3a, spider: 0x7a52a0, skeleton: 0xe8e2cc,
  golem: 0x8d8a83, demon: 0xc8302a, gatekeeper: 0x5a6a8a, barrier: 0xff6ad5, demonLord: 0x3a2050,
  miniboss: 0x8a4a32, chest: 0xc8902c, knight: 0xd4dae6, humanCastle: 0xece6d6,
  worldTree: 0xe8862e, dwarfHall: 0xb4aea4, dragon: 0xd23c34, giantBones: 0xf0e6cc,
};

function buildGoblin(): Rig {
  const c = 0x6cbf3a;
  const rig = humanoid({
    legLen: 0.3, legW: 0.13, torsoW: 0.36, torsoH: 0.34, torsoD: 0.26, armLen: 0.36, armW: 0.11, headR: 0.24,
    skin: c, torso: 0x8a5a2a, legs: c, arms: c, boots: 0x5a3a1a, style: 'swing',
  });
  const head = rig.head!;
  for (const s of [1, -1]) add(head, cone(0.08, 0.32, 5), c, { x: s * 0.27, y: 0.3, rz: s * -1.25 }, 0.02);   // 뾰족 귀
  add(head, cone(0.05, 0.14, 5), 0x4f9a2a, { y: 0.2, z: 0.24, rx: Math.PI / 2 }, 0.02);                      // 코
  eyes(head, 0.24, 0xffe040, 0.3, 0.05, 0.1);
  const club = group(rig.handR!, 0, 0, 0.03);
  club.rotation.x = Math.PI / 2 - 0.4;
  add(club, cyl(0.05, 0.1, 0.55, 6), 0x7a4a20, { y: -0.25 }, 0.02);
  rig.weapon = club;
  return rig;
}

function buildOrc(): Rig {
  const c = 0x7a9a3a;
  const rig = humanoid({
    legLen: 0.6, legW: 0.24, torsoW: 0.75, torsoH: 0.7, torsoD: 0.45, armLen: 0.7, armW: 0.22, headR: 0.28,
    skin: c, torso: 0x7a3a22, legs: 0x4a3424, arms: c, boots: 0x2a1c14, style: 'swing',
  });
  const head = rig.head!;
  add(head, box(0.42, 0.18, 0.2), c, { y: 0.16, z: 0.16 }, 0.03);                   // 턱
  for (const s of [1, -1]) add(head, cone(0.04, 0.16, 5), 0xf4ecd0, { x: s * 0.12, y: 0.3, z: 0.24 }, 0.015);  // 엄니
  eyes(head, 0.28, 0xff4020, 0.36, 0.045, 0.1);
  add(rig.hips, box(0.8, 0.18, 0.5), 0x9a9aa0, { y: 0.66 }, 0.03);                   // 어깨 철판
  const axe = group(rig.handR!, 0, 0, 0.04);
  axe.rotation.x = Math.PI / 2 - 0.3;
  add(axe, cyl(0.04, 0.04, 1.0, 6), 0x5a3a20, { y: -0.4 }, 0.02);
  add(axe, box(0.06, 0.4, 0.36), 0xb8bcc8, { y: -0.78, z: -0.18 }, 0.025);
  rig.weapon = axe;
  return rig;
}

function buildSkeleton(): Rig {
  const bone = 0xe8e2cc;
  const rig = humanoid({
    legLen: 0.65, legW: 0.08, torsoW: 0.34, torsoH: 0.5, torsoD: 0.16, armLen: 0.55, armW: 0.07, headR: 0.2,
    skin: bone, torso: 0x2a2228, legs: bone, arms: bone, boots: bone, style: 'swing',
  });
  // 갈비뼈
  for (let i = 0; i < 4; i++) add(rig.hips, box(0.4, 0.05, 0.2), bone, { y: 0.12 + i * 0.11 }, 0.02);
  add(rig.hips, box(0.06, 0.5, 0.06), bone, { y: 0.25, z: -0.06 }, 0.02);
  const head = rig.head!;
  for (const s of [1, -1]) add(head, ball(0.06, 6), 0x1a1418, { x: s * 0.08, y: 0.22, z: 0.16 }, 0);   // 눈구멍
  add(head, ball(0.025, 6), 0x9affd0, { x: 0.08, y: 0.22, z: 0.21 }, 0, true);
  add(head, ball(0.025, 6), 0x9affd0, { x: -0.08, y: 0.22, z: 0.21 }, 0, true);
  add(head, box(0.2, 0.08, 0.14), bone, { y: 0.05, z: 0.06 }, 0.02);
  const blade = group(rig.handR!, 0, 0, 0.02);
  blade.rotation.x = Math.PI / 2 - 0.3;
  add(blade, box(0.07, 0.7, 0.02), 0x9a7a5a, { y: -0.4 }, 0.02);      // 녹슨 칼
  rig.weapon = blade;
  return rig;
}

function buildGolem(): Rig {
  const stone = 0x8d8a83;
  const rig = humanoid({
    legLen: 0.7, legW: 0.45, torsoW: 1.4, torsoH: 1.2, torsoD: 0.85, armLen: 1.25, armW: 0.45, headR: 0.3,
    skin: stone, torso: stone, legs: 0x77736c, arms: 0x7f7b74, boots: 0x6a665f, outline: 0.05, style: 'swing',
  });
  const head = rig.head!;
  head.position.z = 0.25;
  head.position.y -= 0.2;
  add(head, box(0.6, 0.45, 0.5), stone, { y: 0.3 }, 0.04);
  add(head, box(0.42, 0.07, 0.04), 0x5af0ff, { y: 0.34, z: 0.26 }, 0, true);              // 빛나는 눈
  add(rig.hips, box(0.35, 0.35, 0.05), 0x5af0ff, { y: 0.7, z: 0.44 }, 0, true);           // 가슴 문양
  add(rig.hips, box(0.7, 0.18, 0.9), 0x5f8a4a, { x: -0.4, y: 1.22 }, 0.03);               // 이끼
  for (const s of [1, -1]) add(rig.hips, box(0.6, 0.45, 0.7), 0x7a766f, { x: s * 0.85, y: 1.15 }, 0.04);   // 어깨 바위
  for (const h of [rig.handL!, rig.handR!]) add(h, box(0.55, 0.45, 0.55), 0x77736c, { y: -0.1 }, 0.04);   // 큰 주먹
  return rig;
}

function buildDemon(): Rig {
  const c = 0xc8302a;
  const rig = humanoid({
    legLen: 0.85, legW: 0.2, torsoW: 0.62, torsoH: 0.72, torsoD: 0.36, armLen: 0.75, armW: 0.17, headR: 0.25,
    skin: c, torso: 0x8a1a1a, legs: 0x3a1418, arms: c, boots: 0x1a0a0c, style: 'swing',
  });
  const head = rig.head!;
  for (const s of [1, -1]) add(head, cone(0.07, 0.4, 6), 0x2a1a1a, { x: s * 0.16, y: 0.55, rz: s * -0.45 }, 0.02);
  eyes(head, 0.25, 0xffe040, 0.3, 0.05, 0.1);
  // 박쥐 날개
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0); wingShape.lineTo(1.1, 0.5); wingShape.lineTo(1.0, -0.1); wingShape.lineTo(0.75, 0.05);
  wingShape.lineTo(0.6, -0.35); wingShape.lineTo(0.4, -0.05); wingShape.lineTo(0.2, -0.4); wingShape.closePath();
  const wingGeo = shared('wing', () => new THREE.ExtrudeGeometry(wingShape, { depth: 0.04, bevelEnabled: false }));
  const wings: THREE.Group[] = [];
  for (const s of [1, -1]) {
    const w = group(rig.hips, s * 0.15, 0.6, -0.2);
    add(w, wingGeo, 0x3a1020, { sx: s, ry: s * 0.4 }, 0.025);
    wings.push(w);
  }
  add(rig.pose, cone(0.05, 0.9, 5), 0x8a1a1a, { y: 0.7, z: -0.45, rx: -2.2 }, 0.02);     // 꼬리
  const fork = group(rig.handR!, 0, 0, 0.03);
  fork.rotation.x = Math.PI / 2 - 0.2;
  // 손을 중심으로 +y가 창끝을 향한다. 짧게 쥔 삼지창의 세 날은 가로쇠에 붙인다.
  const core = group(fork);
  core.name = WEAPON_CORE;
  core.rotation.z = Math.PI;
  add(core, cyl(.035, .031, 1.43, 7), 0x402337, {y: -.091}, .012);
  add(core, cyl(.067, .047, .11, 7), 0xe7a147, {y: .556}, .009);
  add(core, box(.29, .067, .069), 0x987185, {y: .624}, .012);
  for (const x of [-.115, 0, .115]) {
    const height = x ? .212 : .305;
    add(core, cone(.052, height, 5), 0xffe8ce, {x, y: .654 + height / 2}, .011);
  }
  group(core, 0, .959).name = WEAPON_TIP;
  rig.weapon = fork;
  rig.extra = (t) => { wings.forEach((w, i) => { w.rotation.y = (i === 0 ? 1 : -1) * (0.15 + Math.sin(t * 6) * 0.35); }); };
  return rig;
}

/** 쳐들어온 용(습격의 우두머리): 날개를 편 붉은 용. 키 14m. */
function buildDragon(): Rig {
  const red = 0xd23c34, deep = 0xa82a2c, belly = 0xf2c474, horn = 0xf3e6c4;
  const rig = newRig('beast');
  rig.height = 14;
  const b = rig.hips;
  add(b, ball(3.4, 12), red, { y: 6, sz: 1.35 }, 0.2);
  add(b, ball(2.9, 12), belly, { y: 5.3, z: 1.2, sz: 1.2 }, 0);
  for (let i = 0; i < 4; i++) add(b, ball(2 - i * 0.12, 10), red, { y: 7.6 + i * 1.1, z: 4 + i * 1.3 }, 0.15);       // 목
  for (let i = 0; i < 7; i++) add(b, ball(1.9 - i * 0.24, 8), red, { y: 5.4 - i * 0.35, z: -4 - i * 1.7, x: Math.sin(i * 0.8) * 1.2 }, 0.12);   // 꼬리
  add(b, ball(2.1, 10), red, { y: 12, z: 9 }, 0.15);
  add(b, ball(1.5, 10), red, { y: 11.4, z: 11, sz: 1.3, sy: 0.8 }, 0.15);
  add(b, ball(1.35, 10), belly, { y: 10.6, z: 10.8, sz: 1.2, sy: 0.5 }, 0);
  for (const s of [1, -1]) {
    add(b, ball(0.55, 8), 0xffe23a, { x: s * 1.1, y: 12.8, z: 10.3 }, 0);
    add(b, box(0.25, 0.8, 0.25), 0x1d1420, { x: s * 1.2, y: 12.8, z: 10.8 }, 0);
    add(b, cone(0.45, 2.8, 6), horn, { x: s * 1.1, y: 14.4, z: 7.8, rx: -0.7, rz: s * -0.3 }, 0.08);
    const w = new THREE.Shape();
    w.moveTo(0, 0); w.lineTo(3, 6); w.lineTo(13, 8); w.quadraticCurveTo(11.5, 4, 12, 1); w.quadraticCurveTo(9, 2.5, 8, -1.5); w.quadraticCurveTo(5.5, 0.8, 4, -2); w.closePath();
    add(b, new THREE.ExtrudeGeometry(w, { depth: 0.3, bevelEnabled: false }), 0xe8744a, { x: s * 2, y: 7, z: 0, sx: s, rx: -0.9 }, 0.1);
    for (const z of [2, -2]) add(b, cyl(0.8, 1.1, 4, 8), deep, { x: s * 2, y: 2, z }, 0.1);
  }
  for (let i = 0; i < 5; i++) add(b, cone(0.5, 1.5, 4), horn, { y: 9.6 - Math.abs(i - 2) * 0.6, z: -3 + i * 1.6 }, 0.06);
  return rig;
}

/** 왕국 기사: 은빛 갑옷에 파란 겉옷, 통투구와 파란 깃, 방패와 창. */
function buildKnight(): Rig {
  const steel = 0xd4dae6, blue = 0x2f62c4, gold = 0xe8b83a;
  const rig = humanoid({
    legLen: 0.75, legW: 0.24, torsoW: 0.68, torsoH: 0.75, torsoD: 0.42, armLen: 0.72, armW: 0.2, headR: 0.3,
    skin: steel, torso: blue, legs: 0x8d96a8, arms: steel, boots: 0x565e70, style: 'swing',
  });
  const head = rig.head!;
  add(head, cyl(0.31, 0.33, 0.56, 10), steel, { y: 0.28 }, 0.03);
  add(head, box(0.46, 0.07, 0.1), 0x1d1420, { y: 0.32, z: 0.29 }, 0);                  // 눈 틈
  add(head, box(0.06, 0.36, 0.06), gold, { y: 0.22, z: 0.32 }, 0);
  add(head, box(0.1, 0.4, 0.6), blue, { y: 0.72, z: -0.06 }, 0.03);                     // 깃
  for (const s of [1, -1]) add(rig.hips, ball(0.24, 8), steel, { x: s * 0.44, y: 0.7 }, 0.03);
  add(rig.hips, box(0.72, 0.1, 0.46), gold, { y: 0.06 }, 0.02);
  add(rig.hips, box(0.14, 0.5, 0.06), gold, { y: 0.4, z: 0.22 }, 0);                    // 가슴의 금빛 십자
  add(rig.hips, box(0.4, 0.14, 0.06), gold, { y: 0.5, z: 0.22 }, 0);
  const shield = group(rig.handL!, 0.1, 0.05, 0.2);
  add(shield, box(0.62, 0.85, 0.1), blue, {}, 0.03);
  add(shield, box(0.14, 0.7, 0.12), 0xf4f0e6, { z: 0.02 }, 0);
  add(shield, box(0.5, 0.14, 0.12), 0xf4f0e6, { y: 0.12, z: 0.02 }, 0);
  const lance = group(rig.handR!, 0, 0, 0.03);
  lance.rotation.x = Math.PI / 2 - 0.2;
  add(lance, cyl(0.04, 0.05, 2.2, 6), 0x8a5a36, { y: -0.6 }, 0.02);
  add(lance, cone(0.1, 0.5, 6), steel, { y: -1.9, rx: Math.PI }, 0.02);
  rig.weapon = lance;
  return rig;
}

function buildGatekeeper(): Rig {
  const steel = 0x5a6a8a;
  const rig = humanoid({
    legLen: 1.2, legW: 0.4, torsoW: 1.3, torsoH: 1.3, torsoD: 0.8, armLen: 1.2, armW: 0.36, headR: 0.42,
    skin: 0x6a7a9a, torso: steel, legs: 0x4a5874, arms: steel, boots: 0x2a3244, outline: 0.06, style: 'swing',
  });
  const head = rig.head!;
  add(head, cyl(0.46, 0.46, 0.75, 10), steel, { y: 0.42 }, 0.05);                             // 투구
  add(head, box(0.7, 0.08, 0.06), 0xffc040, { y: 0.48, z: 0.45 }, 0, true);                    // 눈 틈
  add(head, box(0.12, 0.7, 0.9), 0xd82a2a, { y: 1.05, z: -0.1 }, 0.04);                        // 투구 깃
  for (const s of [1, -1]) add(rig.hips, ball(0.42, 8), 0x7a8aaa, { x: s * 0.8, y: 1.2 }, 0.05); // 어깨 갑옷
  add(rig.hips, box(1.36, 0.16, 0.86), 0xc89a3a, { y: 0.1 }, 0.04);
  // 큰 방패(왼손)
  const shield = group(rig.handL!, 0.15, 0.1, 0.35);
  shield.rotation.x = -0.15;
  add(shield, box(1.2, 1.9, 0.16), 0x8a3030, {}, 0.06);
  add(shield, box(1.3, 0.14, 0.2), 0xc8a040, { y: 0.9 }, 0.03);
  add(shield, box(1.3, 0.14, 0.2), 0xc8a040, { y: -0.9 }, 0.03);
  add(shield, box(0.2, 1.4, 0.2), 0xe8c050, { z: 0.06 }, 0.03);
  add(shield, box(0.8, 0.2, 0.2), 0xe8c050, { y: 0.25, z: 0.06 }, 0.03);
  // 철퇴(오른손)
  const mace = group(rig.handR!, 0, 0, 0.05);
  mace.rotation.x = Math.PI / 2 - 0.4;
  add(mace, cyl(0.07, 0.07, 1.4, 6), 0x3a2a20, { y: -0.6 }, 0.03);
  add(mace, shared('maceHead', () => new THREE.DodecahedronGeometry(0.35, 0)), 0x9aa0b0, { y: -1.35 }, 0.04);
  rig.weapon = mace;
  return rig;
}

function buildDemonLord(): Rig {
  const dark = 0x3a2050;
  const rig = humanoid({
    legLen: 1.9, legW: 0.5, torsoW: 1.7, torsoH: 1.9, torsoD: 0.95, armLen: 1.8, armW: 0.45, headR: 0.55,
    skin: 0x6a4a7a, torso: dark, legs: 0x24142e, arms: dark, boots: 0x140a18, outline: 0.08, style: 'swing',
  });
  const head = rig.head!;
  add(head, ball(0.6, 12), 0x24142e, { y: 0.6, sy: 1.05 }, 0.06);                             // 투구
  add(head, box(0.7, 0.12, 0.1), 0xff2a2a, { y: 0.62, z: 0.55 }, 0, true);                     // 붉은 눈
  // 크게 휜 뿔(원뿔 세 마디)
  for (const s of [1, -1]) {
    const horn = group(head, s * 0.45, 0.95, 0);
    horn.rotation.z = s * -0.9;
    add(horn, cone(0.18, 0.7, 7), 0xe8dcc0, { y: 0.35 }, 0.04);
    add(horn, cone(0.11, 0.6, 7), 0xe8dcc0, { y: 0.8, x: s * 0.2, rz: s * 0.7 }, 0.03);
  }
  for (let i = -2; i <= 2; i++) add(head, cone(0.07, 0.35, 4), 0xf0c040, { x: i * 0.17, y: 1.2, z: 0.25 }, 0.02);   // 왕관 가시
  for (const s of [1, -1]) {
    add(rig.hips, ball(0.6, 8), 0x24142e, { x: s * 1.05, y: 1.85 }, 0.06);
    for (const k of [0, 1]) add(rig.hips, cone(0.12, 0.6, 5), 0xe8dcc0, { x: s * (1.0 + k * 0.25), y: 2.4, z: k * 0.1 - 0.05 }, 0.03);
  }
  add(rig.hips, box(0.5, 0.5, 0.1), 0xff2a2a, { y: 1.2, z: 0.5 }, 0, true);                      // 가슴의 붉은 보석
  // 망토
  const cape = group(rig.hips, 0, 1.9, -0.5);
  add(cape, box(2.1, 3.6, 0.12), 0x7a0f1f, { y: -1.8 }, 0.05);
  add(cape, box(2.15, 0.25, 0.16), 0x24142e, { y: 0 }, 0.04);
  // 큰 검
  const blade = group(rig.handR!, 0, 0, 0.08);
  blade.rotation.x = Math.PI / 2 - 0.5;
  add(blade, box(0.12, 0.5, 0.12), 0x24142e, { y: 0.0 }, 0.03);
  add(blade, box(0.8, 0.14, 0.18), 0xb02030, { y: -0.3 }, 0.03);
  add(blade, box(0.3, 3.0, 0.06), 0x8a8aa0, { y: -1.85 }, 0.04);
  rig.weapon = blade;
  rig.extra = (t) => { cape.rotation.x = 0.15 + Math.sin(t * 1.5) * 0.05; };
  return rig;
}

/** 반쯤 감긴 눈 하나: 흰자, 눈동자, 윗눈꺼풀. */
// 늑대와 거미는 얼굴 시트 대신 실제 눈꺼풀과 동공을 움직인다.
function sleepyEye(rig: Rig, head: THREE.Object3D, x: number, y: number, z: number, r: number, lid: number): void {
  const socket = group(head, x, y, z);
  add(socket, ball(r, 10), 0xfffdf6, { sz: .6 }, .012);
  const pupil = add(socket, ball(r*.42, 6), 0x2b1c20, { x: -x*.03, y: -r*.25, z: r*.5, sz: .5 }, 0);
  const cover = add(socket, shared(`lid${r}`, () => new THREE.SphereGeometry(r*1.1,10,5,0,Math.PI*2,0,Math.PI/2)), lid, { y: -r*.02, sz: .7, rx: .15 }, 0);
  (rig.eyes ??= []).push(variant => {
    const open = variant === 1 || (variant === 4 && x > 0);
    socket.rotation.z = Math.sign(x)*(variant === 3 ? .48 : variant === 4 ? .23 : variant === 5 ? -.27 : 0);
    socket.scale.y = variant === 2 ? .54 : open ? 1.07 : 1;
    cover.rotation.x = open ? -.86 : variant === 3 ? -.24 : variant === 5 ? .31 : .15;
    pupil.position.y = -r*(open ? .04 : variant === 3 ? .14 : .25);
  });
}

/** 늑대: 자다 깬 털뭉치. 접힌 귀, 늘어진 혀. */
function buildWolf(): Rig {
  const fur = 0x7f8aa4, light = 0xc9d0de, dark = 0x566078;
  const rig = newRig('beast');
  rig.hipsY = 0.42;
  rig.hips.position.y = 0.42;
  add(rig.hips, ball(0.34, 12), fur, { y: 0.08, z: -0.12, sz: 1.5 }, 0.025);
  add(rig.hips, ball(0.3, 10), light, { y: 0, z: 0.08, sz: 1.2 }, 0);
  add(rig.hips, ball(0.36, 10), dark, { y: 0.16, z: 0.22, sz: 0.7 }, 0.02);      // 목털
  const head = group(rig.hips, 0, 0.36, 0.42);
  add(head, ball(0.36, 14), fur, { sx: 1.12, sy: 0.92 }, 0.025);
  add(head, ball(0.19, 10), light, { y: -0.1, z: 0.3, sz: 1.15, sy: 0.8 }, 0.02);      // 주둥이
  add(head, ball(0.065, 8), 0x2b1c20, { y: -0.02, z: 0.52 }, 0);
  add(head, box(0.1, 0.04, 0.16), 0xf08090, { x: 0.07, y: -0.23, z: 0.4, rx: 0.5 }, 0.012);   // 혀
  for (const s of [1, -1]) {
    add(head, cone(0.12, 0.3, 6), dark, { x: s * 0.25, y: 0.36, rz: s * -0.45, sz: 0.6 }, 0.02);
    sleepyEye(rig, head, s * 0.16, 0.08, 0.315, 0.1, dark);
  }
  rig.head = head;
  // 어긋난 귀와 볼 털, 산책하다 잠든 빨간 목도리.
  add(rig.hips, cyl(0.365, 0.35, 0.15, 12), 0xdb3542, { y: 0.14, z: 0.26, rx: 0.4 }, 0.012);
  add(rig.hips, box(0.16, 0.37, 0.11), 0xc02a38, { x: 0.34, y: 0.04, z: 0.31, rz: 0.56 }, 0.014);
  add(rig.hips, ball(0.077, 8), 0xffbf38, { y: -0.015, z: 0.57 }, 0.009);
  for (const s of [-1, 1]) {
    add(head, cone(0.079, 0.2, 5), 0xde9f91, { x: s * 0.255, y: 0.345, z: 0.048, rz: s * -0.45, sz: 0.4 }, 0);
    for (let j = 0; j < 2; j++) add(head, cone(0.117, 0.27, 6), light, { x: s * (0.34 - j * 0.045), y: -0.07 - j * 0.088, z: 0.118, rz: -s * 1.96 }, 0.01);
  }
  const tail = group(rig.hips, 0, 0.2, -0.55);
  add(tail, ball(0.14, 8), fur, { y: 0.08, z: -0.14, sz: 1.7, rx: 0.5 }, 0.02);
  add(tail, ball(0.09, 8), light, { y: 0.2, z: -0.34 }, 0.015);
  const legPos: [number, number, number][] = [[0.18, 0.2, 0], [-0.18, 0.2, Math.PI], [0.18, -0.42, Math.PI], [-0.18, -0.42, 0]];
  for (const [x, z, phase] of legPos) {
    const leg = group(rig.pose, x, 0.4, z);
    add(leg, cyl(0.09, 0.075, 0.36, 8), fur, { y: -0.2 }, 0.02);
    add(leg, ball(0.1, 8), light, { y: -0.34, z: 0.04, sy: 0.6, sz: 1.2 }, 0.015);
    rig.legs.push({ g: leg, phase, axis: 'x' });
  }
  if (DETAILED) for (const color of [fur, light, dark]) {
    const coat = mat(color) as THREE.MeshToonMaterial;
    coat.defines!.INK_FUR = 1;
  }
  rig.height = 1.1;
  rig.extra = (t) => { tail.rotation.y = Math.sin(t * 7) * 0.4; };
  return rig;
}

/** 거미: 여덟 발에 양말을 신은 동글이. */
function buildSpider(): Rig {
  const shell = 0x7a52a0, dark = 0x4c3068;
  const rig = newRig('beast');
  rig.hipsY = 0.5;
  rig.hips.position.y = 0.5;
  add(rig.hips, ball(0.5, 14), shell, { y: 0.2, z: -0.42, sy: 0.9 }, 0.03);
  for (const [x, y, z, r] of [[0, 0.64, -0.4, 0.15], [0.26, 0.52, -0.62, 0.1], [-0.26, 0.5, -0.24, 0.1]]) add(rig.hips, ball(r, 8), 0xf2c75a, { x, y, z, sy: 0.35 }, 0);    // 등 점무늬
  // 늦잠꾸러기의 잠옷 모자. 뒤로 처진 끝이 걸음에 맞춰 흔들린다.
  const cap = group(rig.hips, 0, 0.47, 0.16);
  add(cap, cyl(0.295, 0.31, 0.105, 12), 0xffdfa8, {}, 0.015);
  add(cap, cone(0.305, 0.46, 10), 0x392d73, { x: 0.063, y: 0.203, rz: -0.34 }, 0.014);
  add(cap, ball(0.093, 8), 0xffc341, { x: 0.155, y: 0.425 }, 0.011);
  rig.extra = (t) => { cap.rotation.z = -0.22 + 0.13 * Math.sin(t * 5); };
  const head = group(rig.hips, 0, 0.09, 0.2);
  add(head, ball(0.34, 12), shell, { sx: 1.1 }, 0.025);
  for (const s of [1, -1]) {
    sleepyEye(rig, head, s * 0.15, 0.08, 0.315, 0.125, dark);
    sleepyEye(rig, head, s * 0.292, 0.213, 0.18, 0.073, dark);
    add(head, cone(0.04, 0.13, 6), 0xfff6e0, { x: s * 0.08, y: -0.17, z: 0.28, rx: Math.PI }, 0.012);
  }
  rig.head = head;
  for (let i = 0; i < 4; i++) {
    for (const s of [1, -1]) {
      const leg = group(rig.pose, s * 0.2, 0.55, 0.2 - i * 0.17);
      leg.rotation.y = s * (0.5 - i * 0.33);
      add(leg, cyl(0.055, 0.065, 0.5, 6), dark, { x: s * 0.2, y: 0.08, rz: s * -1.15 }, 0.018);
      const knee = group(leg, s * 0.42, 0.17, 0);
      add(knee, ball(0.08, 6), dark, {}, 0.015);
      add(knee, cyl(0.06, 0.05, 0.6, 6), dark, { x: s * 0.1, y: -0.32, rz: s * 0.3 }, 0.018);
      add(knee, ball(0.118, 8), i % 2 ? 0xff9ab8 : 0x7fd0e8, { x: s * 0.2, y: -0.64, sy: 0.8 }, 0.015);      // 양말
      rig.legs.push({ g: leg, phase: (i + (s > 0 ? 0 : 1)) % 2 === 0 ? 0 : Math.PI, axis: 'z' });
    }
  }
  rig.height = 1.1;
  return rig;
}

export const BUILDERS: Record<string, () => Rig> = {
  sword: buildSword, archer: buildArcher, mage: buildMage, priest: buildPriest,
  goblin: buildGoblin, wolf: buildWolf, orc: buildOrc, spider: buildSpider, skeleton: buildSkeleton,
  golem: buildGolem, demon: buildDemon, gatekeeper: buildGatekeeper, demonLord: buildDemonLord, dragon: buildDragon, knight: buildKnight,
  humanCastle: () => newRig('beast'),     // 성은 world가 그린다
  barrier: () => newRig('beast'),     // 결계는 배우 없음(world의 벽을 쓴다)
};

