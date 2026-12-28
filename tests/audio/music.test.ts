import { expect, it, vi } from 'vitest';
import { crowdLevel, Music, type MusicFile } from '../../src/audio/music';
import scenes from '../../src/audio/scenes.json';
import theme from '../../src/audio/theme.json';

const at = ([from]: number[], rate: number) => from / rate;

function playback(files: MusicFile[] = ['theme', 'yard', 'raid']) {
  const voice = () => ({ connect: vi.fn((x: unknown) => x), start: vi.fn(), stop: vi.fn(), loop: false, loopStart: 0, loopEnd: 0, buffer: null as unknown });
  const ctx = {
    currentTime: 0,
    createGain: vi.fn(() => ({ connect: vi.fn(), gain: { setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn(), value: 0 } })),
    createBufferSource: vi.fn(voice),
  };
  const music = new Music(ctx as unknown as BaseAudioContext, .6);
  for (const file of files) music.load(file, { file } as unknown as AudioBuffer);
  return { music, ctx, sources: ctx.createBufferSource.mock.results, gains: ctx.createGain.mock.results };
}

it('마당, 타이틀, 메뉴 사이에서는 곡을 다시 시작하지 않고 마스터 음량을 따른다', () => {
  const { music, sources, gains } = playback();
  for (const scene of ['title', 'yard', 'quiet', 'quiet', 'yard', 'rest', 'yard'] as const) music.change(scene);
  expect(sources).toHaveLength(1);
  expect(sources[0].value.loop).toBe(true);
  music.setVolume(0);
  expect(gains[0].value.gain.setTargetAtTime).toHaveBeenCalledWith(0, 0, .012);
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
  expect(sources[2].value.start).toHaveBeenCalledWith(6, at(scenes.clips.yard, scenes.rate) + 3);
});

it('합동기, 배치, 마왕전, 귀환의 구간을 분리하고 귀환은 한 번만 재생한다', () => {
  const { music, sources } = playback();
  for (const scene of ['team', 'raid', 'lord', 'home', 'home'] as const) music.change(scene);
  expect(sources).toHaveLength(4);
  for (const { value: src } of sources) expect(src.loopEnd).toBeGreaterThan(src.loopStart);
  expect(sources.map(s => s.value.buffer.file)).toEqual(['theme', 'raid', 'theme', 'theme']);
  expect(sources.map(s => s.value.loop)).toEqual([true, true, true, false]);
  expect(sources[3].value.start.mock.calls[0]).toHaveLength(3);
});

it('같은 파일에 든 구간끼리는 겹치지 않는다', () => {
  for (const clips of [[scenes.clips.yard, scenes.clips.defense], [scenes.clips.raid, scenes.clips.battle, scenes.clips.crowd], Object.values(theme.clips)]) {
    let end = 0;
    for (const [from, to] of clips) {
      expect(from).toBeGreaterThan(end);
      expect(to).toBeGreaterThan(from);
      end = to;
    }
  }
});

it('배치가 끝나면 다음 박자에 전투곡으로 넘어가고, 무리 층은 전투곡과 같은 순간에 시작한다', () => {
  const { music, ctx, sources } = playback();
  const beat = scenes.beat / scenes.rate;
  music.change('raid');
  ctx.currentTime = beat * 5.4;
  music.change('battle');
  const [wait, battle, crowd] = sources.map(s => s.value);
  const [when, offset] = battle.start.mock.calls[0];
  expect(when).toBeCloseTo(beat * 6);
  expect(offset).toBeCloseTo(at(scenes.clips.battle, scenes.rate));
  expect(crowd.start.mock.calls[0][0]).toBe(when);
  expect(crowd.start.mock.calls[0][1]).toBeCloseTo(at(scenes.clips.crowd, scenes.rate));
  expect(crowd.loopEnd - crowd.loopStart).toBeCloseTo(battle.loopEnd - battle.loopStart, 9);
  expect(wait.stop.mock.calls[0][0]).toBeGreaterThan(when);
  music.change('yard');
  expect(battle.stop).toHaveBeenCalledOnce();
  expect(crowd.stop).toHaveBeenCalledOnce();
});

it('몰려온 무리가 많을수록 무리 층만 커지고, 다시 줄면 천천히 가라앉는다', () => {
  const { music, gains } = playback();
  music.crowd(1);
  music.change('battle');
  music.crowd(0);
  music.crowd(1000);
  music.crowd(1000);
  music.crowd(0);
  const [, , main, layer] = gains.map(g => g.value.gain.setTargetAtTime.mock.calls);
  expect(main).toHaveLength(1);
  const [start, up, down] = layer;
  expect(layer).toHaveLength(3);
  expect(up[0]).toBeGreaterThan(start[0]);
  expect(down[0]).toBeCloseTo(start[0]);
  expect(down[2]).toBeGreaterThan(up[2]);
});

it('무리 크기는 0..1로 바뀌고 전투 중에는 완전히 사라지지 않는다', () => {
  expect(crowdLevel(0)).toBeGreaterThan(.2);
  expect(crowdLevel(0)).toBe(crowdLevel(20));
  expect(crowdLevel(100)).toBeGreaterThan(crowdLevel(30));
  expect(crowdLevel(2000)).toBeCloseTo(1);
  expect(crowdLevel(50_000)).toBe(1);
});

it('파일이 늦게 도착하면 그때의 장면만 재생하고, 다른 파일의 도착에는 다시 시작하지 않는다', () => {
  const { music, sources } = playback([]);
  music.change('raid');
  music.change('yard');
  expect(sources).toHaveLength(0);
  music.load('raid', {} as AudioBuffer);
  expect(sources).toHaveLength(0);
  music.load('yard', {} as AudioBuffer);
  expect(sources).toHaveLength(1);
  music.load('theme', {} as AudioBuffer);
  expect(sources).toHaveLength(1);
});

it('다음 곡 파일이 아직 없어도 이전 곡은 끈다', () => {
  const { music, sources } = playback(['theme']);
  music.change('flight');
  music.change('yard');
  expect(sources[0].value.stop).toHaveBeenCalledOnce();
  music.change('flight');
  expect(sources).toHaveLength(2);
});

it('축하 소리가 나는 동안만 음악을 낮추고 음량 설정은 건드리지 않는다', () => {
  const { music, ctx, gains } = playback();
  music.change('yard');
  ctx.currentTime = 10;
  music.duck(2);
  const [output, dip] = gains.map(g => g.value.gain);
  expect(output.setTargetAtTime).not.toHaveBeenCalled();
  const [down, up] = dip.setTargetAtTime.mock.calls;
  expect(down[0]).toBeLessThan(1);
  expect(down[1]).toBe(10);
  expect(up.slice(0, 2)).toEqual([1, 12]);
});

it('한 바퀴가 지난 마당에 합류한 방어 연주는 메뉴를 오가도 같은 박자를 유지한다', () => {
  const { music, ctx, sources, gains } = playback();
  music.change('yard');
  const [from, to] = scenes.clips.yard;
  ctx.currentTime = (to - from) / scenes.rate + 3.75;
  music.defend(.6);
  const layer = sources[1].value;
  expect(layer.loopEnd - layer.loopStart).toBeCloseTo((to - from) / scenes.rate, 9);
  expect(layer.start.mock.calls[0][1]).toBeCloseTo(at(scenes.clips.defense, scenes.rate) + 3.75);
  const automation = gains[3].value.gain.setTargetAtTime;
  music.change('quiet');
  expect(automation.mock.lastCall[0]).toBe(0);
  music.change('yard');
  expect(automation.mock.lastCall[0]).toBeGreaterThan(0);
  music.defend(0);
  expect(automation.mock.lastCall[0]).toBe(0);
  expect(sources).toHaveLength(2);
  music.change('flight');
  expect(layer.stop).toHaveBeenCalledOnce();
});

it('풀백 도중 디코딩이 끝나면 현재 장면부터 한 번만 재생하고 스킵 시 멈춘다', () => {
  const { music, sources } = playback([]);
  music.change('reveal', .1);
  music.change('reveal', 4);
  music.load('theme', {} as AudioBuffer);
  const reveal = sources[0].value;
  expect(reveal.loop).toBe(false);
  expect(reveal.start.mock.calls[0][1]).toBeCloseTo(4 + reveal.loopStart);
  expect(reveal.start.mock.calls[0][2]).toBeCloseTo(reveal.loopEnd - reveal.loopStart - 4);
  music.change('title');
  expect(reveal.stop).toHaveBeenCalledOnce();
  music.load('yard', {} as AudioBuffer);
  expect(sources).toHaveLength(2);
});
