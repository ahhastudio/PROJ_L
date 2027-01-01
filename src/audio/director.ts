import { SQUAD_CUT, TRIO_STRIKES } from '../spectacle';
import { RUSH_SECONDS } from '../team-rush';
import type { Attacker, ClassId, RelicDef } from '../sim/types';
import type { Cue, SoundOutput } from './mixer';

export const calls = { sword: 'tiger', archer: 'dragon', mage: 'phoenix', priest: 'tortoise' } as const;
const cuts: Record<number, [number, Cue][]> = {
  2: [[.26, 'echo'], [.58, 'lock'], [.78, 'roar']],
  3: [[TRIO_STRIKES[0], 'rush'], [TRIO_STRIKES[1], 'rush'], [TRIO_STRIKES[2], 'roar']],
  4: [[.19, 'echo'], [SQUAD_CUT.eyes, 'lock'], [SQUAD_CUT.cry, 'roar']],
};
// 귀한 것부터. 꿈방울과 제단에서는 터지는 소리 뒤에 오르골, 큰 상대에게서는 팡파르가 울린다.
const relicCues = [['legendary', 'relicLegendary'], ['epic', 'relicEpic'], ['rare', 'relicRare'], ['common', 'relicCommon']] as const;
const weight = { hit: .14, pop: .27, boss: .53, wood: .21, stone: .17, house: .4, pulse: .24, blast: .39 };
export type Impact = keyof typeof weight;
type Strike = { key: Impact; volume: number; pan: number };

/** 월드 좌표를 현재 카메라 초점과 시선 기준으로 환산한다. */
export function position(dx: number, dy: number, bearing: number): { volume: number; pan: number } {
  const pan = (dx * Math.cos(bearing) - dy * Math.sin(bearing)) / 14;
  return { volume: 1 / (1 + (dx * dx + dy * dy) / 625), pan: Math.max(-.9, Math.min(.9, pan)) };
}

/** sim 배속과 무관하게 실제 화면에 나타나는 사건에 맞춰 재생한다. */
export class SoundDirector {
  private readonly impacts = new Map<string, Strike>();
  private falls = 0;
  private charged = false;
  private nextCut = 0;
  private shot = -1;
  private variant = 0;

  private readonly rung = new Set<string>();

  constructor(private readonly out: SoundOutput) {}

  /** 새로 찾은 유물을 알린다. 이름이 두 번 떠도 한 번만 울리고, 함께 찾았으면 가장 귀한 것만 울린다. */
  relics(found: readonly RelicDef[]): void {
    const fresh = found.filter(r => !this.rung.has(r.id));
    for (const r of fresh) this.rung.add(r.id);
    const cue = relicCues.find(([rarity]) => fresh.some(r => r.rarity === rarity));
    if (cue) this.out.play(cue[1], .62);
  }

  /** 새 게임에서는 같은 유물이 다시 울린다. */
  forgetRelics(): void { this.rung.clear(); }

  startCut(): void {
    this.nextCut = 0;
    this.shot = -1;
    this.out.play('slice', .42);
  }

  skipCut(): void { this.nextCut = Infinity; }

  cut(count: number, progress: number, members: readonly ClassId[] = []): void {
    const marks = cuts[count];
    // 프레임을 건너뛰면 지난 소리를 몰아 틀지 않고 가장 최근 박자만 맞춘다.
    let cue: Cue | undefined;
    while (marks?.[this.nextCut] && progress >= marks[this.nextCut][0]) cue = marks[this.nextCut++][1];
    if (count === 3 && cue === 'rush') {
      const left = this.nextCut === 1;
      this.out.play(cue, .43, left ? 1.16 : 1.34, left ? -.48 : .48);
      // 동료가 제 무기로 한 방 쏜다
      const own = members[this.nextCut - 1];
      if (own) this.out.play(own, .6, 1, left ? -.48 : .48);
    } else if (cue) this.out.play(cue, cue === 'roar' ? .52 : .41, count === 4 ? .89 : 1);
  }

  beasts(seconds: number, members: readonly ClassId[]): void {
    const shot = seconds >= RUSH_SECONDS + .45 ? 2 : seconds >= RUSH_SECONDS ? 1 : 0;
    if (this.shot === shot) return;
    this.shot = shot;
    // 한꺼번에 울부짖는다: 수가 늘어도 소리가 뭉개지지 않게 저마다 낮추고 좌우로 벌린다
    if (shot === 0) members.forEach((cls, i) => this.out.play(calls[cls], .56 / Math.sqrt(members.length) + .06, 1, members.length < 2 ? 0 : -.4 + .8 * i / (members.length - 1)));
    else this.out.play(shot === 1 ? 'assemble' : 'rush', .43);
  }

  fire(cls: Attacker, count: number, support = false, automatic = false): void {
    const cue = cls !== 'union' ? cls : count === 2 ? 'duo' : count === 3 ? 'trio' : 'union';
    const gain = support ? .19 : cls === 'union' ? .65 : .46;
    this.out.play(cue, automatic ? gain * .3 : gain);
  }

  /** 날고 있는 큰 한 방의 사람 수: 많을수록 바람이 두껍고 낮다 */
  private crew = 1;
  private airborne = false;

  /** 끝까지 모은 한 발이나 합동기가 나가는 순간: 무기 소리 밑에 폭발과 긴 울림을 깐다. 사람이 많을수록 두껍고 낮고 길다. */
  blow(cls: Attacker, members: readonly ClassId[] = []): void {
    const n = Math.max(1, members.length), out = this.out, layer = (after: number, key: Cue, volume: number, rate: number, pan = 0) => out.layer?.(after, key, volume, rate, pan);
    this.crew = n;
    this.airborne = false;
    if (n < 2) {
      if (cls !== 'union') layer(0, cls, .66, .92);
      layer(0, 'blast', .44, .62);
      layer(.04, 'rush', .34, .9);
      out.duck?.(.45);
      return;
    }
    layer(0, n === 2 ? 'duo' : n === 3 ? 'trio' : 'union', .74 + .06 * n, 1);
    members.forEach((m, i) => layer(.035 * i, m, .34, .9, -.5 + i / (n - 1)));
    layer(0, 'blast', .42 + .08 * n, .7 - .05 * n);
    layer(.03, 'castle', .2 + .13 * n, .95 - .06 * n);
    if (n > 2) layer(.12, 'pack', .3, .85);
    if (n > 3) layer(.08, 'roar', .42, .62);
    out.duck?.(.4 + .25 * n);
  }

  /** 날아간 큰 한 방이 멎으며 터지는 마무리 */
  land(members: number): void {
    const union = members > 1, out = this.out;
    out.layer?.(0, 'finale', union ? .85 : .5, union ? .92 : 1);
    out.layer?.(0, 'blast', union ? .4 + .08 * members : .36, union ? .55 : .64);
    if (union) out.layer?.(.05, 'castle', .25 + .12 * members, .74);
    out.duck?.(union ? 1.1 : .5);
  }

  /** 같은 프레임에서 재질·몬스터·폭발별로 가장 선명한 한 건만 남긴다. */
  impact(key: Impact, dx: number, dy: number, bearing: number, automatic = false): void {
    const group = key === 'hit' || key === 'pop' || key === 'boss' ? 'foe'
      : key === 'pulse' || key === 'blast' ? 'magic' : 'prop';
    const gain = weight[key] * (automatic ? .3 : 1);
    if (key === 'pop' && dx * dx + dy * dy < 625) this.falls++;
    const prev = this.impacts.get(group);
    if (prev && prev.volume >= gain) return;
    const at = position(dx, dy, bearing);
    const volume = gain * at.volume;
    if (volume < .035 || (prev && prev.volume >= volume)) return;
    this.impacts.set(group, { key, volume, pan: at.pan });
  }

  frame(charge: number, speed: number, quiet: boolean): void {
    if (charge >= 1 && !this.charged) this.out.play('ready', .26);
    this.charged = charge >= 1;
    this.out.sustain('charge', charge > 0 ? .055 + .095 * charge : 0, .82 + charge * .52);
    const wind = Math.min(1, speed / 500);
    if (speed > 0) this.airborne = true;
    else if (this.airborne) { this.airborne = false; this.crew = 1; }
    this.out.sustain('flight', speed > 0 ? (.066 + wind * .064) * (1 + .75 * (this.crew - 1)) : 0, (.88 + .48 * wind) * (1 - .1 * (this.crew - 1)));
    for (const { key, volume, pan } of this.impacts.values()) {
      // 별도 음높이 순환으로 게임 난수열은 그대로 유지한다.
      this.variant = (this.variant + 7) % 19;
      this.out.play(key === 'pop' && this.falls >= 6 ? 'raidBreak' : key, volume * (quiet ? .6 : 1), .91 + this.variant * .01, pan);
    }
    this.falls = 0;
    this.impacts.clear();
  }
}
