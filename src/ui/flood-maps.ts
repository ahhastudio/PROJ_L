import { CELL, FLOOD_MAPS, FloodGrid, HALF, SIDE, WIDTH } from '../sim/flood';
import { Rng } from '../sim/rng';
import type { GameData, RaidMapDef } from '../sim/types';
import { MAP_NAMES } from './raid-map-names';
import './flood-maps.css';

const regions = [
  { theme: 'default', label: 'North', ko: '북쪽', accent: '#92e5a0', land: '#b6d66f', wall: '#194a48', canopy: ['#317459', '#429762', '#62b564'] },
  { theme: 'autumn', label: 'East', ko: '동쪽', accent: '#ff9965', land: '#f7cc79', wall: '#793b32', canopy: ['#d7552e', '#f57a2b', '#ffab38'] },
  { theme: 'snow', label: 'West', ko: '서쪽', accent: '#8fdbff', land: '#dbf7fc', wall: '#395581', canopy: ['#6688b4', '#79abd4', '#aacdeb'] },
  { theme: 'kingdom', label: 'Kingdom', ko: '왕국', accent: '#d2b0ff', land: '#edc996', wall: '#43374f', canopy: ['#77657a', '#928195', '#ae96a3'] },
] as const;

// 실제 이동 격자를 전투 카메라와 같은 방향으로 그린다. 선택 전에는 유닛이나 3D 장면을 만들지 않는다.
function thumbnail(map: RaidMapDef, yard: number, region: typeof regions[number]) {
  const g = new FloodGrid(map, 0, false, yard);
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 260;
  const ctx = canvas.getContext('2d')!;
  const rng = new Rng(34);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.fillStyle = region.wall;
  ctx.fillRect(-160, -130, 320, 260);
  ctx.save();
  ctx.rotate(g.side * Math.PI / 2);
  ctx.translate(0, g.depth / 2);
  ctx.fillStyle = region.land;
  ctx.fillRect(-HALF, -g.depth, WIDTH, g.depth);
  for (let i = 0; i < g.hp.length; i++) {
    const x = g.x(i), y = -g.d(i);
    const surface = g.surface[i];
    if (surface || g.hp[i]) {
      ctx.fillStyle = surface === 1 ? '#229bb5' : surface === 2 ? '#b66636' : surface === 3 ? '#84c9e4' : region.wall;
      ctx.fillRect(x - 1, y - 1, CELL, CELL);
    } else if (rng.next() < .07) {
      ctx.fillStyle = rng.next() < .5 ? '#ffffff48' : '#704f3518';
      ctx.fillRect(x, y, 3, 2);
    }
  }
  // 나무와 성벽은 같은 칸을 사용한다. 외곽도 채워서 좁은 길과 다리가 읽히게 한다.
  for (let y = -g.depth; y <= 0; y += 4) {
    for (let x = -160; x < 160; x += 4) {
      const i = g.index(x, -y);
      if (i >= 0 && (!g.hp[i] || g.surface[i] || i < SIDE)) continue;
      const castle = map.theme === 'kingdom';
      const px = x + (castle ? 0 : rng.range(-2, 2));
      const py = y + (castle ? 0 : rng.range(-2, 2));
      ctx.fillStyle = region.wall;
      ctx.fillRect(px - 1, py - 1, 6, 6);
      ctx.fillStyle = region.canopy[rng.int(0, 2)];
      ctx.fillRect(px, py, castle ? 3 : 4, castle ? 3 : 4);
    }
  }
  // 빨간 화살표는 진입 방향, 집은 방어 지점.
  ctx.translate(0, -g.depth + 22);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#391b2b';
  ctx.fillStyle = '#ff503e';
  const arrow = new Path2D('M-8 -13H8V0H17L0 18 -17 0H-8Z');
  ctx.stroke(arrow);
  ctx.fill(arrow);
  ctx.restore();
  ctx.translate(-g.side * (g.depth / 2 - 21), g.side ? 0 : g.depth / 2 - 18);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#271c31';
  ctx.fillStyle = '#fff2b2';
  ctx.fillRect(-13,-6,26,19);
  ctx.strokeRect(-13,-6,26,19);
  const roof = new Path2D('M-18 -3L0 -19 18 -3Z');
  ctx.fillStyle = '#ff972d';
  ctx.fill(roof);
  ctx.stroke(roof);
  ctx.fillStyle = '#513342';
  ctx.fillRect(-4,3,8,10);
  return { canvas, depth: g.depth };
}

export function showFloodMaps(parent: HTMLElement, data: GameData, count: number): void {
  const ko = navigator.language.startsWith('ko');
  const url = new URL(location.href);
  const root = document.createElement('main');
  root.className = 'flood-maps';
  root.lang = ko ? 'ko' : 'en';
  document.title = 'Lazy Hero · Raid Maps';
  root.innerHTML = `<div class="fm-board">
    <header><div><b>RAID DEBUG</b><h1>${ko ? '습격 맵 선택' : 'Choose a battlefield'}</h1></div>
      <div class="fm-settings">
        <fieldset>
          <legend>${ko ? '영웅과 포탑' : 'Heroes & towers'}</legend>
          <label><input type="radio" name="upgrades" value="base"><span>${ko ? '기본' : 'Standard'}</span></label>
          <label><input type="radio" name="upgrades" value="max"><span>★ ${ko ? '풀 강화' : 'Max upgrades'}</span></label>
        </fieldset>
        <strong>${count.toLocaleString(root.lang)} ${ko ? '마리' : 'incoming'}</strong>
      </div>
    </header>
    <div class="fm-regions"></div>
  </div>`;
  const list = root.querySelector('.fm-regions')!;
  for (const region of regions) {
    const section = document.createElement('section');
    section.style.setProperty('--region', region.accent);
    const title = document.createElement('h2');
    title.textContent = ko ? region.ko : region.label;
    section.append(title);
    for (const id of FLOOD_MAPS) {
      const map = data.raidMaps.find(m => m.id === id)!;
      if (map.theme !== region.theme) continue;
      const { canvas, depth } = thumbnail(map, data.balance.yardRadius, region);
      if (!title.children.length) {
        const distance = document.createElement('small');
        distance.textContent = depth + ' m';
        title.append(distance);
      }
      const link = document.createElement('a');
      link.dataset.map = id;
      const name = document.createElement('span');
      name.textContent = MAP_NAMES[id];
      link.append(canvas, name);
      section.append(link);
    }
    list.append(section);
  }
  const setLinks = () => {
    const target = new URL(url);
    for (const link of list.querySelectorAll<HTMLAnchorElement>('a')) {
      target.searchParams.set('map', link.dataset.map!);
      link.href = target.href;
    }
  };
  for (const input of root.querySelectorAll<HTMLInputElement>('input')) {
    const max = input.value === 'max';
    input.checked = max === (url.searchParams.get('max') === '1');
    input.addEventListener('change', () => {
      if (max) url.searchParams.set('max', '1');
      else url.searchParams.delete('max');
      history.replaceState(history.state, '', url);
      setLinks();
    });
  }
  setLinks();
  parent.replaceChildren(root);
}
