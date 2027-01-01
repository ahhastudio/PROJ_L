import { Music, type MusicFile, type MusicScene } from './music';
import themeUrl from './theme.mp3';
import yardSongUrl from './yard-song.mp3';
import raidSongUrl from './raid-song.mp3';
import marchUrl from './march.mp3';
import yardUrl from './yard.mp3';
import bank from './clips.json';
import bankUrl from './effects.wav';

export type Cue = keyof typeof bank.clips;
type Bed = 'charge' | 'flight';
export interface SoundOutput {
  play(key: Cue, volume?: number, rate?: number, pan?: number): void;
  sustain(key: Bed, volume: number, rate?: number): void;
  /** 울리고 있는 짧은 소리를 모두 거둔다(장면을 건너뛸 때). */
  cut?(): void;
  /** 큰 한 방의 층: 고르게 누르는 압축기를 거치지 않고 그 위로 솟으며, 잇달아 울려도 거르거나 줄이지 않는다. after초 뒤에 낸다. */
  layer?(after: number, key: Cue, volume: number, rate?: number, pan?: number): void;
  /** 배경음악을 이만큼(초) 낮춘다. */
  duck?(seconds: number): void;
}

// 짧은 효과는 한 번만 디코딩한다. 시작/끝을 잘라 두어 배속을 바꿔도 이웃 소리는 섞이지 않는다.
export const MAX_VOICES = 16;
/** 큰 한 방이 다른 효과음보다 커지는 배율 */
const BIG = 2.1;
const songs: Record<MusicFile, string> = { yard: yardSongUrl, theme: themeUrl, raid: raidSongUrl };
const uiCues = new Set<Cue>(['tap', 'menuMove', 'join', 'leave', 'denied', 'coin', 'upgrade', 'hire', 'best']);
const distant = new Set<Cue>(['hit', 'pop', 'wood', 'stone', 'raidFan', 'pillow', 'raidSpray', 'raidMortar', 'raidBreak']);
const foreground = new Set<Cue>(['pack', 'pierce', 'duo', 'trio', 'union', 'finale', 'roar', 'castle', 'warning', 'victory', 'defeat', 'hire', 'best', 'upgrade',
  'relicCommon', 'relicRare', 'relicEpic', 'relicLegendary',
  'boxArrive', 'boxSky', 'boxGround', 'frenzyEnd', 'raidHorn',
  'wardClash', 'wardCrack', 'wardShatter', 'lordHold', 'lightSwallow', 'dustAway', 'crownClink', 'crownDust', 'skyOpen', 'lordScream', 'catMeow', 'catPurr', 'beeHit']);
/** 이 소리가 나는 동안(초) 배경음악을 낮춘다. */
const ducks: Partial<Record<Cue, number>> = { relicCommon: 1.4, relicRare: 2, relicEpic: 1.7, relicLegendary: 3, boxSky: 1.6, boxGround: .8, wardClash: .8, wardShatter: 1, catMeow: .7, beeHit: .8 };
const cooldown: Partial<Record<Cue, number>> = {
  tap: .11, menuMove: .085, denied: .18, coin: .32, step: .12, blast: .2, pulse: .17, hit: .12, pop: .15,
  boss: .21, wood: .17, stone: .18, house: .26, castle: 1, sanctuary: .55,
  raidCannon: .095, raidRay: .068, raidFire: .14, raidFan: .155, pillow: .2, clockTick: .36, raidMortar: .15,
  raidBreak: .14, raidAlarm: .23, raidHalo: .38, raidSpray: .68,
  sword: .09, archer: .09, mage: .12, priest: .15, ready: .3,
  beeBuzz: 1.2, beeTease: .5,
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
  private breath?: Voice;
  private coinStep = -1;
  private readonly effects: GainNode;
  private readonly ui: GainNode;
  private readonly big: GainNode;

  constructor(private readonly ctx: BaseAudioContext, decoded: AudioBuffer, volume: number, uiVolume = volume) {
    for (const key of Object.keys(bank.clips) as Cue[]) {
      const takes = bank.clips[key].map(([start, size]) => {
        const from = Math.round(start * decoded.sampleRate / bank.rate);
        const frames = Math.round(size * decoded.sampleRate / bank.rate);
        // 녹음의 좌우 폭을 그대로 둔다. 위치에 따른 좌우 이동은 재생할 때 따로 더해진다.
        const clip = ctx.createBuffer(decoded.numberOfChannels, frames, decoded.sampleRate);
        for (let side = 0; side < decoded.numberOfChannels; side++) {
          clip.copyToChannel(decoded.getChannelData(side).subarray(from, from + frames), side);
        }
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
    this.effects = ctx.createGain();
    this.ui = ctx.createGain();
    this.effects.gain.value = volume;
    this.ui.gain.value = uiVolume;
    this.effects.connect(limiter);
    this.ui.connect(limiter);
    // 큰 한 방은 따로 모아 압축기를 건너뛰고, 겹친 소리가 찌그러지지 않게 맨 끝에서만 막는다
    this.big = ctx.createGain();
    this.big.gain.value = volume * BIG;
    const ceiling = ctx.createDynamicsCompressor();
    ceiling.threshold.value = -2;
    ceiling.knee.value = 0;
    ceiling.ratio.value = 20;
    ceiling.attack.value = .001;
    ceiling.release.value = .08;
    this.big.connect(ceiling);
    limiter.connect(ceiling);
    ceiling.connect(ctx.destination);
  }

  setVolume(value: number, uiVolume = value): void {
    this.effects.gain.setTargetAtTime(value, this.ctx.currentTime, .012);
    this.big.gain.setTargetAtTime(value * BIG, this.ctx.currentTime, .012);
    this.ui.gain.setTargetAtTime(uiVolume, this.ctx.currentTime, .012);
    if (!value) {
      for (const loop of this.loops.values()) this.fade(loop);
      this.loops.clear();
    }
  }

  // 숨소리는 UI나 전투 효과의 음량·동시 재생 제한과 독립된 환경음이다.
  setBreath(volume: number, clock?: () => number): void {
    if (!clock || !volume) {
      if (this.breath) this.fade(this.breath);
      this.breath = undefined;
      return;
    }
    if (!this.breath) {
      const source = this.ctx.createBufferSource(), level = this.ctx.createGain();
      source.buffer = this.buffers.get('sleepBreath')!.takes[0];
      source.loop = true;
      level.gain.value = 0;
      source.connect(level).connect(this.ctx.destination);
      source.start(0, clock() % source.buffer.duration);
      this.breath = { source, level };
    }
    this.breath.level.gain.setTargetAtTime(.085 * volume, this.ctx.currentTime, .07);
  }

  private start(key: Cue, gain: number, rate: number, pan: number, loop: boolean, after?: number): Voice {
    const source = this.ctx.createBufferSource(), level = this.ctx.createGain();
    // 재생이 허용된 경우에만 다음 소리로 넘어간다. 같은 효과의 모든 버전이 재생 간격을 공유한다.
    const clip = this.buffers.get(key)!;
    source.buffer = clip.takes[clip.next];
    clip.next = (clip.next + 1) % clip.takes.length;
    source.loop = loop;
    source.playbackRate.value = rate;
    level.gain.value = gain;
    source.connect(level);
    const channel = after !== undefined ? this.big : uiCues.has(key) ? this.ui : this.effects;
    if (pan && this.ctx.createStereoPanner) {
      const stereo = this.ctx.createStereoPanner();
      stereo.pan.value = Math.max(-1, Math.min(1, pan));
      level.connect(stereo).connect(channel);
    } else level.connect(channel);
    if (after) source.start(this.ctx.currentTime + after); else source.start();
    return { source, level };
  }

  play(key: Cue, volume = key === 'menuMove' ? .16 : .52, rate = 1, pan = 0): void {
    const now = this.ctx.currentTime;
    // 충돌이 빽빽해도 결정타·보상·경보가 들어갈 자리는 남겨 둔다.
    const limit = foreground.has(key) ? MAX_VOICES : MAX_VOICES - 3;
    const gap = now - (this.last.get(key) ?? -1);
    const interval = key === 'coin' && this.coinStep === 5 ? .95 : cooldown[key] ?? .035;
    if (this.voices.size >= limit || gap < interval) return;
    // 연타할 때 첫 타의 강세를 살리고 뒤에 겹쳐 들리는 소리만 낮춘다.
    const { takes } = this.buffers.get(key)!;
    const emphasis = takes.length > 1 ? .64 + .36 * Math.min(1, gap / .52) : 1;
    if (key === 'coin') {
      this.coinStep = gap > 1.35 ? 0 : Math.min(5, this.coinStep + 1);
      rate *= [1, 9/8, 1.25, 1.5, 5/3, 2][this.coinStep];
      volume *= 1 - .105 * this.coinStep;
    }
    this.last.set(key, now);
    const voice = this.start(key, volume * emphasis, rate, pan, false);
    this.voices.add(voice);
    voice.source.onended = () => this.voices.delete(voice);
  }

  layer(after: number, key: Cue, volume: number, rate = 1, pan = 0): void {
    if (this.voices.size >= MAX_VOICES + 8) return;
    this.last.set(key, this.ctx.currentTime + after);
    const voice = this.start(key, volume, rate, pan, false, after);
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

  cut(): void {
    for (const voice of this.voices) this.fade(voice);
    this.voices.clear();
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

export function yardPressure(raiders: number, biting: number): number {
  if (!raiders) return 0;
  return Math.min(1, .8 * Math.sqrt(raiders / 140) + Math.min(.45, biting * .055));
}

/** 소리 준비가 늦거나 브라우저가 재생을 막아도 입력·게임 루프를 기다리게 하지 않는다. */
export class GameAudio implements SoundOutput {
  private ctx?: AudioContext;
  private mixer?: Mixer;
  private readonly requested = new Set<MusicFile>();
  private music?: Music;
  private forest?: GainNode;
  private march?: GainNode;
  private pressure = 0;
  private zoom = 0;
  private elapsed = 0;
  private hushed = false;
  private mapOpen = false;
  private scene: MusicScene = 'yard';
  private breathClock?: () => number;
  private pendingUi?: { key: 'tap' | 'menuMove'; until: number };
  private readonly data = fetch(bankUrl).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null);

  constructor(private volume: number, private musicLevel = volume,
    private ambience = volume, private uiVolume = volume) {
    for (const event of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(event, this.unlock, true);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pendingUi = undefined;
        this.mixer?.setBreath(0);
        this.mixer?.stop();
        void this.ctx?.suspend().catch(() => {});
      } else if (this.ctx) this.unlock();
    });
  }

  get listening(): boolean { return this.ctx?.state === 'running'; }

  private loadSong(file: MusicFile): void {
    const ctx = this.ctx, music = this.music;
    if (!ctx || !music || this.requested.has(file)) return;
    this.requested.add(file);
    void fetch(songs[file]).then(async response => {
      if (!response.ok) { this.requested.delete(file); return; }
      music.load(file, await ctx.decodeAudioData(await response.arrayBuffer()));
    }).catch(() => { this.requested.delete(file); });
  }

  readonly unlock = (event?: Event): void => {
    if (event?.isTrusted === false || document.hidden || !window.AudioContext) return;
    if (!this.ctx) {
      try {
        const ctx = this.ctx = new AudioContext();
        ctx.onstatechange = () => this.syncTitleAudio();
        const music = this.music = new Music(ctx, this.musicVolume);
        music.change(this.scene, this.elapsed);
        music.defend(this.pressure);
        // 음악을 못 읽어도 효과음은 독립적으로 재생한다.
        this.loadSong('theme');
        this.loadSong('yard');
        if (this.scene === 'raid' || this.scene === 'battle') this.loadSong('raid');
        // 한 번만 시작해 화면을 오갈 때 같은 새소리가 처음부터 반복되지 않게 한다.
        for (const [key, url] of [['forest', yardUrl], ['march', marchUrl]] as const) void fetch(url).then(async response => {
          if (!response.ok) return;
          const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          this[key] = ctx.createGain();
          this[key].gain.value = 0;
          source.connect(this[key]).connect(ctx.destination);
          source.start();
          this.mixScene();
        }).catch(() => { /* 환경음은 선택 사항이다. */ });
        void this.data.then(async bytes => {
          if (!bytes) return;
          this.mixer = new Mixer(ctx, await ctx.decodeAudioData(bytes), this.volume, this.uiVolume);
          this.syncTitleAudio();
        }).catch(() => { /* 디코딩 실패 시 무음 */ });
      } catch { return; }
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  };

  setTitleBreath(clock?: () => number): void {
    this.breathClock = clock;
    this.syncTitleAudio();
  }

  private syncTitleAudio(): void {
    if (document.hidden || this.ctx?.state !== 'running' || !this.mixer) return;
    this.mixer.setBreath(this.ambience, this.breathClock);
    const cue = this.pendingUi;
    this.pendingUi = undefined;
    if (cue && performance.now() < cue.until) this.play(cue.key);
  }

  private get musicVolume(): number { return this.musicLevel * (this.mapOpen ? .4 : this.hushed ? .15 : 1); }

  private mixScene(): void {
    this.music?.setVolume(this.musicVolume);
    this.mixOutdoors();
  }

  yard(raiders: number, biting: number, zoom: number): void {
    const pressure = Math.round(yardPressure(raiders, biting) * 32) / 32;
    const distance = Math.round(Math.min(1, Math.max(0, zoom / 2.2)) * 20) / 20;
    if (pressure === this.pressure && distance === this.zoom) return;
    this.zoom = distance;
    this.pressure = pressure;
    this.music?.defend(pressure);
    this.mixOutdoors();
  }

  private mixOutdoors(): void {
    if (!this.ctx) return;
    const yard = this.scene === 'yard';
    const outdoors = yard || this.scene === 'rest' || this.scene === 'home' || this.scene === 'title';
    const wind = this.mapOpen ? .06 : this.scene === 'title' ? .105 : .18 * (1 - .47 * this.zoom);
    const feet = yard && !this.mapOpen ? this.pressure * (.065 + .135 * this.zoom) : 0;
    const now = this.ctx.currentTime;
    this.forest?.gain.setTargetAtTime(outdoors ? wind * this.ambience : 0, now, !this.ambience ? .012 : outdoors ? .55 : .15);
    this.march?.gain.setTargetAtTime(feet * this.ambience, now, !this.ambience ? .012 : yard ? .42 : .12);
  }

  setMapOpen(open: boolean): void {
    this.mapOpen = open;
    this.mixScene();
  }

  score(scene: MusicScene, hushed = false, elapsed = 0): void {
    this.elapsed = elapsed;
    this.music?.change(scene, elapsed);
    if (scene === this.scene && this.hushed === hushed) return;
    this.scene = scene;
    if (scene === 'raid' || scene === 'battle') this.loadSong('raid');
    this.hushed = hushed;
    this.mixScene();
  }

  /** 습격 전투 중 집 가까이 몰려온 마릿수. 많을수록 전투곡에 북과 브라스가 붙는다. */
  crowd(near: number): void { this.music?.crowd(near); }

  setVolume(value: number, music = value, ambience = value, uiVolume = value): void {
    this.volume = value;
    this.musicLevel = music;
    this.ambience = ambience;
    this.uiVolume = uiVolume;
    this.mixScene();
    this.mixer?.setVolume(value, uiVolume);
    if (!uiVolume) this.pendingUi = undefined;
    this.syncTitleAudio();
    if (!value && !uiVolume) this.mixer?.stop();
  }

  play(key: Cue, volume?: number, rate?: number, pan?: number): void {
    if (!(uiCues.has(key) ? this.uiVolume : this.volume) || document.hidden) return;
    // 호버만으로 재생할 수 있는 환경에서도 첫 팻말 이동부터 들리게 한다.
    if (key === 'menuMove' && !this.ctx) this.unlock();
    if (!this.ctx) return;
    // 첫 키 입력으로 오디오가 열릴 때만 짧게 기다린다. 뒤늦은 이동음은 확정음을 덮지 않는다.
    if ((!this.mixer || this.ctx.state !== 'running') && (key === 'tap' || key === 'menuMove')) {
      this.pendingUi = { key, until: performance.now() + (key === 'tap' ? 180 : 120) };
      return;
    }
    if (this.ctx.state !== 'running' || !this.mixer) return;
    if (this.scene === 'yard' && distant.has(key)) volume = (volume ?? .52) * (1 - .58 * this.zoom);
    this.mixer.play(key, volume, rate, pan);
    const seconds = ducks[key];
    if (seconds) this.music?.duck(seconds);
  }

  cut(): void { this.mixer?.cut(); }

  layer(after: number, key: Cue, volume: number, rate?: number, pan?: number): void {
    if (this.volume && !document.hidden && this.ctx?.state === 'running') this.mixer?.layer(after, key, volume, rate, pan);
  }

  duck(seconds: number): void { this.music?.duck(seconds); }

  sustain(key: Bed, volume: number, rate?: number): void {
    if (this.volume && !document.hidden && this.ctx?.state === 'running') this.mixer?.sustain(key, volume, rate);
  }
}
