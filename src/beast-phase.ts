import { chaseView, TEAM_SIDE } from './chase';
import type { ClassId } from './sim/types';

// 합동기 신수 연출의 박자: 신수가 하나씩 튀어나온다 → 빛을 두르고 날아간다 → 모인다 → 나선으로 꼬인다. 실제 시간(초)만으로 정해진다.

/** 신수 하나를 비추는 시간(초). */
export const SOLO_SECONDS = 0.6;
/** 다 같이 나온 뒤: 직진 / 궤도 진입 / 나선으로 꼬이기가 끝나는 때, 꼬이기 시작하는 때(초). */
const STRAIGHT_END = .55;
const LIGHT_END = 1.18;
const TWIST_FROM = .735;
const TWIST_END = 1.46;
// 고유 공격이 완성된 뒤에도 한 박자 더 따라가며 추적 구도에 안착한다.
const GROUP_SECONDS = 1.78;
/** 다 같이 나온 뒤 카메라가 발사 사선에 도달한 때(초). */
const CAMERA_AIM = 1.16;

/** 네 명은 정면 대열의 좌우를 유지하며 감긴다. 몸과 빛줄기가 같은 각도를 쓴다. */
export function guardianAngle(index: number, count: number): number {
  return count === 4 ? Math.PI - index * Math.PI / 2 : index * 2 * Math.PI / Math.max(1, count);
}

/** 직진이 끝나면 회전한다. 발사 시각에 따라 진입 각도가 바뀌지 않는다. */
export const orbitSpin = (seconds: number, count: number): number =>
  Math.max(0, seconds - count * SOLO_SECONDS - STRAIGHT_END) * 6;

/** 신수 count마리의 연출 길이(초). */
export const SQUAD_MERGE = 2.28;
const SQUAD_AIM = 1.64;
export const beastSeconds = (count: number, squad = false): number =>
  squad ? SQUAD_MERGE + .87 : count * SOLO_SECONDS + GROUP_SECONDS;

const ramp = (a: number, b: number, s: number): number => {
  const k = Math.min(1, Math.max(0, (s - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** 빛줄기가 모일 때까지 속도를 유지하고 나선이 완성되며 비행 속도로 가속한다. */
export function squadRelease(seconds: number): number {
  const k = ramp(SQUAD_MERGE + .18, beastSeconds(4, true), seconds);
  return k * k;
}

/** solo 홀로 비추는 신수의 번째(다 같이면 -1)와 그 진행 shot, grow 튀어나오며 커짐, light 빛으로 풀림, twist 나선으로 꼬임(0..1). */
export interface BeastPhase { solo: number; shot: number; grow: number; light: number; twist: number; dash?: number; }

export function beastPhase(seconds: number, count: number, squad = false): BeastPhase {
  // 네 칸을 뚫고 나온 신수가 빛을 두르고 날아가다 발사 각도에서 합친다.
  if (squad) return {
    solo: -1, shot: 0, grow: 1, dash: ramp(0, .69, seconds), light: ramp(SQUAD_MERGE, SQUAD_MERGE + .59, seconds),
    twist: ramp(SQUAD_MERGE + .22, beastSeconds(count, true), seconds),
  };
  const s = Math.min(beastSeconds(count), Math.max(0, seconds)), g = s - count * SOLO_SECONDS;
  if (g < 0) {
    const solo = Math.min(count - 1, Math.floor(s / SOLO_SECONDS)), t = s - solo * SOLO_SECONDS;
    return { solo, shot: t / SOLO_SECONDS, grow: ramp(-0.1, 0.12, t), light: 0, twist: 0 };
  }
  return { solo: -1, shot: 0, grow: ramp(-0.12, 0.2, g), light: ramp(STRAIGHT_END, LIGHT_END, g), twist: ramp(TWIST_FROM, TWIST_END, g) };
}

/** 홀로 비출 때의 카메라(신수마다): 도는 각(π의 몇 배, 1이면 바로 뒤), 거리, 높이(m). */
const SHOTS: Record<ClassId, readonly [number, number, number]> = { sword: [0.64, 9.5, 1.4], archer: [0.6, 12.5, 2.4], mage: [0.72, 15, 7], priest: [0.56, 11.5, 3.2] };

/**
 * 신수를 따라가는 카메라의 자리(기술 기준 앞 ahead, 오른쪽 right, 위 up m)와 바라보는 앞쪽 거리 look.
 * 가는 쪽이 늘 화면 앞이게 옆 뒤에서 하나씩 비추고, 빛줄기가 모일 때 추적 구도로 끝난다.
 */
export function beastCamera(seconds: number, beasts: readonly ClassId[], squad = false, aspect = Infinity): { ahead: number; right: number; up: number; look: number; lookY: number } {
  const portrait = Math.max(1, 1.2 / aspect);
  if (squad) {
    const turn = ramp(.18, SQUAD_AIM, seconds);
    const merge = ramp(SQUAD_AIM, beastSeconds(beasts.length, true), seconds);
    const chase = chaseView(0);
    // 분할 화면이 열리는 중에 출발한다. 옆을 지날 때 속도를 유지하고 발사 사선에서 감속한다.
    const sweep = turn + .04 * Math.sin(2 * Math.PI * turn);
    const angle = (Math.PI - Math.atan(TEAM_SIDE)) * sweep;
    const side = Math.sin(angle), profile = Math.sin(Math.PI * turn);
    // 측면을 지나면 가까운 현무와 주작의 날개까지 프레임에 남긴다.
    // 가까운 청룡 머리 위로 여백을 남기고 옆으로 돌면서 원래 높이로 돌아온다.
    const front = beasts.length === 4 ? 1 - ramp(.12, .62, turn) : 0;
    const distance = 32 - 11 * ramp(0, .44, seconds) + 7 * profile + 5 * ramp(.5, 1, turn) + 2.5 * front;
    const far = 1 + (Math.min(3.4, portrait) - 1) * (1 - merge);
    const end = chase.back * Math.hypot(1, TEAM_SIDE);
    const radius = (distance + (end - distance) * merge + 3 * Math.sin(Math.PI * merge)) * far;
    const height = 4.2 - 1.7 * ramp(0, .44, seconds) + 5.5 * profile + 3.5 * turn;
    return {
      ahead: Math.cos(angle) * radius, right: side * radius,
      up: (height + (chase.up * .85 - height) * merge) * far,
      look: chase.ahead * merge, lookY: 5 + 1.86 * front + (chase.lookY - 5) * merge,
    };
  }
  const far = Math.min(2.2, portrait);
  const count = beasts.length, p = beastPhase(seconds, count);
  if (p.solo >= 0) {
    const [a, radius, up] = SHOTS[beasts[p.solo]];
    const dist = radius * far * (1 - 0.14 * p.shot);
    return { ahead: Math.cos(a * Math.PI) * dist, right: Math.sin(a * Math.PI) * dist, up: up * far, look: 0.8, lookY: 1 };
  }
  const chase = chaseView(0);
  const g = seconds - count * SOLO_SECONDS;
  const turn = ramp(.25, CAMERA_AIM, g);
  const release = ramp(LIGHT_END, GROUP_SECONDS, g);
  const angle = Math.PI / 2 + (Math.PI / 2 - Math.atan(TEAM_SIDE)) * turn;
  const framing = 1 + (far - 1) * (1 - release);
  // 공중 신수까지 잡은 채 옆에서 파고들고, 합체 순간 살짝 물러나 진행 방향을 열어 준다.
  const pull = 2.4 * Math.sin(Math.PI * ramp(.87, GROUP_SECONDS, g));
  const end = chase.back * Math.hypot(1, TEAM_SIDE);
  // 큰 날개와 신수 잔광이 측면 컷의 위아래까지 닿기 전에 여백을 확보한다.
  const wide = (count === 3 ? 29 : 20) + (beasts.includes('mage') ? 3 : 0);
  const dist = (end + (wide - end) * (1 - turn) + pull) * framing;
  return {
    ahead: Math.cos(angle) * dist, right: Math.sin(angle) * dist,
    up: (chase.up * .85 + 2.5 * (1 - turn) + pull * .35) * framing,
    look: 1.5 + (chase.ahead - 1.5) * release,
    lookY: chase.lookY + (count === 3 ? 4.4 : 3.6) * (1 - turn) + (turn - release),
  };
}

/** 한 판에서 신수가 나는 구간. 기술이 생기기 전(waiting)부터 잡아 두어야 첫 프레임에 배속으로 앞질러 가지 않는다. */
export class BeastFlight {
  private phase: 'off' | 'waiting' | 'flying' = 'off';
  private last = 0;
  private aimTime = 0;
  /** 이번 프레임에 연출이 카메라가 돌기 전에 끊겼다(섞지 말고 끊어 넘길 것). */
  cutsBack = false;

  /** count: 이 판의 합동기에 나오는 신수의 수. */
  start(count: number, squad = false): void {
    this.aimTime = squad ? SQUAD_AIM : count * SOLO_SECONDS + CAMERA_AIM;
    this.phase = count > 0 ? 'waiting' : 'off';
    this.cutsBack = false;
  }

  /** age: 신수 연출이 흐른 시간(없으면 null), launched: 기술이 이미 날고 있는가. */
  update(age: number | null, launched: boolean): void {
    this.cutsBack = false;
    if (this.phase === 'off') return;
    if (age !== null) {
      this.phase = 'flying';
      this.last = age;
    } else if (this.phase === 'flying') {
      this.phase = 'off';
      this.cutsBack = this.last < this.aimTime;
    } else if (launched) this.phase = 'off';            // 신수 몸을 불러오지 못했다
  }

  /** 배속하지 않는다. */
  get holdsSpeed(): boolean { return this.phase !== 'off'; }
  /** 화면을 눌러 건너뛸 수 있다. */
  get skippable(): boolean { return this.phase === 'flying'; }
}
