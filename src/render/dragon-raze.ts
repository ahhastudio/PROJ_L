// 끝내 못 잡은 용이 집을 태우는 장면. 마당에서 보던 카메라가 끊기지 않고 용을 돌아보며 시작해, 불길 속에서 집을 한 바퀴 돌고 잿더미 앞에 선 용사들에서 끝난다.
// 결과(청소)를 저장한 뒤에만 시작한다. 엔딩(finale.ts)·인간 성(siege.ts)과 같은 자리에서 불린다.
import * as T from 'three';
import type { SoundOutput } from '../audio/mixer';
import { tr } from '../i18n';
import type { ClassId } from '../sim/types';
import { GAME_DATA } from '../sim/data';
import '../ui/finale.css';
import type { Party } from './actors';
import { CRUISE, WINGSPAN, type DragonPose } from './dragon-model';
import { makeBreath, makeEmbers, makeFlames, makeScorch, makeSmoke } from './ending/blaze';
import { rnd } from './ending/fx';
import type { Stage } from './scene';
import { fxTime } from './toon-fx';
import type { World } from './world';

const { smoothstep, lerp, clamp } = T.MathUtils;
/** 장면의 박자(초) */
export const RAZE = { brake: .9, inhale: 1.9, fire: 3.15, wreck: 4.55, stop: 5.85, leave: 6.5, ashes: 7.3, end: 10.6 };
const LAIR = GAME_DATA.wonders.find(w => w.id === 'dragon')!, FAR = Math.hypot(LAIR.x, LAIR.y);
/** 집에서 용이 온 쪽(D)과 그 오른쪽(P) */
const D = new T.Vector3(LAIR.x / FAR, 0, -LAIR.y / FAR), P = new T.Vector3(-D.z, 0, D.x);
const SPAN = 24, UNIT = SPAN / WINGSPAN;
/** 불을 뿜는 자리: 집에서 거리와 높이 */
const PERCH = 25, PERCH_Y = 15.5;

/** [초, 눈(D, P, 높이), 바라보는 곳(D, P, 높이), 화각] */
const SHOTS: readonly (readonly [number, readonly [number, number, number], readonly [number, number, number], number])[] = [
  [0, [-15, 9, 3], [60, 0, 23], 62],
  [1.5, [-14, 10, 2], [27, 0, 17.5], 64],
  [2.7, [-3, 14, 2.4], [20, 0, 21], 50],
  [3.4, [7, 27, 6.5], [11, 0, 11], 58],
  [4.6, [-3, 29, 9], [7, 0, 9], 60],
  [5.9, [-17, 21, 6], [8, 0, 11], 60],
  [7.0, [-21, 9, 4], [20, 0, 22], 58],
  [8.2, [-27, 3, 5.6], [0, 0, 4.6], 48],
  [10.6, [-24.5, 0, 4.6], [0, 0, 3.8], 46],
];

/** 값을 부드럽게 잇는 곡선(Catmull-Rom, 시간 간격이 달라도 속도가 튀지 않는다). */
function along(t: number, pick: (i: number) => number): number {
  const n = SHOTS.length;
  let i = 0;
  while (i < n - 2 && SHOTS[i + 1][0] <= t) i++;
  const a = SHOTS[i][0], b = SHOTS[i + 1][0], h = b - a, k = clamp((t - a) / h, 0, 1), y0 = pick(i), y1 = pick(i + 1);
  const slope = (j: number) => (j <= 0 || j >= n - 1 ? 0 : (pick(j + 1) - pick(j - 1)) / (SHOTS[j + 1][0] - SHOTS[j - 1][0]));
  const k2 = k * k, k3 = k2 * k;
  return (2 * k3 - 3 * k2 + 1) * y0 + (k3 - 2 * k2 + k) * h * slope(i) + (-2 * k3 + 3 * k2) * y1 + (k3 - k2) * h * slope(i + 1);
}

export class DragonRaze {
  readonly won = false;
  readonly atHome = false;
  readonly hushed = false;
  readonly scene: T.Scene;
  time = 0;
  skip = false;
  private skipped = false;
  private readonly root = new T.Group();
  private readonly breath = makeBreath(false);
  private readonly core = makeBreath(true);
  private readonly flames = makeFlames(74);
  private readonly smoke = makeSmoke(46);
  private readonly embers = makeEmbers(70);
  private readonly scorch = makeScorch();
  private readonly layer = document.createElement('div');
  private readonly flash = document.createElement('div');
  private readonly message = document.createElement('div');
  private readonly skipHint = document.createElement('span');
  private readonly eye = new T.Vector3();
  private readonly look = new T.Vector3();
  private readonly startEye = new T.Vector3();
  private readonly startDir = new T.Vector3();
  private readonly startAt = new T.Vector3();
  private readonly startFov: number;
  private readonly mouth = new T.Vector3();
  private readonly aim = new T.Vector3();
  private readonly dir = new T.Vector3();
  private readonly v = new T.Vector3();
  private readonly s = new T.Vector3();
  private readonly q = new T.Quaternion();
  private readonly m4 = new T.Matrix4();
  private readonly spin = new T.Euler();
  private readonly pose: DragonPose = { ...CRUISE };
  private readonly members: readonly ClassId[];
  private readonly fieldVisible: boolean;

  constructor(private readonly stage: Stage, private readonly world: World, private readonly party: Party, private readonly audio: SoundOutput, private readonly ui: HTMLElement,
              members: readonly ClassId[], touch: boolean, private readonly shake: number) {
    this.scene = stage.scene;
    this.members = members;
    const cam = stage.camera, view = world.wonders.dragon;
    // 마당에서 보던 그 눈길에서 이어 간다
    this.startEye.copy(cam.position).sub(stage.origin.position);
    cam.getWorldDirection(this.startDir);
    this.startFov = cam.fov;
    view.stage();
    this.startAt.copy(view.at);
    this.root.add(this.breath, this.core, this.flames, this.smoke, this.embers, this.scorch);
    this.scorch.position.y = .04;
    this.scorch.scale.setScalar(13);
    stage.origin.add(this.root);
    // 용사들은 불길이 닿지 않는 곳까지 물러나 지켜본다
    const x = D.x * -14 + P.x * 1.5, z = D.z * -14 + P.z * 1.5;
    party.setCharge(0);
    party.setPose(x, -z, Math.atan2(-x, z));
    party.assemble(members);
    stage.mood.clear();
    stage.mood.tint(0xff6a20);
    this.fieldVisible = !!stage.overlay?.visible;
    if (stage.overlay) stage.overlay.visible = false;
    this.layer.className = 'finale';
    this.flash.className = 'finale-light';
    this.message.className = 'finale-message';
    const sub = document.createElement('strong');
    this.message.textContent = tr('The dragon burned down the house!');
    sub.textContent = tr('Clean up, get stronger, then wake it again.');
    this.message.append(sub);
    this.skipHint.textContent = touch ? tr('Tap to skip') : tr('Skip  [Esc]');
    this.layer.append(this.message, this.skipHint, this.flash);
    ui.classList.add('in-finale');
    ui.append(this.layer);
    this.update(0);
  }

  get done(): boolean { return this.time >= RAZE.end; }

  update(dt: number): void {
    const was = this.time;
    if (this.skip && !this.skipped) { this.skipped = true; this.audio.cut?.(); }
    const t = this.time = this.skip ? RAZE.end : was + dt;
    this.skipHint.hidden = this.done;
    this.message.hidden = t < RAZE.ashes + .5;
    fxTime.value += dt;
    if (!this.skip) this.sing(at => was < at && t >= at);
    this.world.setCleanup(t >= RAZE.wreck ? 60 : 0, 60, dt, true);
    this.fly(t, dt);
    this.burn(t);
    this.film(t);
    this.party.setWind(this.members, .9 * smoothstep(t, .6, 1.6) * (1 - smoothstep(t, RAZE.leave + .6, RAZE.ashes + .6)), t);
    this.party.update(dt);
    const soft = this.shake > 0 ? 1 : .55, k = Math.max(.72 * Math.exp(-(((t - RAZE.fire) / .1) ** 2)), .95 * Math.exp(-(((t - RAZE.wreck) / .13) ** 2))) * soft;
    this.flash.style.background = '#fff0c0';
    this.flash.style.opacity = String(k);
    const hot = smoothstep(t, RAZE.inhale, RAZE.fire) * (1 - .75 * smoothstep(t, RAZE.stop, RAZE.ashes + .6));
    this.stage.mood.gloom.set(.62 * hot, 34, 130, .12);
    this.stage.mood.aim(this.aim.set(0, 5, 0));
    this.world.update(0, 0);
  }

  /** 용: 날아와 멈춰 서고, 숨을 들이켜고, 뿜고, 돌아서 산으로 간다. */
  private fly(t: number, dt: number): void {
    const { model } = this.world.wonders.dragon, g = model.group, p = this.pose, R = RAZE;
    const come = 1 - (1 - clamp(t / 1.7, 0, 1)) ** 2.4, go = clamp((t - R.leave) / 3.6, 0, 1), away = go * go * 330, bob = Math.sin(t * 2.6) * .7;
    const y = lerp(this.startAt.y, PERCH_Y, come) + 5 * Math.sin(come * Math.PI) * .5 + bob + 95 * go ** 1.6 + 2.2 * smoothstep(t, R.inhale, R.fire - .15) * (1 - smoothstep(t, R.fire - .1, R.fire + .2));
    this.v.copy(D).multiplyScalar(PERCH);
    g.position.lerpVectors(this.startAt, this.v, come).addScaledVector(D, away - 3 * smoothstep(t, R.fire, R.fire + .3) * (1 - smoothstep(t, R.stop, R.stop + .6))).setY(y);
    const turn = smoothstep(t, R.leave - .15, R.leave + 1.05), sweep = this.sweep(t);
    g.rotation.set(0, Math.atan2(-D.x, -D.z) + turn * Math.PI + sweep * .16, 0);
    g.scale.setScalar(UNIT);
    const rate = 1 - Math.exp(-9 * dt), to = (k: 'upright' | 'rear' | 'nod' | 'jaw' | 'glow' | 'roll' | 'power', v: number) => { p[k] += (v - p[k]) * rate; };
    const inhale = t >= R.inhale && t < R.fire - .12, fire = t >= R.fire - .12 && t < R.stop, gloat = t >= R.stop && t < R.leave;
    to('upright', t < .5 ? .5 : t < R.leave ? .8 : lerp(.8, .1, turn)); to('power', t < R.brake ? 1 : inhale ? 1.15 : fire ? .75 : 1);
    to('rear', inhale ? 1 : fire ? -.55 : gloat ? .5 : 0); to('nod', inhale ? -.1 : fire ? .62 : gloat ? -.25 : .25 * (1 - turn));
    to('jaw', inhale ? .45 : fire ? 1 : gloat ? .8 : .12); to('glow', inhale ? smoothstep(t, R.inhale, R.fire - .2) : fire ? 1 : 0); to('roll', turn > 0 && turn < 1 ? -.45 : 0);
    p.t = t; p.beat += dt * (t < 1.7 ? 1.5 : inhale ? .9 : t > R.leave ? 1.25 : 1.1);
    p.eyes = gloat ? 'shut' : 'open';
    g.visible = go < 1;
    model.pose(p);
    model.haze.value = 0;
    g.updateMatrixWorld(true);
    model.mouth(this.mouth).sub(this.stage.origin.position);
  }

  /** 불길이 집을 쓸고 지나가는 자리 -1..1 */
  private sweep(t: number): number { return Math.sin(clamp((t - RAZE.fire) / (RAZE.stop - RAZE.fire), 0, 1) * Math.PI * 2.2) * .9; }

  private burn(t: number): void {
    const R = RAZE, { v, s, q, m4, breath, core } = this;
    // 입에서 집까지 뻗는 불줄기
    const on = t > R.fire - .1 && t < R.stop + .35, go = clamp((t - R.fire + .1) / .22, 0, 1), cut = clamp((t - R.stop) / .3, 0, 1), w = this.sweep(t);
    breath.visible = core.visible = on;
    if (on) {
      this.aim.copy(D).multiplyScalar(1.5 - 2 * Math.abs(w)).addScaledVector(P, w * 4.5).setY(1.2);
      this.dir.subVectors(this.aim, this.mouth);
      const long = this.dir.length() + 2.5;
      q.setFromUnitVectors(v.set(0, 0, 1), this.dir.normalize());
      for (const b of [breath, core]) {
        b.position.copy(this.mouth); b.quaternion.copy(q);
        const u = b.material.uniforms;
        u.uLong.value = long; u.uWide.value = 5.2 * (.9 + .1 * Math.sin(t * 31)); u.uGo.value = go; u.uCut.value = cut;
      }
    }
    // 불길: 불이 닿은 자리부터 바깥으로 번지고, 용이 떠난 뒤 하나씩 잦아든다
    const { flames, smoke, embers } = this;
    for (let i = 0; i < flames.count; i++) {
      const roof = i < 20, a = i * 2.39996, r = roof ? 1.2 + 2.6 * rnd(i, 1) : 3.6 + 8.6 * Math.sqrt(rnd(i, 1));
      const lit = R.fire + .12 + (roof ? .25 * rnd(i, 2) : r * .085 + .25 * rnd(i, 2)), out = R.stop + 1.1 + 2.3 * rnd(i, 3), low = i % 5 === 0 ? .34 : 0;
      const size = (roof ? 1.5 : 1.05) * (.65 + .7 * rnd(i, 4)) * smoothstep(t, lit, lit + .28) * Math.max(low, 1 - smoothstep(t, out, out + .9)) * (1 + .5 * Math.exp(-(((t - R.wreck) / .25) ** 2)));
      v.set(Math.sin(a) * r, (roof ? 1.5 + (t < R.wreck ? 4.4 : 1.6) * rnd(i, 5) : .5) + size * .4, Math.cos(a) * r);
      flames.setMatrixAt(i, m4.compose(v, q.identity(), s.setScalar(Math.max(.0001, size))));
    }
    flames.instanceMatrix.needsUpdate = true;
    flames.visible = t > R.fire;
    // 연기: 집에서 굵게 피어올라 바람에 밀린다
    for (let i = 0; i < smoke.count; i++) {
      const life = (t - R.fire - .5) * .42 + i / smoke.count, k = life - Math.floor(life), born = R.fire + .5 + (Math.floor(life) + 0 - i / smoke.count) / .42, live = t > R.fire + .5 && born > R.fire + .3 ? 1 : 0;
      const a = i * 2.4, size = live * (.6 + 2.1 * k) * (1 - smoothstep(k, .6, 1)) * (.55 + .75 * rnd(i, 6)) * (t > R.ashes ? .7 : 1);
      v.set(Math.sin(a) * (1.2 + 2.6 * k), 3 + 18 * k, Math.cos(a) * (1.2 + 2.6 * k)).addScaledVector(D, -7 * k * k);
      smoke.setMatrixAt(i, m4.compose(v, q.setFromEuler(this.spin.set(i * 1.3 + k, i * 2.1, k * 2)), s.set(size * 1.12, size * .88, size)));
    }
    smoke.instanceMatrix.needsUpdate = true;
    smoke.visible = t > R.fire + .5;
    // 불티: 숨을 들이켤 때는 입으로 빨려 들고, 그 뒤로는 하늘로 흩날린다
    const pull = t < R.fire;
    for (let i = 0; i < embers.count; i++) {
      const k = (t * (pull ? 1.25 : .5 + .3 * rnd(i, 9)) + rnd(i, 8)) % 1, a = i * 2.4;
      let size = .14 + .16 * rnd(i, 10);
      if (pull) {
        const r = (1 - k) * (6 + 7 * rnd(i, 11));
        v.set(Math.sin(a) * r, Math.cos(a) * r * .8, Math.cos(a * 1.7) * r).add(this.mouth);
        size *= smoothstep(t, R.inhale, R.inhale + .3) * Math.sin(k * Math.PI);
      } else {
        const r = 2 + 10 * rnd(i, 11);
        v.set(Math.sin(a + k) * r + Math.sin(t * 2 + i) * .6, k * 16, Math.cos(a + k) * r);
        size *= Math.sin(k * Math.PI) * (t > R.ashes ? .7 : 1);
      }
      embers.setMatrixAt(i, m4.compose(v, q.identity(), s.set(size * .6, size, size * .6)));
    }
    embers.instanceMatrix.needsUpdate = true;
    embers.visible = t > R.inhale;
    this.scorch.material.uniforms.uBurn.value = smoothstep(t, R.fire + .1, R.fire + 1.6);
    this.scorch.material.uniforms.uGlow.value = 1 - .7 * smoothstep(t, R.stop, R.end);
  }

  private film(t: number): void {
    const { eye, look, stage: { camera: cam } } = this, axis = (row: 1 | 2, out: T.Vector3) => {
      const c = (j: number) => along(t, i => (SHOTS[i][row] as readonly number[])[j]);
      out.set(0, c(2), 0).addScaledVector(D, c(0)).addScaledVector(P, c(1));
    };
    axis(1, eye); axis(2, look);
    let fov = along(t, i => SHOTS[i][3]);
    // 마당 카메라에서 집 둘레를 돌며 넘어온다(집을 뚫고 지나가지 않는다)
    const w = 1 - smoothstep(t, 0, 1.25);
    if (w > 0) {
      const a1 = Math.atan2(eye.x, eye.z), r1 = Math.hypot(eye.x, eye.z), a0 = Math.atan2(this.startEye.x, this.startEye.z), r0 = Math.hypot(this.startEye.x, this.startEye.z);
      const turn = Math.atan2(Math.sin(a0 - a1), Math.cos(a0 - a1)), a = a1 + turn * w, r = lerp(r1, r0, w);
      this.dir.subVectors(look, eye).normalize().lerp(this.startDir, w).normalize();
      eye.set(Math.sin(a) * r, lerp(eye.y, this.startEye.y, w), Math.cos(a) * r);
      look.copy(eye).add(this.dir);
      fov = lerp(fov, this.startFov, w);
    }
    // 날갯짓과 불길이 카메라를 흔든다
    const R = RAZE, fire = smoothstep(t, R.fire - .05, R.fire + .1) * (1 - smoothstep(t, R.stop, R.stop + .4));
    const power = this.shake * (.10 * smoothstep(t, .9, 1.6) * (1 - smoothstep(t, R.leave, R.ashes)) + .24 * fire + 1.1 * Math.exp(-Math.max(0, t - R.wreck) * 6) * (t >= R.wreck ? 1 : 0));
    eye.x += Math.sin(t * 47) * power * .5; eye.y += Math.sin(t * 61 + 1) * power * .5; look.x += Math.sin(t * 39 + 2) * power; look.y += Math.sin(t * 53) * power;
    cam.position.copy(eye);
    cam.up.set(0, 1, 0);
    cam.lookAt(look);
    if (Math.abs(cam.fov - fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }

  private sing(crossed: (at: number) => boolean): void {
    const R = RAZE, play = (at: number, key: Parameters<SoundOutput['play']>[0], volume: number, rate = 1) => { if (crossed(at)) this.audio.play(key, volume, rate); };
    play(.05, 'rush', .5, .7); play(R.brake, 'stone', .4, .7); play(R.brake + .5, 'rush', .45, .6);
    play(R.inhale, 'pulse', .5, .6); play(R.inhale + .5, 'assemble', .5, .6);
    play(R.fire - .1, 'roar', .85, .5); play(R.fire, 'blast', .7, .6);
    for (let i = 0; i < 9; i++) play(R.fire + i * .3, 'raidFire', .5, .62 + .05 * (i % 3));
    play(R.wreck, 'house', .9, .8); play(R.wreck + .04, 'blast', .7, .75); play(R.wreck + .3, 'wood', .7, .8); play(R.wreck + .75, 'wood', .5, .7);
    play(R.stop + .15, 'roar', .7, .7);
    play(R.leave + .2, 'rush', .5, .65); play(R.leave + 1, 'rush', .35, .6);
    play(R.ashes + .45, 'defeat', .6);
  }

  dispose(): void {
    this.stage.mood.clear();
    this.stage.origin.remove(this.root);
    for (const m of [this.breath, this.core, this.flames, this.smoke, this.embers, this.scorch]) { m.geometry.dispose(); (m.material as T.Material).dispose(); }
    this.party.setWind(this.members, 0);
    if (this.stage.overlay) this.stage.overlay.visible = this.fieldVisible;
    this.ui.classList.remove('in-finale');
    this.layer.remove();
  }
}
