import type { SoundOutput } from '../audio/mixer';
import { Comic } from './comic';
import art from './raid-order.webp';

const panels = [
  { voice: 'Goblin', line: 'Your Majesty! The heroes are wiping us out!', seconds: 2.65, sounds: [['rush', .52, 1.28]] },
  { voice: 'Demon Lord', line: 'How far have they marched?', seconds: 2.05, sounds: [['coin', .26, 1.22]] },
  { voice: 'Goblin', line: 'They… haven’t left the yard, sire.', seconds: 2.75, sounds: [['pop', .42, .85]] },
  { voice: 'Demon Lord', line: 'THEN STORM THEIR HOUSE!', seconds: 2.15, sounds: [['hit', .61, .76], ['roar', .64, .87]] },
] as const;

export class RaidOrder extends Comic {
  constructor(parent: HTMLElement, audio: SoundOutput, translate: (line: string) => string) {
    super(parent, audio, translate, { kind: 'raid', title: 'Demon Lord’s Castle', art, panels });
  }
}
