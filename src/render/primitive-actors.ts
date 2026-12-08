// 도형 배우의 움직임: 동작 7종(idle·walk·charge·sweep 반복, attack·hit·death 한 번)을 코드로 움직인다.
// 모양은 primitive-rigs.ts(직업·몬스터)와 primitive-landmarks.ts(중간보스·보물상자)에서 만든다.
import * as THREE from 'three';
import { ANIM_SECONDS, type Actor, type Anim } from './assets';
import { LANDMARK_BUILDERS } from './primitive-landmarks';
import { BUILDERS as RIG_BUILDERS, type Rig } from './primitive-rigs';

const BUILDERS: Record<string, () => Rig> = { ...RIG_BUILDERS, ...LANDMARK_BUILDERS };

// ── 동작 ──────────────────────────────────────────────────────────

const LOOPING: ReadonlySet<Anim> = new Set<Anim>(['idle', 'walk', 'charge', 'sweep']);

/** 관절 목표값. 매 프레임 다시 채우고, 실제 관절은 이 값으로 다가간다. */
class Pose {
  hipsY = 0; hipsX = 0; hipsYaw = 0; hipsZ = 0; headX = 0;
  aLx = 0; aLy = 0; aLz = 0; aRx = 0; aRy = 0; aRz = 0;
  leg = 0; legBias = 0;
  reset(): void {
    this.hipsY = this.hipsX = this.hipsYaw = this.hipsZ = this.headX = 0;
    this.aLx = this.aLy = this.aLz = this.aRx = this.aRy = this.aRz = 0;
    this.leg = this.legBias = 0;
  }
}

const POSE_KEYS = ['hipsY', 'hipsX', 'hipsYaw', 'hipsZ', 'headX', 'aLx', 'aLy', 'aLz', 'aRx', 'aRy', 'aRz', 'leg', 'legBias'] as const;

class PrimitiveActor implements Actor {
  readonly object: THREE.Object3D;
  private readonly rig: Rig;
  private loopAnim: Anim = 'idle';
  private shot: Anim | null = null;
  private shotT = 0;
  private loopT = 0;
  private t = Math.random() * 10;      // 배우마다 다른 박자
  private readonly target = new Pose();
  private readonly cur = new Pose();

  constructor(rig: Rig) {
    this.rig = rig;
    this.object = rig.root;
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

    const a = 1 - Math.exp(-rate * dt);
    for (const key of POSE_KEYS) this.cur[key] += (p[key] - this.cur[key]) * a;
    const c = this.cur;
    const h = rig.height;
    rig.hips.position.y = rig.hipsY + c.hipsY * h;
    rig.hips.rotation.set(c.hipsX, c.hipsYaw, c.hipsZ);
    if (rig.head && rig.style !== 'beast') rig.head.rotation.x = c.headX;
    if (rig.head && rig.style === 'beast') rig.head.rotation.x = c.headX - c.hipsX * 0.5;
    if (rig.armL) rig.armL.rotation.set(c.aLx, c.aLy, c.aLz);
    if (rig.armR) rig.armR.rotation.set(c.aRx, c.aRy, c.aRz);
    for (const leg of rig.legs) {
      const v = leg.phase === 0 ? c.leg + c.legBias : -c.leg - c.legBias * 0.4;
      if (leg.axis === 'x') leg.g.rotation.x = v;
      else leg.g.rotation.z = v * 0.5 * Math.sign(leg.g.position.x || 1);
    }
    const sweeping = this.loopAnim === 'sweep' && this.shot !== 'death';
    if (rig.broom) rig.broom.visible = sweeping;
    if (rig.weapon && rig.broom) rig.weapon.visible = !sweeping;
    rig.extra?.(this.t, rig);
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
        const s = Math.sin(t * 9);
        p.leg = s * (beast ? 0.5 : 0.6);
        p.aLx = s * 0.6;
        p.aRx = -s * 0.6;
        p.hipsY = Math.abs(s) * 0.03;
        p.hipsX = 0.08;
        break;
      }
      case 'charge':
        this.chargePose(p);
        p.hipsZ += Math.sin(t * 37) * 0.012 * Math.min(1, this.loopT);   // 힘이 차오르며 떨림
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
      default:
        break;
    }
  }

  private chargePose(p: Pose): void {
    switch (this.rig.style) {
      case 'slash':      // 발도 자세: 몸을 낮추고 왼허리의 칼을 잡는 듯 팔을 몸 앞으로 감는다
        p.hipsY = -0.07; p.hipsX = 0.32; p.hipsYaw = 0.55;
        p.aRx = -0.7; p.aRz = 1.0; p.aRy = 0.3;
        p.aLx = -0.4; p.aLz = 0.5;
        p.leg = 0.35; p.legBias = 0.1; p.headX = -0.3;
        break;
      case 'bow':        // 활을 앞으로 뻗고 시위를 당긴다
        p.hipsYaw = 0.35;
        p.aLx = -1.55; p.aLz = -0.25;
        p.aRx = -1.45; p.aRz = 0.6; p.aRy = -0.4;
        p.leg = 0.2;
        break;
      case 'staff':      // 지팡이를 높이 든다
        p.hipsX = -0.15;
        p.aRx = -2.5; p.aRz = -0.15;
        p.aLx = -1.0; p.aLz = 0.35;
        p.headX = -0.2; p.leg = 0.15;
        break;
      case 'pray':       // 홀을 들고 두 팔을 하늘로
        p.aRx = -2.7; p.aRz = 0.2;
        p.aLx = -2.6; p.aLz = -0.2;
        p.headX = -0.35;
        break;
      default:
        p.aRx = -2.4; p.hipsX = -0.12;
        break;
    }
  }

  /** k: 0..1. 앞 15%는 모은 자세, 15~65%는 단숨에 휘두른 자세, 나머지는 서서히 돌아온다. */
  private attackPose(k: number, p: Pose): void {
    if (k < 0.15) { this.chargePose(p); return; }
    if (k > 0.65) return;    // 반복 동작 자세로 돌아간다
    switch (this.rig.style) {
      case 'slash':      // 발도: 오른쪽으로 크게 가로베기, 앞으로 디디며
        p.hipsY = -0.05; p.hipsX = 0.2; p.hipsYaw = -0.75;
        p.aRx = -1.5; p.aRz = -1.35; p.aRy = 0;
        p.aLx = -0.3; p.aLz = 0.6;
        p.leg = 0.55; p.legBias = 0.15;
        break;
      case 'bow':        // 놓아 준 손이 뒤로 튄다
        p.hipsYaw = 0.35; p.hipsX = -0.08;
        p.aLx = -1.6; p.aLz = -0.25;
        p.aRx = -1.1; p.aRz = -0.9;
        p.leg = 0.2;
        break;
      case 'staff':      // 지팡이를 앞으로 내지른다
        p.hipsX = 0.28;
        p.aRx = -1.55; p.aLx = -0.4; p.aLz = 0.5;
        p.leg = 0.45;
        break;
      case 'pray':       // 두 팔을 활짝
        p.aRx = -2.9; p.aRz = -0.7; p.aLx = -2.9; p.aLz = 0.7;
        p.headX = -0.45;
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
  return new PrimitiveActor(build());
}
