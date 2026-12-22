// 들판 몬스터 배우. 초점 둘레의 들판 무리(시드로 칸마다 정해짐)와 남은 이벤트 대상을 보여 주고,
// 판 중에는 발사선 몬스터(RunSim 목록)의 체력·생사를 key로 덮어쓴다. 같은 몬스터는 판 전후로 같은 배우다.
//
// 처치: 보통 몬스터는 눌렸다 공중으로 튀고, 이벤트 대상·마왕은 쓰러지는 동작을 보인다.
// 표시 한도: 초점에서 가까운 순으로 개별 동작 DETAIL_MAX마리, 그 밖은 같은 모델을 종류별로 묶어 그린다.
// 기술을 빨리 따라가도 프레임 일이 묶이도록:
//  - 들판은 칸 단위로 캐시한다. 초점의 칸이 바뀔 때만 새로 들어온 칸을 만들고 멀어진 칸을 버린다.
//  - 가까운 순 고르기는 초점이 SELECT_STEP 넘게 움직였거나 처치가 있었을 때만(아니면 SELECT_PERIOD마다) 다시 한다.
//  - 새 배우 만들기는 프레임당 CREATE_PER_FRAME개까지(풀 재사용은 제한 없음). 못 만든 몬스터는 그동안 무리와 함께 그린다.
// 모든 자리는 Stage.place / simToWorld로 놓는다(sim 세계 좌표).
import * as THREE from 'three';
import type { Population } from '../sim/population';
import { populationCell, cellMonsters, landmarkMonster, normBearing, peacefulAt } from '../sim/field';
import type { GameData, Monster, SimEvent } from '../sim/types';
import { ANIM_SECONDS, actorColor, createActor, type Actor } from './assets';
import { fieldBossKind } from './field-bosses';
import { CrowdFrustum, monsterModel } from './monster-model';
import type { MonsterLookup, StandSpot } from './effects';
import { cellLoadRange } from './field-cells';
import { simToWorld, type Stage } from './scene';
import type { World } from './world';
import type { Visitor } from '../sim/yard-visitors';
import { VisitorEmotes } from './visitor-emotes';

const DETAIL_MAX = 30;
const FIELD_RANGE = 400;
/** 이벤트 대상·마왕은 이 거리 안이면 개수 한도와 상관없이 늘 상세 배우로 보인다. */
const SPECIAL_RANGE = 3000;
const SELECT_STEP = 4;
const SELECT_PERIOD = 0.5;
/** 빠르게 날며 무더기로 잡을 때도 다시 고르기는 이 간격(초)까지만. */
const SELECT_GAP = 0.1;
/** 그림자를 지는 들판 몬스터는 가까운 이만큼만(그림자는 배우를 한 번씩 더 그린다). */
const SHADOW_ACTORS = 30;
const CREATE_PER_FRAME = 12;
/** 동시에 쓰러지는 배우 상한. 넘치면 가장 오래된 것을 바로 거둔다(빨리 감기 때 한 프레임 처치가 몰려도). */
const MAX_DYING = 32;
const NO_ACTOR: ReadonlySet<string> = new Set(['barrier', 'humanCastle', 'worldTree', 'dwarfHall', 'dragon', 'giantBones']);
const WARD_TYPES: ReadonlySet<string> = new Set(['gatekeeper', 'barrier']);
const UP = new THREE.Vector3(0, 1, 0);
/** 도형 배우의 앞(+z): 걸음마다 좌우로 기우는 축 */
const FORWARD = new THREE.Vector3(0, 0, 1);
/** 먼 무리 걸음걸이: 멈춘 뒤에도 잠깐 걷는 모습을 잇고, 이 간격마다 걷기 시작한 몬스터를 살핀다 */
const WALK_LINGER = 0.5, CROWD_LOOK = 0.25;
/** 걸음 빠르기(rad/s), 뛰는 높이(m), 좌우 기울기(rad) */
const WALK_STEP = 9, WALK_HOP = 0.07, WALK_SWAY = 0.09;
/** 몬스터마다 발을 다르게 맞춘다 */
function strideOf(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return (h & 1023) / 1023 * Math.PI * 2;
}
const LANDMARK_PREFIX = 'landmark:';
/** 중간보스는 소굴(바위 무더기) 입구 앞, 집 쪽으로 이만큼 나와 선다. 보물상자는 받침돌 위. */
const MINIBOSS_STAND = 7;
const CHEST_STAND_HEIGHT = 0.64;

interface Rec {
  key: string;
  type: string;
  /** 들판·이벤트 대상 몬스터(setField). 판에만 있는 몬스터(결계·마왕·습격 등)는 null. */
  field: Monster | null;
  visitor?: Visitor;
  special: boolean;
  actor: Actor | null;
  lastWx: number;
  lastWy: number;
  dist: number;
  want: boolean;
  shadow: boolean;
  struckAt?: number;
  impulseYaw?: number;
  /** 묶어 그리는 먼 몬스터가 마지막으로 움직인 때와 걷던 방향(걸음걸이 흔들림용) */
  walkUntil?: number;
  walkYaw?: number;
}

// 타격 종류마다 몸이 먼저 쏠리는 방향과 최고점, 회전량이 다르다.
const THROW = {
  sword:  { range: 5.7, apex: 2.45, roll: 2.3, turns: .86, spread: .55 },
  archer: { range: 7.6, apex: 1.58, roll: .66, turns: .68, spread: .09 },
  mage:   { range: 4.8, apex: 3.85, roll: 2.9, turns: 1.14, spread: .18 },
  priest: { range: 2.6, apex: 4.18, roll: .76, turns: .46, spread: .2 },
  union:  { range: 7.8, apex: 3.55, roll: 2.6, turns: 1.2, spread: .38 },
};
const POP_SECONDS = 0.68;
const SCATTER_AT = 0.51;
interface Dying {
  actor: Actor; kind: string; t: number; pop: boolean; yaw: number; side: number;
  x: number; z: number; pivot: number; scattered: boolean;
  impulseYaw: number; power: typeof THROW[keyof typeof THROW];
}

export class MonsterView implements MonsterLookup {
  /** 공중에서 몸이 흩어지는 자리. */
  onDefeat?: (wx: number, wy: number, height: number) => void;
  onScatter?: (wx: number, wy: number, height: number, color: number) => void;
  private readonly stage: Stage;
  private readonly data: GameData;
  private readonly world: World | null;
  private seed: number | null = null;
  private worldPopulation?: Population;
  get population(): Population | undefined { return this.worldPopulation; }
  set population(value: Population | undefined) {
    this.worldPopulation = value;
    this.seed = null;
    this.revision = -1;
  }
  private revision = -1;
  /** 칸 캐시: "cx,cy" → 그 칸 무리의 기록. */
  private readonly cells = new Map<string, Rec[]>();
  private cellX = Number.NaN;
  private cellY = Number.NaN;
  /** key → 기록(칸·이벤트 대상·판 전용 모두). */
  private readonly records = new Map<string, Rec>();
  private specials: Rec[] = [];
  private visitors: Rec[] = [];
  private visitorSource: readonly Visitor[] = [];
  private readonly emotes: VisitorEmotes;
  private doneKey: string | null = null;
  private readonly runOnly = new Set<Rec>();
  /** 판 덮어쓰기: key → 이번 판 몬스터, 이벤트의 monsterId → key. */
  private readonly run = new Map<string, Monster>();
  private readonly idToKey = new Map<number, string>();
  private candidates: Rec[] = [];
  private candidatesDirty = true;
  private wanted: Rec[] = [];
  private crowdRecs: Rec[] = [];
  /** 묶어 그리는 무리에 마당 손님이 있다(걸어오거나 달아나므로 매 프레임 다시 쓴다). */
  private crowdMoves = false;
  private readonly withActor = new Set<Rec>();
  private readonly pools = new Map<string, Actor[]>();
  private readonly dying: Dying[] = [];
  private readonly mobs = new Map<string, THREE.InstancedMesh>();
  private readonly frustum = new CrowdFrustum();
  private selectDirty = true;
  /** 처치가 있었다(곧 다시 고른다) */
  private killed = false;
  private crowdDirty = true;
  /** 묶어 그리는 먼 무리 중 걷는 몬스터가 있다(매 프레임 다시 쓴다) */
  private crowdWalking = false;
  /** 먼 무리를 마지막으로 다시 쓴 뒤 지난 시간: 걷기 시작한 몬스터를 늦지 않게 알아챈다 */
  private crowdAge = 0;
  private selX = Number.NaN;
  private selY = Number.NaN;
  private selT = 0;
  private time = 0;
  private primed = false;
  /** 습격: 배우를 아무도 안 세운다(떼는 HordeView가 그리고, 여기는 자리 찾기만) */
  private hidden = false;
  private readonly spot: StandSpot = { wx: 0, wy: 0, h: 0 };
  private readonly m4 = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scl = new THREE.Vector3(1, 1, 1);
  private readonly roll = new THREE.Quaternion();

  /** world를 주면 결계 고리가 맞을 때 그 자리가 번쩍이고, 깨지면 뚫린다. */
  constructor(stage: Stage, data: GameData, world?: World, private readonly detail = DETAIL_MAX) {
    this.stage = stage;
    this.emotes = new VisitorEmotes(stage);
    this.data = data;
    this.world = world ?? null;
  }

  setVisitors(visitors: readonly Visitor[]): void {
    for (const r of this.visitors) this.drop(r);
    this.visitors.length = 0;
    this.visitorSource = visitors;
    this.appendVisitors();
  }

  /** 새 자리만 등록해 기존 배우와 도주 동작을 그대로 둔다. */
  private appendVisitors(): void {
    while (this.visitors.length < this.visitorSource.length) {
      const v = this.visitorSource[this.visitors.length];
      const r = newRec(v.monster, false);
      r.visitor = v;
      this.records.set(r.key, r);
      this.visitors.push(r);
    }
    this.candidatesDirty = true;
  }

  /** 들판: seed의 무리와 done에 없는 이벤트 대상. 판 덮어쓰기를 지운다(다음 판 준비). */
  setField(seed: number, done: string[]): void {
    if (seed !== this.seed || (this.population && this.population.revision !== this.revision)) {
      this.revision = this.population?.revision ?? -1;
      for (const recs of this.cells.values()) for (const r of recs) this.drop(r);
      this.cells.clear();
      this.cellX = this.cellY = Number.NaN;
      this.seed = seed;
    }
    const doneKey = [...done].sort().join(',');
    if (doneKey !== this.doneKey) {
      // 끝난 대상은 빼고, 남은 대상의 배우는 그대로 둔다(다음 판에 다시 튀어나오지 않게)
      this.doneKey = doneKey;
      for (const r of this.specials) this.drop(r);
      this.specials = this.data.landmarks.filter((l) => !done.includes(l.id)).map((l) => {
        const r = newRec(landmarkMonster(l, this.data), true);
        this.records.set(r.key, r);
        return r;
      });
    }
    this.clearRun();
  }

  /** 판: 발사선 몬스터(또는 습격 몬스터). key가 같은 들판 몬스터는 그 배우가 이 몬스터의 체력·생사를 따른다. */
  setRun(monsters: Monster[]): void {
    this.clearRun();
    this.extendRun(monsters);
  }

  extendRun(monsters: Monster[]): void {
    for (const m of monsters) {
      this.run.set(m.key, m);
      this.idToKey.set(m.id, m.key);
      // 들판 기록이 없으면(칸이 아직 안 불러졌거나 시드가 다르거나 판에만 있는 몬스터) 판 전용 기록을 만든다.
      // 기술이 맞히는 몬스터는 늘 보이게. 나중에 그 칸이 불러지면 칸 쪽이 이 기록을 그대로 넘겨받는다.
      // 왕국의 결계에는 문지기를 세우지 않는다(벽만 있다)
      if (!this.records.has(m.key) && !(m.type === 'gatekeeper' && peacefulAt(Math.atan2(m.wx, m.wy), this.data))) {
        const r = newRec(null, m.type === 'gatekeeper' || m.type === 'demonLord' || m.key.startsWith(LANDMARK_PREFIX), m);
        this.records.set(r.key, r);
        this.runOnly.add(r);
      }
      // 앞선 판에서 이미 깨진 결계로 시작하면 그 자리를 뚫어 둔다
      if (WARD_TYPES.has(m.type) && !m.alive) this.ward(m, true);
    }
    this.candidatesDirty = true;
  }

  /** 습격 동안 들판 무리까지 모두 숨긴다(떼는 HordeView가 그린다). 켜고 끄면 다음 update에서 다시 고른다. */
  setHidden(on: boolean): void {
    if (on === this.hidden) return;
    this.hidden = on;
    this.selectDirty = true;
  }

  /** 이벤트의 monsterId(이번 판 목록 순번)를 key를 거쳐 배우가 서 있는 세계 자리로. */
  monsterAt(id: number, out: StandSpot): Monster | undefined {
    const key = this.idToKey.get(id);
    const m = key === undefined ? undefined : this.run.get(key);
    if (!m) return undefined;
    this.standOf(m.key, m, out);
    return m;
  }

  /** 직전 화면의 개별 배우와 원거리 무리. 그리기용 여유 폭은 판정에서 제외한다. */
  screenTargets(): Monster[] {
    const targets: Monster[] = [];
    if (this.hidden) return targets;
    const collect = (r: Rec) => {
      if (r.special) return;
      const m = this.current(r);
      if (!m?.alive || !this.frustum.visible(m.wx, m.wy, m.height, m.radius, false)) return;
      // 마당 손님의 배우는 이동하지만 체력과 생사는 발사 때 만든 판의 객체와 공유한다.
      targets.push(this.run.get(r.key) ?? m);
    };
    this.wanted.forEach(collect);
    this.crowdRecs.forEach(collect);
    return targets;
  }

  /** 폭발은 개별 hit를 보내지 않는다. 화면에 있는 배우만 폭심 반대쪽으로 민다. */
  blast(x: number, y: number, radius: number): void {
    for (const r of this.withActor) {
      const m = this.current(r);
      if (!m || !m.burned || r.special || m.blocksRoad || m.boss) continue;
      const dx = m.wx - x, dy = m.wy - y;
      if (dx*dx + dy*dy > (radius + m.radius) ** 2) continue;
      r.struckAt = this.time;
      r.impulseYaw = dx || dy ? Math.atan2(dx, dy) : Math.atan2(m.wx, m.wy);
      if (m.alive) r.actor!.play('hit');
    }
  }

  private recoil(r: Rec): void {
    if (r.struckAt === undefined) return;
    const t = Math.min(1, (this.time - r.struckAt) / .25);
    const punch = Math.sin(Math.PI * Math.sqrt(t)) * (1 - t);
    const body = r.actor!.object;
    const a = r.impulseYaw!;
    body.position.x += Math.sin(a) * .66 * punch;
    body.position.z -= Math.cos(a) * .66 * punch;
    body.position.y += .28 * punch;
    body.rotation.x = -.34 * punch;
    body.scale.set(1 + .14*punch, 1 - .22*punch, 1 + .14*punch);
    if (t === 1) r.struckAt = undefined;
  }

  onEvent(e: SimEvent): void {
    if (e.type !== 'hit' && e.type !== 'kill') return;
    const key = this.idToKey.get(e.monsterId);
    const m = key === undefined ? undefined : this.run.get(key);
    if (!m) return;
    this.onImpact(e, m);
  }

  onImpact(e: Extract<SimEvent, { type: 'hit' | 'kill' }>, m: Monster): void {
    if (WARD_TYPES.has(m.type)) this.ward(m, e.type === 'kill');
    const r = this.records.get(m.key);
    if (e.type === 'kill') {
      this.killed = true;
      this.crowdDirty = true;
      if (!this.hidden && r && !r.special && !m.boss && !m.blocksRoad && !NO_ACTOR.has(m.type)) {
        const target = r.visitor?.monster ?? m;
        this.onDefeat?.(target.wx, target.wy, target.height * .86 + (r.visitor?.hop ?? 0));
      }
    }
    if (!r?.actor) return;
    if (e.type === 'hit') {
      r.actor.play('hit');
      if (!r.special && !m.boss && !m.blocksRoad) {
        r.struckAt = this.time;
        r.impulseYaw = Math.atan2(m.wx, m.wy);
      }
      return;
    }
    const actor = r.actor;
    if (r.visitor) actor.setVisitorPose?.(null, 0);
    r.actor = null;
    this.withActor.delete(r);
    const pop = !r.special && m.type !== 'demonLord';
    if (this.dying.length >= MAX_DYING) {
      // 한꺼번에 몰려도 문지기의 쓰러지는 동작을 보호한다.
      const i = this.dying.findIndex(d => d.pop);
      const old = this.dying.splice(Math.max(0, i), 1)[0];
      if (old.pop && !old.scattered) this.scatter(old);
      this.release(old.kind, old.actor);
    }
    actor.play(pop ? 'hit' : 'death');
    const { x, z } = actor.object.position;
    this.dying.push({ actor, kind: r.type, t: 0, pop, yaw: actor.object.rotation.y, side: m.id % 2 ? 1 : -1,
      impulseYaw: r.struckAt === this.time ? r.impulseYaw! : Math.atan2(m.wx, m.wy),
      power: e.by === 'defense' ? THROW.mage : THROW[e.by], x, z, pivot: m.height * 0.5, scattered: false });
  }

  private scatter(d: Dying): void {
    const body = d.actor.object;
    const center = this.pos.set(0, d.pivot * body.scale.y, 0).applyQuaternion(body.quaternion).add(body.position);
    this.onScatter?.(center.x, -center.z, center.y, actorColor(d.kind));
    d.scattered = true;
  }

  update(focusX: number, focusY: number, dt: number): void {
    this.time += dt;
    if (this.population && this.revision !== this.population.revision && !this.hidden && !this.run.size) {
      this.revision = this.population.revision;
      for (const recs of this.cells.values()) for (const r of recs) this.drop(r);
      this.cells.clear();
      this.cellX = this.cellY = Number.NaN;
    }
    if (this.visitorSource.length > this.visitors.length) this.appendVisitors();
    this.refreshCells(focusX, focusY);
    if (this.candidatesDirty) this.rebuildCandidates();
    const moved = Math.hypot(focusX - this.selX, focusY - this.selY);
    const since = this.time - this.selT;
    const jumped = !(moved < SELECT_STEP * 10);
    if (this.selectDirty || jumped || since > SELECT_PERIOD || ((this.killed || moved >= SELECT_STEP) && since >= SELECT_GAP)) this.select(focusX, focusY);

    // 새로 고른 몬스터에 배우를 붙인다(새로 만드는 수는 프레임당 한도)
    let budget = this.primed ? CREATE_PER_FRAME : Infinity;
    for (const r of this.wanted) {
      if (r.actor || !this.current(r)?.alive) continue;
      const pool = this.pools.get(r.type);
      if (!pool?.length) { if (!r.special && budget <= 0) continue; budget--; }
      r.actor = this.acquire(r.type);
      r.struckAt = undefined;
      this.withActor.add(r);
      r.lastWx = Number.NaN;
      this.crowdDirty = true;
    }
    this.primed = true;
    this.crowdAge += dt;
    if (this.frustum.update(this.stage, focusX, focusY) || this.crowdDirty || this.crowdMoves || this.crowdWalking || this.crowdAge > CROWD_LOOK) this.writeCrowd();

    this.emotes.clear();
    for (const r of this.withActor) {
      const m = this.current(r)!;
      if (r.visitor) {
        const v = r.visitor, actor = r.actor!;
        actor.setVisitorPose?.(v.pose, v.phase);
        actor.play(v.pose === 'sit' ? 'rest' : v.speed > 0 ? 'walk' : 'idle');
        if (v.speed > 0) actor.setWalkSpeed?.(v.speed);
        this.castShadow(actor, r.shadow);
        this.stage.place(actor.object, m.wx, m.wy, v.hop, v.yaw);
        actor.update(dt);
        this.recoil(r);
        if (m.alive) this.emotes.show(v, r.dist);
        continue;
      }
      this.standOf(r.key, m, this.spot);
      // 습격 때처럼 자리가 바뀌면 걷고, 멈추면 선다. 모두 집(용사) 쪽을 본다(도형 배우는 +z가 앞).
      const moving = Math.abs(m.wx - r.lastWx) + Math.abs(m.wy - r.lastWy) > 1e-4 && !Number.isNaN(r.lastWx);
      r.actor!.play(moving ? 'walk' : 'idle');
      r.lastWx = m.wx;
      r.lastWy = m.wy;
      this.castShadow(r.actor!, r.shadow);
      this.stage.place(r.actor!.object, this.spot.wx, this.spot.wy, this.spot.h, Math.atan2(m.wx, m.wy));
      r.actor!.update(dt);
      this.recoil(r);
    }
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const dd = this.dying[i];
      dd.t += dt;
      dd.actor.update(dt);
      if (dd.pop) {
        // 접촉 순간 납작해졌다가 빠르게 튕겨 나가고 공중에서 감속한다.
        const body = dd.actor.object;
        const k = THREE.MathUtils.clamp(dd.t / POP_SECONDS, 0, 1);
        const punch = 1 - THREE.MathUtils.smoothstep(dd.t, .027, .091);
        const squeeze = 1 - .38 * punch + .31 * Math.sin(k * Math.PI * 2);
        const impulse = 1 - (1 - k) ** 2;
        const power = dd.power;
        const fade = 1 - THREE.MathUtils.smoothstep(k, 0.54, 1);
        const w = fade / Math.sqrt(squeeze);
        body.scale.set(w, squeeze * fade, w);
        // 발이 아닌 몸 중심이 포물선을 그려야 뒤집힐 때도 먼지와 몸이 같은 궤적을 잇는다.
        body.rotation.set(-impulse * Math.PI * 2 * power.turns, dd.yaw, dd.side * impulse * power.roll, 'YXZ');
        const travel = power.range * impulse;
        const angle = dd.impulseYaw + dd.side * power.spread;
        const lift = THREE.MathUtils.lerp(squeeze, 1, THREE.MathUtils.smoothstep(k, 0, 0.16));
        const height = 4 * power.apex * k * (1 - k) + dd.pivot * lift;
        const offset = this.pos.set(0, dd.pivot * body.scale.y, 0).applyQuaternion(body.quaternion);
        body.position.set(dd.x + Math.sin(angle) * travel, height, dd.z - Math.cos(angle) * travel).sub(offset);
        if (!dd.scattered && k >= SCATTER_AT) this.scatter(dd);
      }
      if (dd.t >= (dd.pop ? POP_SECONDS : ANIM_SECONDS.death)) {
        this.release(dd.kind, dd.actor);
        this.dying.splice(i, 1);
      }
    }
  }

  /** 배우의 그림자를 켜고 끈다(바뀔 때만 몸을 훑는다). */
  private castShadow(actor: Actor, on: boolean): void {
    const root = actor.object, was = root.userData.casts as boolean | undefined;
    if (was === on) return;
    root.userData.casts = on;
    root.traverse((o) => {
      if (o.userData.canCast === undefined) o.userData.canCast = o.castShadow;
      o.castShadow = on && o.userData.canCast;
    });
  }

  // ── 내부 ──────────────────────────────────────────────────────

  private current(r: Rec): Monster | null {
    return r.visitor?.monster ?? this.run.get(r.key) ?? r.field;
  }

  /** 배우가 서는 자리: 몬스터 자리, 이벤트 대상은 소굴 입구 앞·받침돌 위. */
  private standOf(key: string, m: Monster, out: StandSpot): void {
    out.wx = m.wx;
    out.wy = m.wy;
    out.h = 0;
    if (!key.startsWith(LANDMARK_PREFIX)) return;
    if (m.type === 'chest') { out.h = CHEST_STAND_HEIGHT; return; }
    const r = Math.hypot(m.wx, m.wy);
    if (m.type === 'miniboss' && r > MINIBOSS_STAND) {
      out.wx -= (m.wx / r) * MINIBOSS_STAND;
      out.wy -= (m.wy / r) * MINIBOSS_STAND;
    }
  }

  /** 결계 고리의 맞은 자리(집에서 본 방위)를 번쩍이거나 뚫는다. */
  private ward(m: Monster, broken: boolean): void {
    if (!this.world) return;
    const R = Math.hypot(m.wx, m.wy);
    const bearing = normBearing(Math.atan2(m.wx, m.wy));
    if (broken) this.world.setWardBroken(R, bearing);
    else this.world.flashWard(R, bearing);
  }

  private clearRun(): void {
    for (const d of this.dying) this.release(d.kind, d.actor);
    this.dying.length = 0;
    for (const r of this.runOnly) this.drop(r);
    this.runOnly.clear();
    this.run.clear();
    this.idToKey.clear();
    this.candidatesDirty = true;
  }

  /** 기록을 버린다(배우는 풀로). */
  private drop(r: Rec): void {
    if (r.actor) { this.release(r.type, r.actor); r.actor = null; }
    this.withActor.delete(r);
    if (this.records.get(r.key) === r) this.records.delete(r.key);
    this.candidatesDirty = true;
  }

  /** 초점의 칸이 바뀌었으면 FIELD_RANGE 안 칸을 채우고, 한 칸 넘게 벗어난 칸은 버린다. */
  private refreshCells(fx: number, fy: number): void {
    if (this.seed === null || this.hidden) return;
    const cs = this.data.balance.cellSize;
    const cx = Math.floor(fx / cs), cy = Math.floor(fy / cs);
    if (cx === this.cellX && cy === this.cellY) return;
    this.cellX = cx;
    this.cellY = cy;
    // 칸 경계 기준 범위: 이 칸 안 어디에 초점이 있어도 FIELD_RANGE(+무리 퍼짐)까지 덮는다
    const reach = this.population ? 240 : FIELD_RANGE + this.data.balance.packSpread;
    const { x0, x1, y0, y1 } = cellLoadRange(cx, cy, cs, reach);
    for (const [k, recs] of this.cells) {
      const [kx, ky] = k.split(',').map(Number);
      if (kx < x0 - 1 || kx > x1 + 1 || ky < y0 - 1 || ky > y1 + 1) {
        for (const r of recs) {
          // 이번 판 몬스터는 판 전용 기록으로 남긴다(기술이 맞히면 보이게)
          if (this.run.has(r.key) && r.field?.worldId === undefined) this.runOnly.add(r);
          else this.drop(r);
        }
        this.cells.delete(k);
      }
    }
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        const k = `${x},${y}`;
        if (this.cells.has(k)) continue;
        const recs: Rec[] = [];
        if (this.population) {
          // 방사형 무리의 원거리 표시 밀도는 유지한다. 실제 발사선에 든 개체는 setRun이 따로 채운다.
          populationCell(this.population, x, y, this.data, m => recs.push(this.adopt(m)),
            (wx, wy, id) => (id & 3) === 0 || Math.hypot(wx - fx, wy - fy) <= 115);
        }
        else for (const m of cellMonsters(this.seed, x, y, this.data)) recs.push(this.adopt(m));
        this.cells.set(k, recs);
      }
    }
    this.candidatesDirty = true;
  }

  /** 칸의 들판 몬스터 기록. 같은 key의 판 전용 기록이 있으면 배우째 넘겨받는다. */
  private adopt(m: Monster): Rec {
    const old = this.records.get(m.key);
    if (old && this.runOnly.delete(old)) {
      old.field = m;
      return old;
    }
    const r = newRec(m, false);
    this.records.set(r.key, r);
    return r;
  }

  private rebuildCandidates(): void {
    const out: Rec[] = [];
    for (const recs of this.cells.values()) for (const r of recs) out.push(r);
    out.push(...this.visitors, ...this.specials, ...this.runOnly);
    this.candidates = out;
    this.candidatesDirty = false;
    this.selectDirty = true;
  }

  /** 가까운 순 고르기: 상세 배우 DETAIL_MAX + 범위 안 이벤트 대상, 나머지는 무리로. 빠진 배우는 풀로. */
  private select(fx: number, fy: number): void {
    this.selX = fx;
    this.selY = fy;
    this.selT = this.time;
    this.selectDirty = this.killed = false;
    const near: Rec[] = [];
    const wanted: Rec[] = [];
    for (const r of this.candidates) {
      r.want = false;
      // 마당 자리는 죽은 고블린 자리를 늑대·거미·해골이 다시 쓸 수 있다. 옛 외형을 남기지 않는다.
      if (r.visitor && r.visitor.monster.type !== r.type) {
        if (r.actor) {
          r.actor.setVisitorPose?.(null, 0);
          this.release(r.type, r.actor);
          r.actor = null;
          this.withActor.delete(r);
        }
        r.type = r.visitor.monster.type;
      }
      const m = this.current(r);
      if (!m || !m.alive || NO_ACTOR.has(r.type)) continue;
      if (this.hidden) continue;
      if (m.population && m.worldId !== undefined && !m.visitor && !m.population.inField(m.worldId)) continue;
      r.dist = Math.hypot(m.wx - fx, m.wy - fy);
      if (r.special) {
        if (r.dist <= (r.type === 'gatekeeper' ? FIELD_RANGE : SPECIAL_RANGE)) { r.want = true; wanted.push(r); }
      } else if (r.dist <= FIELD_RANGE) {
        near.push(r);
      }
    }
    // 수천 마리를 모두 줄 세우지 않게: 10m 고리마다 세어 가까운 DETAIL_MAX마리가 들 고리까지만 앞으로 모아 줄 세운다
    const rings = new Array<number>(FIELD_RANGE / 10 + 1).fill(0);
    for (const r of near) rings[Math.floor(r.dist / 10)]++;
    let cut = 0;
    for (let sum = 0; cut < rings.length && sum < this.detail; cut++) sum += rings[cut];
    const front = near.filter((r) => r.dist < cut * 10).sort((a, b) => a.dist - b.dist);
    const back = near.filter((r) => r.dist >= cut * 10);
    near.length = 0;
    near.push(...front);
    for (const r of back) near.push(r);
    const n = Math.min(this.detail, near.length);
    for (let i = 0; i < n; i++) { near[i].want = true; wanted.push(near[i]); }
    wanted.forEach((r, i) => { r.shadow = r.special || i < SHADOW_ACTORS; });
    this.wanted = wanted;
    this.crowdRecs = near.length > n ? near.slice(n) : [];
    this.crowdMoves = this.crowdRecs.some(r => r.visitor);
    for (const r of this.withActor) {
      if (r.want) continue;
      this.release(r.type, r.actor!);
      r.actor = null;
      this.withActor.delete(r);
    }
    this.crowdDirty = true;
  }

  /** 개별 배우가 아직 배정되지 않은 개체도 같은 모델로 그린다. */
  private writeCrowd(): void {
    this.crowdDirty = false;
    this.crowdAge = 0;
    let walking = false;
    for (const mesh of this.mobs.values()) mesh.count = 0;
    const put = (r: Rec) => {
      const m = this.current(r);
      if (!m?.alive || r.special) return;
      // 먼 몬스터는 배우 없이 한 모양으로 그리므로, 움직이는 동안은 걷는 쪽을 보며 통통 흔들어 걷는 티를 낸다
      let hop = r.visitor?.hop ?? 0, yaw = r.visitor ? -r.visitor.yaw : Math.atan2(-m.wx, m.wy), sway = 0;
      if (!r.visitor) {
        const dx = m.wx - r.lastWx, dy = m.wy - r.lastWy;
        if (dx * dx + dy * dy > 1e-8) { r.walkUntil = this.time + WALK_LINGER; r.walkYaw = Math.atan2(dx, -dy); }
        r.lastWx = m.wx;
        r.lastWy = m.wy;
        if ((r.walkUntil ?? 0) > this.time) {
          walking = true;
          const step = this.time * WALK_STEP + strideOf(r.key);
          hop = WALK_HOP * Math.abs(Math.sin(step));
          sway = WALK_SWAY * Math.sin(step);
          yaw = r.walkYaw ?? yaw;
        }
      }
      if (!this.frustum.visible(m.wx, m.wy, m.height, m.radius)) return;
      const mesh = this.mobOf(r.visitor ? r.visitor.monster.type : r.type);
      simToWorld(m.wx, m.wy, this.pos, hop);
      this.turn.setFromAxisAngle(UP, yaw);
      if (sway) this.turn.multiply(this.roll.setFromAxisAngle(FORWARD, sway));
      mesh.setMatrixAt(mesh.count++, this.m4.compose(this.pos, this.turn, this.scl));
    };
    for (const r of this.wanted) if (!r.actor) put(r);
    for (const r of this.crowdRecs) put(r);
    this.crowdWalking = walking;
    for (const mesh of this.mobs.values()) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private mobOf(type: string): THREE.InstancedMesh {
    const old = this.mobs.get(type);
    if (old && old.count < old.instanceMatrix.count) return old;
    const model = monsterModel(type);
    const mesh = new THREE.InstancedMesh(model.geometry, model.materials, old ? old.count * 2 : 128);
    mesh.name = 'field-' + type;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = old?.count ?? 0;
    if (old) {
      mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      this.stage.origin.remove(old);
      old.dispose();
    }
    this.stage.origin.add(mesh);
    this.mobs.set(type, mesh);
    return mesh;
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
    // 마당 자세(잠·앉기 등)는 고블린만이 아니라 증원 종도 쓴다. 풀로 돌아가면 풀어 둔다.
    actor.setVisitorPose?.(null, 0);
    actor.object.visible = false;
    actor.object.rotation.set(0, 0, 0, 'XYZ');
    actor.object.scale.setScalar(1);
    let pool = this.pools.get(kind);
    if (!pool) { pool = []; this.pools.set(kind, pool); }
    pool.push(actor);
  }
}

function newRec(field: Monster | null, special: boolean, runMonster?: Monster): Rec {
  const m = field ?? runMonster!;
  const type = m.type === 'miniboss' ? fieldBossKind(m.key) : m.type;
  return { key: m.key, type, field, special, actor: null, lastWx: Number.NaN, lastWy: Number.NaN, dist: 0, want: false, shadow: false };
}
