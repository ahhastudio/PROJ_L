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
  [3.4, [6, 38, 9], [10, 0, 12.3], 61],
  [4.6, [-3, 38, 10], [8, 0, 11], 56],
  [5.9, [-17, 29, 7], [9, 0, 12], 59],
  [7.0, [-25, 15, 6], [17, 0, 18], 61],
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
  private readonly kindle = new T.Mesh(new T.IcosahedronGeometry(1, 1),
    new T.MeshBasicMaterial({ color: 0xfff29b, fog: false }));
  private readonly motes = makeEmbers(35);
  private readonly splinters = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1),
    new T.MeshBasicMaterial({ color: 0x522333 }), 22);
  private readonly flames = makeFlames(86);
  private readonly flare = new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({color: 0xffffff, fog: false}), 58);
  private readonly blast = new T.InstancedMesh(new T.RingGeometry(.961, 1, 64),
    new T.MeshBasicMaterial({color: 0xffec94, side: T.DoubleSide, fog: false, transparent: true, opacity: .77, depthWrite: false}), 4);
  private readonly up = new T.Vector3(0,1,0);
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
    this.splinters.frustumCulled = this.flare.frustumCulled = this.blast.frustumCulled = false;
    const color = new T.Color();
    for (let i=0; i<this.flare.count; i++) this.flare.setColorAt(i, color.setHex([0xff5026,0xffac18,0xfff6ab][i%3]));
    this.root.add(this.flare, this.blast);
    this.root.add(this.kindle, this.motes, this.splinters, this.breath, this.core, this.flames, this.smoke, this.embers, this.scorch);
    this.scorch.position.y = .04;
    this.scorch.scale.setScalar(15.5);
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
    const soft = this.shake > 0 ? 1 : .55, k = Math.max(.39 * Math.exp(-(((t - RAZE.fire) / .1) ** 2)), .58 * Math.exp(-(((t - RAZE.wreck) / .13) ** 2))) * soft;
    this.flash.style.background = '#fff0c0';
    this.flash.style.opacity = String(k);
    const hot = smoothstep(t, RAZE.inhale, RAZE.fire) * (1 - .75 * smoothstep(t, RAZE.stop, RAZE.ashes + .6));
    this.stage.mood.gloom.set(.78 * hot, 33, 97, .2);
    this.stage.mood.aim(this.aim.set(0, 5, 0));
    this.world.update(0, 0);
  }

  /** 용: 날아와 멈춰 서고, 숨을 들이켜고, 뿜고, 돌아서 산으로 간다. */
  private fly(t: number, dt: number): void {
    const { model } = this.world.wonders.dragon, g = model.group, p = this.pose, R = RAZE;
    const come = 1 - (1 - clamp(t / 1.7, 0, 1)) ** 2.4, go = clamp((t - R.leave) / 3.6, 0, 1), away = go * go * 330, bob = Math.sin(t * 2.6) * .35;
    const y = lerp(this.startAt.y, PERCH_Y, come) + 5 * Math.sin(come * Math.PI) * .5 + bob + 95 * go ** 1.6 + 2.2 * smoothstep(t, R.inhale, R.fire - .15) * (1 - smoothstep(t, R.fire - .1, R.fire + .2));
    this.v.copy(D).multiplyScalar(PERCH);
    g.position.lerpVectors(this.startAt, this.v, come).addScaledVector(D, away + 1.8 * Math.exp(-(((t - R.fire - .11) / .15) ** 2)) - 2 * smoothstep(t, R.fire, R.fire + .3) * (1 - smoothstep(t, R.stop, R.stop + .6))).setY(y);
    const turn = smoothstep(t, R.leave - .1, R.leave + 1.36), sweep = this.sweep(t);
    g.rotation.set(0, Math.atan2(-D.x, -D.z) + turn * Math.PI + sweep * .16, 0);
    g.scale.setScalar(UNIT);
    const rate = 1 - Math.exp(-9 * dt), to = (k: 'upright' | 'rear' | 'nod' | 'jaw' | 'glow' | 'roll' | 'power', v: number) => { p[k] += (v - p[k]) * rate; };
    const inhale = t >= R.inhale && t < R.fire - .12, fire = t >= R.fire - .12 && t < R.stop, gloat = t >= R.stop && t < R.leave;
    to('upright', t < .5 ? .5 : t < R.leave ? .8 : lerp(.8, .1, turn)); to('power', t < R.brake ? 1 : inhale ? 1.15 : fire ? .75 : 1);
    to('rear', inhale ? 1 : fire ? -.55 : gloat ? .5 : 0); to('nod', inhale ? -.1 : fire ? .62 : gloat ? -.25 : .25 * (1 - turn));
    to('jaw', inhale ? .45 : fire ? 1 : gloat ? .8 : .12); to('glow', inhale ? smoothstep(t, R.inhale, R.fire - .2) : fire ? 1 : 0); to('roll', -.42 * Math.sin(turn * Math.PI));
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
    // 입 쪽으로 빨려 들어가던 불씨가 한 점에 모인 다음 불길로 이어진다.
    const heat = smoothstep(t, R.inhale, R.fire - .08) * (1 - smoothstep(t, R.fire, R.fire + .21));
    const { kindle, motes, splinters } = this;
    kindle.visible = motes.visible = heat > 0;
    if (heat > 0) {
      kindle.position.copy(this.mouth).addScaledVector(D, -1.2);
      kindle.scale.setScalar(heat * (1.7 + .12 * Math.sin(24 * t)));
      for (let i = 0; i < motes.count; i++) {
        const u = (t * 1.53 + rnd(i, 1)) % 1, a = i * 2.4 + u * .86;
        const r = 1 + 7 * (1 - u) ** 2;
        v.copy(kindle.position).addScaledVector(P, Math.sin(a) * r).addScaledVector(D, -r * rnd(i, 2));
        v.y += Math.cos(a) * r;
        motes.setMatrixAt(i, m4.compose(v, q.identity(), s.setScalar(.27 * heat * Math.sin(u * Math.PI))));
      }
      motes.instanceMatrix.needsUpdate = true;
    }
    const wreck = t - R.wreck;
    splinters.visible = wreck >= 0 && wreck < 1.5;
    if (splinters.visible) {
      for (let i = 0; i < splinters.count; i++) {
        const a = i * 2.4, r = 2 + (5 + 7 * rnd(i, 1)) * wreck;
        const h = 5 + (8 + 11 * rnd(i, 2)) * wreck - 18 * wreck ** 2;
        v.set(Math.sin(a) * r, h, Math.cos(a) * r);
        s.set(.32, .38, .93 + 2.02 * rnd(i, 3)).multiplyScalar(smoothstep(h, 0, 2));
        splinters.setMatrixAt(i, m4.compose(v, q.setFromEuler(this.spin.set(a, wreck * 7, i + wreck * 9)), s));
      }
      splinters.instanceMatrix.needsUpdate = true;
    }
    // 입에서 집까지 뻗는 불줄기
    const on = t > R.fire - .1 && t < R.stop + .35, go = clamp((t - R.fire + .1) / .22, 0, 1), cut = clamp((t - R.stop) / .3, 0, 1), w = this.sweep(t);
    breath.visible = core.visible = on;
    if (on) {
      this.aim.copy(D).multiplyScalar(1.5 - 2 * Math.abs(w)).addScaledVector(P, w * 4.5).setY(1.2);
      this.dir.subVectors(this.aim, this.mouth);
      const long = this.dir.length() + 2.5;
      const pulse = Math.exp(-(((t - R.fire - .23) / .18)**2)) + Math.exp(-(((t - R.wreck) / .29)**2));
      const width = 6.32 + 2.2 * pulse + .46 * Math.sin(t * 27);
      q.setFromUnitVectors(v.set(0, 0, 1), this.dir.normalize());
      for (const b of [breath, core]) {
        b.position.copy(this.mouth); b.quaternion.copy(q);
        const u = b.material.uniforms;
        u.uLong.value = long; u.uWide.value = width; u.uGo.value = go; u.uCut.value = cut;
      }
    }
    // 분사 방향을 따라 불티가 휘감기고, 지붕에 처음 닿을 때와 무너질 때 충격파가 퍼진다.
    const { flare, blast } = this;
    const first = t - R.fire - .08;
    blast.visible = flare.visible = t > R.fire && t < R.stop + .36;
    if (blast.visible) {
      let rings = 0, sparks = 0;
      for (const [i, age] of [first, wreck].entries()) {
        if (age < 0 || age >= .42) continue;
        const k = age / .42, r = (i ? 19 : 13) * (1 - (1-k)**2);
        v.set(0, (i ? 1.7 : 4.1) + 2.2*k, 0);
        q.setFromEuler(this.spin.set(-Math.PI/2+.05,0,0));
        blast.setMatrixAt(rings++,m4.compose(v,q,s.setScalar(r)));
      }
      if (on) {
        q.setFromUnitVectors(v.set(0,0,1),this.dir);
        for(let j=0;j<2;j++) {
          const f = ((t-R.fire)*2.23+j*.5)%1;
          if (f>go || f<cut) continue;
          v.copy(this.mouth).lerp(this.aim,f);
          s.setScalar(1.1 + 6.7*f);
          blast.setMatrixAt(rings++,m4.compose(v,q,s));
        }
      }
      for (let i=0; i<58; i++) {
        const a = i*2.4, speed = rnd(i,11);
        if (i<24) {
          const f = ((t-R.fire)*(2.6+speed)+rnd(i,7))%1;
          if (!on || f>go || f<cut) continue;
          const r = 1.3 + (5+3*speed)*f, angle = a + 3*f;
          v.copy(this.mouth).lerp(this.aim,f).addScaledVector(P, r*Math.sin(angle));
          v.y += r*Math.cos(angle);
          q.setFromUnitVectors(this.up,this.dir);
          s.set(.15,1.4+2*f,.15).multiplyScalar(Math.sin(Math.PI*f));
        } else {
          const age = wreck >= 0 ? wreck : first;
          const k = age / (.44+speed*.48);
          if (k < 0 || k >= 1) continue;
          const r = 2+(wreck<0?10:17)*k;
          const y = 4 + (7+12*speed)*k - 14*k*k;
          v.set(Math.cos(a)*r,y,Math.sin(a)*r);
          q.setFromUnitVectors(this.up,s.set(Math.cos(a),1.2-2*k,Math.sin(a)).normalize());
          s.set(.33,3.8,.33).multiplyScalar(1-k);
        }
        flare.setMatrixAt(sparks++,m4.compose(v,q,s));
      }
      flare.count = sparks; blast.count = rings;
      flare.instanceMatrix.needsUpdate = blast.instanceMatrix.needsUpdate = true;
    }
    // 불길: 불이 닿은 자리부터 바깥으로 번지고, 용이 떠난 뒤 하나씩 잦아든다
    const { flames, smoke, embers } = this;
    for (let i = 0; i < flames.count; i++) {
      const roof = i < 30, a = i * 2.39996, r = roof ? 1.2 + 2.6 * rnd(i, 1) : 3.6 + 8.6 * Math.sqrt(rnd(i, 1));
      const lit = R.fire + .12 + (roof ? .25 * rnd(i, 2) : r * .065 + .22 * rnd(i, 2)), out = R.stop + 1.1 + 2.3 * rnd(i, 3), low = i % 5 === 0 ? .34 : 0;
      const size = (roof ? 2.38 : 1.28) * (.65 + .7 * rnd(i, 4)) * smoothstep(t, lit, lit + .28) * Math.max(low, 1 - smoothstep(t, out, out + .9)) * (1 + .87 * Math.exp(-(((t - R.wreck - .11) / .24) ** 2)));
      v.set(Math.sin(a) * r, (roof ? 1.5 + (t < R.wreck ? 4.4 : 1.6) * rnd(i, 5) : .5) + size * .4, Math.cos(a) * r);
      flames.setMatrixAt(i, m4.compose(v, q.identity(), s.setScalar(Math.max(.0001, size))));
    }
    flames.instanceMatrix.needsUpdate = true;
    flames.visible = t > R.fire;
    // 연기: 집에서 굵게 피어올라 바람에 밀린다
    for (let i = 0; i < smoke.count; i++) {
      const life = (t - R.fire - .5) * .42 + i / smoke.count, k = life - Math.floor(life), born = R.fire + .5 + (Math.floor(life) + 0 - i / smoke.count) / .42, live = t > R.fire + .5 && born > R.fire + .3 ? 1 : 0;
      const a = i * 2.4, size = live * (.56 + 2.6 * k) * (1 - smoothstep(k, .6, 1)) * (.55 + .75 * rnd(i, 6)) * (t > R.ashes ? .7 : 1);
      v.set(Math.sin(a) * (1.2 + 2.6 * k), 3 + 22 * k, Math.cos(a) * (1.2 + 2.6 * k)).addScaledVector(D, -7 * k * k);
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
    play(R.fire - .1, 'roar', .85, .5); play(R.fire, 'blast', .72, .67);
    play(R.fire + .16, 'stone', .59, .65);
    play(R.fire + .16, 'raidFire', .41, .74);
    play(R.fire + .94, 'raidFire', .32, .68);
    play(R.stop - .43, 'raidFire', .26, .59);
    play(R.wreck, 'house', .9, .8); play(R.wreck + .04, 'blast', .67, .61); play(R.wreck + .3, 'wood', .7, .8); play(R.wreck + .75, 'wood', .5, .7);
    play(R.stop + .15, 'roar', .7, .7);
    play(R.leave + .2, 'rush', .5, .65); play(R.leave + 1, 'rush', .35, .6);
    play(R.ashes + .45, 'defeat', .6);
  }

  dispose(): void {
    this.stage.mood.clear();
    this.stage.origin.remove(this.root);
    for (const m of [this.flare, this.blast, this.kindle, this.motes, this.splinters, this.breath, this.core, this.flames, this.smoke, this.embers, this.scorch]) { m.geometry.dispose(); (m.material as T.Material).dispose(); }
    this.root.traverse(o => {
      if (o instanceof T.InstancedMesh) {
        o.dispose();
        if (o.name === 'outline') o.geometry.dispose();
      }
    });
    this.party.setWind(this.members, 0);
    if (this.stage.overlay) this.stage.overlay.visible = this.fieldVisible;
    this.ui.classList.remove('in-finale');
    this.layer.remove();
  }
}
