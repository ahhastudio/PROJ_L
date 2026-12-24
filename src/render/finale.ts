import { frameScene } from '../storyboard/framing';
import { activeBoard, sample, track } from '../storyboard/tracks';
import { tr } from '../i18n';
import * as T from 'three';
import type { SoundOutput } from '../audio/mixer';
import type { ClassId, GameData } from '../sim/types';
import { gameLogo } from '../ui/game-logo';
import '../ui/finale.css';
import type { Party } from './actors';
import type { Stage } from './scene';
import type { World } from './world';
import type { ProjVisual } from './skill-visuals';
import { beamTip, BLOCKED_HIT, BLOCKED_SECONDS, CLINKS, ENDING, endingShot, hallTip, inHall, kick, ramp, STRIKE_OUT, SURGES, WARD_FACE } from '../ending-cinema';
import { STRIKE_HEIGHT } from './ending/castle-ward';
import { LordScene } from './ending/lord-scene';
import { CastleScene } from './ending/castle-scene';
import { EndingLens } from './ending/ending-lens';
import { Homecoming } from './homecoming';
import { BLAST } from './stage-mood';
import { fxTime } from './toon-fx';

/** 침실 장면과 임팩트 프레임의 길이(초) */
const HOME_SECONDS = 5.6, IMPACT = .26;
const ease = T.MathUtils.smoothstep;

/** 판 결과를 저장한 뒤에만 시작한다. 패널에서 계속하기를 누를 때까지 마지막 장면을 유지한다. */
export class Finale {
  private readonly lord: LordScene;
  private home?: Homecoming;
  private castle?: CastleScene;
  private lens?: EndingLens;
  private readonly layer = document.createElement('div');
  private readonly flash = document.createElement('div');
  private readonly message = document.createElement('div');
  private readonly logo = gameLogo();
  private readonly skipHint = document.createElement('span');
  private readonly aim = new T.Vector3();
  private readonly fieldVisible: boolean;
  private readonly overVisible: boolean;
  time = 0;
  skip = false;
  private skipped = false;
  scene: T.Scene;

  constructor(readonly won: boolean, private readonly stage: Stage, private readonly world: World, private readonly party: Party,
              private readonly data: GameData, private readonly audio: SoundOutput, private readonly ui: HTMLElement,
              shot: ProjVisual | undefined, awake: readonly ClassId[], touch: boolean, private readonly shake: number, built?: LordScene) {
    // 로딩 때 지어 둔 방이 있으면 그대로 쓴다: 부딪히는 순간에 지으면 화면이 멈칫한다
    const ready = won && built?.shot === shot ? built : undefined;
    this.lord = ready?.open(shake) ?? new LordScene(awake, shot, won, shake);
    this.scene = this.lord.scene;
    if (won && shot) { this.castle = new CastleScene(stage, world, data.zones.demonLordAt, shot, shake); this.lens = new EndingLens(stage); }
    if (!ready) this.lord.prepare(scene => stage.prepare(scene));
    world.showLandmarks(false);
    stage.mood.clear();
    stage.mood.tint(0xffc24a);
    this.fieldVisible = world.field.origin.visible;
    this.overVisible = !!stage.overlay?.visible;
    if (stage.overlay) stage.overlay.visible = false;
    world.field.origin.visible = false;
    this.layer.className = 'finale';
    this.flash.className = 'finale-light';
    this.message.className = 'finale-message';
    this.message.textContent = awake.length === 4 ? tr('The seal is cracking!') : tr('The Demon Lord is shielded!');
    const sub = document.createElement('strong');
    sub.textContent = awake.length === 4 ? tr('Hit the castle with all four heroes together.') : tr('Max each hero’s final skill to wake the guardians  ·  {0}/4', awake.length);
    this.message.append(sub);
    this.skipHint.textContent = touch ? tr('Tap to skip') : tr('Skip  [Esc]');
    this.layer.append(this.message, this.logo, this.skipHint, this.flash);
    this.ui.classList.add('in-finale');
    this.ui.append(this.layer);
    this.audio.play('boss', .44, .78);
    this.update(0);
  }

  get atHome(): boolean { return this.won && this.time >= ENDING.home; }
  /** 마왕이 흩어지는 동안은 음악을 낮춘다. */
  get hushed(): boolean { return this.won && this.time >= ENDING.void && this.time < ENDING.home; }

  get done(): boolean { return this.time >= (this.won ? ENDING.home + HOME_SECONDS : BLOCKED_SECONDS); }

  update(dt: number): void {
    const was = this.time, cam = this.stage.camera;
    if (this.skip && !this.skipped) { this.skipped = true; this.audio.cut?.(); }
    const t = this.time = this.skip ? (this.won ? ENDING.home + HOME_SECONDS : BLOCKED_SECONDS) : was + dt;
    const crossed = (at: number) => !this.skip && was < at && t >= at;
    this.skipHint.hidden = this.done;
    this.message.hidden = this.won || t < BLOCKED_HIT + .17;
    this.logo.hidden = !this.won || t < ENDING.home + 3.72;
    if (!this.won) {
      fxTime.value += dt;
      if (crossed(BLOCKED_HIT)) { this.audio.play('wardClash', .7, 1.15); this.audio.play('denied', .6, .75); }
      this.shine(.72 * kick(t, BLOCKED_HIT, .1));
      this.lord.blocked(t, cam);
      return;
    }
    if (t < ENDING.home) {
      fxTime.value += dt;
      this.sing(crossed);
      this.shine(this.white(t));
      this.print(t);
      const hall = inHall(endingShot(t));
      if (hall || !this.castle) {
        this.scene = this.lord.scene;
        this.lord.at(t, cam);
        if (t >= ENDING.hall && t < ENDING.sky) frameScene(cam, sample(activeBoard.tracks[track('ending', cam.aspect < 1, 'camera')], 1000 * (t - ENDING.hall) / (ENDING.sky - ENDING.hall)));
      } else {
        this.scene = this.stage.scene;
        this.castle.at(t, cam);
        this.world.update(0, this.data.zones.demonLordAt);
        this.world.fadeWard(this.data.zones.barrierAt, 1);
      }
      this.lens?.at(t, hall ? this.aim.set(0, 8, hallTip(t)) : this.aim.set(0, STRIKE_HEIGHT, beamTip(t)));
      return;
    }
    const end = t - ENDING.home;
    this.shine(1 - ease(end, 0, .4));
    if (!this.home) {
      this.castle?.dispose(); this.castle = undefined;
      this.lens?.dispose(); this.lens = undefined;
      this.stage.mood.clear();
      this.world.setCastleCollapse(1);
      this.home = new Homecoming(this.stage, this.party);
      this.scene = this.home.scene;
      // 귀환 음악에 이미 종소리가 있어 승리 팡파레를 겹치지 않는다.
    }
    for (let i = 0; i < 5; i++) if (crossed(ENDING.home + .55 * i)) this.audio.play('pop', .12, .86 + .05 * i);
    for (const at of [1.44, 1.94, 2.44]) if (crossed(ENDING.home + at)) this.audio.play('step', .25, .7);
    this.home.update(end, dt, cam);
  }

  private shine(amount: number): void {
    this.flash.style.background = '#fff9e7';
    this.flash.style.opacity = String(Math.min(1, amount));
  }

  /** 장면을 잇는 빛: 결계가 깨질 때, 성문 안으로 들어설 때, 빛에 삼켜질 때, 고요한 방이 드러날 때, 집으로 갈 때. */
  private white(t: number): number {
    const E = ENDING, soft = this.shake > 0 ? 1 : .6;
    return Math.max(soft * .5 * kick(t, E.shatter, .09), soft * .55 * kick(t, E.hall - .05, .1, .05),
      ramp(t, E.give + .02, E.void - .02) * (1 - ramp(t, E.void, E.void + .4)),
      ramp(t, E.dusted + .1, E.hush - .06) * (1 - ramp(t, E.hush, E.hush + .75)),
      ramp(t, E.sky - .2, E.sky - .02) * (1 - ramp(t, E.sky, E.sky + .35)), ramp(t, E.home - .55, E.home - .05));
  }

  /** 부딪히는 두 순간(결계, 마왕의 두 손)에만 흑백 임팩트 프레임을 넣는다. 화면 흔들림을 끈 사람에게는 넣지 않는다. */
  private print(t: number): void {
    const { mood } = this.stage, E = ENDING, first = t < E.hall, at = first ? 0 : E.clash, k = (t - at) / IMPACT;
    mood.play(BLAST, this.shake > 0 && t >= at ? k : -1, t - at);
    mood.print.w = first ? 7 : 23;
    if (first) this.aim.set(0, STRIKE_HEIGHT, WARD_FACE); else this.aim.set(0, 6.4, hallTip(t));
    mood.aim(this.aim);
  }

  /** 유리와 돌이 부딪히고, 마왕은 비명을 지르며 부서지고, 그 뒤에야 오르골만 남는다(tools/ending_cues.py가 같은 시간표로 굽는다). */
  private sing(crossed: (at: number) => boolean): void {
    const E = ENDING, play = (at: number, key: Parameters<SoundOutput['play']>[0], volume: number, rate = 1) => { if (crossed(at)) this.audio.play(key, volume, rate); };
    play(.001, 'wardClash', .95);
    // 한 마리씩 울부짖으며 뛰쳐나가 제 봉인을 깨뜨린다
    (['tiger', 'dragon', 'phoenix', 'tortoise'] as const).forEach((call, i) => play(E.seals[i] - STRIKE_OUT + .04, call, .46));
    E.seals.forEach((at, i) => { play(at, 'wardCrack', .7 + .08 * i, .9 + .1 * i); play(at, 'stone', .4, 1.1 + .08 * i); });
    play(E.shatter, 'wardShatter', 1);
    play(E.gate, 'stone', .7, .8); play(E.gate + .02, 'castle', .34, 1.25); play(E.hall - .12, 'rush', .5, .9);
    play(E.clash, 'lordHold', 1);
    SURGES.forEach((at, i) => play(at, 'rush', .34 + .08 * i, .8 + .12 * i));
    play(E.void - .06, 'lightSwallow', .9);
    play(E.void + .16, 'lordScream', 1);
    play(E.dust, 'dustAway', .95);
    CLINKS.forEach((at, i) => play(E.crown + at, 'crownClink', .7 * .62 ** i, 1 + .06 * i));
    play(E.scatter, 'crownDust', .85);
    play(E.sky, 'skyOpen', 1); play(E.fall, 'castle', .6);
  }

  dispose(): void {
    this.castle?.dispose(); this.lens?.dispose();
    this.stage.mood.clear();
    this.world.showLandmarks(true);
    this.home?.dispose();
    this.lord.dispose();
    this.world.field.origin.visible = this.fieldVisible;
    if (this.stage.overlay) this.stage.overlay.visible = this.overVisible;
    this.ui.classList.remove('in-finale');
    this.layer.remove();
  }
}
