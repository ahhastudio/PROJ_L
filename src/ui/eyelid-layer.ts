// 졸려서 감기는 눈꺼풀이 장면을 덮었다 걷힌다(HUD 아래). 움직임은 chase.ts의 Eyelids.
import { Eyelids } from '../chase';

const LASHES = 11;
const SKIN = '#f2bd8e', CREASE = '#d99a6c', INK = '#2b1a20';

export class EyelidLayer {
  private readonly lids = new Eyelids();
  private readonly svg: SVGSVGElement;
  private readonly parts: Record<'upper' | 'lower' | 'crease' | 'rim' | 'rim2' | 'lash', SVGPathElement>;
  private readonly snore: SVGTextElement[] = [];
  private asleepFor = 0;

  constructor(private readonly parent: HTMLElement) {
    const make = <K extends 'path' | 'text'>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] => {
      const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      this.svg.append(e);
      return e;
    };
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:none;z-index:3;';
    const line = (w: number, c = INK) => ({ fill: 'none', stroke: c, 'stroke-width': String(w), 'stroke-linecap': 'round' });
    this.parts = {
      lower: make('path', { fill: SKIN }), upper: make('path', { fill: SKIN }),
      crease: make('path', line(7, CREASE)), rim2: make('path', line(9)), rim: make('path', line(16)), lash: make('path', line(11)),
    };
    for (let i = 0; i < 3; i++) {
      const z = make('text', { fill: '#fff', stroke: INK, 'stroke-width': '10', 'paint-order': 'stroke', 'font-weight': '900', 'text-anchor': 'middle' });
      z.textContent = 'Z';
      this.snore.push(z);
    }
    parent.prepend(this.svg);
  }

  close(): void { this.lids.close(); }
  reopen(): void { this.lids.reopen(); }

  update(dt: number): void {
    this.lids.update(dt);
    const k = this.lids.open;
    this.svg.style.display = k >= 1 ? 'none' : 'block';
    if (k >= 1) { this.asleepFor = 0; return; }
    const w = this.parent.clientWidth, h = this.parent.clientHeight;
    const mix = (shut: number, wide: number): number => (shut + (wide - shut) * k) * h;
    // 두 눈꺼풀의 가장자리: 다 감기면 아래로 휜 한 줄로 만난다
    const ue = mix(0.5, -0.1), uc = mix(0.86, -0.5), le = mix(0.5, 1.1), lc = mix(0.86, 1.5);
    const edge = (e: number, c: number): string => `M0 ${e} Q${w / 2} ${c} ${w} ${e}`;
    this.parts.upper.setAttribute('d', `${edge(ue, uc)} V-20 H0 Z`);
    this.parts.lower.setAttribute('d', `${edge(le, lc)} V${h + 20} H0 Z`);
    this.parts.rim.setAttribute('d', edge(ue, uc));
    this.parts.rim2.setAttribute('d', edge(le, lc));
    this.parts.crease.setAttribute('d', edge(ue - h * 0.2, uc - h * 0.2));
    let lash = '';
    for (let i = 0; i < LASHES; i++) {
      const u = 0.1 + (0.8 * i) / (LASHES - 1);
      const x = u * w, y = (1 - u) ** 2 * ue + 2 * u * (1 - u) * uc + u * u * ue;
      const long = h * (0.06 + 0.03 * Math.sin(u * Math.PI));
      lash += `M${x} ${y} q${(u - 0.5) * long} ${long * 0.6} ${(u - 0.5) * long * 2.2} ${long} `;
    }
    this.parts.lash.setAttribute('d', lash);
    this.asleepFor = this.lids.asleep ? this.asleepFor + dt : 0;
    this.snore.forEach((z, i) => {
      const s = Math.min(1, Math.max(0, (this.asleepFor - i * 0.1) / 0.14));
      z.style.display = s > 0 ? '' : 'none';
      z.setAttribute('font-size', String(h * (0.09 + 0.045 * i) * s));
      z.setAttribute('x', String(w * (0.58 + 0.075 * i)));
      z.setAttribute('y', String(h * (0.4 - 0.11 * i)));
    });
  }
}
