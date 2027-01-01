// 거인의 고양이: 뼈 사이에서 자다가 검사의 풀차지에 깨면, 곁에 꽂혀 있던 거인의 대검을 뽑아 물고 집으로 걸어온다.
// 검을 내려놓으면 펑 작아진다(그다음은 yard-cat.ts의 집고양이).
import * as THREE from 'three';
import { WONDERS } from './wonders';
import type { CatEyes, CatModel, CatPose } from './cat-model';
import { makeSmoke } from './ending/blaze';
import { greatsword, SWORD_GRIP, SWORD_MIDDLE } from './greatsword';
import { loadCat, turnTo } from './yard-cat';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const BONES = WONDERS.find(w => w.id === 'bones')!;
/** 몸 크기. 뼈 사이에서도 집 근처에서도 같다 */
const SIZE = 20;
/** 걸어오는 빠르기(모형 단위/초). 조종할 때의 어슬렁걸음(4.5)보다 조금 잰 걸음이다 */
const WALK = 5.4;
/** 다 와서 발을 모으고 서 있는 시간(초) */
const STAND = .35;
/** 검을 내려놓는 거리(m), 걸어오기 시작하는 거리(m) */
const GIFT_AT = 235, FROM = 680;
/** 뼈 옆에 꽂힌 대검의 크기와 자리(뼈의 제 좌표), 그것이 뽑히는 때(초) */
const PLANTED = 78, STUCK = [150, 132] as const, PULL = 1.5;
const FRONT = new THREE.Vector3(0, 0, 1), UP = new THREE.Vector3(0, 1, 0);
const spin = (axis: THREE.Vector3, a: number): THREE.Quaternion => new THREE.Quaternion().setFromAxisAngle(axis, a);
const GIFT = { drop: .55, poof: 2.3, lift: 3.1, end: 3.9 };
/** 깨어나는 장면의 길이(초)와 검을 무는 때 */
export const WAKE_SECONDS = 3.4;
const BITE = 2.05;
type Mode = 'gone' | 'asleep' | 'waking' | 'walking' | 'giving';

/** 뛰는 한 번(0..1)의 높이 몫, 자세, 앞뒤 기울기 */
export function hopAt(f: number): { up: number; pose: CatPose; tilt: number } {
  return { up: Math.sin(Math.PI * f), pose: f < .1 || f > .9 ? 'crouch' : 'leap', tilt: -.34 * Math.cos(Math.PI * f) };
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
  private readonly rig = new THREE.Group();
  private readonly shade = new THREE.Mesh(new THREE.CircleGeometry(1.75, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x23331f, transparent: true, opacity: .3, depthWrite: false }));
  private readonly sword = greatsword();
  private readonly dust = new Dust();
  private model?: CatModel;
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
  private tilt = 0;
  private squash = 0;
  private size = SIZE;
  private look: { pose: CatPose; eyes?: CatEyes } = { pose: 'sit' };
  /** 검을 내려놓을 방위 */
  private spot = 0;
  /** 입에 물린 검의 가운데와 방향. 떨어뜨리기 시작하면 그대로 멈춘다 */
  private readonly holdAt = new THREE.Vector3();
  private readonly holdWay = new THREE.Quaternion();
  private readonly m4 = new THREE.Matrix4();
  /** 걷는 빠르기(모형 단위/초), 디딘 앞발의 수, 다 와서 선 시간(초) */
  private speed = 0;
  private steps = 0;
  private stood = 0;
  private last = 0;
  private stirred = 9;
  /** 발을 디뎠다. 걸을 때는 약하다(0..1) */
  onLand?: (force: number) => void;
  onVoice?: (kind: 'meow' | 'purr' | 'pounce' | 'poof') => void;
  /** 대검을 내려놓았다 */
  onGift?: () => void;

  constructor(private readonly origin: THREE.Group) {
    this.shade.renderOrder = -1;
    this.rig.rotation.order = 'YXZ';
    this.rig.visible = this.shade.visible = false;
    origin.add(this.rig, this.shade, this.sword, this.dust.mesh);
  }

  /** 대검을 물고 오거나 내려놓는 중 */
  get giving(): boolean { return this.mode === 'giving' || this.mode === 'walking'; }
  get state(): Mode { return this.mode; }

  private go(mode: Mode): void { this.mode = mode; this.age = 0; }
  private place(bearing: number, r: number, out: THREE.Vector3): THREE.Vector3 { return out.set(Math.sin(bearing) * r, 0, -Math.cos(bearing) * r); }

  gone(): void { this.go('gone'); this.sword.visible = false; this.size = SIZE; }

  /** 뼈 사이에서 잔다. */
  sleep(): void {
    if (this.mode === 'asleep') return;
    this.go('asleep');
    this.tilt = this.squash = 0;
    this.yaw = Math.atan2(-BONES.x, BONES.y);
    this.den(62, 8, this.at);
  }
  /** 뼈의 제 좌표(옆, 집 쪽 앞)를 화면 좌표로 */
  private den(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), k = BONES.size;
    return out.set(BONES.x + k * (x * c + z * s), 6 * k, -BONES.y + k * (z * c - x * s));
  }

  wake(): void { if (this.mode === 'asleep') this.go('waking'); }

  /** 깨우지 못하는 공격이 뼈를 때렸다: 귀를 쫑긋하고 실눈을 떴다가 다시 잔다. */
  stir(): void { if (this.mode === 'asleep' && this.stirred > STIR) this.stirred = 0; }

  /** 대검을 물고 뼈 쪽에서 성큼성큼 걸어온다. 마당에 있을 때 시작한다. */
  bring(aim: number): void {
    this.spot = aim;
    this.place(aim + clamp(turnTo(aim, Math.atan2(BONES.x, BONES.y)), -.5, .5), FROM, this.from);
    this.place(aim, GIFT_AT, this.to);
    this.at.copy(this.from);
    this.tilt = this.squash = this.stood = 0; this.speed = WALK; this.size = SIZE;
    this.yaw = Math.atan2(this.to.x - this.from.x, this.to.z - this.from.z);
    this.steps = Math.floor((this.model?.gait.phase ?? 0) * 2);
    this.go('walking');
  }

  /** 마당의 한 프레임 */
  yard(): void { if (this.mode === 'giving') this.give(); }

  private waking(dt: number): void {
    const t = this.age, passed = (at: number) => t >= at && t - dt < at;
    this.look = t < .6 ? { pose: 'curl', eyes: 'shut' } : t < 1.2 ? { pose: 'loaf', eyes: 'lazy' } : t < BITE ? { pose: 'sit', eyes: 'play' } : { pose: 'crouch', eyes: 'play' };
    if (passed(.6)) this.squash = .6;
    if (passed(1.2)) { this.squash = 1; this.onVoice?.('meow'); }
    if (passed(PULL)) { const foot = this.den(...STUCK, new THREE.Vector3()); this.dust.burst(foot.x, foot.z, 30, 16, 1.5); }
    if (passed(BITE)) this.squash = .8;
    // 뼈 밖으로 나와 앉았다가 대검을 물고 카메라를 넘어 집으로 뛴다
    const out = smoothstep(t, 1.0, 1.24), go = clamp((t - 2.75) / (WAKE_SECONDS - 2.75), 0, 1);
    this.den(62 - 40 * out, 8 + 190 * out + 420 * go, this.at);
    this.at.y = lerp(6 * BONES.size, 0, out) + 40 * Math.sin(Math.PI * out) + 210 * Math.sin(Math.PI * .5 * go);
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
    if (passed(GIFT.poof)) { this.dust.burst(this.at.x, this.at.z, SIZE * .95, 26, 1.5); this.onVoice?.('poof'); }
    this.size = SIZE * (1 - smoothstep(t, GIFT.poof, GIFT.poof + .22));
    this.last = t;
    if (t >= GIFT.end) this.gone();
  }

  /** 뼈 앞에 꽂혀 있다가, 뽑아 물고, 떨어뜨려 땅에 꽂고, 용사에게 날아간다. 고양이의 자세를 정한 다음에 부른다. */
  private carry(): void {
    const k = SIZE, size = k * .86, middle = SWORD_MIDDLE * size, { holdAt, holdWay } = this;
    if (this.model && this.rig.visible && (this.mode === 'waking' || this.mode === 'walking')) {
      // 손잡이를 앞니로 문 채 머리와 한 몸으로 움직인다. 무거운 날 쪽이 조금 처진다
      const { head } = this.model;
      head.updateWorldMatrix(true, false);
      this.origin.updateWorldMatrix(true, false);
      const m = this.m4.copy(this.origin.matrixWorld).invert().multiply(head.matrixWorld);
      holdAt.set(0, -.5, 1.03).applyMatrix4(m);
      holdWay.setFromRotationMatrix(new THREE.Matrix4().extractRotation(m)).multiply(spin(FRONT, Math.PI / 2 - .13));
      holdAt.addScaledVector(UP.clone().applyQuaternion(holdWay), middle - SWORD_GRIP * size);
    }
    if (this.mode === 'asleep' || this.mode === 'waking') {
      // 거인의 손에 맞는 크기로 꽂혀 있다가, 뽑혀 빙글 돌며 줄어들어 고양이의 입에 물린다
      const bite = this.mode === 'waking' ? smoothstep(this.age, PULL, BITE) : 0, way = spin(UP, this.yaw).multiply(spin(FRONT, .14));
      const at = this.den(...STUCK, new THREE.Vector3()).setY(0).addScaledVector(UP.clone().applyQuaternion(way), (SWORD_MIDDLE - .45) * PLANTED);
      if (bite) { at.lerp(holdAt, bite); at.y += k * 3 * Math.sin(Math.PI * bite); way.slerp(holdWay, bite).multiply(spin(FRONT, Math.PI * 2 * bite)); }
      this.lay(at, way, lerp(PLANTED, size, bite));
      return;
    }
    if (this.mode !== 'giving') { this.lay(holdAt, holdWay, size); return; }
    // 고개를 털어 던지면 한 바퀴 가까이 돌아 날끝부터 꽂힌다
    const t = this.age, fall = clamp(t / GIFT.drop, 0, 1), lift = smoothstep(t, GIFT.lift, GIFT.end), c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const stuck = new THREE.Vector3(this.at.x + k * (1.9 * s + 3.5 * c), middle - k * .5, this.at.z + k * (1.9 * c - 3.5 * s));
    const stand = spin(UP, this.yaw).multiply(spin(FRONT, .10)), turn = stand.clone().invert().multiply(holdWay).slerp(new THREE.Quaternion(), fall);
    const at = holdAt.clone().lerp(stuck, fall), way = stand.multiply(spin(FRONT, Math.PI * 2 * fall)).multiply(turn);
    at.y += k * 2.6 * Math.sin(Math.PI * fall);
    if (lift > 0) {
      at.multiplyScalar(1 - lift);
      at.y += lift * 14 + 60 * Math.sin(Math.PI * lift);
      way.premultiply(spin(UP, lift * 14));
    }
    this.lay(at, way, size * (1 - .97 * lift));
  }
  /** middle: 검 한가운데가 놓일 자리 */
  private lay(middle: THREE.Vector3, way: THREE.Quaternion, size: number): void {
    const o = this.sword;
    o.quaternion.copy(way);
    o.scale.setScalar(size);
    o.position.copy(middle).addScaledVector(UP.clone().applyQuaternion(way), -SWORD_MIDDLE * size);
  }

  /** near: 보고 있는 자리(sim 좌표). 먼 곳에서 자는 고양이는 그리지 않는다. */
  update(dt: number, fx: number, fy: number, visible: boolean): void {
    this.clock += dt; this.age += dt;
    this.dust.update(dt);
    this.stirred += dt;
    // 웅크린 채 귀와 한쪽 눈만 움직인다
    if (this.mode === 'asleep') this.look = { pose: 'curl', eyes: this.stirred > .35 && this.stirred < STIR - .5 ? 'lazy' : 'shut' };
    if (this.mode === 'waking') this.waking(dt);
    if (this.mode === 'walking') this.stroll(dt);
    this.squash = Math.max(0, this.squash - dt * 4.5);
    const near = Math.hypot(this.at.x - fx, -this.at.z - fy) < 3800;
    const on = this.mode !== 'gone' && visible && near && this.size > .1;
    // 깨어나는 순간에 없지 않도록 시작하고 조금 뒤에 미리 불러 둔다
    if (!this.model && this.mode !== 'gone' && (on || this.clock > 6)) this.load(dt);
    this.rig.visible = on && !!this.model;
    this.shade.visible = this.rig.visible && this.mode !== 'asleep';
    this.dust.mesh.visible &&= visible;
    this.sword.visible = visible && this.mode !== 'gone' && (on || this.mode === 'giving' || this.mode === 'asleep' || this.mode === 'waking');
    if (!this.rig.visible) { this.carry(); return; }
    const flat = .17 * Math.sin(this.squash * Math.PI) * this.squash;
    this.rig.position.copy(this.at);
    this.rig.rotation.set(this.tilt, this.yaw, 0);
    this.rig.scale.set(this.size * (1 + flat * .6), this.size * (1 - flat), this.size * (1 + flat * .6));
    this.shade.position.set(this.at.x, .4, this.at.z);
    this.shade.scale.setScalar(this.size * (1 - .45 * clamp(this.at.y / 76, 0, 1)));
    // 발은 몸이 실제로 나아간 만큼만 디딘다
    if (this.look.pose === 'walk') this.model!.walk(dt, { side: 0, ahead: this.speed, spin: 0 }, this.clock);
    else this.model!.pose(this.look.pose, this.clock, this.look.eyes);
    if (this.mode === 'asleep' && this.stirred < STIR) this.model!.perk(Math.max(0, Math.sin(this.stirred / STIR * Math.PI)) * (.6 + .4 * Math.sin(this.stirred * 34)));
    this.carry();
  }

  /** 조종할 때와 같은 걸음으로 남은 길을 걸어와, 발을 모으고 서서 검을 내려놓는다. */
  private stroll(dt: number): void {
    const left = this.at.distanceTo(this.to);
    this.look = { pose: 'walk' };
    if (dt <= 0) return;
    if (left > .5) {
      // 천천히 떠나고, 다 와서는 걸음을 늦춘다
      this.speed += (Math.min(WALK, .5 + 1.5 * left / SIZE) - this.speed) * (1 - Math.exp(-3.5 * dt));
      const go = Math.min(left, this.speed * SIZE * dt);
      this.at.lerp(this.to, go / left);
      const n = Math.floor((this.model?.gait.phase ?? 0) * 2);
      if (n > this.steps) { this.steps = n; this.dust.burst(this.at.x, this.at.z, SIZE * .25, 4); this.onLand?.(.35); }
      return;
    }
    this.speed = 0;
    if ((this.stood += dt) < STAND) return;
    this.at.copy(this.to);
    this.squash = .6; this.last = 0;
    this.go('giving');
  }

  private load(dt: number): void {
    if (!this.loading && (this.retry -= dt) <= 0) void this.prepare();
  }

  /** 모델을 받아 둔다(로딩 때 미리 부른다). 못 받으면 나중에 다시 해 본다. */
  prepare(): Promise<void> {
    this.loading = true;
    return loadCat().then(cat => { this.model = cat; this.rig.add(cat.group); }).catch(() => { this.retry = 10; }).finally(() => { this.loading = false; });
  }
}
