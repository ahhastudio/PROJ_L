// 세계의 하나뿐인 용. 둥지에서 자고, 깨어 울부짖고, 집까지 날아오고, 맞아 떨어지는 것이 끊김 없이 한 몸으로 이어진다.
// 무엇을 할지는 게임이 정하고(sleep·wake·fly·fall) 여기서는 그 자리와 자세로 부드럽게 옮긴다.
import * as THREE from 'three';
import type { DragonSpot } from '../sim/dragon';
import { GAME_DATA } from '../sim/data';
import { ASLEEP, CRUISE, DragonModel, WINGSPAN, type DragonPose } from './dragon-model';
import { makeSmoke } from './ending/blaze';
import type { Stage } from './scene';
import { addOutline, toonMaterial } from './toon';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const HOME = GAME_DATA.wonders.find(w => w.id === 'dragon')!, FAR = Math.hypot(HOME.x, HOME.y), { hover: HOVER } = GAME_DATA.balance.dragon;
/** 둥지의 땅 높이(m). wonders.ts의 봉우리 위와 같다. */
export const NEST = 281;
/** 둥지와 하늘에서의 반쪽 날개 길이(m), 집 앞에서의 길이(m) */
const GREAT = 560, NEAR = 24;
/** 집에서 r m 떨어진 용의 반쪽 날개 길이. 멀리서는 제 크기로 다가오고, 가까워지면 집을 삼키지 않을 만큼만 커 보인다. */
export function dragonSpan(r: number): number {
  const k = clamp((r - HOVER) / 1900, 0, 1);
  return lerp(NEAR, GREAT, Math.pow(k, .82));
}
/** 나는 높이(m) */
export function dragonHeight(r: number): number { return dragonSpan(r) * .62 + (r - HOVER) * .03; }

/** 쓰러져 사라질 때까지(초) */
export const FALL_SECONDS = 2.9;
const CRASH = 1.5, POOF = 2.35;
type Mode = 'asleep' | 'waking' | 'flying' | 'falling' | 'staged' | 'gone';
type Numbers = Exclude<keyof DragonPose, 'eyes' | 'beat' | 't'>;
const RATE: Record<Numbers, number> = { power: 5, upright: 3.2, rear: 4.6, nod: 5, jaw: 9, glow: 8, curl: 3.4, roll: 6 };

export class DragonView {
  readonly model = new DragonModel();
  mode: Mode = 'asleep';
  /** 지금 자리(world 좌표, 원점 이동 전)와 반쪽 날개 길이 */
  readonly at = new THREE.Vector3();
  span = GREAT;
  /** 맞부딪치러 내려오는 정도 0..1. 게임이 프레임마다 정한다. */
  meet = 0;
  private readonly pose: DragonPose = { ...CRUISE, ...ASLEEP };
  private readonly want = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly gold: THREE.InstancedMesh;
  private readonly puffs: THREE.InstancedMesh;
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly e = new THREE.Euler();
  private spot: DragonSpot | null = null;
  private yaw = 0;
  private last = NaN;
  private clock = 0;
  /** 이 상태에 머문 시간(초) */
  private age = 0;
  private hurt = 9;
  private dive = 0;

  constructor(stage: Stage) {
    const coins = new THREE.InstancedMesh(new THREE.CylinderGeometry(.5, .5, .16, 9), toonMaterial(0xffc02a), 44);
    addOutline(coins, .06);
    this.gold = this.scatter(stage, coins);
    this.puffs = this.scatter(stage, makeSmoke(40, [0xfff4e0, 0xf0dcc4, 0xe2cbb8]));
    stage.origin.add(this.model.group);
    this.sleep();
  }

  private scatter(stage: Stage, m: THREE.InstancedMesh): THREE.InstancedMesh {
    m.frustumCulled = m.castShadow = m.visible = false;
    // 수백 미터 크기라 안개에 묻히지 않게 한다
    (m.material as THREE.MeshToonMaterial).fog = false;
    const line = m.children.at(-1) as THREE.Mesh, own = (line.material as THREE.Material).clone() as THREE.MeshBasicMaterial;
    own.onBeforeCompile = (line.material as THREE.Material).onBeforeCompile;
    own.customProgramCacheKey = (line.material as THREE.Material).customProgramCacheKey;
    own.fog = false;
    line.material = own;
    stage.origin.add(m);
    return m;
  }

  private to(mode: Mode): void { this.mode = mode; this.age = 0; this.from.copy(this.at); }

  /** 둥지에 웅크려 잔다. */
  sleep(): void {
    this.to('asleep');
    this.spot = null; this.hurt = 9; this.meet = this.dive = 0;
    Object.assign(this.pose, CRUISE, ASLEEP, { t: this.clock });
    this.model.haze.value = .45;
    this.model.group.visible = true;
    this.gold.visible = this.puffs.visible = false;
    this.settle();
  }

  /** 잡혔거나 다른 곳에 있다. */
  vanish(): void { this.to('gone'); this.spot = null; this.model.group.visible = this.gold.visible = this.puffs.visible = false; }

  /** 자다가 맞았다: 화들짝 놀라 일어나 울부짖는다. */
  wake(): void { if (this.mode === 'asleep') { this.to('waking'); this.hurt = 0; } }

  /** 날아오는 자리를 알려 준다. 처음 불리면(저장을 이어 할 때) 바로 그 자리에 있다. */
  fly(spot: DragonSpot): void {
    this.spot = spot;
    if (this.mode === 'flying' || this.mode === 'falling') return;
    if (this.mode === 'waking' && this.age < 2.4) return;
    const fresh = this.mode === 'gone' || (this.mode === 'asleep' && spot.k > .01);
    this.to('flying');
    this.model.group.visible = true;
    if (fresh) { this.age = 9; Object.assign(this.pose, CRUISE); this.settle(); }
  }

  /** 맞았지만 버틴다. */
  flinch(): void { if (this.mode === 'flying') this.hurt = 0; else this.wake(); }

  /** 쓰러진다: 빙글 돌며 떨어져 땅에 처박히고, 금화를 흩뿌리며 사라진다. */
  fall(): void { if (this.mode !== 'falling' && this.mode !== 'gone') { this.to('falling'); this.model.group.visible = true; } }

  /** 발밑 땅의 높이: 둥지 위에서는 산꼭대기다. */
  get base(): number { return Math.hypot(this.at.x - HOME.x, this.at.z + HOME.y) < 700 ? NEST : 0; }

  /** 별도 장면(dragon-raze.ts)이 몸을 직접 움직인다. */
  stage(): void { this.to('staged'); this.model.group.visible = true; }

  /** 화면 밖 계산 없이 지금 목표 자리로 옮긴다. */
  private settle(): void { this.aim(0); this.at.copy(this.want); this.place(); }

  /** 이 순간 있어야 할 자리를 want에 적는다. */
  private aim(dt: number): void {
    const u = this.span / WINGSPAN;
    if (this.mode === 'asleep' || !this.spot) {
      this.span = GREAT;
      this.want.set(HOME.x, NEST + .57 * GREAT / WINGSPAN + (this.mode === 'waking' ? smoothstep(this.age, .35, 1.1) * .62 * GREAT / WINGSPAN : 0), -HOME.y);
      this.yaw = this.mode === 'waking' ? smoothstep(this.age, .15, .8) * Math.PI / 2 : 0;
      return;
    }
    const { wx, wy, r } = this.spot, t = this.clock, S = this.span = dragonSpan(r), near = smoothstep(r, HOVER, HOVER + 500);
    this.dive += (this.meet - this.dive) * (1 - Math.exp(-7 * dt));
    const d = this.dive, back = (d * .42 + Math.max(0, 1 - Math.abs(this.hurt - .45) / .55) * .16) * S;
    // 좌우로 크게 흔들며 온다. 맞부딪칠 때는 똑바로 내려온다
    const sway = Math.sin(t * .43) * S * .30 * near * (1 - d), ux = wx / r, uy = wy / r;
    this.want.set(wx + ux * back + uy * sway, lerp(dragonHeight(r) + Math.sin(t * .8) * S * .05, u * .42, d), -(wy + uy * back - ux * sway));
    this.yaw = Math.PI / 2;
  }

  private place(): void {
    const g = this.model.group, heading = Math.atan2(-HOME.x, HOME.y);
    g.position.copy(this.at);
    // 잘 때는 옆구리를 집 쪽으로 두고 눕는다
    // 맞부딪칠 때는 머리부터 내리꽂아 턱이 공격 높이까지 온다
    g.rotation.set(this.mode === 'flying' ? .5 * this.dive : 0, heading - Math.PI / 2 + this.yaw, 0, 'YXZ');
    g.scale.setScalar(this.span / WINGSPAN);
  }

  update(t: number): void {
    const dt = Number.isNaN(this.last) ? 0 : clamp(t - this.last, 0, .1);
    this.last = t;
    if (this.mode === 'gone' || this.mode === 'staged') return;
    this.clock += dt; this.age += dt; this.hurt += dt;
    const p = this.pose, a = this.age;
    p.t = this.clock;
    if (this.mode === 'falling') { this.tumble(dt); return; }
    const to: Record<Numbers, number> = { power: 1, upright: 0, rear: 0, nod: 0, jaw: .1, glow: 0, curl: 0, roll: 0 };
    let eyes: DragonPose['eyes'] = 'open';
    if (this.mode === 'asleep') { to.curl = 1; to.power = 0; to.jaw = 0; eyes = 'shut'; }
    else if (this.mode === 'waking') {
      const roar = smoothstep(a, 1.05, 1.3);
      to.curl = a < .12 ? .9 : 0; to.upright = .75; to.rear = roar ? -.35 : .9; to.nod = roar ? -.18 : .1; to.jaw = roar || .2; to.power = roar ? .22 : .5;
      if (a < .6) eyes = 'wince';
      p.beat += dt * (roar ? 2.4 : .7);
    } else {
      const S = this.span, d = this.dive, home = 1 - smoothstep(this.spot?.r ?? 0, HOVER + 60, HOVER + 420);
      to.upright = Math.max(.16, .85 * home) * (1 - d); to.nod = .12 + .28 * home * (1 - d); to.power = lerp(1, .55, d);
      to.rear = -.95 * d; to.jaw = Math.max(.1, d); to.glow = d * .8;
      to.roll = Math.cos(this.clock * .43) * -.2 * (1 - home) * (1 - d);
      if (this.hurt < 1.25) { eyes = 'wince'; to.upright = 1; to.rear = .8; to.jaw = .9; to.nod = -.1; to.glow = 0; to.roll = Math.sin(this.hurt * 15) * .16 * (1.25 - this.hurt); }
      p.beat += dt * clamp(1.05 * (NEAR / S) ** .28, .4, 1.05) * (this.hurt < 1.25 ? 1.7 : 1);
    }
    for (const k of Object.keys(RATE) as Numbers[]) p[k] += (to[k] - p[k]) * (1 - Math.exp(-RATE[k] * dt));
    p.eyes = eyes;
    this.model.haze.value += ((this.mode === 'asleep' ? .45 : 0) - this.model.haze.value) * (1 - Math.exp(-3 * dt));
    this.aim(dt);
    // 상태가 바뀌면 있던 자리에서부터 새 길로 부드럽게 옮겨 간다
    const k = this.mode === 'flying' ? smoothstep(a, 0, 2.6) : 1;
    this.at.lerpVectors(this.from, this.want, k);
    this.model.pose(p);
    this.place();
  }

  private tumble(dt: number): void {
    const t = this.age, S = this.span, u = S / WINGSPAN, p = this.pose, g = this.model.group, lair = Math.hypot(this.from.x - HOME.x, this.from.z + HOME.y) < 460;
    // 둥지에서는 산비탈 옆으로, 하늘에서는 맞은 방향으로 밀려 떨어진다
    const len = Math.hypot(this.from.x, this.from.z), ux = this.from.x / len, uz = this.from.z / len, push = Math.min(t, CRASH) / CRASH * S * (lair ? .9 : .7), dx = lair ? -uz : ux, dz = lair ? ux : uz;
    const floor = (lair ? NEST : 0) + .5 * u, f = Math.min(1, t / CRASH), bounce = Math.max(0, Math.sin((t - CRASH) / .5 * Math.PI)) * (t < CRASH + .5 ? .12 : 0) * S;
    this.at.set(this.from.x + dx * push, lerp(this.from.y, floor, f * f) + Math.sin(Math.min(1, f * 1.15) * Math.PI) * S * .16 + bounce, this.from.z + dz * push);
    p.beat += dt * (t < CRASH ? 2.2 : 0);
    const to: Record<Numbers, number> = { power: t < CRASH ? .7 : .1, upright: .35, rear: t < CRASH ? .8 : -.7, nod: 0, jaw: .9, glow: 0, curl: 0, roll: 0 };
    for (const k of Object.keys(RATE) as Numbers[]) p[k] += (to[k] - p[k]) * (1 - Math.exp(-RATE[k] * dt));
    p.eyes = 'wince';
    this.model.pose(p);
    this.place();
    const spin = Math.min(1, t / (CRASH * .98)), turn = (1 - (1 - spin) ** 1.6) * (Math.PI * 2 + .5);
    g.rotateX(-.5 * Math.sin(spin * Math.PI)); g.rotateZ(turn);
    // 펑 하고 사라진다
    const gone = smoothstep(t, POOF, POOF + .2);
    g.scale.multiplyScalar(Math.max(.001, 1 - gone));
    g.visible = gone < 1;
    this.burst(t, S);
    if (t >= FALL_SECONDS + 1) this.vanish();
  }

  private burst(t: number, S: number): void {
    const { at, puffs, gold, m4, q, v, s, e } = this, y = at.y - .4 * S / WINGSPAN;
    const crash = t - CRASH, poof = t - POOF;
    puffs.visible = crash > 0 && crash < 2.2;
    for (let i = 0; puffs.visible && i < puffs.count; i++) {
      // 앞의 절반은 처박힐 때 낮게 퍼지는 흙먼지, 나머지는 사라질 때 피어오르는 연기
      const dust = i % 2 === 0, life = clamp((dust ? crash / 1.1 : poof / 1.2), 0, 1), a = i * 2.4, out = 1 - (1 - life) ** 3;
      const r = S * (dust ? .25 + .85 * out : .12 + .5 * out) * (.75 + .25 * Math.sin(i * 5.1)), size = S * (dust ? .17 : .27) * Math.sin(Math.PI * Math.pow(life, .45)) * (.7 + .3 * Math.sin(i * 3.3));
      v.set(at.x + Math.sin(a) * r, y + (dust ? size * .4 : S * (.1 + .5 * out * (.4 + .6 * Math.abs(Math.sin(i * 1.7))))), at.z + Math.cos(a) * r);
      puffs.setMatrixAt(i, m4.compose(v, q.setFromEuler(e.set(i, i * 2.3 + life, i * .7)), s.setScalar(Math.max(.001, size))));
    }
    puffs.instanceMatrix.needsUpdate = true;
    gold.visible = poof > 0 && poof < 1.5;
    for (let i = 0; gold.visible && i < gold.count; i++) {
      const a = i * 2.4, w = .5 + .5 * Math.abs(Math.sin(i * 12.9)), r = S * .9 * poof * w;
      v.set(at.x + Math.sin(a) * r, y + S * (1.9 * poof * (.7 + .5 * Math.abs(Math.sin(i * 7.7))) - 1.7 * poof * poof), at.z + Math.cos(a) * r);
      gold.setMatrixAt(i, m4.compose(v, q.setFromEuler(e.set(i + poof * 9, i * 2, poof * 7)), s.setScalar(S * .11 * (poof > 1.2 ? Math.max(.001, (1.5 - poof) / .3) : 1))));
    }
    gold.instanceMatrix.needsUpdate = true;
  }
}
