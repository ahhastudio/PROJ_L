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

const star = '<path d="M0 -55Q5 -5 37 0Q5 6 0 52Q-6 6 -37 0Q-6 -6 0 -55Z" fill="#fffcce" stroke="#ed9c32" stroke-width="6"/>';

export { unit, pop, layer, star };
