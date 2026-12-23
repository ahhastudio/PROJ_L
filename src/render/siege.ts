// 네 영웅의 합동기가 인간 성의 결계에 닿은 뒤의 장면: 뚫고 무너뜨리거나, 신수가 막아서거나, 힘이 모자라 튕겨 나온다.
// 겉모습은 엔딩(finale.ts)과 같은 띠를 쓰고, 같은 자리에서 불린다. 판 결과를 저장한 뒤에만 시작한다.
import * as T from 'three';
import type { SoundOutput } from '../audio/mixer';
import { tr } from '../i18n';
import { kick, STRIKE_OUT, WARD_FACE } from '../ending-cinema';
import { BEATS, HERO_FLIGHT, repelAt, SIEGE, siegeSeconds, siegeSpeed, siegeTip, type SiegeKind } from '../siege-cinema';
import type { WardHold } from '../sim/types';
import { formatNumber } from '../ui/format';
import '../ui/finale.css';
import { STRIKE_HEIGHT } from './ending/castle-ward';
import { EndingLens } from './ending/ending-lens';
import { SiegeScene } from './ending/siege-scene';
import type { Stage } from './scene';
import type { ProjVisual } from './skill-visuals';
import { BLAST } from './stage-mood';
import { fxTime } from './toon-fx';
import type { World } from './world';

const IMPACT = .26;
const CALLS = ['tiger', 'dragon', 'phoenix', 'tortoise'] as const, SHOTS = ['sword', 'archer', 'mage', 'priest'] as const;

/** hold가 없으면 결계를 뚫은 것이다. guardians: 따라온 신수의 번호(직업 순서), gold: 성에서 번 골드, colors: 네 영웅의 색 */
export interface SiegeCast { hold?: WardHold; guardians: readonly number[]; gold: number; colors: readonly number[]; }

export class Siege {
  /** 엔딩과 달리 끝나면 바로 마당으로 돌아간다. */
  readonly won = false;
  readonly atHome = false;
  readonly hushed = false;
  readonly scene: T.Scene;
  time = 0;
  skip = false;
  private skipped = false;
  private readonly kind: SiegeKind;
  private readonly order: readonly number[];
  private readonly castle: SiegeScene;
  private readonly lens: EndingLens;
  private readonly layer = document.createElement('div');
  private readonly flash = document.createElement('div');
  private readonly message = document.createElement('div');
  private readonly skipHint = document.createElement('span');
  private readonly aim = new T.Vector3();
  private readonly fieldVisible: boolean;
  private readonly overVisible: boolean;

  constructor(private readonly stage: Stage, private readonly world: World, private readonly at: number, private readonly audio: SoundOutput, private readonly ui: HTMLElement,
              shot: ProjVisual, private readonly cast: SiegeCast, touch: boolean, private readonly shake: number) {
    this.kind = cast.hold ? (cast.hold.hold === 'guardians' ? 'guardians' : 'weak') : 'break';
    this.order = this.kind === 'guardians' ? cast.guardians : [0, 1, 2, 3];
    this.scene = stage.scene;
    this.castle = new SiegeScene(stage, world, at, shot, shake, this.kind, this.order, cast.hold?.ratio ?? 1, cast.colors);
    this.lens = new EndingLens(stage, this.kind === 'guardians' ? undefined : cast.colors.map(c => new T.Color(c)));
    world.showLandmarks(false);
    stage.mood.clear();
    stage.mood.tint(0xffc24a);
    this.fieldVisible = world.field.origin.visible; this.overVisible = !!stage.overlay?.visible;
    world.field.origin.visible = false;
    if (stage.overlay) stage.overlay.visible = false;
    this.layer.className = 'finale';
    this.flash.className = 'finale-light';
    this.message.className = 'finale-message';
    const [title, line] = this.words(touch), sub = document.createElement('strong');
    this.message.textContent = title; sub.textContent = line;
    this.message.append(sub);
    this.skipHint.textContent = touch ? tr('Tap to skip') : tr('Skip  [Esc]');
    this.layer.append(this.message, this.skipHint, this.flash);
    ui.classList.add('in-finale');
    ui.append(this.layer);
    this.update(0);
  }

  private words(touch: boolean): [string, string] {
    if (this.kind === 'break') return [tr('Human Castle Taken!'), tr('Gold +{0}', formatNumber(this.cast.gold))];
    if (this.kind === 'guardians') return [tr('The guardians protect the humans!'), tr(touch ? 'Let your guardians rest, then attack with all four heroes.' : 'Let your guardians rest [G], then attack with all four heroes.')];
    return [tr('The barrier holds!'), tr('You have {0}% of the power it takes.', Math.min(99, Math.max(1, Math.floor(this.cast.hold!.ratio * 100))))];
  }

  private get seconds(): number { return siegeSeconds(this.kind, this.order.length); }
  get done(): boolean { return this.time >= this.seconds; }

  update(dt: number): void {
    const was = this.time, { kind, stage } = this, beats = this.order.length;
    if (this.skip && !this.skipped) { this.skipped = true; this.audio.cut?.(); }
    const t = this.time = this.skip ? this.seconds : was + dt;
    this.skipHint.hidden = this.done;
    this.message.hidden = t < (kind === 'break' ? SIEGE.title : repelAt(beats) + .6);
    fxTime.value += dt;
    if (!this.skip) this.sing(at => was < at && t >= at);
    const soft = this.shake > 0 ? 1 : .6;
    this.flash.style.background = '#f4fbff';
    this.flash.style.opacity = String(Math.min(1, kind === 'break' ? soft * Math.max(.5 * kick(t, SIEGE.shatter, .09), .62 * kick(t, SIEGE.burst, .16, .05)) : soft * .55 * kick(t, repelAt(beats), .1)));
    // 부딪히는 순간에만 흑백 임팩트 프레임을 넣는다
    stage.mood.play(BLAST, this.shake > 0 ? t / IMPACT : -1, t);
    stage.mood.print.w = 7;
    stage.mood.aim(this.aim.set(0, STRIKE_HEIGHT, -WARD_FACE));
    this.castle.at(t, stage.camera);
    this.world.update(0, this.at);
    this.lens.at(t, this.aim.set(0, STRIKE_HEIGHT, -siegeTip(kind, beats, t)), siegeSpeed(kind, beats, t));
  }

  private sing(crossed: (at: number) => boolean): void {
    const { kind, order } = this, beats = order.length, end = repelAt(beats);
    const play = (at: number, key: Parameters<SoundOutput['play']>[0], volume: number, rate = 1) => { if (crossed(at)) this.audio.play(key, volume, rate); };
    play(.001, 'wardClash', .95);
    order.forEach((c, i) => {
      const at = BEATS[i];
      if (kind === 'guardians') {
        play(at - STRIKE_OUT + .04, CALLS[c], .46);
        play(at, 'assemble', .42, 1 + .1 * i); play(at, 'pulse', .4, .8 + .1 * i);
        return;
      }
      play(at - HERO_FLIGHT, SHOTS[c], .55);
      if (kind === 'break') { play(at, 'wardCrack', .7 + .08 * i, .9 + .1 * i); play(at, 'stone', .4, 1.1 + .08 * i); }
      else play(at, 'wardCrack', .42, 1.25 + .06 * i);
    });
    if (kind === 'break') {
      play(SIEGE.shatter, 'wardShatter', 1);
      play(SIEGE.gate, 'stone', .7, .8); play(SIEGE.burst, 'skyOpen', .8); play(SIEGE.fall, 'castle', .95);
      play(SIEGE.title, 'victory', .55);
      return;
    }
    play(end, 'wardClash', 1, .82); play(end + .05, 'denied', .5, .75);
    if (kind === 'guardians') play(end + .2, 'roar', .4, .8);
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
