// glb 용사의 차지 자세(순수 계산, three 없음 — 단위 테스트 대상).
// 반복 클립(대기 → 차지)의 섞는 비율과, 클립만으로는 가만히 있는 팔·허리·무기 뼈에 더하는 회전을 차지 비율로 정한다.
// 회전은 배우 기준 축(+x 왼쪽, +y 위, +z 앞)과 각(라디안)이다. 차지가 오를수록 커지고, 높은 차지에서 떨림이 더해진다.
import type { ClassId } from '../sim/types';

export type Axis = 'x' | 'y' | 'z';

/** 뼈 하나를 배우 기준 축 axis로 angle(라디안, 만충 때)만큼 더 돌린다. */
export interface BoneTurn { bone: string; axis: Axis; angle: number; }

/**
 * 직업별 차지 자세(만충 기준). 부모 뼈가 먼저 오게 적는다(자식은 부모가 돈 뒤의 자세에 더한다).
 * 배우 기준: x축 음의 회전 = 팔을 앞·위로 든다, 허리 x축 양 = 앞으로 숙임, y축 음 = 왼어깨가 앞으로.
 */
export const CHARGE_TURNS: Readonly<Record<ClassId, readonly BoneTurn[]>> = {
  // 검사: 낮은 겨눔에서 검을 머리 위·뒤로 치켜든다(허리는 살짝 젖힌다). 팔꿈치를 접어 칼끝이 어깨 뒤로 넘어가
  // 숄더뷰에서 조준선(화면 가운데)을 가리지 않는다
  sword: [
    { bone: 'spine_03', axis: 'x', angle: -0.18 },
    { bone: 'upperarm_r', axis: 'x', angle: -2.3 },
    { bone: 'lowerarm_r', axis: 'x', angle: -0.4 },
    { bone: 'hand_r', axis: 'x', angle: 0.9 },     // 칼이 등 뒤로 처지지 않고 머리 위로 선다
    { bone: 'upperarm_l', axis: 'x', angle: -0.6 },
  ],
  // 궁수: 왼어깨를 과녁으로 틀고 활 팔을 곧게 뻗으며, 오른손(시위)을 귀 옆까지 끌어당긴다
  archer: [
    { bone: 'spine_03', axis: 'y', angle: -0.45 },
    { bone: 'upperarm_l', axis: 'x', angle: -0.35 },
    { bone: 'upperarm_r', axis: 'y', angle: -0.9 },
    { bone: 'lowerarm_r', axis: 'y', angle: 1.4 },
    // 활을 세운다(클립은 권총 겨눔이라 쥔 활이 눕는다)
    { bone: 'hand_l', axis: 'z', angle: 1.5 },
  ],
  // 마법사: 지팡이를 들어 올리고 앞으로 기울인다(몸도 앞으로)
  mage: [
    { bone: 'spine_03', axis: 'x', angle: 0.16 },
    { bone: 'upperarm_r', axis: 'x', angle: -1.0 },
    // 팔을 든 만큼 손목을 되돌리고 조금 더: 지팡이 끝이 뒤로 넘어가지 않고 앞으로 기운다
    { bone: 'hand_r', axis: 'x', angle: 1.35 },
  ],
  // 성직자: 성물(왼손)을 머리 위로 높이 든다
  priest: [
    { bone: 'spine_03', axis: 'x', angle: -0.12 },
    { bone: 'upperarm_l', axis: 'x', angle: -2.3 },
    { bone: 'lowerarm_l', axis: 'x', angle: -0.3 },
    // 팔을 든 만큼 손목을 되돌려 홀이 거꾸로 서지 않고 곧게 위로
    { bone: 'hand_l', axis: 'x', angle: 2.6 },
  ],
};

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

/** 지금 차지 ratio에서 뼈마다 더할 각(라디안). time: 떨림 위상(초). out은 CHARGE_TURNS[cls]와 같은 순서. */
export function boneAngles(cls: ClassId, ratio: number, time: number, out: number[]): number[] {
  const turns = CHARGE_TURNS[cls];
  const k = poseAmount(ratio);
  const amp = trembleAmp(ratio);
  out.length = turns.length;
  for (let i = 0; i < turns.length; i++) {
    const shake = amp > 0 ? Math.sin(time * (37 + i * 8) + i * 1.7) * amp : 0;
    out[i] = turns[i].angle * k + shake;
  }
  return out;
}
