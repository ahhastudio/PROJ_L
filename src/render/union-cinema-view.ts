// 합동기의 세계 안 연출을 한데 묶는다: 카메라(CameraRig.setShot)·이펙트(UnionFx)·화면 분위기(StageMood)를 같은 박자로 움직인다.
// 시간과 구도는 src/union-cinema.ts(순수 계산)가 정하고, 언제 시작하고 끝나는지는 Game이 부른다.
import * as THREE from 'three';
import type { ClassId, SpectacleTuning } from '../sim/types';
import {
  ARROW_HIT, BLAST_FREEZE, BLAST_SECONDS, FUSE_SECONDS, IGNITE_BURST, NOVA_BEATS, SWING_SECONDS, assaultOf, coverSeconds, finishPose, flightDusk, igniteShock, ignitionShot, impactRate, impactShot, landAt,
  lensTravel, poseStep, releaseFace, releaseShot, tearAt, tearSeconds, visualBlast, type Assault, type Shot, type Tear,
} from '../union-cinema';
import { KiBeam } from './ki-beam';
import { LensShot } from './lens-shot';
import { BURN, SHATTER, SLASH } from './screen-cut';
import { BLAST, FUSE, SWING } from './stage-mood';
import { auraGust, strikeGust } from './hero-wind';
import type { Party } from './actors';
import type { CameraRig } from './camera';
import type { Stage } from './scene';
import { auraTall, UnionFx, unionPalette } from './union-fx';
import { UnionNova } from './union-nova';

export class UnionCinema {
  private readonly fx: UnionFx;
  private readonly nova: UnionNova;
  /** 폭발의 박자마다 부른다(인원수, 몇 번째). 소리를 맞춘다. */
  onBlast: (count: 2 | 3 | 4, beat: number) => void = () => {};
  private readonly missile: LensShot;
  private readonly ki: KiBeam;
  private readonly palms = [new THREE.Vector3(), new THREE.Vector3()] as const;
  private readonly heart = new THREE.Vector3();
  /** 맨손으로 자세를 잡은 두 사람과, 3인에서 주인공에게 기를 보내는 두 동료 */
  private bare: readonly ClassId[] = [];
  private helpers: readonly ClassId[] = [];
  /** 발동이 끝나고 얼굴 컷인이 덮은 뒤 흐른 초 */
  private faced = 0;
  private readonly eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private readonly tip = { wx: 0, wy: 0, h: 0 };
  private readonly cut: Tear = { enter: 0, open: 0 };
  private readonly spots: { cls: ClassId; wx: number; wy: number }[] = [];
  private id = '';
  private members: readonly ClassId[] = [];
  private ox = 0;
  private oy = 0;
  private bearing = 0;
  private center = 0;
  private span = 0;
  /** 발사한 뒤 흐른 초(아직이면 -1) */
  private fired = -1;
  assault: Assault = 'blade';
  /** 비행으로 넘어간 뒤 찢긴 화면을 벌린 초(아직이면 -1). filming: 이 프레임에 발사 장면을 찍었다 */
  private gone = -1;
  private filming = false;
  /** 3인의 마무리에서 공격 동작이 나아가 있어야 할 초(발사 박자 밖이면 -1)와 지금까지 나아간 초 */
  private due = -1;
  private posed = 0;
  private swung = 0;
  /** 명중한 뒤 흐른 초(아직이면 -1)와 그 자리 */
  private hit = -1;
  private hx = 0;
  private hy = 0;
  private hh = 0;
  private radius = 15;
  private lane = 3;
  /** 지속 흔들림(m). SpectacleView가 매 프레임 정한 값 대신 쓴다. */
  rumble = 0;
  private staged = false;
  /** 비행 카메라로 넘어온 뒤 흐른 초와, 밤을 붙들고 걷는 시간 */
  private flown = 0;
  private night = 0;
  private dawn = 1.1;
  /** 네 신수가 합쳐지기 시작한 뒤 흐른 초(아직이면 -1) */
  private fused = -1;

  constructor(private readonly stage: Stage, private readonly rig: CameraRig, private readonly party: Party, private readonly t: SpectacleTuning) {
    this.fx = new UnionFx(stage);
    this.nova = new UnionNova(stage);
    this.missile = new LensShot(stage);
    this.ki = new KiBeam(stage.origin);
  }

  private get aspect(): number { return this.stage.camera.aspect; }

  /** 합동기를 쏜다: 대형을 재고 기운을 두른다. */
  begin(id: string, members: readonly ClassId[], ox: number, oy: number, bearing: number): void {
    this.reset();
    this.id = id;
    this.ox = ox; this.oy = oy; this.bearing = bearing;
    this.members = members;
    this.fx.ignite(ox, oy, id, bearing, members.length > 3);
    this.measure();
    this.fx.sink(0);
    this.stage.mood.tint(unionPalette(id).warm);
    this.assault = assaultOf(this.party.main, members.length);
    this.helpers = members.length === 3 ? members.filter((c) => c !== this.party.main) : [];
    // 2인은 [주인공, 동료], 3인은 [동료, 동료]가 맨손으로 자세를 잡는다
    this.bare = this.assault === 'beam' ? [this.party.main, ...members.filter((c) => c !== this.party.main)] : this.helpers;
    if (this.bare.length < 2) return;
    this.party.channel(this.bare);
    this.ki.begin(ox, oy, unionPalette(id), [this.colorOf(this.bare[0]), this.colorOf(this.bare[1])]);
  }

  private colorOf(cls: ClassId): number { return parseInt(this.t.colors[cls].slice(1), 16); }

  /** 맨손인 사람의 손에 기를 쥐인다. 2인은 앞에서 쏘는 주인공만 쥔다. reach: 손에서 앞으로 떨어진 거리(m), size: 반지름(m). */
  private cradle(reach: number, size: number): void {
    for (const i of [0, 1] as const) {
      const at = this.palms[i], cls = this.bare[i];
      if ((this.assault === 'beam' && i) || !this.party.palms(cls, at)) continue;
      const facing = this.party.facingOf(cls);
      at.x += Math.sin(facing) * reach - this.ox; at.z += this.oy - Math.cos(facing) * reach;
      this.ki.hold(i, at, size, this.stage.mood.clock.value);
    }
  }

  /** 대형의 폭을 재고 기운을 몸에 맞춘다. 부른 동료는 쏜 다음 프레임에야 제자리에 서므로 발동하는 동안 이어서 잰다. */
  private measure(): void {
    const sin = Math.sin(this.bearing), cos = Math.cos(this.bearing);
    let lo = 0, hi = 0, n = 0, land = 0;
    for (const h of this.party.heroSpots(this.spots)) {
      if (!this.members.includes(h.cls)) continue;
      const side = (h.wx - this.ox) * cos - (h.wy - this.oy) * sin;
      lo = Math.min(lo, side); hi = Math.max(hi, side);
      // 먼저 서 있던 주인공의 기운은 첫 동료가 쿵 내려앉는 순간 함께 솟는다
      this.fx.aura(n++, h.wx - this.ox, h.wy - this.oy, this.colorOf(h.cls), landAt(h.cls === this.party.main ? 0 : land++));
    }
    this.fx.auras(n);
    this.fx.gather(cos * (lo + hi) / 2, -sin * (lo + hi) / 2, (hi - lo) / 2, this.bearing);
    this.center = (lo + hi) / 2;
    this.span = (hi - lo) / 2;
  }

  /** 기준점 (wx, wy)에서 발사 방향으로 잰 구도를 카메라에 넣는다. */
  private shoot(s: Shot, wx: number, wy: number, h: number): void {
    const fx = Math.sin(this.bearing), fy = Math.cos(this.bearing);
    // 화면 좌표: x = sim x, z = -sim y. 오른쪽 = (fy, -fx)
    this.eye.set(fx * s.ahead + fy * s.right, h + s.up, -(fy * s.ahead - fx * s.right));
    this.look.set(fx * s.lookAhead + fy * s.lookRight, h + s.lookUp, -(fy * s.lookAhead - fx * s.lookRight));
    this.rig.setShot(this.eye, this.look, wx, wy, s.fov, s.roll);
  }

  /** 기운의 바람이 참여한 용사들의 머리카락과 옷자락을 밀어 올린다(hero-wind.ts). */
  private gust(strength: number): void { this.party.setWind(this.members, strength, this.stage.mood.clock.value, unionPalette(this.id).warm); }

  /** 발동 k 0..1. */
  ignition(k: number, dt: number): void {
    this.staged = true;
    this.due = -1;
    this.posed = 0;
    this.measure();
    this.fx.tick(dt);
    const seconds = this.t.union.igniteSeconds, t = k * seconds, since = t - IGNITE_BURST * seconds;
    this.enter(k < 1 ? t : -1, dt);
    this.fx.igniting(k, t, IGNITE_BURST, since, igniteShock(since));
    this.flown = 0;
    this.party.setExpression(this.members, 'glare', this.stage.mood.clock.value);
    this.gust(auraGust(k) * auraTall(t - landAt(0)));
    // 활을 겨눈 궁수는 몸을 옆으로 틀고 선다: 얼굴이 보이는 쪽에서 끝나게 반대로 돈다
    const side = this.party.main === 'archer' && this.assault !== 'beam' ? -1 : 1;
    this.shoot(ignitionShot(k, this.center, this.span, this.aspect, seconds, side), this.ox, this.oy, 0);
    const deep = Math.min(1, k / .06), far = this.eye.length();
    const m = this.stage.mood;
    m.clock.value += dt;
    m.gloom.set(.96 * deep, far + 1.6, far + 6.5, .1);
    m.dye.w = .55 + .45 * Math.min(1, k / IGNITE_BURST);
    m.aim(this.at.set(0, 1.2, 0));
    this.rumble = (.012 + .02 * k) * this.t.shake;
    if (this.bare.length < 2) return;
    // 허리에 기를 모으다가, 3인은 얼굴 컷인이 덮은 동안 손을 앞으로 옮긴다
    this.faced = k < 1 ? 0 : this.faced + dt;
    this.party.channel(this.bare, this.helpers.length ? Math.min(1, Math.max(0, this.faced - .7) / .4) : 0);
    this.cradle(.1, .03 + .12 * k);
  }

  /** 부른 동료가 하나씩 뛰어내려 주인공 곁에 쿵 내려앉는다. t: 발동한 뒤 흐른 초(음수면 다 내려앉았다). */
  private enter(t: number, dt: number): void {
    this.party.leap(t);
    if (t < 0) return;
    let i = 0;
    for (const h of this.party.heroSpots(this.spots)) {
      if (h.cls === this.party.main || !this.members.includes(h.cls)) continue;
      const since = t - landAt(i);
      this.fx.thud(i++, h.wx - this.ox, h.wy - this.oy, since, 2.1);
      if (since >= 0 && since < dt) this.rig.shake(.4);
    }
    this.fx.thud(3, 0, 0, t - IGNITE_BURST * this.t.union.igniteSeconds, 6.5);
  }

  /** 이 프레임에 용사들의 동작을 나아가게 할 초. 3인의 마무리는 정해진 자세까지만 나아간다. */
  step(dt: number): number {
    if (!this.staged || this.due < 0) return dt;
    const d = poseStep(this.posed, this.due);
    this.posed += d;
    return d;
  }

  /** 발사 박자의 t초(컷인이 아직 덮고 있으면 음수), strike: 무기를 휘두르는 때. */
  release(t: number, strike: number, dt: number): void {
    if (this.assault === 'beam') { this.beam(t - strike, dt); return; }
    this.staged = true;
    this.fx.tick(dt);
    this.fx.igniting(1, Infinity);
    this.flown = 0;
    this.party.setExpression(this.members, releaseFace(t, strike), this.stage.mood.clock.value);
    this.gust(strikeGust(t - strike));
    const shot = releaseShot(this.assault, t, strike, this.center, this.span, this.aspect);
    this.shoot(shot, this.ox, this.oy, 0);
    this.filming = true;
    this.rumble = .015 * this.t.shake;
    const m = this.stage.mood, since = t - strike, far = this.eye.length();
    m.clock.value += dt;
    this.due = t >= 0 ? finishPose(this.assault, t) : -1;
    if (this.helpers.length) this.lend(since, strike);
    m.gloom.set(.94, far + 1.6, far + 7, .12);
    m.dye.w = 1;
    m.aim(this.at.set(0, 1.1, 0));
    if (since < 0) return;
    if (this.fired < 0) {
      this.fx.burst(this.ox, this.oy, 1.1, this.bearing, this.id);
      this.rig.shake(.7);
      m.print.w = Math.random() * 50;
      this.launchAtLens();
    }
    this.fired = since;
    if (this.party.weaponTip(this.party.main, this.tip)) this.missile.follow(this.at.set(this.tip.wx - this.ox, this.tip.h, -(this.tip.wy - this.oy)));
    this.missile.fly(lensTravel(this.assault, since), since / coverSeconds(this.assault), this.eye, this.look, Math.tan(shot.fov * Math.PI / 360), this.aspect);
    m.play(SWING, this.t.flash > 0 ? since / SWING_SECONDS : -1, since);
    this.fx.bursting(since, m.inked);
  }

  /**
   * 2인: 앞뒤로 선 얼굴 컷인이 화면을 덮은 채 그 속에서 앞사람이 쏜다(그림은 SpectacleView와 cut-beam.ts가 그린다).
   * 여기서는 발동의 마지막 자리에서 기다리며 화면을 삼킬 불길만 건다. since: 내지른 뒤 흐른 초(그 전에는 음수).
   */
  private beam(since: number, dt: number): void {
    this.ignition(1, dt);
    this.filming = true;
    if (since < 0) return;
    this.gust(strikeGust(since));
    if (this.fired < 0) this.launchAtLens();
    this.fired = since;
  }

  /** 3인: 두 동료가 주인공의 무기에 기를 쏘아 보낸다. 다 실리면 주인공이 공격한다. since: 휘두른 뒤 흐른 초(그 전에는 음수), strike: 휘두르는 때. */
  private lend(since: number, strike: number): void {
    this.party.channel(this.bare, 2, true);
    this.fx.sink(1.1);
    this.cradle(.14, since < 0 ? .1 : Math.max(0, .1 - since));
    if (!this.party.weaponHeart(this.party.main, this.heart)) return;
    this.heart.x -= this.ox; this.heart.z += this.oy;
    const reach = Math.min(1, Math.max(0, (since + strike + .29) / .12)), fade = Math.min(1, Math.max(0, -since / .06));
    for (const i of [0, 1] as const) this.ki.link(i, this.palms[i], this.heart, reach, .07 * fade);
    this.ki.flare(this.heart, reach < 1 ? 0 : (.3 + .14 * Math.sin(since * 60)) * fade, .3);
  }

  /** 휘두르는 순간: 카메라를 덮칠 것을 내보내고 화면 찢기를 건다. */
  private launchAtLens(): void {
    const pal = unionPalette(this.id), { tear } = this.stage;
    this.gone = -1;
    if (this.assault === 'blade') { tear.begin(SLASH, pal, .5, .31, Math.PI - .3); return; }
    if (this.assault === 'beam') { tear.begin(BURN, pal); return; }
    const at = this.party.weaponTip(this.party.main, this.tip) ? this.at.set(this.tip.wx - this.ox, this.tip.h, -(this.tip.wy - this.oy)) : this.at.set(0, 1, 0);
    this.missile.fire(this.assault, this.ox, this.oy, at, pal);
    if (this.assault === 'arrow') tear.begin(SHATTER, pal, .5 + ARROW_HIT.x / this.aspect, .5 + ARROW_HIT.y);
    else tear.begin(BURN, pal);
  }

  /** 그리기 직전(프레임마다, 실제 dt): 찢긴 화면을 벌린다. 발사 장면이 끝나면 마지막 화면을 붙잡고 그 틈으로 다음 장면을 보인다. */
  tear(dt: number): void {
    const { tear } = this.stage, live = this.filming;
    this.filming = false;
    // 코앞의 카메라를 가로지르는 무기 빛 띠는 얼굴을 덮는다
    if (live && this.assault !== 'beam') this.party.hushTrails();
    if (!tear.active) return;
    if (live) this.swung = this.fired;
    else this.gone = this.gone < 0 ? 0 : this.gone + dt;
    if (this.gone >= tearSeconds(this.assault)) { tear.clear(); return; }
    tearAt(this.assault, this.swung, this.gone, this.cut);
    // 2인은 컷인 그림 위에 흑백 순간을 입힌다(3인은 발사 장면이 제 흑백 컷을 갖는다)
    const ink = live && this.assault === 'beam' && this.t.flash > 0 ? this.swung / SWING_SECONDS : -1;
    tear.play(this.cut.enter, this.cut.open, this.swung + Math.max(0, this.gone), live, ink);
  }

  /** 얼굴 컷인이나 비행으로 넘어갔다: 세계 안 연출을 거둔다(명중은 남긴다). */
  rest(): void {
    this.staged = false;
    this.party.leap(-1);
    this.party.setExpression(this.members, null);
    this.gust(0);
    // 찢긴 화면이 사라질 때까지는 붙잡은 화면 속 자세 그대로 둔다
    if (!this.stage.tear.active) this.party.channel([]);
    if (this.hit >= 0) return;
    this.fx.quench();
    this.stage.mood.clear();
    this.missile.hide();
    this.ki.hide();
    if (this.fired >= 0) { this.fx.hide(); this.fired = -1; }
  }

  /**
   * 비행 카메라로 넘어온 뒤에도 발사 장면의 밤을 끌고 가다 걷는다. (wx, wy, h): 기술의 자리, dist: 카메라에서 기술까지(m), hold: 어둠을 붙들 시간(초, 신수가 없으면 0), fade: 걷히는 시간.
   * 기술과 신수는 어둠 앞에 두고 들판과 하늘만 담근다.
   */
  dusk(dt: number, wx: number, wy: number, h: number, dist: number, hold: number, fade = 1.1): void {
    if (this.hit >= 0) return;
    this.stage.mood.aim(this.fx.center(wx, wy, h, this.at));
    if (this.fused >= 0) this.fuse(this.fused + dt);
    if (hold > 0) { this.night = hold; this.dawn = fade; }
    // 신수 연출을 건너뛰었으면 그때부터 걷는다
    else this.flown = Math.max(this.flown, this.night);
    const k = flightDusk(this.flown, this.night, this.dawn), m = this.stage.mood;
    this.flown += dt;
    if (k <= 0) return;
    m.clock.value += dt;
    m.gloom.set(.92 * k, dist + 6, dist + 24, .1);
    m.dye.w = .6 * k;
  }

  /** 네 신수가 한 점으로 합쳐 광선으로 터진다. t: 합쳐지기 시작한 뒤 흐른 초(그 전에는 음수). 한 번 시작하면 dusk가 끝까지 이어 간다. */
  fuse(t: number): void {
    if (this.hit >= 0 || t < 0) return;
    if (this.fused < 0) { this.rig.shake(.6); this.stage.mood.print.w = Math.random() * 50; }
    this.fused = t;
    this.stage.mood.play(FUSE, this.t.flash > 0 ? t / FUSE_SECONDS : -1, t);
  }

  /** 명중. h: 터진 높이(m), radius: 폭발 반지름(m), lane: 기술이 비워 놓은 길의 반폭(m). */
  /** grand: 정해 둔 크기 한계를 넘는 폭발의 반지름(m). 0이면 평소 크기 */
  strike(wx: number, wy: number, h: number, radius: number, lane: number, grand = 0): void {
    this.hit = 0;
    this.radius = Math.max(grand, visualBlast(radius));
    this.hx = wx; this.hy = wy;
    this.hh = h > this.radius * .8 ? h : 0;
    this.lane = lane;
    this.fx.quench();
    this.nova.detonate(wx, wy, h, this.radius, this.id, this.members, this.bearing);
    this.stage.mood.tint(unionPalette(this.id).warm);
    this.stage.mood.print.w = Math.random() * 50;
    this.rig.shake(1);
  }

  /** 발동이나 발사를 찍고 있는가(마당에서 용사를 가리는 것을 치운다) */
  get onStage(): boolean { return this.staged; }
  get struck(): boolean { return this.hit >= 0; }
  /** 명중한 뒤 흐른 실제 시간(초) */
  get since(): number { return this.hit; }
  get visualRadius(): number { return this.radius; }
  /** 이펙트와 sim이 쓰는 시간의 배율(명중 전에는 1). */
  get rate(): number { return this.hit >= 0 ? impactRate(this.hit, this.t.union) : 1; }

  /** 명중 연출 한 프레임(실제 dt). camera가 false면 카메라는 다른 장면이 잡고 폭발만 이어진다. */
  impact(dt: number, camera = true, dragon = false): void {
    // 폭발은 멎지 않는다: 흑백 속에서 이미 부풀고, 카메라도 파고든다
    const freeze = BLAST_FREEZE, before = this.hit, t = this.hit;
    this.fx.tick(dt);
    // 용을 맞히면 비늘과 섬광을 보여 주고 지상용 폭발은 걷는다.
    if (dragon) {
      this.nova.hide();
      const m = this.stage.mood;
      m.clock.value += dt;
      m.gloom.set(.49 * (1 - Math.min(1,t/.38)), this.radius * 8, this.radius * 14, .1);
      m.dye.w = 0;
      m.play(BLAST, this.t.flash > 0 ? t / .108 : -1, t);
      this.rumble = .27 * Math.exp(-t * 9) * this.t.shake;
      this.hit += dt;
      return;
    }
    this.nova.at(t, freeze);
    if (camera) {
      const shot = impactShot(t, freeze, this.radius, this.lane, this.aspect, this.nova.kind);
      // 위로 솟는 지상 폭발과 달리 하늘에서는 충격파의 중심을 따라간다.
      if (this.hh > 0) shot.lookUp = -.12 * this.radius * THREE.MathUtils.smoothstep(t, .65, 1.9);
      this.shoot(shot, this.hx, this.hy, this.hh);
    }
    const m = this.stage.mood, far = this.eye.length(), fade = 1 - Math.min(1, Math.max(0, t - .55) / .9);
    m.clock.value += dt;
    m.gloom.set(.82 * fade, far + this.radius * .7, far + this.radius * 2.4, .45);
    m.dye.w = 0;
    m.aim(this.at.set(0, this.hh + this.radius * .3, 0));
    m.play(BLAST, this.t.flash > 0 ? t / BLAST_SECONDS : -1, t);
    this.rumble = .22 * Math.exp(-Math.max(0, t - freeze) / .35) * this.t.shake;
    this.hit += dt;
    NOVA_BEATS[this.nova.kind].forEach(([at, shake], i) => {
      if (before >= freeze + at || this.hit < freeze + at) return;
      this.rig.shake(shake);
      this.onBlast(this.nova.kind, i);
    });
  }

  reset(): void {
    this.staged = false;
    this.party.leap(-1);
    this.hit = this.fired = this.fused = -1;
    this.flown = this.night = 0;
    this.dawn = 1.1;
    this.gone = -1;
    this.filming = false;
    this.due = -1;
    this.posed = 0;
    this.faced = 0;
    this.bare = this.helpers = [];
    this.party.channel([]);
    this.ki.hide();
    this.party.setExpression(this.members, null);
    this.gust(0);
    this.fx.hide();
    this.nova.hide();
    this.missile.hide();
    this.stage.tear.clear();
    this.stage.mood.clear();
  }
}
