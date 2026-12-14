// 연속공격(순수 계산): 날아가던 기술을 작은 창으로 보내는 때와, 그 창의 자리.

/** 창이 줄어드는 시간, 끝나고 닫히는 시간(초). */
export const SHRINK_SECONDS = 0.4;
export const SHUT_SECONDS = 0.25;

/** 움직이거나 쏘기를 누르면 열린다. 쏘기 전부터 누르고 있던 이동은 한 번 떼야 친다. */
export class StowGate {
  private still = false;

  reset(): void { this.still = false; }

  update(s: { firePressed: boolean; moveX: number; moveY: number }): boolean {
    const moving = s.moveX !== 0 || s.moveY !== 0;
    const go = s.firePressed || (moving && this.still);
    if (!moving) this.still = true;
    return go;
  }
}

export interface Rect { x: number; y: number; w: number; h: number; }

/** slot번째 작은 창의 자리(px, 왼쪽 위 기준). small: 0(화면 가득) ~ 1(작은 창), shut: 0 ~ 1(다 닫힘). */
export function insetRect(slot: number, small: number, shut: number, W: number, H: number): Rect {
  const top = H * 0.2, gap = 12;
  const h = Math.min(W * 0.26 * 9 / 16, (H * 0.7) / 3 - gap), w = h * 16 / 9;
  const k = small * small * (3 - 2 * small), open = Math.max(0, 1 - shut);
  // 오른쪽 끝 둥근 단추 줄(약 60px) 왼쪽에 놓는다
  const x = (W - w - 74) * k, y = (top + slot * (h + gap)) * k, rw = W + (w - W) * k, rh = H + (h - H) * k;
  return { x: x + rw * (1 - open) / 2, y: y + rh * (1 - open) / 2, w: rw * open, h: rh * open };
}
