// 네 신수 없이 날린 공격이 마왕성의 결계에 막히는 장면(엔딩·인간 성과 같은 자리에서 불린다). 판 결과를 저장한 뒤에만 시작한다.
import * as T from 'three';
import type { SoundOutput } from '../audio/mixer';
import { kick, WARD_FACE } from '../ending-cinema';
import { REBUFF, rebuffSeconds, rebuffSpeed, rebuffTip } from '../rebuff-cinema';
import { tr } from '../i18n';
import '../ui/finale.css';
import { STRIKE_HEIGHT } from './ending/castle-ward';
import { EndingLens } from './ending/ending-lens';
import { rebuffColors, RebuffScene, type RebuffShot } from './ending/rebuff-scene';
import type { Stage } from './scene';
import type { ProjVisual } from './skill-visuals';
import { BLAST } from './stage-mood';
import { fxTime } from './toon-fx';
import type { World } from './world';

/** 흑백 임팩트 프레임의 길이(초) */
const IMPACT = .2;

/** first: 처음 막힌 때(설명을 읽을 만큼 더 머문다), words: 튕겨 난 뒤에 뜨는 제목과 설명(없으면 글자 없이 지나간다) */
export interface RebuffCast extends RebuffShot { first: boolean; words?: readonly [string, string]; }

export class Rebuff {
  readonly won = false;
  readonly atHome = false;
  readonly hushed = false;
  readonly scene: T.Scene;
  time = 0;
  skip = false;
  private skipped = false;
  private readonly castle: RebuffScene;
  private readonly lens: EndingLens;
  private readonly layer = document.createElement('div');
  private readonly flash = document.createElement('div');
  private readonly message = document.createElement('div');
  private readonly skipHint = document.createElement('span');
  private readonly aim = new T.Vector3();
  private readonly fieldVisible: boolean;
  private readonly overVisible: boolean;

  /** 처음 막혔을 때 알리는 제목과 한 줄 */
  words(): readonly [string, string] | undefined { return this.cast.words; }

  constructor(private readonly stage: Stage, private readonly world: World, private readonly at: number, private readonly audio: SoundOutput, private readonly ui: HTMLElement,
              shot: ProjVisual | undefined, private readonly cast: RebuffCast, touch: boolean, private readonly shake: number) {
    const { warm, hot, deep } = rebuffColors(cast);
    this.scene = stage.scene;
    this.castle = new RebuffScene(stage, at, shot, cast, shake);
    this.lens = new EndingLens(stage, [warm, hot, deep, warm].map(c => new T.Color(c)));
    world.showLandmarks(false);
    stage.mood.clear();
    stage.mood.tint(warm);
    this.fieldVisible = world.field.origin.visible; this.overVisible = !!stage.overlay?.visible;
    world.field.origin.visible = false;
    if (stage.overlay) stage.overlay.visible = false;
    this.layer.className = 'finale';
    this.flash.className = 'finale-light';
    this.message.className = 'finale-message';
    if (cast.words) {
      const sub = document.createElement('strong');
      this.message.textContent = cast.words[0]; sub.textContent = cast.words[1]; this.message.append(sub);
    }
    this.skipHint.textContent = touch ? tr('Tap to skip') : tr('Skip  [Esc]');
    this.skipHint.hidden = !cast.first;
    this.layer.append(this.message, this.skipHint, this.flash);
    ui.classList.add('in-finale');
    ui.append(this.layer);
    this.update(0);
  }

  get seconds(): number { return rebuffSeconds(this.cast.first); }
  get done(): boolean { return this.time >= this.seconds; }

  update(dt: number): void {
    const was = this.time, { stage } = this;
    if (this.skip && !this.skipped) { this.skipped = true; this.audio.cut?.(); }
    const t = this.time = this.skip ? this.seconds : was + dt;
    if (this.done) this.skipHint.hidden = true;
    this.message.hidden = !this.cast.words || t < REBUFF.words;
    fxTime.value += dt;
    if (!this.skip) this.sing(at => was <= at && t > at);
    this.flash.style.background = '#fff1fa';
    this.flash.style.opacity = String((this.shake > 0 ? .5 : .3) * kick(t, REBUFF.out, .08));
    // 부딪히는 순간에만 흑백 임팩트 프레임을 넣는다
    stage.mood.play(BLAST, this.shake > 0 ? t / IMPACT : -1, t);
    stage.mood.print.w = 7;
    stage.mood.aim(this.aim.set(0, STRIKE_HEIGHT, WARD_FACE));
    this.castle.at(t, stage.camera);
    this.world.update(0, this.at);
    this.world.fadeDemonVeil(1);
    this.lens.at(t, this.aim.set(0, STRIKE_HEIGHT, rebuffTip(t)), rebuffSpeed(t));
  }

  private sing(crossed: (at: number) => boolean): void {
    const { push, out } = REBUFF, { cls } = this.cast;
    const play = (at: number, key: Parameters<SoundOutput['play']>[0], volume: number, rate = 1) => { if (crossed(at)) this.audio.play(key, volume, rate); };
    play(0, 'wardClash', .8, 1.1);
    if (cls === 'sword') { play(0, 'slice', .55, .7); play(push, 'slice', .5, .9); }
    else if (cls === 'archer') { play(0, 'blast', .4, 1.5); play(.1, 'pulse', .4, 1.6); play(push, 'pulse', .5, 1.3); }
    else { play(0, 'blast', .6, .8); play(push, 'blast', .42, 1.1); }
    play(push, 'wardCrack', .42, 1.2);
    play(out, 'wardClash', .9, .78); play(out + .03, 'denied', .5, .75); play(out + .05, 'blast', .4, .6);
  }

  dispose(): void {
    this.castle.dispose(); this.lens.dispose();
    this.stage.mood.clear();
    this.world.showLandmarks(true);
    this.world.field.origin.visible = this.fieldVisible;
    if (this.stage.overlay) this.stage.overlay.visible = this.overVisible;
    this.ui.classList.remove('in-finale');
    this.layer.remove();
  }
}
