import { MathUtils } from 'three';
import type { Actor } from '../render/assets';
import { STRIKE_AT } from '../render/hero-pose';
import { clip, type Clip } from './clip';
import { BowCostume, bowMotion } from './bow';
import { DrawCostume, swordMotion } from './draw';
import { mix } from './pose';

// 충전 자세에서 실제 공격 궤적에 합류하는 시각. 3인 마무리와 4분할에서 같은 동작을 쓴다.
export function releaseSeconds(c: Clip, start: number, t: number) {
  const k = MathUtils.smoothstep(t, -STRIKE_AT, c.cls === 'sword' ? -.1 : -.035);
  return MathUtils.lerp(start, c.strike + t, k);
}

// 미리보기의 시간축에 실제 걸음, 입력, 동료의 발사 예고를 대응시킨다.
// 준비가 끝난 자동공격은 발사부터, 수동 공격은 발사 직전 동작부터 시작한다.
export class FieldMotion {
  private readonly full: Clip;
  private readonly auto: Clip;
  private readonly tap: Clip;
  private readonly sword?: DrawCostume;
  private readonly bow?: BowCostume;
  private release?: Clip;
  private t = Infinity;
  private charge = 0;
  private start = 0;
  private heldLastFrame = false;
  private struck = false;
  private bowApplied = false;

  constructor(cls: 'sword' | 'archer', actor: Actor) {
    this.full = clip(cls,'full');
    this.auto = clip(cls,'auto');
    this.tap = clip(cls,'tap');
    if (cls === 'sword') {
      this.sword = new DrawCostume(actor.object);
      actor.sheath = this.sword.dock;
    } else this.bow = new BowCostume(actor.object);
  }

  get slash() { return !!this.sword && this.t >= -.066 && this.t <= .102; }

  strike(launched: boolean) {
    this.t = launched ? 0 : -STRIKE_AT;
    this.struck = false;
    this.release = launched ? this.auto : this.charge < .04 ? this.tap : this.full;
    this.start = this.chargeTime(this.charge);
  }

  private chargeTime(ratio: number) {
    return this.full.lead + ratio * (this.full.start - this.full.lead);
  }

  private restore() {
    if (this.bowApplied) this.bow!.restore();
    this.bowApplied = false;
  }

  reset() {
    this.restore();
    this.release = undefined;
    this.t = Infinity;
    this.charge = 0;
    this.heldLastFrame = false;
  }

  update(actor: Actor, dt: number, ratio: number, windup: number) {
    this.restore();
    // 풀차지 입력을 놓고 발사 박자가 열리기 전의 한 프레임도 준비 자세를 유지한다.
    const charge = ratio || (this.heldLastFrame && !windup ? this.charge : 0);
    this.heldLastFrame = ratio > 0;
    this.charge = charge;
    const prep = windup > 0 ? this.auto : this.full;
    const ready = windup > 0 ? prep.lead + windup * (prep.strike - prep.lead) : this.chargeTime(charge);
    if (this.release) {
      // 프레임이 길어도 검날과 화살이 정면을 향하는 순간을 한 번 그린다.
      this.t = this.struck ? this.t + dt : Math.min(0,this.t + dt);
      this.struck = this.t >= 0;
      if (this.t >= .84) this.release = undefined;
    }
    const c = this.release ?? prep;
    let seconds = this.release ? c.strike + this.t : ready;
    if (this.release === this.full && this.t < 0) {
      seconds = releaseSeconds(c, this.start, this.t);
    }
    const walk = actor.walkSample?.(dt);
    // 연사 중에는 팔을 끝까지 내리지 않고 다음 준비 자세로 이어 간다.
    const k = this.release && (windup || charge)
      ? MathUtils.smoothstep(this.t,this.sword ? .425 : .14,this.sword ? .55 : .4) : 0;
    if (this.sword) {
      const f = swordMotion(c,seconds,null,walk);
      if (k) {
        const next = swordMotion(prep,ready,null,walk);
        f.pose = mix(f.pose,next.pose,k);
        f.held = MathUtils.lerp(f.held,next.held,k);
        f.carry = MathUtils.lerp(f.carry,next.carry,k);
      }
      actor.update(dt,f.pose);
      actor.object.updateWorldMatrix(true,true);
      this.sword.update(seconds-c.strike,f.held,f.carry);
    } else {
      const f = bowMotion(c,seconds,null,walk);
      if (k) {
        const next = bowMotion(prep,ready,null,walk);
        f.pose = mix(f.pose,next.pose,k);
        f.head = MathUtils.lerp(f.head,next.head,k);
        f.contact = MathUtils.lerp(f.contact,next.contact,k);
        f.arrow = k > .5 && next.arrow;
      }
      actor.update(dt,f.pose);
      actor.object.updateWorldMatrix(true,true);
      this.bow!.update(f);
      this.bowApplied = true;
    }
  }
}
