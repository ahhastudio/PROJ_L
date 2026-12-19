import type { Monster, PartyStats, Projectile } from './types';

/** 유도 깃털이 찾는 거리(m) */
const HOMING_RANGE = 6;
/** 보조 화살이 발사선에서 벌어질 수 있는 최대 거리(m, 조향 한계 위로). 여기 닿으면 그 옆줄로 곧게 난다. */
export const VOLLEY_MAX_OFFSET = 60;

/** Multishot을 쏘는가: 고른 타입이 multi이거나 두 타입이 합쳐졌다. */
export function multishot(stats: PartyStats): boolean {
  return stats.archer.mode === 'multi' || stats.archer.merged;
}

/**
 * 화살마다 좌우 기울기(tan, 오름차순). 가운데 화살은 늘 0이고, 바깥 화살이 fanDeg에 놓이도록 고르게 벌린다.
 * 짝수면 가운데 0을 두고 왼쪽에 하나 더 둔다.
 */
export function volleyLanes(arrows: number, fanDeg: number): number[] {
  const n = Math.max(1, Math.round(arrows));
  const side = Math.floor(n / 2);
  if (!side) return [0];
  const step = fanDeg / side;
  return Array.from({ length: n }, (_, i) => (i === side ? 0 : Math.tan(((i - side) * step * Math.PI) / 180)));
}

/**
 * 가운데(주) 화살 옆에 나갈 보조 화살들. 힘은 주 화살의 힘 × volley(합쳐지기 전에는 Overcharge 배율을 뺀다).
 * 가운데 화살도 Sharp Volley 10(heavyCenter) 전에는 보조 화살과 같은 화살이 되도록 main을 바꾼다.
 * 유물 launch보다 먼저 불러야 한다(거인화 등은 주 화살에만).
 */
export function spawnVolley(main: Projectile, stats: PartyStats, nextId: () => number, chargeRatio = 1): Projectile[] {
  const a = stats.archer;
  const draw = !a.merged && chargeRatio >= 1 ? 1 + (a.draw ?? 0) : 1;
  const power = ((main.full ?? main.power) / draw) * a.volley;
  const shots = volleyLanes(a.arrows, a.fanDeg)
    .filter((spread) => spread !== 0)
    .map((spread): Projectile => ({ ...main, id: nextId(), extra: 'volley', visualId: undefined, spread, light: true, power, full: power }));
  if (!a.heavyCenter) Object.assign(main, { power, full: power, light: true });
  return shots;
}

/** 이번 판에 그 몬스터를 이미 맞힌 궁수 화살 수만큼 세진다. */
export function focusMult(hitsOnMonster: number, stats: PartyStats): number {
  return 1 + stats.archer.focus * hitsOnMonster;
}

/** 앞 6m 안 가장 가까운 살아 있는 몬스터 쪽으로 기울기를 바꿀 양(한 간격에 최대 homing). */
export function homingTurn(p: Projectile, monsters: Monster[], stats: PartyStats): number {
  const turn = stats.archer.homing;
  if (!turn) return 0;
  const lane = p.lane ?? p.x;
  let best: Monster | undefined, reach = HOMING_RANGE;
  for (const m of monsters) {
    if (!m.alive || m.blocksRoad || m.type === 'demonLord' || m.d <= p.d) continue;
    const dist = Math.hypot(m.d - p.d, m.x - lane);
    if (dist <= reach) { best = m; reach = dist; }
  }
  if (!best) return 0;
  const want = (best.x - lane) / (best.d - p.d);
  const now = (p.steer ?? 0) + (p.spread ?? 0);
  return Math.max(-turn, Math.min(turn, want - now));
}
