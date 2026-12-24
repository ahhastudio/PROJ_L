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

/** 동시에 날아간 공격은 마지막 한 발이 끝날 때까지 한 묶음으로 보여 준다. */
export class YardTally {
  value: { kills: number; gold: number } | null = null;
  private idle = 0;

  add(kills: number, gold: number): void {
    if (!kills && !gold) return;
    const total = this.value ??= { kills: 0, gold: 0 };
    total.kills += kills;
    total.gold += gold;
    this.idle = 0;
  }

  tick(dt: number, flying: boolean): void {
    if (!this.value) return;
    this.idle = flying ? 0 : this.idle + dt;
    if (this.idle >= 2) this.reset();
  }

  reset(): void {
    this.value = null;
    this.idle = 0;
  }
}

/** 짧게 눌러 쏜 공격이 동시에 날 수 있는 수. 손으로 연타해서는 닿기 어려운, 과부하를 막는 한도다. */
export const MAX_TAPS = 40;

/** 날고 있는 공격 수. taps: 마당에서 짧게 눌러 쏜 것, others: 연속공격·자동 발사·덜 모은 합동기. */
export function shotsInAir(flying: readonly { run: { fromYard?: boolean; launch: { auto?: boolean } } }[]): { taps: number; others: number } {
  const taps = flying.filter(({ run }) => run.fromYard && !run.launch.auto).length;
  return { taps, others: flying.length - taps };
}
