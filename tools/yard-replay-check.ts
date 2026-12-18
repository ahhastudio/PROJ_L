// 재생 점검(작업지시서 2단계 교정 확인): 정책으로 한 번 플레이하며 입력을 기록하고, 같은 초기 저장에 그 입력만 다시 넣어
// 사건 순서·인구·골드가 같은지 본다. 사용법: npx tsx tools/yard-replay-check.ts [출력 JSON]
// 시나리오: 첫 발과 구매 / 고정 방향 자동 사냥 / 서쪽 포탈 봉인 후 저장 복원 / 습격 성공 / 습격 실패.
import { writeFileSync } from 'node:fs';
import { GAME_DATA as data } from '../src/sim/data';
import { newProgress } from '../src/sim/progress';
import type { Progress } from '../src/sim/types';
import { YardPlay, type PlayOptions } from './yard-play';

interface Case { name: string; minutes: number; progress?: () => Progress; opts?: PlayOptions }

/** 서쪽 포탈을 봉인하고 10분 흐른 세계를 저장한 진행. */
function sealedSave(): Progress {
  const p = newProgress();
  p.landmarksDone.push('portal_west');
  const y = new YardPlay(data, 7, { progress: p, maxMinutes: 10, style: 'auto' }).run();
  const out = structuredClone(y.p);
  out.population = y.world.save(y.visitors.guests.map(g => g.monster), y.visitors.saveTroops());
  return out;
}

function raidSave(strong: boolean): Progress {
  const p = newProgress();
  // 다음 판이 정산되면 첫 습격이 잡힌다(본편처럼 판 정산 때만 습격이 시작된다)
  p.runs = 20;
  p.bestDistance = 2000;
  if (strong) for (const n of data.nodes) p.levels[n.id] = Math.min(n.maxLevel, 3);
  return p;
}

function autoHunt(): Progress {
  const p = newProgress();
  p.levels = { lazy_autofire: 1 };
  p.gold = 0;
  return p;
}

const CASES: Case[] = [
  { name: 'first-shots-and-buys', minutes: 5 },
  { name: 'fixed-auto-hunt', minutes: 10, progress: autoHunt, opts: { style: 'auto' } },
  { name: 'sealed-west-restored', minutes: 10, progress: sealedSave, opts: { style: 'mixed' } },
  { name: 'raid-success', minutes: 3, progress: () => raidSave(true), opts: { style: 'auto' } },
  { name: 'raid-fail', minutes: 3, progress: () => raidSave(false), opts: { style: 'auto' } },
];

function digest(y: YardPlay) {
  return { events: y.events, gold: y.p.gold, remaining: y.world.remaining, yard: y.visitors.count, runs: y.p.runs, inputs: y.inputs, clocks: y.clocks };
}

/** 처음 어긋난 사건과 그 앞뒤. */
function firstDiff(a: unknown[], b: unknown[]): { index: number; a: unknown; b: unknown } | null {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) return { index: i, a: a[i], b: b[i] };
  return null;
}

const out: Record<string, unknown> = {};
let ok = true;
for (const c of CASES) {
  data.balance.field.gold = 0.2;
  const start = c.progress?.() ?? newProgress();
  const opts = { style: 'mixed' as const, quickRaids: false, ...c.opts, maxMinutes: c.minutes };
  const live = new YardPlay(data, 1, { ...opts, progress: start }).run();
  const again = new YardPlay(data, 1, { ...opts, progress: start, replay: live.record }).run();
  const a = digest(live), b = digest(again);
  const same = JSON.stringify(a) === JSON.stringify(b);
  ok &&= same && live.summary().gold.auditError === 0;
  const raids = live.events.filter(e => e.type === 'raid');
  out[c.name] = {
    same, events: a.events.length, inputs: live.record.length, gold: Math.round(a.gold), audit: live.summary().gold.auditError,
    population: a.remaining, raids, firstDiff: same ? null : firstDiff(a.events, b.events),
  };
  console.log(c.name.padEnd(22), same ? 'same' : 'DIFF', `events ${a.events.length}`, `inputs ${live.record.length}`, `audit ${live.summary().gold.auditError}`, raids.length ? JSON.stringify(raids) : '');
}
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
process.exitCode = ok ? 0 : 1;
