// 마당의 파티: 주인공은 게임이 정한 자리에서 조준 방위를 보고, 동료는 마당에서 제멋대로 논다(roam.ts).
// 합동기에 부르면(setGather) 달려와 주인공 양옆 조금 앞에 느슨한 대형으로 선다.
// 모두 stage.origin(떠다니는 원점) 아래 Stage.place로 놓인다. 들판 몬스터는 monster-view.ts.
import { leapIn, type BattlePose } from '../union-cinema';
import * as THREE from 'three';
import { FieldMotion } from '../motion/field';
import { PriestCast } from '../motion/judgment';
import { WEAPON_CORE, gatherPoint } from './hero-weapons';
import { Bed } from './bed';
import { STRIKE_AT, kiPose, windupProgress } from './hero-pose';
import { SwingTrail } from './swing-trail';
import { clampToYard, toWorld } from '../sim/field';
import { CLASS_ORDER } from '../sim/types';
import type { Balance, ClassId } from '../sim/types';
import { WEAPON_TIP, createActor, type Actor, type Anim } from './assets';
import type { ChargeableActor } from './primitive-actors';
import { followBearing, Walker } from './gait';
import { Roam } from './roam';
import { formation } from '../formation';
import type { Stage } from './scene';
import { glowTexture } from './toon';

/** 정리 중인 직업이 빗자루질하는 자리(세계 좌표, 북쪽을 향한 집 현관 양옆)와 바라보는 방위. */
const SWEEP_SPOTS: [number, number, number][] = [
  [-3.3, 5.3, 4.2], [3.4, 5.1, 2.0], [-4.6, 3.9, 4.9], [4.7, 3.6, 1.3],
];
/** 대형이 울타리·집 벽에서 떨어지는 여유(m). */
const FENCE_GAP = 0.7;
/** 동료가 선두와 이만큼(m)보다 가까우면 비켜 선다. */
const LEADER_GAP = 0.9;
/** 선두가 한 번에 이보다 멀리 옮겨지면(m) 걷지 않고 다 같이 곧바로 선다. */
const JUMP = 2;
/** 어슬렁거리는 빠르기와 합동기에 불려 달려오는 빠르기(m/s). */
const STROLL = 1.3;
const HURRY = 6;
/** 이미 힘을 모으고 있을 때 달려오는 빠르기. */
const DASH = 14;
/** 놀다가 한 방 쏘려고 일어나 있는 시간(초). */
const AWAKE = 1.1;
/** 제자리에 왔다고 보는 거리(m). */
const ARRIVED = 0.45;

/** 파티 한 명(연출이 읽는다): 보이고(visible) 정리 중이 아니면(!cleaning) 차지·발사에 참여한다. */
export interface PartyMember { readonly cls: ClassId; readonly actor: Actor; readonly visible: boolean; readonly cleaning: boolean; }

interface Hero {
  /** 공격하는 동안 남는 빛 띠와 남은 시간(초) */
  trail: SwingTrail; swing: number; judgment?: PriestCast; motion?: FieldMotion;
  cls: ClassId; actor: Actor; walker: Walker; settled: boolean; glow: THREE.Sprite; flash: number; cleaning: boolean; visible: boolean; loop: Anim;
  /** 발사 박자의 차례 공격: 남은 초(음수면 예약 없음), 이번 박자에 이미 휘둘렀나, 박자가 열려 있나(sim 발사를 아직 안 받음) */
  volleyIn: number; volleyDone: boolean; volleyOpen: boolean;
  /** 쏘느라 일어나 있는 남은 초와 그때 보는 방위 */
  awake: number; shotBearing: number; windup: number;
}

const chargeable = (a: Actor): a is ChargeableActor => typeof (a as Partial<ChargeableActor>).setCharge === 'function';

/** 공격하고 빛 띠가 남는 시간(초). */
const SWING_SECONDS = 0.5;

export class Party {
  private readonly stage: Stage;
  private readonly balance: Balance;
  private readonly heroes: Hero[] = [];
  private mainCls: ClassId = 'sword';
  private charge = 0;
  /** 차지 자세를 잡는 직업들(합동기 참여자). 비었으면 주인공만 */
  private posing: readonly ClassId[] = [];
  private x = 0;
  private y: number;
  private bearing = 0;
  /** 동료 대형이 보는 방위(조준을 늘 따라 돌지는 않는다) */
  private formBearing = 0;
  /** 울타리에 걸려 대형이 찌그러지지 않게 동료가 다 같이 물러서는 거리(m) */
  private formBack = 0;
  /** 플레이어가 가만히 있어 다 같이 노는 중 */
  private resting = false;
  sweepWhenIdle = false;
  private loafing = false;
  /** 무기 끝 차지 빛의 세기 배율(연출 단계: 처음엔 은은하게) */
  private glowGain = 1;
  private volleyFlash = .8;
  /** 습격에서 동료가 서는 자리(없으면 대형) */
  private posts: ReadonlyMap<ClassId, { x: number; y: number }> | null = null;
  private postBearing = 0;
  private readonly roam = new Roam();
  /** 잠자리에 든 시간(초, 아니면 null)과 이불 */
  private asleep: number | null = null;
  readonly bed = new Bed();
  /** 합동기에 불려 와 주인공 곁에 서는 동료 */
  private gather: readonly ClassId[] = [];
  /** 맨손으로 기를 모아 쏘는 사람들과 그 진행(hero-pose.ts kiPose), 떨림의 시계 */
  private ki: readonly ClassId[] = [];
  private kiPush = 0;
  private toward = false;
  /** 불려 온 동료가 뛰어내려 오는 중이면 발동한 뒤 흐른 초(아니면 -1) */
  private leaping = -1;
  private kiClock = 0;
  /** 축복하러 주인공 곁에 와 있는 동료(성직자) */
  private readonly visiting = new Set<ClassId>();
  private readonly tmp = new THREE.Vector3();
  private readonly tmp2 = new THREE.Vector3();

  constructor(stage: Stage, balance: Balance) {
    this.stage = stage;
    // 울타리·집 벽에 몸이 박히지 않게 반 걸음씩 안쪽으로 가둔다
    this.balance = { ...balance, yardRadius: balance.yardRadius - FENCE_GAP, houseRadius: balance.houseRadius + FENCE_GAP };
    this.y = balance.yardRadius - 2.5;
    for (const cls of CLASS_ORDER) {
      const actor = createActor(cls);
      actor.object.visible = false;
      stage.origin.add(actor.object);
      stage.contacts?.add(actor.object, .69, .5);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: new THREE.Color(balance.spectacle.colors[cls]), blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false, fog: false,
      }));
      glow.visible = false;
      const model = actor.object.getObjectByName('glbModel');
      const motion = model && (cls === 'sword' || cls === 'archer') ? new FieldMotion(cls, actor) : undefined;
      // 검을 뽑기 전에도 차지 빛이 보이도록 날밑에 붙인다.
      const anchor = motion && cls === 'sword' ? actor.object.getObjectByName(WEAPON_CORE) : actor.object.getObjectByName(WEAPON_TIP);
      (anchor ?? actor.object).add(glow);
      if (motion && cls === 'sword') glow.position.y = .16;
      actor.play('idle');
      const trail = new SwingTrail(cls === 'sword' ? '#54d8ff' : balance.spectacle.colors[cls]);
      stage.origin.add(trail.mesh);
      const grip = cls === 'priest' && actor.object.getObjectByName(WEAPON_CORE);
      const head = grip && actor.object.getObjectByName('Head');
      const judgment = grip && head ? new PriestCast(stage.origin, head, grip) : undefined;
      this.heroes.push({ motion, judgment, trail, swing: 0, cls, actor, walker: new Walker(), settled: false, glow, flash: 0, cleaning: false, visible: false, loop: 'idle', volleyIn: -1, volleyDone: false, volleyOpen: false, awake: 0, shotBearing: 0, windup: 0 });
    }
    stage.origin.add(this.bed.group);
    this.place();
  }

  /** unlocked: 해금된 직업 전부, cleaning: 그중 정리 중인 직업(집 현관 옆에서 빗자루질). */
  sync(unlocked: ClassId[], cleaning: ClassId[]): void {
    for (const h of this.heroes) {
      const visible = unlocked.includes(h.cls), busy = visible && cleaning.includes(h.cls);
      if (visible !== h.visible || busy !== h.cleaning) h.settled = false;
      h.visible = visible;
      h.actor.object.visible = visible;
      h.cleaning = busy;
    }
    this.place();
  }

  /** 함께 힘을 모으는 사람들(비었으면 주인공만). */
  get chargers(): readonly ClassId[] { return this.posing; }

  /** 선두에 서서 차지하고 쏘는 주인공. */
  get main(): ClassId { return this.mainCls; }

  setMain(cls: ClassId): void {
    if (cls === this.mainCls) return;
    // 새 주인공이 다른 데 있으면 곧바로 앞에 선다(물러난 사람은 제 발로 간다)
    for (const h of this.heroes) if (h.cls === cls && Math.hypot(h.walker.x - this.x, h.walker.y - this.y) > ARRIVED) h.settled = false;
    this.mainCls = cls;
    this.setCharge(this.charge, this.posing);
  }

  /** 선두 자리를 (wx, wy)로 옮긴다. 아무도 순간 이동하지 않는다: 곧 거기 서 있는 영웅이 주인공이 된다. */
  moveLead(wx: number, wy: number): void { this.x = wx; this.y = wy; }

  /** 다음 update에서 모두 걸어가지 않고 곧바로 제자리에 선다. */
  private settle(): void {
    for (const h of this.heroes) h.settled = false;
  }

  /** 선두가 (wx, wy)에 서서 bearing을 조준한다. 나머지는 대형 자리로 걸어온다. 멀리 옮기면 모두 곧바로 선다. */
  setPose(wx: number, wy: number, bearing: number): void {
    const far = Math.hypot(wx - this.x, wy - this.y) > JUMP;
    if (far) { this.settle(); this.formBearing = bearing; }
    this.x = wx;
    this.y = wy;
    this.bearing = bearing;
    this.place();
  }

  /** 합동기에 함께할 동료를 주인공 곁으로 부른다(빠진 동료는 다시 놀러 간다). */
  setGather(members: readonly ClassId[]): void { this.gather = members.filter((c) => c !== this.mainCls); }

  /** 부른 동료가 다 제자리에 왔는가. */
  get gathered(): boolean {
    return this.heroes.every((h) => !this.gather.includes(h.cls) || (([x, y]) => Math.hypot(x - h.walker.x, y - h.walker.y) < ARRIVED * 2)(this.spotOf(h.cls, this.balance)));
  }

  /** 합동기 발사: 아직 오는 중인 동료도 제자리에 세운다. */
  assemble(members: readonly ClassId[]): void {
    this.setGather(members);
    for (const h of this.heroes) {
      if (!this.gather.includes(h.cls)) continue;
      const [x, y] = this.spotOf(h.cls, this.balance);
      if (Math.hypot(x - h.walker.x, y - h.walker.y) > ARRIVED) h.settled = false;
    }
    this.place();
  }

  /** cls가 주인공 곁으로 걸어온다(축복하러). leave로 다시 놀러 간다. */
  visit(cls: ClassId): void { if (cls !== this.mainCls) this.visiting.add(cls); }
  leave(cls: ClassId): void { this.visiting.delete(cls); }

  /** 무기 끝을 잠깐 번쩍인다(축복을 받은 순간). */
  flash(cls: ClassId): void {
    const h = this.heroes.find((x) => x.cls === cls);
    if (h) h.flash = 1;
  }

  /** 축복하러 온 동료가 주인공 곁에 닿았나. */
  arrived(cls: ClassId): boolean {
    const h = this.heroes.find((x) => x.cls === cls);
    if (!h || !h.visible || h.cleaning) return false;
    const [x, y] = this.spotOf(cls, this.balance);
    return Math.hypot(x - h.walker.x, y - h.walker.y) < ARRIVED * 2;
  }

  /** 지팡이를 들어 축복하는 동작(쏘는 동작을 빌린다). 주인공 쪽을 본다. */
  blessPose(cls: ClassId, toward: ClassId): void {
    const h = this.heroes.find((x) => x.cls === cls), t = this.heroes.find((x) => x.cls === toward);
    if (!h || !t) return;
    const bearing = Math.atan2(t.walker.x - h.walker.x, t.walker.y - h.walker.y);
    h.shotBearing = bearing;
    h.awake = AWAKE;
    this.strike(h);
  }

  /** 습격: 동료를 저마다의 자리에 세워 제 facing(없으면 bearing)을 보게 한다. null이면 대형으로 돌아온다. */
  setPosts(posts: ReadonlyMap<ClassId, { x: number; y: number; facing?: number }> | null, bearing = 0): void {
    if (posts || this.posts) this.settle();
    // 습격 카메라에서는 영웅이 방어물 사이에 묻히지 않게 한다. 배치 갱신 때 중복 확대하지 않는다.
    if (!!posts !== !!this.posts) {
      for (const h of this.heroes) h.actor.object.scale.multiplyScalar(posts ? 2.25 : 1 / 2.25);
    }
    this.posts = posts;
    this.postBearing = bearing;
    this.place();
  }

  /** 첫 화면: 저마다 정한 자리에서 쉰다. null이면 그 자리에서 일어나 대형으로 걸어온다. */
  lounge(spots: ReadonlyMap<ClassId, { x: number; y: number; facing: number }> | null): void {
    this.lounging = spots;
    this.setResting(!!spots);
    this.place();
  }
  private lounging: ReadonlyMap<ClassId, { x: number; y: number; facing: number }> | null = null;

  /** 마당 밖 자기 자리에 나가 있는 동료인가. */
  private posted(cls: ClassId): { x: number; y: number; facing?: number } | null {
    return (this.posts ?? this.lounging)?.get(cls) ?? null;
  }

  /** 노는 중이면 저마다 놀이 자세를 잡는다(정리 중인 직업은 하던 빗자루질). */
  setResting(on: boolean): void {
    if (on === this.resting) return;
    this.resting = on;
    this.place();
  }

  /** 주인공이 이불을 덮고 눕는다(눕고 흐른 초, null이면 일어난다). */
  setAsleep(seconds: number | null): void {
    if (seconds === null && this.asleep === null) return;
    this.asleep = seconds;
    for (const h of this.heroes) h.actor.setBed?.(seconds !== null && h.cls === this.mainCls);
    this.bed.group.visible = seconds !== null;
    if (seconds !== null) this.bed.update(seconds);
    this.place();
  }

  /** 주인공만 먼저 논다(동료는 일한다). */
  setLoafing(on: boolean): void {
    if (on === this.loafing) return;
    this.loafing = on;
    this.place();
  }

  /** 차지 비율 0..1. 주인공이(members가 있으면 그들이) 자세를 잡고 무기 끝에 빛이 모인다. */
  setCharge(ratio: number, members: readonly ClassId[] = []): void {
    if (ratio > 0 && !this.charge) for (const h of this.heroes) {
      if (h.cls === this.mainCls || members.includes(h.cls)) h.flash = 0;
    }
    this.posing = members;
    this.charge = Math.min(1, Math.max(0, ratio));
    // 새 차지: 지난 박자의 '이미 휘두름'이 남지 않게
    if (this.charge > 0) for (const h of this.heroes) { if (h.volleyIn < 0) { h.volleyDone = false; h.volleyOpen = false; } }
    this.place();
  }

  /** 직업 순서(CLASS_ORDER)대로 파티 전원. */
  get members(): readonly PartyMember[] { return this.heroes; }

  /** 무기 끝 차지 빛 세기 배율. */
  setGlowGain(g: number): void {
    this.glowGain = Math.max(0, g);
  }

  /** 만충 순간: 차지 중인 용사의 무기 끝이 한 번 번쩍인다. */
  pulse(): void {
    for (const h of this.heroes) if (h.visible && this.charging(h)) h.flash = Math.max(h.flash, 0.8);
  }

  /**
   * 맨손 합동기: members가 무기를 내려놓고 기를 모아(push 0) 버티다(1) 내지른다(2).
   * toward: 앞이 아니라 주인공 쪽으로 기를 보낸다. 비우면 무기를 다시 쥐고 제자리로 돌아간다.
   */
  channel(members: readonly ClassId[], push = 0, toward = false): void {
    if (!members.length && !this.ki.length) return;
    this.ki = members;
    this.kiPush = push;
    this.toward = toward;
    for (const h of this.heroes) h.actor.setUnarmed?.(members.includes(h.cls));
    this.place();
  }

  /** 합동기 발동: 불려 온 동료가 위에서 뛰어내려 주인공 곁에 선다. t: 발동한 뒤 흐른 초(음수면 끝낸다). */
  leap(t: number): void {
    if (t < 0 && this.leaping < 0) return;
    this.leaping = t;
    this.place();
  }

  /** 화면에 선 몸이 보는 방위. */
  facingOf(cls: ClassId): number { return -(this.heroes.find((h) => h.cls === cls)?.actor.object.rotation.y ?? 0) - Math.PI; }

  /** 맨손으로 기를 쥔 두 손의 한가운데(stage.origin 기준). */
  palms(cls: ClassId, mid: THREE.Vector3): boolean {
    const h = this.heroes.find((x) => x.cls === cls), r = h?.actor.object.getObjectByName('hand_r'), l = h?.actor.object.getObjectByName('hand_l');
    if (!h?.visible || !r || !l) return false;
    h.actor.object.updateWorldMatrix(true, true);
    mid.copy(l.getWorldPosition(this.tmp)).add(r.getWorldPosition(this.tmp2)).multiplyScalar(.5).sub(this.stage.origin.position);
    return true;
  }

  /** 기가 모이는 무기 자리(stage.origin 기준). */
  weaponHeart(cls: ClassId, out: THREE.Vector3): boolean {
    const h = this.heroes.find((x) => x.cls === cls), at = h && gatherPoint(h.actor.object);
    if (!h?.visible || !at) return false;
    h.actor.object.updateWorldMatrix(true, true);
    at.getWorldPosition(out).sub(this.stage.origin.position);
    return true;
  }

  /** 참여한 용사들이 전투 표정을 짓는다(null이면 모두 평소 얼굴). seconds: 선이 떨리는 시계. */
  setExpression(members: readonly ClassId[], pose: BattlePose | null, seconds = 0): void {
    for (const h of this.heroes) h.actor.setExpression?.(pose && members.includes(h.cls) ? pose : null, seconds + CLASS_ORDER.indexOf(h.cls) * .031);
  }

  /** 참여한 용사들의 머리카락과 옷자락이 기운에 나부낀다(나머지는 잠잠하다). seconds: 떨림의 시계, ki: 몸에 어리는 기운의 색. */
  setWind(members: readonly ClassId[], strength: number, seconds = 0, ki?: number): void {
    for (const h of this.heroes) h.actor.setWind?.(members.includes(h.cls) ? strength : 0, seconds + CLASS_ORDER.indexOf(h.cls) * .37, ki);
  }

  /** 모든 용사 몸에(무기 끝 빛은 빼고) 카메라 층 layer를 더 켠다(발사 컷인 카메라가 그 층만 본다). */
  enableLayer(layer: number): void {
    for (const h of this.heroes) h.actor.object.traverse((o) => { if (!(o as THREE.Sprite).isSprite) o.layers.enable(layer); });
  }

  /**
   * 그 직업의 기술이 나갔다(sim 발사 이벤트): 무기 끝 번쩍임. 발사 박자의 차례 공격이 아직이면 지금 휘두르고,
   * 이미 휘둘렀으면 번쩍임만. 박자가 없으면(확인용 장면) 그냥 공격 동작. bearing: 놀던 동료가 일어나 그쪽을 보고 쏜다. dim: 번쩍이지 않는다.
   */
  fire(cls: ClassId | 'union', members: readonly ClassId[] = [], bearing?: number, manual = false, dim = false): void {
    // 합동기: 참여자(members) 모두가 한꺼번에 휘두른다
    if (cls === 'union') { for (const h of this.heroes) if (h.visible && !h.cleaning && members.includes(h.cls)) { if (!dim) h.flash = 1; if (!(h.volleyOpen && h.volleyDone)) this.strike(h, true); h.volleyOpen = false; } return; }
    const h = this.heroes.find((x) => x.cls === cls);
    if (!h || h.cleaning) return;
    h.flash = manual ? .18 : (h.volleyOpen ? this.volleyFlash : 1);
    if (bearing !== undefined) { h.awake = AWAKE; h.shotBearing = bearing; }
    // 박자 안에서 이미 휘둘렀으면 번쩍임만(그리고 박자를 닫는다). 박자 밖이면 늘 공격 동작.
    const swung = h.volleyOpen && h.volleyDone;
    h.volleyOpen = false;
    if (swung) return;
    // 아주 빠른 연타: 아직 내지르기 전이면 그 휘두르기를 마저 한다(처음으로 되감기만 하면 팔을 든 채 멈춘다)
    if (manual && h.swing > SWING_SECONDS - STRIKE_AT) return;
    this.strike(h, !manual);
  }

  /**
   * 발사 박자: 주인공이 delay(0)초 뒤에 공격 동작을 한다(실제 시간).
   * sim 발사가 먼저 오면 그때 휘두른다(fire). 한 박자에 한 번씩.
   */
  volley(delay: (index: number) => number, full = true): void {
    this.volleyFlash = full ? .8 : .18;
    for (const h of this.heroes) {
      const on = !this.posts && h.visible && !h.cleaning && h.cls === this.mainCls;
      h.volleyDone = false;
      h.volleyOpen = on;
      h.volleyIn = on ? Math.max(0, delay(0)) : -1;
    }
  }

  /** 발사에 참여하는 용사들이 선 자리(sim)와 가슴 높이 h(마당 가림 판정의 과녁). */
  chestPoints(h: number, out: { x: number; y: number; h: number }[]): { x: number; y: number; h: number }[] {
    out.length = 0;
    for (const hero of this.heroes) {
      if (!hero.visible || hero.cleaning || this.posted(hero.cls) || this.roaming(hero)) continue;
      out.push({ x: hero.walker.x, y: hero.walker.y, h });
    }
    return out;
  }

  /** 발사에 참여하는 용사들의 직업과 선 자리(sim). */
  heroSpots(out: { cls: ClassId; wx: number; wy: number }[]): { cls: ClassId; wx: number; wy: number }[] {
    out.length = 0;
    for (const hero of this.heroes) {
      if (!hero.visible || hero.cleaning) continue;
      out.push({ cls: hero.cls, wx: hero.walker.x, wy: hero.walker.y });
    }
    return out;
  }

  /** 발사점(성직자는 지팡이 바닥, 그 외는 무기 끝)의 sim 자리(wx, wy)와 높이(m). 없으면 null. */
  weaponTip(cls: ClassId, out: { wx: number; wy: number; h: number }): boolean {
    const h = this.heroes.find((x) => x.cls === cls);
    if (!h || !h.visible || h.cleaning) return false;
    const tip = h.actor.object.getObjectByName(WEAPON_TIP);
    if (!tip) return false;
    h.actor.object.updateWorldMatrix(true, true);
    // stage.origin 기준 자리는 simToWorld(wx, wy, h) = (wx, h, -wy)
    if (h.judgment) h.judgment.origin(this.tmp);
    else tip.getWorldPosition(this.tmp).sub(this.stage.origin.position);
    out.wx = this.tmp.x;
    out.wy = -this.tmp.z;
    out.h = this.tmp.y;
    return true;
  }

  /** 마당에서 제멋대로 노는 동료인가. */
  private roaming(h: Hero): boolean {
    return h.cls !== this.mainCls && !h.cleaning && !this.gather.includes(h.cls) && !this.visiting.has(h.cls) && !this.posted(h.cls);
  }

  private charging(h: Hero): boolean {
    return !h.cleaning && this.charge > 0 && (this.posing.length > 0 ? this.posing.includes(h.cls) : h.cls === this.mainCls);
  }

  /** 공격하는 동안 무기가 지나간 자리에 빛 띠를 남긴다(활은 빼고). */
  private swingTrail(h: Hero, dt: number): void {
    if (h.swing > 0) {
      h.swing -= dt;
      if (h.judgment) return; // 지팡이를 찍을 때는 휘두르는 빛 띠 대신 바닥 문양만 남긴다.
      const tip = h.cls !== 'archer' && h.visible && (!h.motion || h.motion.slash) ? h.actor.object.getObjectByName(WEAPON_TIP) : null;
      const grip = tip && h.actor.object.getObjectByName('weaponCore');
      if (tip && grip) {
        h.actor.object.updateWorldMatrix(true, true);
        const at = this.stage.origin.position;
        h.trail.push(tip.getWorldPosition(this.tmp).sub(at), grip.getWorldPosition(this.tmp2).sub(at));
      }
    }
    h.trail.update(dt);
  }

  /** 이 프레임에는 무기 빛 띠를 그리지 않는다(코앞의 카메라를 가로질러 흑백 컷의 얼굴을 자른다). */
  hushTrails(): void { for (const h of this.heroes) h.trail.mesh.visible = h.glow.visible = false; }

  private strike(h: Hero, launched = false): void {
    if (this.ki.includes(h.cls)) { h.volleyDone = true; h.volleyIn = -1; return; }     // 맨손으로 쏘는 중이다
    h.motion?.strike(launched);
    h.judgment?.strike(launched);
    h.volleyDone = true;
    h.volleyIn = -1;
    h.swing = SWING_SECONDS;
    h.actor.play('attack');
    h.windup = 0;
  }

  /** 마당에서 정해 준 자리. 있으면 돌아다니지 않고 거기 서서 쏜다 */
  stations: ReadonlyMap<ClassId, { x: number; y: number; facing: number }> = new Map();
  /** 마당의 물건을 비켜 간 자리 */
  slide: (x: number, y: number) => { x: number; y: number } = (x, y) => ({ x, y });
  /** 놀 때 있을 자리: 정해 준 자리가 먼저다 */
  private idleSpot(cls: ClassId): { x: number; y: number; facing: number } {
    const s = this.stations.get(cls);
    return s ?? this.roam.spot(cls);
  }

  /** 다 같이 노리는 것(날아오는 용). 있으면 동료들이 저마다 선 자리에서 그쪽을 보고 쏜다. */
  prey: { x: number; y: number } | null = null;

  /** 마당 동료가 준비하는 동안 정한 방향으로 그대로 발사한다. */
  companionBearing(cls: ClassId): number {
    const post = this.stations.get(cls);
    if (post) return post.facing;
    const h = this.heroes.find(hero => hero.cls === cls)!;
    if (this.prey) return Math.atan2(this.prey.x - h.walker.x, this.prey.y - h.walker.y);
    return h.windup > 0 ? h.shotBearing : Math.atan2(h.walker.x, h.walker.y) + (Math.random() - .5) * .5;
  }

  /** 실제로 이동한 선두가 이번 프레임에 발을 디뎠으면 true. */
  update(dt: number, untilShot?: (cls: ClassId) => number): boolean {
    for (const h of this.heroes) {
      const next = untilShot && h.visible && !h.cleaning && !this.charging(h) && this.asleep === null
        ? windupProgress(h.cls, untilShot(h.cls)) : 0;
      if (next > 0 && !h.windup && h.cls !== this.mainCls && !this.posted(h.cls)) h.shotBearing = this.companionBearing(h.cls);
      // 잠을 깨거나 합동기 준비를 취소한 직후에도 한 프레임에 자세가 바뀌지 않게 한다.
      h.windup = Math.min(next, h.windup + dt / .36);
      h.actor.setWindup?.(h.windup);
      if (chargeable(h.actor)) h.actor.setCharge(this.charging(h) ? this.charge : Math.min(1, h.windup * 1.6));
    }
    const movingLead = this.walk(dt);
    const t = performance.now() / 1000;
    this.kiClock += dt;
    for (const h of this.heroes) {
      if (h.volleyIn >= 0 && !h.volleyDone) {
        h.volleyIn -= dt;
        if (h.volleyIn <= 0) { this.strike(h); h.flash = this.volleyFlash; }
      }
      const charging = this.charging(h);
      const motion = h.motion ?? h.judgment;
      if (h.visible && !charging && h.swing <= 0 && !h.windup && !this.ki.includes(h.cls) && this.leaping < 0
          && (h.loop === 'idle' || h.loop === 'walk')) h.actor.setYardMotion?.(h.walker.speed);
      if (this.ki.includes(h.cls)) {
        motion?.reset();
        const tense = this.kiPush < 1 ? .5 : 1;
        h.actor.update(dt, kiPose(this.kiPush, .022 * tense * Math.sin(this.kiClock * 47 + (h.cls === this.mainCls ? 0 : 2))));
      } else if (motion && h.visible && !h.cleaning && h.loop !== 'rest' && h.loop !== 'sweep' && !(this.asleep !== null && h.cls === this.mainCls)) {
        motion.update(h.actor, dt, charging ? this.charge : 0, h.windup);
      } else {
        motion?.reset();
        h.actor.update(dt);
      }
      this.swingTrail(h, dt);
      h.flash = Math.max(0, h.flash - dt * 4);
      const hint = h.windup ** 2;
      const g = this.glowGain;
      const s = (charging ? (this.charge * 1.35 * (1 + Math.sin(t * 18) * 0.06)) * g : hint * .54) + h.flash * 1.8;
      h.glow.visible = h.visible && s > 0.01;
      h.glow.scale.setScalar(s);
      h.glow.material.opacity = Math.min(1, (charging ? this.charge * Math.min(1, g) : hint * .64) + h.flash);
    }
    return !!movingLead?.visible && movingLead.actor.stepped === true;
  }

  /**
   * 대형 자리(세계 좌표). 선두는 받은 자리 그대로(게임이 이미 마당 안으로 가둔 발사 지점이자 카메라 초점).
   * 나머지는 울타리·집 벽 안쪽으로 가두고, 그러다 선두와 겹치면 대형의 좌우 쪽으로 비켜 세운다.
   */
  private spotOf(cls: ClassId, b: Balance): [number, number] {
    const post = this.posted(cls);
    if (post) return [post.x, post.y];
    if (cls === this.mainCls) return [this.x, this.y];
    if (this.visiting.has(cls) && !this.gather.includes(cls)) {
      // 주인공 왼쪽 조금 뒤에 선다
      const w = toWorld(-0.5, -1.3, this.x, this.y, this.bearing), c = clampToYard(w.wx, w.wy, b);
      return [c.wx, c.wy];
    }
    if (!this.gather.includes(cls)) { const s = this.idleSpot(cls); return [s.x, s.y]; }
    const { d, x } = formation(CLASS_ORDER.filter((c) => this.gather.includes(c))).get(cls)!;
    const w = toWorld(d - this.formBack, x, this.x, this.y, this.formBearing);
    let c = clampToYard(w.wx, w.wy, b);
    let dx = c.wx - this.x, dy = c.wy - this.y;
    const gap = Math.hypot(dx, dy);
    if (gap < LEADER_GAP) {
      if (gap < 1e-6) {
        // 정확히 겹치면 대형에서의 좌우 방향(발사 기준 오른쪽 벡터 × x의 부호)으로
        const side = Math.sign(x) || 1;
        dx = Math.cos(this.bearing) * side;
        dy = -Math.sin(this.bearing) * side;
      }
      const k = gap < 1e-6 ? LEADER_GAP : LEADER_GAP / gap;     // 겹쳤을 때의 방향은 이미 단위 벡터
      c = clampToYard(this.x + dx * k, this.y + dy * k, b);
    }
    return [c.wx, c.wy];
  }

  private backOff(): number {
    const spots = [...formation(CLASS_ORDER.filter((c) => this.gather.includes(c))).values()];
    for (let back = 0; back < 2; back += 0.2) {
      if (spots.every(({ d, x }) => {
        const w = toWorld(d - back, x, this.x, this.y, this.formBearing), c = clampToYard(w.wx, w.wy, this.balance);
        return Math.hypot(c.wx - w.wx, c.wy - w.wy) < 0.05;
      })) return back;
    }
    return 0;
  }

  /** 선두는 게임이 정한 자리를 따르고, 동료는 제 자리(노는 곳 또는 대형)로 걸어간다. */
  private walk(dt: number): Hero | undefined {
    const lead = this.posts || this.lounging ? undefined : this.heroes.find((h) => h.cls === this.mainCls);
    const charging = this.charge > 0;
    const moved = lead?.settled && Math.hypot(this.x - lead.walker.x, this.y - lead.walker.y) > 1e-6;
    if (lead?.settled) lead.walker.drive(this.x, this.y, this.bearing, charging || lead.windup > 0, dt);
    this.formBearing = followBearing(this.formBearing, this.bearing, charging || (lead?.walker.walking ?? false));
    this.formBack = this.backOff();
    const fit = (x: number, y: number) => { const s = this.slide(x, y); return clampToYard(s.x, s.y, this.balance); };
    for (const h of this.heroes) {
      h.awake = Math.max(0, h.awake - dt);
      if (h === lead || !h.settled || h.cleaning || this.posted(h.cls)) continue;
      const w = h.walker;
      if (this.resting && h.awake <= 0) {
        // 쉬는 시간이 되면 먼 목적지까지 걸어가지 않고 그 자리에서 멈춘다.
        w.seek(w.x, w.y, w.facing, dt, fit);
      } else if (!this.roaming(h)) {
        const [tx, ty] = this.spotOf(h.cls, this.balance);
        w.seek(tx, ty, this.bearing, dt, fit, charging ? DASH : HURRY);
      } else if ((h.awake > 0 || h.windup > 0) && Math.hypot(this.idleSpot(h.cls).x - w.x, this.idleSpot(h.cls).y - w.y) * (this.stations.has(h.cls) ? 1 : 0) < ARRIVED * 2) w.seek(w.x, w.y, h.shotBearing, dt, fit);
      else {
        const s = this.idleSpot(h.cls), post = this.stations.has(h.cls);
        w.seek(s.x, s.y, s.facing, dt, fit, post ? HURRY : STROLL);
        if (!post) this.roam.step(h.cls, Math.hypot(s.x - w.x, s.y - w.y) < ARRIVED, dt, { x: this.x, y: this.y });
      }
    }
    this.place();
    return moved ? lead : undefined;
  }

  /** 실제 휴식 동작과 초상화 표시를 맞춘다. 이동이나 공격이 끝난 뒤부터 표시한다. */
  get restingHeroes(): readonly ClassId[] {
    if (!this.resting && !this.loafing) return [];
    return this.heroes.filter(h => h.visible && h.loop === 'rest').map(h => h.cls);
  }

  get sweepingMain(): boolean {
    return this.sweepWhenIdle && this.heroes.some(h => h.cls === this.mainCls && h.loop === 'sweep');
  }

  private restingNow(h: Hero): boolean {
    if (h.awake > 0 || h.swing > 0 || h.windup > 0) return false;
    // 동료의 휴식 자세는 공격과 수입을 멈추는 타이머에만 맞춘다.
    return this.resting || (this.loafing && h.cls === this.mainCls);
  }

  /** 자리·방향·반복 동작을 지금 상태에 맞춘다. 도형 배우는 +z가 앞이라 방위에 반 바퀴를 더한다. */
  private place(): void {
    let sweepIdx = 0;
    for (const h of this.heroes) {
      const w = h.walker, post = this.posted(h.cls);
      let loop: Anim;
      if (h.cleaning) {
        const [sx, sy, sb] = SWEEP_SPOTS[sweepIdx++ % SWEEP_SPOTS.length];
        w.teleport(sx, sy, sb);
        loop = 'sweep';
      } else {
        if (post) w.teleport(post.x, post.y, h.awake > 0 ? h.shotBearing : post.facing ?? this.postBearing);
        else if (!h.settled) { const [wx, wy] = this.spotOf(h.cls, this.balance); w.teleport(wx, wy, this.roaming(h) ? this.idleSpot(h.cls).facing : this.bearing); }
        h.settled = true;
        if (this.asleep !== null && h.cls === this.mainCls) this.stage.place(this.bed.group, w.x, w.y, 0, w.facing + Math.PI);
        if (this.asleep !== null && h.cls === this.mainCls) loop = 'idle';
        else if ((this.charging(h) || h.windup > 0) && (h.cls === this.mainCls || !w.walking)) loop = 'charge';
        else if (w.walking) loop = 'walk';
        else if (this.sweepWhenIdle && h.cls === this.mainCls && h.swing <= 0) loop = 'sweep';
        else loop = this.restingNow(h) ? 'rest' : 'idle';
      }
      const inward = this.toward && h.cls !== this.mainCls && this.ki.includes(h.cls), body = h.actor.object;
      const turn = this.gather.indexOf(h.cls), drop = this.leaping >= 0 && turn >= 0 && !h.cleaning ? leapIn(turn, this.leaping) : null;
      if (drop) {
        const [wx, wy] = this.spotOf(h.cls, this.balance), gap = Math.max(.1, Math.hypot(wx - this.x, wy - this.y));
        w.teleport(wx, wy, this.bearing);
        this.stage.place(body, wx + (wx - this.x) / gap * drop.out, wy + (wy - this.y) / gap * drop.out, drop.up, this.bearing + Math.PI);
      } else this.stage.place(body, w.x, w.y, 0, (inward ? Math.atan2(this.x - w.x, this.y - w.y) : w.facing) + Math.PI);
      body.scale.y = body.scale.x * (drop ? drop.squash : 1);
      h.actor.setWalkSpeed?.(w.speed);
      if (loop !== h.loop) { h.loop = loop; h.actor.play(loop); }
    }
  }
}
