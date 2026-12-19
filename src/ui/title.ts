import { houseControl, languageControl } from './language';
import { tr, bindText, bindAria } from '../i18n';
// 메인 화면의 글자: 제목과 팻말에 얹힌 메뉴(그림은 title/art.webp).
import './title.css';
import artUrl from './title/art.webp';
import continueEn from './title/continue.webp';
import continueZh from './title/continue-zh-CN.webp';
import newGameEn from './title/new-game.webp';
import newGameZh from './title/new-game-zh-CN.webp';
import optionsEn from './title/options.webp';
import optionsZh from './title/options-zh-CN.webp';
import quitEn from './title/quit.webp';
import quitZh from './title/quit-zh-CN.webp';
import { gameLogo } from './game-logo';
import { OPTION_RANGE, SLIDERS, SLIDER_NAMES, type Options } from '../options';

export interface TitleMenuOptions {
  parent: HTMLElement;
  hasSave: boolean;
  options: Options;
  /** 게임으로 들어간다. fresh면 저장을 지우고 새로. */
  onPlay: (fresh: boolean) => void;
  onOptions: (o: Options) => void;
  onTap?: () => void;
  onMove?: () => void;
}

/** 고른 뒤 까맣게 닫히는 시간(초). */
const LEAVE_SECONDS = 0.4;

interface Item { label: string; lettering?: string; act: () => void; /** 흐리게, 누를 수 없음. */ off?: boolean; }

export type MainLabel = 'Continue' | 'New Game' | 'Options' | 'Quit';

const LETTERING: Partial<Record<Options['language'], Record<MainLabel, string>>> = {
  en: { Continue: continueEn, 'New Game': newGameEn, Options: optionsEn, Quit: quitEn },
  'zh-CN': { Continue: continueZh, 'New Game': newGameZh, Options: optionsZh, Quit: quitZh },
};

/** 첫 화면 메뉴. 그림의 팻말이 4개라 저장이 없어도 Continue를 흐리게 남겨 빈 팻말이 없게 한다. */
export function mainMenu(hasSave: boolean): { label: MainLabel; off?: boolean }[] {
  return [{ label: 'Continue', off: !hasSave }, { label: 'New Game' }, { label: 'Options' }, { label: 'Quit' }];
}

export class TitleMenu {
  private readonly root = document.createElement('div');
  private readonly art = document.createElement('div');
  private readonly sign = document.createElement('div');
  private back: (() => void) | null = null;
  private busy = false;

  constructor(private readonly o: TitleMenuOptions) {
    this.root.className = 'title-ui';
    const logo = gameLogo();
    logo.classList.add('title-logo');
    this.sign.className = 'title-sign';
    const art = this.art, cover = document.createElement('div');
    art.className = 'title-art';
    this.root.style.setProperty('--title-image', `url('${artUrl}')`);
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
    art.append(breeze);
    const scene = document.createElement('div'), board = document.createElement('div');
    scene.className = 'title-scene';
    board.className = 'title-board';
    scene.append(art);
    board.append(this.sign);
    cover.className = 'title-cover';
    this.root.append(scene, board, logo, cover);
    o.parent.append(this.root);
    o.parent.classList.add('in-title');
    window.addEventListener('keydown', this.onKey);
    this.main();
  }

  /** 오디오가 늦게 시작되거나 탭으로 돌아와도 잠방울의 현재 위치에서 재생한다. */
  breathTime(): number {
    const bubble = this.art.getAnimations({ subtree: true })
      .find(a => a instanceof CSSAnimation && a.animationName === 'title-breathe');
    return Number(bubble?.currentTime ?? 0) / 1000;
  }

  private main(): void {
    const { hasSave } = this.o;
    this.back = null;
    const acts: Record<MainLabel, () => void> = {
      Continue: () => this.play(false),
      'New Game': () => (hasSave ? this.confirm() : this.play(true)),
      Options: () => this.options(),
      Quit: () => this.quit(),
    };
    const art = LETTERING[this.o.options.language];
    this.show(mainMenu(hasSave).map((it) => ({ ...it, act: acts[it.label], lettering: art?.[it.label] })));
  }

  private confirm(): void {
    this.back = () => this.main();
    const note = document.createElement('div');
    note.className = 'title-plank title-note';
    note.textContent = tr('Erase your save?');
    this.show([{ label: 'No', act: () => this.main() }, { label: 'Yes', act: () => this.play(true) }], [note]);
  }

  private options(): void {
    this.back = () => this.main();
    const rows = SLIDERS.map((k) => {
      const row = document.createElement('label'), bar = document.createElement('input'), [lo, hi] = OPTION_RANGE[k];
      row.className = 'title-plank title-slider';
      const value = document.createElement('b');
      const refresh = () => { value.textContent = Math.round(this.o.options[k] * 100) + '%'; };
      refresh();
      bindAria(bar, SLIDER_NAMES[k]);
      const label = document.createElement('span');
      bindText(label, SLIDER_NAMES[k]);
      row.append(label, value, bar);
      bar.type = 'range';
      bar.min = String(lo); bar.max = String(hi); bar.step = '0.05'; bar.value = String(this.o.options[k]);
      bar.addEventListener('input', () => { this.o.options[k] = Number(bar.value); refresh(); this.o.onOptions(this.o.options); });
      return row;
    });
    const full = (): void => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {}); };
    this.show([...(document.fullscreenEnabled ? [{ label: 'Fullscreen', act: full }] : []), { label: 'Back', act: () => this.main() }], [
      languageControl(this.o.options, () => this.o.onOptions(this.o.options)),
      houseControl(this.o.options, () => this.o.onOptions(this.o.options)),
      ...rows,
    ]);
  }

  private play(fresh: boolean): void {
    if (this.busy) return;
    this.busy = true;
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

  /** 설정이나 확인창으로 즉시 바뀌어도 별은 팻말 자리에서 사라진다. */
  private stamp(button: HTMLButtonElement): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    button.classList.add('stamped');
    const box = button.getBoundingClientRect();
    const spark = document.createElement('div');
    spark.className = 'title-spark';
    spark.style.left = `${box.left + box.width * .86}px`;
    spark.style.top = `${box.top + box.height * .21}px`;
    spark.style.width = `${box.width * .11}px`;
    this.root.append(spark);
    spark.addEventListener('animationend', () => spark.remove(), { once: true });
  }

  private show(items: readonly Item[], before: readonly HTMLElement[] = []): void {
    const buttons = items.map((it) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'title-plank';
      b.disabled = !!it.off;
      if (!this.back) {
        b.classList.add('title-ink');
        const text = document.createElement('span');
        bindText(text, it.label);
        const ink = new Image();
        ink.alt = '';
        ink.draggable = false;
        // 이미지가 준비될 때까지 번역된 글자를 남기고 버튼 이름으로도 쓴다.
        if (it.lettering) {
          ink.onload = () => b.classList.add('ink-ready');
          ink.src = it.lettering;
        }
        b.append(text, ink, document.createElement('i'));
      } else {
        bindText(b, it.label);
      }
      b.addEventListener('click', () => {
        if (this.busy) return;
        this.o.onTap?.();
        if (!this.back) this.stamp(b);
        it.act();
      });
      b.addEventListener('pointerenter', e => {
        if (this.busy || b.disabled) return;
        // 터치 한 번에는 확정음만 낸다.
        if (e.pointerType === 'touch') b.focus({ preventScroll: true });
        else this.moveTo(b);
      });
      return b;
    });
    this.sign.replaceChildren(...before, ...buttons);
    const first = this.sign.querySelector<HTMLElement>('select') ?? this.sign.querySelector<HTMLElement>('input, button:enabled');
    first?.focus({ preventScroll: true });
  }

  private moveTo(target: HTMLElement): void {
    if (document.activeElement === target) return;
    target.focus();
    if (document.activeElement === target) this.o.onMove?.();
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (this.busy) return;
    if (e.code === 'Escape') { this.back?.(); return; }
    if (e.target instanceof HTMLSelectElement) return;
    const step = e.code === 'ArrowDown' || e.code === 'KeyS' ? 1 : e.code === 'ArrowUp' || e.code === 'KeyW' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = [...this.sign.querySelectorAll<HTMLElement>('button:enabled, input, select')];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next = all[(at < 0 ? (step > 0 ? 0 : all.length - 1) : at + step + all.length) % all.length];
    if (next) this.moveTo(next);
  };

  /** 화면이 까맣게 닫히면 게임으로 넘긴다(now: 고른 뒤 흐른 초). */
  leaveFrame(_before: number, now: number): boolean {
    const dark = now / LEAVE_SECONDS;
    this.cover(dark);
    return dark >= 1;
  }

  /** 화면을 까맣게(0..1). */
  private cover(k: number): void { (this.root.querySelector('.title-cover') as HTMLElement).style.opacity = String(Math.min(1, k)); }

  /** 메뉴를 걷는다. 까만 화면은 스르르 열린다. */
  remove(): void {
    window.removeEventListener('keydown', this.onKey);
    this.o.parent.classList.remove('in-title');
    (document.activeElement as HTMLElement | null)?.blur();
    this.cover(1);
    this.root.replaceChildren(this.root.querySelector('.title-cover')!);
    this.root.classList.add('gone');
    requestAnimationFrame(() => { this.root.style.opacity = '0'; });
    setTimeout(() => this.root.remove(), 600);
  }
}
