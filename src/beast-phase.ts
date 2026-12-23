import { chaseView, TEAM_SIDE } from './chase';
import type { ClassId } from './sim/types';
import { PASS_FROM, RUSH_GAP, rushOrbit, type Point } from './team-rush';

// 합동기 신수 연출의 박자: 신수가 하나씩 튀어나와 렌즈를 덮친다(team-rush.ts) → 빛을 두르고 날아간다 → 모인다 → 나선으로 꼬인다. 실제 시간(초)만으로 정해진다.

/** 개방 화면에서 신수 하나를 비추는 시간(초). */
export const SOLO_SECONDS = .6;
/** 다 같이 나온 뒤: 직진 / 궤도 진입 / 나선으로 꼬이기가 끝나는 때, 꼬이기 시작하는 때(초). */
const STRAIGHT_END = .25;
const LIGHT_END = .88;
const TWIST_FROM = .435;
const TWIST_END = 1.16;
// 고유 공격이 완성된 뒤에도 한 박자 더 따라가며 추적 구도에 안착한다.
const GROUP_SECONDS = 1.48;
/** 다 같이 나온 뒤 카메라가 발사 사선에 도달한 때(초). */
const CAMERA_AIM = .86;

/** 네 명은 정면 대열의 좌우를 유지하며 감긴다. 몸과 빛줄기가 같은 각도를 쓴다. */
export function guardianAngle(index: number, count: number): number {
  return count === 4 ? Math.PI - index * Math.PI / 2 : index * 2 * Math.PI / Math.max(1, count);
}

/** 직진이 끝나면 회전한다. 발사 시각에 따라 진입 각도가 바뀌지 않는다. */
export const orbitSpin = (seconds: number, count: number): number =>
  Math.max(0, seconds - count * RUSH_GAP - STRAIGHT_END) * 6;

/**
 * 네 신수의 박자(초): 정면에서 렌즈로 덮쳐 온다 → SQUAD_WHIP 카메라가 낮게 옆을 휘돌아 뒤로 빠진다 → SQUAD_MERGE 회오리치며 한 점으로 조인다
 * → SQUAD_FIRE 광선이 맺힌다 → SQUAD_END 터져 나간다.
 */
export const SQUAD_WHIP = .4, SQUAD_MERGE = 1.12, SQUAD_FIRE = 1.96;
const SQUAD_AIM = 1.14, SQUAD_END = 2.36;
/** 네 신수의 박자가 실제 시간보다 빠른 배율. */
export const SQUAD_RATE = 2.05;
/** 둘·셋의 신수 박자가 실제 시간보다 빠른 배율. */
export const TEAM_RATE = 1.65;
/** 광선이 터져 나갈 때까지 붙드는 밤과, 터지면서 걷히는 시간(실제 초). */
export const SQUAD_NIGHT = SQUAD_END / SQUAD_RATE, SQUAD_DAWN = .45;
/** 신수 count마리의 연출 길이(초). */
export const beastSeconds = (count: number, squad = false): number =>
  squad ? SQUAD_END : count * RUSH_GAP + GROUP_SECONDS;

const ramp = (a: number, b: number, s: number): number => {
  const k = Math.min(1, Math.max(0, (s - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** 빛줄기가 모일 때까지 속도를 유지하고 나선이 완성되며 비행 속도로 가속한다. */
export function squadRelease(seconds: number): number {
  const k = ramp(SQUAD_FIRE, SQUAD_END, seconds);
  return k * k;
}

/**
 * solo 개방 화면에서 홀로 비추는 신수의 번째(합동기에서는 -1)와 그 진행 shot, grow 튀어나오며 커짐, light 빛으로 풀림, twist 나선으로 꼬임(0..1).
 * 둘·셋: rush 하나씩 렌즈로 덮쳐 오는 길을 재는 시각(초).
 * 네 명: dash 질주 자세로 펴짐, leap 정면 카메라로 덮쳐 듦(솟았다 0으로), race 카메라가 뒤로 도는 동안 앞질러 나감.
 */
export interface BeastPhase { solo: number; shot: number; grow: number; light: number; twist: number; dash?: number; leap?: number; race?: number; rush?: number; }

export function beastPhase(seconds: number, count: number, squad = false): BeastPhase {
  // 네 칸을 뚫고 나온 신수가 렌즈로 덮쳤다가, 카메라가 뒤로 도는 사이 앞질러 나가 회오리치며 한 점으로 합친다.
  if (squad) return {
    solo: -1, shot: 0, grow: 1, dash: ramp(0, .69, seconds), leap: ramp(.04, .46, seconds) * (1 - ramp(.56, 1.1, seconds)),
    race: ramp(.62, SQUAD_AIM + .12, seconds), light: ramp(SQUAD_MERGE, SQUAD_FIRE + .1, seconds), twist: ramp(SQUAD_FIRE, SQUAD_END, seconds),
  };
  const s = Math.min(beastSeconds(count), Math.max(0, seconds)), g = s - count * RUSH_GAP;
  return { solo: -1, shot: 0, grow: 1, light: ramp(STRAIGHT_END, LIGHT_END, g), twist: ramp(TWIST_FROM, TWIST_END, g), rush: s };
}

/** 개방 화면에서 홀로 튀어나온 신수. */
export const awakenPhase = (seconds: number): BeastPhase =>
  ({ solo: 0, shot: Math.min(1, Math.max(0, seconds) / SOLO_SECONDS), grow: ramp(-0.1, 0.12, seconds), light: 0, twist: 0 });

/** 홀로 비출 때의 카메라(신수마다): 도는 각(π의 몇 배, 1이면 바로 뒤), 거리, 높이(m). */
const SHOTS: Record<ClassId, readonly [number, number, number]> = { sword: [0.52, 9.8, 1.4], archer: [0.55, 15, 2.4], mage: [0.36, 15, 2.6], priest: [0.48, 11.5, 3] };

/**
 * 신수를 따라가는 카메라의 자리(기술 기준 앞 ahead, 오른쪽 right, 위 up m)와 바라보는 앞쪽 거리 look.
 * 가는 쪽이 늘 화면 앞이게 옆 뒤에서 하나씩 비추고, 빛줄기가 모일 때 추적 구도로 끝난다.
 */
export interface BeastShot {
  ahead: number; right: number; up: number; look: number; lookY: number;
  /** 네 명: 기본 화각에 더하는 각(도), 화면 기울기(라디안), 추적 구도의 기울기로 넘어간 정도(0..1). */
  fov?: number; roll?: number; settle?: number;
}

/** 네 신수: 정면에서 파고들었다가 낮게 옆을 휘돌아 뒤로 빠지고, 합체로 조여들었다가 발사와 함께 추적 구도로 튕겨 나온다. */
function squadCamera(s: number, portrait: number): BeastShot {
  const chase = chaseView(0), end = chase.back * Math.hypot(1, TEAM_SIDE);
  // 도는 동안에만 확 빠르고, 앞뒤로는 조금씩 계속 흐른다: 멈춰 선 구도가 없다
  const whip = ramp(SQUAD_WHIP, SQUAD_AIM, s), drift = ramp(0, SQUAD_WHIP + .2, s), settle = ramp(SQUAD_AIM - .12, SQUAD_END, s);
  const angle = (Math.PI - Math.atan(TEAM_SIDE)) * (.045 * drift + .875 * whip + .08 * settle);
  const push = ramp(0, .52, s), pass = Math.sin(Math.PI * whip), squeeze = ramp(SQUAD_MERGE + .1, SQUAD_FIRE + .12, s), fire = ramp(SQUAD_FIRE, SQUAD_END, s);
  // 정면 34 → 24까지 파고든다 → 옆구리를 스친다 → 뒤에서 넷을 한눈에 담는다 → 한 점으로 조여든다
  const behind = 18.5 - 5.5 * squeeze;
  const near = 34.5 - 10.5 * push + (behind - 24) * whip - 4 * pass;
  // 세로 화면은 네 마리의 폭만큼 물러났다가 합체하며 돌아온다
  const far = 1 + (Math.min(3.4, portrait) - 1) * (1 - squeeze);
  const radius = (near + (end - near) * fire) * far;
  const height = 4.2 - 1.9 * push + 5.2 * whip - 2.2 * pass - 2.6 * squeeze;
  return {
    ahead: Math.cos(angle) * radius, right: Math.sin(angle) * radius,
    up: (height + (chase.up * .85 - height) * fire) * far,
    look: 5 * whip * (1 - squeeze) + chase.ahead * fire,
    lookY: 6.9 - .5 * push - 1.6 * whip - .3 * squeeze - .9 * Math.sin(Math.PI * squeeze) + (chase.lookY - 4.5) * fire,
    fov: -4 * push * (1 - whip) + 21 * pass + 9 * whip * (1 - squeeze) - 13 * squeeze * (1 - fire),
    roll: .05 * drift * (1 - whip) - .3 * pass + .1 * whip * (1 - squeeze) * (1 - fire),
    settle: fire,
  };
}

/** 개방 화면: 얼굴이 보이는 앞쪽 옆에서 광각으로 맞았다가, 신수가 스쳐 지나가는 쪽으로 휙 돌며 파고든다. 그 뒤로도 조금씩 계속 다가간다. */
export function awakenCamera(seconds: number, cls: ClassId): BeastShot {
  const [a, radius, up] = SHOTS[cls], shot = awakenPhase(seconds).shot, pass = 1 - (1 - shot) ** 3;
  const dist = radius * (1.12 - .17 * pass - .06 * shot), angle = (a - .09 - .22 * (1 - pass) + .03 * shot) * Math.PI;
  return { ahead: Math.cos(angle) * dist, right: Math.sin(angle) * dist, up: up * (.45 + .55 * pass), look: .8, lookY: cls === 'mage' ? 3 : cls === 'archer' ? 2.2 : 1.4 };
}

export function beastCamera(seconds: number, beasts: readonly ClassId[], squad = false, aspect = Infinity): BeastShot {
  const portrait = Math.max(1, 1.2 / aspect);
  if (squad) return squadCamera(seconds, portrait);
  // 카메라 한 대로 이어 찍는다: 얼굴을 하나씩 맞으며 옆으로 돌고, 마지막 신수를 스쳐 보낸 뒤 앞질러 나간 신수들을 쫓아 발사 사선에 안착한다.
  const chase = chaseView(0), count = beasts.length, g = seconds - count * RUSH_GAP;
  const orbit = rushOrbit(seconds, count, Math.PI - Math.atan(TEAM_SIDE), count * RUSH_GAP + CAMERA_AIM), { angle, swing } = orbit;
  const release = ramp(LIGHT_END, GROUP_SECONDS, g);
  const framing = 1 + (Math.min(2.2, portrait) - 1) * (1 - release);
  // 합체 순간 살짝 물러나 진행 방향을 열어 준다.
  const pull = 2.4 * Math.sin(Math.PI * ramp(.57, GROUP_SECONDS, g)), whirl = Math.sin(Math.PI * swing);
  const end = chase.back * Math.hypot(1, TEAM_SIDE), dist = (orbit.dist + (end - orbit.dist) * swing + pull) * framing;
  return {
    ahead: Math.cos(angle) * dist, right: Math.sin(angle) * dist,
    up: (orbit.up + (chase.up * .85 - orbit.up) * swing + pull * .35) * framing,
    // 휘도는 동안에는 앞질러 나간 신수들을 바라본다
    look: (4 * swing + 8 * Math.sin(Math.PI * swing ** .8)) * (1 - release) + chase.ahead * release,
    lookY: orbit.lookY + (chase.lookY - orbit.lookY) * release,
    fov: orbit.fov + 12 * whirl, roll: orbit.roll - .14 * whirl,
  };
}

/** i번째 신수가 덮치는 카메라의 자리(기술의 가운데 기준 m). lift: 카메라 높이를 재는 바닥에서 기술 가운데까지. */
export function rushEye(seconds: number, i: number, beasts: readonly ClassId[], lift: number): Point {
  const c = beastCamera(Math.min(seconds, i * RUSH_GAP + PASS_FROM), beasts);
  return { x: c.right, y: c.up - lift, z: -c.ahead };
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
    this.aimTime = squad ? SQUAD_AIM : count * RUSH_GAP + CAMERA_AIM;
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
