// 히트맵 비교 그림: 같은 축척으로 시작 직후·10분 경과·서쪽 포탈을 처음부터 봉인하고 10분 경과를 굽는다.
// 사용법: npx tsx tools/density-snapshots.ts <출력 폴더> [접두어]
// 봉인 조건·시점을 더 다양하게 보려면 tools/portal-inflow.ts를 쓴다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GAME_DATA as data } from '../src/sim/data';
import { Population } from '../src/sim/population';
import { YardVisitors } from '../src/sim/yard-visitors';
import { renderDensity as render } from './density-png';

const out = process.argv[2] ?? 'shots/density';
const prefix = process.argv[3] ?? '';
mkdirSync(out, { recursive: true });
const west = data.landmarks.filter(l => l.kind === 'portal' && l.id === 'portal_west').map(l => l.id);
for (const [name, minutes, done] of [['start', 0, []], ['10min', 10, []], ['10min-west-sealed', 10, west]] as const) {
  const w = new Population(data, undefined, done);
  const v = new YardVisitors(data, [], w);
  for (let t = 0; t < minutes * 60 * 10; t++) { w.step(.1, false); v.step(.1, 0, 11.5, 0, false, false); }
  const c = w.census(v.guests.map(g => g.monster), []);
  const total = c.bins.reduce((a, b) => a + b, 0);
  const file = join(out, `${prefix}${name}.png`);
  writeFileSync(file, render(c));
  console.log(file, { remaining: c.remaining, bins: total, sides: c.sides, yard: v.count });
}
