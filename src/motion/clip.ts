import { MathUtils } from 'three';
import classes from '../data/classes.json';
import type { ClassId } from '../sim/types';
import { ATTACK_SECONDS, PREP_SECONDS, STRIKE_AT, windupProgress, windupTime } from '../render/hero-pose';

export type Mode = 'full' | 'tap' | 'auto';

export function clip(cls: ClassId, mode: Mode) {
  // 네 영웅이 공유하는 Running_A 두 주기를 먼저 보여준다.
  const strideSeconds = .75;
  const lead = strideSeconds*2;
  const clipOffset = cls === 'sword' ? 0 : lead-.24;
  const auto = mode === 'auto';
  const start = lead + (auto ? PREP_SECONDS[cls] : mode === 'full' ? classes.common.chargeTime + .15 : 0);
  const offset = auto ? windupTime(cls, 1) : 0;
  const strike = start + (auto ? 0 : STRIKE_AT);
  const duration = start + ATTACK_SECONDS - offset + (cls === 'archer' ? .9 : .42);
  function walk(t: number, phase: number | null, stop: number) {
    // 대기 중 직접 공격한 경우에는 준비 동작에 한 걸음이 섞이지 않게 한다.
    const approach = phase === null && t >= lead ? 0 : 1 - MathUtils.smoothstep(t,lead,lead+stop);
    const weight = approach + MathUtils.smoothstep(t,duration-.2,duration);
    const time = (t > strike+.5 ? t-duration : t) + (phase ?? 0);
    return { time, weight, swing:weight*Math.sin(time * 2*Math.PI/strideSeconds) };
  }
  function sample(t: number) {
    const time = t - start;
    const windup = auto && time < 0 ? windupProgress(cls, -time) : 0;
    const charge = auto ? Math.min(1, windup * 1.6)
      : mode === 'tap' ? 0 : Math.min(1, Math.max(0, (t - lead) / classes.common.chargeTime));
    const level = time < 0 ? charge : mode === 'tap' ? 0 : Math.exp(-7*time);
    const attack = time < 0 || time + offset >= ATTACK_SECONDS ? null : time + offset;
    let phase = '대기';
    if (t < lead || t > duration-.1) phase = '걷기';
    else if (t >= lead && t < strike-.06) phase = t >= start ? '예비 동작' : auto ? '준비' : '차지';
    else if (Math.abs(t-strike) <= .06) phase = '발사';
    else if (attack !== null) phase = '복귀';
    return { level, windup, attack, phase, time };
  }
  return { cls, mode, lead, clipOffset, start, strike, duration, sample, walk };
}
export type Clip = ReturnType<typeof clip>;
