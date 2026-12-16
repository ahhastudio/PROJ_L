import classes from '../data/classes.json';
import type { ClassId } from '../sim/types';
import { ATTACK_SECONDS, PREP_SECONDS, STRIKE_AT, windupProgress, windupTime } from '../render/hero-pose';

export type Mode = 'full' | 'tap' | 'auto';

export function clip(cls: ClassId, mode: Mode) {
  const lead = cls === 'sword' ? 1.5 : .24;
  const auto = mode === 'auto';
  const start = lead + (auto ? PREP_SECONDS[cls] : mode === 'full' ? classes.common.chargeTime + .15 : 0);
  const offset = auto ? windupTime(cls, 1) : 0;
  const strike = start + (auto ? 0 : STRIKE_AT);
  const duration = start + ATTACK_SECONDS - offset + .42;
  function sample(t: number) {
    const time = t - start;
    const windup = auto && time < 0 ? windupProgress(cls, -time) : 0;
    const charge = auto ? Math.min(1, windup * 1.6)
      : mode === 'tap' ? 0 : Math.min(1, Math.max(0, (t - lead) / classes.common.chargeTime));
    const level = time < 0 ? charge : mode === 'tap' ? 0 : Math.exp(-7*time);
    const attack = time < 0 || time + offset >= ATTACK_SECONDS ? null : time + offset;
    const phase = t < lead ? (cls === 'sword' ? '걷기' : '대기') : t < strike - .06 ? (t < start ? auto ? '준비' : '차지' : '예비 동작')
      : t < strike + .06 ? '발사' : attack === null ? '대기' : '복귀';
    return { level, windup, attack, phase, time };
  }
  return { cls, mode, lead, start, strike, duration, sample };
}
export type Clip = ReturnType<typeof clip>;
