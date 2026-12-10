// 마당의 파티: 선두(주인공)가 용사가 선 자리에서 조준 방위를 보고, 나머지는 선두 왼쪽 조금 앞에 느슨한 대형으로 선다.
// 모두 stage.origin(떠다니는 원점) 아래 Stage.place로 놓인다. 들판 몬스터는 monster-view.ts.
import * as THREE from 'three';
import { clampToYard, toWorld } from '../sim/field';
import { CLASS_ORDER } from '../sim/types';
import type { Balance, ClassId } from '../sim/types';
import { WEAPON_TIP, createActor, type Actor, type Anim } from './assets';
import type { ChargeableActor } from './primitive-actors';
import type { Stage } from './scene';
import { glowTexture } from './toon';

/**
 * 대형: 선두 기준 발사 좌표(d 앞, x 오른쪽). 숄더뷰는 선두를 화면 왼쪽 아래에 두므로(yard-frame.ts)
 * 동료 셋은(직업 순서대로) 선두 왼쪽으로 차례로 조금씩 앞에(멀수록 화면이 넓다) 서서 모두 화면에 들고 조준선을 가리지 않는다.
 */
const FORMATION: readonly (readonly [number, number])[] = [[0.4, -1.0], [1.2, -1.75], [2.0, -2.4]];
/** 정리 중인 직업이 빗자루질하는 자리(세계 좌표, 북쪽을 향한 집 현관 양옆)와 바라보는 방위. */
const SWEEP_SPOTS: [number, number, number][] = [
  [-3.3, 5.3, 4.2], [3.4, 5.1, 2.0], [-4.6, 3.9, 4.9], [4.7, 3.6, 1.3],
];
/** 대형이 울타리·집 벽에서 떨어지는 여유(m). */
const FENCE_GAP = 0.7;
/** 동료가 선두와 이만큼(m)보다 가까우면 비켜 선다. */
const LEADER_GAP = 0.9;

/** 파티 한 명(연출이 읽는다): 보이고(visible) 정리 중이 아니면(!cleaning) 차지·발사에 참여한다. */
export interface PartyMember { readonly cls: ClassId; readonly actor: Actor; readonly visible: boolean; readonly cleaning: boolean; }

interface Hero {
  cls: ClassId; actor: Actor; glow: THREE.Sprite; flash: number; cleaning: boolean; visible: boolean; loop: Anim;
  /** 발사 박자의 차례 공격: 남은 초(음수면 예약 없음), 이번 박자에 이미 휘둘렀나, 박자가 열려 있나(sim 발사를 아직 안 받음) */
  volleyIn: number; volleyDone: boolean; volleyOpen: boolean;
}

const chargeable = (a: Actor): a is ChargeableActor => typeof (a as Partial<ChargeableActor>).setCharge === 'function';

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
  private moving = false;
  /** 플레이어가 가만히 있어 다 같이 노는 중 */
  private resting = false;
  /** 무기 끝 차지 빛의 세기 배율(연출 단계: 처음엔 은은하게) */
  private glowGain = 1;
  /** 습격에서 동료가 서는 자리(없으면 대형) */
  private posts: ReadonlyMap<ClassId, { x: number; y: number }> | null = null;
  private postBearing = 0;
  private readonly tmp = new THREE.Vector3();

  constructor(stage: Stage, balance: Balance) {
    this.stage = stage;
    // 울타리·집 벽에 몸이 박히지 않게 반 걸음씩 안쪽으로 가둔다
    this.balance = { ...balance, yardRadius: balance.yardRadius - FENCE_GAP, houseRadius: balance.houseRadius + FENCE_GAP };
    this.y = balance.yardRadius - 2.5;
    for (const cls of CLASS_ORDER) {
      const actor = createActor(cls);
      actor.object.visible = false;
      stage.origin.add(actor.object);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: new THREE.Color(balance.spectacle.colors[cls]), blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false, fog: false,
      }));
      glow.visible = false;
      (actor.object.getObjectByName(WEAPON_TIP) ?? actor.object).add(glow);
      actor.play('idle');
      this.heroes.push({ cls, actor, glow, flash: 0, cleaning: false, visible: false, loop: 'idle', volleyIn: -1, volleyDone: false, volleyOpen: false });
    }
    this.place();
  }

  /** unlocked: 해금된 직업 전부, cleaning: 그중 정리 중인 직업(집 현관 옆에서 빗자루질). */
  sync(unlocked: ClassId[], cleaning: ClassId[]): void {
    for (const h of this.heroes) {
      h.visible = unlocked.includes(h.cls);
      h.actor.object.visible = h.visible;
      h.cleaning = h.visible && cleaning.includes(h.cls);
    }
    this.place();
  }

  /** 선두에 서서 차지하고 쏘는 주인공. */
  get main(): ClassId { return this.mainCls; }

  setMain(cls: ClassId): void {
    if (cls === this.mainCls) return;
    this.mainCls = cls;
    this.setCharge(this.charge, this.posing);
  }

  /** 선두가 (wx, wy)에 서서 bearing을 본다. moving이면 걷는다. 나머지는 대형을 이뤄 따라온다. */
  setPose(wx: number, wy: number, bearing: number, moving: boolean): void {
    this.x = wx;
    this.y = wy;
    this.bearing = bearing;
    this.moving = moving;
    this.place();
  }

  /** 습격: 동료를 저마다의 자리에 세워 bearing을 보게 한다. null이면 대형으로 돌아온다. */
  setPosts(posts: ReadonlyMap<ClassId, { x: number; y: number }> | null, bearing = 0): void {
    this.posts = posts;
    this.postBearing = bearing;
    this.place();
  }

  /** 마당 밖 자기 자리에 나가 있는 동료인가. */
  private posted(cls: ClassId): { x: number; y: number } | null {
    return cls === this.mainCls ? null : this.posts?.get(cls) ?? null;
  }

  /** 노는 중이면 저마다 놀이 자세를 잡는다(정리 중인 직업은 하던 빗자루질). */
  setResting(on: boolean): void {
    if (on === this.resting) return;
    this.resting = on;
    this.place();
  }

  /** 차지 비율 0..1. 주인공이(members가 있으면 그들이) 자세를 잡고 무기 끝에 빛이 모인다. */
  setCharge(ratio: number, members: readonly ClassId[] = []): void {
    this.posing = members;
    this.charge = Math.min(1, Math.max(0, ratio));
    // 새 차지: 지난 박자의 '이미 휘두름'이 남지 않게
    if (this.charge > 0) for (const h of this.heroes) { if (h.volleyIn < 0) { h.volleyDone = false; h.volleyOpen = false; } }
    for (const h of this.heroes) if (chargeable(h.actor)) h.actor.setCharge(this.charging(h) ? this.charge : 0);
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

  /** 모든 용사 몸에 카메라 층 layer를 더 켠다(발사 컷인 카메라가 그 층만 본다). */
  enableLayer(layer: number): void {
    for (const h of this.heroes) h.actor.object.traverse((o) => o.layers.enable(layer));
  }

  /**
   * 그 직업의 기술이 나갔다(sim 발사 이벤트): 무기 끝 번쩍임. 발사 박자의 차례 공격이 아직이면 지금 휘두르고,
   * 이미 휘둘렀으면 번쩍임만. 박자가 없으면(확인용 장면) 그냥 공격 동작.
   */
  fire(cls: ClassId | 'union', members: readonly ClassId[] = []): void {
    // 합동기: 참여자(members) 모두가 한꺼번에 휘두른다
    if (cls === 'union') { for (const h of this.heroes) if (h.visible && !h.cleaning && members.includes(h.cls)) { h.flash = 1; this.strike(h); } return; }
    const h = this.heroes.find((x) => x.cls === cls);
    if (!h || h.cleaning) return;
    h.flash = 1;
    // 박자 안에서 이미 휘둘렀으면 번쩍임만(그리고 박자를 닫는다). 박자 밖이면 늘 공격 동작.
    const swung = h.volleyOpen && h.volleyDone;
    h.volleyOpen = false;
    if (swung) return;
    this.strike(h);
  }

  /**
   * 발사 박자: 주인공이 delay(0)초 뒤에 공격 동작을 한다(실제 시간).
   * sim 발사가 먼저 오면 그때 휘두른다(fire). 한 박자에 한 번씩.
   */
  volley(delay: (index: number) => number): void {
    for (const h of this.heroes) {
      const on = h.visible && !h.cleaning && h.cls === this.mainCls;
      h.volleyDone = false;
      h.volleyOpen = on;
      h.volleyIn = on ? Math.max(0, delay(0)) : -1;
    }
  }

  /** 발사에 참여하는 용사들이 선 자리(sim)와 가슴 높이 h(마당 가림 판정의 과녁). */
  chestPoints(h: number, out: { x: number; y: number; h: number }[]): { x: number; y: number; h: number }[] {
    out.length = 0;
    for (const hero of this.heroes) {
      if (!hero.visible || hero.cleaning || this.posted(hero.cls)) continue;
      const [wx, wy] = this.spotOf(hero.cls, this.balance);
      out.push({ x: wx, y: wy, h });
    }
    return out;
  }

  /** 발사에 참여하는 용사들의 직업과 선 자리(sim). */
  heroSpots(out: { cls: ClassId; wx: number; wy: number }[]): { cls: ClassId; wx: number; wy: number }[] {
    out.length = 0;
    for (const hero of this.heroes) {
      if (!hero.visible || hero.cleaning) continue;
      const [wx, wy] = this.spotOf(hero.cls, this.balance);
      out.push({ cls: hero.cls, wx, wy });
    }
    return out;
  }

  /** 무기 끝의 sim 자리(wx, wy)와 높이(m). 없으면 null. */
  weaponTip(cls: ClassId, out: { wx: number; wy: number; h: number }): boolean {
    const h = this.heroes.find((x) => x.cls === cls);
    if (!h || !h.visible || h.cleaning) return false;
    const tip = h.actor.object.getObjectByName(WEAPON_TIP);
    if (!tip) return false;
    h.actor.object.updateWorldMatrix(true, true);
    // stage.origin 기준 자리는 simToWorld(wx, wy, h) = (wx, h, -wy)
    tip.getWorldPosition(this.tmp).sub(this.stage.origin.position);
    out.wx = this.tmp.x;
    out.wy = -this.tmp.z;
    out.h = this.tmp.y;
    return true;
  }

  private charging(h: Hero): boolean {
    return !h.cleaning && this.charge > 0 && (this.posing.length > 0 ? this.posing.includes(h.cls) : h.cls === this.mainCls);
  }

  private strike(h: Hero): void {
    h.volleyDone = true;
    h.volleyIn = -1;
    h.actor.play('attack');
  }

  update(dt: number): void {
    const t = performance.now() / 1000;
    for (const h of this.heroes) {
      if (h.volleyIn >= 0 && !h.volleyDone) {
        h.volleyIn -= dt;
        if (h.volleyIn <= 0) { this.strike(h); h.flash = Math.max(h.flash, 0.8); }
      }
      h.actor.update(dt);
      h.flash = Math.max(0, h.flash - dt * 4);
      const charging = this.charging(h);
      const g = this.glowGain;
      const s = (charging ? (0.25 + this.charge * 1.1 * (1 + Math.sin(t * 18) * 0.06)) * g : 0) + h.flash * 1.8;
      h.glow.visible = h.visible && s > 0.01;
      h.glow.scale.setScalar(s);
      h.glow.material.opacity = Math.min(1, (charging ? (0.35 + this.charge * 0.65) * Math.min(1, g) : 0) + h.flash);
    }
  }

  /**
   * 대형 자리(세계 좌표). 선두는 받은 자리 그대로(게임이 이미 마당 안으로 가둔 발사 지점이자 카메라 초점).
   * 나머지는 울타리·집 벽 안쪽으로 가두고, 그러다 선두와 겹치면 대형의 좌우 쪽으로 비켜 세운다.
   */
  private spotOf(cls: ClassId, b: Balance): [number, number] {
    if (cls === this.mainCls) return [this.x, this.y];
    const post = this.posted(cls);
    if (post) return [post.x, post.y];
    const [d, x] = FORMATION[CLASS_ORDER.filter((c) => c !== this.mainCls).indexOf(cls)];
    const w = toWorld(d, x, this.x, this.y, this.bearing);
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

  /** 자리·방향·반복 동작을 지금 상태에 맞춘다. 도형 배우는 +z가 앞이라 방위에 반 바퀴를 더한다. */
  private place(): void {
    const b = this.balance;
    let sweepIdx = 0;
    for (const h of this.heroes) {
      let loop: Anim;
      if (h.cleaning) {
        const [sx, sy, sb] = SWEEP_SPOTS[sweepIdx++ % SWEEP_SPOTS.length];
        this.stage.place(h.actor.object, sx, sy, 0, sb + Math.PI);
        loop = 'sweep';
      } else {
        const [wx, wy] = this.spotOf(h.cls, b);
        this.stage.place(h.actor.object, wx, wy, 0, (this.posted(h.cls) ? this.postBearing : this.bearing) + Math.PI);
        loop = this.charging(h) ? 'charge' : this.moving && !this.posted(h.cls) ? 'walk' : this.resting ? 'rest' : 'idle';
      }
      if (loop !== h.loop) { h.loop = loop; h.actor.play(loop); }
    }
  }
}
