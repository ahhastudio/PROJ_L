// 집 서쪽에 가지런히 정리하지 않고 기대 둔 전리품. 뒷줄부터 앞줄까지, 단위 cm.
import * as THREE from 'three';
import { box, ico, merge, part, WOOD } from './models';
import { addOutline, toonMaterial } from './toon';
import { PILE_RELICS, relicModel, type DisplayRelic } from './relic-models';

export { PILE_RELICS };

type Slot = [id: DisplayRelic, width: number, tilt: number, turn: number, roll: number, size?: number];

// tilt는 뒤로 기운 정도, turn은 좌우 방향, roll은 정면에서 보이는 기울기(도).
const rows: Slot[][] = [
  [
    ['hydra_bow', 44, -7, -30, 15],
    ['beast_lance', 46, -5, -16, 9],
    ['frost_scepter', 55, -6, 15, 5],
    ['command_banner', 55, -6, -22, 2, 1.17],
    ['primordial_greatsword', 52, -3, 11, -4, 1.12],
    ['phoenix_staff', 58, -7, 16, -6],
    ['giant_axe', 60, -2, 29, -8, 1.1],
    ['piercing_spear', 30, -8, -16, -9],
    ['world_tree_bow', 43, -5, 20, -15],
  ],
  [
    ['earthsplitter_pick', 61, -6, -27, 15, 1.18],
    ['thunder_hammer', 60, -5, -13, 7, 1.14],
    ['twin_moons', 57, -3, 16, 6, 1.33],
    ['volcanic_mace', 57, -6, 6, -6, 1.13],
    ['dwarf_king_hammer', 64, -5, -17, -6, 1.24],
    ['steel_longsword', 43, -3, 17, -13, 1.09],
    ['smith_hammer', 57, -6, 28, -14, 1.25],
  ],
  [
    ['black_knight_helm', 55, -7, -24, 0, 0.88],
    ['mage_crystal', 47, 0, 12, 0],
    ['seraph_tome', 48, -42, -18, 0, 0.87],
    ['dragon_heart', 58, -15, -6, 6, 0.87],
    ['first_king_crown', 56, 0, 9, 0],
    ['chronomancer_glass', 42, 0, -20, 0, 0.93],
    ['elemental_orb', 57, 0, 17, 0, 0.86],
    ['berserker_helm', 63, -4, 26, 0, 0.87],
  ],
  [
    ['swift_boots', 54, 0, -24, 0, 0.85],
    ['yeti_gauntlet', 46, -27, 15, -18],
    ['greed_crown', 51, 0, -10, 0, 0.92],
    ['guardian_shield', 75, -22, -13, -8, 0.86],
    ['abyss_grimoire', 48, -49, 11, 0, 0.92],
    ['silver_cloak', 54, -24, 9, -6, 0.82],
    ['storm_gloves', 40, -32, -12, -8],
    ['echo_dagger', 48, -35, 16, -32, 0.9],
  ],
  [
    ['merchant_seal', 43, -103, -44, 0],
    ['fang_necklace', 48, -78, 21, 0, 0.86],
    ['gold_ring', 40, -62, 13, 0],
    ['hawk_ring', 49, -61, -22, 0],
    ['sun_pendant', 45, -78, 16, 0, 0.87],
    ['mana_bracelet', 39, -59, -11, 0],
    ['sage_necklace', 46, -80, 14, 0, 0.85],
    ['wind_dagger', 72, -79, -61, 0, 0.91],
  ],
];
const deg = THREE.MathUtils.DEG2RAD;
const heights = [49, 64, 53, 42];

function crate(x: number, w: number, h: number, index: number) {
  const parts = [part(box(w - 2, h - 4, 60), WOOD, { x, y: h / 2 })];
  for (let i = 0; i < 3; i++) {
    parts.push(part(box(w - 4, h / 3 - 1, 62), [0xb76a39, 0xce884a, 0xdf9753][i], { x, y: ((i + 0.5) * h) / 3 }));
  }
  for (const s of [-1, 1]) {
    const edge = x + s * (w / 2 - 6);
    parts.push(part(box(7, h, 66), WOOD, { x: edge, y: h / 2 }));
    for (const y of [7, h - 7]) parts.push(part(ico(2), 0xe9af5b, { x: edge, y, z: 33 }));
  }
  // 상자 뚜껑 너머로 흘러내린 천 조각.
  if (index % 2 === 1) {
    const cloth = index === 1 ? 0x9e263d : 0x275995;
    parts.push(
      part(box(w * 0.6, 2, 64), cloth, { x, y: h - 1 }),
      part(box(w * 0.6, 21, 2), cloth, { x, y: h - 10, z: 32 }),
      part(box(w * 0.6, 3, 2), 0xffbc43, { x, y: h - 17, z: 33 }),
    );
  }
  return parts;
}

function arrange(slots: Slot[][], cache: Map<DisplayRelic, THREE.BufferGeometry>) {
  const parts: THREE.BufferGeometry[] = [];
  const widths = slots.map((row) => row.reduce((sum, [, w]) => sum + w, 0));
  // 상자 위에 놓을 유물 두 개씩 너비를 맞춰, 높이가 다른 뚜껑 사이에 걸치지 않게 한다.
  const span = Math.max(100, widths[0] * 0.78, widths[1] * 0.85, widths[2], widths[3] * 0.81, widths[4] * 0.68);
  const count = Math.min(heights.length, Math.max(Math.ceil(span / 125), Math.ceil(slots[2].length / 2)));
  const crates = heights.slice(0, count).map((h, i) => {
    const top = slots[2].slice(Math.round((i * slots[2].length) / count), Math.round(((i + 1) * slots[2].length) / count));
    const used = top.reduce((total, [, w]) => total + w, 0);
    return { h, used, width: Math.max(66, used), top };
  });
  const baseWidth = crates.reduce((sum, c) => sum + c.width, 0);
  const padding = Math.max(0, span - baseWidth) / count;
  let left = -Math.max(span, baseWidth) / 2;
  for (const [i, crateInfo] of crates.entries()) {
    const { h, used, width, top } = crateInfo;
    const w = width + padding;
    parts.push(...crate(left + w / 2, w, h, i));
    placeRow(top, left + (w - used) / 2, h, 0, 5);
    left += w;
  }
  // 초반에는 상자 앞쪽을 채운다. 방패·투구가 생기면 짧은 무기도 뒤로 옮긴다.
  const leanInFront = !slots[3].length && slots[1].length <= 3;
  const frontOccupied = slots[3].length > 0 || (leanInFront && slots[1].length > 0);
  placeRow(slots[0], -widths[0] / 2, 0, slots[1].length && !leanInFront ? -83 : -57, 7);
  placeRow(slots[1], -widths[1] / 2, 0, leanInFront ? 58 : -51, 4);
  placeRow(slots[3], -widths[3] / 2, 0, 59, 7);
  placeRow(slots[4], -widths[4] / 2, 0, frontOccupied ? 117 : 64, 8);

  function placeRow(row: Slot[], cursor: number, top: number, depth: number, stagger: number) {
    row.forEach(([id, width, tilt, turn, roll, size = 1], i) => {
      if (!cache.has(id)) cache.set(id, relicModel(id));
      const model = cache.get(id)!.clone();
      const frontWeapon = row === slots[1] && leanInFront;
      model
        .scale(size, size, size)
        .rotateZ(roll * deg)
        .rotateX((frontWeapon ? -16 : tilt) * deg)
        .rotateY(turn * deg);
      model.computeBoundingBox();
      const bounds = model.boundingBox!;
      const center = bounds.getCenter(new THREE.Vector3());
      const x = cursor + width / 2;
      const z = depth + (i % 2 ? stagger : -stagger);
      model.translate(x - center.x, top - bounds.min.y, z - center.z);
      parts.push(model);
      cursor += width;
    });
  }
  return merge(parts).scale(0.01, 0.01, 0.01);
}

export class RelicPile {
  readonly root = new THREE.Group();
  private readonly material = toonMaterial(0xffffff, { vertexColors: true });
  private readonly cache = new Map<DisplayRelic, THREE.BufferGeometry>();
  private key = '';

  constructor() {
    this.root.name = 'relic-pile';
    this.root.visible = false;
  }

  /** 수집품이 바뀔 때만 한 번 합친다. 40종을 다 모아도 본체와 외곽선 두 번으로 그린다. */
  set(owned: readonly string[]): boolean {
    const slots = rows.map((row) => row.filter(([id]) => owned.includes(id)));
    const key = slots
      .flat()
      .map(([id]) => id)
      .join(',');
    if (key === this.key) return false;
    this.key = key;
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.root.clear();
    this.root.visible = !!key;
    if (key) {
      const pile = new THREE.Mesh(arrange(slots, this.cache), this.material);
      pile.receiveShadow = true;
      addOutline(pile, 0.012);
      this.root.add(pile);
    }
    return true;
  }
}
