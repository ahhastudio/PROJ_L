import { layer, pop, star, unit } from './comic-marks';

export function alarm(art: HTMLElement) {
  const { mark, reduced } = layer(art);
  const sweat = mark('<path d="M0 -56 Q-47 0 -29 28 C-17 50 19 48 30 23 Q43 3 0 -56Z" fill="#66daff" stroke="#251834" stroke-width="9"/><ellipse cx="-15" cy="10" rx="6" ry="13" fill="white"/>');
  const shout = mark('<path d="M-65 8L-39 -92L6 -75L-47 17Z M-28 34L64 -32L82 9L-22 50Z M-22 68L52 61L46 96L-23 81Z" fill="#ffdf42" stroke="#2b1426" stroke-width="11" stroke-linejoin="round"/>');
  return (t: number) => {
    const drop = reduced ? 0 : unit((t - .34) / 1.5);
    sweat(370 - 12 * drop, 209 + 55 * drop, reduced ? .82 : .82 * pop(t - .21), 12);
    shout(777, 173, reduced ? 1 : pop(t - .36), 9);
  };
}

export function smug(art: HTMLElement) {
  const { mark, reduced } = layer(art);
  const gleam = mark(star);
  const question = mark('<path d="M-56 -37 Q-54 -97 7 -97 C80 -97 85 -27 49 2 L21 24 L18 43 H-17 L-16 6 L14 -21 Q37 -48 7 -57 Q-16 -60 -16 -33Z M-18 61 H19 V96 H-18Z" fill="#ffeb71" stroke="#281329" stroke-width="12" stroke-linejoin="round"/>');
  return (t: number) => {
    const u = unit((t - .25) / .59);
    gleam(677, 151, reduced ? 0 : Math.sin(u * Math.PI), 100 * u);
    question(289, 308, reduced ? .9 : .9 * pop(t - .53), -13);
  };
}

export function shot(art: HTMLElement) {
  const { mark, reduced } = layer(art);
  if (reduced) return () => {};
  const tip = mark(star);
  const trail = [0, 1, 2].map(() => mark('<path d="M-94 0L0 -7L40 0L0 7Z" fill="#fffdea"/>'));
  return (t: number) => {
    tip(862, 302, .86 + .22 * Math.sin(t * 15), t * 102);
    trail.forEach((draw, i) => {
      const u = (t * 2.4 + i / 3) % 1;
      draw(862 + 370 * u, 303 - 56 * u + (i - 1) * 9, .92, -9, Math.sin(u * Math.PI));
    });
  };
}

export function fury(art: HTMLElement) {
  const { mark, reduced } = layer(art);
  const vein = mark('<path d="M-52 -10 Q-12 -9 -12 -52 M10 -52 Q9 -11 52 -10 M52 12 Q11 10 10 52 M-12 52 Q-11 10 -52 12" stroke="#4b0f2d" stroke-width="19" fill="none" stroke-linecap="round"/><path d="M-52 -10 Q-12 -9 -12 -52 M10 -52 Q9 -11 52 -10 M52 12 Q11 10 10 52 M-12 52 Q-11 10 -52 12" stroke="#ff5434" stroke-width="10" fill="none" stroke-linecap="round"/>');
  const sparks = Array.from({ length: reduced ? 0 : 12 }, () => mark('<path d="M0 -27L8 2L0 18L-7 3Z" fill="#fff38d" stroke="#ff7a24" stroke-width="4"/>'));
  return (t: number) => {
    vein(750, 237, reduced ? .85 : pop(t - .24) * (.83 + .07 * Math.cos(17 * t)), 14);
    sparks.forEach((draw, i) => {
      const u = (t * .83 + i * .37) % 1;
      const d = i % 2 ? 1 : -1;
      draw(576 + d * (354 + 197 * u + i * 5), 780 - 700 * u, .53 + .24 * (i % 3),
        d * 33, Math.sin(Math.PI * u));
    });
  };
}
