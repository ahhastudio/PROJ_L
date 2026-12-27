// 마당의 집 지키기: 집 앞에 모인 손님 몇이 틈틈이 집을 때리러 온다. 습격과 같은 규칙(house.hp·fence·spikes)을 쓴다.
// 울타리 칸(yard-rails.ts)부터 부수고, 무너진 칸으로 들어와 집을 때린다. 집이 무너지면 치워야 하고, 그동안 마물도 쉰다.
// 마물은 내가 모아 쏴서 안개를 걷은 길로만 온다.
import { peacefulAt } from './field';
import { FOG_BINS, FOG_RING, type Fog } from './fog';
import { killMonster } from './projectiles';
import { bearingOff, YardRails } from './yard-rails';
import type { YardVisitors } from './yard-visitors';
import type { GameData, PartyStats, SimEvent } from './types';

export interface Road { bearing: number; reach: number }
/** 이만큼 안쪽의 방위는 같은 길로 친다(라디안) */
const SAME_ROAD = .4;
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export interface SiegeFrame { cleaning: boolean; held: boolean; dragon: boolean; miner: boolean }

export class YardSiege {
  readonly rails = new YardRails();
  /** 집에 남은 힘과 울타리 모든 칸의 평균 0..1 */
  house = 1;
  fence = 1;
  /** 지금 때리고 있는 마물 수 */
  biting = 0;
  /** 집이 흔들리는 정도 0..1(화면이 읽는다) */
  shudder = 0;
  /** 뚫어 놓은 길. 맨 뒤가 마지막에 공격한 길이다. 켜자마자는 앞길 쪽 */
  readonly roads: Road[] = [{ bearing: 0, reach: 300 }];
  /** 새 길이 생긴 지 지난 시간(초) */
  roadAge = 9;
  onRail?: (rail: number) => void;
  onCue?: (cue: 'bite' | 'rail' | 'fall') => void;
  onThorn?: (e: SimEvent & { type: 'kill' }) => void;
  private bitten = 0;
  private wait = 0;
  private next = 0;
  private cue = 0;

  constructor(private readonly data: GameData, private readonly fog: () => Fog) {}

  /** 한 프레임. 집이 무너졌으면 true. */
  step(dt: number, yard: YardVisitors, stats: PartyStats, f: SiegeFrame): boolean {
    const b = this.data.balance, t = b.visitors.home;
    this.shudder *= Math.exp(-7 * dt);
    this.biting = 0;
    this.roadAge += dt;
    yard.truce = f.cleaning;
    this.rails.strength = t.rail * (1 + stats.house.fence);
    this.rails.mend(dt, f.miner ? t.rebuild * .6 : t.rebuild);
    this.fence = this.rails.whole;
    const band = Math.max(1, Math.min(4, stats.active.length)) - 1;
    yard.limit = t.limit[band];
    yard.others = t.others[band];
    yard.columnSize = t.column[band];
    this.share(yard);
    if (f.cleaning) { this.bitten = this.wait = 0; this.house = 1; yard.callOff(); return false; }
    this.wait += dt;
    if (f.held || f.dragon || this.wait < t.grace) return false;
    // 무엇을 하고 있든 늘 같은 속도로 몰려온다(무리로 오면 그 수만큼 다음까지 쉰다)
    if ((this.next -= dt) <= 0) this.next = yard.enlist(t.most[band]) ? t.every * yard.sent : .5;
    this.biting = yard.bite(this.rails, dt, b.yardRadius + .9, b.houseRadius + 1.1);
    for (const i of yard.broken) { this.onRail?.(i); this.onCue?.('rail'); }
    this.bitten = Math.max(0, this.bitten + yard.gnaw * dt - (t.mend + (f.miner ? t.dwarves : 0)) * dt);
    this.house = Math.max(0, 1 - this.bitten / (t.hold * stats.house.hp));
    if (this.biting && stats.house.spikes > 0) {
      const out: SimEvent[] = [];
      for (const m of yard.biters) if ((m.hp -= m.maxHp * stats.house.spikes * dt * (m.vulnerable ?? 1)) <= 0) killMonster(m, 'defense', stats, out);
      for (const e of out) if (e.type === 'kill') this.onThorn?.(e);
    }
    if (this.biting && (this.cue -= dt) <= 0) {
      this.cue = Math.max(.28, .75 - .05 * this.biting);
      if (yard.gnaw) this.shudder = Math.min(1, .35 + .08 * yard.gnaw);
      this.onCue?.('bite');
    }
    if (this.house > 0) return false;
    yard.callOff();
    this.bitten = this.biting = this.wait = 0;
    this.house = this.shudder = 1;
    this.onCue?.('fall');
    return true;
  }

  /** 모아 쏜 공격이 끝났다. 안개가 걷힌 그 줄기가 길이 되어 마물이 몰려온다. */
  provoke(at: { ox: number; oy: number; bearing: number }, reach: number): void {
    const x = at.ox + Math.sin(at.bearing) * reach, y = at.oy + Math.cos(at.bearing) * reach, b = Math.atan2(x, y);
    if (reach < 15 || peacefulAt(b, this.data)) return;
    const road = this.roadNear(b, Math.hypot(x, y));
    const same = this.roads.findIndex((r) => Math.abs(bearingOff(r.bearing, road.bearing)) < SAME_ROAD);
    if (same < 0) { this.roads.push(road); this.roadAge = 0; return; }
    // 조금씩 흔들리는 조준에 길이 끌려다니지 않는다. 더 깊이 뚫린 길이 생겼을 때만 옮긴다
    const [was] = this.roads.splice(same, 1);
    this.roads.push(road.reach > was.reach || Math.abs(bearingOff(was.bearing, road.bearing)) > SAME_ROAD / 2 ? road : was);
  }

  /** 켜자마자: 밝혀 놓은 길 모두. 깊은 길부터 고르고 붙어 있는 것은 하나로 친다. 가장 깊은 길(비슷하면 앞길 쪽)이 맨 뒤에 온다. */
  firstRoads(): void {
    const most = this.data.balance.visitors.reach, all: (Road & { score: number })[] = [];
    for (let k = 0; k < FOG_BINS; k++) {
      const bearing = wrapPi(k * Math.PI / 180), reach = this.cleared(bearing);
      if (reach >= 2 * FOG_RING && !peacefulAt(bearing, this.data)) all.push({ bearing, reach, score: Math.min(reach, most) - 20 * Math.abs(bearing) });
    }
    all.sort((a, b) => b.score - a.score);
    const roads: Road[] = [];
    for (const { bearing, reach } of all) if (!roads.some((r) => Math.abs(bearingOff(r.bearing, bearing)) < SAME_ROAD)) roads.push({ bearing, reach });
    if (roads.length) this.roads.splice(0, Infinity, ...roads.reverse());
  }

  /** 그 방위로 집에서부터 끊기지 않고 밝혀진 거리(m) */
  cleared(bearing: number): number {
    const fog = this.fog(), bin = Math.floor(((bearing / (Math.PI * 2)) % 1 + 1) % 1 * FOG_BINS + 1e-6);
    let ring = 0;
    while (ring < fog.rings && fog.cell(ring, bin)) ring++;
    return ring * FOG_RING;
  }

  /** 그 방위 둘레(±12°)에서 밝혀 놓은 가장 깊은 길. 비슷하면 가까운 쪽. */
  private roadNear(bearing: number, far: number): Road {
    const most = this.data.balance.visitors.reach;
    let road: Road = { bearing, reach: Math.max(far, this.cleared(bearing)) }, best = -Infinity;
    for (let k = -12; k <= 12; k++) {
      const at = bearing + k * Math.PI / 180, reach = this.cleared(at), score = Math.min(reach, most) - 8 * Math.abs(k);
      if (score > best && !peacefulAt(at, this.data)) { best = score; road = { bearing: wrapPi(at), reach }; }
    }
    return road;
  }

  private share(yard: YardVisitors): void {
    yard.fronts = this.roads.map((r) => r.bearing);
    yard.depths = this.roads.map((r) => r.reach);
  }
}
