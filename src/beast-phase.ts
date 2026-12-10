// 합동기 신수 연출의 박자: 신수가 튀어나와 달린다 → 빛으로 풀린다 → 나선으로 꼬인다. 실제 시간(초)만으로 정해진다.

/** 신수로 달리기 / 빛으로 변하기 / 나선으로 꼬이기가 끝나는 때(초). */
const RUN_END = 1.05;
const LIGHT_END = 1.55;
export const BEAST_SECONDS = 1.9;
const TWIST_FROM = 1.25;
/** 카메라가 뒤로 다 돌아간 때(초). */
const CAMERA_BEHIND = 1.75;

const ramp = (a: number, b: number, s: number): number => {
  const k = Math.min(1, Math.max(0, (s - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** grow 튀어나오며 커짐, light 빛으로 풀림, twist 나선으로 꼬임(모두 0..1). */
export interface BeastPhase { grow: number; light: number; twist: number; }

export function beastPhase(seconds: number): BeastPhase {
  const s = Math.min(BEAST_SECONDS, Math.max(0, seconds));
  return { grow: ramp(-0.12, 0.3, s), light: ramp(RUN_END, LIGHT_END, s), twist: ramp(TWIST_FROM, BEAST_SECONDS, s) };
}

/** 신수를 따라가는 카메라의 자리(기술 기준 앞 ahead, 오른쪽 right, 위 up m): 비스듬한 앞에서 얼굴을 보다가 옆을 돌아 뒤로. */
export function beastCamera(seconds: number, beasts: number): { ahead: number; right: number; up: number } {
  const s = Math.min(BEAST_SECONDS, Math.max(0, seconds));
  const turn = ramp(0.75, CAMERA_BEHIND, s);
  const angle = (0.5 + 0.12 * Math.min(1, s / 0.8)) * (1 - turn) + Math.PI * turn;
  const dist = (8 + beasts * 1.4) * (1 - turn) + 11 * turn;
  return { ahead: Math.cos(angle) * dist, right: Math.sin(angle) * dist, up: 2.0 + 2.0 * turn };
}

/** 한 판에서 신수가 나는 구간. 기술이 생기기 전(waiting)부터 잡아 두어야 첫 프레임에 배속으로 앞질러 가지 않는다. */
export class BeastFlight {
  private phase: 'off' | 'waiting' | 'flying' = 'off';
  private last = 0;
  /** 이번 프레임에 연출이 카메라가 돌기 전에 끊겼다(섞지 말고 끊어 넘길 것). */
  cutsBack = false;

  /** open: 이 판의 합동기에 열린 신수가 있는가. */
  start(open: boolean): void {
    this.phase = open ? 'waiting' : 'off';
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
      this.cutsBack = this.last < CAMERA_BEHIND;
    } else if (launched) this.phase = 'off';            // 신수 몸을 불러오지 못했다
  }

  /** 배속하지 않는다. */
  get holdsSpeed(): boolean { return this.phase !== 'off'; }
  /** 화면을 눌러 건너뛸 수 있다. */
  get skippable(): boolean { return this.phase === 'flying'; }
}
