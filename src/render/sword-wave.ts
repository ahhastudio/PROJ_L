// 수평 검기와 비행 잔상의 공통 색.
export const ICE_BLADE = { hot: 0xffffff, warm: 0x48d3ff, deep: 0x2171ef, ink: 0x151942 };

export function bladePoint(u: number, v: number) {
  const x = Math.sin(u * 1.35) / Math.sin(1.35);
  const curve = (1 - Math.cos(u * 1.35)) / (1 - Math.cos(1.35));
  const chord = (1 - curve) * v;
  return [x, -0.46 * chord, 2.15 * curve + 2.05 * chord] as const;
}

/** 칼날에서 뒤로 곧게 뻗는 줄기들: [가로 자리, 시작 z, 높이, 길이, 굵기]. 두 뿔의 것이 가장 길다. */
export const STREAKS: readonly (readonly [number, number, number, number, number])[] = [
  [-.95, 1.58, -.03, 7.6, .044], [.95, 1.58, -.03, 7.9, .044],
  [-.81, 1.12, -.07, 6.1, .035], [.83, 1.2, -.09, 5.7, .042],
  [-.64, .96, -.12, 4.7, .021], [.56, .82, -.12, 4.2, .028],
  [-.32, .78, -.15, 3.2, .019], [.25, .76, -.15, 2.7, .016],
];
