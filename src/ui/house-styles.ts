import { bindAria, bindText, tr } from '../i18n';
import { HOUSE_SKINS, type HouseSkin } from '../options';
import { HousePreview } from '../render/house-preview';
import { bakedProp, preloadHomes } from '../render/prop-assets';
import type { HouseGoals } from '../sim/house-styles';
import './codex.css';
import './house-styles.css';

const skins = Object.keys(HOUSE_SKINS) as HouseSkin[];
const position = (skin: HouseSkin) => (skins.indexOf(skin) * 100 / (skins.length - 1)) + '%';

function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, cls: string) {
  const el = document.createElement(tag);
  el.className = cls;
  parent.append(el);
  return el;
}

export class HouseStyles {
  private readonly dialog: HTMLDialogElement;
  private readonly tiles: HTMLButtonElement[];
  private readonly count: HTMLElement;
  private readonly requirement: HTMLElement;
  private readonly condition: HTMLElement;
  private readonly progress: HTMLElement;
  private goals!: HouseGoals;
  private readonly name: HTMLElement;
  private readonly exhibit: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly apply: HTMLButtonElement;
  private equipped: HouseSkin = 'original';
  private selected: HouseSkin = 'original';
  private preview?: HousePreview | null;
  private ready = false;

  constructor(parent: HTMLElement, dismiss: (skin?: HouseSkin) => void) {
    this.dialog = add(parent, 'dialog', 'codex house-styles');
    bindAria(this.dialog, 'House style');
    const close = (skin?: HouseSkin) => {
      this.dialog.close();
      dismiss(skin);
    };
    this.dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
    const head = add(this.dialog, 'div', 'codex-head');
    bindText(add(head, 'strong', 'codex-title'), 'House style');
    this.count = add(head, 'span', 'codex-count');
    const x = add(head, 'button', 'codex-close');
    x.textContent = '×';
    bindAria(x, 'Close');
    x.onclick = () => close();

    const body = add(this.dialog, 'div', 'codex-body');
    const grid = add(add(body, 'div', 'house-page'), 'div', 'house-tiles');
    this.tiles = skins.map((skin, index) => {
      const tile = add(grid, 'button', 'house-tile');
      tile.style.setProperty('--pos', position(skin));
      tile.onclick = () => void this.select(skin);
      tile.onkeydown = e => {
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: 3, ArrowUp: -3 }[e.key];
        if (!step) return;
        e.preventDefault();
        const next = (index + step + skins.length) % skins.length;
        this.tiles[next]!.focus();
        void this.select(skins[next]!);
      };
      return tile;
    });

    const detail = add(body, 'div', 'house-detail');
    this.name = add(detail, 'strong', 'house-name');
    this.name.setAttribute('aria-live', 'polite');
    this.exhibit = add(detail, 'div', 'house-exhibit');
    this.canvas = add(this.exhibit, 'canvas', 'house-model');
    add(this.exhibit, 'div', 'house-still');
    for (const dir of [-1, 1]) {
      const turn = add(this.exhibit, 'button', 'house-turn');
      turn.textContent = dir < 0 ? '↶' : '↷';
      bindAria(turn, dir < 0 ? 'Rotate left' : 'Rotate right');
      turn.onclick = () => this.preview?.rotate(dir * Math.PI / 4);
    }
    let lastX = 0;
    this.canvas.onpointerdown = e => {
      if (!e.isPrimary) return;
      this.canvas.setPointerCapture(e.pointerId);
      lastX = e.clientX;
    };
    this.canvas.onpointermove = e => {
      if (!this.canvas.hasPointerCapture(e.pointerId)) return;
      this.preview?.rotate((e.clientX - lastX) * Math.PI * 2 / this.canvas.clientWidth);
      lastX = e.clientX;
    };
    this.requirement = add(detail, 'div', 'house-requirement');
    this.requirement.setAttribute('aria-live', 'polite');
    this.condition = add(this.requirement, 'span', 'house-condition');
    this.progress = add(this.requirement, 'strong', 'house-progress');
    this.apply = add(detail, 'button', 'house-apply');
    this.apply.onclick = () => {
      if (!this.ready) void this.select(this.selected);
      else if (this.goals[this.selected].unlocked) close(this.selected);
    };
  }

  get isOpen(): boolean { return this.dialog.open; }

  open(equipped: HouseSkin, goals: HouseGoals): void {
    this.goals = goals;
    this.equipped = equipped;
    this.count.textContent = skins.filter(skin => goals[skin].unlocked).length + ' / ' + skins.length;
    this.tiles.forEach((tile, i) => {
      const skin = skins[i]!;
      const goal = goals[skin];
      const name = tr(HOUSE_SKINS[skin]);
      tile.title = goal.unlocked ? name : name + ' · ' + tr(goal.label, goal.target);
      tile.setAttribute('aria-label', tile.title);
      tile.classList.toggle('locked', !goal.unlocked);
      tile.setAttribute('aria-current', String(skin === equipped));
    });
    this.dialog.showModal();
    this.tiles[skins.indexOf(equipped)]!.focus();
    void this.select(equipped);
  }

  private async select(skin: HouseSkin): Promise<void> {
    this.selected = skin;
    this.tiles.forEach((tile, i) => tile.setAttribute('aria-pressed', String(skins[i] === skin)));
    this.name.textContent = tr(HOUSE_SKINS[skin]);
    const goal = this.goals[skin];
    this.requirement.hidden = goal.unlocked;
    this.apply.hidden = !goal.unlocked;
    if (!goal.unlocked) {
      this.condition.textContent = tr(goal.label, goal.target);
      this.progress.textContent = goal.target > 1 ? goal.value + ' / ' + goal.target : '';
      this.requirement.style.setProperty('--filled', (goal.value / goal.target * 100) + '%');
      this.requirement.classList.toggle('measured', goal.target > 1);
    }
    this.exhibit.style.setProperty('--pos', position(skin));
    this.exhibit.classList.remove('interactive');
    this.ready = false;
    this.apply.disabled = true;
    this.apply.textContent = tr('Loading…');
    if (skin !== 'original') await preloadHomes();
    if (!this.isOpen || this.selected !== skin) return;

    // 추가 WebGL 컨텍스트를 만들 수 없는 기기에서는 같은 집의 정지 그림을 쓴다.
    if (this.preview === undefined) {
      try { this.preview = new HousePreview(this.canvas); }
      catch { this.preview = null; }
    }
    this.ready = this.preview?.show(skin) ?? (skin === 'original' || !!bakedProp('wall_' + skin));
    this.exhibit.classList.toggle('interactive', !!this.preview && this.ready);
    this.apply.hidden = this.ready && !goal.unlocked;
    this.apply.disabled = this.ready && (!goal.unlocked || skin === this.equipped);
    this.apply.textContent = tr(!this.ready ? 'Try again' : this.apply.disabled ? 'Equipped' : 'Apply style');
  }
}
