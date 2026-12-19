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

/** 앞 6m 안 가장 가까운 살아 있는 몬스터(이미 지나친 것 빼고) 쪽으로 기울기를 바꿀 양(한 간격에 최대 homing). */
export function homingTurn(p: Projectile, monsters: Monster[], stats: PartyStats): number {
  const turn = stats.archer.homing;
  if (!turn) return 0;
  const lane = p.lane ?? p.x;
  let best: Monster | undefined, reach = HOMING_RANGE;
  for (const m of monsters) {
    if (!m.alive || m.blocksRoad || m.type === 'demonLord' || m.d <= p.d || p.passed?.has(m.id)) continue;
    const dist = Math.hypot(m.d - p.d, m.x - lane);
    if (dist <= reach) { best = m; reach = dist; }
  }
  if (!best) return 0;
  const want = (best.x - lane) / (best.d - p.d);
  const now = (p.steer ?? 0) + (p.spread ?? 0);
  return Math.max(-turn, Math.min(turn, want - now));
}

/** 유도 뒤 보조 화살 기울기: 유도만큼 돌리되 부채꼴 바깥(±tan fanDeg)으로는 벌어지지 않는다. */
export function homedSpread(p: Projectile, monsters: Monster[], stats: PartyStats): number {
  const max = Math.tan((stats.archer.fanDeg * Math.PI) / 180);
  return Math.max(-max, Math.min(max, (p.spread ?? 0) + homingTurn(p, monsters, stats)));
}

/** Pierce 갈래 노드 효과를 받는가: Pierce를 쏘거나 두 타입이 합쳐졌다. */
export function pierceBranch(stats: PartyStats): boolean {
  return stats.archer.mode === 'pierce' || stats.archer.merged;
}

/** 잔상이 같은 몬스터를 다시 맞히기까지(초) */
export const AFTERIMAGE_DELAY = 0.15;
/** 튕긴 화살이 나는 길이(m). 표적이 더 멀면 표적까지 난다. */
export const RICOCHET_FLIGHT = 20;

/** 튕길 몬스터를 찾는 반경(m) */
export function ricochetReach(ricochet: number): number {
  return ricochet > 0 ? 15 + 5 * ricochet : 0;
}

/**
 * 몬스터에 막혀 힘이 다한 궁수 주 화살(합쳐진 뒤엔 보조 화살도)이 앞쪽 반경 15 + 5 × ricochet m 안 가장 가까운 살아 있는 몬스터 쪽으로
 * 튕겨 나가는 화살. 힘은 full × (0.2 + 0.1 × ricochet), RICOCHET_FLIGHT m를 난다(표적이 더 멀면 표적까지). 튕긴 화살은 다시 튕기지 않는다.
 * 화살은 앞으로만 나아가므로 지금 자리보다 앞(d가 큰) 몬스터만, 살아 있는 결계·마왕보다 가까운 것만 고른다.
 */
export function ricochetFrom(p: Projectile, monsters: Monster[], stats: PartyStats, nextId: () => number): Projectile | null {
  const a = stats.archer;
  if (p.cls !== 'archer' || !a.ricochet || !pierceBranch(stats)) return null;
  if (p.extra && !(p.extra === 'volley' && a.merged)) return null;
  // 살아 있는 결계 너머로는 튕기지 않는다
  let wall = Infinity;
  for (const m of monsters) if (m.alive && (m.blocksRoad || m.type === 'demonLord') && m.d > p.d) wall = Math.min(wall, m.d);
  let best: Monster | undefined, reach = ricochetReach(a.ricochet);
  for (const m of monsters) {
    if (!m.alive || m.blocksRoad || m.type === 'demonLord' || m.d <= p.d || m.d >= wall || p.passed?.has(m.id)) continue;
    const dist = Math.hypot(m.d - p.d, m.x - p.x);
    if (dist <= reach) { best = m; reach = dist; }
  }
  const power = (p.full ?? 0) * (0.2 + 0.1 * a.ricochet);
  if (!best || power <= 0) return null;
  const forward = (best.d - p.d) / reach;
  return {
    ...p, id: nextId(), extra: 'ricochet', visualId: undefined, alive: true, power, full: power,
    x: p.x, lane: p.x, steer: 0, spread: (best.x - p.x) / (best.d - p.d), until: p.d + Math.max(RICOCHET_FLIGHT, reach) * forward,
    passed: undefined, struck: false, skipUntilD: 0, blast: 0, giant: undefined, dragon: false,
  };
}

/** 잔상: at초에 그 몬스터를 damage만큼 한 번 더 맞힌다. */
interface Afterimage { at: number; monsterId: number; damage: number; projId: number }
/** 보스에 박힌 화살: left초 동안 초당 dps */
interface Pin { monsterId: number; dps: number; left: number }

/**
 * 한 판 동안 궁수 화살의 보너스 효과 상태(RunSim이 하나 들고 stepProjectile에 넘긴다). 습격 등 다른 곳에서는 넘기지 않아 효과가 없다.
 * streak: 연속 치명타 수(판 단위). afterimages·pins: 나중에 들어갈 피해 대기열.
 */
export class ArcherRun {
  streak = 0;
  private time = 0;
  private readonly afterimages: Afterimage[] = [];
  private readonly pins: Pin[] = [];

  /** 튕긴 화살이 맞힐 수 있는 몬스터(RunSim이 이번 간격의 목록을 준다. 없으면 맞힌 화살이 본 목록). */
  targets?: () => Monster[];

  constructor(readonly nextId: () => number) {}

  /** 아직 들어갈 잔상·박힌 화살 피해가 있다. */
  get pending(): boolean {
    return this.afterimages.length > 0 || this.pins.length > 0;
  }

  afterimage(monsterId: number, damage: number, projId: number): void {
    this.afterimages.push({ at: this.time + AFTERIMAGE_DELAY, monsterId, damage, projId });
  }

  pin(monsterId: number, dps: number, seconds: number): void {
    this.pins.push({ monsterId, dps, left: seconds });
  }

  /**
   * 화살이 다 끝나 박힌 화살 피해만 남았으면 남은 피해를 한 번에 넣는다(판을 붙잡지 않게, 총량은 같다).
   * 잔상이 남아 있으면 기다린다.
   */
  settle(byId: (id: number) => Monster | undefined, hurt: (m: Monster, damage: number) => void): void {
    if (this.afterimages.length) return;
    for (const pin of this.pins) {
      const m = byId(pin.monsterId);
      if (m?.alive) hurt(m, pin.dps * pin.left);
    }
    this.pins.length = 0;
  }

  /**
   * 간격 처음에 부른다: 시계를 dt초 흘려 이번 간격 끝에 맞추고, 때가 된 잔상과 박힌 화살 피해를 넣는다.
   * 이 간격에 맞혀 생긴 잔상은 간격 끝에서 AFTERIMAGE_DELAY 뒤에 들어간다. byId: 몬스터 id → 몬스터.
   */
  tick(dt: number, byId: (id: number) => Monster | undefined, hurt: (m: Monster, damage: number, projId?: number) => void): void {
    this.time += dt;
    for (let i = 0; i < this.afterimages.length;) {
      const a = this.afterimages[i];
      if (a.at > this.time + 1e-9) { i++; continue; }
      this.afterimages.splice(i, 1);
      const m = byId(a.monsterId);
      if (m?.alive) hurt(m, a.damage, a.projId);
    }
    for (let i = 0; i < this.pins.length;) {
      const pin = this.pins[i];
      const step = Math.min(dt, pin.left);
      pin.left -= step;
      const m = byId(pin.monsterId);
      if (m?.alive) hurt(m, pin.dps * step);
      if (pin.left <= 1e-9 || !m?.alive) this.pins.splice(i, 1);
      else i++;
    }
  }
}
