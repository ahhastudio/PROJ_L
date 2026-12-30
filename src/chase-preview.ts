// 컷씬 모아보기 전용. 입력이나 실제 판의 배속·피해 판정은 바꾸지 않는다.
import { MathUtils, type PerspectiveCamera } from 'three';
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
      this.remaining = .12;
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

  /** 카메라 리그가 매 프레임 다시 계산한 실시간 구도 위에서만 회전한다. */
  frame(camera: PerspectiveCamera, flight: number, hit: number): void {
    if (hit >= 0) {
      // 두 번째 폭발의 기둥과 파편을 보여 준 뒤 화면을 닫는다.
      const t = hit - SECOND_BLAST;
      this.wash.style.opacity = String(smooth(t, .43, .87));
      this.wash.style.backgroundColor = this.calm ? '#100b16' : `hsl(0 0% ${100 - 94 * smooth(t, 1, 1.48)}%)`;
      this.done = t >= 1.48;
      return;
    }
    if (flight <= 0 || this.calm) return;
    // 가려진 발사 컷이 갈라지며 뱅크를 걸고, 비행 속도가 오르면 천천히 수평으로 돌아온다.
    const bank = smooth(flight, .12, .74) * (1 - smooth(flight, .74, 2.4));
    camera.rotateZ(MathUtils.degToRad(6 * bank));
    // 가로 구도의 화각 상한에 걸린 뒤에도 짧게 시야가 열린다. 확대 반동은 길게 푼다.
    const kick = smooth(flight, .16, .51) * (1 - smooth(flight, .51, 1.65));
    if (kick > 0) {
      camera.fov += 7 * kick;
      camera.updateProjectionMatrix();
    }
  }
}
