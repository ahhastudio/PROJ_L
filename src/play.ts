// 장면을 골라 바로 해 보는 미리보기(play.html). tools/play-file.mjs가 더블클릭으로 열리는 한 파일로 묶는다.
// 실제 게임을 그대로 돌리고, 저장은 이번에 연 동안만 기억한다.
import { newCat } from './sim/cat-skins';
import './ui/ink.css';
import './ui/journal.css';
import './ui/battle.css';
import { Game } from './game';
import { preloadAssets } from './render/assets';
import { preloadProps } from './render/prop-assets';
import { preloadCat } from './render/yard-cat';
import { saveProgress, temporaryStorage } from './save/save';
import { GAME_DATA } from './sim/data';
import { peacefulAt } from './sim/field';
import { newProgress, raidInterval } from './sim/progress';
import type { Population } from './sim/population';
import type { YardSiege } from './sim/yard-siege';
import type { YardVisitors } from './sim/yard-visitors';
import type { PartyStats, Progress } from './sim/types';

interface Inside {
  siege: YardSiege; visitors: YardVisitors; population: Population; stats: PartyStats;
  progress: Progress; resumed: boolean;
}
interface Scene { name: string; about: string; tip: string; levels?: Record<string, number>; ready?: (p: Progress) => void; /** 고양이가 되어 세계수 밑에서 시작한다 */ stroll?: boolean; /** 울타리가 뚫리고 오래 방치된 채로 시작한다 */ idle?: boolean; best?: number; roads?: number[]; raidIn?: number; top?: boolean; /** 길의 깊이(m). 차례로 돌려 쓴다 */ reach?: number[]; /** 탑뷰에서도 멈추지 않는다 */ run?: boolean; /** 이만큼(초) 미리 흘려 두어 마물이 이미 집 앞에 와 있다 */ warm?: number }

const PARTY = { sword_root: 5, sword_edge: 3, archer_unlock: 1, archer_power: 3, mage_unlock: 1, mage_power: 3, priest_unlock: 1, house_wall: 5, house_fence: 5 };
/** 서로 붙지 않게 열 수 있는 길 모두. 인간 왕국 쪽은 길이 나지 않는다 */
const AROUND = Array.from({ length: 15 }, (_, i) => Math.atan2(Math.sin(i * Math.PI / 7.5), Math.cos(i * Math.PI / 7.5))).filter((b) => !peacefulAt(b, GAME_DATA));
const SCENES: Record<string, Scene> = {
  first: { name: '첫 차징 공격', about: '새 게임. 끝까지 모아 쏘면 화난 무리가 그 길로 몰려옵니다.', tip: '오른쪽 단추를 꾹 눌러 끝까지 모았다가 떼세요 · 왼쪽 단추는 기본 공격' },
  place: { name: '포탑과 영웅 배치', about: '탑뷰에서 아래 줄의 영웅과 포탑을 끌어다 놓습니다.', tip: '아래 칸을 마당으로 끌어다 놓기 · 오른쪽 단추로 끌거나 Q·E로 돌리기 · 휠을 굴리면 뒤에서 보기',
    levels: { ...PARTY, item_pillow: 1, item_clock: 1, item_fan: 1, item_sofa: 1, item_sprinkler: 1 }, best: 900, roads: [0], top: true },
  raid: { name: '빅레이드', about: '세 길이 열려 있고, 25초 뒤 고블린이 12시에 닿으면 시작합니다.', tip: '왼쪽 위 시계의 고블린이 12시에 닿으면 빅레이드 · 휠을 굴리면 탑뷰',
    levels: { ...PARTY, item_pillow: 3, item_fan: 3 }, best: 900, roads: [-1.1, 1.1, 0], raidIn: 25 },
  late: { name: '후반 빅레이드', about: '열 수 있는 길이 모두 열린 상태입니다. 멀리서 모여들다가 25초 뒤 사방에서 한꺼번에 덮칩니다.', tip: '위에서 보는 중 · 휠을 굴리면 뒤에서 보기 · 남쪽은 인간 왕국이라 오지 않습니다',
    levels: { ...PARTY, sword_root: 10, sword_edge: 8, archer_power: 8, mage_power: 8, house_wall2: 5, house_spikes: 5, item_pillow: 5, item_clock: 5, item_fan: 5, item_sprinkler: 3 }, best: 4200, roads: AROUND, reach: [900, 1600, 2600, 4200], raidIn: 27, top: true, run: true, warm: 60 },
  dance: { name: '춤추는 마당', about: '울타리가 뚫린 채로 한참 내버려 둔 집입니다. 공격하면 바로 그치고, 집이 무너지면 모두 돌아갑니다.', tip: '가만히 두면 춤추고, 공격하면 그칩니다.',
    levels: { sword_root: 3, house_wall: 10 }, best: 900, roads: [-1.1, 1.1, 0], warm: 150, top: true, run: true, idle: true },
  tree: { name: '고양이로 세계수 산책', about: '고양이가 되어 세계수 밑에서 시작합니다. 땅과 나무를 가까이에서 볼 수 있습니다.', tip: 'W로 걸어가면 납작한 버섯 셋을 차례로 뛰어오릅니다. 맨 위에서 가만히 두면 잠듭니다.',
    levels: PARTY, best: 3200, stroll: true, ready: (p) => { p.cat = newCat(); p.wondersDone.push('bones'); } },
  full: { name: '처음부터 하기', about: '타이틀 화면부터 평소처럼 플레이합니다.', tip: '' },
};

const menu = document.getElementById('play')!, bar = document.getElementById('play-bar')!;

async function play(id: string): Promise<void> {
  const scene = SCENES[id];
  menu.classList.add('busy');
  menu.querySelector('p')!.textContent = '불러오는 중입니다. 10~20초쯤 걸릴 수 있어요.';
  await new Promise((r) => setTimeout(r, 50));
  const kv = temporaryStorage(), p = newProgress();
  if (scene.levels) {
    Object.assign(p, { levels: { ...scene.levels }, bestDistance: scene.best, runs: 6, gold: 500, raidSeen: true, unionSeen: true, sealSeen: true });
    if (scene.raidIn) p.raidElapsed = raidInterval(p.raidsCleared, GAME_DATA) - scene.raidIn;
    scene.ready?.(p);
    saveProgress(kv, p);
  }
  void preloadCat().catch(() => {});
  const [assets] = await Promise.all([preloadAssets(), preloadProps()]);
  await assets.background;
  const game = new Game(document.getElementById('game') as HTMLCanvasElement, document.getElementById('ui')!, kv, { touch: false, shot: false, title: id === 'full' });
  const inside = game as unknown as Inside;
  if (scene.roads) inside.siege.roads.splice(0, 9, ...scene.roads.map((bearing, i) => ({ bearing, reach: scene.reach?.[i % scene.reach.length] ?? 190, waveIn: 0 })));
  if (scene.warm) {
    const { siege, visitors, population, stats } = inside, sturdy = { ...stats, house: { ...stats.house, hp: 1e9 } };
    for (let i = 0; i < scene.warm * 10; i++) {
      population.step(.1, false);
      visitors.step(.1, 0, GAME_DATA.balance.yardRadius - 1, 0, false, false);
      siege.step(.1, visitors, sturdy, { cleaning: false, held: false, dragon: false, miner: false });
    }
    (siege as unknown as { bitten: number }).bitten = 0;
    if (scene.idle) (game as unknown as { ignored: number }).ignored = 99;
  }
  await game.rehearse();
  game.start();
  // 휠을 굴려 올라간다: 시점만 바꾸면 게임이 커서를 풀지 않는다
  if (scene.top) setTimeout(() => { for (let i = 0; i < 6; i++) document.getElementById('game')!.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true })); }, 400);
  if (scene.stroll) setTimeout(() => {
    // 계단 왼편의 버섯을 마주 보고 선다
    const w = GAME_DATA.wonders.find((o) => o.id === 'tree')!, far = Math.hypot(w.x, w.y), ux = w.x / far, uy = w.y / far;
    const at = (right: number, home: number): { x: number; y: number } => ({ x: w.x - ux * home + uy * right, y: w.y - uy * home - ux * right });
    const from = at(-25, 343), to = at(-110, 314), g = game as unknown as { yardCat: { settle(x: number, y: number): void }; aim: number; viewBearing: number };
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit5', key: '5', bubbles: true }));
    g.yardCat.settle(from.x, from.y);
    g.aim = g.viewBearing = Math.atan2(to.x - from.x, to.y - from.y);
  }, 400);
  if (scene.run) setInterval(() => { inside.resumed = true; }, 300);
  window.__game = game;
  menu.hidden = true;
  if (scene.tip) { bar.hidden = false; bar.querySelector('span')!.textContent = scene.tip; }
}

bar.querySelector('button')!.addEventListener('click', () => { location.hash = ''; location.reload(); });
const list = menu.querySelector('.list')!;
for (const [id, s] of Object.entries(SCENES)) {
  const b = document.createElement('button');
  b.type = 'button';
  b.append(Object.assign(document.createElement('b'), { textContent: s.name }), s.about);
  b.addEventListener('click', () => { void play(id); });
  list.append(b);
}
// #raid처럼 적으면 고르지 않고 바로 연다
const asked = location.hash.slice(1);
if (asked in SCENES) void play(asked);
