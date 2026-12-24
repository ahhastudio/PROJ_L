// 마당 옆 드워프네 살림. 설원의 모닥불을 붙여 주면 드워프들이 이사 와서, 광부는 쉬지 않고 금을 캐고 식구들은 불을 쬔다.
import * as THREE from 'three';
import type { Progress } from '../sim/types';
import { blaze, campLogs, tent } from './dwarf-camp';
import { DwarfModel, loadDwarf, MINER, STRIKE, SWING, type DwarfLook } from './dwarf-model';
import { box, cone, cyl, glowing, merge, part } from './models';
import type { Geo } from './wonder-parts';
import { addOutline, toonMaterial } from './toon';

/** 광산 자리(sim 좌표). 마왕성(북)의 반대편, 인간 성 쪽 울타리 바로 밖이다. 살림은 집을 마주 본다 */
export const MINE = { wx: -11.5, wy: -25 } as const;
/** 살림이 차지한 둥근 터(sim 좌표, m). 집고양이가 천막을 뚫지 않고 돌아간다 */
export const CAMP = { wx: -19, wy: -27.5, r: 17 } as const;
const BEARING = Math.atan2(MINE.wx, MINE.wy);
/** 이만큼 광산 쪽을 보면 걸어 들어온다. 딴 데만 보고 있으면 PATIENCE초 뒤에 온다 */
const IN_VIEW = .55, PATIENCE = 12;
const SCALE = 1.25, WALK = 26, ENTRY = 4.6, SPARKS = 12;
/** 광부는 광맥 왼쪽에 서서 오른쪽을 내려친다 */
const STAND = [-2.5, .7] as const, FACE = 1.12;
/** 모닥불 자리와, 둘러앉은 식구들 [x, z, 옷차림] */
const HEARTH = [12.2, 2] as const;
const KIN: readonly (readonly [number, number, DwarfLook])[] = [[9.7, .9, { beard: 0xf3ead6, tunic: 0xb8463a }], [14.6, .2, { beard: 0xf0b83c, tunic: 0x7a5aa8 }]];

function camp(): THREE.Group {
  const g = new THREE.Group(), rock = 0x8d8a9c, dark = 0x6b687e, gold = 0xffc02e, wood = 0x8a5a36, iron = 0x4a4658;
  const lump = (r: number, c: number, x: number, y: number, z: number, sy = .8, ry = 0): Geo => part(new THREE.IcosahedronGeometry(r, 0), c, { x, y, z, sy, ry });
  const ore = new THREE.Mesh(merge([
    lump(2.1, rock, 1.1, .8, -.5, .95, .3), lump(1.5, dark, 2.9, .5, -.2, .8, 1), lump(1.35, dark, -.1, .4, -1.3, .8, 2), lump(1.2, rock, 2.2, 1.9, -1, .9, 1.7), lump(.95, rock, .2, .3, 1, .7, .8),
    // 금맥
    ...([[.1, 1.7, .7, .5], [1.4, 1.35, 1.2, .62], [2.5, 1.2, .95, .46], [1.0, 2.55, -.1, .44], [2.6, 2.6, -.4, .4], [-.4, .8, -.2, .36], [3.6, .9, .8, .34]] as const).map(([x, y, z, r], i) =>
      part(new THREE.OctahedronGeometry(r, 0), gold, { x, y, z, ry: i, rz: i * .7 })),
  ]), toonMaterial(0xffffff, { vertexColors: true }));
  addOutline(ore, .05);
  // 금을 가득 실은 광차와 나무 기둥에 건 등
  const cart = new THREE.Mesh(merge([
    part(box(2.1, 1.05, 1.5), wood, { x: 5.6, y: 1.15, z: 1.3, ry: -.35 }), part(box(2.3, .22, 1.7), iron, { x: 5.6, y: 1.72, z: 1.3, ry: -.35 }),
    ...[-1, 1].flatMap(a => [-1, 1].map(b => part(cyl(.34, .34, .2, 10), iron, { x: 5.6 + a * .72 + b * .26, y: .34, z: 1.3 + b * .72 - a * .26, rx: Math.PI / 2, rz: 0 }))),
    ...([[5.1, 1.6], [5.9, 1.1], [5.6, 1.7], [6.1, 1.6], [5.3, .95]] as const).map(([x, z], i) => part(new THREE.IcosahedronGeometry(.5, 0), i % 2 ? 0xffd75a : gold, { x, y: 1.95 + .12 * (i % 3), z, ry: i })),
    part(cyl(.13, .17, 3.6, 7), wood, { x: -4.6, y: 1.8, z: -1 }), part(box(1.3, .16, .16), wood, { x: -4.1, y: 3.4, z: -1 }),
    part(cone(.42, .34, 7), iron, { x: -3.65, y: 3.05, z: -1 }), part(cyl(.34, .3, .14, 7), iron, { x: -3.65, y: 2.33, z: -1 }),
  ]), toonMaterial(0xffffff, { vertexColors: true }));
  addOutline(cart, .05);
  const lamp = glowing(cyl(.26, .26, .52, 7), 0xffc65a, { x: -3.65, y: 2.65, z: -1 });
  const home = new THREE.Mesh(merge([...tent(9.6, -6, 3.5, 0xa8553f, false), ...tent(17.4, -4.6, 3.9, 0x4f6f8f, false), ...campLogs(.8, HEARTH[0], HEARTH[1])]), toonMaterial(0xffffff, { vertexColors: true }));
  addOutline(home, .05);
  g.add(ore, cart, lamp, home);
  return g;
}

export class YardMiner {
  private readonly place = new THREE.Group();
  private readonly mine = camp();
  private readonly sparks: THREE.InstancedMesh;
  private readonly shade = new THREE.Mesh(new THREE.CircleGeometry(1.15, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x23331f, transparent: true, opacity: .28, depthWrite: false }));
  private readonly m4 = new THREE.Matrix4();
  private model?: DwarfModel;
  private kin: DwarfModel[] = [];
  private readonly fire = blaze(.8, 2.3);
  private loading = false;
  private retry = 0;
  private arrival = 0;
  private waited = 0;
  private clock = 0;
  private blink = 0;
  /** 망치가 광맥을 때렸다 */
  onStrike?: () => void;

  constructor(origin: THREE.Group) {
    this.place.position.set(MINE.wx, 0, -MINE.wy);
    this.place.rotation.y = Math.PI;
    this.sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.17, 0), new THREE.MeshBasicMaterial({ color: 0xffd23a }), SPARKS);
    this.sparks.frustumCulled = false;
    this.shade.position.y = .05;
    this.fire.position.set(HEARTH[0], .15, HEARTH[1]);
    this.place.add(this.mine, this.sparks, this.shade, this.fire);
    this.place.visible = false;
    origin.add(this.place);
  }

  reset(): void { this.arrival = this.waited = this.clock = 0; this.place.visible = false; }

  prepare(): Promise<void> {
    if (this.model || this.loading) return Promise.resolve();
    this.loading = true;
    return loadDwarf().then(rig => {
      this.model = new DwarfModel(rig, MINER, true);
      this.model.group.scale.setScalar(SCALE);
      this.place.add(this.model.group);
      this.kin = KIN.map(([, , look]) => { const k = new DwarfModel(rig, look); k.group.scale.setScalar(SCALE); this.place.add(k.group); return k; });
    }).catch(() => { this.retry = 10; }).finally(() => { this.loading = false; });
  }

  /** 처음 걸어 들어와 자리를 잡은 순간에만 true. shown: 마당이나 판이다(습격이 아니다) */
  update(p: Pick<Progress, 'wondersDone' | 'miner'>, shown: boolean, yard: boolean, dt: number, aim = BEARING): boolean {
    const home = p.wondersDone.includes('dwarf');
    this.place.visible = home && shown;
    if (!home || !shown) return false;
    if (!this.model) {
      if (!this.loading && (this.retry -= dt) <= 0) void this.prepare();
      this.shade.visible = this.sparks.visible = false;
      return false;
    }
    const d = this.model;
    this.blink += dt;
    this.fire.visible = !!p.miner;
    this.fire.scale.set(1 + .08 * Math.sin(this.blink * 9), 1 + .13 * Math.sin(this.blink * 13), 1);
    this.shade.visible = true;
    if (!p.miner) {
      // 돌아온 용사가 볼 때만 걸어온다
      if (yard && (this.arrival > 0 || (this.waited += dt) > PATIENCE || Math.abs(Math.atan2(Math.sin(aim - BEARING), Math.cos(aim - BEARING))) < IN_VIEW)) this.arrival += dt;
      d.group.visible = this.shade.visible = this.arrival > 0;
      const u = Math.min(1, this.arrival / ENTRY), left = 1 - u;
      d.group.position.set(STAND[0] - WALK * left * .35, 0, STAND[1] - WALK * left);
      d.group.rotation.y = Math.atan2(.35, 1);
      d.pose(u < 1 ? 'run' : 'wave', this.arrival * .62);
      this.shade.position.set(d.group.position.x, .05, d.group.position.z);
      this.sparks.visible = false;
      this.family(this.arrival, u);
      return u >= 1;
    }
    const before = this.clock % SWING;
    this.clock += dt;
    const now = this.clock % SWING;
    d.group.visible = true;
    this.family(this.clock, 2);
    d.group.position.set(STAND[0], 0, STAND[1]);
    d.group.rotation.y = FACE;
    d.pose('mine', this.clock);
    this.shade.position.set(STAND[0], .05, STAND[1]);
    this.spray((now - STRIKE + SWING) % SWING, Math.floor((this.clock - STRIKE) / SWING));
    if (before < STRIKE && now >= STRIKE && yard) this.onStrike?.();
    return false;
  }

  /** 식구들: u가 1이 될 때까지 광부를 따라 들어오고, 살림을 차린 뒤(2)에는 불을 쬔다 */
  private family(t: number, u: number): void {
    this.kin.forEach((k, i) => {
      const [x, z] = KIN[i], left = 1 - Math.min(1, u), own = t + i * .43;
      k.group.visible = t > 0;
      k.group.position.set(x - WALK * left * .35, 0, z - WALK * left);
      k.group.rotation.y = u < 1 ? Math.atan2(.35, 1) : u < 2 ? 0 : Math.atan2(HEARTH[0] - x, HEARTH[1] - z + .9);
      k.pose(u < 1 ? 'run' : u < 2 ? 'cheer' : 'warm', u < 1 ? own * .62 : own);
    });
  }

  /** 때린 자리에서 금가루가 튄다. t: 때린 뒤 흐른 시간(초) */
  private spray(t: number, stroke: number): void {
    const k = t / .62;
    this.sparks.visible = k < 1;
    if (k >= 1) return;
    for (let i = 0; i < SPARKS; i++) {
      const r = Math.abs(Math.sin((stroke + 3) * 91.7 + i * 47.3)) % 1, a = i / SPARKS * Math.PI * 2 + r, v = 2 + 3 * r, s = (1 - k) * (.7 + r);
      this.m4.makeRotationY(a * 3 + t * 9).scale(new THREE.Vector3(s, s, s)).setPosition(-.4 + Math.cos(a) * v * t, 1.5 + (4.4 + 2.6 * r) * t - 9.5 * t * t, .95 + Math.sin(a) * v * t);
      this.sparks.setMatrixAt(i, this.m4);
    }
    this.sparks.instanceMatrix.needsUpdate = true;
  }
}
