import score from './theme.json';

export type Track = keyof typeof score.clips;
export type MusicScene = Track | 'title' | 'quiet';

// 타이틀과 메뉴는 마당 선율을 이어서 재생한다. 승리 뒤의 짧은 종소리는 한 번만.
const levels: Record<MusicScene, number> = {
  title: .45, yard: .38, quiet: .21, flight: .26, team: .30, raid: .29, lord: .31, home: .5,
};
const trackOf = (scene: MusicScene): Track => scene === 'title' || scene === 'quiet' ? 'yard' : scene;
type Part = { track: Track; source: AudioBufferSourceNode; gain: GainNode; started: number };

export class Music {
  private readonly output: GainNode;
  private active?: Part;
  private scene?: MusicScene;
  private readonly offsets = new Map<Track, number>();

  constructor(private readonly ctx: BaseAudioContext, private readonly scoreBuffer: AudioBuffer, volume: number) {
    this.output = ctx.createGain();
    this.output.gain.value = volume;
    this.output.connect(ctx.destination);
  }

  setVolume(volume: number): void {
    this.output.gain.setTargetAtTime(volume, this.ctx.currentTime, .012);
  }

  change(scene: MusicScene): void {
    if (scene === this.scene) return;
    this.scene = scene;
    const track = trackOf(scene), now = this.ctx.currentTime;
    const prev = this.active;
    if (prev?.track === track) {
      prev.gain.gain.setTargetAtTime(levels[scene], now, .13);
      return;
    }
    if (prev) {
      // 짧은 발사를 반복해도 도입 몇 음만 계속 듣지 않도록 한다.
      if (prev.track === 'yard' || prev.track === 'flight') {
        this.offsets.set(prev.track, (now - prev.started) % (prev.source.loopEnd - prev.source.loopStart));
      }
      prev.gain.gain.setTargetAtTime(0, now, .055);
      prev.source.stop(now + .32);
    }
    const source = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    source.buffer = this.scoreBuffer;
    const [from, to] = score.clips[track];
    source.loopStart = from / score.rate;
    source.loopEnd = to / score.rate;
    source.loop = track !== 'home';
    source.connect(gain).connect(this.output);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(levels[scene], now, .045);
    const offset = this.offsets.get(track) ?? 0;
    if (source.loop) source.start(now, source.loopStart + offset);
    else source.start(now, source.loopStart, source.loopEnd - source.loopStart);
    this.active = { source, gain, track, started: now - offset };
  }
}
