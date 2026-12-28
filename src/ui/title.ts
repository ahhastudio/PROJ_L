import { languageControl } from './language';
import { tr, bindText, bindAria } from '../i18n';
// 메인 화면의 글자: 게임 화면(render/title-trip.ts) 위에 얹는 제목과 메뉴.
import './title.css';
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
  /** 카메라가 아직 마왕성에서 집으로 오는 중. 닿을 때까지 제목과 메뉴를 감춘다. */
  travelling: boolean;
  /** 오는 길을 건너뛴다. */
  onSkip: () => void;
  onListen?: () => void;
  /** 게임으로 들어간다. fresh면 저장을 지우고 새로. */
  onPlay: (fresh: boolean) => void;
  onOptions: (o: Options) => void;
  onTap?: () => void;
  onMove?: () => void;
}

/** 새로 시작할 때 까맣게 닫히는 시간(초). */
const LEAVE_SECONDS = 0.4;

interface Item { label: string; lettering?: string; act: () => void; /** 흐리게, 누를 수 없음. */ off?: boolean; }

export type MainLabel = 'Continue' | 'New Game' | 'Options' | 'Quit';

const LETTERING: Partial<Record<Options['language'], Record<MainLabel, string>>> = {
  en: { Continue: continueEn, 'New Game': newGameEn, Options: optionsEn, Quit: quitEn },
  'zh-CN': { Continue: continueZh, 'New Game': newGameZh, Options: optionsZh, Quit: quitZh },
};

/** 첫 화면 메뉴. 저장이 없어도 Continue를 흐리게 남겨 자리가 바뀌지 않게 한다. */
export function mainMenu(hasSave: boolean): { label: MainLabel; off?: boolean }[] {
  return [{ label: 'Continue', off: !hasSave }, { label: 'New Game' }, { label: 'Options' }, { label: 'Quit' }];
}

export class TitleMenu {
  private readonly root = document.createElement('div');
  private readonly cover = document.createElement('div');
  private readonly sign = document.createElement('div');
  private back: (() => void) | null = null;
  private busy = false;

  constructor(private readonly o: TitleMenuOptions) {
    this.root.className = 'title-ui';
    const logo = document.createElement('div');
    logo.className = 'title-logo';
    const tagline = document.createElement('div');
    tagline.className = 'title-tagline';
    bindText(tagline, 'I’m Not Walking That Far.');
    logo.append(gameLogo(), tagline);
    this.sign.className = 'title-sign';
    this.cover.className = 'title-cover';
    this.root.append(this.sign, logo, this.cover);
    o.parent.append(this.root);
    o.parent.classList.add('in-title');
    window.addEventListener('keydown', this.onKey);
    this.root.addEventListener('pointerdown', this.skip);
    this.main();
    // 첫 장면은 어둠에서 떠오른다
    this.fadeIn(o.travelling ? 360 : 500);
    if (o.travelling) {
      this.travelling = true;
      this.root.classList.add('travelling');
      this.sign.inert = true;
      // 첫 제스처로 오디오를 열면서 풀백은 계속 볼 수 있게 한다.
      if (o.onListen && (o.options.music || o.options.volume || o.options.ambience)) {
        const listen = document.createElement('button');
        listen.className = 'title-listen';
        bindAria(listen, SLIDER_NAMES.music);
        listen.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 9h4l6-5v16l-6-5H3Z"/><path d="M16 8q4 4 0 8m3-11q7 7 0 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
        listen.addEventListener('pointerdown', e => e.stopPropagation());
        listen.addEventListener('click', () => { o.onListen?.(); listen.remove(); });
        this.root.append(listen);
      }
    }
  }

  private travelling = false;

  /** 마당이 다 보이면 제목과 메뉴를 꺼낸다. */
  arrive(): void {
    if (!this.travelling) return;
    this.travelling = false;
    this.sign.inert = false;
    this.root.querySelector('.title-listen')?.remove();
    this.root.classList.remove('travelling');
    this.root.classList.add('arrived');
    this.focusFirst();
  }

  private readonly skip = (): void => {
    if (!this.travelling) return;
    this.o.onSkip();
    this.fadeIn(350);
  };

  private fadeIn(ms: number): void { this.cover.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-out' }); }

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
    this.focusFirst();
  }

  private focusFirst(): void {
    const first = this.sign.querySelector<HTMLElement>('select') ?? this.sign.querySelector<HTMLElement>('input, button:enabled');
    first?.focus({ preventScroll: true });
  }

  private moveTo(target: HTMLElement): void {
    if (document.activeElement === target) return;
    target.focus();
    if (document.activeElement === target) this.o.onMove?.();
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (this.travelling && (e.code === 'Tab' || (e.target instanceof HTMLButtonElement && ['Space', 'Enter'].includes(e.code)))) return;
    if (this.travelling) { if (!e.repeat) { e.preventDefault(); this.skip(); } return; }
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
  leaveFrame(now: number): boolean {
    const dark = now / LEAVE_SECONDS;
    this.cover.style.opacity = String(Math.min(1, dark));
    return dark >= 1;
  }

  /** 메뉴를 걷는다. dark: 까맣게 닫힌 화면을 스르르 연다(새로 시작). 아니면 카메라가 이어져 그대로 사라진다. */
  remove(dark: boolean): void {
    window.removeEventListener('keydown', this.onKey);
    this.o.parent.classList.remove('in-title');
    (document.activeElement as HTMLElement | null)?.blur();
    if (!dark) { this.root.remove(); return; }
    this.cover.style.opacity = '1';
    this.root.replaceChildren(this.cover);
    this.root.classList.add('gone');
    requestAnimationFrame(() => { this.root.style.opacity = '0'; });
    setTimeout(() => this.root.remove(), 600);
  }
}
