import type { LandmarkEvent } from '../sim/landmark-events';
import type { Cue, SoundOutput } from '../audio/mixer';
import './raid-order.css';

type Panel = {
  seconds: number;
  hush?: boolean;
  /** Delay sound and dialogue together. Turning the page cancels both. */
  cueAt?: number;
  effect?: (art: HTMLElement, audio: SoundOutput) => (seconds: number) => void;
  sounds?: readonly (readonly [Cue, number, number])[];
} & ({ voice: string; line: string } | { voice?: never; line?: never });

export interface Story {
  kind: 'opening' | 'raid' | LandmarkEvent;
  title: string;
  art: string;
  panels: readonly [Panel, Panel, Panel, Panel];
}

// The four illustrations share one atlas. A single load keeps a page turn from
// revealing an empty panel, even on a slow connection.
export class Comic {
  private readonly root = document.createElement('div');
  private readonly sheet = new Image();
  private index = -1;
  private elapsed = 0;
  private next = false;
  private cued = false;
  private done = false;
  private effect?: (seconds: number) => void;

  constructor(parent: HTMLElement, private readonly audio: SoundOutput,
              private readonly translate: (line: string) => string,
              private readonly story: Story) {
    const root = this.root;
    root.className = 'raid-order ' + story.kind;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', translate(story.title));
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
    this.sheet.src = story.art;
    root.style.setProperty('--ro-art', 'url("' + story.art + '")');
    parent.append(root);
  }

  get hushed(): boolean { return !!this.story.panels[this.index]?.hush; }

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
    const art = document.createElement('div');
    frame.append(art);
    stage.append(frame);
    this.root.dataset.panel = String(i);
    this.root.querySelectorAll('.ro-steps i').forEach((step, k) => step.classList.toggle('read', k <= i));
    const panel = this.story.panels[i];
    this.effect = panel.effect?.(art, this.audio);
    this.cued = false;
  }

  private cue(panel: Panel): void {
    this.cued = true;
    for (const cue of panel.sounds ?? []) this.audio.play(...cue);
    if (!panel.line) return;
    const bubble = document.createElement('div');
    bubble.className = 'ro-dialogue';
    bubble.setAttribute('aria-live', 'polite');
    const speaker = document.createElement('b');
    speaker.textContent = this.translate(panel.voice);
    const line = document.createElement('strong');
    line.textContent = this.translate(panel.line);
    bubble.append(speaker, line);
    this.root.querySelector('.ro-stage')!.append(bubble);
  }

  /** Finish on a game tick so the click that turns the page cannot place a hero. */
  update(dt: number): boolean {
    this.elapsed += dt;
    if (!this.done && this.index < 0) {
      if (!this.sheet.complete && this.elapsed < 12) return false;
      if (!this.sheet.naturalWidth) this.done = true;
    }
    if (!this.done && (this.index < 0 || this.next || this.elapsed >= this.story.panels[this.index].seconds)) {
      this.next = false;
      this.elapsed = 0;
      if (++this.index < this.story.panels.length) this.reveal();
      else this.done = true;
    }
    if (this.done) this.root.remove();
    else {
      const panel = this.story.panels[this.index];
      if (!this.cued && this.elapsed >= (panel.cueAt ?? 0)) this.cue(panel);
      this.effect?.(this.elapsed);
    }
    return this.done;
  }
}
