// 마당의 집 지키기: 집 앞에 모인 손님 몇이 틈틈이 집을 때리러 온다. 습격과 같은 규칙(house.hp·fence·spikes)을 쓴다.
// 울타리 칸(yard-rails.ts)부터 부수고, 무너진 칸으로 들어와 집을 때린다. 집이 무너지면 치워야 하고, 그동안 마물도 쉰다.
// 마물은 내가 모아 쏴서 안개를 걷은 길로만 온다.
import { peacefulAt, zoneAt } from './field';
import { FOG_BINS, FOG_RING, FRONT_SEEN, type Fog } from './fog';
import { killMonster } from './projectiles';
import { bearingOff, YardRails } from './yard-rails';
import type { YardVisitors } from './yard-visitors';
import type { GameData, Monster, PartyStats, SimEvent } from './types';

/** age: 열린 뒤 지난 시간(초). 처음에는 조금씩 온다. 없으면 이미 다 자란 길이다 */
export interface Road { bearing: number; reach: number; waveIn?: number; age?: number }
/** 이만큼 안쪽의 방위는 같은 길로 친다(라디안) */
const SAME_ROAD = .4;
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** 평소에 마물이 오는 길의 수: 최근에 뚫은 것부터 */
const CALM_ROADS = 3;
/** 길이 뚫린 뒤 화난 무리가 내달리는 시간(초) */
const RUSH_SECONDS = 26;

export interface SiegeFrame { /** 큰 습격이 코앞이다: 열린 길 모두에서 멀리 모여든다 */ soon?: boolean; /** 자명종의 고블린이 집에 닿았다 */ pending?: boolean; cleaning: boolean; held: boolean; dragon: boolean; miner: boolean }

/** 울타리가 뚫린 동안 몰려드는 빠르기의 배수 */
const POUR = 4;

export class YardSiege {
  readonly rails = new YardRails();
  /** 집에 남은 힘과 울타리 모든 칸의 평균 0..1 */
  house = 1;
  fence = 1;
  /** 지금 때리고 있는 마물 수 */
  biting = 0;
  /** 집이 흔들리는 정도 0..1(화면이 읽는다) */
  shudder = 0;
  /** 뚫어 놓은 길. 맨 뒤가 마지막에 공격한 길이다. 새 게임에는 없다: 처음 끝까지 모아 쏜 공격이 첫 길을 연다 */
  readonly roads: Road[] = [];
  /** 새 길이 생긴 지 지난 시간(초) */
  roadAge = 99;
  onRail?: (rail: number) => void;
  /** 큰 습격이 끝나기까지 남은 초. 아니면 0 */
  horde = 0;
  /** 큰 습격이 시작됐다(null), 막아 냈다(true), 집이 털렸다(false) */
  onHorde?: (held: boolean | null) => void;
  onCue?: (cue: 'bite' | 'rail' | 'fall') => void;
  onThorn?: (e: SimEvent & { type: 'kill' }, m: Monster) => void;
  /** 집이 무너진 뒤 마물을 들판으로 돌려보냈다 */
  private sentHome = false;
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
    // 길이 열린 지 얼마 안 됐으면 조금씩만 온다
    let surge = 0;
    for (const r of this.roads) {
      if (r.age !== undefined && !f.cleaning && (r.age += dt) >= t.ramp) r.age = undefined;
      surge = Math.max(surge, yard.surge(r));
    }
    const grow = (from: number, to: number) => from + (to - from) * surge;
    yard.limit = Math.round(grow(t.limit[band] * .05, t.limit[band]));
    yard.others = t.others[band];
    yard.columnSize = t.column[band];
    yard.holding = !!f.soon && this.horde <= 0 && !f.cleaning;
    yard.encircle = this.horde > 0 || yard.holding;
    // 평소에는 최근에 뚫은 길로만 오고, 큰 습격 때는 열린 길 모두에서 온다
    yard.roads = yard.encircle ? this.roads : this.roads.slice(-CALM_ROADS);
    yard.restless = this.horde > 0;
    yard.rushing = this.roadAge < RUSH_SECONDS;
    // 큰 습격: 마지막에 뚫은 길만이 아니라 열린 길 모두에서 고르게 몰려온다
    const big = b.visitors.horde;
    let most = t.most[band], rate = 1;
    if (this.horde > 0) {
      most *= big.most * (1 + Math.min(1, this.roads.length / 14));
      rate = big.rate;
      yard.others = 1 - 1 / Math.max(1, this.roads.length);
      yard.columnSize = Math.floor(yard.columnSize * big.column);
    }
    if (big.on && !b.raid.enabled && !f.dragon && !f.held && !yard.royalAttack && !f.cleaning) {
      if (this.horde > 0) { if ((this.horde -= dt) <= 0) this.endHorde(true); }
      else if (f.pending && this.roads.length) { this.horde = big.seconds; this.wait = Math.max(this.wait, t.grace); this.next = 0; this.onHorde?.(null); }
    }
    if (f.cleaning) { this.bitten = this.wait = 0; this.house = 1; yard.callOff(); if (!this.sentHome) yard.disperse(); this.sentHome = true; return false; }
    this.sentHome = false;
    this.wait += dt;
    if (f.held || f.dragon || (this.wait < t.grace && !yard.royalAttack)) return false;
    // 무엇을 하고 있든 늘 같은 속도로 몰려온다(무리로 오면 그 수만큼 다음까지 쉰다)
    // 울타리가 뚫리면 차례를 기다리지 않는다: 집과 남은 울타리에 자리가 있는 만큼 우르르 덤빈다
    const places = yard.places(this.rails);
    if (places) { most = Math.max(most, places * surge * (this.horde > 0 ? 2 : 1)); rate *= grow(1, POUR); }
    if (this.wait >= t.grace && (this.next -= dt) <= 0) this.next = yard.enlist(Math.round(grow(2, most))) ? t.every / rate / Math.max(.15, surge) * yard.sent : .5;
    this.biting = yard.bite(this.rails, dt, b.yardRadius + .9, b.houseRadius + 1.1);
    for (const i of yard.broken) { this.onRail?.(i); this.onCue?.('rail'); }
    if (yard.broken.length) this.next = 0;      // 뚫린 틈으로 곧바로 한 떼가 밀려든다
    this.bitten = Math.max(0, this.bitten + yard.gnaw * dt - (t.mend + (f.miner ? t.dwarves : 0)) * dt);
    this.house = Math.max(0, 1 - this.bitten / (t.hold * stats.house.hp));
    if (this.biting && stats.house.spikes > 0) {
      const out: SimEvent[] = [];
      for (const m of yard.biters) {
        if ((m.hp -= m.maxHp * stats.house.spikes * dt * (m.vulnerable ?? 1)) > 0) continue;
        killMonster(m, 'defense', stats, out);
        const e = out.pop();
        if (e?.type === 'kill') this.onThorn?.(e, m);
      }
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
    if (this.horde > 0) this.endHorde(false);
    return true;
  }
  private endHorde(held: boolean): void { this.horde = 0; this.onHorde?.(held); }

  /** 모아 쏜 공격이 끝났다. 안개가 걷힌 그 줄기가 길이 되어 마물이 몰려온다. */
  provoke(at: { ox: number; oy: number; bearing: number }, reach: number, blocked = false): void {
    const x = at.ox + Math.sin(at.bearing) * reach, y = at.oy + Math.cos(at.bearing) * reach, b = Math.atan2(x, y);
    if (reach < 15 || peacefulAt(b, this.data)) return;
    // 안개 칸은 100m 단위라 경계 너머까지 밝아진다. 실제 발사 끝점을 기록한다.
    // 문지기에게 막혔으면 경계 바로 안쪽이다. 쓰러뜨린 경우에만 다음 지역을 연다.
    const far = Math.hypot(x, y);
    const gate = this.data.zones.gatekeepers.find(r => Math.abs(r - far) < .001);
    const road: Road = { bearing: b, reach: gate === undefined ? Math.min(this.data.balance.roadLength, far) : gate - (blocked ? .01 : 0), age: 0 };
    let same = -1, closest = SAME_ROAD;
    for (const [i, r] of this.roads.entries()) {
      const off = Math.abs(bearingOff(r.bearing, b));
      if (off < closest) { same = i; closest = off; }
    }
    if (same < 0) { this.roads.push(road); this.roadAge = 0; return; }
    // 조금씩 흔들리는 조준에 길이 끌려다니지 않는다. 더 깊이 뚫린 길이 생겼을 때만 옮긴다
    const [was] = this.roads.splice(same, 1);
    if (road.reach <= was.reach) { this.roads.push(was); return; }
    road.age = was.age;
    // 이웃한 두 길 사이로 쐈을 때는 두 길이 겹치거나 저장 복구 때 합쳐지지 않도록 한다.
    if (this.roads.some(r => Math.abs(bearingOff(r.bearing, b)) < SAME_ROAD)) road.bearing = was.bearing;
    if (zoneAt(road.reach, this.data) === zoneAt(was.reach, this.data)) road.waveIn = was.waveIn;
    this.roads.push(road);
  }

  /** 이 공격이 새 길을 내거나 있던 길을 더 깊이 뚫는가 */
  digs(at: { ox: number; oy: number; bearing: number }, reach: number): boolean {
    const x = at.ox + Math.sin(at.bearing) * reach, y = at.oy + Math.cos(at.bearing) * reach, b = Math.atan2(x, y);
    return reach >= 15 && !peacefulAt(b, this.data) && !this.roads.some((r) => Math.abs(bearingOff(r.bearing, b)) < SAME_ROAD && Math.hypot(x, y) <= r.reach + 5);
  }

  /** 켜자마자: 밝혀 놓은 길 모두. 깊은 길부터 고르고 붙어 있는 것은 하나로 친다. 가장 깊은 길(비슷하면 앞길 쪽)이 맨 뒤에 온다.
   * fresh: 아직 아무것도 쏘아 보지 않은 새 게임 */
  firstRoads(saved?: readonly Road[], fresh = false): void {
    this.roads.length = 0;
    if (Array.isArray(saved)) {
      const roads: Road[] = [];
      for (const r of saved) {
        if (!r || !Number.isFinite(r.bearing) || !Number.isFinite(r.reach) || r.reach <= 0) continue;
        const bearing = wrapPi(r.bearing);
        if (peacefulAt(bearing, this.data) || roads.some(o => Math.abs(bearingOff(o.bearing, bearing)) < SAME_ROAD)) continue;
        roads.push({ bearing, reach: Math.min(r.reach, this.data.balance.roadLength),
          waveIn: Number.isFinite(r.waveIn) ? Math.max(0, Math.min(r.waveIn, this.data.balance.visitors.wave.every)) : 0,
          age: Number.isFinite(r.age) ? Math.max(0, r.age!) : undefined });
      }
      // 예전에는 아무것도 하지 않아도 집 앞길이 열려 있었다. 그것뿐이면 아직 열지 않은 것이다
      if (roads.length === 1 && roads[0].bearing === 0 && roads[0].reach === FRONT_SEEN && roads[0].age === undefined) return;
      this.roads.push(...roads);
      return;
    }
    if (fresh) return;
    // 개척 기록이 없는 옛 저장만 안개로 복구한다.
    const all: (Road & { score: number })[] = [];
    for (let k = 0; k < FOG_BINS; k++) {
      const bearing = wrapPi(k * Math.PI / 180), reach = this.cleared(bearing);
      if (reach >= 2 * FOG_RING && !peacefulAt(bearing, this.data)) all.push({ bearing, reach, score: reach - 20 * Math.abs(bearing) });
    }
    all.sort((a, b) => b.score - a.score);
    const roads: Road[] = [];
    for (const { bearing, reach } of all) if (!roads.some((r) => Math.abs(bearingOff(r.bearing, bearing)) < SAME_ROAD)) roads.push({ bearing, reach });
    this.roads.push(...roads.reverse());
  }

  /** 그 방위로 집에서부터 끊기지 않고 밝혀진 거리(m) */
  cleared(bearing: number): number {
    const fog = this.fog(), bin = Math.floor(((bearing / (Math.PI * 2)) % 1 + 1) % 1 * FOG_BINS + 1e-6);
    let ring = 0;
    while (ring < fog.rings && fog.cell(ring, bin)) ring++;
    return ring * FOG_RING;
  }
}
