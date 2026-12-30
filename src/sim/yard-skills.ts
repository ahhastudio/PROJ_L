// 습격 스킬을 마당에서 쓴다: 큰 휘두르기와 밀치기, 튕기는 화살과 사거리, 불타는 땅과 들불, 왕국 기사.
// 마당에서 쏜 공격(동료, 자동 공격, 다 모으지 않은 공격)에만 듣고, 가득 모아 쫓아가는 공격은 곧게 날아간다.
import { toWorld } from './field';
import { killMonster } from './projectiles';
import type { RunSim } from './run';
import type { GameData, Launch, Monster, PartyStats, SimEvent } from './types';
import { shove, YardFires } from './yard-hazards';
import { ARRIVAL_RANGE, type YardVisitors } from './yard-visitors';

/** 튕기기 전에 꿰뚫는 마릿수, 튕긴 화살이 꿰뚫는 마릿수, 다음 마물을 찾는 거리(m) */
const BOUNCE_AFTER = 3, BOUNCE_NEXT = 2, BOUNCE_NEAR = 4, BOUNCE_FAR = 26;
const KNIGHT_EVERY = .85, KNIGHT_REACH = 34;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** heading: 처음 쏜 방위(튕겨도 이쪽으로 나아간다), side: 지난번에 꺾은 쪽 */
interface Bounce { hits: number; left: number; after: number; side: number; heading: number }

export class YardSkills {
  readonly fires = new YardFires();
  /** 튕긴 화살을 새로 날린다. 못 날리면 undefined */
  spawn?: (launch: Launch, stats: PartyStats) => RunSim | undefined;
  /** 튕긴 자리: 떠난 곳에서 튕긴 곳까지 */
  onBounce?: (x0: number, y0: number, x1: number, y1: number) => void;
  onKnight?: (e: Extract<SimEvent, { type: 'relic' }>) => void;
  onStrike?: (m: Monster, bearing: number, share: number) => void;
  private swings = 0;
  private knightWait = 0;
  private post: number | null = null;
  private readonly bounces = new WeakMap<RunSim, Bounce>();

  constructor(private readonly data: GameData) {}

  /** 마당에서 떠나는 한 발을 벼린다. */
  sharpen(run: RunSim, launch: Launch, s: PartyStats): void {
    run.relics.spreads = true;
    if (s.main === 'sword' && s.sword.raidSwing && ++this.swings % 5 === 0) { run.might = 1 + s.sword.raidSwing; run.swing = 1.5; }
    if (s.main !== 'archer') return;
    run.might *= s.archer.raidRange ?? 1;      // 힘이 다할 때까지 날아가므로 힘이 곧 사거리다
    if (s.archer.raidBounce && !launch.sky) this.bounces.set(run, { hits: 0, left: s.archer.raidBounce, after: Math.min(BOUNCE_AFTER, run.quota ?? BOUNCE_AFTER), side: 0, heading: launch.bearing });
  }

  /** 마당에서 떠난 한 발이 맞히고 터진 뒤. */
  after(run: RunSim, launch: Launch, s: PartyStats, events: readonly SimEvent[], yard: YardVisitors): void {
    if (run.union || run.cat) return;
    for (const e of events) {
      if (e.type === 'hit') {
        const m = run.monsters[e.monsterId];
        if (!m?.visitor) continue;
        if (s.main === 'sword' && s.sword.raidShove && m.alive) shove(yard.guests, m, launch.ox, launch.oy, s.sword.raidShove);
        const b = this.bounces.get(run), shot = run.projectiles[0];
        if (b && shot && e.projId === shot.id && ++b.hits >= b.after && this.ricochet(run, launch, s, b, m, yard)) this.bounces.delete(run);
      }
      if (e.type !== 'explode' || s.main !== 'mage' || !s.mage.raidScorch || e.pulse) continue;
      const p = run.projectiles.find((q) => q.id === e.projId);
      if (!p) continue;
      const { wx, wy } = toWorld(e.d, e.x, p.ox, p.oy, p.bearing);
      if (Math.hypot(wx, wy) < ARRIVAL_RANGE) this.fires.add(wx, wy, e.radius, .25 * (p.full || p.power), s.mage.raidScorch);
    }
  }

  /** 화살이 앞쪽 비스듬히 있는 다음 마물에게 튕긴다. 마땅한 마물이 없으면 가던 대로 날아간다. */
  private ricochet(run: RunSim, launch: Launch, s: PartyStats, b: Bounce, at: Monster, yard: YardVisitors): boolean {
    const shot = run.projectiles[0], far = BOUNCE_FAR * (s.archer.raidRange ?? 1);
    if (b.left <= 0 || shot.extra || !this.spawn) return false;
    let best: Monster | null = null, least = Infinity, side = 0;
    for (const { monster: m } of yard.guests) {
      const dx = m.wx - at.wx, dy = m.wy - at.wy, d = Math.hypot(dx, dy);
      if (!m.alive || d < BOUNCE_NEAR || d > far) continue;
      const off = wrap(Math.atan2(dx, dy) - b.heading), turn = Math.abs(off);
      if (turn < .3 || turn > 1.15) continue;
      // 번갈아 꺾으면 지그재그로 나아간다
      const cost = d * (Math.sign(off) === b.side ? 2 : 1);
      if (cost < least) { best = m; least = cost; side = Math.sign(off); }
    }
    if (!best) return false;
    const keep = shot.full ? Math.max(.3, Math.min(1, shot.power / shot.full)) : 1;
    const next = this.spawn({ ...launch, auto: true, ox: at.wx, oy: at.wy, bearing: Math.atan2(best.wx - at.wx, best.wy - at.wy), pitch: 0, atDragon: undefined }, s);
    if (!next) return false;
    shot.alive = false;
    next.might = run.might * keep;
    next.relics.spreads = true;
    // 튕길 때마다 한 번씩 더 맞힌다. 마지막으로 튕긴 화살은 남은 만큼 곧게 꿰뚫는다
    if (run.quota !== undefined) next.quota = Math.max(BOUNCE_NEXT, run.quota - b.hits);
    this.bounces.set(next, { hits: 0, left: b.left - 1, after: BOUNCE_NEXT, side, heading: b.heading });
    this.onBounce?.(launch.ox, launch.oy, at.wx, at.wy);
    return true;
  }

  /** 불타는 땅과 왕국 기사. 마당을 보든 멀리 쫓아가든 흐른다. */
  step(dt: number, yard: YardVisitors, stats: PartyStats, truce: boolean): SimEvent[] {
    const out: SimEvent[] = [], s = { ...stats, goldMult: stats.goldMult * this.data.balance.idle.rate };
    yard.judgment = stats.priest.raidJudgment ?? 0;
    this.fires.step(dt, yard.guests, s, out);
    this.knights(dt, yard, s, truce, out);
    return out;
  }

  /** 왕국 기사 둘이 마물이 가장 가까운 쪽 울타리에서 창을 던진다. */
  private knights(dt: number, yard: YardVisitors, s: PartyStats, truce: boolean, out: SimEvent[]): void {
    const k = s.relic?.knights, home = this.data.balance.yardRadius;
    if (!k || truce || (this.knightWait -= dt) > 0) return;
    this.knightWait = KNIGHT_EVERY;
    const first = yard.nearest(0, 0, home + KNIGHT_REACH);
    if (!first) return;
    // 마물이 크게 다른 쪽에서 올 때만 자리를 옮긴다
    const toward = Math.atan2(first.wx, first.wy);
    if (this.post === null || Math.abs(wrap(toward - this.post)) > .7) this.post = toward;
    for (const sign of [-1, 1]) {
      const { wx, wy } = toWorld(home - 2, sign * 5, 0, 0, this.post), target = yard.nearest(wx, wy, KNIGHT_REACH);
      this.onKnight?.({ type: 'relic', kind: 'knight', wx, wy, radius: 1, tx: target?.wx, ty: target?.wy });
      if (!target) continue;
      const hit = s.sword.power * k * (target.vulnerable ?? 1);
      target.hp -= hit;
      if (target.hp <= 0) killMonster(target, 'defense', s, out);
      this.onStrike?.(target, Math.atan2(target.wx - wx, target.wy - wy), Math.min(1, hit / target.maxHp));
    }
  }
}
