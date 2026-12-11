// 조각보 이불이 아래에서 올라와 장면을 덮었다가 다시 내려간다(HUD 아래). 움직임은 chase.ts의 Blanket.
import { Blanket } from '../chase';

const INK = '#2b1a20', NS = 'http://www.w3.org/2000/svg';
const PATCHES = ['#5b7fd6', '#f2c14e', '#7cbf6b', '#e8776a', '#8f6fc9', '#5fb8c4', '#f2a65a', '#6a8fe0', '#e58fb0'];
const STAR = 'M0-30 L8.5-10 30-9 13 5 19 26 0 14 -19 26 -13 5 -30-9 -8.5-10Z';
const MOON = 'M10-28 A28 28 0 1 0 10 28 A22 22 0 1 1 10-28Z';
const HEART = 'M0 24 C-38-4-20-30 0-12 C20-30 38-4 0 24Z';

export class BlanketLayer {
  private readonly blanket = new Blanket();
  private readonly svg: SVGSVGElement;
  private readonly cloth: SVGGElement;
  private readonly body: SVGPathElement;
  private readonly hem: SVGPathElement;
  private readonly snore: SVGTextElement[] = [];
  private asleepFor = 0;
  private time = 0;

  constructor(private readonly parent: HTMLElement) {
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:none;z-index:3;overflow:hidden;';
    // 조각 아홉 장을 이어 붙인 무늬: 칸마다 바느질 자국과 별·달·하트
    const S = 130;
    const cells = PATCHES.map((c, i) => {
      const x = (i % 3) * S, y = Math.floor(i / 3) * S;
      const art = i % 2 ? '' : `<path transform="translate(${x + S / 2} ${y + S / 2}) rotate(${i * 25 - 20}) scale(.95)" d="${[STAR, MOON, HEART][(i / 2) % 3]}" fill="#fff6dc" opacity=".85"/>`;
      return `<rect x="${x}" y="${y}" width="${S}" height="${S}" fill="${c}"/><rect x="${x + 9}" y="${y + 9}" width="${S - 18}" height="${S - 18}" rx="10" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="4" stroke-dasharray="12 9"/>${art}`;
    }).join('');
    this.svg.innerHTML = `<defs><pattern id="blanket-quilt" width="${S * 3}" height="${S * 3}" patternUnits="userSpaceOnUse" patternTransform="rotate(-6)">${cells}</pattern></defs><g><path fill="url(#blanket-quilt)" stroke="${INK}" stroke-width="10"/><path fill="#fff6e6" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/></g>`;
    this.cloth = this.svg.querySelector('g')!;
    [this.body, this.hem] = this.cloth.querySelectorAll('path');
    for (let i = 0; i < 3; i++) {
      const z = document.createElementNS(NS, 'text');
      for (const [k, v] of Object.entries({ fill: '#fff', stroke: INK, 'stroke-width': '12', 'stroke-linejoin': 'round', 'paint-order': 'stroke', 'font-weight': '900', 'font-family': 'sans-serif', 'text-anchor': 'middle' })) z.setAttribute(k, v);
      z.textContent = 'Z';
      this.snore.push(z);
      this.svg.append(z);
    }
    parent.prepend(this.svg);
  }

  close(): void { this.blanket.close(); }
  reopen(): void { this.blanket.reopen(); }

  update(dt: number): void {
    this.blanket.update(dt);
    const k = this.blanket.open;
    this.svg.style.display = k >= 1 ? 'none' : 'block';
    if (k >= 1) { this.asleepFor = 0; return; }
    this.time += dt;
    const w = this.parent.clientWidth, h = this.parent.clientHeight;
    const hem = h * 0.15, wave = h * 0.045;
    // 다 덮으면 흰 이불깃까지 화면 위로 넘어간다
    this.cloth.setAttribute('transform', `translate(0 ${(-hem - wave * 3 + k * (h + hem + wave * 6)).toFixed(1)})`);
    const edge = (at: number, phase: number): string => {
      let d = '';
      for (let i = 0; i <= 24; i++) {
        const u = i / 24;
        const y = at + Math.sin(u * 9 + this.time * 5 + phase) * wave + Math.sin(u * Math.PI) * -wave;
        d += `${i ? 'L' : 'M'}${(u * (w + 40) - 20).toFixed(1)} ${y.toFixed(1)} `;
      }
      return d;
    };
    const top = edge(0, 0), fold = edge(hem, 0.7);
    this.body.setAttribute('d', `${fold}V${h * 1.6} H-20 Z`);
    this.hem.setAttribute('d', `${top}${fold.replace('M', 'L').split('L').filter((s) => s.trim()).reverse().map((s) => `L${s}`).join('')}Z`);
    this.asleepFor = this.blanket.covered ? this.asleepFor + dt : 0;
    this.snore.forEach((z, i) => {
      const s = Math.min(1, Math.max(0, (this.asleepFor - i * 0.1) / 0.14));
      z.style.display = s > 0 ? '' : 'none';
      z.setAttribute('font-size', String(h * (0.12 + 0.05 * i) * s));
      z.setAttribute('x', String(w * (0.43 + 0.075 * i)));
      z.setAttribute('y', String(h * (0.62 - 0.12 * i)));
    });
  }
}
