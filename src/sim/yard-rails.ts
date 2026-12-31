// 마당 울타리 25칸(24칸과 앞길의 문)의 힘. 마물은 제 앞의 칸부터 부수고, 무너진 칸으로만 집에 들어온다.
// 한동안 아무도 건드리지 않으면 다시 선다.

/** 칸의 가운데 방위. 앞의 24개는 구운 울타리와 같은 차례이고 마지막은 앞길의 문이다. */
export const RAILS: readonly number[] = [.27, .56, .77, .99, 1.28, 1.56, 1.78, 1.99, 2.28, 2.57, 2.78, 3.0, 3.29, 3.57, 3.79, 4.0, 4.29, 4.58, 4.79, 5.01, 5.29, 5.58, 5.8, 6.01, 0];

/** 두 방위의 차이(-π..π) */
export function bearingOff(a: number, b: number): number {
  // 마당의 모든 마물이 한 걸음에 여러 번 부른다: 삼각함수 없이 한 바퀴 안으로 접는다
  let d = a - b;
  if (d <= Math.PI && d >= -Math.PI) return d;
  d %= 2 * Math.PI;
  return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d;
}

/** 그 방위를 막는 칸 */
export function railAt(bearing: number): number {
  let best = 0;
  for (let i = 1; i < RAILS.length; i++) if (Math.abs(bearingOff(RAILS[i], bearing)) < Math.abs(bearingOff(RAILS[best], bearing))) best = i;
  return best;
}

export class YardRails {
  strength = 1;
  private readonly hurt = RAILS.map(() => 0);
  private readonly calm = RAILS.map(() => 0);
  private readonly fallen = RAILS.map(() => false);

  down(i: number): boolean { return this.fallen[i]; }
  life(i: number): number { return this.fallen[i] ? 0 : 1 - Math.min(1, this.hurt[i] / this.strength); }
  /** 모든 칸의 평균 0..1 */
  get whole(): number { return RAILS.reduce((n, _, i) => n + this.life(i), 0) / RAILS.length; }

  /** 가까운(두 칸 안) 무너진 칸. 없으면 -1 */
  gapNear(bearing: number): number {
    let best = -1, near = .62;
    for (let k = 0; k < RAILS.length; k++) {
      const off = Math.abs(bearingOff(RAILS[k], bearing));
      if (this.fallen[k] && off < near) { best = k; near = off; }
    }
    return best;
  }

  /** 누가 때리거나 지나는 칸은 고치지 못한다 */
  busy(i: number): void { this.calm[i] = 0; }

  /** 때린다. 이번에 무너졌으면 true */
  hit(i: number, hurt: number): boolean {
    this.calm[i] = 0;
    if (this.fallen[i] || (this.hurt[i] += hurt) < this.strength) return false;
    return this.fallen[i] = true;
  }

  /** wait초만큼 조용하면 고치기 시작하고, 무너진 칸은 그 두 배 뒤에 선다 */
  mend(dt: number, wait: number): void {
    for (let i = 0; i < RAILS.length; i++) {
      if ((this.calm[i] += dt) < wait) continue;
      if (!this.fallen[i]) this.hurt[i] = Math.max(0, this.hurt[i] - this.strength / 15 * dt);
      else if (this.calm[i] > wait * 2) { this.fallen[i] = false; this.hurt[i] = this.strength * .5; }
    }
  }
}
