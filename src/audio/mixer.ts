import { Music, type MusicScene } from './music';
import themeUrl from './theme.mp3';
import bank from './clips.json';
import bankUrl from './effects.wav';

export type Cue = keyof typeof bank.clips;
type Bed = 'charge' | 'flight';
export interface SoundOutput {
  play(key: Cue, volume?: number, rate?: number, pan?: number): void;
  sustain(key: Bed, volume: number, rate?: number): void;
}

// 짧은 효과는 한 번만 디코딩한다. 시작/끝을 잘라 두어 배속을 바꿔도 이웃 소리는 섞이지 않는다.
export const MAX_VOICES = 16;
const foreground = new Set<Cue>(['duo', 'trio', 'union', 'finale', 'roar', 'castle', 'warning', 'victory', 'defeat', 'hire', 'best', 'upgrade']);
const cooldown: Partial<Record<Cue, number>> = {
  tap: .08, denied: .18, coin: .38, step: .22, blast: .17, pulse: .14, hit: .085, pop: .092,
  boss: .21, wood: .17, stone: .18, house: .26, castle: 1, sanctuary: .55,
  sword: .09, archer: .09, mage: .12, priest: .15, ready: .3,
};
interface Voice {
  source: AudioBufferSourceNode;
  level: GainNode;
}

export class Mixer implements SoundOutput {
  private readonly buffers = new Map<Cue, { takes: AudioBuffer[]; next: number }>();
  private readonly voices = new Set<Voice>();
  private readonly loops = new Map<Bed, Voice>();
  private readonly last = new Map<Cue, number>();
  private readonly master: GainNode;
  private readonly bus: DynamicsCompressorNode;

  constructor(private readonly ctx: BaseAudioContext, decoded: AudioBuffer, volume: number) {
    for (const key of Object.keys(bank.clips) as Cue[]) {
      const takes = bank.clips[key].map(([start, size]) => {
        const from = Math.round(start * decoded.sampleRate / bank.rate);
        const frames = Math.round(size * decoded.sampleRate / bank.rate);
        const clip = ctx.createBuffer(1, frames, decoded.sampleRate);
        clip.copyToChannel(decoded.getChannelData(0).subarray(from, from + frames), 0);
        return clip;
      });
      this.buffers.set(key, { takes, next: 0 });
    }
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 8;
    limiter.ratio.value = 8;
    limiter.attack.value = .002;
    limiter.release.value = .14;
    this.master = ctx.createGain();
    this.master.gain.value = volume;
    limiter.connect(this.master).connect(ctx.destination);
    this.bus = limiter;
  }

  setVolume(value: number): void {
    this.master.gain.setTargetAtTime(value, this.ctx.currentTime, .012);
  }

  private start(key: Cue, gain: number, rate: number, pan: number, loop: boolean): Voice {
    const source = this.ctx.createBufferSource(), level = this.ctx.createGain();
    // 재생이 허용된 경우에만 다음 소리로 넘어간다. 같은 효과의 모든 버전이 재생 간격을 공유한다.
    const clip = this.buffers.get(key)!;
    source.buffer = clip.takes[clip.next];
    clip.next = (clip.next + 1) % clip.takes.length;
    source.loop = loop;
    source.playbackRate.value = rate;
    level.gain.value = gain;
    source.connect(level);
    if (pan && this.ctx.createStereoPanner) {
      const stereo = this.ctx.createStereoPanner();
      stereo.pan.value = Math.max(-1, Math.min(1, pan));
      level.connect(stereo).connect(this.bus);
    } else level.connect(this.bus);
    source.start();
    return { source, level };
  }

  play(key: Cue, volume = .52, rate = 1, pan = 0): void {
    const now = this.ctx.currentTime;
    // 충돌이 빽빽해도 결정타·보상·경보가 들어갈 자리는 남겨 둔다.
    const limit = foreground.has(key) ? MAX_VOICES : MAX_VOICES - 3;
    const gap = now - (this.last.get(key) ?? -1);
    if (this.voices.size >= limit || gap < (cooldown[key] ?? .035)) return;
    // 연타할 때 첫 타의 강세를 살리고 뒤에 겹쳐 들리는 소리만 낮춘다.
    const { takes } = this.buffers.get(key)!;
    const emphasis = takes.length > 1 ? .64 + .36 * Math.min(1, gap / .52) : 1;
    this.last.set(key, now);
    const voice = this.start(key, volume * emphasis, rate, pan, false);
    this.voices.add(voice);
    voice.source.onended = () => this.voices.delete(voice);
  }

  sustain(key: Bed, volume: number, rate = 1): void {
    const now = this.ctx.currentTime;
    let voice = this.loops.get(key);
    if (volume <= 0) {
      if (voice) {
        this.fade(voice);
        this.loops.delete(key);
      }
      return;
    }
    if (!voice) {
      voice = this.start(key, 0, rate, 0, true);
      this.loops.set(key, voice);
    }
    voice.level.gain.setTargetAtTime(volume, now, .035);
    voice.source.playbackRate.setTargetAtTime(rate, now, .04);
  }

  private fade({ level, source }: Voice): void {
    const now = this.ctx.currentTime;
    level.gain.setTargetAtTime(0, now, .009);
    source.stop(now + .05);
  }

  stop(): void {
    for (const voice of this.voices) this.fade(voice);
    for (const voice of this.loops.values()) this.fade(voice);
    this.voices.clear();
    this.loops.clear();
    this.last.clear();
  }
}

/** 소리 준비가 늦거나 브라우저가 재생을 막아도 입력·게임 루프를 기다리게 하지 않는다. */
export class GameAudio implements SoundOutput {
  private ctx?: AudioContext;
  private mixer?: Mixer;
  private music?: Music;
  private mapOpen = false;
  private scene: MusicScene = 'yard';
  private pendingTapUntil = 0;
  private readonly data = fetch(bankUrl).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null);

  constructor(private volume: number, private musicLevel = volume) {
    for (const event of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(event, this.unlock, true);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pendingTapUntil = 0;
        this.mixer?.stop();
        void this.ctx?.suspend().catch(() => {});
      } else if (this.ctx) this.unlock();
    });
  }

  private readonly unlock = (event?: Event): void => {
    if (event?.isTrusted === false || document.hidden || !window.AudioContext) return;
    if (!this.ctx) {
      try {
        const ctx = this.ctx = new AudioContext();
        void fetch(themeUrl).then(async response => {
          if (!response.ok) return;
          const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
          this.music = new Music(ctx, buffer, this.musicVolume);
          this.music.change(this.scene);
        }).catch(() => { /* 음악을 못 읽어도 효과음은 독립적으로 재생한다. */ });
        void this.data.then(async bytes => {
          if (!bytes) return;
          this.mixer = new Mixer(ctx, await ctx.decodeAudioData(bytes), this.volume);
          if (performance.now() < this.pendingTapUntil) this.play('tap');
        }).catch(() => { /* 디코딩 실패 시 무음 */ });
      } catch { return; }
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  };

  private get musicVolume(): number { return this.musicLevel * (this.mapOpen ? .4 : 1); }

  setMapOpen(open: boolean): void {
    this.mapOpen = open;
    this.music?.setVolume(this.musicVolume);
  }

  score(scene: MusicScene): void {
    this.scene = scene;
    this.music?.change(scene);
  }

  setVolume(value: number, music = value): void {
    this.volume = value;
    this.musicLevel = music;
    this.music?.setVolume(this.musicVolume);
    this.mixer?.setVolume(value);
    if (!value) {
      this.pendingTapUntil = 0;
      this.mixer?.stop();
    }
  }

  play(key: Cue, volume?: number, rate?: number, pan?: number): void {
    if (!this.volume || document.hidden || !this.ctx) return;
    // 첫 클릭 직후 디코딩 중인 경우만 잠깐 기다린다. 정지 중 쌓인 전투음은 재생하지 않는다.
    if (!this.mixer && key === 'tap') this.pendingTapUntil = performance.now() + 180;
    if (this.ctx.state === 'running') this.mixer?.play(key, volume, rate, pan);
  }

  sustain(key: Bed, volume: number, rate?: number): void {
    if (this.volume && !document.hidden && this.ctx?.state === 'running') this.mixer?.sustain(key, volume, rate);
  }
}
