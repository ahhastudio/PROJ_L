// 직접 조종하는 집고양이의 몸: 커지면서 통통 뛰어 나가고, 다한 자리를 덮친 뒤 돌아앉아 웃는다.
// 덜 모았으면 마당 앞을 한 번 덮치고 제자리로 폴짝 돌아온다. 어디까지 갔는지는 sim의 CatRunner가 정한다.
import * as THREE from 'three';
import type { CatRunner } from '../sim/cat-dash';
import { bound, Flow, stalk, type Body } from './cat-gait';
import type { CatEyes, CatModel } from './cat-model';
import { Dust, hopAt } from './giant-cat';
import { turnTo } from './yard-cat';

/** 마당에 앉은 크기, 다 커진 크기 */
const HOME = 2, BIG = 4.6;
const HOP = .42, POUNCE = .62;
/** 멈춘 뒤 보여 주는 시간(초): 멀리 달렸을 때, 폴짝 뛰었을 때 */
export const DASH_REST = 1.7, HOP_REST = .95;
const BACK_FROM = .34, BACK = .5;
const { clamp, lerp, smoothstep } = THREE.MathUtils;

export class CatDashView {
  private readonly shade = new THREE.Mesh(new THREE.CircleGeometry(1.75, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x23331f, transparent: true, opacity: .3, depthWrite: false }));
  private readonly dust = new Dust();
  /** 떠난 자리(화면 좌표)와 그때 보던 쪽 */
  private readonly home = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private homeYaw = 0;
  private yaw = 0;
  private clock = 0;
  private squash = 0;
  private hopNo = 0;
  private lift = 0;
  /** 멈춘 뒤 흐른 시간(초). 달리는 동안은 -1 */
  private rest = -1;
  private readonly flow = new Flow();
  private cat?: CatModel;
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
    if (cat) { this.home.copy(cat.group.position); this.yaw = this.homeYaw = cat.group.rotation.y; }
    this.rest = -1; this.hopNo = 0; this.squash = 0; this.lift = 0;
    this.flow.cut();
    this.onVoice?.('pounce');
  }

  /** 마당 고양이에게 몸을 돌려준다. */
  end(): void {
    const g = this.cat?.group;
    if (g) { g.rotation.set(0, this.homeYaw, 0); g.scale.setScalar(HOME); g.position.copy(this.home); }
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
    const size = run.hop ? HOME : lerp(HOME, BIG, smoothstep(run.t, .05, .75));
    this.at.set(wx, 0, -wy);
    let body: Body | undefined, move = 'hop', eyes: CatEyes = 'play', to = Math.PI - bearing;
    if (!run.done) {
      const left = run.seconds - run.t, before = Math.max(0, run.seconds - POUNCE), hops = Math.max(1, Math.round(before / HOP));
      const last = run.hop || left < POUNCE;
      const f = run.hop ? run.share : last ? 1 - left / POUNCE : run.t / before * hops, one = clamp(last ? f : f % 1, 0, 1), h = hopAt(one);
      this.lift = h * size * (run.hop ? 1.7 : last ? 2.6 : 1.45);
      body = bound(one);
      const n = last ? hops : Math.floor(f);
      move += n;
      if (n > this.hopNo) { this.hopNo = n; if (!run.hop) this.land(size, .3); }
    } else {
      if (this.rest < 0) { this.rest = 0; this.land(size, run.hop ? .25 : 1); }
      const was = this.rest;
      this.rest += dt;
      this.lift *= Math.exp(-22 * dt);
      body = stalk(this.clock); move = 'rest';
      if (run.hop && this.rest > BACK_FROM) {
        // 뒤로 돌아 제자리로 폴짝 돌아온다
        const u = clamp((this.rest - BACK_FROM) / BACK, 0, 1), h = hopAt(u);
        to = Math.atan2(this.home.x - wx, this.home.z + wy);
        this.at.lerp(this.home, u);
        this.lift = h * size * 1.5; body = bound(u); move = 'back';
      } else if (!run.hop && this.rest > .5) {
        to = -bearing; body = undefined; eyes = 'glad';
        if (was <= .5) this.squash = 1;
        if (was <= .5) this.onVoice?.('meow');
      }
    }
    this.yaw += turnTo(this.yaw, to) * (1 - Math.exp(-(run.done ? 13 : 20) * dt));
    const flat = .17 * Math.sin(this.squash * Math.PI) * this.squash, g = cat.group;
    g.visible = true;
    g.position.set(this.at.x, this.lift, this.at.z);
    g.rotation.set(0, this.yaw, 0, 'YXZ');
    g.scale.set(size * (1 + flat * .6), size * (1 - flat), size * (1 + flat * .6));
    cat.wiggle = 1;
    if (body) cat.run(this.flow.to(move, body, dt, .07), this.clock * 2.4, this.clock, eyes);
    else cat.pose('sit', this.clock, eyes);
    this.shade.visible = true;
    this.shade.position.set(this.at.x, .4, this.at.z);
    this.shade.scale.setScalar(size * (1 - .45 * clamp(this.lift / (size * 3), 0, 1)));
  }

  private land(size: number, force: number): void {
    this.squash = 1;
    this.dust.burst(this.at.x, this.at.z, size * .55, force >= 1 ? 18 : 7);
    this.onLand?.(force);
  }
}
