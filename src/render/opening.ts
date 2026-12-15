import type { SoundOutput } from '../audio/mixer';
import { Comic } from '../ui/comic';
import art from '../ui/opening.webp';

export class Opening extends Comic {
  constructor(parent: HTMLElement, audio: SoundOutput, translate: (line: string) => string) {
    super(parent, audio, translate, {
      kind: 'opening',
      title: 'A Royal Summons',
      art,
      panels: [
        { seconds: 1.8 },
        { voice: 'Royal Herald', line: 'By order of the King, defeat the Demon Lord!',
          seconds: 3, sounds: [['wood', .32, 1.08], ['join', .38, 1.15]] },
        { voice: 'Hero', line: 'Do I have to go all that way…?',
          seconds: 2.5, sounds: [['slice', .28, .83]] },
        { voice: 'Hero', line: '…I can hit him from here.',
          seconds: 2.3, sounds: [['step', .35, .89], ['pop', .3, 1.15]] },
      ],
    });
  }
}
