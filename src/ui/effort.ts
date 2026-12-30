import { CLASS_ORDER, type ClassId } from '../sim/types';
import type { HudView } from './hud';
import { exertion } from './exertion-face';

export const bustUrl = (cls: ClassId): string => new URL(`./portraits/bust/${cls}_0.webp`, import.meta.url).href;
interface Seat { face: HTMLImageElement }

export class Effort {
  private readonly layer = document.createElement('canvas');
  private readonly pen = this.layer.getContext('2d');
  private readonly quiet = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly flush = new Image();
  private rounds = -1;
  private worker: ClassId | null = null;
  private heat = 0;
  private strain = 0;
  private since = 1;
  private phase = 0;
  private painted = '';

  constructor(private readonly seats: Record<ClassId, Seat>) {
    this.layer.width = this.layer.height = 256;
    this.layer.className = 'hud-effort';
    this.layer.setAttribute('aria-hidden', 'true');
    this.flush.onload = () => { this.painted = ''; };
  }

  update(dt: number, main: ClassId | null, view: HudView['rounds']): void {
    if (this.worker !== main || !view) this.rest();
    if (!view || !main || !this.pen) return;
    const { size, left, filling } = view;
    // Keep the colour through the first couple of breaths, then cool as the
    // magazine refills. A partial reload should not cut off a breath either.
    const spent = 1 - left / Math.max(1, size);
    const recovery = Math.min(1, Math.max(0, ((filling ?? 0) - .18) / .82));
    const load = Math.min(spent, 1 - recovery * recovery * (3 - 2 * recovery));
    const seat = this.seats[main];
    if (!this.worker) {
      this.worker = main;
      this.flush.src = new URL(`./portraits/bust/${main}_0_hot.webp`, import.meta.url).href;
      this.heat = load;
      seat.face.after(this.layer);
    }
    this.since += dt;
    if (left < this.rounds) {
      this.since = 0;
      if (!left) this.phase = 0;
    }
    this.rounds = left;
    const still = this.quiet.matches;
    this.heat += (load - this.heat) * (1 - Math.exp(-10 * dt));
    const demand = left === 0 ? Math.min(1, load * 1.5) : load * .87;
    this.strain += (demand - this.strain) * (1 - Math.exp(-11 * dt));
    const push = still ? 0 : Math.max(0, 1 - this.since / .29) ** 2;
    if (Math.max(this.heat, this.strain, push) < .015) {
      if (this.layer.style.opacity !== '0') this.clear(seat);
      this.phase = 0;
      return;
    }

    // 0.6 Hz at first, up to two short breaths a second when completely spent.
    if (!still) this.phase = (this.phase + dt * (.56 + 1.52 * this.strain)) % 1;
    const puff = still ? .54 : .5 - .5 * Math.cos(this.phase * Math.PI * 2);
    const key = [this.heat, push, this.strain, this.phase].map(v => Math.round(v * 40)).join(',') + still;
    if (key === this.painted) return;
    this.painted = key;
    exertion(this.pen, main, this.flush, this.heat, push, this.strain, puff, still ? 0 : this.phase);
    this.layer.style.opacity = '1';
    const lift = this.strain * (5.6 * puff - 3) + push * 1.35;
    const tilt = this.strain * (puff * 2 - .6) - push * 1.4;
    const move = `translateY(${lift.toFixed(2)}%) rotate(${tilt.toFixed(2)}deg)`;
    seat.face.style.transform = this.layer.style.transform = still ? '' : move;
  }

  private clear(seat: Seat): void {
    this.layer.style.opacity = '0';
    seat.face.style.transform = this.layer.style.transform = this.painted = '';
  }

  private rest(): void {
    if (!this.worker) return;
    this.clear(this.seats[this.worker]);
    this.layer.remove();
    this.rounds = -1; this.heat = this.strain = this.phase = 0; this.since = 1; this.worker = null;
  }
}

export const seatsOf = (slots: Record<ClassId, { box: HTMLElement }>): Record<ClassId, Seat> =>
  Object.fromEntries(CLASS_ORDER.map(c => [c, { face: slots[c].box.querySelector('img')! }])) as Record<ClassId, Seat>;
