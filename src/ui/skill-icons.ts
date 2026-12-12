// 24px 단색 인쇄 기호. 같은 효과는 가지가 달라도 같은 기호를 쓴다.
const paths = {
  power: 'M14 0L2 14h8L8 24l14-15h-9z',
  gold: 'M12 1a11 11 0 1 0 .01 0M12 5l5 7-5 7-5-7z',
  speed: 'M1 4l21 8L1 21l4-8 10-1-10-1z',
  aim: 'M10 1h4v3q5 1 6 6h3v4h-3q-1 5-6 6v3h-4v-3q-5-1-6-6H1v-4h3q1-5 6-6zM12 7a5 5 0 1 0 .01 0M12 10a2 2 0 1 0 .01 0',
  reach: 'M0 12l7-7v5h10V5l7 7-7 7v-5H7v5z',
  guard: 'M2 5l10-4 10 4q0 13-10 18Q2 18 2 5M12 5v14q6-5 6-11z',
  sleep: 'M14 2a10 10 0 1 0 8 13A10 10 0 0 1 14 2',
  sanctuary: 'M9 2h6v7h7v6h-7v7H9v-7H2V9h7z',
  team: 'M12 1l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z',
  timer: 'M8 1h8v3h-2v1a9 9 0 1 1-4 0V4H8zM12 8a6 6 0 1 0 .01 0M11 9h2v4l3 2-1 2-4-2z',
  burst: 'M12 0l3 6 6-3-2 7 5 3-6 2 2 7-7-4-6 5v-7l-7-2 6-4-3-7 7 4zM12 9l4 4-4 3-3-3z',
  fence: 'M2 5l3-4 3 4v3h8V5l3-4 3 4v17h-6v-4H8v4H2zM8 11v4h8v-4z',
  heart: 'M12 22C9 19 1 14 1 8A6 6 0 0 1 12 5A6 6 0 0 1 23 8C23 14 15 19 12 22',
  broom: 'M2 20l3-9 5-1L20 0l3 3-10 10-1 6-8 4 3-6z',
  volley: 'M1 4l8 8-8 8h5l8-8-8-8zM10 4l8 8-8 8h5l8-8-8-8z',
} as const;

const symbols: Record<string, keyof typeof paths> = {
  chargeTime: 'timer', sway: 'aim', goldMult: 'gold', flightSpeed: 'speed', autoFire: 'sleep',
  overtime: 'timer', barrage: 'volley', cooldownMult: 'timer', power: 'power', halfWidth: 'reach',
  range: 'reach', radius: 'burst', keep: 'guard', pierceKeep: 'guard', cost: 'guard', powerSave: 'guard',
  reach: 'sanctuary', demonDps: 'sanctuary', demonMult: 'sanctuary', hp: 'heart', rest: 'sleep',
  spikes: 'burst', fence: 'fence', tidy: 'broom', tower: 'timer', holyBlade: 'guard', fireArrow: 'burst', shatter: 'burst',
};

export function skillIconPath(stat: string): string {
  return paths[symbols[stat.slice(stat.lastIndexOf('.') + 1)] ?? 'team'];
}
