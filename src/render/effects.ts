// 기술 이펙트: 날아가는 검기·화살·파이어볼, 맞음·처치(몬스터가 조각나 흩어짐)·폭발·소멸, 성역 펼침, 습격 돌파 번쩍임, 숫자 팝업,
// 그리고 기술이 지나간 자리의 소품 부수기(World.breakProps; 파편은 화면용 Debris 풀).
// 모든 것은 stage.origin(떠다니는 원점) 아래 sim 세계 좌표에 simToWorld / Stage.place로 놓인다.
// 기술과 explode·projEnd 이벤트의 d·x는 그 기술의 발사 좌표계라 toWorld(d, x, ox, oy, bearing)로 바꾼다.
// 숫자는 캔버스 글자 스프라이트(HTML 아님).
import * as THREE from 'three';
import { toWorld } from '../sim/field';
import { projectileHeight } from '../sim/projectiles';
import type { ClassId, Monster, Projectile, SimEvent } from '../sim/types';
import type { CameraRig } from './camera';
import { Debris } from './debris';
import { ACTOR_COLORS } from './primitive-rigs';
import { NumberPops } from './effect-numbers';
import { MAKERS, basic, type ProjVisual } from './skill-visuals';
import { simToWorld, type Stage } from './scene';
import { glowTexture, toonMaterial } from './toon';
import type { BrokenProp } from './props';
import type { World } from './world';

const MAX_PARTICLES = 420;
const MAX_BOOMS = 10;
// 한 프레임에 하는 일의 상한(update에서 다시 채운다). 배속 중 한 프레임에 처치가 몰려도 일의 양은 일정하다.
// 넘친 이벤트는 숫자·파편·번쩍임만 건너뛴다(몬스터 쓰러짐은 MonsterView가 그대로 보여 준다).
const NUMBER_BUDGET = 6;     // 숫자 팝업(캔버스 다시 그리기)
const SHARD_BUDGET = 60;     // 처치 파편 개수
const PROP_DEBRIS_BUDGET = 90;   // 부서진 소품 파편 개수(넘치면 소품은 사라지기만 한다)
/** 초점에서 이보다 먼 소품은 부서지기만 하고 파편은 만들지 않는다(보이지 않는다). */
const PROP_DEBRIS_RANGE = 350;
const BURST_BUDGET = 10;     // 맞음 번쩍임·소멸 흩어짐
const SANCTUARY_SECONDS = 0.8;
const BREACH_SECONDS = 0.7;
const SMOKE = new THREE.Color(0x5a4c4c);
/** 땅에 박힌 기술이 튀기는 흙 색. */
const DIRT = [0x7a5a3a, 0x5e4630, 0x9a7a52];
/** 목록에서 빠진 기술의 좌표계를 기억해 두는 개수(이벤트가 늦게 와도 자리를 잡게). */
const MAX_FRAMES = 64;
const SKILL_COLOR: Record<ClassId, number> = { sword: 0x7ad8ff, archer: 0xd8ff6a, mage: 0xff7a1a, priest: 0xffe27a };

// ── 짧은 이펙트 조각들 ────────────────────────────────────────────

interface Particle {
  sprite: THREE.Sprite; mat: THREE.SpriteMaterial; life: number; max: number;
  vx: number; vy: number; vz: number; grav: number; s0: number; s1: number; op: number;
}
interface Boom { group: THREE.Group; ball: THREE.Mesh; core: THREE.Mesh; ring: THREE.Mesh; life: number; radius: number; }

/** 배우가 서 있는 세계 자리(h는 발밑 높이). */
export interface StandSpot { wx: number; wy: number; h: number; }
/** 맞음·처치 이벤트의 monsterId를 몬스터와 그 배우의 세계 자리로. MonsterView가 구현한다(목록을 따로 들고 있지 않는다). */
export interface MonsterLookup { monsterAt(id: number, out: StandSpot): Monster | undefined; }
/** 기술 하나의 발사 좌표계. */
interface Frame { ox: number; oy: number; bearing: number; }

/** 큰 수는 만·억으로 줄여 쓴다. */
export function formatNumber(v: number): string {
  const n = Math.max(0, v);
  if (n < 10_000) return String(Math.round(n));
  if (n < 100_000_000) return `${(n / 10_000).toFixed(n < 100_000 ? 1 : 0)}만`;
  return `${(n / 100_000_000).toFixed(1)}억`;
}

export class Effects {
  /** true면 숫자 팝업(피해·골드)을 띄우지 않는다(배속 중). */
  quiet = false;
  private readonly stage: Stage;
  private readonly camera: CameraRig;
  private readonly world: World | null;
  private readonly visuals = new Map<number, ProjVisual>();
  private readonly spare: Record<'sword' | 'archer' | 'mage', ProjVisual[]> = { sword: [], archer: [], mage: [] };
  private readonly particles: Particle[] = [];
  private nextParticle = 0;
  private readonly debris: Debris;
  private readonly numbers: NumberPops;
  private readonly booms: Boom[] = [];
  private nextBoom = 0;
  private readonly monsters: MonsterLookup | null;
  /** projId → 발사 좌표계. sync()에서 채운다(이벤트를 처리할 때 기술이 목록에 없어도 자리를 찾는다). */
  private readonly frames = new Map<number, Frame>();
  /** 마지막으로 본 기술의 방위(처치 파편이 그쪽으로 더 튄다). */
  private lastBearing = 0;
  private readonly spot: StandSpot = { wx: 0, wy: 0, h: 0 };
  private readonly fwd = new THREE.Vector3();
  private numberBudget = NUMBER_BUDGET;
  private shardBudget = SHARD_BUDGET;
  private propDebrisBudget = PROP_DEBRIS_BUDGET;
  private burstBudget = BURST_BUDGET;
  private swordHalfWidth = 3;
  /** 소품을 부수는 기술 폭(m): 검기는 swordHalfWidth, 화살·파이어볼은 setBreakWidths. */
  private archerHalfWidth = 0.5;
  private mageHalfWidth = 0.5;
  private readonly tint = new THREE.Color();
  /** 지금 꼬리를 뿌리는 기술이 수평 발사보다 높은 만큼(m). */
  private trailLift = 0;
  private sanctuaryReach = 0;
  private sanctuaryT = -1;
  private breachT = 0;
  private readonly breach: THREE.Mesh;
  private time = 0;
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly sv = new THREE.Vector3();
  private readonly color = new THREE.Color();

  /**
   * world를 주면 'sanctuary' 이벤트에 성역 띠를 펼친다.
   * monsters(보통 MonsterView)로 맞음·처치 이벤트의 몬스터 자리를 찾는다. 없으면 그 이펙트는 생략.
   */
  constructor(stage: Stage, camera: CameraRig, world?: World, monsters?: MonsterLookup) {
    this.stage = stage;
    this.camera = camera;
    this.world = world ?? null;
    this.monsters = monsters ?? null;
    this.numbers = new NumberPops(stage);
    this.debris = new Debris(stage.origin);
    // 습격 돌파: 카메라 바로 앞을 덮는 붉은 판
    this.breach = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({
      color: 0xff1a1a, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false,
    }));
    this.breach.position.z = -0.5;
    this.breach.renderOrder = 1000;
    this.breach.visible = false;
    stage.camera.add(this.breach);
    this.warmUp();
  }

  /** 이펙트 재질의 셰이더를 미리 컴파일해 첫 처치·폭발 때 멈칫하지 않게 한다. */
  private warmUp(): void {
    for (const cls of ['sword', 'archer', 'mage'] as const) {
      const v = MAKERS[cls]();
      this.stage.origin.add(v.group);
      this.spare[cls].push(v);
    }
    this.spawn(0, -1000, -50, 0xffffff, { vx: 0, vy: 0, vz: 0, life: 0.01, s0: 0, s1: 0, grav: 0, additive: false });
    this.numbers.pop('0', 0, -1000, -50, '#fff', '#000');
    this.boom(0, -1000, 0.01, false);
    const hidden: THREE.Object3D[] = [this.breach];
    for (const list of Object.values(this.spare)) for (const v of list) hidden.push(v.group);
    for (const o of hidden) o.visible = true;
    this.stage.renderer.compile(this.stage.scene, this.stage.camera);
    for (const o of hidden) o.visible = false;
  }

  /** 검기 폭(능력치 sword.halfWidth). */
  setSwordHalfWidth(halfWidth: number): void {
    this.swordHalfWidth = halfWidth;
  }

  /** 화살·파이어볼이 소품을 부수는 폭(능력치 archer·mage.halfWidth). */
  setBreakWidths(archer: number, mage: number): void {
    this.archerHalfWidth = archer;
    this.mageHalfWidth = mage;
  }

  onEvent(e: SimEvent, projectiles: Projectile[]): void {
    switch (e.type) {
      case 'hit': {
        const showNumber = !this.quiet && this.numberBudget > 0;
        if (this.burstBudget <= 0 && !showNumber) return;
        const m = this.monsters?.monsterAt(e.monsterId, this.spot);
        if (!m) return;
        const p = projectiles.find((x) => x.id === e.projId);
        const y = this.spot.h + monsterMidY(m);
        let wx = this.spot.wx, wy = this.spot.wy;
        if (m.blocksRoad && p) {
          // 길을 막는 몬스터(문지기·결계)는 기술이 지나는 자리에서 맞는다
          const w = toWorld(m.d, p.x, p.ox, p.oy, p.bearing);
          wx = w.wx; wy = w.wy;
        }
        if (this.burstBudget > 0) {
          this.burstBudget--;
          this.burst(wx, wy, y, 4, p ? SKILL_COLOR[p.cls] : 0xffffff, { flash: 1.6 + Math.min(m.radius, 4), size: 0.3, life: 0.35 });
        }
        if (showNumber) {
          this.numberBudget--;
          this.numbers.pop(formatNumber(e.damage), wx, wy, y + 0.9, '#ffffff', '#3a1020');
        }
        return;
      }
      case 'kill': {
        const showNumber = !this.quiet && this.numberBudget > 0 && e.gold > 0;
        if (this.shardBudget <= 0 && !showNumber) return;
        const m = this.monsters?.monsterAt(e.monsterId, this.spot);
        if (!m || m.type === 'barrier') return;
        const { wx, wy } = this.spot;
        const y = this.spot.h + monsterMidY(m);
        const size = Math.min(m.radius, 4);
        const n = Math.min(this.shardBudget, Math.round(5 + size * 4));
        this.shardBudget -= n;
        const col = ACTOR_COLORS[m.type] ?? 0xcccccc;
        for (let i = 0; i < n; i++) this.shard(wx, wy, y, col, size);
        if (showNumber) {
          this.numberBudget--;
          this.numbers.pop(`+${formatNumber(e.gold)}`, wx, wy, y + 1.6, '#ffd84a', '#5a3200', true);
        }
        return;
      }
      case 'explode': {
        const f = this.frameOf(e.projId, projectiles);
        if (!f) return;
        const w = toWorld(e.d, e.x, f.ox, f.oy, f.bearing);
        this.boom(w.wx, w.wy, e.radius);
        // 높이 터진 폭발은 반지름만큼 아래까지의 소품만 부순다
        const fp = projectiles.find((x) => x.id === e.projId);
        const h = fp ? Math.max(0, projectileHeight(fp, e.d) - e.radius) : 0;
        this.world?.breakProps(w.wx, w.wy, w.wx, w.wy, e.radius, this.onPropBreak, h, h);
        return;
      }
      case 'projEnd': {
        if (e.reason === 'sky') return;            // 하늘로 날아간 기술은 멀리 사라질 뿐
        if (this.burstBudget <= 0) return;
        const f = this.frameOf(e.projId, projectiles);
        if (!f) return;
        this.burstBudget--;
        const p = projectiles.find((x) => x.id === e.projId);
        const col = p ? SKILL_COLOR[p.cls] : 0xffffff;
        const w = toWorld(e.d, e.x, f.ox, f.oy, f.bearing);
        if (e.reason === 'ground') { this.dirt(w.wx, w.wy, col); return; }
        const y = p ? Math.max(0.3, projectileHeight(p, e.d)) : 1.0;
        this.burst(w.wx, w.wy, y, 16, col, { speed: 4, life: 0.6, size: 0.5 });
        return;
      }
      case 'sanctuary':
        this.sanctuaryReach = e.reach;
        this.sanctuaryT = 0;
        this.world?.setSanctuary(e.reach, 0);
        return;
      case 'raidBreach':
        this.breachT = BREACH_SECONDS;
        return;
      default:
        return;
    }
  }

  /** 살아 있는 기술마다 모양을 하나씩 붙이고(발사 방위를 향하게), 끝난 기술의 모양은 거둔다. */
  sync(projectiles: Projectile[]): void {
    const seen = new Set<number>();
    for (const p of projectiles) {
      this.remember(p);
      if (!p.alive) continue;
      seen.add(p.id);
      this.lastBearing = p.bearing;
      let v = this.visuals.get(p.id);
      if (!v) {
        v = this.spare[p.cls].pop() ?? MAKERS[p.cls]();
        if (!v.group.parent) this.stage.origin.add(v.group);
        v.group.visible = true;
        v.lastD = p.d; v.lastX = p.x;
        this.visuals.set(p.id, v);
        if (p.cls === 'sword') v.group.scale.set(this.swordHalfWidth, 1, 1 + this.swordHalfWidth * 0.15);
      }
      const w = toWorld(p.d, p.x, p.ox, p.oy, p.bearing);
      const h = projectileHeight(p, p.d);
      if (this.world && (p.d !== v.lastD || p.x !== v.lastX)) {
        // 지난 프레임 자리에서 지금 자리까지 기술 폭 안의 소품이 지나가는 대로 부서진다(높이 지나가면 그 아래는 남는다)
        const a = toWorld(v.lastD, v.lastX, p.ox, p.oy, p.bearing);
        const hw = p.cls === 'sword' ? this.swordHalfWidth : p.cls === 'archer' ? this.archerHalfWidth : this.mageHalfWidth;
        this.world.breakProps(a.wx, a.wy, w.wx, w.wy, hw, this.onPropBreak, projectileHeight(p, v.lastD), h);
      }
      // 기술 모양은 실제 높이를 따라 오르내리고 높낮이만큼 기운다(수평 발사면 그대로)
      this.trailLift = h - p.h0;
      this.stage.place(v.group, w.wx, w.wy, Math.max(0, v.height + this.trailLift), p.bearing);
      v.group.rotation.order = 'YXZ';
      v.group.rotation.x = Math.atan(p.slope);
      this.trail(v, p);
      v.lastD = p.d; v.lastX = p.x;
    }
    for (const [id, v] of this.visuals) {
      if (seen.has(id)) continue;
      v.group.visible = false;
      this.spare[v.cls].push(v);
      this.visuals.delete(id);
    }
  }

  /** 기술의 발사 좌표계를 기억한다(가장 오래된 것부터 잊는다). */
  private remember(p: Projectile): void {
    const f = this.frames.get(p.id);
    if (f && f.ox === p.ox && f.oy === p.oy && f.bearing === p.bearing) return;
    this.frames.delete(p.id);
    this.frames.set(p.id, { ox: p.ox, oy: p.oy, bearing: p.bearing });
    if (this.frames.size > MAX_FRAMES) this.frames.delete(this.frames.keys().next().value!);
  }

  /** 이벤트의 projId가 가리키는 기술의 좌표계: 목록에서 찾고, 없으면 기억해 둔 것. */
  private frameOf(projId: number, projectiles: Projectile[]): Frame | undefined {
    return projectiles.find((x) => x.id === projId) ?? this.frames.get(projId);
  }

  update(dt: number): void {
    this.numberBudget = NUMBER_BUDGET;
    this.shardBudget = SHARD_BUDGET;
    this.propDebrisBudget = PROP_DEBRIS_BUDGET;
    this.burstBudget = BURST_BUDGET;
    this.time += dt;
    const t = this.time;
    for (const v of this.visuals.values()) this.animateVisual(v, t);
    this.updateParticles(dt);
    this.debris.update(dt);
    this.numbers.update(dt);
    this.updateBooms(dt);
    if (this.sanctuaryT >= 0) {
      this.sanctuaryT += dt;
      const k = Math.min(1, this.sanctuaryT / SANCTUARY_SECONDS);
      this.world?.setSanctuary(this.sanctuaryReach, 1 - (1 - k) * (1 - k));
      if (k >= 1) this.sanctuaryT = -1;
    }
    this.breachT = Math.max(0, this.breachT - dt);
    const bm = this.breach.material as THREE.MeshBasicMaterial;
    bm.opacity = 0.55 * (this.breachT / BREACH_SECONDS);
    this.breach.visible = this.breachT > 0;
  }

  // ── 날아가는 모양 ──────────────────────────────────────────────

  private animateVisual(v: ProjVisual, t: number): void {
    if (v.cls === 'sword') {
      const k = 1 + Math.sin(t * 30) * 0.06;
      v.anim[0].scale.set(1.06 * k, 1, 1.25 * k);
    } else if (v.cls === 'archer') {
      v.anim[0].scale.setScalar(1.5 + Math.sin(t * 40) * 0.3);
    } else {
      v.anim[0].rotation.set(t * 5, t * 7, 0);
      const k = 1 + Math.sin(t * 25) * 0.1;
      v.anim[1].scale.setScalar(3.2 * k);
      v.anim[2].scale.setScalar(2.4 * (1 + Math.sin(t * 17 + 1) * 0.08));
    }
  }

  /** 지난 프레임 자리에서 지금 자리까지 꼬리 알갱이를 몇 개 뿌린다(배속이어도 개수는 일정). */
  private trail(v: ProjVisual, p: Projectile): void {
    const n = v.cls === 'mage' ? 7 : v.cls === 'sword' ? 2 : 1;
    // 꼬리 자리는 발사 좌표(d 앞, x 오른쪽)로 정하고 세계 좌표로 바꾼다
    const at = (dd: number, xx: number) => toWorld(dd, xx, p.ox, p.oy, p.bearing);
    for (let i = 0; i < n; i++) {
      const k = Math.random();
      const d = v.lastD + (p.d - v.lastD) * k, x = v.lastX + (p.x - v.lastX) * k;
      if (v.cls === 'mage') {
        const fire = Math.random() < 0.5 ? 0xff9a2a : 0xff4a10;
        const w = at(d + 0.3, x + (Math.random() - 0.5) * 0.7);
        this.spawn(w.wx, w.wy, this.trailLift + 1.6 + (Math.random() - 0.5) * 0.6, fire, {
          vx: (Math.random() - 0.5) * 1.2, vy: 1.2 + Math.random(), vz: (Math.random() - 0.5) * 1.2, life: 0.5, s0: 1.0, s1: 0.2, grav: -1, additive: false,
        });
      } else if (v.cls === 'sword') {
        const w = at(d - 0.4, x + (Math.random() * 2 - 1) * this.swordHalfWidth);
        this.spawn(w.wx, w.wy, Math.max(0.1, this.trailLift + 0.6 + Math.random() * 0.5), 0x9ae0ff, {
          vx: 0, vy: 0.4, vz: 0, life: 0.35, s0: 0.5, s1: 0.05, grav: 0, additive: false,
        });
      } else {
        const w = at(d, x);
        this.spawn(w.wx, w.wy, this.trailLift + 1.2, 0xf0ff9a, { vx: 0, vy: 0, vz: 0, life: 0.3, s0: 0.35, s1: 0.05, grav: 0, additive: true });
      }
    }
  }

  // ── 알갱이 ────────────────────────────────────────────────────

  /** 세계 자리 (wx, wy)의 높이 y에 알갱이 하나. 속도(vx, vy, vz)는 화면 좌표 방향. */
  private spawn(
    wx: number, wy: number, y: number, color: number,
    o: { vx: number; vy: number; vz: number; life: number; s0: number; s1: number; grav: number; additive: boolean; op?: number },
  ): void {
    let p: Particle;
    if (this.particles.length < MAX_PARTICLES) {
      const mat = new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, fog: false });
      const sprite = new THREE.Sprite(mat);
      this.stage.origin.add(sprite);
      p = { sprite, mat, life: 0, max: 1, vx: 0, vy: 0, vz: 0, grav: 0, s0: 1, s1: 0, op: 1 };
      this.particles.push(p);
    } else {
      p = this.particles[this.nextParticle];        // 가장 오래된 것을 다시 쓴다
      this.nextParticle = (this.nextParticle + 1) % MAX_PARTICLES;
    }
    simToWorld(wx, wy, p.sprite.position, y);
    p.sprite.visible = true;
    p.mat.color.setHex(color);
    p.mat.blending = o.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    p.life = o.life; p.max = o.life;
    p.vx = o.vx; p.vy = o.vy; p.vz = o.vz; p.grav = o.grav; p.s0 = o.s0; p.s1 = o.s1; p.op = o.op ?? 1;
  }

  /** 한 점에서 사방으로 튀는 빛 알갱이. flash를 주면 가운데에 큰 번쩍임도 하나. */
  private burst(wx: number, wy: number, y: number, n: number, color: number,
    o: { speed?: number; life?: number; size?: number; flash?: number } = {}): void {
    if (o.flash) {
      this.spawn(wx, wy, y, 0xffffff, { vx: 0, vy: 0, vz: 0, life: 0.16, s0: o.flash * 0.5, s1: o.flash, grav: 0, additive: false, op: 0.95 });
      this.spawn(wx, wy, y, color, { vx: 0, vy: 0, vz: 0, life: 0.22, s0: o.flash, s1: o.flash * 1.6, grav: 0, additive: true });
    }
    const sp = o.speed ?? 3;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1;
      const r = Math.sqrt(1 - u * u);
      this.spawn(wx, wy, y, color, {
        vx: Math.cos(a) * r * sp, vy: u * sp * 0.6 + 1, vz: Math.sin(a) * r * sp,
        life: (o.life ?? 0.5) * (0.6 + Math.random() * 0.6), s0: o.size ?? 0.5, s1: 0.02, grav: 3, additive: false,
      });
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.sprite.visible = false; continue; }
      const k = 1 - p.life / p.max;
      p.vy -= p.grav * dt;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      p.sprite.scale.setScalar(p.s0 + (p.s1 - p.s0) * k);
      p.mat.opacity = p.op * (1 - k * k);
    }
  }

  // ── 파편 ──────────────────────────────────────────────────────

  /** 쓰러진 몬스터 몸이 조각나 흩어진다: 몸 크기만 한 덩어리가 기술이 밀고 가는 쪽으로 더 튄다. */
  private shard(wx: number, wy: number, y: number, color: number, radius: number): void {
    const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 3;
    simToWorld(wx + (Math.random() - 0.5) * radius, wy + (Math.random() - 0.5) * radius, this.sv, y + (Math.random() - 0.5) * radius);
    simToWorld(Math.sin(this.lastBearing) * 3, Math.cos(this.lastBearing) * 3, this.fwd);
    this.color.setHex(color).multiplyScalar(0.75 + Math.random() * 0.4);
    this.debris.emit({
      x: this.sv.x, y: this.sv.y, z: this.sv.z,
      vx: Math.cos(a) * sp + this.fwd.x, vy: 3 + Math.random() * 4, vz: Math.sin(a) * sp + this.fwd.z,
      size: (0.7 + Math.random() * 0.7) * (0.7 + radius * 0.5), color: this.color.getHex(), life: 0.9 + Math.random() * 0.5,
    });
  }

  /** 기술이 땅에 박혔다: 흙덩이와 먼지가 튀고 기술 색 번쩍임이 남는다. */
  private dirt(wx: number, wy: number, color: number): void {
    this.burst(wx, wy, 0.3, 10, color, { speed: 3, life: 0.4, size: 0.4, flash: 2.2 });
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2, sp = 0.8 + Math.random() * 1.6;
      this.spawn(wx, wy, 0.4, 0x8a7258, {
        vx: Math.cos(a) * sp, vy: 1 + Math.random() * 1.5, vz: Math.sin(a) * sp,
        life: 0.9, s0: 1.0, s1: 2.4, grav: 0.5, additive: false, op: 0.7,
      });
    }
    simToWorld(wx, wy, this.sv, 0.2);
    simToWorld(Math.sin(this.lastBearing) * 2, Math.cos(this.lastBearing) * 2, this.fwd);
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 3;
      this.debris.emit({
        x: this.sv.x, y: this.sv.y, z: this.sv.z,
        vx: Math.cos(a) * sp + this.fwd.x, vy: 3 + Math.random() * 4, vz: Math.sin(a) * sp + this.fwd.z,
        size: 0.5 + Math.random() * 0.6, color: DIRT[i % DIRT.length], life: 0.9 + Math.random() * 0.5,
      });
    }
    this.camera.shake(0.25);
  }

  /** 소품 하나가 부서졌다: 그 소품 색의 조각이 몸 높이 곳곳에서 튀어 떨어진다(초점 가까이일 때, 프레임 한도 안에서). */
  private readonly onPropBreak = (p: BrokenProp): void => {
    if (this.propDebrisBudget <= 0) return;
    if (Math.hypot(p.wx - this.stage.focusX, p.wy - this.stage.focusY) > PROP_DEBRIS_RANGE) return;
    const look = this.world?.propLook(p.kind);
    if (!look) return;
    const h = look.height * p.scale;
    const n = Math.min(this.propDebrisBudget, Math.max(4, Math.min(12, Math.round(3 + h * 1.2))));
    this.propDebrisBudget -= n;
    const big = Math.min(2.4, Math.max(0.7, h * 0.3));
    this.tint.setRGB(p.r, p.g, p.b);
    simToWorld(Math.sin(this.lastBearing) * 4, Math.cos(this.lastBearing) * 4, this.fwd);
    for (let i = 0; i < n; i++) {
      // 많이 쓰인 색일수록 자주(첫 색 절반, 나머지 나눠서)
      const c = look.colors[Math.random() < 0.5 ? 0 : Math.floor(Math.random() * look.colors.length)];
      this.color.setHex(c).multiply(this.tint).multiplyScalar(0.85 + Math.random() * 0.3);
      const a = Math.random() * Math.PI * 2, r = Math.random() * p.reach;
      simToWorld(p.wx + Math.cos(a) * r, p.wy + Math.sin(a) * r, this.sv, 0.3 + Math.random() * h * 0.9);
      const sp = 2 + Math.random() * 4;
      this.debris.emit({
        x: this.sv.x, y: this.sv.y, z: this.sv.z,
        vx: Math.cos(a) * sp + this.fwd.x, vy: 2 + Math.random() * 5, vz: Math.sin(a) * sp + this.fwd.z,
        size: big * (0.6 + Math.random() * 0.8), color: this.color.getHex(), life: 1.1 + Math.random() * 0.7,
      });
    }
  };

  // ── 폭발 ──────────────────────────────────────────────────────

  private boom(wx: number, wy: number, radius: number, shake = true): void {
    let b: Boom;
    if (this.booms.length < MAX_BOOMS) {
      const group = new THREE.Group();
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), basic(0xff7a1a, false, 0.8));
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 2), basic(0xfff0a0, false, 1));
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 32), basic(0xffc040, false, 0.9));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;
      group.add(ball, core, ring);
      this.stage.origin.add(group);
      b = { group, ball, core, ring, life: 0, radius: 1 };
      this.booms.push(b);
    } else {
      b = this.booms[this.nextBoom];
      this.nextBoom = (this.nextBoom + 1) % MAX_BOOMS;
    }
    this.stage.place(b.group, wx, wy);
    b.group.visible = true;
    b.life = 0.55;
    b.radius = radius;
    if (shake) this.camera.shake(Math.min(0.7, 0.25 + radius * 0.06));
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2, sp = radius * (1 + Math.random());
      this.spawn(wx, wy, 0.8, Math.random() < 0.5 ? 0xff8a1a : 0x6a5a5a, {
        vx: Math.cos(a) * sp, vy: 2 + Math.random() * 3, vz: Math.sin(a) * sp,
        life: 0.7, s0: 1.4, s1: 2.6, grav: 1, additive: false, op: 0.8,
      });
    }
  }

  private updateBooms(dt: number): void {
    for (const b of this.booms) {
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.life <= 0) { b.group.visible = false; continue; }
      const k = 1 - b.life / 0.55;
      const grow = 1 - (1 - Math.min(1, k / 0.45)) ** 3;
      const r = b.radius * (0.3 + 0.7 * grow);
      b.ball.scale.set(r, r * 0.7, r);
      b.ball.position.y = r * 0.2;
      b.core.scale.setScalar(Math.max(0.001, r * 0.55 * (1 - k) ** 1.5));
      b.core.position.y = r * 0.3;
      b.ring.scale.setScalar(b.radius * (0.4 + k * 1.0));
      (b.ball.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - k) ** 2;
      (b.ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k);
      this.color.setHex(0xff7a1a).lerp(SMOKE, k);
      (b.ball.material as THREE.MeshBasicMaterial).color.copy(this.color);
    }
  }
}


/** 몬스터 몸 가운데쯤 높이(반경으로 어림). */
function monsterMidY(m: Monster): number {
  return 0.4 + m.radius * 1.3;
}
