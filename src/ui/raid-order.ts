import type { SoundOutput } from '../audio/mixer';
import art from './raid-order.webp';
import './raid-order.css';

const panels = [
  { voice: 'Goblin', line: 'Your Majesty! The heroes are wiping us out!', seconds: 2.65 },
  { voice: 'Demon Lord', line: 'How far have they marched?', seconds: 2.05 },
  { voice: 'Goblin', line: 'They… haven’t left the yard, sire.', seconds: 2.75 },
  { voice: 'Demon Lord', line: 'THEN STORM THEIR HOUSE!', seconds: 2.15 },
] as const;

// The four illustrations share one atlas. A single load keeps a page turn from
// revealing an empty panel, even on a slow connection.
export class RaidOrder {
  private readonly root = document.createElement('div');
  private readonly sheet = new Image();
  private index = -1;
  private elapsed = 0;
  private next = false;
  private done = false;

  constructor(parent: HTMLElement, private readonly audio: SoundOutput,
              private readonly translate: (line: string) => string) {
    const root = this.root;
    root.className = 'raid-order';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', translate('Demon Lord’s Castle'));
    root.innerHTML = `
      <div class="ro-stage"></div>
      <div class="ro-steps" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <button type="button" class="ro-skip"></button>
      <button type="button" class="ro-next"></button>`;
    const skip = root.querySelector<HTMLButtonElement>('.ro-skip')!;
    skip.textContent = translate('Skip');
    root.querySelector('button.ro-next')!.setAttribute('aria-label', translate('Next panel'));
    root.onclick = (e) => {
      if (skip.contains(e.target as Node)) this.done = true;
      else this.advance();
    };
    this.sheet.src = art;
    root.style.setProperty('--ro-art', 'url("' + art + '")');
    parent.append(root);
  }

  key(code: string): void {
    if (code === 'Escape') this.done = true;
    else if (code === 'Space' || code === 'Enter') this.advance();
  }

  private advance(): void {
    if (this.index >= 0 && this.elapsed >= .18) this.next = true;
  }

  private reveal(): void {
    const i = this.index;
    const stage = this.root.querySelector('.ro-stage')!;
    stage.querySelector('.ro-past')?.remove();
    const last = stage.querySelector('.ro-frame');
    last?.classList.add('ro-past');
    last?.setAttribute('aria-hidden', 'true');
    stage.querySelector('.ro-dialogue')?.remove();
    const frame = document.createElement('div');
    frame.className = 'ro-frame ro-art-' + i;
    frame.innerHTML = '<div></div>';
    const bubble = document.createElement('div');
    bubble.className = 'ro-dialogue';
    bubble.setAttribute('aria-live', 'polite');
    const speaker = document.createElement('b');
    speaker.textContent = this.translate(panels[i].voice);
    const line = document.createElement('strong');
    line.textContent = this.translate(panels[i].line);
    bubble.append(speaker, line);
    stage.append(frame, bubble);
    this.root.dataset.panel = String(i);
    this.root.querySelectorAll('.ro-steps i').forEach((step, k) => step.classList.toggle('read', k <= i));
    if (i === 0) this.audio.play('rush', .52, 1.28);
    if (i === 1) this.audio.play('coin', .26, 1.22);
    if (i === 2) this.audio.play('pop', .42, .85);
    if (i === 3) {
      this.audio.play('hit', .61, .76);
      this.audio.play('roar', .64, .87);
    }
  }

  /** Finish on a game tick so the click that turns the page cannot place a hero. */
  update(dt: number): boolean {
    this.elapsed += dt;
    if (!this.done && this.index < 0) {
      if (!this.sheet.complete && this.elapsed < 3) return false;
      if (!this.sheet.naturalWidth) this.done = true;
    }
    if (!this.done && (this.index < 0 || this.next || this.elapsed >= panels[this.index].seconds)) {
      this.next = false;
      this.elapsed = 0;
      if (++this.index < panels.length) this.reveal();
      else this.done = true;
    }
    if (this.done) this.root.remove();
    return this.done;
  }
}
