// 마당 전투 전용 동작. 길찾기·공격 판정과 분리하고, 가까운 배우와 무리가 같은 박자를 쓴다.
import { SWING_HIT, SWING_SECONDS, type Visitor } from '../sim/yard-visitors';
import type { FlingKind } from '../fling';
import { siegeStrike, type Direction } from './siege-strikes';

const TAU = 2 * Math.PI;
const smooth = (a: number, b: number, t: number) => {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

// 한 걸음의 길이, 최고 분당 걸음 수, 무게중심 이동, 어깨 회전, 공격 주기, 충격 흡수
const builds = {
  goblin:   { step: .47, spm: 289, roll: .057, turn: .115, swing: .82, give: 1 },
  knight:   { step: 1.25, spm: 336, roll: .042, turn: .14, swing: .95, give: .73 },
  skeleton: { step: .66, spm: 242, roll: .037, turn: .096, swing: .94, give: .88 },
  orc:      { step: .84, spm: 210, roll: .044, turn: .147, swing: 1.14, give: .65 },
  demon:    { step: .96, spm: 202, roll: .019, turn: .068, swing: 1.21, give: .53 },
  golem:    { step: 1.2, spm: 163, roll: .034, turn: .119, swing: 1.38, give: .39 },
};
export const biped = (kind: string) => Object.hasOwn(builds, kind);
const build = (kind: string) => biped(kind) ? builds[kind as keyof typeof builds] : builds.goblin;

export class Assault {
  cycle: number;
  stride = 1;
  load = 0;
  drive = 0;
  strike = 0;
  recoil = 0;
  push = 0;
  lift = 0;
  roll = 0;
  lean = 0;
  twist = 0;
  compress = 0;
  walking = false;
  landed = false;
  private last = -1;
  private windup = -1;
  private readonly variation: number;

  constructor(readonly seed: number) {
    this.cycle = seed;
    this.variation = .93 + .14 * ((seed * 13.67) % 1);
  }

  sample(v: Visitor, time: number): this {
    const dt = this.last < 0 ? 0 : time - this.last;
    this.last = time;
    const kind = v.monster.type, body = build(kind);
    this.load = this.drive = this.strike = this.recoil = this.push = this.lift = this.roll = this.lean = this.twist = this.compress = 0;
    this.landed = false;
    this.walking = v.pose === 'walk';
    if (v.pose !== 'bash') this.windup = -1;
    if (this.walking) {
      // 전력질주에서도 걷기 클립을 무한히 가속하지 않는다. 속도 차이는 보폭으로 흡수한다.
      const pace = v.speed / (body.step * this.variation);
      const steps = Math.min(pace, body.spm / (60 * this.variation));
      const before = this.cycle;
      this.cycle = (before + steps * .5 * dt) % 1;
      this.landed = dt < .2 && (before + .25) % .5 > (this.cycle + .25) % .5;
      this.stride = 1 + (.45 + .12 * this.seed) * smooth(1.6, 5.4, pace);
      const swing = Math.sin(TAU * this.cycle), plant = swing * swing;
      const effort = smooth(0, 2.6, v.speed);
      this.roll = body.roll * swing * effort;
      this.twist = body.turn * Math.sin(TAU * (this.cycle - .057)) * effort;
      this.lean = (kind === 'demon' ? .027 : .084 + .075 * body.give) * effort;
      this.compress = (.016 + .034 * (1 - body.give)) * plant * effort;
      this.lift = (.016 + .05 * body.give) * (1 - plant) * effort;
    } else if (v.pose === 'bash') {
      // phase에는 접근 시간도 들어 있다. 울타리에 도착한 순간부터 매번 다시 힘을 모은다.
      if (this.windup < 0 || v.phase < this.windup) this.windup = v.phase;
      const period = SWING_SECONDS * body.swing * this.variation;
      this.swingAt(kind, ((v.phase - this.windup) / period) % 1);
    } else {
      const breath = Math.sin(v.phase * 2.8 + TAU * this.seed);
      this.lean = .035 + .013 * breath;
      this.twist = .044 * breath;
    }
    return this;
  }

  swingAt(kind: string, k: number): void {
    const move = siegeStrike(kind);
    if (move) {
      // 가속 구간은 중간 자세를 지날 때 속도가 끊기지 않게 한다.
      const start = smooth(.015, .39, k);
      const travel = Math.max(0, Math.min(1, (k - move.release) / (SWING_HIT - move.release)));
      const mid = (move.drive - move.release) / (SWING_HIT - move.release);
      const pass = Math.min(1, (travel / mid) ** 2);
      const hit = Math.max(0, (travel ** 2 - mid ** 2) / (1 - mid ** 2));
      const back = smooth(move.hold, move.recover, k);
      this.load = start * (1 - pass);
      this.drive = pass - hit;
      this.strike = hit * (1 - back);
      this.recoil = back * (1 - smooth(move.recover, 1, k));
      const [wind, drive, contact, recoil] = move.torso;
      this.lean = this.mix(wind[0], drive[0], contact[0], recoil[0]);
      this.twist = this.mix(wind[1], drive[1], contact[1], recoil[1]);
      this.push = this.mix(wind[2], drive[2], contact[2], recoil[2]);
      this.compress = this.mix(wind[3], drive[3], contact[3], recoil[3]);
      this.lift = kind === 'goblin' ? .145 * this.drive + .035 * this.strike : 0;
      return;
    }
    this.drive = this.recoil = 0;
    const { give } = build(kind);
    const release = smooth(.39 + .048 * give, SWING_HIT, k);
    const load = this.load = smooth(.02, .39, k) * (1 - release);
    const hit = this.strike = release * (1 - smooth(SWING_HIT + .034, .89, k));
    const rebound = smooth(.62, .74, k) * (1 - smooth(.74, 1, k));
    const stop = smooth(.54, .61, k) * (1 - smooth(.61, .74, k));
    this.push = (.035 + .29 * give) * hit - .107 * load - .069 * rebound;
    this.lift = .096 * give ** 2 * Math.sin(Math.PI * smooth(.405, .65, k));
    this.compress = .054 * load + .086 * stop;
    this.lean = -.126 * load + (.15 + .095 * give) * hit - .078 * rebound;
    this.twist = .21 * load - .158 * hit;
  }

  private mix(load: number, drive: number, strike: number, recoil: number) {
    return this.load * load + this.drive * drive + this.strike * strike + this.recoil * recoil;
  }

  // 고개·허리와 같은 박자로 팔꿈치, 손목, 창날의 방향을 섞는다.
  direction(kind: string, joint: 0 | 1 | 2 | 3 | 4, out: [number, number, number]): Direction {
    const [guard, wind, drive, hit, back] = siegeStrike(kind)!.arms;
    const rest = 1 - this.load - this.drive - this.strike - this.recoil;
    for (let i = 0; i < 3; i++) {
      out[i] = rest * guard[joint]![i] + this.mix(wind[joint]![i], drive[joint]![i], hit[joint]![i], back[joint]![i]);
    }
    return out;
  }

  // 앞 네 칸은 보행, 뒤 네 칸은 모으기·가속·접촉·수습. 남은 비율은 준비 자세다.
  weights(out: number[]): void {
    out.fill(0);
    if (this.walking) {
      const at = this.cycle * 4, index = Math.floor(at);
      out[index] = 1 - (at - index);
      out[(index + 1) % 4] = at - index;
    } else {
      out[4] = this.load;
      out[5] = this.drive;
      out[6] = this.strike;
      out[7] = this.recoil;
    }
  }
}

export const FLASH_SECONDS = .07, STAGGER_SECONDS = .5;
export function recoilAt(type: string, kind: FlingKind, zeal: number, big: boolean, t: number) {
  const k = t / STAGGER_SECONDS;
  const give = big ? .22 : build(type).give;
  const strength = give * (.53 + .47 * zeal);
  const away = smooth(0, .29, k) * (1 - smooth(.33, 1, k));
  const settle = smooth(.36, .61, k) * (1 - smooth(.61, 1, k));
  const arc = Math.sin(Math.PI * smooth(.07, .56, k));
  const snap = 1 - smooth(.045, .22, k);
  return {
    push: strength * away * (kind === 'shock' ? .97 : .68),
    lift: strength * arc * (kind === 'char' ? .44 : .19),
    tilt: strength * (.39 * away - .21 * settle),
    squash: strength * (.154 * snap - .062 * arc + .052 * settle),
  };
}
