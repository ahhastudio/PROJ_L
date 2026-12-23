import { GameAudio } from './audio/mixer';
import { Opening } from './render/opening';
import { tr, setLanguage } from './i18n';
import { loadOptions } from './options';

export function playOpening(ui: HTMLElement, done: () => void) {
  try { setLanguage(loadOptions(window.localStorage).language); } catch { setLanguage('en'); }
  const audio = new GameAudio(.7, .7);
  audio.unlock();
  audio.score('quiet');
  const comic = new Opening(ui, audio, tr);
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
      audio.score('quiet');
      requestAnimationFrame(frame);
    } else {
      window.removeEventListener('keydown', key);
      audio.setVolume(0);
      done();
    }
  };
  requestAnimationFrame(frame);
}
