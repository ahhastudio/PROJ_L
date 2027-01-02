import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import bank from '../../src/audio/clips.json';
import { position, SoundDirector } from '../../src/audio/director';
import { GAME_DATA } from '../../src/sim/data';
import { loadOptions, saveOptions } from '../../src/options';

function setup() {
  const out = { play: vi.fn(), sustain: vi.fn() };
  const director = new SoundDirector(out);
  return { director, out, cues: () => out.play.mock.calls.map(([key]) => key) };
}

it('음원 색인과 16비트 스테레오 PCM의 구간이 맞고 빈 소리나 겹친 구간이 없다', () => {
  const wav = readFileSync('src/audio/effects.wav');
  expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
  expect(wav.readUInt16LE(20)).toBe(1);
  expect(wav.readUInt16LE(22)).toBe(2);
  expect(wav.readUInt32LE(24)).toBe(bank.rate);
  expect(wav.readUInt16LE(34)).toBe(16);
  expect(wav.toString('ascii', 36, 40)).toBe('data');
  expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
  let end = 0;
  for (const [start, frames] of Object.values(bank.clips).flat()) {
    expect(start).toBeGreaterThanOrEqual(end);
    end = start + frames;
    expect(44 + end * 4).toBeLessThanOrEqual(wav.length);
    let peak = 0;
    for (let i = start * 2; i < end * 2; i++) peak = Math.max(peak, Math.abs(wav.readInt16LE(44 + i * 2)));
    expect(peak).toBeGreaterThan(100);
    expect(peak).toBeLessThan(32767);
  }
});

it('인원에 맞는 발사음을 고르고 동료의 개별 공격은 작게 들린다', () => {
  const { director, cues, out } = setup();
  for (const count of [2, 3, 4]) director.fire('union', count);
  director.fire('mage', 4, true);
  expect(cues()).toEqual(['duo', 'trio', 'union', 'mage']);
  expect(out.play.mock.calls[3][1]).toBeLessThan(out.play.mock.calls[2][1]);
});

it('자동 공격은 음색과 박자를 유지하며 마당의 발사음과 처치음만 낮춘다', () => {
  const { director, out, cues } = setup();
  for (const auto of [false, true]) {
    director.fire('sword', 1, false, auto);
    director.impact('pop', 0, 4, 0, auto);
    director.frame(0, 0, false);
  }
  expect(cues()).toEqual(['sword', 'pop', 'sword', 'pop']);
  const levels = out.play.mock.calls.map(call => call[1]);
  expect(levels[2]).toBeCloseTo(levels[0] * .3);
  expect(levels[3]).toBeCloseTo(levels[1] * .3);
});

it('연사와 파괴는 서로 다른 샘플을 쓰고 이어지는 배경음은 하나씩만 쓴다', () => {
  const wav = readFileSync('src/audio/effects.wav');
  for (const key of ['sword', 'archer', 'mage', 'priest', 'hit', 'pop', 'wood', 'stone', 'blast'] as const) {
    const clips = bank.clips[key].map(([start, n]) => wav.subarray(44 + start * 4, 44 + (start + n) * 4));
    expect(clips.length).toBeGreaterThan(1);
    expect(clips[0].equals(clips[1])).toBe(false);
  }
  for (const key of ['charge', 'flight'] as const) expect(bank.clips[key]).toHaveLength(1);
});

it.each([2, 3, 4])('%i인 컷인은 각 박자에 한 번만 반응하고 스킵하면 멈춘다', count => {
  const { director, cues } = setup();
  director.startCut();
  for (let f = 0; f <= 100; f++) director.cut(count, f / 100);
  expect(cues()).toEqual(count === 3 ? ['slice', 'rush', 'rush', 'roar'] : ['slice', 'echo', 'lock', 'roar']);
  director.startCut();
  director.skipCut();
  director.cut(count, 1);
  expect(cues().slice(4)).toEqual(['slice']);
  director.startCut();
  director.cut(count, .95);
  expect(cues().slice(5)).toEqual(['slice', 'roar']);
});

it('신수들은 한꺼번에 울부짖고 합류와 돌진이 이어진다', () => {
  const { director, cues } = setup();
  for (const s of [0, .3, .6, 1.05, 1.12, 1.4, 1.6, 2.2]) director.beasts(s, ['mage', 'priest', 'sword']);
  expect(cues()).toEqual(['phoenix', 'tortoise', 'tiger', 'assemble', 'rush']);
});

it('완충 신호는 한 번만 나고 충전과 비행이 끝나면 두 지속음을 끈다', () => {
  const { director, cues, out } = setup();
  director.frame(.5, 0, false);
  director.frame(1, 0, false);
  director.frame(1, 0, false);
  director.frame(0, 500, false);
  director.frame(0, 0, false);
  expect(cues()).toEqual(['ready']);
  expect(out.sustain.mock.calls.slice(-2).map(c => c.slice(0, 2))).toEqual([['charge', 0], ['flight', 0]]);
  director.frame(1, 0, false);
  expect(cues()).toEqual(['ready', 'ready']);
});

it('카메라에 따라 좌우와 거리가 달라지고 한 프레임의 연쇄 파괴음은 세 건 이하다', () => {
  expect(position(14, 0, 0).pan).toBe(.9);
  expect(position(14, 0, Math.PI).pan).toBe(-.9);
  expect(position(25, 0, 0).volume).toBe(.5);
  const { director, cues } = setup();
  for (let i = 0; i < 1000; i++) {
    director.impact('pop', i, 0, 0);
    director.impact('wood', i, 0, 0);
    director.impact('blast', i, 0, 0);
  }
  director.impact('boss', 50, 0, 0);
  director.impact('house', 0, 0, 0);
  director.frame(0, 0, false);
  director.frame(0, 0, false);
  expect(cues()).toEqual(['raidBreak', 'house', 'blast']);
});

it('음량이 없던 옵션과 음소거를 유지하며 범위를 벗어난 값을 제한한다', () => {
  let data = '{"mouse":0.6,"shake":0}';
  const kv = { getItem: () => data, setItem: (_: string, v: string) => { data = v; }, removeItem: vi.fn() };
  const options = loadOptions(kv);
  expect(options).toEqual({ language: 'en', houseSkin: 'original', home: 'us', mouse: .6, shake: 0, volume: .7, music: .7, ambience: .7, uiVolume: .7, skipScenes: false });
  saveOptions(kv, { ...options, volume: 0, language: 'zh-CN' });
  expect(loadOptions(kv).language).toBe('zh-CN');
  expect(loadOptions(kv).volume).toBe(0);
  expect(loadOptions(kv).music).toBe(.7);
  data = '{"volume":0}';
  expect(loadOptions(kv)).toMatchObject({ music: 0, uiVolume: 0, ambience: 0 });
  data = '{"volume":0.5,"music":0,"uiVolume":0.3,"ambience":0.8}';
  expect(loadOptions(kv)).toMatchObject({ volume: .5, music: 0, uiVolume: .3, ambience: .8 });
  data = '{"volume":2}';
  expect(loadOptions(kv).volume).toBe(1);
});

it('재생 제한으로 건너뛴 공격은 다음 소리를 소모하지 않고 연타만 작아진다', async () => {
  const { Mixer } = await import('../../src/audio/mixer');
  const takes: object[] = [], gains: number[] = [], rates: number[] = [];
  const node = () => ({ connect: vi.fn().mockReturnThis() });
  const ctx = {
    currentTime: 0,
    createBuffer: () => ({ copyToChannel() {} }),
    createDynamicsCompressor: () => ({
      ...node(), threshold: {}, knee: {}, ratio: {}, attack: {}, release: {},
    }),
    createGain: () => ({ ...node(), gain: { set value(n: number) { gains.push(n); } } }),
    createBufferSource: () => ({
      ...node(), playbackRate: { value: 1 }, buffer: {}, start() { takes.push(this.buffer); rates.push(this.playbackRate.value); },
    }),
  };
  const decoded = { sampleRate: 48000, numberOfChannels: 2, getChannelData: () => new Float32Array() };
  const mixer = new Mixer(ctx as unknown as BaseAudioContext, decoded as unknown as AudioBuffer, .7);
  gains.length = 0; // 채널 레벨을 제외하고 재생된 각 음의 세기만 비교한다.
  for (const now of [0, .01, .15, .3, 1]) {
    ctx.currentTime = now;
    mixer.play('sword', .8);
  }
  expect(takes).toHaveLength(4);
  expect(new Set(takes.slice(0, 3)).size).toBe(3);
  expect(takes[3]).toBe(takes[0]);
  expect(gains[1]).toBeLessThan(gains[0]);
  expect(gains[3]).toBe(gains[0]);
  for (const now of [2, 2.1, 2.4, 2.8, 3.2, 3.6, 4, 4.4, 5, 7]) {
    ctx.currentTime = now;
    mixer.play('coin', .1);
  }
  expect(rates.slice(4)).toEqual([1, 9/8, 1.25, 1.5, 5/3, 2, 2, 1]);
});

it('3인 컷인은 동료 둘의 돌진음을 좌우로 나누고 중앙에서 마무리한다', () => {
  const { director, out, cues } = setup();
  director.startCut();
  director.cut(3, .24);
  expect(cues()).toEqual(['slice']);
  director.cut(3, .25);
  expect(out.play.mock.calls[1][3]).toBeLessThan(0);
  director.cut(3, .5);
  expect(out.play.mock.calls[2][3]).toBeGreaterThan(0);
  director.cut(3, .79);
  expect(cues().at(-1)).toBe('roar');
});

it('끝까지 모은 한 발은 여러 소리를 겹치고, 사람이 많을수록 두껍다', () => {
  const { director, out } = setup(), layers: [number, string, number][] = [];
  Object.assign(out, { layer: (after: number, key: string, volume: number) => layers.push([after, key, volume]), duck: vi.fn() });
  const take = () => layers.splice(0).map(l => l[1]);
  director.blow('sword');
  expect(take()).toEqual(['sword', 'blast', 'rush']);
  director.blow('union', ['sword', 'archer', 'mage']);
  expect(take()).toEqual(['trio', 'sword', 'archer', 'mage', 'blast', 'castle', 'pack']);
  director.frame(0, 400, false);
  const crowd = out.sustain.mock.calls.at(-1)![1];
  director.frame(0, 0, false);
  director.land(3);
  expect(take()).toEqual(['finale', 'blast', 'castle']);
  director.frame(0, 400, false);
  expect(crowd).toBeGreaterThan(out.sustain.mock.calls.at(-1)![1] * 2);
});

it('유물은 처음 알릴 때 한 번만 울리고, 함께 찾으면 가장 귀한 소리만 낸다', () => {
  const { director, cues } = setup();
  const of = (rarity: string, n = 0) => GAME_DATA.relics.filter(r => r.rarity === rarity)[n];
  director.relics([]);
  director.relics([of('common')]);
  director.relics([of('common')]);
  expect(cues()).toEqual(['relicCommon']);
  director.relics([of('legendary'), of('common'), of('rare')]);
  director.relics([of('rare')]);
  director.relics([of('epic')]);
  expect(cues()).toEqual(['relicCommon', 'relicLegendary', 'relicEpic']);
  director.forgetRelics();
  director.relics([of('common')]);
  expect(cues().at(-1)).toBe('relicCommon');
});

it('가까운 연쇄 처치만 묶고 다음 프레임의 처치는 단독으로 들린다', () => {
  const { director, cues } = setup();
  for (const distance of [48, 4, 48]) {
    for (let i = 0; i < 10; i++) director.impact('pop', distance, 0, 0, true);
    director.impact('pop', 1, 0, 0, true);
    director.frame(0, 0, false);
  }
  expect(cues()).toEqual(['pop', 'raidBreak', 'pop']);
});

it('방어 연주는 습격 규모와 울타리 접촉에 반응하고 적이 없으면 사라진다', async () => {
  const { yardPressure } = await import('../../src/audio/mixer');
  expect(yardPressure(0, 0)).toBe(0);
  expect(yardPressure(10, 0)).toBeLessThan(yardPressure(80, 0));
  expect(yardPressure(10, 2)).toBeGreaterThan(yardPressure(10, 0));
  expect(yardPressure(2000, 100)).toBe(1);
});
