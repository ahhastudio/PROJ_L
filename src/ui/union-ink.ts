import type { ClassId } from '../sim/types';
import { cutActTime, DUO_THRUST, SQUAD_CUT, type LaunchBeat } from '../spectacle';
import type { SpectacleView } from '../render/spectacle-view';

// 화면상 타격을 0초로 둔다. 2인은 손바닥 빛, 3인은 주인공의 무기, 4인은 신수가 칸을 찢는 순간.
export function impactTime(count: number, panels: number, total: number, beat: LaunchBeat, strike: number): number {
  if (count === 3) return beat.phase === 'beat' ? beat.elapsed - strike : -Infinity;
  const at = count === 2 ? DUO_THRUST.out : SQUAD_CUT.guardian;
  return (panels - cutActTime(count, at)) * total;
}

export type PreviewStyle = 'action' | 'off';

interface AttackLayer extends HTMLElement {
  paint(cast: readonly ClassId[], seconds: number, hit: number, fusion: number): void;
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
        : impactTime(count, view.panelProgress, view.cutIn.total, beat, strike);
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

  constructor(parent: HTMLElement, private readonly cast: readonly ClassId[]) {
    parent.append(this.layer);
  }

  joined(seconds: number): void {
    this.joinTime = seconds;
  }

  skip(): void {
    this.skipped = true;
    this.layer.clear();
  }

  frame(view: SpectacleView, beat: LaunchBeat, strike: number, seconds: number): void {
    if (this.skipped) return;
    const hit = this.clock.sample(this.cast.length, view, beat, strike, seconds);
    this.layer.paint(this.cast, seconds, hit, seconds - this.joinTime);
  }
}
