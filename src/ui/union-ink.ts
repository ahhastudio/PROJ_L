import { CLASS_ORDER, type ClassId } from '../sim/types';
import { formation } from '../formation';
import { cutActTime, DUO_THRUST, SQUAD_CUT, type LaunchBeat } from '../spectacle';
import { IGNITE_DIVE, landAt } from '../union-cinema';
import type { SpectacleView } from '../render/spectacle-view';
import type { Party } from '../render/actors';
import shout from './cinema/haat.svg';
import './union-ink.css';

const lines: Record<ClassId, string> = {
  sword: '귀찮아…', archer: '딱 한 발만!', mage: '아이고, 허리…', priest: '얼른 끝내죠.',
};

// 정면에서 본 대형. 마무리 영웅을 바꿔도 같은 캐릭터를 가리킨다.
export function speechOrder(cast: readonly ClassId[]): ClassId[] {
  const pos = formation(CLASS_ORDER.filter(c => c !== cast[0] && cast.includes(c)));
  return [...cast].sort((a, b) => (pos.get(b)?.x ?? 0) - (pos.get(a)?.x ?? 0));
}

// 화면상 타격을 0초로 둔다. 2인은 손바닥 빛, 3인은 주인공의 무기, 4인은 신수가 칸을 찢는 순간.
export function shoutTime(count: number, panels: number, total: number, beat: LaunchBeat, strike: number): number {
  if (count === 3) return beat.phase === 'beat' ? beat.elapsed - strike : -Infinity;
  const at = count === 2 ? DUO_THRUST.out : SQUAD_CUT.guardian;
  return (panels - cutActTime(count, at)) * total;
}

const ramp = (x: number) => Math.max(0, Math.min(1, x));

export type PreviewStyle = 'action' | 'lines' | 'speech' | 'off';

interface AttackLayer extends HTMLElement {
  paint(count: number, lead: ClassId, seconds: number, hit: number, letters: boolean, fusion: number): void;
  clear(): void;
}

/** 타격 직전은 음수, 잔상은 양수. 컷인이 회수된 후에도 마지막 발사 시점을 유지한다. */
export class ImpactClock {
  private at?: number;

  sample(count: number, view: Pick<SpectacleView, 'panelProgress' | 'cutIn'>,
         beat: LaunchBeat, strike: number, seconds: number): number {
    if (count === 1) return seconds - strike;
    if (this.at === undefined) {
      const offset = count === 3 && beat.phase === 'cut'
        ? view.cutIn.elapsed - view.cutIn.total - strike
        : shoutTime(count, view.panelProgress, view.cutIn.total, beat, strike);
      if (offset < 0) return offset;
      this.at = seconds - offset;
    }
    return seconds - this.at;
  }
}

export class ActionPreview {
  private readonly layer = document.createElement('attack-ink') as AttackLayer;
  private readonly clock = new ImpactClock();
  private skipped = false;
  private joinTime = Infinity;

  constructor(parent: HTMLElement, private readonly cast: readonly ClassId[], private readonly letters: boolean) {
    parent.append(this.layer);
  }

  joined(seconds: number): void {
    this.joinTime = seconds;
  }

  skip(): void {
    this.skipped = true;
    this.layer.clear();
  }

  frame(view: SpectacleView, beat: LaunchBeat, strike: number, _party: Party, seconds: number): void {
    if (this.skipped) return;
    const hit = this.clock.sample(this.cast.length, view, beat, strike, seconds);
    this.layer.paint(this.cast.length, this.cast[0], seconds, hit, this.letters, seconds - this.joinTime);
  }
}

/** 한국어 컷씬 시안. 별도 타이머 없이 컷인·발사와 같은 프레임을 쓴다. */
export class UnionInk {
  private readonly root = document.createElement('div');
  private readonly cry = new Image();
  private readonly bubbles: { el: HTMLElement; start: number; angle: number }[];
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private skipped = false;

  constructor(parent: HTMLElement, private readonly cast: readonly ClassId[]) {
    this.root.className = 'union-ink';
    this.root.dataset.count = String(cast.length);
    this.root.hidden = true;
    this.bubbles = speechOrder(cast).map((cls, i) => {
      const el = document.createElement('span');
      el.className = 'union-speech ' + cls;
      el.textContent = lines[cls];
      el.style.setProperty('--slot', String(i));
      this.root.append(el);
      const order = cast.indexOf(cls);
      return { el, start: order === 0 ? .06 : landAt(order - 1) + .06, angle: i % 2 ? 4 : -5 };
    });
    this.cry.className = 'union-shout';
    this.cry.alt = '하앗!!';
    this.cry.src = shout;
    this.root.append(this.cry);
    parent.append(this.root);
  }

  skip(): void {
    this.root.hidden = true;
    this.skipped = true;
  }

  frame(view: SpectacleView, beat: LaunchBeat, strike: number, party: Party): void {
    if (this.skipped) return;
    const ignition = view.ignition;
    if (ignition !== null && ignition < IGNITE_DIVE) {
      // 투덜거릴 때는 평소 표정. 마지막 카메라 돌진 직전에 모두 입을 다문다.
      const t = view.cutIn.sinceStart;
      const fade = ramp((IGNITE_DIVE - ignition) / .072);
      if (fade > .5) party.setExpression(this.cast, null);
      this.root.hidden = false;
      this.cry.hidden = true;
      for (const { el, start, angle } of this.bubbles) {
        const u = ramp((t - start) / .14);
        el.hidden = !u;
        if (!u) continue;
        const size = this.still ? 1 : (1 + 2.5 * (u - 1) ** 3 + 1.5 * (u - 1) ** 2) * (.72 + .28 * fade);
        el.style.opacity = String(fade * ramp(u * 3));
        el.style.transform = `translate(-50%,-50%) rotate(${angle}deg) scale(${size})`;
      }
      return;
    }
    const dt = shoutTime(this.cast.length, view.panelProgress, view.cutIn.total, beat, strike);
    if (dt < -.18 || dt > .28) {
      this.root.hidden = true;
      return;
    }
    this.root.hidden = this.cry.hidden = false;
    for (const { el } of this.bubbles) el.hidden = true;
    const hit = ramp((dt + .18) / .14), gone = ramp((dt - .16) / .12);
    const scale = this.still ? 1 : .96 - .65 * (1 - hit) ** 3 + .14 * Math.exp(-Math.abs(dt) * 19) + .22 * gone;
    this.cry.style.opacity = String(ramp(4 * hit) * (1 - gone));
    this.cry.style.transform = `translate(-50%,-50%) rotate(-9deg) scale(${scale})`;
  }
}
