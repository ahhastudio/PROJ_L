// 직업의 화면 이름(DOM·CSS 없이 쓸 수 있게 따로 둔다).
import type { ClassId } from '../sim/types';

export const CLASS_LABEL: Record<ClassId, string> = { sword: '검사', archer: '궁수', mage: '마법사', priest: '성직자' };
