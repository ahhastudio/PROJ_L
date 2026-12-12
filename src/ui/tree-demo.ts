// 스킬트리 화면 데모: 단색 배경 위에 대표 진행(일부 구매, 일부 구매 가능, 일부 잠김)으로 트리를 연다.
import { GAME_DATA } from '../sim/data';
import { newProgress } from '../sim/progress';
import { coinUrl } from './coin-art';
import { TreeScreen } from './tree';

export function mountTreeDemo(parent: HTMLElement = document.body): TreeScreen {
  parent.style.setProperty('--coin', `url(${coinUrl()})`);
  parent.style.background = '#334';
  const progress = newProgress();
  progress.gold = 900;
  Object.assign(progress.levels, {
    sword_root: 10, sword_edge: 3, sword_heavy: 2, sword_sharp: 1, sword_wide: 1,
    common_charge: 2, common_gold: 1, common_flight: 1, archer_unlock: 1, mage_unlock: 1,
  });
  const tree = new TreeScreen({
    parent, data: GAME_DATA, progress,
    onBuy: (id) => console.log('buy', id),
    onClose: () => tree.open(),   // 데모에서는 닫아도 다시 연다
  });
  tree.open();
  return tree;
}
