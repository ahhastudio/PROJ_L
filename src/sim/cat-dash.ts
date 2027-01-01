// 집고양이를 직접 달리게 한다: 겨눈 쪽으로 통통 뛰어가며 길 위의 일반 몬스터를 밟고, 마지막 자리를 덮친다.
// 보스·상자·결계·볼거리·성은 건드리지 못한다. 결계는 뛰어넘고, 볼거리와 성 앞에서는 멈춰 앉는다.
import { offshore } from './coast';
import { toWorld } from './field';
import type { GameData, Progress } from './types';

/** 가득 모으면 최고 기록의 이 몫까지 달린다. */
export const CAT_SHARE = .6;
/** 기록이 짧아도 이만큼은 달린다(m). */
const LEAST = 600;
/** 덜 모으면 폴짝 뛰는 거리(m): 살짝 눌렀을 때, 거의 다 모았을 때 */
const HOP = [62, 125] as const;
/** 달리며 밟는 반폭과, 마지막에 덮치는 반지름(m) */
export const CAT_WIDTH = 18, CAT_POUNCE = 38, CAT_HOP_POUNCE = 17;
/** 볼거리마다 멈춰 서는 거리(m). 그 모형이 차지한 땅 바로 밖이다. 걷거나 폴짝 뛰면 용의 보물 더미를 밟고 코앞까지 오른다 */
const KEEP = { tree: 300, dwarf: 350, dragon: 128, bones: 450, castle: 320, lair: 270 } as const, DRAGON_DASH = 340;
/** 용의 보물 더미가 끝나는 거리(m) */
export const TREASURE = 215;

export interface CatDash { /** 떠나는 자리(발사선 기준, m) */ d: number; x: number; /** 닿을 거리(m) */ reach: number; /** 폴짝 한 번 */ hop?: true }

/** 모은 만큼 달릴 거리(m). */
export function catReach(p: Pick<Progress, 'bestDistance'>, chargeRatio: number, data: GameData): number {
  const k = Math.min(1, Math.max(0, chargeRatio));
  if (k < 1) return HOP[0] + (HOP[1] - HOP[0]) * k;
  return Math.min(data.balance.roadLength, Math.max(LEAST, p.bestDistance * CAT_SHARE));
}

/** 다 달리는 데 걸리는 시간(초). 멀수록 빨라져 가장 먼 길도 6초 남짓이다. */
export const dashSeconds = (length: number, hop: boolean): number => hop ? .5 : Math.min(6.4, 1.9 + length / 1250);

/** 지난 시간의 몫(0..1)에 간 길의 몫. 처음 1/5 동안 속도가 붙고 끝까지 달린다. */
export function dashShare(u: number, hop: boolean): number {
  const k = Math.min(1, Math.max(0, u)), ramp = .2;
  if (hop) return k;
  return (k < ramp ? k * k / (2 * ramp) : k - ramp / 2) / (1 - ramp / 2);
}

/** 고양이가 들어가지 못하는 자리(sim 좌표)인가: 볼거리와 두 성의 땅, 바다. 다 끝난 볼거리도 모형은 남아 있으므로 똑같이 막는다. */
/** dash: 멀리 달릴 때. 더미 앞에서 멈춘다 */
export function catBarred(wx: number, wy: number, data: GameData, dash = false): boolean {
  return offshore(wx, wy) > -3
    || Math.hypot(wx, wy - data.zones.demonLordAt) < KEEP.lair
    || Math.hypot(wx, wy + data.zones.humanCastleAt) < KEEP.castle
    || data.wonders.some(w => Math.hypot(wx - w.x, wy - w.y) < (dash && w.id === 'dragon' ? DRAGON_DASH : KEEP[w.id]));
}

/** 달리는 고양이. RunSim이 규칙 간격마다 나아가게 한다. */
export class CatRunner {
  t = 0;
  d: number;
  x: number;
  /** 직전 간격의 d(화면이 사이를 이어 그린다) */
  was: number;
  done = false;
  /** 달리는 데 걸리는 시간(초) */
  readonly seconds: number;
  readonly hop: boolean;
  /** 더미 밖에서 멀리 달려간다 */
  private readonly outside: boolean;

  constructor(readonly dash: CatDash, private readonly launch: { ox: number; oy: number; bearing: number }, private readonly data: GameData) {
    this.d = this.was = dash.d;
    this.x = dash.x;
    this.hop = !!dash.hop;
    this.outside = !this.hop && !catBarred(launch.ox, launch.oy, data, true);
    this.seconds = dashSeconds(Math.max(1, dash.reach - dash.d), this.hop);
  }

  get at(): { wx: number; wy: number } { return toWorld(this.d, this.x, this.launch.ox, this.launch.oy, this.launch.bearing); }
  /** 간 길의 몫 0..1 */
  get share(): number { return Math.min(1, Math.max(0, (this.d - this.dash.d) / Math.max(1, this.dash.reach - this.dash.d))); }

  /** 한 간격 나아간다. steer: 앞으로 1m에 옆으로 몇 m */
  step(dt: number, steer: number): void {
    if (this.done) return;
    this.t += dt;
    const { d, reach } = this.dash, u = this.t / this.seconds;
    const to = d + Math.max(0, reach - d) * dashShare(u, this.hop), go = to - this.d, { limit } = this.data.balance.steer;
    // 곁에서 출발해 겨눈 줄로 들어선다. 꺾으면 기술과 같은 만큼 휜다
    const lane = this.x * Math.exp(-(steer ? 0 : 1) * Math.min(go, 90) / 90);
    const x = Math.min(limit, Math.max(-limit, lane + steer * go));
    const w = toWorld(to, x, this.launch.ox, this.launch.oy, this.launch.bearing);
    if (catBarred(w.wx, w.wy, this.data, this.outside)) { this.done = true; return; }
    this.was = this.d;
    this.d = to;
    this.x = x;
    if (u >= 1) this.done = true;
  }
}
