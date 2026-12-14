// 밸런스 봇: 서툰 플레이어처럼 끝까지 자동으로 플레이하고 소요 시간을 잰다.
// `npm run bot`으로 실행하면 씨앗 5개의 결과를 표로 출력한다.
import { pathToFileURL } from 'node:url';
import { chargeRatio, resolveBearing } from '../src/sim/aim';
import { GAME_DATA } from '../src/sim/data';
import { corridorMonsters } from '../src/sim/field';
import { timeScale } from '../src/sim/pacing';
import {
  applyRaidResult, applyRunResult, buyNode, canBuy, newProgress, nodeCost, raidReady, tickCleanup,
} from '../src/sim/progress';
import { RaidSim } from '../src/sim/raid';
import { REGIONS, playerLevel } from '../src/sim/regions';
import { AUTO_FIRE_DELAY, AUTO_FIRE_RATIO } from '../src/game-flow';
import { Rng } from '../src/sim/rng';
import { RunSim } from '../src/sim/run';
import { fourAwake, startCooldowns, tickCooldowns } from '../src/sim/unions';
import { autoShotSlots, computeStats, unlockedClasses } from '../src/sim/stats';
import type {
  ClassId, GameData, Launch, Monster, NodeDef, PartyStats, Progress, RunResult,
} from '../src/sim/types';

const MAX_RUNS = 3000;
const AIM_SPREAD = 0.25;            // 판마다 마우스 방위 범위 ±(라디안, 정북 기준)
const RUN_REAL_CAP = 30;            // 한 판에서 세는 실제 시간 상한(초)
const RESULT_TREE_SECONDS = 3;      // 결과 화면 + 스킬트리
const RESULT_TREE_SECONDS_AUTO = 1; // 자동 발사 보유 시
const RAID_FIRE_FRACTION = 0.6;     // 습격 중 chargeTime의 이 비율마다 발사
const TIMELINE_SECONDS = 300;
const SEED_SPACE = 0x7fffffff;

export interface Playthrough {
  minutes: number;
  runs: number;
  defeated: boolean;
  /** 직업별 해금 시각(분). 해금 못 하면 Infinity. */
  unlockMinutes: Record<ClassId, number>;
  /** 습격 시도 순서대로 성공 여부. */
  raidResults: boolean[];
  /** 습격 시도 순서대로 걸린 시간(초). */
  raidSeconds: number[];
  /** 0분부터 5분마다의 최고 거리. */
  timeline: { minute: number; best: number }[];
  firstRunDistance: number;
  /** 처음 노드를 산 판 번호(1부터). 못 사면 Infinity. */
  firstPurchaseRun: number;
  /** 상한을 적용하기 전 가장 긴 판의 실제 시간(초). */
  maxRunSeconds: number;
  /** 구역을 처음 깬 순서: 그때의 분과 내 레벨. */
  regionClears: { id: string; minute: number; level: number }[];
  /** 네 명 합동기를 처음 쓸 수 있게 된 분, 마왕성 거리에 처음 닿은 분, 쏜 네 명 합동기 수. */
  unionMinute: number; castleMinute: number; unionShots: number;
}

/** 결계를 본 뒤에는 신수 노드(최대까지)와 그 앞 노드만 산다(나머지는 돈을 모은다). */
function beastPath(p: Progress, data: GameData, rush: Rush = 'none'): Set<string> | null {
  if ((!p.sealSeen && rush === 'none') || p.demonLordDefeated) return null;
  const want = new Set<string>();
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const add = (id: string, full: boolean): void => {
    const n = byId.get(id)!;
    const lv = p.levels[id] ?? 0;
    if (full ? lv >= n.maxLevel : lv >= 1) return;
    want.add(id);
    for (const r of n.requires) add(r, false);
  };
  for (const id of Object.values(data.balance.union.beasts)) add(id, true);
  return want.size ? want : null;
}

/** 살 수 있는 노드 중 가장 싼 것을 더는 못 살 때까지 산다. 하나라도 샀으면 true. */
function buyCheapest(p: Progress, data: GameData, rush: Rush = 'none'): boolean {
  let bought = false;
  for (;;) {
    let pick: NodeDef | null = null;
    let pickCost = Infinity;
    const only = beastPath(p, data, rush);
    // 섞기(mixed): 다음 신수 길 노드 값의 10% 아래인 노드는 길 밖이어도 산다
    let cheapPath = Infinity;
    if (only && rush === 'mixed') for (const n of data.nodes) if (only.has(n.id) && canBuy(p, n.id, data)) cheapPath = Math.min(cheapPath, nodeCost(n, p.levels[n.id] ?? 0));
    for (const n of data.nodes) {
      if (only && !only.has(n.id) && !(rush === 'mixed' && nodeCost(n, p.levels[n.id] ?? 0) <= cheapPath * 0.1)) continue;
      if (!canBuy(p, n.id, data)) continue;
      const cost = nodeCost(n, p.levels[n.id] ?? 0);
      if (cost < pickCost) { pick = n; pickCost = cost; }
    }
    if (!pick) return bought;
    buyNode(p, pick.id, data);
    bought = true;
  }
}

/** 한 판을 끝까지 돌리고 실제 시간을 잰다(몬스터 창은 RunSim이 직접 쓴다). */
export function playRun(
  data: GameData, stats: PartyStats, all: Monster[], launch: Launch, members: ClassId[] = [],
): { result: RunResult; realSeconds: number } {
  const b = data.balance;
  const dt = 1 / b.simHz;
  const sim = new RunSim(data, stats, all, launch, members);
  let real = 0;
  while (!sim.finished) {
    real += dt / timeScale(sim.leadDistance(), stats.flightSpeed, real, b);
    sim.step(dt);
  }
  return { result: sim.result(), realSeconds: real };
}

/** 사는 방식: none = 싼 것부터(결계를 본 뒤 신수), pure = 처음부터 신수 길만, mixed = 신수 길 + 아주 싼 노드. */
export type Rush = 'none' | 'pure' | 'mixed';

export function simulatePlaythrough(data: GameData, seed: number, rush: Rush = 'none'): Playthrough {
  const b = data.balance;
  const dt = 1 / b.simHz;   // 습격 시뮬레이션 간격
  const rng = new Rng(seed);
  const p = newProgress();
  let clock = 0;
  const unlockSec: Record<ClassId, number> = { sword: 0, archer: Infinity, mage: Infinity, priest: Infinity };
  const raidResults: boolean[] = [];
  const raidSeconds: number[] = [];
  const timeline = [{ minute: 0, best: 0 }];
  let firstRunDistance = 0;
  let firstPurchaseRun = Infinity;
  let maxRunSeconds = 0;
  const regionClears: { id: string; minute: number; level: number }[] = [];
  let unionMinute = Infinity, castleMinute = Infinity, unionShots = 0;

  // 시간을 흘린다. 5분 경계를 지나면 그 시점의 최고 거리를 기록한다.
  const advance = (sec: number): void => {
    clock += sec;
    tickCleanup(p, sec);
    tickCooldowns(p, sec);
    while (timeline.length * TIMELINE_SECONDS <= clock) {
      timeline.push({ minute: (timeline.length * TIMELINE_SECONDS) / 60, best: p.bestDistance });
    }
  };

  while (!p.demonLordDefeated && p.runs < MAX_RUNS) {
    // 한 판: 만충, 대충 조준
    const stats = computeStats(p, data);
    // 조준: 네 명이 모였으면 마왕성(정북)으로 합동기, 아니면 지역 레벨을 보고 고른 방향(aimFor)을 대충 겨눈다.
    const ready = fourAwake(stats, stats.active) && stats.active.every(c => !p.cooldowns[c]);
    const members = ready ? stats.active : [];
    if (fourAwake(stats, stats.active) && unionMinute === Infinity) unionMinute = clock / 60;
    if (ready) unionShots++;
    startCooldowns(p, members, stats, data);
    // 자동 발사를 샀으면 손을 놓고 70% 힘으로 쏜다(합동기는 손으로 끝까지)
    const auto = stats.autoFire && !ready;
    const ratio = auto ? AUTO_FIRE_RATIO : 1;
    const aim = ready ? 0 : aimFor(p, rng);
    const bearing = ready ? 0 : resolveBearing(aim + rng.range(-AIM_SPREAD, AIM_SPREAD), stats.chargeTime * ratio, ratio, stats.sway, b);
    const monsters = corridorMonsters(rng.int(1, SEED_SPACE), 0, 0, bearing, data, p);
    const { result, realSeconds } = playRun(data, stats, monsters, { ox: 0, oy: 0, bearing, chargeRatio: ratio, pitch: 0 }, members);
    maxRunSeconds = Math.max(maxRunSeconds, realSeconds);
    if (p.runs === 0) firstRunDistance = result.distance;
    // 자동 발사는 여러 발이 겹쳐 날 수 있다: 간격과 (간격 + 비행)/동시 공격 수 중 긴 쪽마다 한 발
    const flight = Math.min(RUN_REAL_CAP, realSeconds);
    const delay = stats.autoFireDelay ?? AUTO_FIRE_DELAY;
    advance((auto ? Math.max(delay, (delay + flight) / Math.max(1, autoShotSlots(stats))) : stats.chargeTime + flight)
      + (stats.autoFire ? RESULT_TREE_SECONDS_AUTO : RESULT_TREE_SECONDS));
    const levelBefore = playerLevel(p);
    const got = applyRunResult(p, result, data);
    for (const id of got.regions) regionClears.push({ id, minute: clock / 60, level: levelBefore });
    if (p.bestDistance >= b.roadLength && castleMinute === Infinity) castleMinute = clock / 60;

    // 습격: 일정 간격으로 덜 찬 차지로 쏜다
    if (raidReady(p)) {
      const rs = computeStats(p, data);
      const raid = new RaidSim(data, p.raidsCleared, rng.int(1, SEED_SPACE), p.foePending, p.raidLayout);
      const interval = rs.chargeTime * RAID_FIRE_FRACTION;
      const ratio = chargeRatio(interval, rs.chargeTime);
      let nextFire = interval;
      while (raid.outcome === 'ongoing') {
        if (raid.time + 1e-9 >= nextFire) {
          // 줄 조준이 없어져 습격은 갈래들을 번갈아 쏜다
          raid.fire(rs, { ox: 0, oy: 0, bearing: raid.streams[Math.floor(nextFire / interval) % raid.streams.length], chargeRatio: ratio, pitch: 0 });
          nextFire += interval;
        }
        raid.step(rs, dt);
      }
      advance(raid.time);
      const success = raid.outcome === 'success';
      applyRaidResult(p, success, raid.result().gold, unlockedClasses(p, data), data, rng, raid.foe, raid.bossKilled);
      raidResults.push(success);
      raidSeconds.push(raid.time);
    }

    if (buyCheapest(p, data, rush) && firstPurchaseRun === Infinity) firstPurchaseRun = p.runs;
    for (const cls of unlockedClasses(p, data)) if (unlockSec[cls] === Infinity) unlockSec[cls] = clock;
  }

  const toMin = (s: number): number => s / 60;
  return {
    minutes: toMin(clock),
    runs: p.runs,
    defeated: p.demonLordDefeated,
    unlockMinutes: {
      sword: 0, archer: toMin(unlockSec.archer), mage: toMin(unlockSec.mage), priest: toMin(unlockSec.priest),
    },
    raidResults,
    raidSeconds,
    timeline,
    firstRunDistance,
    firstPurchaseRun,
    maxRunSeconds,
    regionClears,
    unionMinute, castleMinute, unionShots,
  };
}

/**
 * 봇이 쏠 방향(라디안): 아직 못 깬 구역 가운데 내 레벨로 갈 만한(빨강이 아닌) 가장 낮은 구역의 방향.
 * 갈 만한 곳이 없으면 못 깬 가장 낮은 구역, 다 깼으면 마왕성(정북).
 */
function aimFor(p: Progress, rng: Rng): number {
  const lv = playerLevel(p);
  const open = REGIONS.filter((r) => !p.regionsCleared.includes(r.id)).sort((a, b) => a.level - b.level);
  const pick = open.find((r) => r.level <= lv) ?? open[0];
  if (!pick) return 0;
  const half = (pick.sector.toDeg - pick.sector.fromDeg) / 2 * 0.6;
  return ((pick.sector.fromDeg + pick.sector.toDeg) / 2 + rng.range(-half, half)) * Math.PI / 180;
}

// ---- CLI ----

const BOT_SEEDS = [1, 2, 3, 4, 5];

function fmtMin(m: number): string {
  return Number.isFinite(m) ? m.toFixed(1) : '-';
}

function printTable(rows: { seed: number; r: Playthrough }[]): void {
  const header = ['seed', '총 분', '판 수', '마왕', '궁수', '마법사', '성직자', '습격', '습격 시간 s', '첫 판 m', '첫 구매', '최장 판 s'];
  const lines = rows.map(({ seed, r }) => [
    String(seed), r.minutes.toFixed(1), String(r.runs), r.defeated ? 'O' : 'X',
    fmtMin(r.unlockMinutes.archer), fmtMin(r.unlockMinutes.mage), fmtMin(r.unlockMinutes.priest),
    r.raidResults.map((ok) => (ok ? 'O' : 'X')).join(''),
    r.raidSeconds.map((t) => t.toFixed(0)).join(' '),
    r.firstRunDistance.toFixed(0), String(r.firstPurchaseRun), r.maxRunSeconds.toFixed(1),
  ]);
  const widths = header.map((h, i) => Math.max(h.length, ...lines.map((l) => l[i].length)));
  const fmt = (cells: string[]): string => cells.map((c, i) => c.padStart(widths[i])).join(' | ');
  console.log(fmt(header));
  console.log(widths.map((w) => '-'.repeat(w)).join('-+-'));
  for (const l of lines) console.log(fmt(l));
  console.log('');
  console.log('5분마다 최고 거리(m)');
  for (const { seed, r } of rows) {
    console.log(`seed ${seed}: ${r.timeline.map((t) => `${t.minute}:${Math.round(t.best)}`).join(' ')}`);
  }
}

function main(): void {
  const rows = BOT_SEEDS.map((seed) => ({ seed, r: simulatePlaythrough(GAME_DATA, seed) }));
  printTable(rows);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
