// 세계수의 엘프들과, 볼거리의 답례로 떠오르는 유물.
import * as THREE from 'three';
import { createActor, type Actor } from './assets';
import { relicModel, type DisplayRelic } from './relic-models';
import { addOutline, toonMaterial } from './toon';

const { smoothstep, lerp } = THREE.MathUtils;

/** 벌이 다 사라진 뒤 나무를 보는 시간, 앞줄이 장궁을 받들어 올리는 때, 떠오르기 시작한 유물이 카드가 되기까지(초) */
export const TREE_SECONDS = 6.4, BEE_GIFT = 2.3, GIFT_CARD = .8;

/** 나무의 가지와 뿌리에 선 자리(나무 모형의 자리). 뒤의 넷은 집 쪽 뿌리 위의 앞줄이다 */
const SPOTS: readonly (readonly [number, number, number])[] = [
  [-128, 97, 62], [-108, 97, 66], [-90, 97, 58], [92, 131, 58], [112, 131, 66], [132, 131, 60],
  [-36, 108, 44], [-10, 112, 56], [18, 115, 54], [40, 119, 40],
  [-34, 21, 72], [-8, 23, 80], [20, 26, 77], [48, 29, 60],
];
const FRONT = 10;
/** 1km 밖에서도 보이게 사람보다 훨씬 크다 */
const SIZE = 15.5;
/** 머리, 윗도리, 바지, 짙은 옷단 */
const LOOKS = [
  { Hair: 0xf4d25a, Tank: 0xe9f2d0, Shorts: 0x2f8f6a, Turnup: 0x1f6f56 },
  { Hair: 0xd9693a, Tank: 0xf3e6c8, Shorts: 0x2f7f96, Turnup: 0x235f7c },
  { Hair: 0xf3ecd2, Tank: 0xe6ecf7, Shorts: 0xb98a2f, Turnup: 0x8a6424 },
] as const;

/** 궁수와 같은 몸에 머리와 옷의 색만 달리한다. 벌이 사라지면 몰려나와 뛰고, 앞줄은 장궁을 받들어 올린다. */
export class ElfCrowd {
  readonly root = new THREE.Group();
  private readonly elves: Actor[] = [];
  private last = 0;

  constructor() { this.root.visible = false; }

  /** 몸을 만들어 둔다. 처음 보이는 순간에 한꺼번에 만들면 화면이 멈칫한다 */
  prepare(): void {
    if (this.elves.length) return;
    const dyes = LOOKS.map(() => new Map<THREE.Material, THREE.Material>());
    SPOTS.forEach((_, i) => {
      const actor = createActor('archer'), look = LOOKS[i % LOOKS.length] as Record<string, number>, dyed = dyes[i % LOOKS.length];
      const dye = (m: THREE.Material): THREE.Material => {
        const color = look[m.name];
        let own = dyed.get(m);
        if (!own) {
          own = m.clone();
          // 나무처럼 멀리서도 안개에 바래지 않는다
          (own as THREE.Material & { fog: boolean }).fog = false;
          if (color !== undefined) (own as THREE.MeshToonMaterial).color.setHex(color);
          dyed.set(m, own);
        }
        return own;
      };
      actor.object.traverse(o => {
        if (!(o instanceof THREE.Mesh)) return;
        o.material = Array.isArray(o.material) ? o.material.map(dye) : dye(o.material);
        o.castShadow = false;
      });
      actor.setUnarmed?.(true);
      actor.play('idle');
      this.elves.push(actor);
      this.root.add(actor.object);
    });
  }

  /** t: 벌이 다 사라진 뒤 흐른 초 */
  update(show: boolean, t: number): void {
    this.root.visible = show;
    if (!show) return;
    this.prepare();
    const dt = Math.min(.1, Math.max(0, t - this.last));
    this.last = t;
    this.elves.forEach((actor, i) => {
      const o = actor.object, front = i >= FRONT;
      // 하나씩 튀어나와 저마다의 박자로 뛴다. 앞줄은 장궁을 받들어 올릴 때 멈춰 선다
      const born = smoothstep(t - .15 - i * 7 % SPOTS.length * .05, 0, .3), calm = front ? smoothstep(t, BEE_GIFT - .5, BEE_GIFT) : 0;
      o.visible = born > 0;
      if (!o.visible) return;
      const u = (t * 1.75 + i * .37) % 1, wild = 1 - calm, up = 4 * u * (1 - u) * wild, land = (Math.exp(-u * 14) + Math.exp(-(1 - u) * 14)) * wild;
      const [x, y, z] = SPOTS[i], size = SIZE * born;
      actor.setCheering?.(calm < .5 || t > BEE_GIFT);
      actor.update(dt);
      o.position.set(x, y + 13 * up, z);
      o.rotation.set(0, (front ? .16 : .3) * Math.sin(t * 5.1 + i * 2.3) * wild, .16 * Math.sin(t * 5.5 + i) * wild);
      o.scale.set(size * (1 + .08 * land), size * (1 - .1 * land), size * (1 + .08 * land));
    });
  }
}

/** 답례로 내어 주는 유물: 모두의 머리 위로 떠올라 한 바퀴 돌며 빛난다. 곧이어 화면 가운데에 유물 카드가 뜬다(Hud.relicReveal). */
export class RelicGift {
  readonly root = new THREE.Group();
  private readonly from: THREE.Vector3;
  private readonly to: THREE.Vector3;
  private readonly size: number;

  /** size: 다 떠올랐을 때의 키(부모의 자리) */
  constructor(relic: DisplayRelic, from: readonly [number, number, number], to: readonly [number, number, number], size: number) {
    this.from = new THREE.Vector3(...from);
    this.to = new THREE.Vector3(...to);
    const geo = relicModel(relic).scale(.01, .01, .01);
    geo.center();
    const body = new THREE.Mesh(geo, toonMaterial(0xffffff, { vertexColors: true })), box = geo.boundingBox!;
    (body.material as THREE.Material & { fog: boolean }).fog = false;
    addOutline(body, .012);
    this.size = size / (box.max.y - box.min.y);
    this.root.add(body);
    this.root.visible = false;
  }

  /** t: 떠오르기 시작한 뒤 흐른 초. 음수면 아직 */
  update(t: number): void {
    this.root.visible = t >= 0 && t < 1.1;
    if (!this.root.visible) return;
    // 카드가 뜨면 자리를 내준다
    const k = smoothstep(t, 0, .7), pop = Math.min(1, t / .18) * (1 + .18 * Math.sin(Math.PI * k)) * (1 - smoothstep(t, .85, 1.1));
    this.root.rotation.y = (1 - k) * -Math.PI * 2 + .35 * Math.sin(t * 1.8);
    this.root.scale.setScalar(Math.max(.001, this.size * pop));
    this.root.position.set(lerp(this.from.x, this.to.x, k), lerp(this.from.y, this.to.y, k) + Math.sin(t * 2.4) * .04 * this.size * k, lerp(this.from.z, this.to.z, k));
  }
}
