import defaults from '../data/storyboard.json';
import type { ClassId } from '../sim/types';

export interface Pose { x: number; y: number; scale: number; angle: number }
export type Key = Pose & { at: number };
export interface Board { version: 1; tracks: Record<string, Key[]> }
export const BASE: Readonly<Pose> = { x: 0, y: 0, scale: 100, angle: 0 };
export const limits = { x: [-100,100], y: [-100,100], scale: [10,400], angle: [-180,180] } as const;
export const APPLIED = 'lazy-hero.storyboard.applied.v1';
export const DRAFT = 'lazy-hero.storyboard.draft.v1';
export const track = (scene: string, tall: boolean, layer: string) => [scene,tall?'tall':'wide',layer].join('/');
export const cutName = (cast: readonly ClassId[]) => cast.length === 4 ? 'squad' : cast.join('-');
export const subject = (cls: ClassId, beast: boolean) => (beast ? 'beast-' : 'hero-') + cls;

// at은 장면 길이의 1/1000 단위다. 첫 키 전과 마지막 키 뒤에는 가장 가까운 구도를 유지한다.
export function sample(keys: readonly Key[] | undefined, at: number): Pose {
  if (!keys?.length) return BASE;
  const i = keys.findIndex(k => k.at >= at);
  if (i <= 0) return keys[i === 0 ? 0 : keys.length-1];
  const a = keys[i-1], b = keys[i];
  const t = (at-a.at)/(b.at-a.at), w = t*t*(3-2*t);
  const mix = (v: number, end: number) => v+(end-v)*w;
  return { x: mix(a.x,b.x), y: mix(a.y,b.y), scale: mix(a.scale,b.scale), angle: mix(a.angle,b.angle) };
}

export function put(board: Board, id: string, at: number, pose: Pose) {
  const keys = board.tracks[id] ??= [];
  const k = { ...pose, at };
  const i = keys.findIndex(f => f.at >= at);
  if (i === -1) keys.push(k);
  else keys.splice(i, keys[i].at === at ? 1 : 0, k);
}

export function parseBoard(json: string): Board {
  const b = JSON.parse(json);
  if (b?.version !== 1 || !b.tracks || typeof b.tracks !== 'object' || Array.isArray(b.tracks)) throw Error('콘티 형식 오류');
  const result: Board = { version: 1, tracks: {} };
  for (const [id,keys] of Object.entries(b.tracks)) {
    if (!/^[a-z-]{1,64}\/(wide|tall)\/[a-z-]{1,32}$/.test(id) || !Array.isArray(keys) || keys.length>1001) throw Error('트랙 오류');
    let last = -1;
    for (const k of keys) {
      if (!Number.isInteger(k?.at) || k.at <= last || k.at > 1000) throw Error('시간 오류');
      for (const [prop,[min,max]] of Object.entries(limits)) {
        if (!Number.isFinite(k[prop]) || k[prop]<min || k[prop]>max) throw Error('구도 범위 오류');
      }
      last = k.at;
      (result.tracks[id] ??= []).push({at:k.at,x:k.x,y:k.y,scale:k.scale,angle:k.angle});
    }
  }
  return result;
}
export function loadBoard(key: string): Board | undefined {
  try {
    const data = localStorage.getItem(key);
    return data ? parseBoard(data) : undefined;
  } catch { return undefined; }
}
export const published = parseBoard(JSON.stringify(defaults));
export const activeBoard = loadBoard(APPLIED) ?? published;
