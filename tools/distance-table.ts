// 3-1 거리별 보상 표: 같은 종(고블린)·같은 방면에서 거리마다 체력·골드·처치에 필요한 발수를 적는다.
// 성장 보정(노드)과 유물은 새 게임 상태로 고정한다. 사용법: npx tsx tools/distance-table.ts [field.gold] [--csv]
import { chargeMult } from '../src/sim/aim';
import { GAME_DATA as data } from '../src/sim/data';
import { sectorAt, sectorScale } from '../src/sim/field';
import { newProgress } from '../src/sim/progress';
import { playerLevel, regionAt, regionGoldFactor } from '../src/sim/regions';
import { monsterGold, monsterHp } from '../src/sim/spawn';
import { computeStats } from '../src/sim/stats';
import { ARRIVAL_RANGE } from '../src/sim/yard-visitors';

const k = process.argv[2] && !process.argv[2].startsWith('--') ? Number(process.argv[2]) : data.balance.field.gold;
data.balance.field.gold = k;
const b = data.balance;
const p = newProgress();
const stats = computeStats(p, data);
const level = playerLevel(p);
const tap = stats.sword.power * chargeMult(0, b), full = stats.sword.power * chargeMult(1, b);
const DIST = [20, 78, 79, 260, 1000, 5000, 9630];
const SIDES: [string, number][] = [['north', 0], ['east', 90], ['west', 270]];
const rows: string[][] = [['side', 'r(m)', 'where', 'hp', 'gold', 'gold/hp', 'taps', 'fullCharges', 'regionFactor']];
for (const [side, deg] of SIDES) for (const r of DIST) {
  const yard = r <= ARRIVAL_RANGE;
  const bearing = deg * Math.PI / 180;
  const wx = Math.sin(bearing) * r, wy = Math.cos(bearing) * r;
  let hp: number, gold: number, factor = 1;
  if (yard) {
    // 마당 대열: 78m 기준 고정값, 방면·구역 배율 없음(src/sim/yard-visitors.ts spawn)
    hp = monsterHp('goblin', ARRIVAL_RANGE, data) * b.field.hp;
    gold = monsterGold('goblin', ARRIVAL_RANGE, data) * b.field.gold;
  } else {
    const sector = sectorAt(bearing, data);
    hp = monsterHp('goblin', r, data) * sectorScale(sector.hpMult, r, b) * b.field.hp;
    gold = monsterGold('goblin', r, data) * sectorScale(sector.goldMult, r, b) * b.field.gold;
    const g = regionAt(wx, wy, undefined, data);
    if (g) { factor = regionGoldFactor(g, p, data, level); gold *= factor; }
  }
  rows.push([side, String(r), yard ? 'yard' : 'field', hp.toFixed(1), gold.toFixed(3), (gold / hp).toFixed(4), String(Math.ceil(hp / tap)), String(Math.ceil(hp / full)), String(factor)]);
}
if (process.argv.includes('--csv')) console.log(rows.map(r => r.join(',')).join('\n'));
else console.log(`field.gold ${k}, sword tap ${tap.toFixed(1)}, full ${full.toFixed(1)}\n` + rows.map(r => r.map(c => c.padStart(9)).join(' ')).join('\n'));
