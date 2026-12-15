import type { LandmarkEvent } from './sim/landmark-events';
import { LandmarkComic } from './ui/landmark-comic';
import { GameAudio } from './audio/mixer';
import { Opening } from './render/opening';
import { RaidOrder } from './ui/raid-order';
import { tr, setLanguage } from './i18n';
import { loadOptions } from './options';

export function playComic(kind: 'opening' | 'raid' | LandmarkEvent, ui: HTMLElement, done: () => void) {
  try { setLanguage(loadOptions(window.localStorage).language); } catch { setLanguage('en'); }
  const audio = new GameAudio(.7, .7);
  audio.unlock();
  const score = kind === 'opening' || kind === 'tree' ? 'quiet' : 'lord';
  audio.score(score);
  const comic = kind === 'opening' ? new Opening(ui, audio, tr) :
    kind === 'raid' ? new RaidOrder(ui, audio, tr) : new LandmarkComic(ui, audio, tr, kind);
  function key(e: KeyboardEvent) {
    if (e.repeat || !['Space', 'Enter', 'Escape'].includes(e.code) || e.target instanceof HTMLAnchorElement) return;
    e.preventDefault();
    comic.key(e.code);
  }
  window.addEventListener('keydown', key);
  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(.1, (now - last) / 1000);
    last = now;
    if (!comic.update(dt)) {
      audio.score(score, comic.hushed);
      requestAnimationFrame(frame);
    } else {
      window.removeEventListener('keydown', key);
      audio.setVolume(0);
      done();
    }
  };
  requestAnimationFrame(frame);
}
