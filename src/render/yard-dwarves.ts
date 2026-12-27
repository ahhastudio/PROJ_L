// 설원의 모닥불을 붙여 주면 이사 오는 드워프들. 집 벽을 나눠 맡아 상한 데를 두드려 고치고, 성하면 틈틈이 허리를 편다.
import * as THREE from 'three';
import type { Progress } from '../sim/types';
import { DwarfModel, loadDwarf, MINER, STRIKE, SWING, type DwarfLook } from './dwarf-model';
import { turnTo } from './yard-cat';

/** 딴 데만 보고 있어도 PATIENCE초 뒤에 ENTRY초 동안 달려온다 */
const PATIENCE = 2.5, ENTRY = 4.6, WALK = 28, REACH = 1, PACE = 2.4, SCALE = 1.05, CHIPS = 10;
/** 맡은 벽의 자리(방위, 도). 현관 앞(북)은 용사 자리라 비워 둔다 */
const CREW: readonly { look: DwarfLook; spots: readonly number[] }[] = [
  { look: MINER, spots: [84, 112, 98] },
  { look: { beard: 0xf3ead6, tunic: 0xb8463a }, spots: [280, 250, 265] },
  { look: { beard: 0xf0b83c, tunic: 0x7a5aa8 }, spots: [160, 194, 177] },
];
/** 집 스타일마다 세 드워프가 맡은 벽까지의 거리(m, 집 형상에서 잰 값) */
const WALLS: Record<string, readonly [number, number, number]> = {
  original: [3.3, 3.2, 3], us: [4.1, 4.1, 3.2], de: [4.1, 4.1, 3.2], es: [3.4, 3.4, 3.2], br: [4, 4.3, 3.2],
  tr: [3.4, 3.4, 3.2], jp: [4, 3.9, 3.3], cn: [3.3, 3.3, 3.2], kr: [3.7, 3.6, 3.2],
};
const DEG = Math.PI / 180;

interface Hand { body: DwarfModel; spots: readonly number[]; at: number; left: number; clock: number; spot: number; rest: boolean; }

export class YardDwarves {
  private readonly place = new THREE.Group();
  private readonly chips: THREE.InstancedMesh;
  private readonly m4 = new THREE.Matrix4();
  private readonly size = new THREE.Vector3();
  private hands: Hand[] = [];
  private loading = false;
  private retry = 0;
  private arrival = 0;
  private waited = 0;
  /** 망치가 벽을 때렸다 */
  onStrike?: () => void;

  constructor(origin: THREE.Group) {
    this.chips = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.17, 0), new THREE.MeshBasicMaterial({ color: 0xe8c48a }), CHIPS * CREW.length);
    this.chips.frustumCulled = false;
    this.chips.count = 0;
    this.place.add(this.chips);
    this.place.visible = false;
    origin.add(this.place);
  }

  reset(): void { this.arrival = this.waited = 0; this.place.visible = false; }

  prepare(): Promise<void> {
    if (this.hands.length || this.loading) return Promise.resolve();
    this.loading = true;
    return loadDwarf().then(rig => {
      this.hands = CREW.map(({ look, spots }, i) => {
        const body = new DwarfModel(rig, look, true);
        body.group.scale.setScalar(SCALE);
        this.place.add(body.group);
        return { body, spots, at: spots[0] * DEG, left: 3 + i * 1.7, clock: i * .43, spot: 0, rest: false };
      });
    }).catch(() => { this.retry = 10; }).finally(() => { this.loading = false; });
  }

  /**
   * 처음 달려와 자리를 잡은 순간에만 true.
   * shown: 습격도 합동기 촬영도 아니다. hurt: 집이 상했거나 무너져 치우는 중이다
   */
  update(p: Pick<Progress, 'wondersDone' | 'miner'>, shown: boolean, yard: boolean, hurt: boolean, skin: string, dt: number): boolean {
    const home = p.wondersDone.includes('dwarf'), settled = !!p.miner;
    this.place.visible = home && shown;
    if (!home) return false;
    if (!this.hands.length) {
      if (!this.loading && (this.retry -= dt) <= 0) void this.prepare();
      return false;
    }
    let u = 1;
    if (!settled) {
      if (yard && (this.arrival > 0 || (this.waited += dt) > PATIENCE)) this.arrival += dt;
      u = Math.min(1, this.arrival / ENTRY);
    }
    const walls = WALLS[skin] ?? WALLS.us;
    let struck = false;
    this.chips.count = 0;
    this.hands.forEach((h, i) => {
      const g = h.body.group, before = h.clock, ring = walls[i] + REACH;
      h.clock += dt;
      g.visible = settled || this.arrival > 0;
      const r = ring + WALK * (1 - u), gap = h.spots[h.spot] * DEG - h.at, walking = settled && Math.abs(gap) > .01;
      if (walking) h.at += Math.sign(gap) * Math.min(Math.abs(gap), PACE / ring * dt);
      else if (settled && (h.left -= dt) <= 0) {
        // 한 자리를 고치고 나면 잠깐 허리를 펴고 옆자리로 간다. 집이 상했으면 쉬지 않는다
        if (!h.rest && !hurt) { h.rest = true; h.left = 4 + 3 * Math.abs(Math.sin(h.clock)); }
        else { h.rest = false; h.left = hurt ? 4 : 6; h.spot = (h.spot + 1) % h.spots.length; }
      }
      if (hurt) h.rest = false;
      const s = Math.sin(h.at), c = Math.cos(h.at), way = Math.sign(gap);
      g.position.set(s * r, 0, -c * r);
      // 안쪽(벽)을 본다. 옆으로 걸을 때는 가는 쪽을 본다
      const yaw = walking ? Math.atan2(c * way, s * way) : h.rest ? Math.atan2(s, -c) : Math.atan2(-s, c);
      g.rotation.y = u < 1 ? yaw : g.rotation.y + turnTo(g.rotation.y, yaw) * (1 - Math.exp(-9 * dt));
      const run = u < 1 || walking, work = settled && !walking && !h.rest;
      h.body.pose(run ? 'run' : !settled ? 'wave' : work ? 'mine' : 'stand', run ? h.clock * .62 : h.clock);
      if (!work) return;
      const now = h.clock % SWING;
      if (before % SWING < STRIKE && now >= STRIKE) struck = true;
      this.spray(g.position.x - s * .9, .99, g.position.z + c * .9, (now - STRIKE + SWING) % SWING, Math.floor(h.clock / SWING) + i * 7);
    });
    this.chips.instanceMatrix.needsUpdate = true;
    if (struck && yard && shown) this.onStrike?.();
    return !settled && u >= 1;
  }

  /** 때린 자리에서 부스러기가 튄다. t: 때린 뒤 흐른 시간(초) */
  private spray(x: number, y: number, z: number, t: number, stroke: number): void {
    const k = t / .5;
    if (k >= 1) return;
    for (let i = 0; i < CHIPS; i++) {
      const r = Math.abs(Math.sin((stroke + 3) * 91.7 + i * 47.3)) % 1, a = i / CHIPS * Math.PI * 2 + r, v = 1 + 1.6 * r;
      this.m4.makeRotationY(a * 3 + t * 9).scale(this.size.setScalar((1 - k) * .6))
        .setPosition(x + Math.cos(a) * v * t, y + (2.4 + 1.6 * r) * t - 9.5 * t * t, z + Math.sin(a) * v * t);
      this.chips.setMatrixAt(this.chips.count++, this.m4);
    }
  }
}
