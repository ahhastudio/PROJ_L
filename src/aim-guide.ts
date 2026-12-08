// 차지 중 조준 안내선(순수 계산, three 없음 — 단위 테스트 대상).
// 지금 놓으면 실제로 나갈 탄도(방위, 수평 보정을 거친 높낮이, 발사 높이)를 그대로 그린다.
// sim의 탄도(src/sim/projectiles.ts createProjectile)와 같은 식: 아래로 쏘면 땅, 위로 쏘면 천장에서 끝난다.

export interface ShotLine {
  /** 발사 높이(m)와 수평 1m당 높이 변화 */
  h0: number;
  slope: number;
  /** 그릴 수평 길이(m): 땅·천장에 닿으면 거기까지, 아니면 maxLen */
  length: number;
  /** 땅·하늘에서 끝나는가(끝 표시용) */
  end: 'ground' | 'sky' | null;
}

export interface ShotTuning { launchHeight: number; ceiling: number; maxPitchDeg: number; }

/** firedPitch: 수평 보정을 거친 발사 높낮이(라디안, game-flow firedPitch). */
export function shotLine(firedPitch: number, shot: ShotTuning, maxLen: number, out: ShotLine): ShotLine {
  const h0 = shot.launchHeight;
  const pitch = Number.isFinite(firedPitch) ? firedPitch : 0;
  const maxPitch = (shot.maxPitchDeg * Math.PI) / 180;
  const slope = Math.tan(Math.max(-maxPitch, Math.min(maxPitch, pitch)));
  let endD = Infinity;
  let end: ShotLine['end'] = null;
  if (slope < 0) { endD = h0 / -slope; end = 'ground'; }
  else if (slope > 0) { endD = (shot.ceiling - h0) / slope; end = 'sky'; }
  out.h0 = h0;
  out.slope = slope;
  out.length = Math.max(0, Math.min(maxLen, endD));
  out.end = endD <= maxLen ? end : null;
  return out;
}

/**
 * 안내선의 투명도(0..1): 용사 몸 앞 start m까지는 0에서 차오르고, 그 뒤 길이 끝으로 갈수록 옅어진다.
 * u = 수평 거리 / 길이.
 */
export function guideAlpha(d: number, length: number, start: number, base: number): number {
  if (!(length > 0) || d < 0) return 0;
  const rise = Math.min(1, Math.max(0, d / Math.max(1e-6, start)));
  const u = Math.min(1, d / length);
  return base * rise * rise * Math.pow(1 - u, 1.6);
}

/** 안내선 길이(m): 확대할수록 멀리(조준선이 보는 거리와 함께 는다). */
export function guideLength(zoom01: number, near: number, far: number): number {
  const z = Math.min(1, Math.max(0, Number.isFinite(zoom01) ? zoom01 : 0));
  return near * Math.pow(far / near, z);
}
