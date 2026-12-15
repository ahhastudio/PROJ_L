import './ui/cinema.css';
import unions from './data/unions.json';
import { CLASS_ORDER, type ClassId } from './sim/types';

const names: Record<ClassId, string> = { sword: '검사', archer: '궁수', mage: '마법사', priest: '성직자' };
const stories = [
  { id: 'opening', name: '왕의 명령' },
  { id: 'hire', name: '동료 합류' },
  { id: 'raid', name: '마왕의 습격 명령' },
  { id: 'guardian', name: '사방신 각성' },
] as const;
const landmarks = [
  { id: 'kingdom', name: '왕의 역습' },
  { id: 'dragon', name: '잠자는 용의 코끝' },
  { id: 'tree', name: '세계수의 선물' },
  { id: 'bones', name: '거인의 기상 명령' },
] as const;
const attacks = unions.map(({ id, members }) => ({
  id, name: members.map(c => names[c as ClassId]).join(' · '),
  cast: members as ClassId[],
}));
const scenes = [...stories, ...landmarks, ...attacks, { id: 'ending', name: '마왕의 최후' } as const];
const byId = (id: string) => document.getElementById(id)!;
const link = (id: string) => '?scene=' + encodeURIComponent(id);

function poster(id: string, title: string, art: string, parent: string) {
  const box = document.createElement('article');
  const a = document.createElement('a');
  a.href = link(id);
  a.innerHTML = '<span class="still ' + art + '"><i></i></span><strong></strong>';
  a.querySelector('strong')!.textContent = title;
  box.append(a);
  byId(parent).append(box);
  return { box, a };
}

function library() {
  for (const s of stories) poster(s.id, s.name, s.id, 'stories');
  for (const s of landmarks) poster(s.id, s.name, s.id, 'landmarks');
  for (const size of [2, 3, 4]) {
    const choices = attacks.filter(a => a.cast.length === size);
    const title = size + '인 합동기';
    const { box, a } = poster(choices[0].id, title, 'team-' + size, 'teams');
    if (choices.length === 1) {
      const label = document.createElement('span');
      label.textContent = choices[0].name;
      box.append(label);
      continue;
    }
    const select = document.createElement('select');
    select.setAttribute('aria-label', title + ' 조합');
    for (const option of choices) select.add(new Option(option.name, option.id));
    const sync = () => {
      a.href = link(select.value);
      a.setAttribute('aria-label', title + ' 재생 · ' + select.selectedOptions[0].text);
    };
    select.onchange = sync;
    window.addEventListener('pageshow', sync);
    sync();
    box.append(select);
  }
}

async function theater(index: number) {
  const scene = scenes[index];
  const curtain = byId('curtain'), controls = curtain.querySelector('nav')!;
  const next = scenes[(index + 1) % scenes.length];
  const title = 'cast' in scene ? scene.cast.length + '인 합동기 · ' + scene.name : scene.name;
  byId('library').remove();
  byId('theater').hidden = false;
  byId('scene-name').textContent = title;
  document.title = title + ' · Lazy Hero';
  byId('again').setAttribute('href', link(scene.id));
  byId('next').setAttribute('href', link(next.id));
  byId('next').textContent = next.name + ' ›';
  const finish = (message = '재생 완료') => {
    byId('status').textContent = message;
    controls.hidden = false;
    curtain.hidden = false;
    byId('leave').hidden = true;
    byId('again').focus();
  };
  try {
    const ui = byId('ui');
    if (!('cast' in scene) && scene.id !== 'hire' && scene.id !== 'guardian' && scene.id !== 'ending') {
      // 만화는 게임 월드나 3D 에셋을 불러오지 않는다.
      const { playComic } = await import('./comic-preview');
      playComic(scene.id, ui, finish);
    } else {
      const { playBattle } = await import('./battle-preview');
      const kind = 'cast' in scene ? 'attack' : scene.id;
      const cast = 'cast' in scene ? scene.cast : kind === 'hire' ? CLASS_ORDER.slice(1) : CLASS_ORDER;
      await playBattle(kind, cast, byId('game') as HTMLCanvasElement, ui, finish);
    }
    curtain.hidden = true;
  } catch (error) {
    console.error(error);
    finish('장면을 불러오지 못했어요');
  }
}

const id = new URLSearchParams(location.search).get('scene');
const selected = scenes.findIndex(s => s.id === id);
if (selected < 0) library();
else void theater(selected);
