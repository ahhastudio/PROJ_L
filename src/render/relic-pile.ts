// 마당 한구석의 유물 더미: 정리하기 귀찮아 상자 옆에 쌓아 둔 모습. 얻은 유물만 놓인다.
// 지금은 시안 5종(강철 장검, 수호 방패, 초대 왕의 왕관, 드워프 왕의 망치, 심연의 마도서)만 모델이 있다.
// 원점은 더미 가운데 바닥, 앞(-z)이 집 바깥을 본다. 모두 꼭짓점 색 메시 + 외곽선.
import * as THREE from 'three';
import { box, cone, cyl, ico, merge, part, WOOD, WOOD_LIGHT } from './models';
import { addOutline, toonMaterial } from './toon';

const STEEL = 0xd6dde6, STEEL_DARK = 0x8d98a8, GOLD = 0xf2c14e, GOLD_DARK = 0xb8862b;
const RED = 0xd2384a, BLUE = 0x3d6fd1, LEATHER = 0x6b3f2a, VIOLET = 0x5b2f86, GEM = 0x7be0d6;

function mesh(parts: THREE.BufferGeometry[], outline = 0.025): THREE.Mesh {
  const m = new THREE.Mesh(merge(parts), toonMaterial(0xffffff, { vertexColors: true }));
  if (outline > 0) addOutline(m, outline);
  return m;
}

/** 상자에 비스듬히 기댄 장검. 손잡이가 위다. */
function longsword(): THREE.Mesh {
  return mesh([
    part(box(0.12, 1.15, 0.03), STEEL, { y: 0.62 }),
    part(cone(0.06, 0.14, 4), STEEL, { y: 1.26, ry: Math.PI / 4, sz: .35 }),
    part(box(0.04, 1.05, 0.035), STEEL_DARK, { y: 0.6 }),
    part(box(0.42, 0.07, 0.09), GOLD, { y: 0.02 }),
    part(cyl(0.035, 0.035, 0.26, 6), LEATHER, { y: -0.13 }),
    part(ico(0.06), GOLD, { y: -0.29 }),
  ]);
}

/** 세워 둔 둥근 방패. 앞면에 파란 바탕과 금테. */
function shield(): THREE.Mesh {
  return mesh([
    part(cyl(0.42, 0.42, 0.07, 16), GOLD_DARK, { rx: Math.PI / 2 }),
    part(cyl(0.36, 0.36, 0.08, 16), BLUE, { rx: Math.PI / 2, z: -0.01 }),
    part(box(0.1, 0.6, 0.02), GOLD, { z: -0.05 }),
    part(box(0.6, 0.1, 0.02), GOLD, { z: -0.05 }),
    part(ico(0.09), STEEL, { z: -0.06 }),
  ]);
}

/** 바닥에 굴러 있는 왕관. */
function crown(): THREE.Mesh {
  const parts = [part(cyl(0.2, 0.2, 0.12, 12), GOLD, { y: 0.06 }), part(cyl(0.21, 0.21, 0.04, 12), GOLD_DARK, { y: 0.01 })];
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    parts.push(part(cone(0.05, 0.14, 4), GOLD, { x: Math.sin(a) * 0.18, y: 0.19, z: Math.cos(a) * 0.18 }));
    parts.push(part(ico(0.03), i % 2 ? RED : GEM, { x: Math.sin(a) * 0.205, y: 0.07, z: Math.cos(a) * 0.205 }));
  }
  return mesh(parts, 0.02);
}

/** 눕혀 둔 드워프 왕의 망치. */
function hammer(): THREE.Mesh {
  return mesh([
    part(cyl(0.04, 0.045, 0.9, 6), WOOD, { y: 0.45 }),
    part(box(0.46, 0.24, 0.24), STEEL_DARK, { y: 0.95 }),
    part(box(0.5, 0.06, 0.26), GOLD, { y: 1.04 }),
    part(box(0.5, 0.06, 0.26), GOLD, { y: 0.86 }),
    part(ico(0.06), RED, { y: 0.95, z: -0.13 }),
  ]);
}

/** 상자 위에 얹은 두꺼운 마도서. */
function grimoire(): THREE.Mesh {
  return mesh([
    part(box(0.42, 0.13, 0.32), VIOLET, { y: 0.065 }),
    part(box(0.38, 0.1, 0.3), WOOD_LIGHT, { y: 0.065, x: 0.02 }),
    part(box(0.06, 0.14, 0.33), GOLD_DARK, { x: -0.19, y: 0.065 }),
    part(ico(0.06), GEM, { y: 0.135, x: 0.05 }),
  ], 0.02);
}

function crate(): THREE.Mesh {
  const parts = [part(box(0.9, 0.62, 0.7), 0xc89a62, { y: 0.31 })];
  for (const y of [0.08, 0.54]) parts.push(part(box(0.93, 0.07, 0.73), WOOD, { y }));
  parts.push(part(box(0.07, 0.62, 0.73), WOOD, { x: -0.42, y: 0.31 }), part(box(0.07, 0.62, 0.73), WOOD, { x: 0.42, y: 0.31 }));
  return mesh(parts, 0.03);
}

/** 유물 번호 → 더미 안의 모델과 놓인 자세. */
const PIECES: Record<string, { make: () => THREE.Mesh; at: [number, number, number]; rot: [number, number, number] }> = {
  steel_longsword: { make: longsword, at: [0.55, 0.3, -0.05], rot: [0, 0.3, -0.42] },
  guardian_shield: { make: shield, at: [-0.15, 0.4, -0.5], rot: [-0.22, 0.25, 0] },
  first_king_crown: { make: crown, at: [0.55, 0, -0.65], rot: [0.35, 0.8, 0.25] },
  dwarf_king_hammer: { make: hammer, at: [-0.75, 0.1, 0.05], rot: [0, -0.5, Math.PI / 2 - 0.08] },
  abyss_grimoire: { make: grimoire, at: [0.08, 0.62, 0.08], rot: [0, 0.35, 0] },
};
/** 모델이 있는 유물(시안). */
export const PILE_RELICS = Object.keys(PIECES);

export class RelicPile {
  readonly root = new THREE.Group();
  private readonly base = crate();
  private readonly pieces = new Map<string, THREE.Mesh>();
  private key = '';

  constructor() {
    this.root.name = 'relic-pile';
    this.root.add(this.base);
    this.root.visible = false;
  }

  /** 가진 유물만 놓는다. 모델이 있는 유물을 하나도 갖지 않았으면 상자도 두지 않는다. */
  set(owned: readonly string[]): void {
    const shown = owned.filter(id => id in PIECES).sort();
    const key = shown.join(',');
    if (key === this.key) return;
    this.key = key;
    for (const [id, m] of this.pieces) m.visible = shown.includes(id);
    for (const id of shown) {
      if (this.pieces.has(id)) continue;
      const { make, at, rot } = PIECES[id];
      const m = make();
      m.position.set(...at);
      m.rotation.set(...rot);
      this.root.add(m);
      this.pieces.set(id, m);
    }
    this.root.visible = shown.length > 0;
  }
}
