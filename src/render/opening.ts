import { tr } from '../i18n';
import * as THREE from 'three';
import type { SoundOutput } from '../audio/mixer';
import { formatDistance } from '../ui/format';
import type { Party } from './actors';
import type { Actor } from './assets';
import { bedroom } from './bedroom';
import { WEAPON_CORE } from './hero-weapons';
import type { Stage } from './scene';
import type { World } from './world';

const { smoothstep: ease, clamp, lerp } = THREE.MathUtils;
const LAND = 1.95, GRAB = 2.62, OUTSIDE = 4.25, REVERSE = 5.48, CASTLE = 6.65, END = 8.35;
const sounds = [
  [.96, 'pop', .14, .82],
  [GRAB, 'slice', .35, 1.16], [3.06, 'ready', .26, .97], [3.63, 'wood', .18, .86],
  [CASTLE, 'boss', .32, .82],
] as const;

/** 새 게임 전용. 실내만 무대를 바꾸고 현관과 마왕성은 실제 필드에서 찍는다. */
export class Opening {
  private readonly room = bedroom();
  private readonly hero: Actor;
  private readonly core?: THREE.Object3D;
  private readonly prop?: THREE.Object3D;
  private readonly rack = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, -2.34, 'ZXY'));
  private readonly vertical = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  private readonly overlay = document.createElement('div');
  private readonly goal = document.createElement('div');
  private readonly white = document.createElement('div');
  private time = 0;
  skip = false;

  constructor(private readonly stage: Stage, private readonly world: World, private readonly party: Party,
              private readonly audio: SoundOutput, private readonly ui: HTMLElement, private readonly distance: number,
              private readonly yardY: number, touch: boolean) {
    this.hero = party.members.find(m => m.cls === 'sword')!.actor;
    this.world.setYardTargets([{ x: 0, y: this.yardY, h: 1 }]);
    this.hero.play('idle');
    this.hero.setBed?.(true);
    this.hero.setSwordReach?.(0);
    this.hero.update(.5);
    const bed = party.bed.group;
    bed.visible = true;
    bed.position.set(-1.85, .5, 0);
    bed.rotation.set(0, 0, 0);
    this.room.scene.add(bed, this.hero.object);
    this.core = this.hero.object.getObjectByName(WEAPON_CORE);
    if (this.core) {
      // 같은 검의 형상과 재질만 공유한다. 손에 닿으면 원래의 손뼈에 붙은 검으로 넘긴다.
      this.prop = this.core.clone();
      this.core.getWorldScale(this.prop.scale);
      this.room.scene.add(this.prop);
    }
    this.overlay.className = 'opening';
    this.white.className = 'opening-light';
    this.goal.className = 'opening-goal';
    this.goal.textContent = tr("Demon Lord’s Castle");
    const range = document.createElement('strong');
    range.textContent = formatDistance(distance);
    this.goal.append(range);
    const hint = document.createElement('span');
    hint.textContent = touch ? tr('Tap to skip') : tr('Skip  [Esc]');
    this.overlay.append(this.goal, hint, this.white);
    ui.classList.add('in-opening');
    ui.append(this.overlay);
    this.update(0);
  }

  get scene(): THREE.Scene { return this.time < OUTSIDE ? this.room.scene : this.stage.scene; }

  update(dt: number): boolean {
    const t = this.time + dt;
    if (this.skip || t >= END) return true;
    for (const [at, cue, volume, rate] of sounds) if (this.time < at && at <= t) this.audio.play(cue, volume, rate);
    if (this.time < OUTSIDE && t >= OUTSIDE) this.stage.origin.add(this.hero.object);
    if (this.time < OUTSIDE - .5 && t >= OUTSIDE - .5) {
      // 카메라가 집 안에서 시작했을 때의 가림 상태를 현관 컷 전에 푼다.
      this.stage.camera.position.set(1, 2, -9);
      this.world.update(0, 0);
    }
    this.time = t;
    this.goal.style.opacity = String(ease(t, CASTLE, CASTLE + .18) * (1 - ease(t, END - .3, END)));
    this.white.style.opacity = String(Math.max(1 - ease(Math.abs(t - OUTSIDE), 0, .28), ease(t, END - .22, END)));
    if (t < OUTSIDE) this.inside(t, dt);
    else this.outside(t, dt);
    return false;
  }

  private shot(fov: number, x: number, y: number, z: number, tx: number, ty: number, tz: number): void {
    const camera = this.stage.camera;
    camera.fov = Math.min(90, fov * Math.max(1, 1.35 / camera.aspect));
    camera.updateProjectionMatrix();
    camera.position.set(x, y, z);
    camera.lookAt(tx, ty, tz);
  }

  private inside(t: number, dt: number): void {
    const { hero, room } = this;
    room.drift(t);
    this.party.bed.update(1.06 - .56 * ease(t, .79, 1.25));
    hero.setBed?.(t < .96);
    const lift = ease(t, GRAB, 3.1);
    hero.setSwordReach?.(lift < 1 ? ease(t, 2.3, GRAB) : null, lift);
    const hop = ease(t, 1.44, LAND), approach = ease(t, 1.82, 2.53), leave = ease(t, 3.19, 4.11);
    const pos = hero.object.position;
    pos.set(-1.85 + 1.39 * hop + .36 * approach + 2.2 * leave,
      .5 * (1 - hop) + .39 * Math.sin(hop * Math.PI), -1.22 * approach - .29 * leave);
    hero.object.rotation.y = 2.2 * ease(t, 1.24, 1.79) - .82 * ease(t, 2.09, 2.53) + (Math.PI - 1.38) * ease(t, 3.71, 4.23);
    hero.play((t > 1.55 && t < 2.47) || t > 3.19 ? 'walk' : 'idle');
    hero.setWalkSpeed?.(2.6);
    hero.update(dt);
    if (t - dt < LAND && t >= LAND) this.audio.play('step', .28);
    else if (hero.stepped && hop === 1 && leave < 1) this.audio.play('step', .2);
    room.shadow.visible = hop > .65;
    room.shadow.position.set(pos.x, .043, pos.z);
    room.door.rotation.y = 1.53 * ease(t, 3.29, 3.86);
    if (this.prop && this.core) {
      this.prop.visible = lift < 1;
      if (t < GRAB) {
        this.prop.position.set(.32, 1.01, -.94);
        this.prop.quaternion.copy(this.rack);
      } else {
        this.core.getWorldPosition(this.prop.position);
        if (lift < .65) this.prop.quaternion.copy(this.rack).slerp(this.vertical, lift / .65);
        else {
          this.core.getWorldQuaternion(this.prop.quaternion);
          this.prop.quaternion.slerp(this.vertical, (1 - lift) / .35);
        }
      }
    }
    // 베개에서 뒤로 빠지며 문을 드러낸 뒤, 검을 드는 손을 가까이 잡는다.
    const pull = ease(t, .58, 2.09), push = ease(t, 2.16, 2.72) - ease(t, 3.1, 3.8);
    this.shot(43, -1.03 + pull * 1.5 + leave + push * 1.22, 3.09 - pull * 1.26, 1.87 + 1.6 * pull - 1.52 * push,
      -1.85 + pull * 2.17 + 1.76 * leave, 1.02 + pull * .17 + push * .04, -.31 - .46 * pull);
  }

  private outside(t: number, dt: number): void {
    const progress = clamp((t - OUTSIDE) / 1.92, 0, 1);
    const y = lerp(4.35, this.yardY, progress);
    this.hero.object.position.set(0, 0, -y);
    this.hero.object.rotation.y = Math.PI;
    this.hero.play(progress < 1 ? 'walk' : 'idle');
    this.hero.setWalkSpeed?.(progress < 1 ? 3.7 : 0);
    this.hero.update(dt);
    if (this.hero.stepped) this.audio.play('step', lerp(.24, .18, progress));
    if (t < REVERSE) {
      this.shot(47, 1.05 + progress, 1.18 + progress * 2, -y - 3.56 - progress * 6, 0, 1.17 + progress * 1.75, -y + progress * 3);
    } else if (t < CASTLE) {
      const k = ease(t, REVERSE, CASTLE);
      this.shot(45 - 36 * k, 1.12 + k * .32, 1.51 + k * .64, -y + 2.82, .5 + .92 * k, 1.6 + k * .61, -y - 2);
    } else {
      const k = ease(t, CASTLE, END);
      this.shot(42, 42 - 28 * k, 87, 640 - k * 192, 0, 125, 0);
    }
    this.world.update(0, t >= CASTLE ? this.distance : 0);
  }

  dispose(): void {
    if (!this.skip) {
      this.ui.append(this.white);
      const fade = this.white.animate([{ opacity: 1 }, { opacity: 0 }], 260);
      fade.onfinish = () => this.white.remove();
    }
    this.overlay.remove();
    this.ui.classList.remove('in-opening');
    const bed = this.party.bed.group;
    bed.visible = false;
    this.stage.origin.add(bed, this.hero.object);
    this.hero.setBed?.(false);
    this.hero.setSwordReach?.(null);
    this.hero.play('idle');
    this.hero.update(.5);
    this.hero.update(0);
    this.room.dispose();
  }
}
