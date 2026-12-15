import type { Cue, SoundOutput } from '../audio/mixer';
import { layer, unit } from './comic-marks';
import { bladePoint, ICE_BLADE, STREAKS } from './sword-wave';

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
const ink = hex(ICE_BLADE.ink), edge = hex(ICE_BLADE.hot), blue = hex(ICE_BLADE.deep), cyan = hex(ICE_BLADE.warm);

// Project the same blade as the combat mesh, on the ground in front of the camera.
// The SVG is built once. Only the placement and opacity change on comic ticks.
function arc(v: number, from = -1, to = 1) {
  return Array.from({ length: 41 }, (_, i) => {
    const [x, y, z] = bladePoint(from + (to - from) * i / 40, v);
    return (i ? 'L' : 'M') + Math.round(x * 240) + ' ' + Math.round(z * 70 - y * 80);
  }).join('');
}
const band = (v: number, end: number, fill: string) =>
  `<path d="${arc(v)}L${arc(end, 1, -1).slice(1)}Z" fill="${fill}"/>`;
const blade = [
  ...STREAKS.map(([x, z, , len, w]) => {
    const a = x * 240, y = z * 70, half = w * 240;
    return `<path d="M${a-half} ${y}h${half*2}L${a} ${y+len*57}Z" fill="${cyan}" stroke="${ink}" stroke-width="2"/>
      <path d="M${a} ${y}l${half*.9} 0L${a} ${y+len*47}Z" fill="white"/>`;
  }),
  `<path d="${arc(.8, -.85, -.31)}${arc(.83, -.13, .17)}${arc(.75, .4, .94)}" fill="none" stroke="${cyan}" stroke-width="5"/>`,
  band(0, .61, ink), band(.035, .55, blue), band(.08, .39, cyan), band(.085, .235, edge),
  `<path d="${arc(.33, -.84, -.22)}${arc(.33, .22, .84)}" fill="none" stroke="white" stroke-width="3"/>`,
].join('');

const flash = `<path d="M0 -122L13 -28L66 -63L32 -12L142 0L33 15L72 70L12 31L0 113L-15 28L-76 68L-32 10L-145 0L-31 -14L-72 -65L-13 -30Z"
  fill="white" stroke="${cyan}" stroke-width="10" paint-order="stroke"/>`;
const chip = `<path d="M0 -60L10 0L0 24L-10 0Z" fill="white" stroke="${blue}" stroke-width="4"/>`;

type Hit = [cue: Cue, volume: number, pitch: number];

/** Incoming strikes are anchored to the target. The raid flashback starts at the hero's sword tip. */
export function swordWave(x: number, y: number, angle: number, size: number, hit?: Hit) {
  return (art: HTMLElement, audio: SoundOutput) => {
    const { mark, reduced } = layer(art);
    const wave = mark(hit ? blade : '<g transform="scale(.78 .82)">' + blade + '</g>');
    const burst = mark(flash);
    const shards = Array.from({ length: 12 }, () => mark(chip));
    const dx = Math.sin(angle * Math.PI / 180), dy = -Math.cos(angle * Math.PI / 180);
    // A low target (gate, roots) needs a shorter approach to get the same screen time.
    const approach = hit ? (810 - y) / -dy : 0;
    const start = hit ? .24 : .61, strike = hit ? .87 : start;
    let launched = false, struck = false;
    return (t: number) => {
      if (!launched && t >= start) {
        launched = true;
        audio.play('sword', .45, 1.06);
      }
      if (hit && !struck && t >= strike) {
        struck = true;
        audio.play(...hit);
      }
      if (reduced) {
        wave(x + dx * (hit ? 0 : 145), y + dy * (hit ? 0 : 145), size, angle);
        burst(x, y, .4 * size);
        return;
      }
      const flight = unit((t - start) / (hit ? strike - start : 1.55));
      const age = t - strike;
      const distance = hit ? -approach * (1 - flight) : 515 * flight ** 1.6;
      const scale = hit ? 1.6 - flight * .6 : .16 + 1.35 * Math.sqrt(flight);
      const alpha = hit ? unit((.36 - age) / .21) : unit((1 - flight) * 5);
      wave(x + dx * distance, y + dy * distance, size * scale, angle, alpha * unit((t - start) * 12));
      const f = unit(age / .6);
      const charging = hit ? 0 : unit((t - .24) * 3) * .4;
      burst(x, y, size * (age < 0 ? charging : (hit ? 1.4 : .76) * unit(age * 18)), 12 * f, unit(1 - 1.7 * f));
      shards.forEach((draw, i) => {
        const a = i * 30 + 11 * (i % 2), rad = a * Math.PI / 180;
        const d = (1 - (1 - f) ** 2) * (156 + i % 4 * 56) * size;
        draw(x + Math.sin(rad) * d, y - Math.cos(rad) * d + f * f * 80,
          size * (.5 + i % 3 * .22) * (1 - f), a, age <= 0 ? 0 : 1 - f);
      });
    };
  };
}
