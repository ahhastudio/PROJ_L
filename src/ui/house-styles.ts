import { bindAria, bindText, tr } from '../i18n';
import { CAT_IDS, CAT_SKINS, isCatSkin, type CatSkin, type CatCollection } from '../sim/cat-skins';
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
  private readonly catBar: HTMLElement;
  private readonly catTiles: HTMLButtonElement[];
  private readonly catCount: HTMLElement;
  private readonly hint: HTMLElement;
  private cats?: CatCollection;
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
  private selected: HouseSkin | CatSkin = 'original';
  private preview?: HousePreview | null;
  private ready = false;

  constructor(parent: HTMLElement, dismiss: (skin?: HouseSkin, cat?: CatSkin) => void) {
    this.dialog = add(parent, 'dialog', 'codex house-styles');
    bindAria(this.dialog, 'House style');
    const close = (skin?: HouseSkin, cat?: CatSkin) => {
      this.preview?.stop();
      this.dialog.close();
      dismiss(skin, cat);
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

    this.dialog.style.setProperty('--cat-count', String(CAT_IDS.length));
    this.catBar = add(this.dialog, 'section', 'cat-bar');
    const label = add(this.catBar, 'div', 'cat-label');
    bindText(add(label, 'strong', 'cat-title'), 'Cat styles');
    this.catCount = add(label, 'span', 'codex-count');
    const tray = add(this.catBar, 'div', 'cat-tray');
    this.catTiles = CAT_IDS.map((id, i) => {
      const tile = add(tray, 'button', 'house-tile cat-tile');
      tile.style.setProperty('--pos', i * 100 / (CAT_IDS.length - 1) + '%');
      tile.onclick = () => void this.select(id);
      tile.onkeydown = e => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const next = (i + (e.key === 'ArrowRight' ? 1 : -1) + CAT_IDS.length) % CAT_IDS.length;
        this.catTiles[next].focus();
        void this.select(CAT_IDS[next]);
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
    this.hint = add(detail, 'button', 'cat-pet');
    bindText(this.hint, 'Pet the cat');
    this.hint.onclick = () => this.pet();
    let lastX = 0, travel = 0;
    this.canvas.onpointerdown = e => {
      if (!e.isPrimary) return;
      this.canvas.setPointerCapture(e.pointerId);
      lastX = e.clientX;
      travel = 0;
    };
    this.canvas.onpointerup = e => {
      if (e.isPrimary && this.canvas.hasPointerCapture(e.pointerId) && travel < 6) this.pet();
    };
    this.canvas.onpointermove = e => {
      if (!this.canvas.hasPointerCapture(e.pointerId)) return;
      travel += Math.abs(e.clientX - lastX);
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
      else if (isCatSkin(this.selected)) {
        if (this.cats?.goals.find(g => g.id === this.selected)?.unlocked) close(undefined, this.selected);
      } else if (this.goals[this.selected].unlocked) close(this.selected);
    };
  }

  get isOpen(): boolean { return this.dialog.open; }

  private pet(): void {
    if (!this.ready || !isCatSkin(this.selected)) return;
    this.preview?.pet();
    const hearts = add(this.exhibit, 'span', 'cat-hearts');
    hearts.textContent = '♥';
    hearts.setAttribute('aria-hidden', 'true');
    setTimeout(() => hearts.remove(), 1050);
  }

  open(equipped: HouseSkin, goals: HouseGoals, cats?: CatCollection): void {
    this.cats = cats;
    this.catBar.hidden = !cats;
    this.dialog.classList.toggle('has-cat', !!cats);
    if (cats) {
      this.catCount.textContent = cats.goals.filter(g => g.unlocked).length + ' / ' + cats.goals.length;
      cats.goals.forEach(({ id, target, unlocked }, i) => {
        const tile = this.catTiles[i];
        tile.title = tr(CAT_SKINS[id]) + (unlocked ? '' : ' · ' + (target === 1 ? tr('Finish one shot with your cat') : tr('Finish {0} shots with your cat', target)));
        tile.setAttribute('aria-label', tile.title);
        tile.classList.toggle('locked', !unlocked);
        tile.setAttribute('aria-current', String(id === cats.equipped));
      });
    }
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

  private async select(skin: HouseSkin | CatSkin): Promise<void> {
    this.preview?.stop();
    this.exhibit.querySelectorAll('.cat-hearts').forEach(el => el.remove());
    const cat = isCatSkin(skin);
    this.hint.hidden = !cat;
    this.exhibit.classList.toggle('cat-exhibit', cat);
    this.catTiles.forEach((tile, i) => tile.setAttribute('aria-pressed', String(CAT_IDS[i] === skin)));
    this.selected = skin;
    this.tiles.forEach((tile, i) => tile.setAttribute('aria-pressed', String(skins[i] === skin)));
    this.name.textContent = tr(cat ? CAT_SKINS[skin] : HOUSE_SKINS[skin]);
    const goal = cat ? {
      ...this.cats!.goals[CAT_IDS.indexOf(skin)],
      label: 'Finish {0} shots with your cat',
      value: this.cats!.runs,
    } : this.goals[skin];
    this.requirement.hidden = goal.unlocked;
    this.apply.hidden = !goal.unlocked;
    if (!goal.unlocked) {
      this.condition.textContent = cat && goal.target === 1 ? tr('Finish one shot with your cat') : tr(goal.label, goal.target);
      this.progress.textContent = goal.target > 1 ? goal.value + ' / ' + goal.target : '';
      this.requirement.style.setProperty('--filled', (goal.value / goal.target * 100) + '%');
      this.requirement.classList.toggle('measured', goal.target > 1);
    }
    this.exhibit.style.setProperty('--pos', cat ? CAT_IDS.indexOf(skin) * 100 / (CAT_IDS.length - 1) + '%' : position(skin));
    this.exhibit.classList.remove('interactive');
    this.ready = false;
    this.apply.disabled = true;
    this.apply.textContent = tr('Loading…');
    if (!cat && skin !== 'original') await preloadHomes();
    if (!this.isOpen || this.selected !== skin) return;

    // 추가 WebGL 컨텍스트를 만들 수 없는 기기에서는 같은 집의 정지 그림을 쓴다.
    if (this.preview === undefined) {
      try { this.preview = new HousePreview(this.canvas); }
      catch { this.preview = null; }
    }
    if (cat) {
      if (this.preview) {
        try { await this.preview.prepareCat(); }
        catch { /* 정지 그림으로도 선택할 수 있다. */ }
      }
      if (!this.isOpen || this.selected !== skin) return;
      const interactive = this.preview?.showCat(skin) ?? false;
      this.hint.hidden = !interactive;
      this.exhibit.classList.toggle('interactive', interactive);
      this.ready = true;
    } else {
      this.ready = this.preview?.show(skin) ?? (skin === 'original' || !!bakedProp('wall_' + skin));
      this.exhibit.classList.toggle('interactive', !!this.preview && this.ready);
    }
    this.apply.hidden = this.ready && !goal.unlocked;
    this.apply.disabled = this.ready && (!goal.unlocked || skin === (cat ? this.cats?.equipped : this.equipped));
    this.apply.textContent = tr(!this.ready ? 'Try again' : this.apply.disabled ? 'Equipped' : 'Apply style');
  }
}
