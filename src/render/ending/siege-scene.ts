// 들판에서 본 인간 성: 비행하던 카메라가 그대로 이어져 푸른 결계에 부딪힌다.
// 힘이 넉넉한 네 영웅은 봉인을 깨고 성을 무너뜨리고, 모자라면 결계에 튕겨 나온다(siege-cinema.ts).
// 성은 정남에서 집을 마주 보므로, 모든 자리는 마왕성과 같은 셈(+z가 집 쪽)으로 구한 뒤 한꺼번에 반 바퀴 돌린다.
import * as T from 'three';
import { CHASE, clamp01, kick, mix, ramp, rush, tremor, WARD_FACE } from '../../ending-cinema';
import { BEATS, beamLives, HUMAN_GATE, repelAt, SIEGE, siegeBeam, siegeEye, siegeTip, type SiegeKind } from '../../siege-cinema';
import type { Stage } from '../scene';
import type { ProjVisual } from '../skill-visuals';
import type { World } from '../world';
import { BorrowedBeam } from './beam';
import { CastleWard, HOLY_WARD, siegePose, STRIKE_HEIGHT } from './castle-ward';
import { Downfall, GateBreach } from './castle-parts';
import { along, setLens, type Key } from './path';
import { HeroStrikes, SHOT_TONES } from './siege-heroes';

const HALF_TURN = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI);
/** 성이 무너지는 데 걸리는 초 */
const COLLAPSE = 2.7;
/** 꽂힌 뒤의 카메라: 무너지는 성을 뒤로 물러나며 담는다 / 결계째 버틴 성 앞으로 물러난다 */
const FALL: readonly Key[] = [
  [SIEGE.gate, 40, 24, 190, 0, 70, -70, 66], [SIEGE.gate + 1.1, 84, 34, 300, 0, 108, -80, 60], [SIEGE.fall + 1.9, 92, 74, 372, 0, 92, -80, 54], [SIEGE.end, 56, 78, 330, 0, 58, -80, 50],
];
const holdKeys = (at: number): readonly Key[] => [[at, 30, 18, 300, 0, 62, 120, 66], [at + 1, 32, 17, 336, 0, 74, 100, 62], [at + 3.4, 18, 21, 350, 0, 77, 100, 60]];

export class SiegeScene {
  private readonly root = new T.Group();
  private readonly ward: CastleWard;
  private readonly beam: BorrowedBeam;
  private readonly heroes = new HeroStrikes();
  private readonly ruin?: Downfall;
  private readonly breach?: GateBreach;
  private readonly from = { at: new T.Vector3(), turn: new T.Quaternion(), fov: 53, tip: 0 };
  private readonly look = new T.Quaternion();
  private readonly m = new T.Matrix4();
  private readonly v = new T.Vector3();
  private readonly to = new T.Vector3();
  private readonly after: readonly Key[];
  private readonly key: number[] = [];
  private readonly beats: number;

  /** order: 박자마다 깨지는 봉인의 번호(직업 순서). ratio: 뚫는 데 드는 힘에 견준 힘. colors: 네 영웅의 색 */
  constructor(private readonly stage: Stage, private readonly world: World, targetY: number, shot: ProjVisual, private readonly shake: number,
              readonly kind: SiegeKind, private readonly order: readonly number[], private readonly ratio: number, colors: readonly number[]) {
    const cam = stage.camera, broke = kind === 'break';
    this.beats = order.length;
    this.after = broke ? FALL : holdKeys(repelAt(order.length));
    this.beam = new BorrowedBeam(shot);
    // 화면 원점이 광선을 따라오던 자리에서 성 앞으로 옮겨 가고, 셈은 반 바퀴 돌린 자리에서 한다
    this.from.at.copy(cam.position).add(this.v.set(stage.focusX, 0, targetY - stage.focusY)).applyQuaternion(HALF_TURN);
    this.from.turn.copy(cam.quaternion).premultiply(HALF_TURN); this.from.fov = cam.fov; this.from.tip = siegeTip(kind, this.beats, 0);
    this.ward = new CastleWard(HOLY_WARD, SHOT_TONES, colors);
    this.root.add(this.ward.root, this.heroes.root);
    if (broke) {
      this.ruin = new Downfall(colors.map(c => new T.Color(c)), .5, [0xfff4dc, 0xd9bf95, 0xa58a63], [0xffffff, 0xc9dcf2, 0x93b0d4]);
      this.breach = new GateBreach(stage, world.humanCastle, targetY, HUMAN_GATE, [0xf3eddd, 0xc6ae90, 0x3f74cf, 0xf0c040, 0xe6dcc6, 0x2f57a6, 0xd8413a]);
      this.root.add(this.breach.chips, this.ruin.root);
    }
    this.root.quaternion.copy(HALF_TURN);
    stage.scene.add(this.root);
  }

  at(t: number, cam: T.PerspectiveCamera): void {
    const { kind, beats } = this, S = SIEGE, broke = kind === 'break', end = broke ? S.gate : repelAt(beats), tip = siegeTip(kind, beats, t), size = siegeBeam(kind, beats, t);
    this.ward.show(siegePose(kind, this.order, t, this.ratio));
    this.world.veilDown = broke && t >= S.shatter;
    this.fly(t, tip, size);
    if (broke) {
      this.breach!.at(t - S.gate);
      this.ruin!.at(t - S.burst, t - S.fall, ramp(t, S.end - 1.5, S.end - .2));
      this.world.setHumanCollapse(clamp01((t - S.fall) / COLLAPSE));
    }
    this.frame(t, end, broke ? Math.max(HUMAN_GATE, tip) : Math.min(tip, WARD_FACE + 6), cam);
    this.heroes.at(t, this.v.copy(cam.position), tip, size);
    // 여기까지는 +z가 집 쪽인 셈이다
    cam.position.applyQuaternion(HALF_TURN); cam.quaternion.premultiply(HALF_TURN);
    cam.updateMatrixWorld();
  }

  /** 광선은 성문 안으로 사라지거나 튕겨 나가 흩어질 때까지 보인다. */
  private fly(t: number, tip: number, size: number): void {
    const { kind, beats } = this, gone = kind === 'break' ? SIEGE.shatter : repelAt(beats);
    if (!beamLives(kind, beats, t)) { this.beam.hide(); return; }
    this.beam.place(this.root, 0, STRIKE_HEIGHT, tip, size, t, t < gone ? .3 * ramp(t, 0, .1) + .2 * kick(t, 0, .15) : 0);
  }

  /** 비행하던 각도 그대로 결계까지 파고들었다가, 뚫거나 튕겨 나가면 끊지 않고 뒤로 물러나며 성 전체를 담는다. */
  private frame(t: number, end: number, tip: number, cam: T.PerspectiveCamera): void {
    const { kind, beats } = this, S = SIEGE, broke = kind === 'break', size = siegeBeam(kind, beats, Math.min(t, end)), [ox, oy, oz] = siegeEye(kind, beats, t);
    const join = rush(t, 0, .6), tall = Math.max(0, 1 - cam.aspect), out = (1 + .3 * tall) * (broke ? mix(1, .72, ramp(t, S.shatter, S.gate)) : 1);
    const start = this.to.copy(this.from.at); start.z += (tip - this.from.tip) * .5;
    cam.position.copy(start).lerp(this.v.set(ox * out, STRIKE_HEIGHT + oy * out, tip + oz * out), join);
    const lift = broke ? 4.3 * (1 - ramp(t, S.shatter, S.gate)) : 4.3;
    this.m.lookAt(cam.position, this.v.set(0, STRIKE_HEIGHT + (CHASE.look[0] + lift) * size, tip + CHASE.look[1] * size), T.Object3D.DEFAULT_UP);
    cam.quaternion.copy(this.from.turn).slerp(this.look.setFromRotationMatrix(this.m), join);
    let fov = mix(this.from.fov / Math.max(1, 1.3 / Math.max(.3, cam.aspect)), CHASE.fov, join);
    const back = broke ? ramp(t, end + .02, end + 1.1) : rush(t, end, end + .75);
    if (back > 0) {
      const k = along(this.after, t, this.key), far = 1 + .35 * tall;
      this.to.set(k[0] * far, k[1], k[2] * far);
      this.m.lookAt(this.to, this.v.set(k[3], k[4], k[5]), T.Object3D.DEFAULT_UP);
      cam.position.lerp(this.to, back); cam.quaternion.slerp(this.look.setFromRotationMatrix(this.m), back);
      fov = mix(fov, k[6], back);
    }
    const hits = BEATS.slice(0, beats).reduce((sum, at, i) => sum + (2 + .6 * i) * kick(t, at, .11), 0);
    const quake = this.shake * (.5 * (1 - back) + 5.5 * kick(t, 0, .13) + hits
      + (broke ? 5 * kick(t, S.shatter, .16) + 4 * kick(t, S.gate, .13) + 3 * kick(t, S.burst, .2) + 1.5 * ramp(t, S.fall, S.fall + .4) * (1 - ramp(t, S.fall + 1.6, S.fall + COLLAPSE)) : 6.5 * kick(t, end, .2)));
    cam.translateX(quake * tremor(t, 11) * .8); cam.translateY(quake * tremor(t, 17) * .8);
    setLens(cam, fov + 6 * kick(t, 0, .2, .05) + 4 * BEATS.slice(0, beats).reduce((sum, at) => sum + kick(t, at, .1), 0) + (broke ? 7 * kick(t, S.shatter, .2, .06) : 9 * kick(t, end, .22, .05)));
  }

  /** 빌린 것을 모두 돌려놓고, 성은 결과대로 남긴다. */
  dispose(): void {
    const broke = this.kind === 'break';
    this.beam.dispose(); this.ward.dispose(); this.heroes.dispose(); this.breach?.dispose(); this.ruin?.dispose();
    this.root.removeFromParent();
    this.world.veilDown = broke;
    if (broke) this.world.setHumanCollapse(1);
  }
}
