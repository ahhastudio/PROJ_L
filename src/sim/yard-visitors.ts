import { peacefulAt, toLocal } from './field';
import type { Population, PopulationSave } from './population';
import { Rng } from './rng';
import { monsterGold, monsterHp } from './spawn';
import type { GameData, Monster } from './types';

export type VisitorPose = 'walk' | 'wait' | 'sit' | 'chat' | 'taunt' | 'sleep' | 'startle' | 'flee';
export interface Visitor {
  monster: Monster;
  pose: VisitorPose;
  phase: number;
  yaw: number;
  speed: number;
  hop: number;
  alertTime: number;
}

interface Guest extends Visitor {
  angle: number;
  home: number;
  range: number;
  pace: number;
  delay: number;
  mood: number;
  flee: boolean;
  alert: boolean;
  napDelay: number;
  wander: number;
}

interface Obstacle { wx: number; wy: number; radius: number }
const MOODS = ['taunt', 'sleep', 'wait', 'sit', 'walk', 'wait'] as const;
const PAIRS = 48;
export const ARRIVAL_RANGE = 78;

/** 마당 무리는 들판 개체 번호를 유지한다. 습격과 일시정지 동안에는 움직이지 않는다. */
export class YardVisitors {
  readonly guests: Guest[] = [];
  private napTime = 0;
  private time = 0;
  private readonly rng = new Rng(827);

  constructor(private readonly data: GameData, obstacles: Obstacle[] = [],
    private readonly population?: Population, saved?: PopulationSave) {
    // 두 마리가 나란히 올 수 있는 빈 자리를 고른다. 길의 양 끝뿐 아니라 중간 나무·바위도 피한다.
    const open = (a: number, r: number) => {
      if (peacefulAt(a, data)) return false;
      const u = Math.sin(a), v = Math.cos(a);
      if (this.guests.some(g => Math.hypot(u * r - Math.sin(g.angle) * g.home, v * r - Math.cos(g.angle) * g.home) < 1.65)) return false;
      return !obstacles.some(o => {
        const d = Math.max(r, Math.min(ARRIVAL_RANGE, u * o.wx + v * o.wy));
        return (d * u - o.wx) ** 2 + (d * v - o.wy) ** 2 < (o.radius + .7) ** 2;
      });
    };
    const inner = data.balance.yardRadius + 2.6;
    for (let pair = 0; pair < PAIRS; pair++) {
      for (let attempt = 0; attempt < 160; attempt++) {
        const front = attempt === 0 && pair < 5;
        const a = front ? [0, -.27, .29, .025, -.04][pair] : this.rng.range(-2.25, 2.25);
        const r = inner + (front ? [0, 1.2, .4, 5, 11][pair] : this.rng.range(0, 21));
        const spread = this.rng.range(.92, 1.27) / r;
        if (!open(a - spread, r) || !open(a + spread, r)) continue;
        const start = Math.max(22, r + (front ? 5 + pair * 2 : this.rng.range(4, 37)));
        for (const side of [-1, 1]) {
          const angle = a + side * spread;
          const initial = start + this.rng.range(0, 1.6);
          const last = saved?.yard?.[this.guests.length];
          const range = last && Number.isFinite(last[1]) && population?.alive(last[0])
            ? Math.max(r, Math.min(ARRIVAL_RANGE, last[1])) : initial;
          const replacing = last && !population?.alive(last[0]);
          const monster = this.spawn(this.guests.length, replacing ? ARRIVAL_RANGE : range, angle);
          this.guests.push({
            monster, angle, home: r, range: replacing ? ARRIVAL_RANGE : range, pace: this.rng.range(.55, 1), delay: 0, wander: 0,
            pose: 'walk', phase: this.rng.range(0, 5), yaw: angle, hop: 0, speed: 0,
            mood: this.rng.int(0, MOODS.length - 1), napDelay: this.rng.range(.4, 14),
            flee: this.rng.next() < .32, alert: false, alertTime: 0,
          });
        }
        break;
      }
    }
  }

  private spawn(index: number, r: number, angle: number): Monster {
    const { balance, monsters } = this.data, def = monsters.goblin;
    const hp = monsterHp('goblin', r, this.data) * balance.field.hp;
    const worldId = this.population?.visit(index, angle);
    return {
      key: 'visitor:' + index, id: 0, type: 'goblin', visitor: true,
      wx: r * Math.sin(angle), wy: r * Math.cos(angle), x: 0, d: 0,
      hp, maxHp: hp, gold: monsterGold('goblin', r, this.data) * balance.field.gold,
      height: def.height, radius: def.radius, demonic: def.demonic, blocksRoad: false, alive: !this.population || worldId !== undefined, burned: false,
      worldId, population: this.population,
    };
  }

  step(dt: number, x: number, y: number, bearing: number, charging: boolean, loafing: boolean): void {
    if (!(dt > 0)) return;
    this.time += dt;
    this.napTime = loafing ? this.napTime + dt : 0;
    for (const [i, g] of this.guests.entries()) {
      if (!g.monster.alive) {
        if (g.delay === 0) g.delay = this.rng.range(3, 6);
        g.delay -= dt;
        if (g.delay > 0) continue;
        g.delay = 0;
        g.range = this.rng.range(56, ARRIVAL_RANGE);
        g.monster = this.spawn(i, g.range, g.angle);
        if (!g.monster.alive) continue;
        g.alert = false;
        g.pose = 'walk';
        g.wander = 0;
        g.alertTime = 0;
      }
      g.phase += dt;
      g.hop = 0;
      g.speed = 0;
      const m = g.monster;
      const local = toLocal(m.wx, m.wy, x, y, bearing);
      const inSight = charging && local.d > 0 && local.d < 34 && Math.abs(local.x) < 3 + .52 * local.d;
      if (inSight && !g.alert) g.alertTime = 0;
      g.alert = inSight;
      let yaw = g.angle;
      if (inSight || (g.pose === 'startle' && g.alertTime < .62)) {
        g.alertTime += dt;
        g.wander = 0;
        yaw = Math.atan2(m.wx - x, m.wy - y);
        if (g.alertTime < .62) {
          g.pose = 'startle';
          g.hop = .49 * Math.sin(Math.PI * Math.min(1, g.alertTime / .45));
        } else if (g.flee && g.alertTime < 1.65 && g.range < ARRIVAL_RANGE - 1) {
          g.pose = 'flee';
          g.speed = 3.3;
          g.range += dt * g.speed;
          yaw = g.angle + Math.PI;
        } else g.pose = 'wait';
      } else if (g.wander > 0) {
        g.pose = 'walk';
        g.speed = g.pace;
        yaw += Math.PI;
        g.range += Math.min(dt, g.wander) * g.speed;
        g.wander = Math.max(0, g.wander - dt);
      } else if (g.range > g.home) {
        g.pose = 'walk';
        g.speed = g.pace;
        g.range = Math.max(g.home, g.range - dt * g.speed);
      } else {
        const mate = this.guests[i ^ 1];
        const talking = (this.time + (i >> 1) * 3) % 19 < 5 && mate.monster.alive && mate.range <= mate.home
          && !mate.alert && this.napTime < Math.min(g.napDelay, mate.napDelay);
        if (talking) {
          g.pose = 'chat';
          yaw = Math.atan2(m.wx - mate.monster.wx, m.wy - mate.monster.wy);
          g.hop = .08 * Math.max(0, Math.sin(this.time * 5) * (i % 2 ? 1 : -1));
        } else {
          g.pose = this.napTime >= g.napDelay && i % 3 !== 0 ? 'sleep'
            : MOODS[(g.mood + Math.floor(g.phase / 7)) % MOODS.length];
          if (g.pose === 'sleep') yaw += i % 2 ? 1.1 : -1.1;
          if (g.pose === 'walk') {
            g.wander = 1.3;
            yaw += Math.PI;
          }
        }
      }
      g.yaw += Math.atan2(Math.sin(yaw - g.yaw), Math.cos(yaw - g.yaw)) * (1 - Math.exp(-dt * 11));
      m.wx = Math.sin(g.angle) * g.range;
      m.wy = Math.cos(g.angle) * g.range;
    }
  }

  /** 각 발사는 자기 좌표와 id를 갖지만 동시에 날아가는 공격들이 같은 체력과 처치 여부를 본다. */
  targets(): Monster[] {
    const out: Monster[] = [];
    for (const { monster: m } of this.guests) {
      if (!m.alive) continue;
      out.push({
        ...m,
        get hp() { return m.hp; }, set hp(v) { m.hp = v; },
        get alive() { return m.alive; }, set alive(v) { m.alive = v; },
        get burned() { return m.burned; }, set burned(v) { m.burned = v; },
      });
    }
    return out;
  }
}
