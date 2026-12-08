import { describe, expect, it } from 'vitest';
import {
  CutIn, HitStop, KillChain, chargeLayers, cutInSeconds, flightFx, newChargeLayers, shouldCutIn, spectacleLevel,
  type SpectacleTuning,
} from '../../src/spectacle';
import { GAME_DATA } from '../../src/sim/data';

const T: SpectacleTuning = GAME_DATA.balance.spectacle;

describe('spectacleLevel (진행 → 연출 단계)', () => {
  it('새 게임은 단계 0, 세기 0', () => {
    expect(spectacleLevel({}, T)).toEqual({ tier: 0, intensity: 0 });
  });

  it('산 노드 레벨 합이 문턱을 넘을 때마다 한 단계씩, 마지막 문턱부터 4', () => {
    const lv = (n: number) => ({ a: n });
    for (let tier = 0; tier <= 4; tier++) {
      expect(spectacleLevel(lv(T.tierLevels[tier]), T).tier).toBe(tier);
      if (tier > 0) expect(spectacleLevel(lv(T.tierLevels[tier] - 1), T).tier).toBe(tier - 1);
    }
    expect(spectacleLevel(lv(100000), T)).toEqual({ tier: 4, intensity: 1 });
  });

  it('세기는 레벨이 늘수록 줄지 않고 0..1, 단계 문턱에서 tier/4', () => {
    let prev = -1;
    for (let n = 0; n <= T.tierLevels[4] + 5; n++) {
      const { intensity } = spectacleLevel({ x: n }, T);
      expect(intensity).toBeGreaterThanOrEqual(prev);
      expect(intensity).toBeLessThanOrEqual(1);
      prev = intensity;
    }
    expect(spectacleLevel({ x: T.tierLevels[2] }, T).intensity).toBeCloseTo(0.5);
  });

  it('여러 노드의 레벨을 더한다(음수·NaN은 0으로)', () => {
    const half = Math.ceil(T.tierLevels[1] / 2);
    expect(spectacleLevel({ a: half, b: half, c: -5, d: Number.NaN }, T).tier).toBe(1);
  });
});

describe('chargeLayers (차지 연출 층의 세기)', () => {
  it('단계 0: 무기 빛만(차지에 비례), 나머지 층은 꺼짐', () => {
    const o = chargeLayers(0, 0.8, T, newChargeLayers());
    expect(o.glow).toBeGreaterThan(0);
    expect(o.aura + o.dust + o.cracks + o.shake + o.focus + o.sky + o.lightning).toBe(0);
  });

  it('단계가 오를수록 층이 하나씩 켜지고(누적), 꼭대기에서 전부 켜진다', () => {
    const on = (tier: number) => {
      const o = chargeLayers(tier, 1, T, newChargeLayers());
      return (['aura', 'dust', 'cracks', 'shake', 'focus', 'sky', 'lightning'] as const).filter((k) => o[k] > 0).length;
    };
    for (let t = 1; t <= 4; t++) expect(on(t)).toBeGreaterThanOrEqual(on(t - 1));
    expect(on(0)).toBe(0);
    expect(on(4)).toBe(7);
  });

  it('차지가 0이면 모든 층이 0, 차지가 오르면 커진다', () => {
    const z = chargeLayers(4, 0, T, newChargeLayers());
    expect(Object.values(z).every((v) => v === 0)).toBe(true);
    const a = chargeLayers(4, 0.4, T, newChargeLayers()).aura;
    const b = chargeLayers(4, 0.9, T, newChargeLayers()).aura;
    expect(b).toBeGreaterThan(a);
  });

  it('번개는 거의 만충일 때만', () => {
    expect(chargeLayers(4, 0.5, T, newChargeLayers()).lightning).toBe(0);
    expect(chargeLayers(4, 1, T, newChargeLayers()).lightning).toBeGreaterThan(0);
  });

  it('흔들림은 spectacle.shake 배율을 따른다(0이면 꺼짐)', () => {
    const off = chargeLayers(4, 1, { ...T, shake: 0 }, newChargeLayers());
    expect(off.shake).toBe(0);
    expect(off.aura).toBeGreaterThan(0);
  });
});

describe('컷인 조건과 길이', () => {
  const c = T.cutIn;
  it('중간 단계 이상, 차지가 문턱 이상일 때만', () => {
    expect(shouldCutIn(c.minTier - 1, 1, T)).toBe(false);
    expect(shouldCutIn(c.minTier, c.minCharge - 0.01, T)).toBe(false);
    expect(shouldCutIn(c.minTier, c.minCharge, T)).toBe(true);
    expect(shouldCutIn(4, 1, T)).toBe(true);
  });

  it('기본 길이에서 꼭대기 만충 최대 길이까지, 인원이 늘어도 상한을 넘지 않는다', () => {
    expect(cutInSeconds(c.minTier, c.minCharge, 1, T)).toBeCloseTo(c.baseSeconds);
    expect(cutInSeconds(4, 1, 1, T)).toBeCloseTo(c.maxSeconds);
    expect(cutInSeconds(c.minTier, c.minCharge, 4, T)).toBeGreaterThan(c.baseSeconds);
    expect(cutInSeconds(4, 1, 4, T)).toBeLessThanOrEqual(c.maxSeconds + 1e-9);
  });
});

describe('CutIn (컷인 시간 흐름)', () => {
  it('시작하면 활성, 그동안 sim 배율 0, 길이가 지나면 끝나고 배율 1', () => {
    const k = new CutIn(T.cutIn);
    expect(k.active).toBe(false);
    expect(k.timeScale).toBe(1);
    k.start(0.5, 2);
    expect(k.active).toBe(true);
    expect(k.timeScale).toBe(0);
    k.update(0.3);
    expect(k.active).toBe(true);
    k.update(0.25);
    expect(k.active).toBe(false);
    expect(k.timeScale).toBe(1);
  });

  it('조각은 차례로 나타난다(뒤 조각은 늦게), 끝에서 빠져나간다', () => {
    const k = new CutIn(T.cutIn);
    k.start(0.6, 3);
    k.update(0.03);
    expect(k.appear(0)).toBeGreaterThan(k.appear(1));
    expect(k.appear(1)).toBeGreaterThanOrEqual(k.appear(2));
    k.update(0.3);
    expect(k.appear(0)).toBe(1);
    expect(k.out).toBe(0);
    k.update(0.6 - 0.33 - 0.01);
    expect(k.out).toBeGreaterThan(0);
  });

  it('발사 입력으로 건너뛰면 짧게 빠져나가고 끝난다; 시작 직후의 누르기는 무시', () => {
    const k = new CutIn(T.cutIn);
    k.start(0.8, 1);
    k.skip();
    expect(k.remaining).toBeCloseTo(0.8);
    k.update(T.cutIn.skipAfter + 0.01);
    k.skip();
    expect(k.remaining).toBeLessThanOrEqual(T.cutIn.snapSeconds + 1e-9);
    k.update(T.cutIn.snapSeconds + 0.001);
    expect(k.active).toBe(false);
  });

  it('dt가 비정상이어도 깨지지 않는다', () => {
    const k = new CutIn(T.cutIn);
    k.start(0.5, 1);
    k.update(Number.NaN);
    k.update(-1);
    expect(k.active).toBe(true);
    k.update(10);
    expect(k.active).toBe(false);
  });
});

describe('HitStop (큰 처치의 잠깐 멈춤)', () => {
  const h = T.hitStop;
  it('요청하면 그 시간 동안 느린 배율, 지나면 1', () => {
    const s = new HitStop(h);
    s.request(0.05);
    expect(s.scale).toBeCloseTo(h.slow);
    s.update(0.06);
    expect(s.scale).toBe(1);
  });

  it('한 번의 멈춤은 maxSingle을 넘지 않는다', () => {
    const s = new HitStop(h);
    s.request(10);
    let stopped = 0;
    for (let i = 0; i < 100; i++) { if (s.scale < 1) stopped += 0.01; s.update(0.01); }
    expect(stopped).toBeLessThanOrEqual(h.maxSingle + 0.011);
  });

  it('연쇄 처치가 쏟아져도 멈춘 시간의 합은 예산 + 채움 속도 × 경과를 넘지 않는다', () => {
    const s = new HitStop(h);
    let stopped = 0;
    const dt = 1 / 60, seconds = 5;
    for (let t = 0; t < seconds; t += dt) {
      s.request(h.bossSeconds);
      if (s.scale < 1) stopped += dt;
      s.update(dt);
    }
    expect(stopped).toBeLessThanOrEqual(h.budget + h.refillPerSecond * seconds + 2 * dt);
    expect(stopped).toBeGreaterThan(0);
  });
});

describe('KillChain (연속 처치의 세기)', () => {
  it('빠른 처치가 이어지면 세기가 오르고, 틈이 길면 처음부터', () => {
    const c = new KillChain(T.chain);
    c.kill();
    const one = c.level;
    for (let i = 0; i < 5; i++) { c.update(T.chain.windowSeconds * 0.5); c.kill(); }
    expect(c.level).toBeGreaterThan(one);
    expect(c.level).toBeLessThanOrEqual(1);
    c.update(T.chain.windowSeconds * 3);
    expect(c.count).toBe(0);
    c.kill();
    expect(c.level).toBeCloseTo(one);
  });

  it('세기는 full번째 연속 처치에서 1에 닿고 그 위로 가지 않는다', () => {
    const c = new KillChain(T.chain);
    for (let i = 0; i < T.chain.full + 10; i++) c.kill();
    expect(c.level).toBe(1);
  });
});

describe('flightFx (비행 속도감)', () => {
  it('단계 0에서도 조금, 단계와 속도가 오르면 강해지고 0..1', () => {
    const o0 = flightFx(0, 40, T);
    const o4 = flightFx(4, 40, T);
    const fast = flightFx(4, 400, T);
    expect(o4.lines).toBeGreaterThan(o0.lines);
    expect(fast.lines).toBeGreaterThanOrEqual(o4.lines);
    expect(fast.lines).toBeLessThanOrEqual(1);
    expect(fast.fovWide).toBeGreaterThan(flightFx(0, 40, T).fovWide);
    expect(flightFx(4, 40, { ...T, shake: 0 }).shake).toBe(0);
  });
});

describe('HitStop.advance', () => {
  it('프레임 안에서 멈춘 몫만 slow배로 늘인다', () => {
    const h = GAME_DATA.balance.spectacle.hitStop;
    const s = new HitStop(h);
    s.request(0.04);
    expect(s.advance(0.1)).toBeCloseTo(0.06 + 0.04 * h.slow);
    expect(s.advance(0.1)).toBeCloseTo(0.1);
  });
});
