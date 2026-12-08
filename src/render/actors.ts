// 마당의 파티와 길 위의 몬스터 배우. 모두 stage.origin(떠다니는 원점) 아래 (x, 0, -d)에 놓인다.
import * as THREE from 'three';
import { CLASS_ORDER } from '../sim/types';
import type { ClassId, Monster, SimEvent } from '../sim/types';
import { ANIM_SECONDS, WEAPON_TIP, createActor, type Actor } from './assets';
import type { MonsterLookup } from './effects';
import type { Stage } from './scene';
import { glowTexture } from './toon';
import type { World } from './world';

// ── 파티 ──────────────────────────────────────────────────────────

/** 마당 자리(x, d). 검사가 맨 앞(카메라 숄더뷰의 주인공), 나머지는 왼쪽 뒤로 비스듬히. */
const HERO_SPOTS: Record<ClassId, [number, number]> = {
  sword: [-0.35, 0.8], archer: [-2.1, -0.1], mage: [-3.6, -0.6], priest: [2.7, -0.5],
};
/** 정리 중인 직업이 빗자루질하는 자리(집 옆). */
const SWEEP_SPOTS: [number, number][] = [[-8.6, 6.5], [-10.2, 4.6], [-7.2, 4.2], [-9.4, 8.2]];
const CHARGE_GLOW: Record<ClassId, number> = { sword: 0x9ad8ff, archer: 0xc8ff7a, mage: 0xff8a3a, priest: 0xffe27a };

interface Hero { cls: ClassId; actor: Actor; glow: THREE.Sprite; flash: number; cleaning: boolean; visible: boolean; }

export class Party {
  private readonly heroes: Hero[] = [];
  private charge = 0;

  constructor(stage: Stage) {
    for (const cls of CLASS_ORDER) {
      const actor = createActor(cls);
      actor.object.rotation.y = Math.PI;          // 길(-z) 쪽을 본다
      actor.object.visible = false;
      stage.origin.add(actor.object);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: CHARGE_GLOW[cls], blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false, fog: false,
      }));
      glow.visible = false;
      (actor.object.getObjectByName(WEAPON_TIP) ?? actor.object).add(glow);
      actor.play('idle');
      this.heroes.push({ cls, actor, glow, flash: 0, cleaning: false, visible: false });
    }
  }

  /** unlocked: 해금된 직업 전부, cleaning: 그중 정리 중인 직업(집 옆에서 빗자루질). */
  sync(unlocked: ClassId[], cleaning: ClassId[]): void {
    let sweepIdx = 0;
    for (const h of this.heroes) {
      h.visible = unlocked.includes(h.cls);
      h.actor.object.visible = h.visible;
      const wasCleaning = h.cleaning;
      h.cleaning = h.visible && cleaning.includes(h.cls);
      const [x, d] = h.cleaning ? SWEEP_SPOTS[sweepIdx++ % SWEEP_SPOTS.length] : HERO_SPOTS[h.cls];
      h.actor.object.position.set(x, 0, -d);
      h.actor.object.rotation.y = h.cleaning ? Math.PI * 0.75 : Math.PI;
      if (h.cleaning) h.actor.play('sweep');
      else if (wasCleaning) h.actor.play(this.charge > 0 ? 'charge' : 'idle');
    }
  }

  /** 차지 비율 0..1. 발사에 참여하는 용사 모두가 자세를 잡고 무기 끝에 빛이 모인다. */
  setCharge(ratio: number): void {
    const r = Math.min(1, Math.max(0, ratio));
    if ((r > 0) !== (this.charge > 0)) {
      for (const h of this.heroes) if (!h.cleaning) h.actor.play(r > 0 ? 'charge' : 'idle');
    }
    this.charge = r;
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
      const s = (charging ? 0.25 + this.charge * 1.1 * (1 + Math.sin(t * 18) * 0.06) : 0) + h.flash * 1.8;
      h.glow.visible = h.visible && s > 0.01;
      h.glow.scale.setScalar(s);
      h.glow.material.opacity = Math.min(1, (charging ? 0.35 + this.charge * 0.65 : 0) + h.flash);
    }
  }
}

// ── 몬스터 ────────────────────────────────────────────────────────

const VIEW_BEHIND = 20;
const VIEW_AHEAD = 250;
/** 동시에 쓰러지는 배우 상한. 넘치면 가장 오래된 것을 바로 거둔다(빨리 감기 때 한 프레임 처치가 몰려도). */
const MAX_DYING = 32;
const NO_ACTOR = 'barrier';

interface Dying { actor: Actor; kind: string; t: number; }

export class MonsterView implements MonsterLookup {
  private readonly stage: Stage;
  private readonly world: World | null;
  private monsters: Monster[] = [];
  private readonly pools = new Map<string, Actor[]>();
  private readonly active = new Map<number, { actor: Actor; kind: string; lastD: number }>();
  private readonly dying: Dying[] = [];
  private readonly byId = new Map<number, Monster>();

  /** world를 주면 결계(배우 없음)가 맞을 때 번쩍이고 깨지면 사라진다. */
  constructor(stage: Stage, world?: World) {
    this.stage = stage;
    this.world = world ?? null;
  }

  setMonsters(monsters: Monster[]): void {
    for (const [id, a] of this.active) { this.release(a.kind, a.actor); this.active.delete(id); }
    this.monsters = monsters;
    this.byId.clear();
    for (const m of monsters) this.byId.set(m.id, m);
    const barrier = monsters.find((m) => m.type === NO_ACTOR);
    this.world?.setBarrierVisible(barrier ? barrier.alive : true);
  }

  /** 이번 판 몬스터를 id로 찾는다(Effects가 이펙트 자리를 정할 때 쓴다). */
  monster(id: number): Monster | undefined {
    return this.byId.get(id);
  }

  onEvent(e: SimEvent): void {
    if (e.type !== 'hit' && e.type !== 'kill') return;
    const m = this.byId.get(e.monsterId);
    if (!m) return;
    if (m.type === NO_ACTOR) {
      if (e.type === 'hit') this.world?.flashBarrier();
      else this.world?.setBarrierVisible(false);
      return;
    }
    const a = this.active.get(m.id);
    if (!a) return;
    if (e.type === 'hit') { a.actor.play('hit'); return; }
    this.active.delete(m.id);
    if (this.dying.length >= MAX_DYING) {
      const old = this.dying.shift()!;
      this.release(old.kind, old.actor);
    }
    a.actor.play('death');
    this.dying.push({ actor: a.actor, kind: a.kind, t: 0 });
  }

  update(focusD: number, dt: number): void {
    const lo = focusD - VIEW_BEHIND, hi = focusD + VIEW_AHEAD;
    for (const [id, a] of this.active) {
      const m = this.byId.get(id)!;
      if (!m.alive || m.d < lo || m.d > hi) { this.release(a.kind, a.actor); this.active.delete(id); }
    }
    for (const m of this.monsters) {
      if (!m.alive || m.d < lo || m.d > hi || m.type === NO_ACTOR) continue;
      let a = this.active.get(m.id);
      if (!a) {
        a = { actor: this.acquire(m.type), kind: m.type, lastD: m.d };
        this.active.set(m.id, a);
      }
      // 습격 때처럼 자리가 바뀌면 걷고, 멈추면 선다
      const moving = Math.abs(m.d - a.lastD) > 1e-4;
      a.actor.play(moving ? 'walk' : 'idle');
      a.lastD = m.d;
      a.actor.object.position.set(m.x, 0, -m.d);
      a.actor.update(dt);
    }
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const dd = this.dying[i];
      dd.t += dt;
      dd.actor.update(dt);
      if (dd.t >= ANIM_SECONDS.death) {
        this.release(dd.kind, dd.actor);
        this.dying.splice(i, 1);
      }
    }
  }

  private acquire(kind: string): Actor {
    const pool = this.pools.get(kind);
    const actor = pool?.pop() ?? createActor(kind);
    if (!actor.object.parent) this.stage.origin.add(actor.object);
    actor.object.visible = true;
    actor.play('idle');
    return actor;
  }

  private release(kind: string, actor: Actor): void {
    actor.object.visible = false;
    let pool = this.pools.get(kind);
    if (!pool) { pool = []; this.pools.set(kind, pool); }
    pool.push(actor);
  }
}
