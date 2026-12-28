import scenes from './scenes.json';
import theme from './theme.json';

const clips = { ...theme.clips, ...scenes.clips };
type Clip = keyof typeof clips;
export type Track = Exclude<Clip, 'crowd' | 'defense'>;
export type MusicScene = Track | 'title' | 'quiet' | 'rest';
/** 곡이 든 파일. 큰 파일이 늦게 와도 먼저 온 곡부터 재생한다. */
export type MusicFile = 'theme' | 'yard' | 'raid';

// 타이틀과 메뉴는 마당 선율을 이어서 재생한다. 승리 뒤의 짧은 종소리는 한 번만.
const levels: Record<MusicScene, number> = {
  reveal: .29, title: .32, yard: .235, rest: 0, quiet: .15, flight: .18, team: .24, raid: .33, battle: .33, lord: .19, home: .24,
};
const trackOf = (scene: MusicScene): Track => scene === 'title' || scene === 'quiet' || scene === 'rest' ? 'yard' : scene;
const fileOf = (clip: Clip): MusicFile => clip === 'yard' || clip === 'defense' ? 'yard' : clip in scenes.clips ? 'raid' : 'theme';
const secondsOf = (clip: Clip) => {
  const rate = fileOf(clip) === 'theme' ? theme.rate : scenes.rate;
  return { from: clips[clip][0] / rate, to: clips[clip][1] / rate };
};
const BEAT = scenes.beat / scenes.rate;

/** 집 가까이 몰려온 마릿수를 전투곡의 북과 브라스 크기(0..1)로 바꾼다. 스무 마리부터 이천 마리까지 자란다. */
export function crowdLevel(near: number): number {
  return .35 + .65 * Math.min(1, Math.log(Math.max(1, near / 20)) / Math.log(100));
}

type Voice = { source: AudioBufferSourceNode; gain: GainNode };
type Part = Voice & { track: Track; started: number; crowd?: Voice };

export class Music {
  private readonly output: GainNode;
  /** 음량 설정과 따로 두어, 잠깐 낮춘 사이에 장면이 바뀌어도 서로 덮어쓰지 않는다. */
  private readonly dip: GainNode;
  private readonly buffers = new Map<MusicFile, AudioBuffer>();
  private active?: Part;
  private scene?: MusicScene;
  private near = 0;
  private pressure = 0;
  private elapsed = 0;
  private readonly offsets = new Map<Track, number>();

  constructor(private readonly ctx: BaseAudioContext, volume: number) {
    this.output = ctx.createGain();
    this.output.gain.value = volume;
    this.dip = ctx.createGain();
    this.dip.gain.value = 1;
    this.output.connect(this.dip);
    this.dip.connect(ctx.destination);
  }

  setVolume(volume: number): void {
    this.output.gain.setTargetAtTime(volume, this.ctx.currentTime, .012);
  }

  /** 짧은 축하 소리가 들리도록 seconds초 동안 음악을 낮췄다가 되돌린다. */
  duck(seconds: number): void {
    const now = this.ctx.currentTime, { gain } = this.dip;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(.4, now, .05);
    gain.setTargetAtTime(1, now + seconds, .35);
  }

  load(file: MusicFile, buffer: AudioBuffer): void {
    this.buffers.set(file, buffer);
    if (this.scene && !this.active && fileOf(trackOf(this.scene)) === file) this.begin(this.scene, this.ctx.currentTime);
  }

  /** 전투 중 집 가까이 온 마릿수. 커질 때는 바로, 줄 때는 천천히 따라간다. */
  crowd(near: number): void {
    const before = crowdLevel(this.near), level = crowdLevel(near);
    // 매 프레임 불리므로 귀에 들릴 만큼 달라졌을 때만 음량을 옮긴다.
    if (Math.abs(level - before) < .02) return;
    this.near = near;
    if (this.active?.track === 'battle') this.active.crowd?.gain.gain.setTargetAtTime(levels.battle * level, this.ctx.currentTime, level > before ? 1.2 : 2.5);
  }

  defend(amount: number): void {
    if (amount === this.pressure) return;
    this.pressure = amount;
    this.mixDefense();
  }

  private mixDefense(): void {
    const part = this.active;
    if (part?.track !== 'yard') return;
    const level = this.scene === 'yard' ? this.pressure * .205 : 0;
    const now = this.ctx.currentTime;
    if (!part.crowd && level > 0) {
      // 첫 적이 도착한 시점의 마당 박자로 합류한다. 이후에는 음량만 조절한다.
      const offset = (now - part.started) % (part.source.loopEnd - part.source.loopStart);
      part.crowd = this.voice('defense', 0, now, offset);
    }
    part.crowd?.gain.gain.setTargetAtTime(level, now, this.scene !== 'yard' ? .16 : level ? .55 : 1.25);
  }

  change(scene: MusicScene, elapsed = 0): void {
    this.elapsed = elapsed;
    if (scene === this.scene) return;
    this.scene = scene;
    const track = trackOf(scene), now = this.ctx.currentTime;
    const prev = this.active;
    if (prev?.track === track) {
      prev.gain.gain.setTargetAtTime(levels[scene], now, scene === 'rest' ? .85 : .23);
      this.mixDefense();
      return;
    }
    let when = now;
    if (prev) {
      // 짧은 발사를 반복해도 도입 몇 음만 계속 듣지 않도록 한다.
      if (prev.track === 'yard' || prev.track === 'flight') {
        this.offsets.set(prev.track, (now - prev.started) % (prev.source.loopEnd - prev.source.loopStart));
      }
      // 배치에서 전투로 넘어갈 때는 행진 박자를 끊지 않는다.
      if (prev.track === 'raid' && track === 'battle') when = prev.started + Math.ceil((now - prev.started) / BEAT) * BEAT;
      for (const { gain, source } of prev.crowd ? [prev, prev.crowd] : [prev]) {
        gain.gain.setTargetAtTime(0, when, .055);
        source.stop(when + .32);
      }
      this.active = undefined;
    }
    if (track !== 'battle') this.near = 0;
    this.begin(scene, when);
  }

  private begin(scene: MusicScene, when: number): void {
    const track = trackOf(scene);
    if (!this.buffers.has(fileOf(track))) return;
    const offset = track === 'reveal' ? this.elapsed : this.offsets.get(track) ?? 0;
    const { from, to } = secondsOf(track);
    if (offset >= to - from) return;
    this.active = { ...this.voice(track, levels[scene], when, offset), track, started: when - offset };
    // 같은 순간에 시작한 두 층은 길이도 같아서 반복해도 어긋나지 않는다.
    if (track === 'yard') this.mixDefense();
    if (track === 'battle') this.active.crowd = this.voice('crowd', levels.battle * crowdLevel(this.near), when, 0);
  }

  private voice(clip: Clip, level: number, when: number, offset: number): Voice {
    const source = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    const { from, to } = secondsOf(clip);
    source.buffer = this.buffers.get(fileOf(clip))!;
    source.loopStart = from;
    source.loopEnd = to;
    source.loop = clip !== 'home' && clip !== 'reveal';
    source.connect(gain).connect(this.output);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(level, when, .045);
    if (source.loop) source.start(when, from + offset);
    else source.start(when, from + offset, to - from - offset);
    return { source, gain };
  }
}
