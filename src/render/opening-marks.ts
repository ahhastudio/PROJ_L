import type { SoundOutput } from '../audio/mixer';

const unit = (n: number) => Math.max(0, Math.min(1, n));
const pop = (t: number) => {
  const x = unit(t / .21) - 1;
  return 1 + 4 * x ** 3 + 3 * x ** 2;
};

// Each 3:2 panel uses a 1152 × 768 SVG viewBox, independent of the atlas resolution.
// All marks advance on comic time, so an early page turn cancels pending cues.
function layer(art: HTMLElement) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 1152 768');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  art.append(svg);
  function mark(paths: string) {
    const g = document.createElementNS(ns, 'g');
    g.innerHTML = paths;
    svg.append(g);
    return (x: number, y: number, scale: number, degrees = 0, alpha = 1) => {
      g.setAttribute('transform', `translate(${x} ${y}) rotate(${degrees}) scale(${scale})`);
      g.setAttribute('opacity', String(unit(alpha)));
    };
  }
  return { mark, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches };
}

const z = '<path d="M-52 -50H56V-27L-6 26H52V54H-59V30L5 -22H-52Z" fill="#fff8be" stroke="#352444" stroke-width="15" stroke-linejoin="round"/>';
const star = '<path d="M0 -55Q5 -5 37 0Q5 6 0 52Q-6 6 -37 0Q-6 -6 0 -55Z" fill="#fffcce" stroke="#ed9c32" stroke-width="6"/>';

// Hand-lettered, so the sound is legible even when the device lacks a heavy display font.
function knock(fill: string, rays: boolean) {
  const k = 'M0 0H19V27L37 -2H59L34 34L56 74H34L19 44V74H0Z';
  const word = `<path d="${k}"/>
    <path d="M62 74V0H80L98 36V0H116V74H98L80 38V74Z"/>
    <path fill-rule="evenodd" d="M123 23Q123 -2 151 -2T179 23V51Q179 76 151 76T123 51ZM143 22V52Q143 59 151 59T159 52V22Q159 15 151 15T143 22Z"/>
    <path d="M239 25H220Q219 14 212 14Q204 14 204 26V50Q204 61 213 60Q220 60 221 48H240Q239 76 212 76Q185 76 185 52V23Q185 -2 213 -2Q238 -2 239 25Z"/>
    <path transform="translate(246 0)" d="${k}"/>`;
  return `<g transform="skewX(-10) translate(-151 -37)" stroke-linejoin="round">
    <g transform="translate(2 7)" fill="#2c1228" stroke="#2c1228" stroke-width="13">${word}</g>
    <g fill="${fill}" stroke="#2c1228" stroke-width="12" paint-order="stroke">${word}</g>
    ${rays ? `<path d="M-10 -12L-37 -40L-19 -47ZM-19 7L-57 -2L-51 -19Z" fill="${fill}" stroke="#2c1228" stroke-width="7"/>` : ''}
  </g>`;
}

export function sleeping(audio: SoundOutput) {
  return (art: HTMLElement) => {
    const { mark, reduced } = layer(art);
    const letters = [mark(z), mark(z), mark(z)];
    const hits = [mark(knock('#fff7c2', true)), mark(knock('#ffda35', false))];
    const beats = [1, 1.375];
    let played = 0;
    return (t: number) => {
      while (played < beats.length && t >= beats[played]) {
        audio.play('doorKnock', played ? .77 : .57, played ? .94 : 1.05, .3);
        played++;
      }
      const scatter = reduced ? 0 : unit((t - beats[1]) / .31);
      letters.forEach((draw, i) => {
        const t0 = reduced ? 1 : t - .1 - i * .16;
        const drift = reduced ? 0 : Math.sin(t0 * 4) * 10;
        const size = [.47, .67, .91][i] * pop(t0);
        draw(300 - 72 * i + drift - 90 * scatter, 288 - i * 84 - drift - scatter * (44 + i * 32),
          size, (i === 1 ? 9 : -10) - scatter * 40, 1 - scatter);
      });
      hits.forEach((draw, i) => {
        const elapsed = t - beats[i];
        const scale = reduced ? Number(elapsed >= 0) : pop(elapsed);
        draw(i ? 932 : 773, i ? 215 : 101, (i ? .87 : .8) * scale, i ? 6 : -9);
      });
      if (!reduced && played) {
        const phase = unit((t - beats[played - 1]) / .18);
        const nudge = Math.sin(phase * Math.PI * 3) * (1 - phase) * played;
        art.style.translate = `${-.37 * nudge}% ${.23 * nudge}%`;
      }
    };
  };
}

export function herald(art: HTMLElement) {
  const { mark, reduced } = layer(art);
  const shout = mark('<path d="M-159 -41L-21 -4L-28 30L-172 13Z M-98 -115L11 -39L-5 -14L-134 -75Z M-163 71L-34 49L-24 75L-153 119Z" fill="#ffdb34" stroke="#29162b" stroke-width="10"/>');
  const seal = mark(star);
  return (t: number) => {
    shout(462, 165, reduced ? .94 : .94 * pop(t - .2));
    seal(460, 509, reduced ? 0 : .83 * Math.sin(Math.PI * unit((t - .6) / .52)), t * 120);
  };
}

export function yawn(art: HTMLElement) {
  const { mark, reduced } = layer(art);
  const breath = mark('<path d="M-64 29Q-31 18 -31 -4C-41 -34 -7 -49 13 -32C49 -48 68 -2 38 14Q27 38 5 22Q-28 19 -64 29Z" fill="#fffde7" stroke="#8b6161" stroke-width="4"/>');
  return (t: number) => {
    const u = unit((t - .45) / 1.2);
    breath(562 + u * 172, 262 - u * 144, .24 + .91 * u, -u * 16, reduced ? 0 : .87 * Math.sin(Math.PI * u));
  };
}

export function glints(art: HTMLElement) {
  const { mark, reduced } = layer(art);
  const stars = [mark(star), mark(star), mark(star)];
  return (t: number) => stars.forEach((draw, i) => {
    const u = t - .14 - i * .14;
    const size = reduced ? 1 : pop(u) * (.82 + .18 * Math.cos(6 * u));
    draw([913, 973, 1041][i], [132, 234, 164][i], [1, .64, .48][i] * size);
  });
}
