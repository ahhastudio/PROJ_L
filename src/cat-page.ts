// 고양이만 골라 보는 페이지(cat.html). 실제 게임을 임시 진행으로 돌리고 장면을 골라 준다.
import './ui/ink.css';
import './ui/battle.css';
import './cat-page.css';
import { Game, type CatScene } from './game';
import { preloadAssets } from './render/assets';
import { preloadProps } from './render/prop-assets';
import { preloadCat } from './render/yard-cat';
import { temporaryStorage } from './save/save';
import { CAT_IDS, isCatSkin, type CatSkin } from './sim/cat-skins';
import type { ClassId } from './sim/types';

const scenes: Record<CatScene, string> = {
  giant: '거인 고양이 추격', house: '집고양이 추격', wiggle: '짧은 공격에 씰룩', wake: '뼈에서 깨우기', gift: '대검 선물',
};
const heroes = { sword: '검사', archer: '궁수', mage: '마법사' };
const skins: Record<CatSkin, string> = {
  ginger: '치즈', siamese: '샴', fold: '스코티시 폴드', american: '아메리칸 숏헤어', russianBlue: '러시안 블루',
  britishGolden: '브리티시 골든', calico: '삼색이', tuxedo: '턱시도', snow: '흰둥이', bengal: '벵갈',
};
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = byId('status'), form = byId<HTMLFormElement>('cats'), hero = byId<HTMLSelectElement>('hero'), skin = byId<HTMLSelectElement>('skin');
const pace = byId<HTMLSelectElement>('pace'), again = byId<HTMLInputElement>('again');
const isScene = (v: string | null): v is CatScene => !!v && Object.hasOwn(scenes, v);

async function open(): Promise<void> {
  void preloadCat().catch(() => {});
  const [assets] = await Promise.all([preloadAssets(), preloadProps()]);
  await Promise.race([assets.background, new Promise(resolve => setTimeout(resolve, 8000))]);
  const game = new Game(byId('game') as unknown as HTMLCanvasElement, byId('ui'), temporaryStorage(), { touch: matchMedia('(pointer: coarse)').matches, shot: false, fullTest: true });
  await game.rehearse();

  const query = new URLSearchParams(location.search), asked = query.get('scene'), fur = query.get('skin');
  let now: CatScene = isScene(asked) ? asked : 'giant', rest = 0;
  for (const [id, name] of Object.entries(heroes)) hero.add(new Option(name, id));
  for (const id of CAT_IDS) skin.add(new Option(skins[id], id));
  hero.value = 'archer';
  skin.value = isCatSkin(fur) ? fur : 'calico';
  const buttons = Object.entries(scenes).map(([id, name]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = name;
    b.onclick = () => { play(id as CatScene); b.blur(); };
    byId('scenes').append(b);
    return { id, b };
  });
  const play = (scene: CatScene): void => {
    now = scene; rest = 0;
    for (const { id, b } of buttons) b.setAttribute('aria-pressed', String(id === scene));
    game.showCat(scene, skin.value as CatSkin, hero.value as ClassId);
    game.catPace = Number(pace.value);
  };
  // 고르고 나면 초점을 놓아 Space가 다시 공격이 되게 한다
  hero.onchange = () => { hero.blur(); play(now); };
  skin.onchange = () => { skin.blur(); play('house'); };
  pace.onchange = () => { pace.blur(); game.catPace = Number(pace.value); };
  again.onchange = () => { again.blur(); rest = 0; };
  form.onsubmit = e => e.preventDefault();
  // 반복: 마당에 돌아와 잠깐 쉬었다가 다시 튼다
  setInterval(() => {
    rest = again.checked && game.catIdle ? rest + .25 : 0;
    if (rest >= 2.5) play(now);
  }, 250);

  play(now);
  game.start();
  status.textContent = '';
  form.hidden = false;
}

open().catch(error => { console.error(error); status.textContent = '고양이를 불러오지 못했어요. 새로고침해 주세요.'; });
