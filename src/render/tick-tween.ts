/**
 * 무리 그림이 계산 박자 사이를 어디까지 이어 그릴지(0 = 직전 박자, 1 = 최신 박자).
 * 계산의 FixedStepper.alpha를 받으면 그대로 따라가서 박자가 바뀌는 순간에도 끊기지 않는다.
 * 몫이 되감겼는데 새 박자가 없으면 계산이 멈춘 것(습격 끝)이라 최신 박자에 머문다.
 */
export class TickTween {
  private value = 1;
  private phase = 0;
  private stalled = false;
  private ticks = 0;

  constructor(private readonly hz: number) {}

  /** fresh: 이번 프레임에 새 박자가 왔다. phase: 박자 사이에서 지난 몫(없으면 박자마다 0부터 센다). */
  frame(dt: number, fresh: boolean, phase?: number): number {
    if (fresh) {
      this.ticks++;
      this.value = 0;
      this.stalled = false;
    } else if (phase !== undefined && phase < this.phase) this.stalled = true;
    this.phase = phase ?? 0;
    // 첫 박자는 이어 그릴 앞 박자가 없으니 그 자리에 둔다
    this.value = this.stalled || this.ticks < 2 ? 1 : phase ?? Math.min(1, this.value + dt * this.hz);
    return this.value;
  }
}
