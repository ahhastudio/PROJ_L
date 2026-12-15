import { chaseView } from './chase';
import type { ClassId } from './sim/types';

// 합동기 신수 연출의 박자: 신수가 하나씩 튀어나온다 → 다 같이 달린다 → 빛으로 풀린다 → 나선으로 꼬인다. 실제 시간(초)만으로 정해진다.

/** 신수 하나를 비추는 시간(초). */
export const SOLO_SECONDS = 0.6;
/** 다 같이 나온 뒤: 달리기 / 빛으로 변하기 / 나선으로 꼬이기가 끝나는 때, 꼬이기 시작하는 때(초). */
const RUN_END = .55;
const LIGHT_END = 1.18;
const TWIST_FROM = .735;
const TWIST_END = 1.46;
// 고유 공격이 완성된 뒤에도 한 박자 더 따라가며 추적 구도에 안착한다.
const GROUP_SECONDS = 1.78;
/** 다 같이 나온 뒤 카메라가 뒤로 다 돌아간 때(초). */
const CAMERA_BEHIND = 1.48;

/** 나란히 달리던 시점부터 회전한다. 발사 시각에 따라 진입 각도가 바뀌지 않는다. */
export const orbitSpin = (seconds: number, count: number): number =>
  Math.max(0, seconds - count * SOLO_SECONDS - RUN_END) * 6;

/** 신수 count마리의 연출 길이(초). */
export const SQUAD_MERGE = 2.28;
const SQUAD_REAR = 2.16;
export const beastSeconds = (count: number, squad = false): number =>
  squad ? SQUAD_MERGE + .87 : count * SOLO_SECONDS + GROUP_SECONDS;

const ramp = (a: number, b: number, s: number): number => {
  const k = Math.min(1, Math.max(0, (s - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** solo 홀로 비추는 신수의 번째(다 같이면 -1)와 그 진행 shot, grow 튀어나오며 커짐, light 빛으로 풀림, twist 나선으로 꼬임(0..1). */
export interface BeastPhase { solo: number; shot: number; grow: number; light: number; twist: number; }

export function beastPhase(seconds: number, count: number, squad = false): BeastPhase {
  // 네 칸에서 이미 얼굴을 보인 신수는 한 대열로 달리다가 카메라가 뒤에 자리 잡은 뒤 합친다.
  if (squad) return {
    solo: -1, shot: 0, grow: 1, light: ramp(SQUAD_MERGE, SQUAD_MERGE + .59, seconds),
    twist: ramp(SQUAD_MERGE + .22, beastSeconds(count, true), seconds),
  };
  const s = Math.min(beastSeconds(count), Math.max(0, seconds)), g = s - count * SOLO_SECONDS;
  if (g < 0) {
    const solo = Math.min(count - 1, Math.floor(s / SOLO_SECONDS)), t = s - solo * SOLO_SECONDS;
    return { solo, shot: t / SOLO_SECONDS, grow: ramp(-0.1, 0.12, t), light: 0, twist: 0 };
  }
  return { solo: -1, shot: 0, grow: ramp(-0.12, 0.2, g), light: ramp(RUN_END, LIGHT_END, g), twist: ramp(TWIST_FROM, TWIST_END, g) };
}

/** 홀로 비출 때의 카메라(신수마다): 도는 각(π의 몇 배, 1이면 바로 뒤), 거리, 높이(m). */
const SHOTS: Record<ClassId, readonly [number, number, number]> = { sword: [0.64, 9.5, 1.4], archer: [0.6, 12.5, 2.4], mage: [0.72, 15, 7], priest: [0.56, 11.5, 3.2] };

/**
 * 신수를 따라가는 카메라의 자리(기술 기준 앞 ahead, 오른쪽 right, 위 up m)와 바라보는 앞쪽 거리 look.
 * 가는 쪽이 늘 화면 앞이게 옆 뒤에서 하나씩 비추고, 다 같이 달릴 때 추적 구도로 끝난다.
 */
export function beastCamera(seconds: number, beasts: readonly ClassId[], squad = false, aspect = Infinity): { ahead: number; right: number; up: number; look: number; lookY: number } {
  const portrait = Math.max(1, 1.2 / aspect);
  if (squad) {
    const turn = ramp(.34, SQUAD_REAR, seconds);
    const rear = ramp(SQUAD_REAR, beastSeconds(beasts.length, true), seconds);
    const chase = chaseView(0);
    // 옆으로 돌 때 가장 가까운 현무까지 프레임 안에 넣는다. 합체하면 추적 카메라와 같은 위치로 복귀.
    // 측면을 빠르게 스쳐 지나가지 않도록 회전 중간에서 각속도를 줄인다.
    const angle = Math.PI * turn + .18 * Math.sin(2 * Math.PI * turn);
    const side = Math.sin(angle);
    const distance = 27 - 5 * ramp(0, .52, seconds) + 6 * side;
    const far = 1 + (Math.min(3.4, portrait) - 1) * (1 - rear);
    const radius = (distance + (chase.back - distance) * rear) * far;
    return {
      ahead: Math.cos(angle) * radius, right: side * radius,
      up: (4 + 5 * side + (chase.up - 4) * rear) * far,
      look: chase.ahead * rear, lookY: 5 + (chase.lookY - 5) * rear,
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
  const turn = ramp(.25, CAMERA_BEHIND, g);
  const release = ramp(LIGHT_END, GROUP_SECONDS, g);
  const angle = (.84 + .16 * turn) * Math.PI;
  const framing = 1 + (far - 1) * (1 - release);
  // 공중 신수까지 잡은 채 옆에서 파고들고, 합체 순간 살짝 물러나 진행 방향을 열어 준다.
  const pull = 2.4 * Math.sin(Math.PI * ramp(.87, GROUP_SECONDS, g));
  const dist = (chase.back + (14 + count * 2 - chase.back) * (1 - turn) + pull) * framing;
  return {
    ahead: Math.cos(angle) * dist, right: Math.sin(angle) * dist,
    up: (chase.up + 1.6 * (1 - turn) + pull * .35) * framing,
    look: 3 + (chase.ahead - 3) * release,
    lookY: chase.lookY + 3.6 * (1 - turn) + (turn - release),
  };
}

/** 한 판에서 신수가 나는 구간. 기술이 생기기 전(waiting)부터 잡아 두어야 첫 프레임에 배속으로 앞질러 가지 않는다. */
export class BeastFlight {
  private phase: 'off' | 'waiting' | 'flying' = 'off';
  private last = 0;
  private behind = 0;
  /** 이번 프레임에 연출이 카메라가 돌기 전에 끊겼다(섞지 말고 끊어 넘길 것). */
  cutsBack = false;

  /** count: 이 판의 합동기에 나오는 신수의 수. */
  start(count: number, squad = false): void {
    this.behind = squad ? SQUAD_REAR : count * SOLO_SECONDS + CAMERA_BEHIND;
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
      this.cutsBack = this.last < this.behind;
    } else if (launched) this.phase = 'off';            // 신수 몸을 불러오지 못했다
  }

  /** 배속하지 않는다. */
  get holdsSpeed(): boolean { return this.phase !== 'off'; }
  /** 화면을 눌러 건너뛸 수 있다. */
  get skippable(): boolean { return this.phase === 'flying'; }
}
