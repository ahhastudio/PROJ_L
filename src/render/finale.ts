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
import { LordScene } from './lord-scene';
import { Homecoming } from './homecoming';
import { CastleBreach, ENTER_HALL, GATE_HIT, LORD_HIT } from './castle-breach';
import { fxTime } from './toon-fx';

const COLLAPSE = ENTER_HALL + 4.45, BLOCK_END = 4.6, HOME_SECONDS = 5.6;
const ease = T.MathUtils.smoothstep;

/** 판 결과를 저장한 뒤에만 시작한다. 패널에서 계속하기를 누를 때까지 마지막 장면을 유지한다. */
export class Finale {
  private readonly lord: LordScene;
  private home?: Homecoming;
  private breach?: CastleBreach;
  private readonly layer = document.createElement('div');
  private readonly flash = document.createElement('div');
  private readonly message = document.createElement('div');
  private readonly logo = gameLogo();
  private readonly skipHint = document.createElement('span');
  private readonly homeAt: number;
  private readonly fieldVisible: boolean;
  private readonly overVisible: boolean;
  time = 0;
  skip = false;
  scene: T.Scene;

  constructor(readonly won: boolean, private readonly stage: Stage, private readonly world: World, private readonly party: Party,
              private readonly data: GameData, private readonly audio: SoundOutput, private readonly ui: HTMLElement,
              shot: ProjVisual | undefined, awake: readonly ClassId[], touch: boolean, private readonly shake: number) {
    const rotation = stage.camera.quaternion.clone();
    this.lord = new LordScene(awake, shot, rotation);
    this.scene = this.lord.scene;
    if (won && shot) this.breach = new CastleBreach(stage, world.demonCastle, data.zones.demonLordAt, shot, rotation);
    this.homeAt = COLLAPSE + data.balance.ending.collapseSeconds;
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
    this.audio.play('boss', .55, .78);
    this.update(0);
  }

  get atHome(): boolean { return this.won && this.time >= this.homeAt; }

  get done(): boolean { return this.time >= (this.won ? this.homeAt + HOME_SECONDS : BLOCK_END); }

  update(dt: number): void {
    const was = this.time, cam = this.stage.camera;
    const t = this.time = this.skip ? (this.won ? this.homeAt + HOME_SECONDS : BLOCK_END) : was + dt;
    const crossed = (at: number) => !this.skip && was < at && t >= at;
    const hall = t - (this.won ? ENTER_HALL : 0);
    if (this.won && crossed(GATE_HIT)) this.audio.play('stone', .95, .72);
    if (this.won && crossed(ENTER_HALL)) this.audio.play('rush', .61, .9);
    if (crossed(this.won ? ENTER_HALL + LORD_HIT : LORD_HIT)) this.audio.play(this.won ? 'finale' : 'denied', .8, .75);
    if (crossed(ENTER_HALL + 1.7) && this.won) this.audio.play('roar', .57, .84);
    if (crossed(COLLAPSE) && this.won) this.audio.play('castle', .94);
    const end = t - this.homeAt;
    this.message.hidden = this.won || t < 1.42;
    this.logo.hidden = !this.won || end < 3.72;
    this.skipHint.hidden = this.done;
    const pulse = (d: number, width: number) => 1 - ease(Math.abs(d), 0, width);
    const impact = this.won ? .93 * pulse(hall - LORD_HIT - .18, .2) : .72 * pulse(hall - LORD_HIT, .22);
    const gate = this.won ? Math.max(.2 * pulse(t - GATE_HIT, .13), .62 * pulse(hall, .155)) : 0;
    const white = this.won ? ease(t, COLLAPSE - .45, COLLAPSE) * (1 - ease(t, COLLAPSE, COLLAPSE + .48)) : 0;
    this.flash.style.background = '#fff9e7';
    this.flash.style.opacity = String(Math.max(impact, gate, white, this.won ? pulse(end, .32) : 0));
    if (this.won && t < COLLAPSE) fxTime.value += dt;
    if (this.breach && hall < 0) {
      this.scene = this.stage.scene;
      this.breach.update(t, dt, cam, this.shake);
      this.world.update(0, this.data.zones.demonLordAt);
      // 광선이 외곽 결계에 닿으면 결계 전체가 꺼진다. 성문은 그 뒤에도 닫혀 있다.
      const barrier = this.data.zones.demonLordAt - this.data.zones.barrierAt;
      this.world.fadeWard(this.data.zones.barrierAt, ease(barrier - this.breach.tipZ, 0, 42));
      return;
    }
    this.breach?.enterHall();
    if (!this.won || t < COLLAPSE) {
      this.scene = this.lord.scene;
      this.lord.update(Math.max(0, hall), dt, this.won, cam);
    } else if (end < 0) {
      this.scene = this.stage.scene;
      const e = this.data.balance.ending, k = (t - COLLAPSE) / e.collapseSeconds;
      this.world.setCastleCollapse(k);
      const tremor = this.shake * e.shake * Math.sin(t * 59) * Math.sin(k * Math.PI);
      cam.position.set(e.eye[0] * (1 - k * .72), e.eye[1] + 40 + k * 62 + tremor * 5, e.focusBack + 130 - 85 * k);
      cam.fov = Math.min(90, 43 * Math.max(1, 1.25 / cam.aspect)); cam.updateProjectionMatrix();
      cam.lookAt(tremor * 5, e.lookHeight + 57 * (1 - k), 0);
      this.world.update(0, this.data.zones.demonLordAt);
      this.world.fadeWard(this.data.zones.barrierAt, 1);
    } else {
      if (!this.home) {
        this.breach?.dispose(); this.breach = undefined;
        this.world.setCastleCollapse(1);
        this.home = new Homecoming(this.stage, this.party);
        this.scene = this.home.scene;
        this.audio.play('victory', .68);
      }
      for (let i = 0; i < 5; i++) if (crossed(this.homeAt + .55 * i)) this.audio.play('pop', .29, 1 + .07 * i);
      for (const at of [1.44, 1.94, 2.44]) if (crossed(this.homeAt + at)) this.audio.play('step', .25, .7);
      this.home.update(end, dt, cam);
    }
  }

  dispose(): void {
    this.breach?.dispose();
    this.home?.dispose();
    this.lord.dispose();
    this.world.field.origin.visible = this.fieldVisible;
    if (this.stage.overlay) this.stage.overlay.visible = this.overVisible;
    this.ui.classList.remove('in-finale');
    this.layer.remove();
  }
}
