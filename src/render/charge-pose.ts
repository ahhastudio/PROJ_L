// glb 용사의 차지 자세(순수 계산, three 없음 — 단위 테스트 대상).
// 반복 클립(대기 → 차지)의 섞는 비율과, 차지 자세(hero-pose.ts)로 들어간 정도·떨림을 정한다.
const clamp01 = (r: number): number => (Number.isFinite(r) ? Math.min(1, Math.max(0, r)) : 0);

/** 차지 클립의 무게(대기 클립은 1 - 이 값). 처음에 빨리 자세를 잡고 끝으로 갈수록 천천히. */
export function chargeClipWeight(ratio: number): number {
  const r = clamp01(ratio);
  return 1 - (1 - r) * (1 - r);
}

/** 뼈 회전의 몫(0..1): 차지 비율을 부드럽게(0과 1에서 기울기 0). */
export function poseAmount(ratio: number): number {
  const r = clamp01(ratio);
  return r * r * (3 - 2 * r);
}

/** 떨림 세기(라디안): 높은 차지(0.5 위)에서만, 끝으로 갈수록 세게. */
export function trembleAmp(ratio: number): number {
  const r = clamp01(ratio);
  if (r <= 0.5) return 0;
  const k = (r - 0.5) / 0.5;
  return 0.035 * k * k;
}

/**
 * 자세가 따라가는 차지(실제 시간): 오를 때는 빠르게, 내려갈 때(쏘거나 취소)는 조금 천천히 풀어
 * 공격 동작이 차지 자세에서 튀지 않고 이어진다.
 */
export function followCharge(level: number, target: number, dt: number): number {
  const d = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const t = clamp01(target);
  const rate = t > level ? 14 : 7;
  const next = level + (t - level) * (1 - Math.exp(-rate * d));
  return Math.abs(next - t) < 1e-3 ? t : next;
}
