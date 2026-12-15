// Shared by the combat shader mesh and the lightweight comic player (no WebGL).
export const ICE_BLADE = { hot: 0xffffff, warm: 0x48d3ff, deep: 0x2171ef, ink: 0x151942 };

export function bladePoint(u: number, v: number) {
  const x = Math.sin(u * 1.35) / Math.sin(1.35);
  const curve = (1 - Math.cos(u * 1.35)) / (1 - Math.cos(1.35));
  const chord = (1 - curve) * v;
  return [x, -0.32 * chord, 1.94 * curve + 1.67 * chord] as const;
}

/** 칼날에서 뒤로 곧게 뻗는 줄기들: [가로 자리, 시작 z, 높이, 길이, 굵기]. 두 뿔의 것이 가장 길다. */
export const STREAKS: readonly (readonly [number, number, number, number, number])[] = [
  [-0.96, 1.3, -0.03, 5.5, 0.038], [0.96, 1.3, -0.03, 6.3, 0.035],
  [-0.87, 1.1, -0.07, 3.7, 0.019], [0.82, 1, -0.09, 3.1, 0.024],
  [-0.46, 0.65, -0.12, 2.2, 0.014], [0.53, 0.72, -0.12, 2.6, 0.014],
];
