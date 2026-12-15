import { GameAudio } from './audio/mixer';
import { Opening } from './render/opening';
import { RaidOrder } from './ui/raid-order';
import { tr } from './i18n';

export function playComic(kind: 'opening' | 'raid', ui: HTMLElement, done: () => void) {
  const audio = new GameAudio(.7, .7);
  audio.unlock();
  audio.score(kind === 'opening' ? 'quiet' : 'lord');
  const comic = kind === 'opening' ? new Opening(ui, audio, tr) : new RaidOrder(ui, audio, tr);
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
    if (!comic.update(dt)) requestAnimationFrame(frame);
    else {
      window.removeEventListener('keydown', key);
      audio.score('quiet');
      done();
    }
  };
  requestAnimationFrame(frame);
}
