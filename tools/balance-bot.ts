// 밸런스 봇: 서툰 플레이어처럼 끝까지 자동으로 플레이하고 소요 시간을 잰다.
// `npm run bot`으로 실행하면 씨앗 5개의 결과를 표로 출력한다.
import { pathToFileURL } from 'node:url';
import { resolveBearing } from '../src/sim/aim';
import { GAME_DATA } from '../src/sim/data';
import { corridorMonsters } from '../src/sim/field';
import { timeScale } from '../src/sim/pacing';
import {
  applyRaidResult, applyRunResult, buyNode, canBuy, newProgress, nodeCost, raidReady, tickCleanup, tickRaid,
} from '../src/sim/progress';
import { Population } from '../src/sim/population';
import { RaidSim } from '../src/sim/raid';
import { REGIONS, playerLevel } from '../src/sim/regions';
import { Frenzy, type BoxHit } from '../src/sim/buff-box';
import { AUTO_FIRE_DELAY, AUTO_FIRE_RATIO } from '../src/game-flow';
import { Rng } from '../src/sim/rng';
import { RunSim, shotCorridorHalf } from '../src/sim/run';
import { fourAwake, startCooldowns, tickCooldowns } from '../src/sim/unions';
import { autoShotSlots, computeStats, unlockedClasses } from '../src/sim/stats';
import type {
  ClassId, GameData, Launch, Monster, NodeDef, PartyStats, Progress, RunResult,
} from '../src/sim/types';
import { YardVisitors } from '../src/sim/yard-visitors';

const MAX_RUNS = 3000;
const AIM_SPREAD = 0.25;            // 판마다 마우스 방위 범위 ±(라디안, 정북 기준)
const RUN_REAL_CAP = 30;            // 한 판에서 세는 실제 시간 상한(초)
const RESULT_TREE_SECONDS = 3;      // 결과 화면 + 스킬트리
const RESULT_TREE_SECONDS_AUTO = 1; // 자동 발사 보유 시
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
  /** 마당·세계 모델(yard 옵션)을 켰을 때만: 발사 횟수(자동 포함), 실제 클릭 수, 이정표(분). */
  shots?: number; clicks?: number;
  milestones?: Record<string, number>;
  /** 일반 몬스터(마당·들판)에서 번 골드와 그 밖(상자·보스·결계·습격)의 골드. */
  gold?: { common: number; other: number; raid: number };
}

/** 노는 방식: manual = 자동 발사 노드를 사지 않고 매번 직접 쏜다, auto = 자동 발사를 사면 맡긴다, mixed = 맡기되 다섯 발마다 직접 풀차지. */
export type Style = 'manual' | 'auto' | 'mixed';
export interface PlayOptions {
  rush?: Rush;
  /** 마당 밖 고블린 무리와 1천만 마리 세계(포탈 증원 포함)를 함께 돌린다. 느리다. */
  yard?: boolean;
  style?: Style;
  /** 습격 계산 횟수(초당). 기본 balance.simHz. 낮추면 습격이 빨리 끝나지만 조금 덜 정확하다. */
  raidHz?: number;
  /** 습격을 계산하지 않고 QUICK_RAID_SECONDS초 만에 이긴 것으로 친다(골드 없음). 골드 조정용으로 빠르다. */
  quickRaids?: boolean;
  /** false면 포탈 증원을 모두 고블린으로(섞인 종 이전과 비교용). */
  mix?: boolean;
  /** 버프 상자를 올 때마다 이렇게 연다. 없으면 상자가 없는 것으로 친다. */
  buffBox?: BoxHit;
  /** 판 수 상한(프로파일링용). */
  maxRuns?: number;
}
/** 빠른 습격의 길이: 앞선 실제 습격 기록(15~35초)보다 넉넉히. */
const QUICK_RAID_SECONDS = 45;
const AUTO_NODES = new Set(['lazy_autofire', 'lazy_snooze', 'lazy_deepnap', 'lazy_sleepwalk']);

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
function buyCheapest(p: Progress, data: GameData, rush: Rush = 'none', skip?: ReadonlySet<string>): boolean {
  let bought = false;
  const costOf = (n: NodeDef) => nodeCost(n, p.levels[n.id] ?? 0, data.balance.nodePricing);
  for (;;) {
    let pick: NodeDef | null = null;
    let pickCost = Infinity;
    const only = beastPath(p, data, rush);
    // 섞기(mixed): 다음 신수 길 노드 값의 10% 아래인 노드는 길 밖이어도 산다
    let cheapPath = Infinity;
    if (only && rush === 'mixed') for (const n of data.nodes) if (only.has(n.id) && canBuy(p, n.id, data)) cheapPath = Math.min(cheapPath, costOf(n));
    for (const n of data.nodes) {
      if (only && !only.has(n.id) && !(rush === 'mixed' && costOf(n) <= cheapPath * 0.1)) continue;
      if (skip?.has(n.id) || !canBuy(p, n.id, data)) continue;
      const cost = costOf(n);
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
  stream?: { loaded: number; more: (from: number, until: number) => Monster[] },
): { result: RunResult; realSeconds: number } {
  const b = data.balance;
  const dt = 1 / b.simHz;
  const sim = new RunSim(data, stats, all, launch, members);
  if (stream) sim.stream(stream.loaded, stream.more);
  let real = 0;
  while (!sim.finished) {
    real += dt / timeScale(sim.leadDistance(), stats.flightSpeed, real, b);
    sim.step(dt);
  }
  return { result: sim.result(), realSeconds: real };
}

/** 사는 방식: none = 싼 것부터(결계를 본 뒤 신수), pure = 처음부터 신수 길만, mixed = 신수 길 + 아주 싼 노드. */
export type Rush = 'none' | 'pure' | 'mixed';

export function simulatePlaythrough(data: GameData, seed: number, rushOrOptions: Rush | PlayOptions = 'none'): Playthrough {
  const opts: PlayOptions = typeof rushOrOptions === 'string' ? { rush: rushOrOptions } : rushOrOptions;
  const rush = opts.rush ?? 'none';
  const style = opts.style ?? 'auto';
  const b = data.balance;
  // 마당 모델: 영웅은 북문 앞 (0, 11.5)에 서고, 마당에서 보낸 시간만큼 세계가 움직인다.
  const world = opts.yard ? new Population(data, undefined, []) : undefined;
  if (world && opts.mix === false) world.mix = false;
  const yard = world ? new YardVisitors(data, [], world) : undefined;
  const oy = world ? 11.5 : 0;
  let shots = 0, clicks = 0;
  const milestones: Record<string, number> = {};
  const mark = (name: string) => { if (!(name in milestones)) milestones[name] = clock / 60; };
  const gold = { common: 0, other: 0, raid: 0 };
  const dt = 1 / (opts.raidHz ?? b.simHz);   // 습격 시뮬레이션 간격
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

  // 버프 상자: 습격이 아닌 시간만 흐른다. 날아오는 동안(절반쯤에서 맞힌다고 본다)까지 더해 다음 상자를 기다린다.
  const frenzy = new Frenzy(b.buffBox);
  let nextBox = b.buffBox.first + b.buffBox.flight / 2;
  const boxTime = (sec: number): void => {
    if (!opts.buffBox) return;
    frenzy.step(sec);
    nextBox -= sec;
    if (nextBox > 0) return;
    frenzy.start(opts.buffBox);
    nextBox += b.buffBox.every + b.buffBox.flight / 2;
  };

  // 시간을 흘린다. 5분 경계를 지나면 그 시점의 최고 거리를 기록한다.
  const advance = (sec: number): void => {
    clock += sec;
    // 1초 간격이면 걸음(최대 3.4m)과 증원(30초)을 놓치지 않으면서 충분히 빠르다.
    if (world && yard) for (let t = 0; t < sec; t += 1) {
      const step = Math.min(1, sec - t);
      world.step(step, p.demonLordDefeated);
      yard.step(step, 0, oy, 0, false, false);
    }
    tickCleanup(p, sec);
    tickCooldowns(p, sec);
    while (timeline.length * TIMELINE_SECONDS <= clock) {
      timeline.push({ minute: (timeline.length * TIMELINE_SECONDS) / 60, best: p.bestDistance });
    }
  };

  while (!p.demonLordDefeated && p.runs < (opts.maxRuns ?? MAX_RUNS)) {
    // 한 판: 만충, 대충 조준
    const stats = frenzy.apply(computeStats(p, data));
    // 조준: 네 명이 모였으면 마왕성(정북)으로 합동기, 아니면 지역 레벨을 보고 고른 방향(aimFor)을 대충 겨눈다.
    const ready = fourAwake(stats, stats.active) && stats.active.every(c => !p.cooldowns[c]);
    const members = ready ? stats.active : [];
    if (fourAwake(stats, stats.active) && unionMinute === Infinity) unionMinute = clock / 60;
    if (ready) unionShots++;
    startCooldowns(p, members, stats, data);
    // 자동 발사를 샀으면 손을 놓고 70% 힘으로 쏜다(합동기는 손으로 끝까지)
    const auto = stats.autoFire && !ready && style !== 'manual' && !(style === 'mixed' && shots % 5 === 4);
    const ratio = auto ? (stats.autoCharge ?? AUTO_FIRE_RATIO) : 1;
    const aim = ready ? 0 : aimFor(p, rng);
    let bearing = ready ? 0 : resolveBearing(aim + rng.range(-AIM_SPREAD, AIM_SPREAD), stats.chargeTime * ratio, ratio, stats.sway, b);
    if (auto && stats.autoAim && yard) bearing = yard.aimFor(0, oy, bearing) ?? bearing;
    shots++;
    if (!auto) clicks++;
    const fieldSeed = rng.int(1, SEED_SPACE);
    const half = shotCorridorHalf(data, stats, members);
    const load = (from: number, until: number) => corridorMonsters(fieldSeed, 0, oy, bearing, data, p, from === 0 && yard ? yard.targets() : [], world, from, until, half);
    const monsters = world ? load(0, 220) : corridorMonsters(fieldSeed, 0, 0, bearing, data, p, [], undefined, 0, Infinity, half);
    const { result, realSeconds } = playRun(data, stats, monsters, { ox: 0, oy, bearing, auto, chargeRatio: ratio, pitch: 0 }, members,
      world ? { loaded: 220, more: load } : undefined);
    if (world) {
      // 일반 몬스터 골드와 그 밖(상자·보스·결계 등)을 나눈다: 판 골드에서 특별 대상의 골드를 뺀 나머지가 일반 몬스터 몫이다.
      gold.common += result.gold - (result.specialGold ?? 0);
      gold.other += result.specialGold ?? 0;
    }
    maxRunSeconds = Math.max(maxRunSeconds, realSeconds);
    if (p.runs === 0) firstRunDistance = result.distance;
    // 자동 발사는 여러 발이 겹쳐 날 수 있다: 간격과 (간격 + 비행)/동시 공격 수 중 긴 쪽마다 한 발
    const flight = Math.min(RUN_REAL_CAP, realSeconds);
    const delay = stats.autoFireDelay ?? AUTO_FIRE_DELAY;
    const activeSeconds = auto ? Math.max(delay, (delay + flight) / Math.max(1, autoShotSlots(stats))) : stats.chargeTime + flight;
    tickRaid(p, activeSeconds, data);
    advance(activeSeconds + (stats.autoFire ? RESULT_TREE_SECONDS_AUTO : RESULT_TREE_SECONDS));
    boxTime(activeSeconds + (stats.autoFire ? RESULT_TREE_SECONDS_AUTO : RESULT_TREE_SECONDS));
    const levelBefore = playerLevel(p);
    const got = applyRunResult(p, result, data);
    if (world) {
      if (p.landmarksDone.some(id => id.startsWith('portal_'))) mark('firstPortal');
      if ((p.levels.lazy_deepnap ?? 0) >= 3) mark('autoFullCharge');
      if (p.demonLordDefeated) mark('demonLord');
    }
    for (const id of got.regions) regionClears.push({ id, minute: clock / 60, level: levelBefore });
    if (p.bestDistance >= b.roadLength && castleMinute === Infinity) castleMinute = clock / 60;

    // 습격: 일정 간격으로 덜 찬 차지로 쏜다
    if (raidReady(p) && opts.quickRaids) {
      advance(QUICK_RAID_SECONDS);
      applyRaidResult(p, true, 0, unlockedClasses(p, data), data, rng, p.foePending);
      raidResults.push(true);
      raidSeconds.push(QUICK_RAID_SECONDS);
    } else if (raidReady(p)) {
      const rs = computeStats(p, data);
      const raid = new RaidSim(data, p.raidsCleared, rng.int(1, SEED_SPACE), p.foePending);
      while (raid.outcome === 'ongoing') {
        raid.step(rs, dt);
      }
      advance(raid.time);
      const success = raid.outcome === 'success';
      applyRaidResult(p, success, raid.result().gold, unlockedClasses(p, data), data, rng, raid.foe);
      gold.raid += raid.result().gold;
      raidResults.push(success);
      raidSeconds.push(raid.time);
    }

    if (buyCheapest(p, data, rush, style === 'manual' ? AUTO_NODES : undefined) && firstPurchaseRun === Infinity) {
      firstPurchaseRun = p.runs;
      mark('firstPurchase');
    }
    for (const cls of unlockedClasses(p, data)) if (unlockSec[cls] === Infinity) unlockSec[cls] = clock;
    if (world && unlockedClasses(p, data).length > 1) mark('firstCompanion');
    if (world && fourAwake(stats, stats.active)) mark('beastsMax');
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
    ...(world ? { shots, clicks, milestones, gold } : {}),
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

/** --yard: 마당 무리·세계 모델로 수동·자동·혼합을 같은 씨앗에서 비교한다. --seeds=1,2 로 씨앗을 고른다. */
function yardReport(seeds: number[], styles: Style[] = ['manual', 'auto', 'mixed']): void {
  const order = ['firstPurchase', 'firstCompanion', 'autoFullCharge', 'firstPortal', 'beastsMax', 'demonLord'];
  console.log(['seed', 'style', '총 분', '발사', '클릭', '일반 골드', '그 밖', '습격', ...order].join('\t'));
  for (const seed of seeds) for (const style of styles) {
    const r = simulatePlaythrough(GAME_DATA, seed, { yard: true, style });
    const g = r.gold!;
    console.log([seed, style, r.minutes.toFixed(1) + (r.defeated ? '' : '(미완)'), r.shots, r.clicks, Math.round(g.common), Math.round(g.other), Math.round(g.raid),
      ...order.map(k => fmtMin(r.milestones![k] ?? Infinity))].join('\t'));
  }
}

function main(): void {
  if (process.argv.includes('--yard')) {
    const arg = process.argv.find(a => a.startsWith('--seeds='));
    const only = process.argv.find(a => a.startsWith('--style='));
    yardReport(arg ? arg.slice(8).split(',').map(Number) : [1], only ? [only.slice(8) as Style] : undefined);
    return;
  }
  const rows = BOT_SEEDS.map((seed) => ({ seed, r: simulatePlaythrough(GAME_DATA, seed) }));
  printTable(rows);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
