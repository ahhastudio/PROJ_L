// 세계수를 괴롭히는 왕벌. 나무 꼭대기 위를 휙 날고 멈추기를 되풀이한다. 멈춘 벌을 겨눈 채 궁수의 풀차지를 놓으면
// 화살이 그 자리까지 솟아 반드시 맞는다. 셋을 떨어뜨리면 여왕벌이 나오고, 여왕벌까지 떨어뜨리면 끝난다.
import { recordTree } from './landmark-events';
import type { ClassId, GameData, Launch, PartyStats, Progress } from './types';

/** 왕벌 0~2 다음이 여왕벌 */
const WORKERS = [0, 1, 2] as const;
export const QUEEN = 3;
const ALL_WORKERS = 0b111;
/** 벌 한가운데서 이 각도(라디안) 안을 겨누면 맞는다 */
export const BEE_AIM = 3 * Math.PI / 180;
/** 멈춰 있는 시간(초). 이때가 쏠 때다 */
export const BEE_REST = { worker: 1.6, queen: 1 } as const;
/** 한 번 나는 시간과, 멈추기 전에 몸을 떠는 시간(초) */
const DART = 1, BRACE = .3;
/** 나는 높이(m)와 나무 한가운데에서 옆으로·앞뒤로 벗어나는 거리(m). 이보다 낮으면 금빛 잎에 묻힌다 */
const HEIGHT = [1050, 1250] as const, ASIDE = 480, DEPTH = 120;

export interface BeeSpot { id: number; wx: number; wy: number; h: number; resting: boolean; /** 멈추기 직전의 떨림 0..1 */ brace: number }

/** 아직 날고 있는 벌: 왕벌이 모두 떨어져야 여왕벌이 나온다. */
export function beesLeft(p: Pick<Progress, 'bees' | 'wondersDone'>): number[] {
  if (p.wondersDone.includes('tree')) return [];
  const down = p.bees ?? 0;
  return down === ALL_WORKERS ? [QUEEN] : WORKERS.filter(id => !(down & 1 << id));
}

/** 벌 하나를 떨어뜨린다. 여왕벌이 떨어져 끝났으면 true. 이미 없는 벌은 그냥 둔다. */
export function downBee(p: Progress, id: number): boolean {
  if (!beesLeft(p).includes(id)) return false;
  if (id !== QUEEN) { p.bees = (p.bees ?? 0) | 1 << id; return false; }
  delete p.bees;
  p.wondersDone.push('tree');
  recordTree(p);
  return true;
}

export function readBees(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= ALL_WORKERS ? value : undefined;
}

/** 벌이 피하지 못하는 공격: 궁수가 혼자, 가득 모아, 직접 쏜 화살. */
export function catchesBee(launch: Launch, main: ClassId, union: boolean): boolean {
  return main === 'archer' && !union && !launch.auto && !launch.dash && launch.chargeRatio >= 1;
}

/** 화살이 나무까지 날아갈 만큼 컸는가 */
export function beeReach(p: Pick<Progress, 'bestDistance'>, data: GameData): boolean {
  const { x, y } = data.wonders.find(w => w.id === 'tree')!;
  return p.bestDistance >= Math.hypot(x, y);
}

export function beeGold(id: number, stats: PartyStats, data: GameData): number {
  return data.monsters.worldTree.gold * stats.goldMult * (id === QUEEN ? 3 : 1);
}

/** 겨눈 벌에게 곧장 솟는 발사. height0: 화살이 떠나는 높이(m) */
export function towardBee(launch: Launch, bee: BeeSpot, height0: number): Launch {
  const dx = bee.wx - launch.ox, dy = bee.wy - launch.oy, end = Math.hypot(dx, dy);
  return { ...launch, bearing: Math.atan2(dx, dy), pitch: 0, sky: { slope: (bee.h - height0) / end, end, bee: bee.id } };
}

interface Flight { spot: BeeSpot; t: number; from: readonly [number, number, number]; to: readonly [number, number, number] }

export class Swarm {
  /** 화살이 날아가고 있어 자리에 묶인 벌 */
  held: ReadonlySet<number> = new Set();
  private flights: Flight[] = [];
  private readonly tree: { x: number; y: number };

  constructor(data: GameData, private readonly rng: () => number) { this.tree = data.wonders.find(w => w.id === 'tree')!; }

  get spots(): BeeSpot[] { return this.flights.map(f => f.spot); }

  /** left: 지금 날고 있어야 할 벌(beesLeft) */
  step(dt: number, left: readonly number[]): void {
    this.flights = left.map(id => this.flights.find(f => f.spot.id === id) ?? this.enter(id));
    for (const f of this.flights) if (!this.held.has(f.spot.id)) this.fly(f, dt);
  }

  private enter(id: number): Flight {
    const at = this.perch(id), to = this.perch(id), rest = id === QUEEN ? BEE_REST.queen : BEE_REST.worker;
    // 저마다 다른 때에 멈추게 어긋난 채 시작한다
    return { spot: { id, wx: at[0], wy: at[1], h: at[2], resting: false, brace: 0 }, t: this.rng() * (DART + rest), from: at, to };
  }

  /** 다음에 멈출 자리. 왕벌은 저마다 제 몫의 하늘을 돌아 서로 겹치지 않는다. */
  private perch(id: number): readonly [number, number, number] {
    const { x, y } = this.tree, far = Math.hypot(x, y), ux = x / far, uy = y / far;
    const u = this.rng(), side = (id === QUEEN ? u * 2 - 1 : (id + u) * 2 / WORKERS.length - 1) * ASIDE, deep = (this.rng() * 2 - 1) * DEPTH;
    return [x + uy * side + ux * deep, y - ux * side + uy * deep, HEIGHT[0] + (HEIGHT[1] - HEIGHT[0]) * this.rng()];
  }

  private fly(f: Flight, dt: number): void {
    const { spot } = f, cycle = DART + (spot.id === QUEEN ? BEE_REST.queen : BEE_REST.worker);
    f.t += dt;
    if (f.t >= cycle) { f.t %= cycle; f.from = f.to; f.to = this.perch(spot.id); }
    const k = Math.min(1, f.t / DART), e = k * k * (3 - 2 * k);
    [spot.wx, spot.wy, spot.h] = f.from.map((v, i) => k < 1 ? v + (f.to[i] - v) * e : f.to[i]);
    spot.resting = k >= 1;
    spot.brace = spot.resting ? 0 : Math.max(0, (f.t - DART + BRACE) / BRACE);
  }
}
