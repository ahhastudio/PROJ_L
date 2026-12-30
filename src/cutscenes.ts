import { previewFilm } from './preview-film';
import unions from './data/unions.json';
import type { PreviewScene } from './game';
import type { PreviewStyle } from './ui/union-ink';
import { CLASS_ORDER, type ClassId } from './sim/types';

const names: Record<ClassId, string> = { sword: '검사', archer: '궁수', mage: '마법사', priest: '성직자' };
const stories = [
  { id: 'opening', name: '왕의 명령' },
  { id: 'hire', name: '동료 합류' },
  { id: 'guardian', name: '사방신 각성' },
] as const;
const charged = CLASS_ORDER.map(c => ({
  id: 'charge_' + c, name: c === 'priest' ? '성직자 · 현무의 축복' : names[c], cast: [c],
}));
const attacks = [...charged, ...unions.map(({ id, members }) => ({
  id, name: members.map(c => names[c as ClassId]).join(' · '),
  cast: members as ClassId[],
}))];
const sieges = [
  { id: 'siege', name: '결계 붕괴 — 신수 없이 4인' },
  { id: 'siege_weak', name: '버틴 결계 — 힘이 모자란 4인' },
] as const;
const rebuffs = [
  { id: 'rebuff_sword', name: '막힌 결계 — 검사', cast: ['sword'] },
  { id: 'rebuff_archer', name: '막힌 결계 — 궁수', cast: ['archer'] },
  { id: 'rebuff_mage', name: '막힌 결계 — 마법사', cast: ['mage'] },
] as const;
const landmarks = [
  { id: 'tree_bee', name: '세계수 — 여왕벌과 엘프의 답례', cast: ['archer'] },
  { id: 'dwarf_fire', name: '설원 — 드워프의 모닥불', cast: ['mage'] },
  { id: 'knights', name: '인간 성 — 왕국 기사단 출정', cast: ['sword'] },
] as const;
const solo = (id: string): readonly ClassId[] | undefined => [...rebuffs, ...landmarks].find(r => r.id === id)?.cast;
const dragons = [
  { id: 'dragon_hunt', name: '용 사냥 — 날아오는 용을 4인 합동기로' },
  { id: 'dragon_fire', name: '용의 불길 — 끝내 놓치면 집이 탄다' },
] as const;
const skies = [
  { id: 'sky_four', name: '하늘로 쏘기 — 4인 합동기' },
  { id: 'sky_solo', name: '하늘로 쏘기 — 검사 혼자' },
] as const;
const comparison = [
  { id: 'four_flyby', name: '4인 합동기 · 정면 돌진', compare: 'four_compare', filmOnly: true },
  { id: 'four_compare', name: '위 · 기존 연출 / 아래 · 정면 돌진', compare: 'four_flyby', filmOnly: true },
  { id: 'four_base', name: '4인 합동기 · 기존 연출', compare: 'four_chase' },
  { id: 'four_chase', name: '4인 합동기 · 나선 추적', compare: 'four_base' },
] as const;
const playlist = [...stories, ...attacks, ...sieges, ...rebuffs.map(({ id, name }) => ({ id, name })), ...dragons, ...landmarks.map(({ id, name }) => ({ id, name })), ...skies, { id: 'ending', name: '마왕의 최후' } as const];
const scenes = [...playlist, ...comparison];
const byId = (id: string) => document.getElementById(id)!;
/** 신수 레벨: 1..5(주소에 없으면 5). */
const GUARDIAN_MAX = 5;
const query = new URLSearchParams(location.search);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let playback = query.get('play') === 'live' || (reduced && query.get('play') !== 'video') ? 'live' : 'video';
let guardians = Math.min(GUARDIAN_MAX, Math.max(1, Math.round(Number(query.get('guardians')) || GUARDIAN_MAX)));
let style: PreviewStyle = query.get('ink') === '0' || query.get('fx') === 'off' ? 'off' : 'action';
function settings() {
  const url = new URLSearchParams();
  if (playback === 'live' || reduced) url.set('play', playback);
  if (guardians < GUARDIAN_MAX) url.set('guardians', String(guardians));
  if (style !== 'action') url.set('fx', style);
  return url;
}
function link(id: string, lead?: string) {
  const url = settings();
  url.set('scene', id);
  if (lead) url.set('lead', lead);
  return '?' + url;
}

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
  for (const s of sieges) poster(s.id, s.name, s.id, 'sieges');
  for (const s of rebuffs) poster(s.id, s.name, s.id, 'rebuffs');
  for (const s of dragons) poster(s.id, s.name, s.id, 'dragons');
  for (const s of landmarks) poster(s.id, s.name, s.id, 'dragons');
  for (const s of skies) poster(s.id, s.name, s.id, 'skies');
  const level = byId('guardian-level') as HTMLSelectElement, links: (() => void)[] = [];
  const ink = byId('attack-style') as HTMLSelectElement;
  const format = byId('playback') as HTMLSelectElement;
  format.value = playback;
  ink.value = style;
  level.value = String(guardians);
  for (const s of comparison) links.push(() => byId(s.id).setAttribute('href', link(s.id)));
  const refresh = () => {
    guardians = Number(level.value);
    style = ink.value as PreviewStyle;
    playback = format.value;
    for (const f of links) f();
  };
  level.onchange = ink.onchange = format.onchange = refresh;
  window.addEventListener('pageshow', refresh);
  for (const size of [1, 2, 3, 4]) {
    const choices = attacks.filter(a => a.cast.length === size);
    const title = size === 1 ? '풀차징' : size + '인 합동기';
    const { box, a } = poster(choices[0].id, title, 'team-' + size, 'teams');
    if (choices.length === 1) {
      const label = document.createElement('span');
      label.textContent = choices[0].name;
      box.append(label);
      links.push(() => { a.href = link(choices[0].id); });
      continue;
    }
    const select = document.createElement('select');
    select.setAttribute('aria-label', title + ' 조합');
    // 3인은 누가 앞장서느냐에 따라 마무리가 다르다
    for (const option of choices) for (const lead of size === 3 ? option.cast : [undefined]) {
      select.add(new Option(lead ? option.name + ' — ' + names[lead] + ' 마무리' : option.name, option.id + (lead ? ' ' + lead : '')));
    }
    const sync = () => {
      const [id, lead] = select.value.split(' ');
      a.href = link(id, lead);
      a.setAttribute('aria-label', title + ' 재생 · ' + select.selectedOptions[0].text);
    };
    select.onchange = sync;
    links.push(sync);
    sync();
    box.append(select);
  }
  refresh();
}

async function theater(index: number, lead: string | null) {
  const scene = scenes[index];
  const front = 'cast' in scene ? scene.cast.find(c => c === lead) : undefined;
  const curtain = byId('curtain'), controls = curtain.querySelector('nav')!;
  const next = 'compare' in scene ? comparison.find(s => s.id === scene.compare)! : playlist[(index + 1) % playlist.length];
  const title = 'cast' in scene ? (scene.cast.length === 1 ? '풀차징' : scene.cast.length + '인 합동기') + ' · ' + scene.name + (front && scene.cast.length === 3 ? ' — ' + names[front] + ' 마무리' : '') : scene.name;
  byId('library').remove();
  byId('theater').hidden = false;
  byId('scene-name').textContent = title;
  document.title = title + ' · Slay From Home';
  for (const back of document.querySelectorAll('#leave, #curtain nav a:first-child')) {
    back.setAttribute('href', './cutscenes.html?' + settings());
  }
  byId('again').setAttribute('href', link(scene.id, front));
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
    if (scene.id === 'opening') {
      // 만화는 게임 월드나 3D 에셋을 불러오지 않는다.
      const { playOpening } = await import('./comic-preview');
      playOpening(ui, finish);
    } else {
      if ('filmOnly' in scene) {
        await previewFilm(scene.id, title, () => finish(), () => finish('영상을 재생할 수 없어요'));
        return;
      }
      if ('compare' in scene && playback === 'video') {
        try {
          await previewFilm(scene.id, title, () => finish());
          return;
        } catch (error) {
          console.warn('영상 대신 실시간 3D로 재생합니다.', error);
          document.querySelector('#theater video')?.remove();
          byId('again').onclick = null;
          byId('status').textContent = '실시간 3D 불러오는 중';
        }
      }
      const { playBattle } = await import('./battle-preview');
      const kind = 'cast' in scene || 'compare' in scene ? 'attack' : scene.id as PreviewScene;
      const cast = 'cast' in scene ? (front ? [front, ...scene.cast.filter(c => c !== front)] : scene.cast) : kind === 'hire' ? CLASS_ORDER.slice(1) : kind === 'sky_solo' ? CLASS_ORDER.slice(0, 1) : solo(kind) ?? CLASS_ORDER;
      // 두 시안의 발사 방향과 출연진을 맞춘다. 신수와 코믹 효과는 일반 합동기에서만 선택한다.
      const compare = 'compare' in scene;
      await playBattle(kind, [...cast], byId('game') as HTMLCanvasElement, ui, finish,
        compare ? 0 : guardians, compare ? 'off' : style, scene.id === 'four_chase');
    }
    curtain.hidden = true;
  } catch (error) {
    console.error(error);
    finish('장면을 불러오지 못했어요');
  }
}

const id = query.get('scene');
const selected = scenes.findIndex(s => s.id === id);
if (selected < 0) library();
else void theater(selected, query.get('lead'));
