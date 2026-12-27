// 포탈 증원과 마당 유입 실험(작업지시서 1-2). 같은 씨앗·지형에서 봉인 조건과 증원 구성·속도를 바꿔 방면별 흐름을 잰다.
// 사용법: npx tsx tools/portal-inflow.ts --scenario=open|west|all|west15 --variant=goblin|mixed|mixed2x --mode=idle|hunt [--minutes=30] [--out=폴더]
//   open   전부 개방      west  시작부터 서쪽 봉인      all  시작부터 전부 봉인      west15  15분에 서쪽 봉인
//   goblin 고블린만·1배   mixed 섞인 종·1배           mixed2x 섞인 종·증원 속도 2배
//   idle   공격 없이 대기  hunt  정면(방위 0)으로 2초마다 70% 자동 발사
// 결과: <out>/<scenario>-<variant>-<mode>.json, 0·10·20·30분 히트맵 PNG. 마당 장애물은 넣지 않는다(실제 지형 장애물은 렌더 쪽에 있다).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GAME_DATA as data } from '../src/sim/data';
import { corridorMonsters } from '../src/sim/field';
import { Population, WORLD_TOTAL } from '../src/sim/population';
import { newProgress } from '../src/sim/progress';
import { RunSim } from '../src/sim/run';
import { computeStats } from '../src/sim/stats';
import { YardVisitors } from '../src/sim/yard-visitors';
import { renderDensity } from './density-png';

const arg = (name: string, fallback: string) => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const scenario = arg('scenario', 'open'), variant = arg('variant', 'mixed'), mode = arg('mode', 'idle');
const minutes = Number(arg('minutes', '30'));
const out = arg('out', 'docs/balance-runs/01-inflow');
mkdirSync(out, { recursive: true });
const name = `${scenario}-${variant}-${mode}`;

/** 손님을 데려오는 거리(m) */
const RECRUIT_RANGE = 260;
const PORTALS = ['portal_west', 'portal_north', 'portal_east'];
const SIDES = ['west', 'north', 'east'];
const done: string[] = scenario === 'west' ? ['portal_west'] : scenario === 'all' ? [...PORTALS] : [];
const w = new Population(data, undefined, done);
w.mix = variant !== 'goblin';
w.portalSpeed = variant === 'mixed2x' ? 2 : 1;
const v = new YardVisitors(data, [], w);
const OY = 11.5;
const sum = (xs: ArrayLike<number>) => Array.from(xs).reduce((a, b) => a + b, 0);

// 방면별 기록. initial = 처음 1천만 마리 출신, portal = 증원 출신.
const side = () => ({ generated: 0, firstEntry: null as number | null, entered: 0, lastEntry: null as number | null,
  assigned: { initial: 0, portal: 0 }, kills: { initial: 0, portal: 0 } });
const sides = [side(), side(), side()];
const entered = new Set<string>();
const assigned = new Set<number>();
const snapshots: Record<string, unknown>[] = [];
let killedTotal = 0;
const p = newProgress();
p.levels = { lazy_autofire: 1 };
const stats = computeStats(p, data);

function hunt(): void {
  const load = (from: number, until: number) => corridorMonsters(1, 0, OY, 0, data, p, from === 0 ? v.targets() : [], w, from, until);
  v.onAttack(0, OY, 0);
  const sim = new RunSim(data, stats, load(0, 220), { ox: 0, oy: OY, bearing: 0, chargeRatio: stats.autoCharge ?? .7, pitch: 0, auto: true });
  sim.stream(220, load);
  for (let i = 0; i < 60 * 120 && !sim.finished; i++) {
    for (const e of sim.step(1 / 60)) {
      if (e.type !== 'kill') continue;
      const id = sim.monsters[e.monsterId].worldId;
      if (id === undefined) continue;
      const o = w.origin(id);
      sides[o.side].kills[o.portal ? 'portal' : 'initial']++;
      killedTotal++;
    }
  }
}

/** 78m 안에 살아 있는 개체: 마당 대열 + 들판(포탈 무리는 45m까지 내려온다). */
function near(): { initial: number[]; portal: number[] } {
  const r = { initial: [0, 0, 0], portal: [0, 0, 0] };
  for (const g of v.guests) {
    const m = g.monster;
    if (!m.alive || m.worldId === undefined || Math.hypot(m.wx, m.wy) > 78) continue;
    const o = w.origin(m.worldId);
    r[o.portal ? 'portal' : 'initial'][o.side]++;
  }
  for (let cx = -1; cx <= 0; cx++) for (let cy = -1; cy <= 0; cy++) w.cellMembers(cx, cy, (id, wx, wy) => {
    if (Math.hypot(wx, wy) > 78) return;
    const o = w.origin(id);
    r[o.portal ? 'portal' : 'initial'][o.side]++;
  });
  return r;
}

function snapshot(t: number): void {
  const c = w.census(v.guests.map(g => g.monster), []);
  const spawned = c.spawned;
  const check = {
    expected: WORLD_TOTAL + (spawned - WORLD_TOTAL) - killedTotal,
    remaining: c.remaining, sides: sum(c.sides), bins: sum(c.bins),
  };
  const ok = check.expected === check.remaining && check.remaining === check.sides && check.sides === check.bins;
  writeFileSync(join(out, `${name}-${t / 60}min.png`), renderDensity(c));
  const kinds: Record<string, number> = {};
  for (const g of v.guests) if (g.monster.alive) kinds[g.monster.type] = (kinds[g.monster.type] ?? 0) + 1;
  snapshots.push({ minute: t / 60, ok, ...check, yard: v.count, yardKinds: kinds, near78: near(), sides: c.sides });
}

const SEAL_AT = 15 * 60;
let t = 0;
const limit = minutes * 60;
let lastArrival: (number | null)[] = [null, null, null];
// 봉인한 방면에 이동 중인 증원이 남아 있으면 마지막 무리가 260m에 들어올 때까지 더 본다(최대 90분).
const travelling = () => w.portalPacks().some(pk => pk.alive && pk.r > RECRUIT_RANGE && done.includes(PORTALS[pk.side]));
snapshot(0);
while (t < limit || (done.length && travelling() && t < 90 * 60)) {
  if (scenario === 'west15' && t === SEAL_AT) done.push('portal_west');
  w.step(1, false);
  v.step(1, 0, OY, 0, false, false);
  t++;
  if (mode === 'hunt' && t % 2 === 0) hunt();
  for (const pk of w.portalPacks()) {
    const key = pk.side + ':' + pk.wave;
    if (pk.r <= RECRUIT_RANGE && !entered.has(key)) {
      entered.add(key);
      const s = sides[pk.side];
      s.entered += 40;
      s.firstEntry ??= t;
      s.lastEntry = t;
      lastArrival[pk.side] = t;
    }
  }
  for (const g of v.guests) {
    const id = g.monster.worldId;
    if (!g.monster.alive || id === undefined || assigned.has(id)) continue;
    assigned.add(id);
    const o = w.origin(id);
    sides[o.side].assigned[o.portal ? 'portal' : 'initial']++;
  }
  if (t % 600 === 0 && t <= limit) snapshot(t);
}
for (const pk of w.portalPacks()) sides[pk.side].generated += 40;

// 저장 복원과 습격 동원·반환 뒤에도 수가 맞는가.
const saved = JSON.parse(JSON.stringify(w.save(v.guests.map(g => g.monster), v.saveTroops())));
const w2 = new Population(data, saved, done);
const v2 = new YardVisitors(data, [], w2, saved);
const restored = w2.census(v2.guests.map(g => g.monster), []);
const raid = w2.muster(400, 0, false);
const during = w2.census(v2.guests.map(g => g.monster), []);
w2.standDown();
const after = w2.census(v2.guests.map(g => g.monster), []);
const result = {
  scenario, variant, mode, minutes: t / 60, sealed: done,
  sides: Object.fromEntries(sides.map((s, i) => [SIDES[i], {
    ...s, firstEntryMin: s.firstEntry === null ? null : +(s.firstEntry / 60).toFixed(2),
    lastEntryMin: s.lastEntry === null ? null : +(s.lastEntry / 60).toFixed(2),
    // 260m 안에 들어왔지만 마당 대열에 배정되지 못한 증원(대열이 가득 찼거나 아직 차례가 안 왔다)
    waiting: s.entered - s.assigned.portal,
  }])),
  lastArrivalMin: lastArrival.map(x => x === null ? null : +(x / 60).toFixed(2)),
  snapshots,
  restore: {
    remaining: [w.remaining, w2.remaining], bins: sum(restored.bins), sides: sum(restored.sides),
    yard: [v.count, v2.count], raidDrafted: raid.ids.length,
    raidBins: sum(during.bins), afterRaidBins: sum(after.bins),
    ok: w.remaining === w2.remaining && sum(restored.bins) === w2.remaining && sum(after.bins) === w2.remaining && v.count === v2.count,
  },
};
writeFileSync(join(out, `${name}.json`), JSON.stringify(result, null, 1));
console.log(name, JSON.stringify({ minutes: result.minutes, restoreOk: result.restore.ok, snapshotsOk: snapshots.every(s => s.ok),
  sides: Object.fromEntries(Object.entries(result.sides).map(([k, s]) => [k, [s.generated, s.firstEntryMin, s.entered, s.assigned.portal, s.kills.portal]])) }));
