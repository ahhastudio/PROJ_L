// 마당의 파티: 선두(검사)가 용사가 선 자리에서 조준 방위를 보고, 나머지는 그 뒤·옆에 느슨한 대형으로 선다.
// 모두 stage.origin(떠다니는 원점) 아래 Stage.place로 놓인다. 들판 몬스터는 monster-view.ts.
import * as THREE from 'three';
import { clampToYard, toWorld } from '../sim/field';
import { CLASS_ORDER } from '../sim/types';
import type { Balance, ClassId } from '../sim/types';
import { WEAPON_TIP, createActor, type Actor, type Anim } from './assets';
import type { Stage } from './scene';
import { glowTexture } from './toon';

/** 대형: 선두 기준 발사 좌표(d 앞, x 오른쪽). 숄더뷰 카메라가 오른쪽 어깨 뒤에 있어 대부분 왼쪽 뒤로 비스듬히 선다. */
const FORMATION: Record<ClassId, [number, number]> = {
  sword: [0, 0], archer: [-0.3, -1.8], mage: [-0.9, -3.3], priest: [-0.5, 3.0],
};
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

interface Hero { cls: ClassId; actor: Actor; glow: THREE.Sprite; flash: number; cleaning: boolean; visible: boolean; loop: Anim; }

export class Party {
  private readonly stage: Stage;
  private readonly balance: Balance;
  private readonly heroes: Hero[] = [];
  private charge = 0;
  private x = 0;
  private y: number;
  private bearing = 0;
  private moving = false;
  /** 무기 끝 차지 빛의 세기 배율(연출 단계: 처음엔 은은하게) */
  private glowGain = 1;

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
      this.heroes.push({ cls, actor, glow, flash: 0, cleaning: false, visible: false, loop: 'idle' });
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

  /** 선두가 (wx, wy)에 서서 bearing을 본다. moving이면 걷는다. 나머지는 대형을 이뤄 따라온다. */
  setPose(wx: number, wy: number, bearing: number, moving: boolean): void {
    this.x = wx;
    this.y = wy;
    this.bearing = bearing;
    this.moving = moving;
    this.place();
  }

  /** 차지 비율 0..1. 발사에 참여하는 용사 모두가 자세를 잡고 무기 끝에 빛이 모인다. */
  setCharge(ratio: number): void {
    this.charge = Math.min(1, Math.max(0, ratio));
    this.place();
  }

  /** 직업 순서(CLASS_ORDER)대로 파티 전원. */
  get members(): readonly PartyMember[] { return this.heroes; }

  /** 무기 끝 차지 빛 세기 배율. */
  setGlowGain(g: number): void {
    this.glowGain = Math.max(0, g);
  }

  /** 만충 순간: 차지 중인 용사들의 무기 끝이 한 번 번쩍인다. */
  pulse(): void {
    for (const h of this.heroes) if (h.visible && !h.cleaning) h.flash = Math.max(h.flash, 0.8);
  }

  /** 모든 용사 몸에 카메라 층 layer를 더 켠다(발사 컷인 카메라가 그 층만 본다). */
  enableLayer(layer: number): void {
    for (const h of this.heroes) h.actor.object.traverse((o) => o.layers.enable(layer));
  }

  /** 그 직업의 공격 동작(빠르게 끊어 치기)과 무기 끝 번쩍임. */
  fire(cls: ClassId): void {
    const h = this.heroes.find((x) => x.cls === cls);
    if (!h || h.cleaning) return;
    h.actor.play('attack');
    h.flash = 1;
  }

  update(dt: number): void {
    const t = performance.now() / 1000;
    for (const h of this.heroes) {
      h.actor.update(dt);
      h.flash = Math.max(0, h.flash - dt * 4);
      const charging = !h.cleaning && this.charge > 0;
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
    if (cls === 'sword') return [this.x, this.y];
    const [d, x] = FORMATION[cls];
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
        this.stage.place(h.actor.object, wx, wy, 0, this.bearing + Math.PI);
        loop = this.charge > 0 ? 'charge' : this.moving ? 'walk' : 'idle';
      }
      if (loop !== h.loop) { h.loop = loop; h.actor.play(loop); }
    }
  }
}
