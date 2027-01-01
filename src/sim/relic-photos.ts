// 유물마다 한 장씩 있는 옛 사진. 유물을 얻은 뒤, 그 유물이 있던 곳에서 고양이가 직접 줍는다.
import { catBarred } from './cat-dash';
import { relicOwned } from './relics';
import type { GameData, Progress, RelicDef } from './types';

/** 고양이가 이 안에 들어오면 줍는다(m) */
export const PHOTO_NEAR = 8;

export const hasPhoto = (r: RelicDef, p: Progress): boolean => !!p.photos?.includes(r.id);
/** 유물은 얻었고 사진은 아직 그 자리에 있다. */
export const photoWaiting = (r: RelicDef, p: Progress): boolean => !hasPhoto(r, p) && relicOwned(r, p);

/** 사진이 떨어져 있는 자리(sim 좌표). 상자는 바로 옆, 볼거리와 성은 고양이가 갈 수 있는 집 쪽 앞. */
export function photoSpot({ source }: RelicDef, data: GameData): { wx: number; wy: number } {
  const mark = source.kind === 'landmark' && data.landmarks.find(l => l.id === source.id);
  if (mark) {
    const b = mark.bearingDeg * Math.PI / 180, s = Math.sin(b), c = Math.cos(b);
    return { wx: (mark.r - 7) * s + 5 * c, wy: (mark.r - 7) * c - 5 * s };
  }
  const w = source.kind === 'wonder' && data.wonders.find(x => x.id === source.id);
  const { x, y } = w || { x: 0, y: -data.zones.humanCastleAt }, far = Math.hypot(x, y);
  let d = far;
  while (d > 60 && catBarred(x * d / far, y * d / far, data)) d -= 5;
  d -= 15;
  return { wx: x * d / far, wy: y * d / far };
}

/** 고양이가 선 자리에서 줍는 사진들. 주운 것은 바로 진행에 적는다. */
export function pickPhotos(p: Progress, data: GameData, wx: number, wy: number): RelicDef[] {
  const found = data.relics.filter(r => {
    const at = photoSpot(r, data);
    return Math.hypot(at.wx - wx, at.wy - wy) <= PHOTO_NEAR && photoWaiting(r, p);
  });
  if (found.length) (p.photos ??= []).push(...found.map(r => r.id));
  return found;
}
