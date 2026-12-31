// 컷씬 모아보기 전용. 입력이나 실제 판의 배속·피해 판정은 바꾸지 않는다.
import { MathUtils } from 'three';
import type { FollowArc } from './render/camera';
import { FOUR_STRIKE } from './spectacle';
import { BLAST_FREEZE, NOVA_BEATS } from './union-cinema';

const smooth = MathUtils.smoothstep;
const HOLD_AT = FOUR_STRIKE.burst - .07;
const SECOND_BLAST = BLAST_FREEZE + NOVA_BEATS[4][1][0];

/** 네 줄기가 한 점이 되는 순간과 폭심의 첫 흑백 프레임을 각각 한 번 붙잡는다. */
export class ChaseTiming {
  private launchHeld = false;
  private impactHeld = false;
  private remaining = 0;
  quiet = false;

  advance(dt: number, cut: number, hit: number): number {
    if (!this.launchHeld && cut >= 0 && cut < HOLD_AT && cut + dt >= HOLD_AT) {
      this.launchHeld = true;
      this.quiet = true;
      this.remaining = .04;
      return HOLD_AT - cut;
    }
    if (!this.impactHeld && hit > 0) {
      this.impactHeld = true;
      this.remaining = .065;
    }
    const held = Math.min(dt, this.remaining);
    this.remaining -= held;
    if (this.remaining <= 0) this.quiet = false;
    return dt - held;
  }
}

/** 발사 속도 제한이 풀릴 때 가속하고 먼 배경에서는 과한 배속을 거둔다. */
export function chaseSpeed(flight: number): number {
  return 1 + .62 * smooth(flight, .15, .75) - .48 * smooth(flight, 1.1, 2.6);
}

/** 컷인이 열리면 왼쪽에서 광선 위를 넘는다. 후반에는 원래의 낮은 후방 시점으로 붙는다. */
export function spiralArc(flight: number): FollowArc {
  const turn = Math.PI * smooth(flight, .38, 1.58);
  const settle = smooth(flight, 1.34, 2.02);
  const angle = MathUtils.degToRad(35);
  return {
    weight: 1 - settle,
    distance: 1 - .16 * settle,
    back: Math.cos(angle),
    side: -Math.sin(angle) * Math.cos(turn),
    rise: Math.sin(angle) * Math.sin(turn),
    roll: MathUtils.degToRad(-11 * Math.cos(turn)),
    kick: 7 * smooth(flight, .16, .51) * (1 - smooth(flight, .51, 1.65)),
  };
}

export class ChasePreview extends ChaseTiming {
  speed = chaseSpeed;
  private readonly wash = document.createElement('div');
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  done = false;

  constructor(ui: HTMLElement) {
    super();
    this.wash.className = 'chase-out';
    ui.append(this.wash);
  }

  orbit(flight: number): FollowArc | undefined {
    return this.calm ? undefined : spiralArc(flight);
  }

  frame(hit: number): void {
    if (hit < 0) return;
    // 두 번째 폭발의 기둥과 파편을 보여 준 뒤 화면을 닫는다.
    const t = hit - SECOND_BLAST;
    this.wash.style.opacity = String(smooth(t, .43, .87));
    this.wash.style.backgroundColor = this.calm ? '#100b16' : `hsl(0 0% ${100 - 94 * smooth(t, 1, 1.48)}%)`;
    this.done = t >= 1.48;
  }
}
