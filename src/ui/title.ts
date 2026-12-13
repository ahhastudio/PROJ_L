// 메인 화면의 글자: 제목과 팻말에 얹힌 메뉴(그림은 title/art.webp).
import './title.css';
import { TitleStrike, type StrikeSound } from './title-strike';
import artUrl from './title/art.webp';
import logoUrl from './title/logo.webp';
import { OPTION_RANGE, type Options } from '../options';

export interface TitleMenuOptions {
  parent: HTMLElement;
  hasSave: boolean;
  options: Options;
  /** 게임으로 들어간다. fresh면 저장을 지우고 새로. */
  onPlay: (fresh: boolean) => void;
  onOptions: (o: Options) => void;
  onTap?: () => void;
  onStrike?: (key: StrikeSound) => void;
}

interface Item { label: string; act: () => void; }

export class TitleMenu {
  private readonly root = document.createElement('div');
  private readonly art = document.createElement('div');
  private strike: TitleStrike | null = null;
  private readonly sign = document.createElement('div');
  private back: (() => void) | null = null;
  private busy = false;

  constructor(private readonly o: TitleMenuOptions) {
    this.root.className = 'title-ui';
    const logo = document.createElement('img');
    logo.className = 'title-logo';
    logo.src = logoUrl;
    logo.alt = 'Lazy Hero';
    this.sign.className = 'title-sign';
    const art = this.art, white = document.createElement('div');
    art.className = 'title-art';
    art.style.backgroundImage = `url('${artUrl}')`;
    for (let i = 0; i < 3; i++) {
      const z = document.createElement('i');
      z.textContent = 'z';
      z.style.animationDelay = `${i * 1.1}s`;
      art.append(z);
    }
    const breeze = document.createElement('div');
    breeze.className = 'title-breeze';
    breeze.setAttribute('aria-hidden', 'true');
    for (const [left, delay, duration] of [[32, 0, 8], [43, -4, 10], [61, -1, 9], [80, -6, 11], [96, -3, 8]]) {
      const leaf = document.createElement('span');
      leaf.style.left = left + '%';
      leaf.style.animationDuration = duration + 's';
      leaf.style.animationDelay = delay + 's';
      breeze.append(leaf);
    }
    art.append(breeze, this.sign);
    white.className = 'title-white';
    this.root.append(art, logo, white);
    o.parent.append(this.root);
    o.parent.classList.add('in-title');
    window.addEventListener('keydown', this.onKey);
    this.main();
  }

  private main(): void {
    const { hasSave } = this.o;
    this.back = null;
    this.show([
      ...(hasSave ? [{ label: 'Continue', act: () => this.play(false) }] : []),
      { label: 'New Game', act: () => (hasSave ? this.confirm() : this.play(true)) },
      { label: 'Options', act: () => this.options() },
      { label: 'Quit', act: () => this.quit() },
    ]);
  }

  private confirm(): void {
    this.back = () => this.main();
    const note = document.createElement('div');
    note.className = 'title-plank title-note';
    note.textContent = 'Erase your save?';
    this.show([{ label: 'No', act: () => this.main() }, { label: 'Yes', act: () => this.play(true) }], [note]);
  }

  private options(): void {
    this.back = () => this.main();
    const names: Record<keyof Options, string> = { mouse: 'Mouse Speed', shake: 'Screen Shake', volume: 'Sound Effects' };
    const rows = (['volume', 'mouse', 'shake'] as const).map((k) => {
      const row = document.createElement('label'), bar = document.createElement('input'), [lo, hi] = OPTION_RANGE[k];
      row.className = 'title-plank title-slider';
      const value = document.createElement('b');
      const refresh = () => { value.textContent = Math.round(this.o.options[k] * 100) + '%'; };
      refresh();
      bar.setAttribute('aria-label', names[k]);
      row.append(names[k], value, bar);
      bar.type = 'range';
      bar.min = String(lo); bar.max = String(hi); bar.step = '0.05'; bar.value = String(this.o.options[k]);
      bar.addEventListener('input', () => { this.o.options[k] = Number(bar.value); refresh(); this.o.onOptions(this.o.options); });
      return row;
    });
    const full = (): void => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {}); };
    this.show([...(document.fullscreenEnabled ? [{ label: 'Fullscreen', act: full }] : []), { label: 'Back', act: () => this.main() }], rows);
  }

  private play(fresh: boolean): void {
    if (this.busy) return;
    this.busy = true;
    this.strike = new TitleStrike(this.art, fresh);
    this.root.classList.add('leaving');
    this.o.onPlay(fresh);
  }

  /** 창을 닫는다. 브라우저가 막으면 불을 끄고, 아무 곳이나 누르면 돌아온다. */
  private quit(): void {
    window.close();
    const dark = document.createElement('div');
    dark.className = 'title-dark';
    dark.textContent = 'Zzz…';
    this.root.append(dark);
    this.busy = true;
    const wake = (): void => {
      dark.remove();
      this.busy = false;
      window.removeEventListener('keydown', wake);
    };
    dark.addEventListener('click', wake);
    setTimeout(() => window.addEventListener('keydown', wake), 0);
  }

  private show(items: readonly Item[], before: readonly HTMLElement[] = []): void {
    const buttons = items.map((it) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'title-plank';
      b.textContent = it.label;
      b.addEventListener('click', () => { if (!this.busy) { this.o.onTap?.(); it.act(); } });
      b.addEventListener('pointerenter', () => b.focus());
      return b;
    });
    this.sign.replaceChildren(...before, ...buttons);
    this.sign.querySelector<HTMLElement>('input, button')?.focus();
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (this.busy) return;
    if (e.code === 'Escape') { this.back?.(); return; }
    const step = e.code === 'ArrowDown' || e.code === 'KeyS' ? 1 : e.code === 'ArrowUp' || e.code === 'KeyW' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = [...this.sign.querySelectorAll<HTMLElement>('button, input')];
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[(at < 0 ? (step > 0 ? 0 : all.length - 1) : at + step + all.length) % all.length]?.focus();
  };

  /** 폭발이 화면을 덮은 프레임에 게임으로 넘긴다. */
  leaveFrame(before: number, now: number): boolean {
    const white = this.strike!.frame(before, now, this.o.options.shake, this.o.onStrike);
    this.flash(white);
    return white >= 1;
  }

  /** 화면을 하얗게(0..1). */
  private flash(k: number): void { (this.root.querySelector('.title-white') as HTMLElement).style.opacity = String(Math.min(1, k)); }

  /** 메뉴를 걷는다. 하얀 화면은 스르르 사라진다. */
  remove(): void {
    window.removeEventListener('keydown', this.onKey);
    this.o.parent.classList.remove('in-title');
    (document.activeElement as HTMLElement | null)?.blur();
    this.flash(1);
    this.root.replaceChildren(this.root.querySelector('.title-white')!);
    this.root.classList.add('gone');
    requestAnimationFrame(() => { this.root.style.opacity = '0'; });
    setTimeout(() => this.root.remove(), 600);
  }
}
