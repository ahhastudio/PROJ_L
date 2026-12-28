// 신수 레벨에 따른 몸집(순수 계산): guardian-art.ts 셰이더의 성장(GROW·크기 축소)과 같은 식이다.
import type { ClassId } from './sim/types';

/** 레벨 1..5가 다 자란 정도 0..1. */
export const guardianGrowth = (level: number): number => (Math.min(5, Math.max(1, level)) - 1) * .25;
/** 다 자란 몸에 대한 전체 크기와, 앞뒤 길이의 비율. */
export function guardianSize(cls: ClassId, level: number): { size: number; length: number } {
  const g = guardianGrowth(level), size = .39 + .61 * g, short = { sword: .74, archer: .56, mage: .59, priest: .76 }[cls];
  return { size, length: size * (short + (1 - short) * g) };
}
/** 줄어드는 중심의 높이(m): 백호·현무는 떠오른 채, 나머지는 몸 가운데로 줄어든다. */
export const guardianPivot = (cls: ClassId): number => (cls === 'sword' || cls === 'priest' ? 1.4 : 0);

/** 모델에서 잰 두 눈의 높이와, 몸 가운데에서 앞으로 나온 거리(m). */
const EYES: Record<ClassId, readonly [number, number]> = { sword: [2.43, 2.81], archer: [1.62, 5.65], mage: [1.53, 3.37], priest: [1.55, 3.35] };
/** 레벨에 따라 줄어든 몸에서 두 눈의 자리(몸 배율 1 기준). */
export function guardianEyes(cls: ClassId, level: number): { up: number; ahead: number } {
  const g = guardianGrowth(level), { size, length } = guardianSize(cls, level), pivot = guardianPivot(cls);
  if (level === 1) return { up: pivot + .02*size, ahead: 1.36*size };
  if (level === 2) return { up: pivot - .07*size, ahead: 1.13*size };
  if (level === 3) return cls === 'priest'
    ? { up: pivot + .03*size, ahead: 2.27*size }
    : { up: pivot + .4*size, ahead: 1.83*size };
  let y = EYES[cls][0];
  if (cls === 'sword') y = 1.48 + (y - 1.48) * (.85 + .15 * g);
  if (cls === 'mage') y *= .8 + .2 * g;
  return { up: pivot * (1 - size) + y * size, ahead: EYES[cls][1] * length };
}

/** 네 칸 분할 화면이 맞추는 신수의 얼굴 높이(m, 몸 배율 1.5 기준). */
const GUARDIAN_EYE: Record<ClassId, number> = { sword: 3.02, archer: 1.25, mage: 1.43, priest: 3.34 };
export function guardianEye(cls: ClassId, level: number): number {
  if (level < 4) return guardianEyes(cls, level).up * 1.5;
  const growth = guardianGrowth(level), { size } = guardianSize(cls, level);
  let y = GUARDIAN_EYE[cls] / 1.5;
  if (cls === 'sword') y = 1.48 + (y - 1.48) * (.85 + .15 * growth);
  if (cls === 'mage') y *= .8 + .2 * growth;
  if (cls === 'priest') y -= Math.max(0, y - 2) * .44 * (1 - growth);
  return (guardianPivot(cls) * (1 - size) + y * size) * 1.5;
}
