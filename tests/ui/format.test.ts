import { describe, expect, it } from 'vitest';
import { formatDistance, formatNumber, formatPlayTime, formatSeconds } from '../../src/ui/format';

describe('formatNumber', () => {
  it('1000 미만은 정수, 이상은 K·M·B·T, 그 이상은 지수', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(999)).toBe('999');
    expect(formatNumber(12.7)).toBe('12');
    expect(formatNumber(1234)).toBe('1.2K');
    expect(formatNumber(3_400_000)).toBe('3.4M');
    expect(formatNumber(5.6e9)).toBe('5.6B');
    expect(formatNumber(7.8e12)).toBe('7.8T');
    expect(formatNumber(1.23e15)).toBe('1.2e15');
  });

  it('반올림으로 단위를 넘지 않는다(999,999 → 999.9K)', () => {
    expect(formatNumber(999_999)).toBe('999.9K');
    expect(formatNumber(999.99)).toBe('999');
  });

  it('NaN·음수·무한은 0', () => {
    expect(formatNumber(NaN)).toBe('0');
    expect(formatNumber(-5)).toBe('0');
    expect(formatNumber(Infinity)).toBe('0');
    expect(formatNumber(-Infinity)).toBe('0');
  });
});

describe('formatDistance', () => {
  it('m 단위, 천 단위 쉼표, 소수는 버린다', () => {
    expect(formatDistance(312)).toBe('312m');
    expect(formatDistance(1234.6)).toBe('1,234m');
    expect(formatDistance(10_000)).toBe('10,000m');
    expect(formatDistance(0)).toBe('0m');
  });

  it('NaN·음수는 0m', () => {
    expect(formatDistance(NaN)).toBe('0m');
    expect(formatDistance(-3)).toBe('0m');
  });
});

describe('formatSeconds', () => {
  it('남은 시간은 올림한 초', () => {
    expect(formatSeconds(45)).toBe('45초');
    expect(formatSeconds(0.2)).toBe('1초');
    expect(formatSeconds(59.01)).toBe('60초');
  });

  it('0 이하·NaN은 0초', () => {
    expect(formatSeconds(0)).toBe('0초');
    expect(formatSeconds(-1)).toBe('0초');
    expect(formatSeconds(NaN)).toBe('0초');
  });
});

describe('formatPlayTime', () => {
  it('1분 미만은 초, 1시간 미만은 분·초, 그 이상은 시간·분·초(초는 버림)', () => {
    expect(formatPlayTime(45.9)).toBe('45초');
    expect(formatPlayTime(125)).toBe('2분 05초');
    expect(formatPlayTime(3723.4)).toBe('1시간 02분 03초');
  });
  it('깨진 값은 0초', () => {
    expect(formatPlayTime(Number.NaN)).toBe('0초');
    expect(formatPlayTime(-3)).toBe('0초');
  });
});
