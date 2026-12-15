import { expect, it, vi } from 'vitest';
import { Music } from '../../src/audio/music';
import score from '../../src/audio/theme.json';

function playback() {
  const voice = () => ({ connect: vi.fn((x: unknown) => x), start: vi.fn(), stop: vi.fn(), loop: false, loopStart: 0, loopEnd: 0 });
  const ctx = {
    currentTime: 0,
    createGain: vi.fn(() => ({ connect: vi.fn(), gain: { setTargetAtTime: vi.fn(), value: 0 } })),
    createBufferSource: vi.fn(voice),
  };
  const music = new Music(ctx as unknown as BaseAudioContext, {} as AudioBuffer, .6);
  return { music, ctx, sources: ctx.createBufferSource.mock.results };
}

it('마당, 타이틀, 메뉴 사이에서는 곡을 다시 시작하지 않고 마스터 음량을 따른다', () => {
  const { music, ctx, sources } = playback();
  for (const scene of ['title', 'yard', 'quiet', 'quiet', 'yard', 'rest', 'yard'] as const) music.change(scene);
  expect(sources).toHaveLength(1);
  expect(sources[0].value.loop).toBe(true);
  music.setVolume(0);
  expect(ctx.createGain.mock.results[0].value.gain.setTargetAtTime).toHaveBeenCalledWith(0, 0, .012);
});

it('장면을 바꿀 때 이전 곡을 끄고, 짧은 발사 뒤에는 마당의 이전 박자에서 이어진다', () => {
  const { music, ctx, sources } = playback();
  music.change('yard');
  ctx.currentTime = 3;
  music.change('flight');
  ctx.currentTime = 6;
  music.change('yard');
  expect(sources[0].value.stop).toHaveBeenCalledOnce();
  expect(sources[1].value.stop).toHaveBeenCalledOnce();
  expect(sources[2].value.start).toHaveBeenCalledWith(6, score.clips.yard[0] / score.rate + 3);
});

it('네 명의 합동기, 습격, 마왕전, 귀환의 구간을 분리하고 귀환은 한 번만 재생한다', () => {
  const { music, sources } = playback();
  for (const scene of ['team', 'raid', 'lord', 'home', 'home'] as const) music.change(scene);
  expect(sources).toHaveLength(4);
  let end = 0;
  for (const { value: src } of sources) {
    expect(src.loopStart).toBeGreaterThan(end);
    expect(src.loopEnd).toBeGreaterThan(src.loopStart);
    end = src.loopEnd;
  }
  expect(sources.map(s => s.value.loop)).toEqual([true, true, true, false]);
  expect(sources[3].value.start.mock.calls[0]).toHaveLength(3);
});
