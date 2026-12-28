// 도형 배우의 움직임: 동작 7종(idle·walk·charge·sweep 반복, attack·hit·death 한 번)을 코드로 움직인다.
// 모양은 primitive-rigs.ts(직업·몬스터)와 primitive-landmarks.ts(중간보스·보물상자)에서 만든다.
import * as THREE from 'three';
import { biped, type Assault } from '../motion/assault';
import { ANIM_SECONDS, type Actor, type Anim } from './assets';
import { FIELD_BOSS_BUILDERS } from './field-bosses';
import { LANDMARK_BUILDERS } from './primitive-landmarks';
import { BUILDERS as RIG_BUILDERS, type Rig, type Leg } from './primitive-rigs';

const BUILDERS: Record<string, () => Rig> = { ...RIG_BUILDERS, ...LANDMARK_BUILDERS, ...FIELD_BOSS_BUILDERS };

// ── 동작 ──────────────────────────────────────────────────────────

const LOOPING: ReadonlySet<Anim> = new Set<Anim>(['idle', 'walk', 'charge', 'sweep', 'rest']);

/** 관절 목표값. 매 프레임 다시 채우고, 실제 관절은 이 값으로 다가간다. */
class Pose {
  hipsY = 0; hipsX = 0; hipsYaw = 0; hipsZ = 0; headX = 0;
  aLx = 0; aLy = 0; aLz = 0; aRx = 0; aRy = 0; aRz = 0;
  leg = 0; legBias = 0;
  /** 무기를 손에서 더 돌리는 각(라디안, x축): 팔을 들어도 칼날·지팡이가 원하는 쪽을 보게 */
  wpn = 0;
  reset(): void {
    this.hipsY = this.hipsX = this.hipsYaw = this.hipsZ = this.headX = 0;
    this.aLx = this.aLy = this.aLz = this.aRx = this.aRy = this.aRz = 0;
    this.leg = this.legBias = this.wpn = 0;
  }
}

const POSE_KEYS = ['hipsY', 'hipsX', 'hipsYaw', 'hipsZ', 'headX', 'aLx', 'aLy', 'aLz', 'aRx', 'aRy', 'aRz', 'leg', 'legBias', 'wpn'] as const;

/** 차지 비율을 받는 배우(도형 배우). Party가 차지 자세의 세기로 쓴다. */
export interface ChargeableActor extends Actor { setCharge(ratio: number): void; }

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const down = new THREE.Vector3(0, -1, 0);
const armAxis = new THREE.Vector3(), armTurn = new THREE.Quaternion();
const aim: [number, number, number] = [0, 0, 0];

class PrimitiveActor implements ChargeableActor {
  stepped = false;
  readonly object: THREE.Object3D;
  private readonly rig: Rig;
  private loopAnim: Anim = 'idle';
  private shot: Anim | null = null;
  private shotT = 0;
  private loopT = 0;
  private t = Math.random() * 10;      // 배우마다 다른 박자
  private readonly target = new Pose();
  private readonly cur = new Pose();
  /** 차지 자세의 세기(0..1, Party가 정한다)와 소품에 쓰는 부드러운 당김 */
  private chargeLevel = 0;
  private pull = 0;
  private readonly weaponBaseX: number;

  private assault?: Assault;
  readonly setVisitorPose?: Actor['setVisitorPose'];

  constructor(rig: Rig, private readonly kind: string) {
    this.rig = rig;
    this.object = rig.root;
    this.weaponBaseX = rig.weapon?.rotation.x ?? 0;
    if (biped(kind)) this.setVisitorPose = (_pose, _phase, _marching, motion) => { this.assault = motion; };
    // 튕겨 나가는 자세(flung-pose.ts)가 이름으로 찾는 관절
    rig.hips.name = 'spine_01';
    if (rig.head) rig.head.name = 'Head';
    if (rig.armL) rig.armL.name = 'upperarm_l';
    if (rig.armR) rig.armR.name = 'upperarm_r';
    rig.legs.forEach((leg, i) => { leg.g.name = rig.style === 'beast' ? 'leg_' + i : i ? 'thigh_r' : 'thigh_l'; });
  }

  setEyes(variant: number): void {
    if (this.rig.eyes) for (const set of this.rig.eyes) set(variant);
  }

  private run: string | null = null;
  private runAt = 0;
  setStride(run: string | null, at: number): void { this.run = run; this.runAt = at; }

  /** 걷기에 없는 달리기: 늑대의 질주(gallop), 거미의 종종걸음(scuttle)과 덮치기(pounce) */
  private strideLeg(leg: Leg, i: number, run: string, u: number): void {
    const g = leg.g, side = Math.sign(g.position.x || 1);
    if (run === 'gallop') {
      // 뜰 때 앞다리는 앞으로, 뒷다리는 뒤로 쭉 뻗고, 내려앉으며 배 밑으로 모은다
      const late = side * .03, turn = Math.PI * 2;
      g.rotation.x = -(g.position.z > 0 ? Math.cos(turn * (u - .34 + late)) + .1 : -1.05 * Math.cos(turn * (u - .26 + late)) + .1);
      return;
    }
    const row = i >> 1, yaw = leg.yaw ??= g.rotation.y;
    if (run === 'pounce') {
      // 움츠렸다가 여덟 다리를 활짝 펴 올리고, 내려앉으며 앞다리부터 짚는다
      const open = Math.sin(Math.PI * u);
      g.rotation.y = yaw - side * (row < 2 ? 1 : -.6) * .45 * open;
      g.rotation.z = side * .75 * open;
      return;
    }
    // 엇갈린 네 다리씩: 뗀 다리는 들어서 앞으로, 디딘 다리는 뒤로 민다
    const k = (u + (row + (side > 0 ? 0 : 1)) % 2 * .5) % 1, s = k / .4;
    const swing = k < .4 ? 2 * s * s * (3 - 2 * s) - 1 : 1 - 2 * (k - .4) / .6;
    g.rotation.y = yaw - side * swing * .42;
    g.rotation.z = side * (k < .4 ? .5 * Math.sin(Math.PI * s) : 0);
  }

  setCharge(ratio: number): void {
    this.chargeLevel = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  }

  play(anim: Anim, loop?: boolean): void {
    if (loop ?? LOOPING.has(anim)) {
      if (anim !== this.loopAnim) this.loopT = 0;
      this.loopAnim = anim;
      if (this.shot === 'death') this.revive();
      return;
    }
    if (this.shot === 'death') return;     // 쓰러지는 중에는 다른 동작을 받지 않는다
    this.shot = anim;
    this.shotT = 0;
  }

  private revive(): void {
    this.shot = null;
    this.rig.pose.rotation.set(0, 0, 0);
    this.rig.pose.position.set(0, 0, 0);
    this.rig.pose.scale.setScalar(1);
    this.rig.root.visible = true;
  }

  update(dt: number): void {
    this.t += dt;
    this.loopT += dt;
    const rig = this.rig;
    const p = this.target;
    p.reset();
    this.loopPose(this.loopAnim, p);
    let rate = this.loopAnim === 'charge' ? 5 : 10;

    if (this.shot) {
      this.shotT += dt;
      const dur = ANIM_SECONDS[this.shot as 'attack' | 'hit' | 'death'];
      const k = Math.min(1, this.shotT / dur);
      if (this.shot === 'attack') { this.attackPose(k, p); rate = 40; }
      else if (this.shot === 'hit') { const f = 1 - k; p.hipsX -= 0.45 * f; p.headX -= 0.35 * f; rate = 30; }
      else this.deathPose(k);
      if (k >= 1 && this.shot !== 'death') this.shot = null;
    }

    const previousLeg = this.cur.leg;
    const a = this.assault && !this.shot ? 1 : 1 - Math.exp(-rate * dt);
    for (const key of POSE_KEYS) this.cur[key] += (p[key] - this.cur[key]) * a;
    const c = this.cur;
    this.stepped = this.loopAnim === 'walk' && !this.shot && previousLeg !== 0 && previousLeg * c.leg <= 0;
    const h = rig.height;
    rig.hips.position.y = rig.hipsY + c.hipsY * h;
    rig.hips.rotation.set(c.hipsX, c.hipsYaw, c.hipsZ);
    if (rig.head && rig.style !== 'beast') rig.head.rotation.x = c.headX;
    if (rig.head && rig.style === 'beast') rig.head.rotation.x = c.headX - c.hipsX * 0.5;
    if (rig.armL) rig.armL.rotation.set(c.aLx, c.aLy, c.aLz);
    if (rig.armR) rig.armR.rotation.set(c.aRx, c.aRy, c.aRz);
    if (rig.weapon && rig.style !== 'beast' && rig.style !== 'swing') rig.weapon.rotation.x = this.weaponBaseX + c.wpn;
    // 차지 떨림: 관절 보간 뒤에 더해 무뎌지지 않게(차지가 오를수록 세게)
    const charging = this.loopAnim === 'charge' && !this.shot;
    if (charging) {
      const r = this.chargeLevel;
      const amp = (0.006 + 0.03 * r * r) * Math.min(1, this.loopT * 2);
      rig.hips.rotation.z += Math.sin(this.t * 37) * amp;
      rig.hips.rotation.x += Math.sin(this.t * 29 + 1) * amp * 0.5;
      if (rig.armR) rig.armR.rotation.x += Math.sin(this.t * 53) * amp * 1.4;
      if (rig.armL) rig.armL.rotation.x += Math.sin(this.t * 47 + 2) * amp;
    }
    // 소품의 당김: 차지 중엔 세기를 따라 천천히, 쏘면 바로 놓는다
    const want = charging ? this.chargeLevel : 0;
    this.pull += (want - this.pull) * (1 - Math.exp(-(want > this.pull ? 10 : 40) * dt));
    rig.charge?.(this.pull, this.t);
    const run = this.shot === 'death' || rig.style !== 'beast' ? null : this.run;
    rig.legs.forEach((leg, i) => {
      if (run) { this.strideLeg(leg, i, run, this.runAt); return; }
      if (leg.yaw !== undefined) leg.g.rotation.y = leg.yaw;
      const v = leg.phase === 0 ? c.leg + c.legBias : -c.leg - c.legBias * 0.4;
      if (leg.axis === 'x') leg.g.rotation.x = v;
      else leg.g.rotation.z = v * 0.5 * Math.sign(leg.g.position.x || 1);
    });
    const sweeping = this.loopAnim === 'sweep' && this.shot !== 'death';
    if (rig.broom) rig.broom.visible = sweeping;
    if (rig.weapon && rig.broom) rig.weapon.visible = !sweeping;
    if (this.setVisitorPose) {
      rig.weapon?.rotation.set(this.weaponBaseX, 0, 0);
      if (this.assault && !this.shot) this.siegePose(this.assault);
    }
    rig.extra?.(this.t, rig);
  }

  /** 모델 로딩 전 도형 배우는 팔꿈치가 없어 두 마디의 합으로 팔 전체를 겨눈다. */
  private siegePose(a: Assault): void {
    const { hips, head, armR, armL, weapon } = this.rig;
    hips.rotation.set(a.lean, a.twist, 0);
    if (head) head.rotation.x = -.57 * a.lean;
    if (a.walking || !armR || !armL) return;
    armTurn.copy(hips.quaternion).invert();
    for (const side of [0, 2] as const) {
      armAxis.fromArray(a.direction(this.kind, side, aim));
      a.direction(this.kind, side === 0 ? 1 : 3, aim);
      armAxis.set(armAxis.x + aim[0], armAxis.y + aim[1], armAxis.z + aim[2]);
      const arm = side === 0 ? armR : armL;
      arm.quaternion.setFromUnitVectors(down, armAxis.normalize().applyQuaternion(armTurn));
    }
    if (weapon && this.kind === 'demon') {
      armAxis.fromArray(a.direction(this.kind, 4, aim)).normalize().applyQuaternion(armTurn);
      weapon.quaternion.setFromUnitVectors(down, armAxis.applyQuaternion(armTurn.copy(armR.quaternion).invert()));
    }
  }

  private loopPose(anim: Anim, p: Pose): void {
    const t = this.t;
    const beast = this.rig.style === 'beast';
    switch (anim) {
      case 'idle':
        p.hipsY = Math.sin(t * 2.2) * 0.012;
        p.aLz = 0.12 + Math.sin(t * 2.2) * 0.04;
        p.aRz = -0.12 - Math.sin(t * 2.2) * 0.04;
        if (beast) { p.leg = Math.sin(t * 3) * 0.06; p.headX = Math.sin(t * 1.7) * 0.1; }
        break;
      case 'walk': {
        const s = Math.sin(this.assault?.walking ? this.assault.cycle * Math.PI * 2 : t * 9);
        p.leg = s * (beast ? 0.5 : 0.6);
        p.aLx = s * 0.6;
        p.aRx = -s * 0.6;
        p.hipsY = Math.abs(s) * 0.03;
        p.hipsX = 0.08;
        break;
      }
      case 'charge':
        this.chargePose(p, this.chargeLevel);
        break;
      case 'sweep': {
        const s = Math.sin(t * 5);
        p.hipsX = 0.42;
        p.hipsYaw = s * 0.25;
        p.aRx = -0.75; p.aRz = 0.35 + s * 0.35;
        p.aLx = -0.95; p.aLz = -0.2 + s * 0.35;
        p.headX = -0.25;
        p.hipsY = -0.02 + Math.abs(s) * 0.01;
        break;
      }
      case 'rest':        // 고개를 떨구고 꾸벅꾸벅 존다
        p.hipsY = -0.06 + Math.sin(t * 1.4) * 0.02;
        p.hipsX = 0.2;
        p.headX = 0.5 + Math.sin(t * 1.4) * 0.15;
        break;
      default:
        break;
    }
  }

  /**
   * 차지 자세: 직업마다 차지 0(준비)에서 1(만충)로 커진다. 숄더뷰는 등 뒤 오른쪽에서 보므로 실루엣(들어 올린 칼,
   * 뒤로 당긴 팔, 높이 든 지팡이, 하늘로 든 두 팔)으로 읽히게 크게 잡는다.
   */
  private chargePose(p: Pose, r: number): void {
    const k = r * (2 - r);                   // 앞쪽에서 빨리 자세를 잡는다
    switch (this.rig.style) {
      case 'slash':      // 검을 오른 어깨 위로 높이 치켜들고(칼날은 위·뒤로) 몸을 비틀어 낮춘다
        p.hipsY = mix(-0.02, -0.08, k); p.hipsX = mix(0.1, 0.22, k); p.hipsYaw = mix(-0.15, -0.55, k);
        p.aRx = mix(-1.0, -2.95, k); p.aRz = mix(0.1, -0.35, k); p.aRy = 0;
        p.aLx = mix(-0.7, -0.9, k); p.aLz = mix(0.3, 0.55, k);
        p.wpn = -2.4;
        p.leg = mix(0.25, 0.45, k); p.legBias = 0.12; p.headX = -0.1;
        break;
      case 'bow':        // 활을 앞으로 뻗고, 시위 쪽 팔을 수평으로 점점 뒤로 당긴다
        p.hipsYaw = mix(0.3, 0.9, k); p.hipsX = -0.05;
        p.aLx = mix(-1.6, -1.72, k); p.aLz = mix(-0.25, -0.35, k);
        p.aRx = -1.62; p.aRz = mix(0.15, -2.5, k); p.aRy = 0;
        p.leg = 0.3; p.headX = -0.05;
        break;
      case 'staff':      // 지팡이를 앞에서 머리 위로 높이 들어 올린다(지팡이는 곧게 선 채), 다른 손은 앞으로
        p.hipsX = mix(0, -0.18, k);
        p.aRx = mix(-1.1, -2.75, k); p.aRz = mix(0, -0.25, k);
        p.wpn = mix(1.1, 2.6, k);
        p.aLx = mix(-0.9, -1.5, k); p.aLz = mix(0.2, 0.55, k);
        p.headX = mix(0, -0.3, k); p.leg = mix(0.15, 0.3, k);
        break;
      case 'pray':       // 가슴 앞에 모은 두 손을 하늘로 활짝 들어 올린다(홀도 높이)
        p.aRx = mix(-1.25, -2.95, k); p.aRz = mix(0.55, -0.45, k);
        p.aLx = mix(-1.25, -2.95, k); p.aLz = mix(-0.55, 0.45, k);
        p.wpn = mix(1.25, 2.95, k);
        p.headX = mix(0.1, -0.45, k); p.hipsX = mix(0.05, -0.12, k);
        break;
      default:
        p.aRx = -2.4; p.hipsX = -0.12;
        break;
    }
  }

  /** k: 0..1. 앞 15%는 만충 자세(크게 모은 자세), 15~65%는 단숨에 휘두른 자세, 나머지는 서서히 돌아온다. */
  private attackPose(k: number, p: Pose): void {
    if (k < 0.15) { this.chargePose(p, 1); return; }
    if (k > 0.65) return;    // 반복 동작 자세로 돌아간다
    switch (this.rig.style) {
      case 'slash':      // 발도: 치켜든 칼을 앞 왼쪽 아래로 크게 내리베며 앞발을 디딘다
        p.hipsY = -0.1; p.hipsX = 0.35; p.hipsYaw = 0.65;
        p.aRx = -0.75; p.aRz = 0.55; p.aRy = 0;
        p.aLx = -0.2; p.aLz = 0.7;
        p.wpn = -2.4;
        p.leg = 0.6; p.legBias = 0.2; p.headX = 0.1;
        break;
      case 'bow':        // 놓아 준 손이 뒤로 튀어 벌어지고 몸이 살짝 젖혀진다
        p.hipsYaw = 0.95; p.hipsX = -0.12;
        p.aLx = -1.75; p.aLz = -0.35;
        p.aRx = -1.3; p.aRz = -2.9;
        p.leg = 0.25;
        break;
      case 'staff':      // 지팡이를 앞으로 내리꽂듯 내지른다
        p.hipsX = 0.32; p.hipsY = -0.04;
        p.aRx = -1.45; p.aRz = -0.1; p.wpn = 2.4;
        p.aLx = -1.6; p.aLz = 0.35;
        p.leg = 0.5;
        break;
      case 'pray':       // 든 두 팔을 앞으로 활짝 펼쳐 내민다
        p.aRx = -1.9; p.aRz = -0.95; p.aLx = -1.9; p.aLz = 0.95;
        p.wpn = 1.9; p.hipsX = 0.18;
        p.headX = 0.05;
        break;
      case 'beast':
        p.hipsX = 0.3; p.headX = 0.3; p.leg = 0.5;
        break;
      default:
        p.aRx = -0.4; p.hipsX = 0.25;
        break;
    }
  }

  /** 뒤로 쓰러진 뒤 가라앉으며 줄어든다. 관절 보간 없이 바로 쓴다. */
  private deathPose(k: number): void {
    const pose = this.rig.pose;
    const fall = Math.min(1, k / 0.5);
    pose.rotation.x = -(1 - (1 - fall) * (1 - fall)) * 1.4;
    const fade = Math.max(0, (k - 0.5) / 0.5);
    pose.position.y = -fade * this.rig.height * 0.3;
    pose.scale.setScalar(Math.max(0.001, 1 - fade));
    if (k >= 1) this.rig.root.visible = false;
  }
}

export function createPrimitiveActor(kind: string): Actor {
  const build = BUILDERS[kind];
  if (!build) throw new Error(`알 수 없는 배우 종류: ${kind}`);
  return new PrimitiveActor(build(), kind);
}
