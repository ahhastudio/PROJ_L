// 일반 몬스터 골드 배율(balance.field.gold)만 바꿔 마당 모델 봇을 돌린다.
// 사용법: npx tsx tools/gold-trial.ts <배율> <style> [seed]
import { GAME_DATA } from '../src/sim/data';
import { simulatePlaythrough, type Style } from './balance-bot';

const [k, style = 'mixed', seed = '1'] = process.argv.slice(2);
GAME_DATA.balance.field.gold = Number(k);
const r = simulatePlaythrough(GAME_DATA, Number(seed), { yard: true, style: style as Style, quickRaids: process.env.FULL_RAIDS !== '1', mix: process.env.MIX !== '0' });
const m = r.milestones!;
console.log(JSON.stringify({ gold: Number(k), style, seed: Number(seed), minutes: +r.minutes.toFixed(1), defeated: r.defeated, shots: r.shots, clicks: r.clicks,
  income: Object.fromEntries(Object.entries(r.gold!).map(([a, b]) => [a, Math.round(b)])), milestones: Object.fromEntries(Object.entries(m).map(([a, b]) => [a, +b.toFixed(1)])) }));
