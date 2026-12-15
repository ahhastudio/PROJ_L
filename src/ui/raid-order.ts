import type { SoundOutput } from '../audio/mixer';
import { Comic } from './comic';
import { alarm, smug, fury } from '../render/raid-marks';
import { swordWave } from '../render/comic-sword';
import art from './raid-order-ink.webp';

const panels = [
  { voice: 'Goblin', line: 'Your Majesty! The heroes are wiping us out!', seconds: 2.65, effect: alarm, sounds: [['rush', .52, 1.28]] },
  { voice: 'Demon Lord', line: 'How far have they marched?', seconds: 2.05, effect: smug, sounds: [['coin', .26, 1.22]] },
  { voice: 'Goblin', line: 'They… haven’t left the yard, sire.', seconds: 2.75, effect: swordWave(922, 295, 79, .88) },
  { voice: 'Demon Lord', line: 'THEN STORM THEIR HOUSE!', seconds: 2.15, effect: fury, sounds: [['hit', .61, .76], ['roar', .64, .87]] },
] as const;

export class RaidOrder extends Comic {
  constructor(parent: HTMLElement, audio: SoundOutput, translate: (line: string) => string) {
    super(parent, audio, translate, { kind: 'raid', title: 'Demon Lord’s Castle', art, panels });
  }
}
