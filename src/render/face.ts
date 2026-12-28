// 용사의 표정(순수 계산): 얼굴 그림(tools/bake-faces.py)의 칸을 고른다.

/** 얼굴 그림의 칸 순서(왼쪽부터). */
export const FACES = ['sleepy', 'blink', 'sleep', 'fierce', 'yawn', 'hurt'] as const;
export type Face = typeof FACES[number];

const FIERCE_AT = 0.6;
const BLINK_EVERY = 3.7;
const BLINK_SECONDS = 0.14;
const YAWN_EVERY = 13;
const YAWN_SECONDS = 1.7;

/** 표정과 어깨가 같은 하품을 따라가도록 0부터 1까지의 진행도를 공유한다. */
export function yawnPhase(clock: number): number {
  return Math.max(0, (clock % YAWN_EVERY - (YAWN_EVERY - YAWN_SECONDS)) / YAWN_SECONDS);
}

/** charge: 차지 비율, shot: 지금 하는 한 번 동작, clock: 흐른 시간(초, 배우마다 어긋나게). */
export function faceOf(s: { charge: number; shot: string | null; resting: boolean; clock: number }): Face {
  if (s.shot === 'hit' || s.shot === 'death') return 'hurt';
  if (s.shot === 'attack' || s.charge >= FIERCE_AT) return 'fierce';
  if (s.resting) return 'sleep';
  if (yawnPhase(s.clock) > 0) return 'yawn';
  return s.clock % BLINK_EVERY > BLINK_EVERY - BLINK_SECONDS ? 'blink' : 'sleepy';
}
