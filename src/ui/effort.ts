// 이어서 공격할 수 있는 횟수를 주인공의 얼굴로 보인다: 공격할 때마다 이를 악물며 얼굴이 빨개지고 땀이 튀다가, 다 쓰면 입을 벌리고 헥헥거린다.
// 다시 채우는 동안 숨이 잦아들며 얼굴빛이 돌아온다. 그림은 게임 속 영웅의 표정을 찍은 것이다.
import { CLASS_ORDER, type ClassId } from '../sim/types';
import type { HudView } from './hud';

/** 표정 칸: 0 졸림, 2 숨을 들이쉼, 3 악문 이, 4 숨을 내쉼 */
const MOODS = [0, 2, 3, 4] as const;
type Mood = typeof MOODS[number];
export const bustUrl = (cls: ClassId, mood: Mood = 0, hot = false): string => new URL(`./portraits/bust/${cls}_${mood}${hot ? '_hot' : ''}.webp`, import.meta.url).href;

const SQUINT = .34, SWEAT = 550;
const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Seat { box: HTMLElement; face: HTMLImageElement }

export class Effort {
  private readonly hot = new Image();
  private readonly kept: HTMLImageElement[] = [];
  private keptFor: ClassId | null = null;
  private rounds = -1;
  private worker: ClassId | null = null;
  private heat = 0;
  private tired = 0;
  private squint = 9;
  private relief = 9;
  private breath = 0;
  private panting = false;
  private seed = 0;

  constructor(private readonly seats: Record<ClassId, Seat>) {
    this.hot.alt = '';
    this.hot.draggable = false;
    this.hot.className = 'hud-flush';
  }

  update(dt: number, main: ClassId | null, view: HudView['rounds']): void {
    if (!view || !main) { if (this.rounds >= 0) this.rest(); return; }
    this.squint += dt; this.relief += dt;
    const { size, left } = view, full = view.filling === null ? left : Math.max(left, view.filling * size), used = 1 - full / Math.max(1, size);
    if (this.rounds < 0 || this.worker !== main) {
      this.rest();
      this.heat = used;
      this.keep(main);
      this.seats[main].face.after(this.hot);
    } else if (left < this.rounds) {
      this.squint = 0;
      for (let i = 0; i < (used > .5 ? 3 : 1); i++) this.sweat(main);
    }
    if (this.panting && left > 0 && this.worker === main) this.relief = 0;
    this.rounds = left; this.worker = main; this.panting = left === 0;
    this.heat += (used - this.heat) * (1 - Math.exp(-9 * dt));
    this.tired += ((this.panting ? 1 : 0) - this.tired) * (1 - Math.exp(-12 * dt));
    if (this.panting) {
      // 처음엔 가쁘게, 채워질수록 느리게 쉰다
      const before = this.breath;
      this.breath += dt * (2.3 - 1.2 * (1 - used));
      if (Math.floor(before * .5) < Math.floor(this.breath * .5)) this.sweat(main);
      if (Math.floor(before + .5) < Math.floor(this.breath + .5)) this.puff(main);
    } else this.breath = 0;
    this.draw(this.seats[main], main);
  }

  private draw({ box, face }: Seat, main: ClassId): void {
    const puff = this.tired * (.5 - .5 * Math.cos(this.breath * Math.PI * 2)), still = calm();
    const mood: Mood = this.panting ? puff > .45 ? 4 : 2 : this.squint < SQUINT ? 3 : 0;
    const cold = bustUrl(main, mood), hot = bustUrl(main, mood, true);
    if (!face.src.endsWith(cold)) face.src = cold;
    if (!this.hot.src.endsWith(hot)) this.hot.src = hot;
    this.hot.style.opacity = (Math.max(0, Math.min(1, this.heat)) ** .85 * .92).toFixed(3);
    const swell = still ? 1 : 1 / (1 - .07 * puff), scale = `${(1 + (swell - 1) * .4).toFixed(3)} ${swell.toFixed(3)}`;
    face.style.scale = this.hot.style.scale = scale;
    const strain = still || this.squint > SQUINT ? 0 : (1 - this.squint / SQUINT) * (.02 + .035 * this.heat) * Math.sin(this.squint * 90);
    box.style.rotate = strain ? `${strain.toFixed(4)}rad` : '';
    box.style.scale = still || this.relief > .3 ? '' : (1 + .07 * Math.sin(this.relief / .3 * Math.PI)).toFixed(3);
  }

  /** 표정이 바뀔 때 빈 칸이 비치지 않게 그림을 미리 받아 둔다. */
  private keep(main: ClassId): void {
    if (this.keptFor === main) return;
    this.keptFor = main;
    this.kept.length = 0;
    for (const mood of MOODS) for (const hot of [false, true]) {
      const image = new Image();
      image.src = bustUrl(main, mood, hot);
      void image.decode().catch(() => undefined);
      this.kept.push(image);
    }
  }

  private fly(main: ClassId, cls: string, vars: Record<string, string>, life: number): void {
    if (calm()) return;
    const e = document.createElement('i');
    e.className = cls;
    e.setAttribute('aria-hidden', 'true');
    for (const [k, v] of Object.entries(vars)) e.style.setProperty(k, v);
    this.seats[main].box.append(e);
    setTimeout(() => e.remove(), life);
  }

  private sweat(main: ClassId): void {
    const n = this.seed++, side = n & 1 ? 1 : -1, r = n * .618 % 1;
    this.fly(main, 'hud-sweat', { '--side': String(side), '--x': `${side * (17 + 15 * r)}px`, '--up': `${-20 - 12 * r}px`, '--y': `${21 + 10 * r}px`, '--s': (.85 + .35 * r).toFixed(2) }, SWEAT);
  }

  private puff(main: ClassId): void { this.fly(main, 'hud-puff', {}, 520); }

  private rest(): void {
    if (this.worker) {
      const { box, face } = this.seats[this.worker];
      face.src = bustUrl(this.worker);
      face.style.scale = box.style.rotate = box.style.scale = '';
    }
    this.hot.remove();
    this.rounds = -1; this.heat = this.tired = this.breath = 0; this.squint = this.relief = 9; this.panting = false; this.worker = null;
  }
}

export const seatsOf = (slots: Record<ClassId, { box: HTMLElement }>): Record<ClassId, Seat> =>
  Object.fromEntries(CLASS_ORDER.map((c) => [c, { box: slots[c].box, face: slots[c].box.querySelector('img')! }])) as Record<ClassId, Seat>;
