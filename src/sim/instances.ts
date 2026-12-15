import { CLASS_ORDER, ITEM_ORDER, type ClassId, type ItemId } from './types';

/** 한 물건을 가장 많이 놓을 수 있는 수 */
export const MAX_COPIES = 3;

/** 물건 레벨에 따라 놓을 수 있는 개수: 1·1·2·2·3 */
export function copies(level: number): number {
  return level >= 5 ? 3 : level >= 3 ? 2 : level >= 1 ? 1 : 0;
}

/** 놓인 것의 이름. 첫 복사본은 물건 이름 그대로(예전 저장과 같다), 그다음은 `이름:번호`. */
export function instanceKey(item: ItemId, n: number): string {
  return n > 0 ? `${item}:${n}` : item;
}

export function itemOf(key: string): ItemId | null {
  const id = key.split(':')[0] as ItemId;
  return ITEM_ORDER.includes(id) ? id : null;
}

export function classOf(key: string): ClassId | null {
  return CLASS_ORDER.includes(key as ClassId) ? key as ClassId : null;
}

/** 몇 번째 복사본인가(0부터). 이름이 틀렸으면 -1. */
export function copyOf(key: string): number {
  const parts = key.split(':');
  if (parts.length === 1) return 0;
  const n = Number(parts[1]);
  return parts.length === 2 && /^\d+$/.test(parts[1]) && n < MAX_COPIES ? n : -1;
}

/** `pillow:0` → `pillow`. 모르는 이름이면 null. */
export function normalizeKey(key: string): string | null {
  if (classOf(key)) return key;
  const item = itemOf(key), n = copyOf(key);
  return item && n >= 0 ? instanceKey(item, n) : null;
}

/** 가진 물건 레벨로 놓을 수 있는 복사본 모두 */
export function ownedInstances(items: Partial<Record<ItemId, number>> | undefined): string[] {
  const out: string[] = [];
  for (const id of ITEM_ORDER) for (let n = 0; n < copies(items?.[id] ?? 0); n++) out.push(instanceKey(id, n));
  return out;
}

/** 자리를 가질 수 있는 모든 것: 영웅 넷과 물건마다 MAX_COPIES개 */
export const ALL_INSTANCES: readonly string[] = [
  ...CLASS_ORDER,
  ...ITEM_ORDER.flatMap((id) => Array.from({ length: MAX_COPIES }, (_, n) => instanceKey(id, n))),
];

/** 바라보는 방향을 정할 수 있는 것: 영웅, 선풍기, 소파 */
export function hasFacing(key: string): boolean {
  const item = itemOf(key);
  return item ? item === 'fan' || item === 'sofa' : classOf(key) !== null;
}
