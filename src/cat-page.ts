// 고양이만 골라 보는 페이지(cat.html). 실제 게임을 임시 진행으로 돌리고 장면을 골라 준다.
import './ui/ink.css';
import './ui/battle.css';
import './cat-page.css';
import { Game, type CatScene } from './game';
import { preloadAssets } from './render/assets';
import { preloadProps } from './render/prop-assets';
import { preloadCat } from './render/yard-cat';
import { temporaryStorage } from './save/save';

const scenes: Record<CatScene, string> = { wake: '뼈에서 불러오기', attack: '고양이로 공격' };
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = byId('status'), form = byId<HTMLFormElement>('cats'), pace = byId<HTMLSelectElement>('pace');
const isScene = (v: string | null): v is CatScene => !!v && Object.hasOwn(scenes, v);

async function open(): Promise<void> {
  void preloadCat().catch(() => {});
  const [assets] = await Promise.all([preloadAssets(), preloadProps()]);
  await Promise.race([assets.background, new Promise(resolve => setTimeout(resolve, 8000))]);
  const game = new Game(byId('game') as unknown as HTMLCanvasElement, byId('ui'), temporaryStorage(), { touch: matchMedia('(pointer: coarse)').matches, shot: false, fullTest: true });
  await game.rehearse();

  const asked = new URLSearchParams(location.search).get('scene');
  const buttons = Object.entries(scenes).map(([id, name]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = name;
    b.onclick = () => { play(id as CatScene); b.blur(); };
    byId('scenes').append(b);
    return { id, b };
  });
  const play = (scene: CatScene): void => {
    for (const { id, b } of buttons) b.setAttribute('aria-pressed', String(id === scene));
    game.showCat(scene);
    game.catPace = Number(pace.value);
  };
  // 고르고 나면 초점을 놓아 Space가 다시 공격이 되게 한다
  pace.onchange = () => { pace.blur(); game.catPace = Number(pace.value); };
  form.onsubmit = e => e.preventDefault();

  play(isScene(asked) ? asked : 'wake');
  game.start();
  status.textContent = '';
  form.hidden = false;
}

open().catch(error => { console.error(error); status.textContent = '고양이를 불러오지 못했어요. 새로고침해 주세요.'; });
