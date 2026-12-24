import frames from './render/field-mobs.json';
const sheet = new URL('./render/field-mobs.png', import.meta.url).href;

const names: Record<keyof typeof frames, string> = {
  goblin: '고블린', wolf: '늑대', orc: '오크', spider: '거미',
  skeleton: '해골', golem: '골렘', demon: '악마', knight: '기사',
};
const kinds = (Object.keys(frames) as (keyof typeof frames)[]).sort((a, b) => frames[a].row - frames[b].row);
const grid = document.querySelector<HTMLElement>('#grid')!;
const art = document.querySelector<HTMLElement>('#art')!;
const play = document.querySelector<HTMLButtonElement>('#play')!;
const cells: HTMLButtonElement[] = [];
const angle = (i: number) => i * 45 + '°';
let row = 0, col = 0, timer: number | undefined;

document.querySelector<HTMLAnchorElement>('#source')!.href = sheet;
document.documentElement.style.setProperty('--sheet', `url("${sheet}")`);
function label(text: string) {
  const el = document.createElement('span');
  el.textContent = text;
  grid.append(el);
}

function select(y: number, x: number) {
  cells[row * 8 + col].removeAttribute('aria-pressed');
  row = (y + kinds.length) % kinds.length;
  col = (x + 8) % 8;
  const id = kinds[row];
  cells[row * 8 + col].setAttribute('aria-pressed', 'true');
  const { center, size } = frames[id];
  art.style.setProperty('--lift', (45 - center / size * 100) + '%');
  art.style.setProperty('--row', String(row));
  art.style.setProperty('--col', String(col));
  document.querySelector('#name')!.textContent = names[id];
  document.querySelector('#angle')!.textContent = angle(col);
  document.querySelector<HTMLAnchorElement>('#models')!.hash = id;
  history.replaceState(null, '', '#' + id + '-' + col);
}

function rotate(on: boolean) {
  window.clearInterval(timer);
  timer = on ? window.setInterval(() => select(row, col + 1), 550) : undefined;
  play.setAttribute('aria-pressed', String(on));
  play.textContent = on ? 'Ⅱ 회전 정지' : '▶ 자동 회전';
}

label('방향');
for (let x = 0; x < 8; x++) label(angle(x));
for (const [y, id] of kinds.entries()) {
  label(names[id]);
  for (let x = 0; x < 8; x++) {
    const b = document.createElement('button');
    b.className = 'sprite';
    b.style.setProperty('--row', String(y));
    b.style.setProperty('--col', String(x));
    b.setAttribute('aria-label', names[id] + ' ' + angle(x));
    b.onclick = () => { rotate(false); select(y, x); };
    grid.append(b);
    cells.push(b);
  }
}
function move(dx: number, dy = 0) {
  rotate(false);
  select(row + dy, col + dx);
}
play.onclick = () => rotate(timer === undefined);
document.querySelector('#prev')!.addEventListener('click', () => move(-1));
document.querySelector('#next')!.addEventListener('click', () => move(1));
document.addEventListener('keydown', e => {
  if (e.altKey || e.metaKey || e.ctrlKey) return;
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!step) return;
  e.preventDefault();
  move(step[0], step[1]);
  if (grid.contains(document.activeElement)) cells[row * 8 + col].focus();
});
const [kind, direction] = location.hash.slice(1).split('-');
select(Math.max(0, kinds.findIndex(id => id === kind)), /^[0-7]$/.test(direction) ? Number(direction) : 0);
