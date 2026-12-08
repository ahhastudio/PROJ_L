// 밸런스 봇: 서툰 플레이어처럼 끝까지 자동으로 플레이하고 소요 시간을 잰다.
// `npm run bot`으로 실행하면 씨앗 5개의 결과를 표로 출력한다.
import { pathToFileURL } from 'node:url';
import { chargeRatio, resolveAim } from '../src/sim/aim';
import { GAME_DATA } from '../src/sim/data';
import { timeScale } from '../src/sim/pacing';
import {
  applyRaidResult, applyRunResult, buyNode, canBuy, newProgress, nodeCost, raidReady, tickCleanup,
} from '../src/sim/progress';
import { RaidSim } from '../src/sim/raid';
import { Rng } from '../src/sim/rng';
import { RunSim } from '../src/sim/run';
import { generateMonsters } from '../src/sim/spawn';
import { computeStats, unlockedClasses } from '../src/sim/stats';
import type {
  ClassId, GameData, Launch, Monster, NodeDef, PartyStats, Progress, RunResult,
} from '../src/sim/types';

const MAX_RUNS = 3000;
const AIM_SPREAD = 0.25;            // 판마다 마우스 조준 범위 ±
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
}

/** 살 수 있는 노드 중 가장 싼 것을 더는 못 살 때까지 산다. 하나라도 샀으면 true. */
function buyCheapest(p: Progress, data: GameData): boolean {
  let bought = false;
  for (;;) {
    let pick: NodeDef | null = null;
    let pickCost = Infinity;
    for (const n of data.nodes) {
      if (!canBuy(p, n.id, data)) continue;
      const cost = nodeCost(n, p.levels[n.id] ?? 0);
      if (cost < pickCost) { pick = n; pickCost = cost; }
    }
    if (!pick) return bought;
    buyNode(p, pick.id, data);
    bought = true;
  }
}

/** 몬스터 창의 앞뒤 여유(m). 폭발 반지름(최대 약 14) + 몬스터 반지름(최대 6)보다 넉넉하게. */
const WINDOW_MARGIN = 60;

/**
 * 한 판을 끝까지 돌리고 실제 시간을 잰다. 속도를 위해 RunSim에는 이번 간격에 맞을 수 있는
 * 몬스터(살아 있는 기술 주변, 그리고 성역 안의 언데드)만 넘긴다. 나머지는 규칙상 건드려질 수
 * 없으므로 결과는 전체 목록으로 돌린 것과 같다.
 */
export function playRun(
  data: GameData, stats: PartyStats, all: Monster[], launch: Launch, bestDistance: number,
): { result: RunResult; realSeconds: number } {
  const b = data.balance;
  const dt = 1 / b.simHz;
  const flyingCount = stats.active.filter((c) => c !== 'priest').length;
  // 성역에 타는 언데드는 기술 위치와 상관없이 늘 넘긴다
  let burning = stats.active.includes('priest')
    ? all.filter((m) => m.undead && m.d <= stats.priest.reach) : [];
  const view: Monster[] = [];
  const sim = new RunSim(data, stats, view, launch);
  const stepAhead = stats.flightSpeed * dt + WINDOW_MARGIN;
  let start = 0;   // all은 d 오름차순. lo는 줄지 않으므로 앞에서부터 버린다
  let real = 0;
  while (!sim.finished) {
    let lo = Infinity;
    let hi = 0;
    for (const p of sim.projectiles) {
      if (!p.alive) continue;
      if (p.d < lo) lo = p.d;
      if (p.d > hi) hi = p.d;
    }
    if (sim.projectiles.length < flyingCount) lo = 0;   // 아직 발사 전인 기술은 집에서 출발
    lo -= WINDOW_MARGIN;
    hi += stepAhead;
    while (start < all.length && all[start].d < lo) start++;
    view.length = 0;
    if (burning.length > 0) {
      burning = burning.filter((m) => m.alive);
      for (const m of burning) if (m.d < lo) view.push(m);
    }
    for (let i = start; i < all.length && all[i].d <= hi; i++) if (all[i].alive) view.push(all[i]);
    for (const m of burning) if (m.d > hi) view.push(m);
    real += dt / timeScale(sim.leadDistance(), bestDistance, stats.flightSpeed, real, b);
    sim.step(dt);
  }
  const r = sim.result();
  return {
    result: { ...r, demonLordKilled: all.some((m) => m.type === 'demonLord' && !m.alive) },
    realSeconds: real,
  };
}

export function simulatePlaythrough(data: GameData, seed: number): Playthrough {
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

  // 시간을 흘린다. 5분 경계를 지나면 그 시점의 최고 거리를 기록한다.
  const advance = (sec: number): void => {
    clock += sec;
    tickCleanup(p, sec);
    while (timeline.length * TIMELINE_SECONDS <= clock) {
      timeline.push({ minute: (timeline.length * TIMELINE_SECONDS) / 60, best: p.bestDistance });
    }
  };

  while (!p.demonLordDefeated && p.runs < MAX_RUNS) {
    // 한 판: 만충, 대충 조준
    const stats = computeStats(p, data);
    const aimX = resolveAim(rng.range(-AIM_SPREAD, AIM_SPREAD), stats.chargeTime, 1, stats.sway);
    const monsters = generateMonsters(rng.int(1, SEED_SPACE), data);
    const { result, realSeconds } = playRun(data, stats, monsters, { aimX, chargeRatio: 1 }, p.bestDistance);
    maxRunSeconds = Math.max(maxRunSeconds, realSeconds);
    if (p.runs === 0) firstRunDistance = result.distance;
    advance(stats.chargeTime + Math.min(RUN_REAL_CAP, realSeconds)
      + (stats.autoFire ? RESULT_TREE_SECONDS_AUTO : RESULT_TREE_SECONDS));
    applyRunResult(p, result, data);

    // 습격: 일정 간격으로 덜 찬 차지로, 집에 가장 가까운 몬스터를 노린다
    // (살아 있는 몬스터들의 x 평균을 노리면 좌우로 갈라진 무리를 영영 못 맞힌다)
    if (raidReady(p)) {
      const rs = computeStats(p, data);
      const raid = new RaidSim(data, p.raidsCleared, rng.int(1, SEED_SPACE));
      const interval = rs.chargeTime * RAID_FIRE_FRACTION;
      const ratio = chargeRatio(interval, rs.chargeTime);
      let nextFire = interval;
      while (raid.outcome === 'ongoing') {
        if (raid.time + 1e-9 >= nextFire) {
          let near: Monster | null = null;
          for (const m of raid.monsters) if (m.alive && (!near || m.d < near.d)) near = m;
          const mouseAim = near ? near.x / b.roadHalf : 0;
          raid.fire(rs, { aimX: resolveAim(mouseAim, interval, ratio, rs.sway), chargeRatio: ratio });
          nextFire += interval;
        }
        raid.step(rs, dt);
      }
      advance(raid.time);
      const success = raid.outcome === 'success';
      applyRaidResult(p, success, raid.result().gold, unlockedClasses(p, data), data, rng);
      raidResults.push(success);
      raidSeconds.push(raid.time);
    }

    if (buyCheapest(p, data) && firstPurchaseRun === Infinity) firstPurchaseRun = p.runs;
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
  };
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
