import type { SoundOutput } from '../audio/mixer';
import { layer, pop, star, unit } from '../render/comic-marks';
import { Comic } from './comic';
import kingdom from './kingdom-ink.webp';
// Locations refer to the painted details in the shared 1152 × 768 viewBox.
function glint(x: number, y: number, size = 1) {
  return (art: HTMLElement) => {
    const { mark, reduced } = layer(art);
    const spark = mark(star);
    return (t: number) => {
      if (reduced) return;
      const age = t - .21;
      spark(x, y, size * pop(age), age * 64, unit(age * 12) * unit((.81 - age) * 2));
    };
  };
}

export class KingOrder extends Comic {
  constructor(parent: HTMLElement, audio: SoundOutput, translate: (line: string) => string, fallen = false) {
    super(parent, audio, translate, { kind: 'kingdom', title: 'Human Castle', art: kingdom, panels: [
      { seconds: 1.48, cueAt: .87, sounds: [['castle', .58, 1.1]] },
      { seconds: 1.95, voice: 'King', line: 'The Demon Lord? At breakfast?!', effect: glint(434, 88), sounds: [['coin', .42, .94]] },
      { seconds: 2.25, voice: 'Royal Herald', line: 'Our hero, sire. From that house.', sounds: [['rush', .3, 1.32]] },
      { seconds: 2.42, voice: 'King', line: fallen ? 'My castle! Send EVERY knight!' : 'I said NORTH! Knights, after him!', sounds: [['hit', .46, .86], ['pack', .53, 1.12]] },
    ] });
  }
}
