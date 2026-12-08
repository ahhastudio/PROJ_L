import { describe, expect, it } from 'vitest';
import { CutIn, LaunchBeat, beatSeconds, volleyDelay, type BeatPhase, type SpectacleTuning } from '../../src/spectacle';
import { GAME_DATA } from '../../src/sim/data';

const T: SpectacleTuning = GAME_DATA.balance.spectacle;
const DT = 1 / 60;

describe('beatSeconds (공격 박자 길이)', () => {
  it('단계 1 이상은 약 0.25~0.35초, 단계 0은 더 짧지만 0이 아니다', () => {
    for (let tier = 1; tier <= 4; tier++) {
      expect(beatSeconds(tier, T)).toBeGreaterThanOrEqual(0.25);
      expect(beatSeconds(tier, T)).toBeLessThanOrEqual(0.35);
    }
    expect(beatSeconds(0, T)).toBeGreaterThan(0.1);
    expect(beatSeconds(0, T)).toBeLessThan(beatSeconds(1, T));
  });
});

describe('volleyDelay (파티가 차례로 공격하는 시각)', () => {
  it('직업 순서대로 늘고, 네 명 모두 박자 안에서 공격을 시작한다', () => {
    for (const tier of [0, 4]) {
      const len = beatSeconds(tier, T);
      expect(volleyDelay(0, len, T)).toBe(0);
      for (let i = 1; i < 4; i++) expect(volleyDelay(i, len, T)).toBeGreaterThan(volleyDelay(i - 1, len, T));
      expect(volleyDelay(3, len, T)).toBeLessThan(len);
      expect(volleyDelay(1, len, T)).toBeLessThanOrEqual(T.beat.stagger + 1e-9);
    }
  });
});

describe('LaunchBeat (컷인 → 공격 박자 → 추적)', () => {
  it('컷인이 없으면 첫 프레임부터 박자, 길이가 지나면 추적', () => {
    const b = new LaunchBeat();
    b.start(0.3, false);
    expect(b.update(DT, false)).toBe(true);           // 박자가 이 프레임에 시작
    expect(b.phase).toBe('beat');
    expect(b.holdsYard).toBe(true);
    let t = DT;
    while (b.phase === 'beat') { expect(b.update(DT, false)).toBe(false); t += DT; }
    expect(b.phase).toBe('follow');
    expect(b.holdsYard).toBe(false);
    expect(t).toBeGreaterThanOrEqual(0.3 - 1e-9);
    expect(t).toBeLessThan(0.3 + DT * 1.5);
  });

  it('컷인이 있으면 컷인이 끝난 다음 프레임에 박자가 시작하고, 그 뒤 추적 (순서: 컷인 → 박자 → 추적)', () => {
    const cut = new CutIn(T.cutIn);
    const b = new LaunchBeat();
    cut.start(0.5, 2);
    b.start(0.3, true);
    const seen: BeatPhase[] = [];
    let cutEndFrame = -1, beatFrame = -1, followFrame = -1;
    for (let f = 0; f < 200; f++) {
      const wasCut = cut.active;           // 이번 프레임을 컷인이 먹었는가(그 프레임 sim은 멈춰 있다)
      if (cut.active) { cut.update(DT); if (!cut.active) cutEndFrame = f; }
      if (b.update(DT, wasCut)) beatFrame = f;
      if (b.phase === 'follow' && followFrame < 0) followFrame = f;
      if (seen[seen.length - 1] !== b.phase) seen.push(b.phase);
      if (b.phase === 'beat') expect(cut.active).toBe(false);
    }
    expect(seen).toEqual(['cut', 'beat', 'follow']);
    expect(beatFrame).toBe(cutEndFrame + 1);
    expect((followFrame - beatFrame + 1) * DT).toBeGreaterThanOrEqual(0.3 - 1e-9);
    expect((followFrame - beatFrame) * DT).toBeLessThan(0.3 + 1e-9);
  });

  it('컷인을 건너뛰어도 박자는 그대로 이어진다', () => {
    const cut = new CutIn(T.cutIn);
    const b = new LaunchBeat();
    cut.start(0.8, 1);
    b.start(0.28, true);
    let skipped = false;
    const seen: BeatPhase[] = [];
    for (let f = 0; f < 120; f++) {
      if (f === 12 && !skipped) { cut.skip(); skipped = true; }
      const wasCut = cut.active;
      if (cut.active) cut.update(DT);
      b.update(DT, wasCut);
      if (seen[seen.length - 1] !== b.phase) seen.push(b.phase);
    }
    expect(seen).toEqual(['cut', 'beat', 'follow']);
  });

  it('NaN·음수 dt에도 멈추거나 튀지 않는다, cancel은 끝낸다', () => {
    const b = new LaunchBeat();
    b.start(0.2, false);
    b.update(Number.NaN, false);
    b.update(-1, false);
    expect(b.phase).toBe('beat');
    expect(b.elapsed).toBe(0);
    b.update(0.25, false);
    expect(b.phase).toBe('follow');
    b.start(0.2, true);
    b.cancel();
    expect(b.phase).toBe('idle');
    expect(b.holdsYard).toBe(false);
  });
});
