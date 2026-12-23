import { describe, expect, it } from 'vitest';
import { boostStats, BuffBox, Frenzy, shotHalf, shotTouches, underAim } from '../../src/sim/buff-box';
import { blessStats } from '../../src/sim/blessing';
import type { ClassId } from '../../src/sim/types';
import { GAME_DATA as D } from '../../src/sim/data';
import { newProgress } from '../../src/sim/progress';
import { Rng } from '../../src/sim/rng';
import { RunSim } from '../../src/sim/run';
import { computeStats } from '../../src/sim/stats';

const DEG = Math.PI / 180, DT = 1 / 30, R = D.balance.buffBox;
const make = (seed = 1) => { const rng = new Rng(seed); return new BuffBox(R, () => rng.next()); };
const run = (box: BuffBox, seconds: number, bearing = 0) => {
  const events: [string, number][] = [];
  for (let i = 1; i <= Math.round(seconds / DT); i++) { const e = box.step(DT, bearing); if (e) events.push([e, i * DT]); }
  return events;
};
const all = () => {
  const p = newProgress();
  p.levels = { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 };
  return { ...computeStats(p, D), autoFireDelay: 2 };
};

describe('버프 상자의 일정', () => {
  it('90초에 나타나 12초 뒤 집 근처, 보던 쪽에 내려앉고 열 때까지 기다린다', () => {
    for (let seed = 1; seed < 40; seed++) {
      const box = make(seed), bearing = seed * .7;
      const events = run(box, 110, bearing);
      expect(events.map(e => e[0])).toEqual(['arrive', 'land']);
      expect(events[0][1]).toBeCloseTo(90, 0);
      expect(events[1][1] - events[0][1]).toBeCloseTo(12, 0);
      const r = Math.hypot(box.wx, box.wy);
      expect(r).toBeGreaterThanOrEqual(30); expect(r).toBeLessThanOrEqual(40);
      expect(Math.cos(Math.atan2(box.wx, box.wy) - bearing)).toBeGreaterThanOrEqual(Math.cos(35 * DEG) - 1e-9);
      expect(run(box, 600)).toEqual([]);
      expect(box.state).toBe('landed');
      expect(box.h).toBe(0);
    }
  });
  it('기술을 따라가는 동안에는 기다리는 시간만 흐르고, 날아오거나 내려앉는 것은 마당에 돌아온 뒤다', () => {
    const box = make();
    for (let i = 0; i < 200 / DT; i++) expect(box.step(DT, 0, false)).toBeNull();
    expect(box.state).toBe('waiting');
    expect(box.step(DT, 0)).toBe('arrive');
    run(box, 5);
    const { wx, h } = box;
    for (let i = 0; i < 60 / DT; i++) expect(box.step(DT, 0, false)).toBeNull();
    expect([box.state, box.wx, box.h]).toEqual(['flying', wx, h]);
    expect(run(box, 8).map(e => e[0])).toEqual(['land']);
  });
  it('높은 데서 멀리서부터 끊김 없이 내려온다', () => {
    const box = make();
    run(box, 90.1);
    expect(Math.hypot(box.wx, box.wy)).toBeGreaterThan(100);
    expect(box.h).toBeGreaterThan(30);
    let [x, y, h] = [box.wx, box.wy, box.h];
    while (box.state === 'flying') {
      box.step(DT, 0);
      expect(Math.hypot(box.wx - x, box.wy - y, box.h - h)).toBeLessThan(1);
      [x, y, h] = [box.wx, box.wy, box.h];
    }
  });
  it('공중과 땅을 구분해 한 번만 열리고, 연 지 180초 뒤 다음 상자가 온다', () => {
    const box = make();
    expect(box.open()).toBeNull();
    run(box, 95);
    expect(box.open()).toBe('sky');
    expect(box.open()).toBeNull();
    const next = run(box, 200);
    expect(next[0][0]).toBe('arrive');
    expect(next[0][1]).toBeCloseTo(180, 0);
    expect(box.open()).toBe('ground');
  });
});

describe('폭주 버프', () => {
  it('네 영웅 모두에게 공격력·범위·속도를 곱하고 원본은 그대로 둔다', () => {
    const s = blessStats(all(), { archer: 1 }), before = JSON.stringify(s);
    const t = boostStats(s, R.sky);
    for (const cls of ['sword', 'archer', 'mage'] as const) {
      expect(t[cls].power).toBeCloseTo(s[cls].power * 3);
      expect(t[cls].halfWidth).toBeCloseTo(s[cls].halfWidth * 1.5);
    }
    expect(t.mage.radius).toBeCloseTo(s.mage.radius * 1.5);
    expect(t.priest.halfWidth).toBeCloseTo(s.priest.halfWidth * 1.5);
    for (const cls of s.active) expect(t.haste![cls]).toBeCloseTo((s.haste?.[cls] ?? 1) * 1.5);
    expect(t.haste!.archer).toBeGreaterThan(t.haste!.sword!);
    expect(t.chargeTime).toBeCloseTo(s.chargeTime / 1.5);
    expect(t.autoFireDelay).toBeCloseTo(s.autoFireDelay! / 1.5);
    expect(JSON.stringify(s)).toBe(before);
  });
  it('60초 이어지고 끝나는 순간을 한 번 알린다', () => {
    const f = new Frenzy(R), s = all();
    expect(f.apply(s)).toBe(s);
    f.start('ground');
    expect(f.apply(s).sword.power).toBeCloseTo(s.sword.power * 1.5);
    expect(f.step(59.9)).toBe(false);
    expect(f.step(.2)).toBe(true);
    expect(f.step(.2)).toBe(false);
    expect(f.apply(s)).toBe(s);
  });
  it('공중 버프가 도는 중에 약한 버프를 받아도 약해지지 않는다', () => {
    const f = new Frenzy(R);
    f.start('sky'); f.step(30); f.start('ground');
    expect(f.kind).toBe('sky');
    expect(f.left).toBe(60);
  });
});

describe('맞았나', () => {
  const eye = { x: 0, y: 2, z: 0 };
  const at = (deg: number, dist: number) => ({ x: Math.sin(deg * DEG) * dist, y: 2, z: -Math.cos(deg * DEG) * dist });
  const ahead = { x: 0, y: 0, z: -1 };
  it('공중 조준은 멀어도 넉넉하고 빗나가면 안 맞는다', () => {
    expect(underAim(eye, ahead, at(3, 115))).toBe(true);
    expect(underAim(eye, ahead, at(3, 35))).toBe(true);
    expect(underAim(eye, ahead, at(6, 115))).toBe(false);
    expect(underAim(eye, ahead, at(180, 50))).toBe(false);
  });
  const shot = { ox: 0, oy: 0, bearing: 0, x: 0, d: 50, h0: 1, slope: 0 };
  it('땅의 상자는 지나간 구간에 있을 때만 닿는다', () => {
    expect(shotTouches(shot, 20, 2, 0, 35)).toBe(true);
    expect(shotTouches(shot, 45, 2, 0, 35)).toBe(false);
    expect(shotTouches({ ...shot, d: 20 }, 0, 2, 0, 35)).toBe(false);
    expect(shotTouches(shot, 20, 2, 20, 35)).toBe(false);
    expect(shotTouches({ ...shot, slope: .3 }, 20, 2, 0, 35)).toBe(false);
    expect(shotTouches({ ...shot, bearing: Math.PI / 2 }, 20, 2, 35, 0)).toBe(true);
  });
});

describe('실제로 쏜 기술과 땅의 상자', () => {
  const opens = (main: ClassId, offDeg: number, chargeRatio: number, members: ClassId[] = []) => {
    const stats = { ...all(), main };
    const sim = new RunSim(D, stats, [], { ox: 0, oy: 0, bearing: offDeg * DEG, pitch: 0, chargeRatio }, members);
    const seen = new Map<object, number>();
    for (let i = 0; i < 240 && !sim.finished; i++) {
      sim.step(1 / 60);
      for (const p of sim.projectiles) {
        if (shotTouches(p, seen.get(p) ?? 0, shotHalf(p, stats), 0, 35)) return true;
        seen.set(p, p.d);
      }
    }
    return false;
  };
  it.each(['sword', 'archer', 'mage'] as const)('%s: 짧게 쏴도 풀차지여도 똑바로 쏘면 열리고, 20도만 빗나가도 안 열린다', main => {
    for (const ratio of [0, 1]) {
      expect(opens(main, 0, ratio)).toBe(true);
      expect(opens(main, 20, ratio)).toBe(false);
      expect(opens(main, 90, ratio)).toBe(false);
    }
  });
  it('합동기도 열지만 옆으로 쏘면 안 열린다', () => {
    expect(opens('sword', 0, 1, ['sword', 'archer'])).toBe(true);
    expect(opens('sword', 45, 1, ['sword', 'archer'])).toBe(false);
  });
});
