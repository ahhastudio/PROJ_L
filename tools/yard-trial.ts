// 마당 플레이 봇 한 판. 사용법: npx tsx tools/yard-trial.ts <field.gold> <style> [seed] [--minutes=N] [--frame=초] [--events=파일]
// 환경 변수: FULL_RAIDS=1(실제 습격), BUFF_BOX=sky|ground(버프 상자를 올 때마다 연다), MIX=0(증원 고블린만).
import { writeFileSync } from 'node:fs';
import { GAME_DATA } from '../src/sim/data';
import { YardPlay, type Style } from './yard-play';

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const flag = (name: string) => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const [k, style = 'mixed', seed = '1'] = args;
GAME_DATA.balance.field.gold = Number(k);
// 후보 실험 손잡이(값이 없으면 현재 데이터 그대로)
//   GOLD_NEAR=배율,거리   가까운 곳만 감액하고 거리(m)까지 부드럽게 원래대로     CLEAR_GOLD=배율   구역 보너스 골드 배율 고정
//   NODE_COST=id:기본값[:증가율],...   노드 가격 바꾸기
if (process.env.GOLD_NEAR) { const [mult, to] = process.env.GOLD_NEAR.split(',').map(Number); GAME_DATA.balance.field.goldNear = { mult, to }; }
if (process.env.CLEAR_GOLD) GAME_DATA.balance.regions.clearGold = Number(process.env.CLEAR_GOLD);
for (const spec of (process.env.NODE_COST ?? '').split(',').filter(Boolean)) {
  const [id, base, growth] = spec.split(':');
  const n = GAME_DATA.nodes.find(x => x.id === id);
  if (!n) throw new Error(`no node ${id}`);
  n.baseCost = Number(base);
  // NODE_COST로 가격을 지정한 실험에서는 초반 고정 가격도 덮어쓴다.
  delete n.earlyCosts;
  if (growth) n.costGrowth = Number(growth);
}
const t0 = Date.now();
const play = new YardPlay(GAME_DATA, Number(seed), {
  style: style as Style, quickRaids: process.env.FULL_RAIDS !== '1', mix: process.env.MIX !== '0', priority: process.env.PRIORITY !== '0', goals: process.env.GOALS === '1',
  buffBox: process.env.BUFF_BOX as 'sky' | 'ground' | undefined,
  maxMinutes: flag('minutes') ? Number(flag('minutes')) : undefined, frame: flag('frame') ? Number(flag('frame')) : undefined,
}).run();
const events = flag('events');
if (events) writeFileSync(events, JSON.stringify({ inputs: play.record, events: play.events }));
console.log(JSON.stringify({ fieldGold: Number(k), knobs: { goldNear: process.env.GOLD_NEAR ?? null, clearGold: process.env.CLEAR_GOLD ?? null, nodeCost: process.env.NODE_COST ?? null, goals: process.env.GOALS === '1' }, ...play.summary(), wallSeconds: Math.round((Date.now() - t0) / 1000) }));
