// 판이 끝나고 마당에 돌아오면 잠깐 다 같이 자는 모습을 보여 준다(순수 계산). 무언가 하면 바로 깬다.

/** 자는 모습을 보여 주는 시간(초, 이불 걷는 시간까지). */
export const NAP_SECONDS = 3.2;

interface Wake { charging: boolean; firePressed: boolean; moveX: number; moveY: number; slots: readonly number[]; openTree: boolean; }

export class Nap {
  private left = 0;
  /** 몇 번째 낮잠인가(카메라가 번갈아 다른 자리에서 본다) */
  take = 0;

  get on(): boolean { return this.left > 0; }
  /** 시작하고 흐른 시간(초). */
  get seconds(): number { return NAP_SECONDS - this.left; }

  start(): void { this.left = NAP_SECONDS; this.take++; }
  stop(): void { this.left = 0; }

  /** 한 프레임. 아직 자고 있으면 true. 고개만 돌리는 것으로는 깨지 않는다. */
  update(dt: number, s: Wake): boolean {
    this.left = Math.max(0, this.left - dt);
    if (s.charging || s.firePressed || s.moveX !== 0 || s.moveY !== 0 || s.slots.length > 0 || s.openTree) this.left = 0;
    return this.on;
  }
}

/** 자리: [앞, 오른쪽, 위, 바라보는 높이](m). */
const TAKES = [[6.2, 2.6, 2.6, 0.7], [5.2, -3.4, 1.7, 0.8], [7.4, 0.4, 4.2, 0.4]] as const;

/** 자는 주인공 기준 카메라 자리(m). 천천히 다가간다. */
export function napCamera(take: number, seconds: number): { ahead: number; right: number; up: number; look: number } {
  const [ahead, right, up, look] = TAKES[(take - 1 + TAKES.length) % TAKES.length];
  const k = 1 - 0.14 * Math.min(1, seconds / NAP_SECONDS);
  return { ahead: ahead * k, right: right * k, up: up * k, look };
}
