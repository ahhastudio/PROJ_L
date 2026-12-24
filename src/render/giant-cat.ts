// 거인의 고양이: 뼈 사이에서 자다가 맞으면 깨고, 마당 너머에 앉아 기다리다 가득 모아 쏜 공격을 통통 뛰며 쫓는다.
// 실컷 놀고 나면 대검을 물어다 놓고 펑 작아진다(그다음은 yard-cat.ts의 집고양이). 무엇을 할지는 게임이 정한다.
import * as THREE from 'three';
import { WONDERS } from './wonders';
import type { CatEyes, CatModel, CatPose } from './cat-model';
import { makeSmoke } from './ending/blaze';
import { box, cone, cyl, merge, part } from './models';
import { addOutline, toonMaterial } from './toon';
import { CAT_SHOT } from '../chase';
import { loadCat, turnTo } from './yard-cat';
import type { CatSkin } from '../sim/cat-skins';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const BONES = WONDERS.find(w => w.id === 'bones')!;
/** 몸 크기: 뼈 사이에서 만난 그 크기 그대로 마당 너머에 앉고 공격을 쫓는다. 집고양이는 이만큼 커져서 쫓는다 */
const GIANT = 79, HOUSE_RUN = 26;
/** 마당에서 기다리는 거리(m)와, 겨눈 쪽에서 비켜 앉는 각 */
const WAIT = 940, ASIDE = .33;
/** 쫓을 때 옆으로 비킨 거리, 끝난 자리를 덮칠 때 넘어가는 거리(몸 크기의 배수), 네 발을 구르는 빠르기(번/초) */
const BESIDE = .8, PAST = .9, STRIDE = 3.7;
/** 쫓는 한 바퀴(초): 다다다 달리다가, 노려보며 씰룩이고, 덮쳤다가 놓치고, 앞으로 한 바퀴 구른다 */
const READY = 1.15, SWIPE = 1.38, TUMBLE = 1.9, CYCLE = 2.5;
/** 마당에서 한 번 뛰는 시간(초)과 높이(m), 달리면서 발밑을 밟는 간격(초) */
const HOP = .44, HIGH = 120, STOMP = .58;
const GIFT_AT = 740;
/** 깨어나는 장면의 길이(초) */
export const WAKE_SECONDS = 3.4;
/** 끝까지 쫓아간 뒤 덮치고 앉는 시간(초) */
export const POUNCE_SECONDS = 2.5;
const POUNCE = .62, GIFT = { drop: .55, poof: 2.3, lift: 3.1, end: 3.9 };
type Mode = 'gone' | 'asleep' | 'waking' | 'waiting' | 'hopping' | 'chasing' | 'pouncing' | 'giving';

/** 기다리는 자리: 겨눈 쪽 바로 앞은 비우고 화면 안에 앉는다. 이미 잘 보이면 그대로 둔다. */
export function waitingAt(now: number, aim: number): number {
  const off = turnTo(aim, now), side = off < 0 ? -1 : 1;
  return Math.abs(off) > .14 && Math.abs(off) < .62 ? now : aim + side * ASIDE;
}

/** 뛰는 한 번(0..1)의 높이 몫, 자세, 앞뒤 기울기 */
export function hopAt(f: number): { up: number; pose: CatPose; tilt: number } {
  return { up: Math.sin(Math.PI * f), pose: f < .1 || f > .9 ? 'crouch' : 'leap', tilt: -.34 * Math.cos(Math.PI * f) };
}

export interface Lead { ox: number; oy: number; bearing: number; wx: number; wy: number }

function greatsword(): THREE.Mesh {
  const steel = 0xc9d3dc, edge = 0xf2f6f8, wood = 0x7a4a2c, gold = 0xffc33c;
  const m = new THREE.Mesh(merge([
    part(box(.44, 3.3, .13), steel, { y: 2.35 }), part(box(.09, 3.2, .17), edge, { y: 2.4 }),
    part(cone(.31, .55, 4), steel, { y: .45, rx: Math.PI, ry: Math.PI / 4, sz: .34 }),
    part(box(1.7, .24, .28), gold, { y: 4.1 }), part(cyl(.12, .12, .95, 10), wood, { y: 4.66 }),
    part(new THREE.IcosahedronGeometry(.23, 1), gold, { y: 5.2 }), part(new THREE.OctahedronGeometry(.24), 0x2fb6a8, { y: 4.1, z: .15, sz: .5 }),
  ]), toonMaterial(0xffffff, { vertexColors: true }));
  addOutline(m, .045);
  m.visible = false;
  return m;
}

/** 발을 디딘 자리에서 피어오르는 먼지 */
export class Dust {
  readonly mesh = makeSmoke(48, [0xfff4e0, 0xf0dcc4, 0xe2cbb8]);
  private readonly puffs = Array.from({ length: 48 }, () => ({ t: 9, life: 1, x: 0, z: 0, a: 0, size: 0, rise: 0 }));
  private next = 0;
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor() { this.mesh.visible = false; }

  burst(x: number, z: number, size: number, count: number, rise = .35): void {
    for (let i = 0; i < count; i++) {
      Object.assign(this.puffs[this.next++ % this.puffs.length], { t: 0, life: .6 + .5 * ((i * .618) % 1), x, z, a: i / count * Math.PI * 2 + this.next, size: size * (.7 + .5 * ((i * .37) % 1)), rise: size * rise * (1 + 2.2 * ((i * .73) % 1)) });
    }
  }

  update(dt: number): void {
    let any = false;
    this.puffs.forEach((o, i) => {
      o.t += dt;
      const u = o.t / o.life;
      if (u >= 1) this.s.setScalar(0);
      else {
        any = true;
        const out = o.size * (1 + 2.6 * (1 - (1 - u) ** 3));
        this.p.set(o.x + Math.sin(o.a) * out, o.rise * u + o.size * .3, o.z + Math.cos(o.a) * out);
        this.s.setScalar(o.size * Math.min(1, u * 9) * (1 - u) ** .7);
      }
      this.mesh.setMatrixAt(i, this.m4.compose(this.p, this.q, this.s));
    });
    this.mesh.visible = any;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** 귀를 쫑긋했다가 다시 자기까지(초) */
export const STIR = 1.7;

export class GiantCat {
  /** 자세를 바꾸는 몸. 앞은 +z */
  private readonly rig = new THREE.Group();
  private readonly shade = new THREE.Mesh(new THREE.CircleGeometry(1.75, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x23331f, transparent: true, opacity: .3, depthWrite: false }));
  private readonly sword = greatsword();
  private readonly dust = new Dust();
  private model?: CatModel;
  private skin: CatSkin = 'ginger';
  private loading = false;
  private retry = 0;
  private mode: Mode = 'gone';
  /** 이 상태에 머문 시간과 전체 시각(초) */
  private age = 0;
  private clock = 0;
  /** 발밑(화면 좌표, 원점 이동 전)과 땅에서 뜬 높이 */
  private readonly at = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private yaw = 0;
  private size = GIANT;
  /** 쫓는 동안의 크기 */
  private big = GIANT;
  private tilt = 0;
  private squash = 0;
  private look: { pose: CatPose; eyes?: CatEyes } = { pose: 'sit' };
  /** 기다리는 방위, 뛰는 횟수, 씰룩임이 남은 시간 */
  private spot = 0;
  private hops = 1;
  private excited = 0;
  private restless = 0;
  private hopNo = 0;
  private gap = 0;
  private side = 1;
  /** 구른 각(배를 축으로), 좌우로 기운 각, 늘어난 정도, 발을 구른 횟수 */
  private roll = 0;
  private lean = 0;
  private stretch = 0;
  private stride = 0;
  private shown = true;
  private then: Mode = 'waiting';
  /** 발을 디뎠다(sim 좌표, 밟는 반지름) */
  onLand?: (wx: number, wy: number, radius: number, hard: boolean) => void;
  onVoice?: (kind: 'meow' | 'purr' | 'pounce' | 'poof') => void;
  /** 대검을 내려놓았다 */
  onGift?: () => void;

  constructor(origin: THREE.Group) {
    this.shade.renderOrder = -1;
    this.rig.rotation.order = 'YXZ';
    this.rig.visible = this.shade.visible = false;
    origin.add(this.rig, this.shade, this.sword, this.dust.mesh);
  }

  get giving(): boolean { return this.mode === 'giving' || (this.mode === 'hopping' && this.then === 'giving'); }
  get state(): Mode { return this.mode; }
  /** 화면 안에서 기술을 쫓고 있다. 카메라가 멀리 물러나 둘을 함께 담는다. */
  get running(): boolean { return this.shown && (this.mode === 'pouncing' || (this.mode === 'chasing' && this.hopNo >= 0)); }
  /** 쫓을 때의 크기와, 기술의 어느 쪽에서 뛰는지(-1 왼쪽, 1 오른쪽) */
  get stature(): number { return this.big; }
  get flank(): number { return this.side; }
  /** 카메라를 보는 몸의 방향. 카메라는 앞쪽 옆에서 얼굴을 본다 */
  private toCamera(bearing: number): number { return -(bearing + this.side * CAT_SHOT.yaw); }

  private go(mode: Mode): void { this.mode = mode; this.age = 0; this.roll = this.lean = this.stretch = 0; }
  private place(bearing: number, r: number, x = 0, y = 0): THREE.Vector3 { return new THREE.Vector3(x + Math.sin(bearing) * r, 0, -(y + Math.cos(bearing) * r)); }

  private wear(skin: CatSkin): void { if (this.skin !== skin) { this.skin = skin; this.model?.setSkin(skin); } }

  gone(): void { this.wear('ginger'); this.go('gone'); this.sword.visible = false; }

  /** 뼈 사이에서 잔다. */
  sleep(): void {
    if (this.mode === 'asleep') return;
    this.go('asleep');
    this.size = GIANT; this.tilt = this.squash = 0;
    this.yaw = Math.atan2(-BONES.x, BONES.y);
    this.den(62, 8, this.at);
    this.sword.visible = false;
  }
  /** 뼈의 제 좌표(옆, 집 쪽 앞)를 화면 좌표로 */
  private den(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), k = BONES.size;
    return out.set(BONES.x + k * (x * c + z * s), 6 * k, -BONES.y + k * (z * c - x * s));
  }

  wake(): void { if (this.mode === 'asleep') this.go('waking'); }

  /** 깨우지 못하는 공격이 뼈를 때렸다: 귀를 쫑긋하고 실눈을 떴다가 다시 잔다. */
  stir(): void { if (this.mode === 'asleep' && this.stirred > STIR) this.stirred = 0; }

  /** 마당에 와 있다. from: 이 방위의 먼 곳에서 뛰어온다(없으면 이미 앉아 있다) */
  stay(aim: number, from?: number): void {
    if (this.giving) return;
    this.sword.visible = false;
    this.size = GIANT;
    if (from === undefined) {
      if (this.mode === 'waiting' || (this.mode === 'hopping' && this.then === 'waiting')) return;
      this.spot = aim + ASIDE;
      this.at.copy(this.place(this.spot, WAIT));
      this.yaw = -this.spot;
      this.go('waiting');
      return;
    }
    this.at.copy(this.place(from, 3300));
    this.spot = waitingAt(from, aim);
    this.leapTo(this.place(this.spot, WAIT), 4, 'waiting');
  }

  /** 대검을 물고 온다. 마당에 있을 때 시작한다. */
  bring(aim: number): void {
    this.size = GIANT;
    this.spot = aim;
    this.at.copy(this.place(aim, 3600));
    this.leapTo(this.place(aim, GIFT_AT), 5, 'giving');
  }

  private leapTo(to: THREE.Vector3, hops: number, then: Mode): void {
    this.from.copy(this.at).setY(0);
    this.to.copy(to);
    this.hops = hops; this.hopNo = 0; this.then = then;
    this.go('hopping');
  }

  /** 덜 모은 공격: 엉덩이를 씰룩거리다 만다. */
  tease(): void { this.excited = 1.35; }

  /** 마당의 한 프레임. keen: 기를 모으는 중 */
  yard(dt: number, aim: number, keen: boolean): void {
    if (this.mode === 'giving') { this.give(); return; }
    if (this.mode !== 'waiting') return;
    this.excited = keen ? Math.max(this.excited, .3) : Math.max(0, this.excited - dt);
    const eager = this.excited > 0;
    // 씰룩일 때는 나갈 쪽을 노려보고, 아니면 용사를 바라본다
    this.face(eager ? Math.PI - aim : -this.spot, dt, 16);
    this.look = eager ? { pose: 'crouch', eyes: 'play' } : this.clock % 19 > 15 ? { pose: 'loaf' } : { pose: 'sit', eyes: 'play' };
    const want = waitingAt(this.spot, aim);
    this.restless = want === this.spot || eager ? 0 : this.restless + dt;
    if (this.restless < .3) return;
    this.restless = 0;
    const turn = Math.abs(turnTo(this.spot, want));
    this.spot = want;
    this.leapTo(this.place(want, WAIT), Math.min(5, Math.max(1, Math.round(turn * WAIT / 440))), 'waiting');
  }

  private face(yaw: number, dt: number, rate: number): void { this.yaw += turnTo(this.yaw, yaw) * (1 - Math.exp(-rate * dt)); }

  /** 가득 모은 공격이 나갔다: 앉은 자리에서 노려보다 지나가면 뛰쳐나간다. home: 이 자리의 집고양이가 커지며 나간다 */
  launch(l: Lead, home?: { wx: number; wy: number; size: number; skin: CatSkin }): void {
    if (this.giving || (this.mode === 'gone' && !home)) return;
    this.wear(home?.skin ?? 'ginger');
    if (home) this.at.set(home.wx, 0, -home.wy);
    else if (this.mode !== 'waiting' && this.mode !== 'hopping') { this.at.copy(this.place(l.bearing + ASIDE, WAIT, l.ox, l.oy)); }
    this.at.y = 0;
    const { d, x } = this.local(l, this.at.x, -this.at.z);
    this.side = x < 0 ? -1 : 1;
    this.gap = Math.max(d, 40);
    this.size = home?.size ?? GIANT;
    this.big = home ? HOUSE_RUN : GIANT;
    this.hopNo = -1;
    this.go('chasing');
  }

  private local(l: Lead, wx: number, wy: number): { d: number; x: number } {
    const s = Math.sin(l.bearing), c = Math.cos(l.bearing), dx = wx - l.ox, dy = wy - l.oy;
    return { d: dx * s + dy * c, x: dx * c - dy * s };
  }

  /** 기술을 뒤에서 쫓아 뛴다. flying: 아직 날아가는 중, shown: 신수 장면처럼 고양이가 끼면 안 되는 때는 거짓 */
  chase(dt: number, l: Lead, flying: boolean, shown: boolean): void {
    this.shown = shown;
    if (this.mode !== 'chasing' && this.mode !== 'pouncing') return;
    const s = Math.sin(l.bearing), c = Math.cos(l.bearing), lead = this.local(l, l.wx, l.wy);
    if (this.mode === 'chasing') {
      const here = this.local(l, this.at.x, -this.at.z);
      this.face(Math.PI - l.bearing, dt, 18);
      if (!flying && this.hopNo < 0) { this.look = { pose: 'crouch', eyes: 'play' }; return; }
      if (!flying) {
        // 다한 자리를 덮친다
        this.from.copy(this.at).setY(0);
        const d = lead.d + PAST * this.big;
        this.to.set(l.ox + s * d, 0, -(l.oy + c * d));
        this.go('pouncing');
        return;
      }
      if (this.hopNo < 0) {
        // 기술이 곁에 올 때까지는 웅크리고 씰룩인다
        this.look = { pose: 'crouch', eyes: 'play' };
        if (lead.d < this.gap) return;
        this.hopNo = 0; this.age = 0; this.gap = here.d - lead.d;
        this.onVoice?.('pounce');
      }
      this.scamper(dt, l, lead, here, shown);
      return;
    }
    const u = Math.min(1, this.age / POUNCE);
    if (u < 1) {
      this.at.lerpVectors(this.from, this.to, u);
      const h = hopAt(u);
      this.at.y = h.up * 1.1 * this.size; this.stretch = h.up; this.tilt = h.tilt; this.look = { pose: 'leap', eyes: 'play' };
      this.hopNo = -2;
      return;
    }
    if (this.hopNo === -2) { this.hopNo = -3; this.at.copy(this.to); this.tilt = this.stretch = 0; if (shown) this.land(true); }
    // 앞발 밑을 들여다보고, 아무것도 없으니 이쪽을 보며 갸우뚱하다가 웃는다
    const t = this.age - POUNCE, asks = t > .55;
    this.face(asks ? this.toCamera(l.bearing) : Math.PI - l.bearing, dt, 12);
    this.tilt = asks ? 0 : .1 * Math.sin(Math.min(1, t / .3) * Math.PI / 2);
    this.lean += ((asks && t < 1.6 ? .16 * this.side : 0) - this.lean) * (1 - Math.exp(-9 * dt));
    this.look = asks ? { pose: 'sit', eyes: t < 1.15 ? 'play' : 'glad' } : { pose: 'crouch', eyes: 'play' };
    if (asks && this.hopNo === -3) { this.hopNo = -4; this.squash = .6; if (shown) this.onVoice?.('meow'); }
  }

  /** 다다다 쫓다가 덮치고, 놓치고 구르고, 다시 쫓는다. */
  private scamper(dt: number, l: Lead, lead: { d: number; x: number }, here: { x: number }, shown: boolean): void {
    const s = Math.sin(l.bearing), c = Math.cos(l.bearing), a = this.age % CYCLE, k = this.big, was = (this.age - dt) % CYCLE;
    // 기술보다 뒤처진 거리와 옆자리(몸 크기의 배수)
    let gap: number, x = BESIDE, up = 0;
    this.tilt = this.lean = this.stretch = this.roll = 0;
    if (a < READY) {
      const step = Math.sin(this.stride * 2 * Math.PI);
      gap = lerp(-4.3, -3.3, a / READY);
      up = .2 * Math.abs(step); this.lean = .1 * step; this.tilt = .06 * Math.sin(this.stride * 4 * Math.PI);
      this.look = { pose: 'walk', eyes: 'play' };
    } else if (a < SWIPE) {
      gap = -3.7; this.stretch = -.6;
      this.look = { pose: 'crouch', eyes: 'play' };
    } else if (a < TUMBLE) {
      const h = hopAt((a - SWIPE) / (TUMBLE - SWIPE));
      gap = -1.3; x = .25; up = .95 * h.up; this.tilt = h.tilt; this.stretch = h.up;
      this.look = { pose: 'leap', eyes: 'play' };
    } else {
      const u = (a - TUMBLE) / (CYCLE - TUMBLE);
      gap = -4.3; up = .3 * Math.abs(Math.sin(2 * Math.PI * u)) * (1 - u);
      this.roll = 2 * Math.PI * (1 - (1 - u) ** 1.6);
      this.look = { pose: 'loaf', eyes: 'shut' };
    }
    this.stride += dt * STRIDE;
    const ease = 1 - Math.exp(-(a >= SWIPE ? 7 : 4) * dt);
    this.gap += (gap * k - this.gap) * ease;
    this.size += (k - this.size) * ease;
    // 얼굴이 보이게 몸을 카메라 쪽으로 조금 튼다
    this.face(Math.PI - l.bearing + this.side * .3, dt, 12);
    const d = lead.d + this.gap, w = here.x + (this.side * x * k + lead.x * .5 - here.x) * ease;
    this.at.set(l.ox + s * d + c * w, up * this.size, -(l.oy + c * d - s * w));
    const n = Math.floor(this.age / STOMP);
    if (n > this.hopNo) { this.hopNo = n; if (shown) this.land(false, .35); }
    // 놓치고 땅에 떨어질 때와 다 구르고 일어설 때 말랑하게 눌린다
    if (was < TUMBLE && a >= TUMBLE || a < was) { this.squash = 1; this.dust.burst(this.at.x, this.at.z, this.size * .5, 9); }
    if (was < SWIPE && a >= SWIPE && shown) this.onVoice?.('pounce');
  }

  private land(hard: boolean, squash = 1): void {
    this.squash = Math.max(this.squash, squash);
    this.dust.burst(this.at.x, this.at.z, this.size * .55, hard ? 16 : 7);
    this.onLand?.(this.at.x, -this.at.z, Math.max(34, this.size * (hard ? 1.6 : 1.1)), hard);
  }

  private waking(dt: number): void {
    const t = this.age, passed = (at: number) => t >= at && t - dt < at;
    this.look = t < .6 ? { pose: 'curl', eyes: 'shut' } : t < 1.2 ? { pose: 'loaf', eyes: 'lazy' } : t < 2.05 ? { pose: 'sit', eyes: 'play' } : { pose: 'crouch', eyes: 'play' };
    if (passed(.6)) this.squash = .6;
    if (passed(1.2)) { this.squash = 1; this.onVoice?.('meow'); }
    // 뼈 밖으로 나와 앉았다가 카메라를 넘어 집으로 뛴다
    const out = smoothstep(t, 1.0, 1.24), go = clamp((t - 2.75) / (WAKE_SECONDS - 2.75), 0, 1);
    this.den(62 - 40 * out, 8 + 190 * out + 640 * go, this.at);
    this.at.y = lerp(6 * BONES.size, 0, out) + 60 * Math.sin(Math.PI * out) + 420 * Math.sin(Math.PI * .5 * go);
    this.tilt = go > 0 ? -.3 : 0;
    if (go > 0) this.look = { pose: 'leap', eyes: 'play' };
    if (passed(2.75)) this.onVoice?.('pounce');
  }

  private give(): void {
    const t = this.age, passed = (at: number) => t >= at && this.last < at;
    this.look = t < GIFT.drop + .35 ? { pose: 'crouch', eyes: 'play' } : { pose: 'sit', eyes: 'glad' };
    this.yaw = -this.spot;
    if (passed(GIFT.drop)) { this.dust.burst(this.sword.position.x, this.sword.position.z, 9, 12); this.squash = .5; this.onGift?.(); }
    if (passed(GIFT.drop + .5)) this.onVoice?.('purr');
    if (passed(GIFT.poof)) { this.dust.burst(this.at.x, this.at.z, GIANT * .95, 26, 1.5); this.onVoice?.('poof'); }
    this.size = GIANT * (1 - smoothstep(t, GIFT.poof, GIFT.poof + .22));
    this.last = t;
    if (t >= GIFT.end) this.gone();
  }
  private last = 0;
  private stirred = 9;

  /** 물었다가, 떨어뜨려 땅에 꽂고, 용사에게 날아간다. */
  private carry(): void {
    this.sword.visible = this.giving;
    if (!this.giving) return;
    const o = this.sword, t = this.mode === 'giving' ? this.age : -1, c = Math.cos(this.yaw), s = Math.sin(this.yaw), k = GIANT;
    const mouth = this.mode === 'giving' || this.look.pose === 'crouch' ? [1.05, 2.72] : [2.15, 2.62];
    const hold = new THREE.Vector3(this.at.x + k * (mouth[1] * s + 2.9 * c), this.at.y + k * mouth[0], this.at.z + k * (mouth[1] * c - 2.9 * s));
    const fall = clamp(t / GIFT.drop, 0, 1), lift = smoothstep(t, GIFT.lift, GIFT.end);
    const stuck = new THREE.Vector3(this.at.x + k * (2.3 * s + 3.1 * c), -k * .62, this.at.z + k * (2.3 * c - 3.1 * s));
    o.position.lerpVectors(hold, stuck, fall);
    o.position.y += k * 3.4 * Math.sin(Math.PI * fall);
    o.position.x *= 1 - lift; o.position.z *= 1 - lift;
    o.position.y += lift * 14 + 60 * Math.sin(Math.PI * lift);
    o.rotation.set(0, this.yaw + lift * 14, (1 - fall) * Math.PI / 2 + fall * (1 - fall) * 12 + .1 * fall, 'YXZ');
    o.scale.setScalar(k * .86 * (1 - .97 * lift));
  }

  /** near: 보고 있는 자리(sim 좌표). 먼 곳에서 자는 고양이는 그리지 않는다. */
  update(dt: number, fx: number, fy: number, visible: boolean): void {
    this.clock += dt; this.age += dt;
    this.dust.update(dt);
    this.stirred += dt;
    // 웅크린 채 귀와 한쪽 눈만 움직인다
    if (this.mode === 'asleep') this.look = { pose: 'curl', eyes: this.stirred > .35 && this.stirred < STIR - .5 ? 'lazy' : 'shut' };
    if (this.mode === 'waking') this.waking(dt);
    if (this.mode === 'hopping') this.hop();
    if (this.mode !== 'chasing' && this.mode !== 'pouncing') this.shown = true;
    this.squash = Math.max(0, this.squash - dt * 4.5);
    const near = Math.hypot(this.at.x - fx, -this.at.z - fy) < (this.mode === 'asleep' || this.mode === 'waking' ? 3800 : 9000);
    const on = this.mode !== 'gone' && visible && this.shown && near && this.size > .1;
    // 깨어나는 순간에 없지 않도록 시작하고 조금 뒤에 미리 불러 둔다
    if (!this.model && this.mode !== 'gone' && (on || this.clock > 6)) this.load(dt);
    this.rig.visible = on && !!this.model;
    this.shade.visible = this.rig.visible && this.mode !== 'asleep';
    this.dust.mesh.visible &&= visible;
    this.carry();
    this.sword.visible &&= visible;
    if (!this.rig.visible) return;
    const flat = (this.running ? .3 : .17) * Math.sin(this.squash * Math.PI) * this.squash, long = this.stretch;
    this.rig.position.copy(this.at);
    if (this.roll) {
      // 발밑이 아니라 배를 축으로 구른다
      const r = 1.3 * this.size, back = -r * Math.sin(this.roll);
      this.rig.position.x += Math.sin(this.yaw) * back; this.rig.position.y += r * (1 - Math.cos(this.roll)); this.rig.position.z += Math.cos(this.yaw) * back;
    }
    this.rig.rotation.set(this.tilt + this.roll, this.yaw, this.lean);
    this.rig.scale.set(this.size * (1 + flat * .6 - long * .07), this.size * (1 - flat - long * .07), this.size * (1 + flat * .6 + long * .2));
    this.shade.position.set(this.at.x, .4, this.at.z);
    this.shade.scale.setScalar(this.size * (1 - .45 * clamp(this.at.y / (this.size * 3), 0, 1)));
    const chasing = this.mode === 'chasing' && this.hopNo >= 0;
    this.model!.wiggle = chasing ? 2.4 : 1;
    this.model!.scurry = chasing ? 1.7 : 1;
    this.model!.pose(this.look.pose, this.clock, this.look.eyes, chasing ? this.stride : undefined);
    if (this.mode === 'asleep' && this.stirred < STIR) this.model!.perk(Math.max(0, Math.sin(this.stirred / STIR * Math.PI)) * (.6 + .4 * Math.sin(this.stirred * 34)));
  }

  private hop(): void {
    const total = this.hops * HOP, u = Math.min(1, this.age / total), f = u * this.hops, n = Math.floor(f), h = hopAt(f % 1);
    this.at.lerpVectors(this.from, this.to, u);
    this.at.y = h.up * HIGH; this.tilt = h.tilt; this.look = { pose: h.pose, eyes: 'play' };
    const dx = this.to.x - this.from.x, dz = this.to.z - this.from.z;
    this.yaw = Math.atan2(dx, dz);
    if (n > this.hopNo && u < 1) { this.hopNo = n; this.squash = 1; this.dust.burst(this.at.x, this.at.z, this.size * .4, 5); }
    if (u < 1) return;
    this.at.copy(this.to); this.tilt = 0; this.squash = 1; this.last = 0;
    this.dust.burst(this.at.x, this.at.z, this.size * .4, 7);
    this.go(this.then);
  }

  private load(dt: number): void {
    if (!this.loading && (this.retry -= dt) <= 0) void this.prepare();
  }

  /** 모델을 받아 둔다(로딩 때 미리 부른다). 못 받으면 나중에 다시 해 본다. */
  prepare(): Promise<void> {
    this.loading = true;
    return loadCat().then(cat => { this.model = cat; cat.setSkin(this.skin); this.rig.add(cat.group); }).catch(() => { this.retry = 10; }).finally(() => { this.loading = false; });
  }
}
