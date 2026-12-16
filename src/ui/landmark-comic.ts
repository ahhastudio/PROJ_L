import type { SoundOutput } from '../audio/mixer';
import type { LandmarkEvent } from '../sim/landmark-events';
import { swordWave } from '../render/comic-sword';
import { layer, pop, star, unit } from '../render/comic-marks';
import { Comic, type Story } from './comic';
import kingdom from './kingdom-ink.webp';
import dragon from './dragon-ink.webp';
import tree from './tree-ink.webp';
import bones from './bones-ink.webp';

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

function drift(kind: 'leaf' | 'soul' | 'ember') {
  const leaf = '<path d="M-22 4Q-6 -24 24 -6Q11 19 -22 4Z" fill="#ffce3b" stroke="#a85810" stroke-width="3"/>';
  const mote = '<path d="M0 -24Q20 4 0 10Q-11 5 0 -24Z" fill="' + (kind === 'soul' ? '#86fbff' : '#ffb127') + '"/>';
  return (art: HTMLElement) => {
    const { mark, reduced } = layer(art);
    if (reduced) return () => {};
    const flecks = Array.from({ length: 15 }, () => mark(kind === 'leaf' ? leaf : mote));
    return (t: number) => flecks.forEach((place, i) => {
      const f = (t * (.4 + .055 * (i % 4)) + i * .37) % 1;
      const x = 45 + (i * 233) % 1060 + Math.sin(f * 7 + i) * 55;
      place(x, 770 - f * 805, .43 + (i % 5) * .15, kind === 'leaf' ? f * 260 + i * 31 : 20, Math.sin(f * Math.PI));
    });
  };
}

function honorGuard(fallen: boolean) {
  return (art: HTMLElement, audio: SoundOutput) => {
    const motes = drift('soul')(art);
    const { mark, reduced } = layer(art);
    const eyes = [522, 633].map(x => ({
      x, glow: mark('<ellipse rx="24" ry="14" fill="#18fffa" opacity=".34"/><path d="M-32 0L-8 -3L0 -12L8 -3L32 0L8 3L0 12L-8 3Z" fill="#e4ffff"/>'),
    }));
    let sounded = false;
    return (t: number) => {
      motes(t);
      if (!sounded && t >= .44) {
        sounded = true;
        audio.play('lock', .35, .65);
      }
      if (reduced) return;
      const light = Math.sin(Math.PI * unit((t - .35) / .74));
      for (const eye of eyes) eye.glow(eye.x, 183, light, 0, light);
      // A lethal first strike ends the vision here, without starting a skeleton raid.
      if (fallen) art.style.opacity = String(1 - unit((t - 1.63) / .78));
    };
  };
}

function story(kind: LandmarkEvent, fallen: boolean): Story {
  switch (kind) {
    case 'kingdom': return { kind, title: 'Human Castle', art: kingdom, panels: [
      { seconds: 1.48, effect: swordWave(582, 555, 10, .94, ['castle', .58, 1.1]) },
      { seconds: 1.95, voice: 'King', line: 'The Demon Lord? At breakfast?!', effect: glint(434, 88), sounds: [['coin', .42, .94]] },
      { seconds: 2.25, voice: 'Royal Herald', line: 'Our hero, sire. From that house.', sounds: [['rush', .3, 1.32]] },
      { seconds: 2.42, voice: 'King', line: fallen ? 'My castle! Send EVERY knight!' : 'I said NORTH! Knights, after him!', sounds: [['hit', .46, .86], ['pack', .53, 1.12]] },
    ] };
    case 'dragon': return { kind, title: 'Late-Rising Dragon', art: dragon, panels: [
      { seconds: 1.55, effect: swordWave(242, 309, 23, .65, ['pop', .35, 1.26]), sounds: [['sleepBreath', .52, .72]] },
      { seconds: 1.33, effect: glint(654, 280), sounds: [['lock', .44, .78]] },
      { seconds: 2.08, voice: 'Dragon King', line: 'WHO WOKE ME UP?!', effect: drift('ember'), sounds: [['dragon', .64, .94]] },
      { seconds: 2.1, voice: 'Hero', line: fallen ? 'That was a loud dream…' : 'Five more minutes…', sounds: [['sleepBreath', .58, 1]] },
    ] };
    case 'tree': return { kind, title: 'World Tree', art: tree, panels: [
      { seconds: 1.5, effect: swordWave(577, 579, -22, .89, ['wood', .32, .74]) },
      { seconds: 1.45, effect: drift('leaf'), sounds: [['sanctuary', .46, 1.22]] },
      { seconds: 2.45, voice: 'World Tree', line: 'Take my bow. Your strength shall return.', effect: glint(758, 352, 1.3), sounds: [['upgrade', .48, .92]] },
      { seconds: 2.08, voice: 'Hero', line: 'Can I have my nap back, too?', effect: glint(438, 136, 1.4), sounds: [['pop', .68, .83]] },
    ] };
    case 'bones': return { kind, title: "Giant's Bones", art: bones, panels: [
      { seconds: 1.46, effect: swordWave(304, 365, 16, .85, ['stone', .54, .8]) },
      { seconds: 1.65, hush: true, effect: drift('soul'), sounds: [['boss', .4, .72]] },
      { seconds: 2.38, hush: true, cueAt: .76, voice: 'Ancient Giant', line: 'Arise.',
        effect: drift('soul'), sounds: [['echo', .47, .58], ['pulse', .37, .65]] },
      { seconds: 2.5, effect: honorGuard(fallen), sounds: [['assemble', .51, .7], ['hit', .39, .64]] },
    ] };
  }
}

export class LandmarkComic extends Comic {
  constructor(parent: HTMLElement, audio: SoundOutput, translate: (line: string) => string, kind: LandmarkEvent, fallen = false) {
    super(parent, audio, translate, story(kind, fallen));
  }
}
