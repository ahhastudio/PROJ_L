// 직접 조종하는 집고양이의 몸: 통통 뛰어 나가고, 다한 자리를 덮친다.
// 덜 모았으면 앞을 한 번 덮친다. 어느 쪽이든 멈춘 자리에 그대로 남는다. 어디까지 갔는지는 sim의 CatRunner가 정한다.
import * as THREE from 'three';
import type { CatRunner } from '../sim/cat-dash';
import type { CatEyes, CatModel, CatPose } from './cat-model';
import { Dust, hopAt } from './giant-cat';
import { CAT_SIZE, turnTo, type Ground } from './yard-cat';

/** 마당에 앉은 크기 그대로 달린다 */
const HOME = CAT_SIZE;
const HOP = .42, POUNCE = .62;
/** 멈춘 뒤 보여 주는 시간(초): 멀리 달렸을 때, 폴짝 뛰었을 때 */
export const DASH_REST = .8, HOP_REST = .4;
/** 집 위를 지날 때 넘는 높이(m)와, 솟기 시작하는 거리(m) */
const OVER = 13, HOUSE = 40;
const { clamp, smoothstep } = THREE.MathUtils;

export class CatDashView {
  private readonly shade = new THREE.Mesh(new THREE.CircleGeometry(1.75, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x23331f, transparent: true, opacity: .3, depthWrite: false }));
  private readonly dust = new Dust();
  private readonly at = new THREE.Vector3();
  private yaw = 0;
  private clock = 0;
  private squash = 0;
  private hopNo = 0;
  private lift = 0;
  /** 멈춘 뒤 흐른 시간(초). 달리는 동안은 -1 */
  private rest = -1;
  private cat?: CatModel;
  /** 땅의 높이(m) */
  ground?: Ground;
  private foot = 0;
  /** 발밑에서 뜬 높이(m) */
  air = 0;
  /** 발을 디뎠다. 1이면 마지막에 덮친 것 */
  onLand?: (force: number) => void;
  onVoice?: (kind: 'meow' | 'pounce') => void;

  constructor(origin: THREE.Group) {
    this.shade.renderOrder = -1;
    this.shade.visible = false;
    origin.add(this.shade, this.dust.mesh);
  }

  begin(cat: CatModel | undefined): void {
    this.cat = cat;
    if (cat) { this.yaw = cat.group.rotation.y; this.foot = Math.max(0, cat.group.position.y - .06); cat.ease(); }
    this.rest = -1; this.hopNo = 0; this.squash = 0; this.lift = 0;
    this.onVoice?.('pounce');
  }

  /** 멈춘 자리에서 마당 고양이에게 몸을 돌려준다. */
  end(): void {
    const g = this.cat?.group;
    if (g) { g.rotation.set(0, this.yaw, 0); g.scale.setScalar(HOME); g.position.setY(.06 + this.foot); }
    this.cat = undefined;
    this.shade.visible = false;
  }

  /** wx, wy: 지금 자리(틱 사이를 이은 값). bearing: 달리는 쪽 */
  update(dt: number, run: CatRunner | undefined, wx: number, wy: number, bearing: number): void {
    this.dust.update(dt);
    const cat = this.cat;
    if (!cat || !run) return;
    this.clock += dt;
    this.squash = Math.max(0, this.squash - dt * 4.5);
    const size = HOME;
    this.at.set(wx, 0, -wy);
    // 폴짝 뛰는 동안에는 높은 데에 발이 걸리지 않고, 내려설 때 땅에 붙는다
    const floor = this.ground?.(wx, wy) ?? 0;
    this.foot += (floor - this.foot) * (1 - Math.exp(-(floor > this.foot ? 24 : run.hop && !run.done ? 4 : 16) * dt));
    let tilt = 0, pose: CatPose = 'leap';
    const eyes: CatEyes = 'play', to = Math.PI - bearing;
    if (!run.done) {
      const left = run.seconds - run.t, before = Math.max(0, run.seconds - POUNCE), hops = Math.max(1, Math.round(before / HOP));
      const last = run.hop || left < POUNCE;
      const f = run.hop ? run.share : last ? 1 - left / POUNCE : run.t / before * hops, h = hopAt(clamp(last ? f : f % 1, 0, 1));
      this.lift = h.up * size * (run.hop ? 1.7 : last ? 2.6 : 1.45);
      tilt = h.tilt; pose = h.pose;
      const n = last ? hops : Math.floor(f);
      if (n > this.hopNo) { this.hopNo = n; if (!run.hop) this.land(size, .3); }
    } else {
      if (this.rest < 0) { this.rest = 0; this.land(size, run.hop ? .25 : 1); }
      this.rest += dt;
      this.lift *= Math.exp(-22 * dt);
      pose = 'crouch';
    }
    // 집 쪽으로 나갔으면 지붕을 훌쩍 넘는다
    const over = OVER * smoothstep(HOUSE - Math.hypot(this.at.x, this.at.z), 0, HOUSE * .55);
    this.yaw += turnTo(this.yaw, to) * (1 - Math.exp(-(run.done ? 13 : 20) * dt));
    const flat = .17 * Math.sin(this.squash * Math.PI) * this.squash, g = cat.group;
    g.visible = true;
    this.air = this.lift + over;
    g.position.set(this.at.x, this.air + this.foot, this.at.z);
    g.rotation.set(tilt, this.yaw, 0, 'YXZ');
    g.scale.set(size * (1 + flat * .6), size * (1 - flat), size * (1 + flat * .6));
    cat.wiggle = 1;
    cat.pose(pose, this.clock, eyes);
    this.shade.visible = true;
    this.shade.position.set(this.at.x, .4 + this.foot, this.at.z);
    this.shade.scale.setScalar(size * (1 - .45 * clamp(this.lift / (size * 3), 0, 1)));
  }

  private land(size: number, force: number): void {
    this.squash = 1;
    this.dust.burst(this.at.x, this.at.z, size * .55, force >= 1 ? 18 : 7);
    this.onLand?.(force);
  }
}
