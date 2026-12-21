import { GAME_DATA } from '../../src/sim/data';
import type { GameData } from '../../src/sim/types';

/**
 * 완충 보너스(fullChargeBonus)를 1로 끈 데이터. chargeRatio 1을 "딱 power만큼"으로 두고
 * 손으로 계산한 위력·피해·처치 수를 검사하는 메커니즘 테스트용.
 */
export const NO_BONUS_DATA: GameData = { ...GAME_DATA, balance: { ...GAME_DATA.balance, fullChargeBonus: 1 } };
export const NO_BONUS_B = NO_BONUS_DATA.balance;
