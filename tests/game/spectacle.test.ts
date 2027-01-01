import { describe, expect, it } from 'vitest';
import {
  CutIn, HitStop, KillChain, TRIO_FINISH, TRIO_SECONDS, chargeLayers, cutInSeconds, destructionFx, flightFx, newChargeLayers, newDestructionFx, newFlightFx,
  spectacleExtraSeconds, spectacleTier, type SpectacleTuning,
} from '../../src/spectacle';
import { GAME_DATA } from '../../src/sim/data';

const T: SpectacleTuning = GAME_DATA.balance.spectacle;

describe('spectacleTier (진행 → 연출 단계)', () => {
  it('새 게임은 단계 0', () => {
    expect(spectacleTier({}, T)).toBe(0);
  });

  it('산 노드 레벨 합이 문턱을 넘을 때마다 한 단계씩, 마지막 문턱부터 4', () => {
    const lv = (n: number) => ({ a: n });
    for (let tier = 0; tier <= 4; tier++) {
      expect(spectacleTier(lv(T.tierLevels[tier]), T)).toBe(tier);
      if (tier > 0) expect(spectacleTier(lv(T.tierLevels[tier] - 1), T)).toBe(tier - 1);
    }
    expect(spectacleTier(lv(100000), T)).toBe(4);
  });

  it('여러 노드의 레벨을 더한다(음수·NaN은 0으로)', () => {
    const half = Math.ceil(T.tierLevels[1] / 2);
    expect(spectacleTier({ a: half, b: half, c: -5, d: Number.NaN }, T)).toBe(1);
  });
});

describe('chargeLayers (차지 연출 층의 세기)', () => {
  it('단계 0: 무기 빛만(차지에 비례), 나머지 층은 꺼짐', () => {
    const o = chargeLayers(0, 0.8, T, newChargeLayers());
    expect(o.glow).toBeGreaterThan(0);
    expect(o.edge + o.aura + o.dust + o.cracks + o.shake + o.focus + o.sky + o.lightning).toBe(0);
  });

  it('단계가 오를수록 층이 하나씩 켜지고(누적), 꼭대기에서 전부 켜진다', () => {
    const on = (tier: number) => {
      const o = chargeLayers(tier, 1, T, newChargeLayers());
      return (['edge', 'aura', 'dust', 'cracks', 'shake', 'focus', 'sky', 'lightning'] as const).filter((k) => o[k] > 0).length;
    };
    for (let t = 1; t <= 4; t++) expect(on(t)).toBeGreaterThanOrEqual(on(t - 1));
    expect(on(0)).toBe(0);
    expect(on(4)).toBe(8);
  });

  it('단계 1은 확대된 차지 화면에서도 보이는 화면 가장자리 빛(edge)이 차지만큼 찬다', () => {
    const a = chargeLayers(1, 0.3, T, newChargeLayers()).edge;
    const b = chargeLayers(1, 1, T, newChargeLayers()).edge;
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(chargeLayers(0, 1, T, newChargeLayers()).edge).toBe(0);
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

describe('합동기 컷인의 길이', () => {
  const c = T.cutIn;
  it('2인 컷을 기준으로 인원별 시간을 늘리고 건너뛰기와 시간 상한을 지킨다', () => {
    expect(cutInSeconds(2, T)).toBe(c.duoSeconds);
    expect(cutInSeconds(3, T)).toBeCloseTo((c.duoSeconds + c.sliverSeconds) * TRIO_SECONDS / 2.6);
    expect(cutInSeconds(2, { ...T, cutIn: { ...c, duoSeconds: 5 } })).toBe(c.maxSeconds);
    const cut = new CutIn(c);
    cut.start(cutInSeconds(2, T), 2);
    cut.update(c.duoSeconds * 0.56);
    expect(cut.timeScale).toBe(0);
    cut.skip();
    cut.update(c.snapSeconds + 0.001);
    expect(cut.active).toBe(false);
    expect(cut.timeScale).toBe(1);
  });
  it('2·3·4인 합류 동작을 충분히 보여 주고 시간 상한을 지킨다', () => {
    expect(cutInSeconds(1, T)).toBeCloseTo(c.baseSeconds);
    expect(cutInSeconds(2, T)).toBeCloseTo(2.25);
    expect(cutInSeconds(3, T)).toBeCloseTo(TRIO_SECONDS);      // 기를 모으지 않고 한 방씩 잇달아 쏜다
    expect(cutInSeconds(4, T)).toBeCloseTo(2.75);
    expect(cutInSeconds(12, T)).toBeCloseTo(c.maxSeconds);
    expect(cutInSeconds(4, T) - 3 * c.stagger - c.slideSeconds - c.snapSeconds).toBeGreaterThan(0.3);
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

  it('발사 입력으로 건너뛰면 짧게 빠져나가고 끝난다', () => {
    const k = new CutIn(T.cutIn);
    k.start(0.8, 1);
    k.update(T.cutIn.skipAfter + 0.01);
    k.skip();
    expect(k.remaining).toBeLessThanOrEqual(T.cutIn.snapSeconds + 1e-9);
    k.update(T.cutIn.snapSeconds + 0.001);
    expect(k.active).toBe(false);
  });

  it('시작 직후(skipAfter 안)의 누르기는 버리지 않고 모아 두었다가 skipAfter가 지나면 건너뛴다', () => {
    const k = new CutIn(T.cutIn);
    k.start(0.8, 1);
    k.skip();
    expect(k.remaining).toBeCloseTo(0.8);
    k.update(T.cutIn.skipAfter + 0.001);
    expect(k.remaining).toBeLessThanOrEqual(T.cutIn.snapSeconds + 1e-9);
    k.update(T.cutIn.snapSeconds + 0.001);
    expect(k.active).toBe(false);
    // 다음 컷인은 깨끗하게 시작한다
    k.start(0.8, 1);
    k.update(T.cutIn.skipAfter + 0.01);
    expect(k.active).toBe(true);
    expect(k.remaining).toBeGreaterThan(0.5);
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
      s.request(h.maxSingle);
      if (s.scale < 1) stopped += dt;
      s.update(dt);
    }
    expect(stopped).toBeLessThanOrEqual(h.budget + h.refillPerSecond * seconds + 2 * dt);
    expect(stopped).toBeGreaterThan(0);
  });

  it('한 판에서 멈춤이 더하는 실제 시간은 runBudget을 넘지 않고, resetRun으로 다시 찬다', () => {
    const s = new HitStop(h);
    let added = 0;
    const dt = 1 / 60;
    for (let t = 0; t < 60; t += dt) {
      s.request(h.maxSingle);
      added += dt - s.advance(dt) / 1;     // 늘인 시간만큼 sim이 덜 간 몫(= 더 든 실제 시간 × (1 - slow))
    }
    expect(added).toBeLessThanOrEqual(h.runBudget + 1e-6);
    expect(added).toBeGreaterThan(h.runBudget * 0.5);
    s.resetRun();
    s.request(h.maxSingle);
    expect(s.scale).toBeLessThan(1);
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
  const f = T.flight;
  it('단계 0은 아무것도 없다(속도선·화각·흔들림·차기 0)', () => {
    for (const sp of [f.speedBase, f.speedHigh, f.speedHigh * 10]) {
      const o = flightFx(0, sp, T, newFlightFx());
      expect(o).toEqual({ lines: 0, fovWide: 0, fovKick: 0, shake: 0 });
    }
  });

  it('기본 속도는 은은하게, 빨리 감기일수록 뚜렷하게 세지고(값이 다르다), speedHigh에서 상한', () => {
    const base = flightFx(4, f.speedBase, T, newFlightFx());
    const mid = flightFx(4, Math.sqrt(f.speedBase * f.speedHigh), T, newFlightFx());
    const high = flightFx(4, f.speedHigh, T, newFlightFx());
    const over = flightFx(4, f.speedHigh * 50, T, newFlightFx());
    expect(base.lines).toBeGreaterThan(0);
    expect(base.lines).toBeLessThan(0.6);
    expect(mid.lines).toBeGreaterThan(base.lines + 0.1);
    expect(high.lines).toBeGreaterThan(mid.lines + 0.1);
    expect(high.lines).toBeCloseTo(1);
    expect(over).toEqual(high);
    expect(base.shake).toBeLessThan(high.shake);
    expect(base.fovWide).toBeLessThan(high.fovWide);
  });

  it('단계가 오를수록 세고, shake 배율 0이면 흔들림 0', () => {
    expect(flightFx(1, 100, T, newFlightFx()).lines).toBeLessThan(flightFx(3, 100, T, newFlightFx()).lines);
    expect(flightFx(4, 400, { ...T, shake: 0 }, newFlightFx()).shake).toBe(0);
  });
});

describe('destructionFx (파괴 연출의 단계별 크기)', () => {
  it('단계 0부터 충격파·먼지·약한 흔들림은 나온다(단계 1보다 약하게). 번쩍임·멈춤·연속 처치는 0, 크기 1', () => {
    const o = destructionFx(0, T, newDestructionFx()), one = destructionFx(1, T, newDestructionFx());
    expect(o.scale).toBe(1);
    for (const k of ['blob', 'ring', 'dust', 'shake'] as const) { expect(o[k], k).toBeGreaterThan(0); expect(o[k], k).toBeLessThanOrEqual(one[k]); }
    for (const k of ['flash', 'hitStop', 'bossHitStop', 'chain'] as const) expect(o[k], k).toBe(0);
  });

  it('단계가 오를수록 줄지 않고, 단계 1부터는 모두 켜진다', () => {
    let prev = destructionFx(0, T, newDestructionFx());
    for (let t = 1; t <= 4; t++) {
      const o = destructionFx(t, T, newDestructionFx());
      for (const k of ['scale', 'blob', 'ring', 'dust', 'flash', 'shake', 'hitStop', 'bossHitStop', 'chain'] as const) {
        expect(o[k], `${k}@${t}`).toBeGreaterThanOrEqual(prev[k]);
        expect(o[k], `${k}@${t}`).toBeGreaterThan(0);
      }
      prev = o;
    }
  });
});

describe('spectacleExtraSeconds (연출이 한 판에 더할 수 있는 실제 시간)', () => {
  it('합동기 발동 + 가장 긴 컷인 + 멈춤 예산 + 마지막 폭발의 여운, 9.2초 이하', () => {
    const trio = cutInSeconds(3, T) + Math.max(...Object.values(TRIO_FINISH).map((f) => f.launch));
    expect(trio).toBeLessThan(T.cutIn.maxSeconds);
    expect(spectacleExtraSeconds(T)).toBeCloseTo(T.union.igniteSeconds + T.cutIn.maxSeconds + T.hitStop.runBudget + T.union.lingerSeconds);
    expect(spectacleExtraSeconds(T)).toBeLessThanOrEqual(9.2 + 1e-9);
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
