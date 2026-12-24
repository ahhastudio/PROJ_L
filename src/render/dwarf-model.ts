// 설원의 드워프: 몸·머리·팔·발을 따로 움직이고, 수염과 옷 색만 바꿔 여럿을 만든다(tools/sculpt-dwarf.py).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { relicModel } from './relic-models';
import { addOutline, toonMaterial } from './toon';

export type DwarfPose = 'stand' | 'run' | 'cheer' | 'shiver' | 'warm' | 'mine' | 'wave';
export interface DwarfLook { beard: number; tunic: number }
export const MINER: DwarfLook = { beard: 0xe2622c, tunic: 0x3f7d58 };

let source: Promise<THREE.Group> | undefined;
/** 실패하면 다음 요청 때 다시 읽는다. */
export function loadDwarf(): Promise<THREE.Group> {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
  return source ??= new GLTFLoader().loadAsync(base + 'assets/dwarf.glb').then(gltf => gltf.scene)
    .catch(error => { source = undefined; throw error; });
}

const SKIN = 0xf0b184, LINE = .022;
const COLORS: Record<string, number> = {
  belt: 0x5b3a2a, gold: 0xffc23c, boot: 0x6b4430, skin: SKIN, nose: 0xe88f6c, white: 0xfffaf0, dark: 0x2a1c26, lid: 0xd9966c, iron: 0x7f8ea6, horn: 0xf5ead0, lamp: 0xffb62e, light: 0xfff2a6,
};
/** 어깨와 목의 자리 */
const SHOULDER = [.58, 1.02, .02] as const, NECK = [0, 1.27, .07] as const, FOOT = .29;
/** 망치질 한 번(초)과 그중 내려치는 때 */
export const SWING = 1.15, STRIKE = .62;
const { smoothstep, lerp } = THREE.MathUtils;

/** 색이 다른 조각을 한 메시로 합친다. 조각마다 껍질이 있어 색 사이의 잉크 선은 남는다. */
function dressed(rig: THREE.Object3D, limb: string, look: DwarfLook): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  rig.traverse(o => {
    if (!(o instanceof THREE.Mesh) || !o.name.startsWith(limb + '_')) return;
    const kind = o.name.slice(limb.length + 1), src = o.geometry as THREE.BufferGeometry, shade = src.getAttribute('color');
    const c = new THREE.Color(kind === 'tunic' ? look.tunic : kind === 'beard' || kind === 'stache' || kind === 'brow' ? look.beard : COLORS[kind]);
    if (kind === 'stache') c.offsetHSL(0, 0, .06);
    if (kind === 'brow') c.multiplyScalar(.72);
    const g = new THREE.BufferGeometry(), n = src.getAttribute('normal'), p = src.getAttribute('position'), color = new Float32Array(p.count * 3), normal = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const k = kind === 'white' || kind === 'light' ? 1 : .55 + .45 * shade.getX(i);
      color.set([c.r * k, c.g * k, c.b * k], i * 3);
      normal.set([n.getX(i), n.getY(i), n.getZ(i)], i * 3);
    }
    g.setAttribute('position', p.clone());
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    g.setIndex(src.getIndex());
    parts.push(g);
  });
  return mergeGeometries(parts)!;
}

const wardrobe = new Map<string, THREE.BufferGeometry>();

export class DwarfModel {
  readonly group = new THREE.Group();
  private readonly whole = new THREE.Group();
  private readonly head: THREE.Mesh;
  private readonly arms: THREE.Mesh[];
  private readonly feet: THREE.Mesh[];
  /** 황금망치(광부만) */
  readonly hammer?: THREE.Mesh;

  constructor(rig: THREE.Object3D, look: DwarfLook, hammer = false, fog = true) {
    const skin = toonMaterial(0xffffff, { vertexColors: true });
    skin.fog = fog;
    const make = (limb: string): THREE.Mesh => {
      const key = `${limb}:${look.beard}:${look.tunic}`;
      let g = wardrobe.get(key);
      if (!g) wardrobe.set(key, g = dressed(rig, limb, look));
      const m = new THREE.Mesh(g, skin);
      addOutline(m, LINE);
      return m;
    };
    this.head = make('head');
    this.head.position.set(...NECK);
    this.arms = [-1, 1].map(s => { const a = make('arm'); a.position.set(s * SHOULDER[0], SHOULDER[1], SHOULDER[2]); return a; });
    this.feet = [-1, 1].map(s => { const f = make('foot'); f.position.x = s * FOOT; return f; });
    this.whole.add(make('body'), this.head, ...this.arms);
    this.group.add(this.whole, ...this.feet);
    if (hammer) {
      this.hammer = new THREE.Mesh(relicModel('dwarf_king_hammer'), toonMaterial(0xffffff, { vertexColors: true }));
      addOutline(this.hammer, 1.3);
      this.hammer.scale.setScalar(.0155);
      this.hammer.position.set(0, -.47, -.2);
      this.hammer.rotation.x = Math.PI / 2;
      this.arms[0].add(this.hammer);
    }
    this.pose('stand', 0);
  }

  /** t: 이 자세의 시계(초) */
  pose(kind: DwarfPose, t: number): void {
    const { whole, head, arms: [left, right], feet } = this;
    whole.position.set(0, 0, 0); whole.rotation.set(0, 0, 0); whole.scale.set(1, 1, 1);
    head.rotation.set(0, 0, 0);
    left.rotation.set(0, 0, -.32); right.rotation.set(0, 0, .32);
    for (const f of feet) { f.position.y = 0; f.position.z = 0; f.rotation.x = 0; }
    const breath = Math.sin(t * 2.4);
    if (kind === 'stand' || kind === 'wave') {
      whole.scale.y = 1 + .014 * breath;
      head.rotation.z = .05 * Math.sin(t * 1.1);
      if (kind === 'wave') { right.rotation.set(0, 0, 2.55 + .35 * Math.sin(t * 11)); head.rotation.z = -.12; }
    } else if (kind === 'run') {
      const s = Math.sin(t * 17);
      whole.position.y = .09 * Math.abs(Math.cos(t * 17));
      whole.rotation.set(.16, 0, .07 * s);
      feet.forEach((f, i) => { const k = i ? s : -s; f.position.z = .26 * k; f.position.y = .16 * Math.max(0, i ? Math.cos(t * 17) : -Math.cos(t * 17)); f.rotation.x = -.4 * k; });
      left.rotation.set(.9 * s, 0, -.5); right.rotation.set(-.9 * s, 0, .5);
    } else if (kind === 'cheer') {
      const u = (t * 1.9) % 1, up = 4 * u * (1 - u), down = Math.exp(-u * 14) + Math.exp(-(1 - u) * 14);
      whole.position.y = .62 * up;
      whole.scale.set(1 + .09 * down, 1 - .12 * down, 1 + .09 * down);
      for (const f of feet) f.position.y = .56 * up;
      left.rotation.set(0, 0, -2.5 - .3 * Math.sin(t * 13)); right.rotation.set(0, 0, 2.5 + .3 * Math.sin(t * 13 + 1));
      head.rotation.x = -.2;
    } else if (kind === 'shiver') {
      whole.position.x = .026 * Math.sin(t * 61);
      whole.rotation.x = .16;
      whole.scale.set(.97, .95 + .01 * Math.sin(t * 47), .97);
      left.rotation.set(-1.15, 0, .52); right.rotation.set(-1.15, 0, -.52);
      head.rotation.set(.14, .22 * Math.sin(t * 1.9), .03 * Math.sin(t * 53));
    } else if (kind === 'warm') {
      // 두 손을 불에 쬐며 흐뭇하게 흔들흔들
      whole.rotation.z = .07 * Math.sin(t * 3.4);
      whole.scale.y = 1 + .02 * Math.sin(t * 6.8);
      left.rotation.set(-1.45 + .08 * Math.sin(t * 5), 0, -.12); right.rotation.set(-1.45 - .08 * Math.sin(t * 5), 0, .12);
      head.rotation.set(-.14, 0, .06 * Math.sin(t * 3.4));
    } else {
      // 어깨 위로 천천히 들었다가 단숨에 내려치고, 튀어 오른 채 잠깐 쉰다
      const u = t % SWING, lift = smoothstep(u, .05, STRIKE - .12), hit = smoothstep(u, STRIKE - .1, STRIKE), back = smoothstep(u, STRIKE + .02, SWING);
      const a = lerp(lerp(-.55, -2.75, lift), -.35, hit) - .2 * Math.sin(Math.PI * back);
      left.rotation.set(a, 0, .1); right.rotation.set(a * .82, 0, -.34);
      whole.rotation.x = lerp(lerp(.02, -.2, lift), .3, hit) * (1 - back) + .02 * back;
      whole.position.y = -.05 * hit * (1 - back) + .04 * lift * (1 - hit);
      head.rotation.x = -.12 * lift + .16 * hit;
    }
  }
}
