import { burnUndead, createProjectile, stepProjectile } from './projectiles';
import { CLASS_ORDER } from './types';
import type { GameData, Launch, Monster, PartyStats, Projectile, RunResult, SimEvent } from './types';

const EPS = 1e-9;

/** 한 판: 파티의 기술을 차례로 발사하고, 모두 끝날 때까지 규칙 간격으로 진행한다. */
export class RunSim {
  readonly projectiles: Projectile[] = [];
  time = 0;
  finished = false;
  private readonly flying: ('sword' | 'archer' | 'mage')[];
  private launched = 0;
  private nextProjId = 1;
  private maxD = 0;
  private kills = 0;
  private gold = 0;

  constructor(
    private readonly data: GameData,
    private readonly stats: PartyStats,
    readonly monsters: Monster[],
    private readonly launch: Launch,
  ) {
    this.flying = CLASS_ORDER.filter(
      (c): c is 'sword' | 'archer' | 'mage' => c !== 'priest' && stats.active.includes(c),
    );
  }

  step(dt: number): SimEvent[] {
    const out: SimEvent[] = [];
    if (this.finished) return out;
    const b = this.data.balance;

    if (this.time === 0 && this.stats.active.includes('priest')) {
      out.push({ type: 'sanctuary', reach: this.stats.priest.reach });
    }
    while (this.launched < this.flying.length && this.time + EPS >= this.launched * b.launchGap) {
      const cls = this.flying[this.launched];
      const p = createProjectile(this.nextProjId++, cls, this.launch, this.stats, b, 0);
      this.projectiles.push(p);
      this.launched++;
      out.push({ type: 'launch', cls, projId: p.id });
    }

    burnUndead(this.monsters, this.stats, dt, out);
    for (const p of this.projectiles) {
      stepProjectile(p, this.monsters, this.stats, b, dt, 0, out);
      this.maxD = Math.max(this.maxD, Math.min(p.d, b.roadLength));
    }
    this.time += dt;

    for (const e of out) {
      if (e.type === 'kill') { this.kills++; this.gold += e.gold; }
    }
    const spent = this.launched >= this.flying.length && !this.projectiles.some((p) => p.alive);
    if (spent || this.time >= b.maxRunSimSeconds) {
      this.finished = true;
      out.push({ type: 'finished' });
    }
    return out;
  }

  /** 살아 있는 기술 중 가장 큰 d, 없으면 지금까지의 최대 d. */
  leadDistance(): number {
    let lead = -1;
    for (const p of this.projectiles) if (p.alive) lead = Math.max(lead, p.d);
    return lead < 0 ? this.maxD : Math.min(lead, this.data.balance.roadLength);
  }

  result(): RunResult {
    return {
      distance: this.maxD, kills: this.kills, gold: this.gold,
      demonLordKilled: this.monsters.some((m) => m.type === 'demonLord' && !m.alive),
    };
  }
}
