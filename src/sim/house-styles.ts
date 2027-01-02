import type { HouseSkin } from '../options';
import { ownedRelics } from './relics';
import { unlockedClasses } from './stats';
import { CLASS_ORDER, type GameData, type Progress } from './types';

function goal(label: string, value: number, target = 1) {
  return { label, value: Math.min(value, target), target, unlocked: value >= target };
}

export type HouseGoals = Record<HouseSkin, ReturnType<typeof goal>>;

/** 영구 기록만 사용한다. 예전 저장도 같은 기준으로 열리고, 집 정리로 빠진 동료도 센다. home: 처음 고른 언어의 집. 목표와 상관없이 열려 있다 */
export function houseGoals(p: Progress, data: GameData, home: HouseSkin = 'original'): HouseGoals {
  const distance = Math.floor(p.bestDistance);
  const goals = {
    original: goal('', 1),
    us: goal('Reach {0} m', distance, 200),
    de: goal('Finish your first raid', Number(p.raidSeen || p.raidsCleared > 0)),
    es: goal('Collect {0} relics', ownedRelics(p, data).length, 5),
    br: goal('Unlock all heroes', unlockedClasses(p, data).length, CLASS_ORDER.length),
    tr: goal('Win a regular raid', p.raidsCleared),
    jp: goal('Reach {0} m', distance, 4000),
    cn: goal('Defeat the dragon before it burns your house', Number(p.wondersDone.includes('dragon'))),
    kr: goal('Defeat the Demon Lord', Number(p.demonLordDefeated)),
  };
  goals[home].unlocked = true;
  return goals;
}

export function availableHouse(skin: HouseSkin, goals: HouseGoals): HouseSkin {
  return goals[skin].unlocked ? skin : 'original';
}
