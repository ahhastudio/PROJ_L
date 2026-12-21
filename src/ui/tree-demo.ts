// 스킬트리 화면 데모: 단색 배경 위에 대표 진행(일부 구매, 일부 구매 가능, 일부 잠김)으로 트리를 연다.
// &stage=start로 첫 구매 전 집 주변을 확인한다.
// 주소에 &tab=stats면 영웅 상태표를, &pick=<노드 id>면 그 노드를 고른 화면을 연다.
import { GAME_DATA } from '../sim/data';
import { newProgress } from '../sim/progress';
import { coinUrl } from './coin-art';
import { TreeScreen } from './tree';

export function mountTreeDemo(parent: HTMLElement = document.body): TreeScreen {
  parent.style.setProperty('--coin', `url(${coinUrl()})`);
  parent.style.background = '#334';
  const q = new URLSearchParams(location.search);
  const progress = newProgress();
  progress.gold = 900;
  if (q.get('stage') !== 'start') Object.assign(progress.levels, {
    sword_root: 10, sword_edge: 3, sword_keep: 1, sword_master: 1, sword_wide: 1,
    common_charge: 2, common_gold: 1, common_flight: 1, archer_unlock: 1, mage_unlock: 1,
    archer_power: 4, archer_keep: 2, mage_power: 2, priest_unlock: 1, priest_pray: 1,
  });
  const tree = new TreeScreen({
    parent, data: GAME_DATA, progress,
    onBuy: (id) => console.log('buy', id),
    onClose: () => tree.open(),   // 데모에서는 닫아도 다시 연다
  });
  tree.open();
  const pick = q.get('pick');
  if (pick) tree.focus(pick);
  else if (q.get('tab') === 'stats') parent.querySelectorAll<HTMLButtonElement>('.tree-tab')[1]?.click();
  return tree;
}
