import { tr } from '../i18n';
import * as T from 'three';
import { BEASTS } from './guardian-art';
import { GuardianReveal, AWAKEN_SECONDS } from './guardian-reveal';
import { activeBoard } from '../storyboard/tracks';
import type { Party } from './actors';
import type { Stage } from './scene';
import type { World } from './world';
import type { ClassId, SpiritLevels } from '../sim/types';
import type { SoundOutput } from '../audio/mixer';
import { CLASS_LABEL } from '../ui/hud';
import { GUARDIANS, drawSeals } from '../ui/seals';

const HIRE_SECONDS = 1.92;

export type Reveal = { kind: 'hire' | 'guardian'; cls: ClassId };

/** 같은 방문에 얻은 동료와 신수만 차례로 비춘다. 카메라와 배우는 마당에 돌려준다. */
export class Unlocks {
  readonly backdrop = new GuardianReveal();
  private readonly layer = document.createElement('div');
  private readonly message = document.createElement('div');
  private readonly hint = document.createElement('span');
  private queue: Reveal[] = [];
  private levels?: SpiritLevels;
  private duration = AWAKEN_SECONDS;
  private awake: ClassId[] = [];
  private time = 0;
  private overlayVisible = false;
  skip = false;

  constructor(private readonly stage: Stage, private readonly world: World, private readonly party: Party,
              private readonly audio: SoundOutput, private readonly ui: HTMLElement) {
    this.layer.className = 'finale unlock';
    this.message.className = 'finale-message';
    this.layer.append(this.message, this.hint);
  }

  get scene(): T.Scene { return this.queue[0]?.kind === 'guardian' ? this.backdrop : this.stage.scene; }
  get playing(): boolean { return this.queue.length > 0; }

  start(queue: Reveal[], awake: readonly ClassId[], touch: boolean, levels?: SpiritLevels): void {
    this.levels = levels;
    this.queue = queue.slice();
    this.awake = awake.filter(c => !queue.some(q => q.kind === 'guardian' && q.cls === c));
    this.skip = false;
    this.overlayVisible = !!this.stage.overlay?.visible;
    if (this.stage.overlay) this.stage.overlay.visible = false;
    this.hint.textContent = touch ? tr('Tap to skip') : tr('Skip  [Esc]');
    this.ui.classList.add('in-finale');
    this.ui.append(this.layer);
    this.begin();
  }

  private begin(): void {
    const { cls, kind } = this.queue[0];
    this.time = 0;
    this.layer.classList.toggle('guardian-reveal', kind === 'guardian');
    const sub = document.createElement('strong');
    this.duration = HIRE_SECONDS;
    if (kind === 'hire') {
      for (const h of this.party.members) h.actor.object.visible = h.cls === cls;
      this.message.textContent = tr('{0} joined!', tr(CLASS_LABEL[cls]));
      sub.textContent = tr('Ready for team attacks');
      this.world.setYardTargets([{ x: 0, y: 6.9, h: 1 }]);
      this.audio.play('join', .62);
    } else {
      const level = this.levels?.[cls] ?? 5;
      const adult = level >= 5;
      this.duration = adult ? AWAKEN_SECONDS : level === 1 ? 2.8 : 1.95;
      if (adult) this.awake.push(cls);
      const name = tr(GUARDIANS[cls][0]);
      this.message.textContent = tr(adult ? '{0} awakened!' : level === 1 ? '{0} spirit joined!' : '{0} grew!', name);
      sub.textContent = adult
        ? this.awake.length === 4 ? tr('Aim north with all four heroes!') : tr('Guardians  ·  {0}/4', this.awake.length)
        : tr('Spirit Lv. {0}/5  ·  Awakens at Lv. 5', level);
      const seals = document.createElement('canvas');
      seals.width = 400; seals.height = 110;
      const ctx = seals.getContext('2d')!;
      if (adult) drawSeals(ctx, 200, 55, 38, this.awake);
      else {
        ctx.translate(200, 55);
        ctx.rotate(Math.PI/4);
        for (let i = 0; i < 5; i++) {
          const d = (i-2)*44;
          ctx.fillStyle = i < level ? GUARDIANS[cls][1] : '#57435f';
          ctx.strokeStyle = '#23152f';
          ctx.lineWidth = 6;
          ctx.fillRect(d-16,-d-16,32,32);
          ctx.strokeRect(d-16,-d-16,32,32);
        }
      }
      this.message.prepend(seals);
      this.audio.play('awaken', adult ? .42 : .32, .8 + level * .05);
      if (level >= 3) this.audio.play(BEASTS[cls].kind, adult ? .61 : .31, 1 + (5 - level) * .13);
    }
    this.message.append(sub);

  }

  update(dt: number): void {
    if (this.skip || this.time + dt >= this.duration) {
      const q = this.queue.shift()!;
      if (q.kind === 'hire') this.party.members.find(h => h.cls === q.cls)!.actor.play('idle');
      if (this.skip) { this.audio.cut?.(); this.queue.length = 0; }
      if (!this.playing) {
        for (const h of this.party.members) h.actor.object.visible = h.visible;
        if (this.stage.overlay) this.stage.overlay.visible = this.overlayVisible;
        this.ui.classList.remove('in-finale');
        this.layer.remove();
        return;
      }
      this.begin();
      dt = 0;
    }
    const { kind, cls } = this.queue[0], cam = this.stage.camera;
    const t = this.time += dt;
    const rise = kind === 'guardian' ? T.MathUtils.smoothstep(t, .48, .78) : T.MathUtils.smoothstep(t, .16, .37);
    this.message.style.opacity = String(rise);
    this.message.style.transform = 'translateY(' + (1 - rise) * 28 + 'px)';
    if (kind === 'hire') {
      cam.fov = Math.min(88, 46 * Math.max(1, 1.24 / cam.aspect));
      cam.updateProjectionMatrix();
      const hero = this.party.members.find(h => h.cls === cls)!.actor;
      const jump = .99, land = 1.36;
      const k = T.MathUtils.smoothstep(t, 0, 1.13), y = 4.25 + k * 2.65;
      hero.object.position.set(0, .18 * Math.sin(Math.PI * T.MathUtils.smoothstep(t, jump, land)), -y);
      hero.object.rotation.y = Math.PI - k * .26;
      hero.play(k < 1 ? 'walk' : 'idle');
      hero.setWalkSpeed?.(k < 1 ? 3.3 : 0);
      hero.update(dt);
      cam.position.set(.92, 1.36, -9.45 - 1.15 * k);
      cam.lookAt(0, .92, -y);
      this.world.update(0, 0);
      if ((t < jump && hero.stepped) || (t - dt < land && t >= land)) this.audio.play('step', .38);
    } else {
      this.backdrop.show(cam, cls, t, this.duration, this.levels?.[cls] ?? 5, activeBoard);
      if (t - dt < .51 && t >= .51) this.audio.play('assemble', .16 + .06 * (this.levels?.[cls] ?? 5));
    }
  }
}
