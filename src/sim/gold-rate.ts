import { CLASS_ORDER, type Attacker, type ClassId } from './types';

/** 최근 WINDOW초 동안 영웅마다 번 골드를 1초 칸으로 모아 초당 평균을 낸다. 저장하지 않는다. */
export const GOLD_RATE_WINDOW = 30;

/** 골드를 버는 식구: 네 영웅과 고양이, 광부 */
export type Earner = ClassId | 'cat' | 'miner';
const EARNERS: readonly Earner[] = [...CLASS_ORDER, 'cat', 'miner'];

export class GoldRate {
  private readonly bins = new Float64Array(EARNERS.length * GOLD_RATE_WINDOW);
  private time = 0;
  private second = 0;

  /** 시간을 흘린다. 지난 칸은 비운다. */
  tick(dt: number): void {
    if (!(dt > 0)) return;
    this.time += dt;
    const now = Math.floor(this.time);
    for (let s = this.second + 1; s <= Math.min(now, this.second + GOLD_RATE_WINDOW); s++) {
      for (let c = 0; c < EARNERS.length; c++) this.bins[c * GOLD_RATE_WINDOW + s % GOLD_RATE_WINDOW] = 0;
    }
    this.second = now;
  }

  /** 쓰러뜨린 영웅에게 골드를 적는다. 합동기는 함께한 영웅들이 나눈다. */
  add(by: Attacker | 'defense' | 'cat' | 'miner', gold: number, members?: readonly ClassId[]): void {
    if (by === 'defense' || !(gold > 0)) return;
    const who = by === 'union' ? (members?.length ? members : []) : [by];
    for (const c of who) {
      const i = EARNERS.indexOf(c);
      if (i >= 0) this.bins[i * GOLD_RATE_WINDOW + this.second % GOLD_RATE_WINDOW] += gold / who.length;
    }
  }

  /** 영웅별 초당 골드. 시작한 지 WINDOW초가 안 됐으면 지난 시간으로 나눈다. */
  rates(): Record<Earner, number> {
    const span = Math.max(1, Math.min(GOLD_RATE_WINDOW, this.time));
    const out = {} as Record<Earner, number>;
    EARNERS.forEach((c, i) => {
      let sum = 0;
      for (let k = 0; k < GOLD_RATE_WINDOW; k++) sum += this.bins[i * GOLD_RATE_WINDOW + k];
      out[c] = sum / span;
    });
    return out;
  }

  reset(): void {
    this.bins.fill(0);
    this.time = this.second = 0;
  }
}
