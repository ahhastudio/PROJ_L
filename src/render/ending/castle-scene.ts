// 들판에서 본 마왕성: 비행하던 카메라가 그대로 이어져 결계에 부딪히고, 성문을 뚫고 들어간다.
// 마지막에는 성에서 빛기둥이 솟아 붉은 하늘을 열고, 성이 먼지구름 속으로 무너진다.
import * as T from 'three';
import { beamSize, beamTip, CHASE, chaseOffset, clamp01, ENDING, GATE_FACE, kick, mix, ramp, rush, sealStrike, STRIKE_OUT, tremor, WARD_FACE } from '../../ending-cinema';
import { CLASS_ORDER } from '../../sim/types';
import type { Stage } from '../scene';
import type { ProjVisual } from '../skill-visuals';
import type { World } from '../world';
import { BEAM_SCALE, BorrowedBeam, TIP_LENGTH } from './beam';
import { CastleWard, SEALS_AT, STRIKE_HEIGHT } from './castle-ward';
import { Downfall, GateBreach } from './castle-parts';
import { fly, setLens, type Key } from './path';

const { smoothstep: ease, lerp } = T.MathUtils;
const CONTACT = GATE_FACE + TIP_LENGTH, BEAM_LENGTH = BEAM_SCALE * 1.36;
/** 신수마다 봉인을 노려보며 버텨 서는 자리(봉인에서 오른쪽·위·앞으로 떨어진 m)와 커지는 배율: 번갈아 다른 쪽에서 덮쳐든다. REACH: 몸 가운데에서 코끝까지(m) */
const PERCH = [[-9, -5, 13, 2.6], [38, -17, 13, 2.1], [-31, -13, 13, 1.8], [7, -22, 13, 2.1]] as const, REACH = 16;
const eye = new T.Vector3(), center = new T.Vector3(), before = new T.Vector3();

/**
 * 광선을 결계에 부딪히는 크기로 키우고, 화면에 보이는 광선 끝에서 성 중심까지의 거리를 돌려준다.
 * target: 성까지의 거리, dir: 북쪽 성 1, 남쪽 성 -1. 추적 카메라는 각도도 화각도 바꾸지 않고 광선이 커진 만큼만 물러난다: 화면 속 광선은 그대로인데 성이 다가온다.
 */
export function frameGateApproach(stage: Stage, shot: ProjVisual, target: number, dir: 1 | -1 = 1): number {
  const { position, scale } = shot.group;
  const distance = Math.max(CONTACT, target + dir * position.z);
  const k = 1 - ease(distance, CONTACT, 1700), ahead = (WARD_FACE - GATE_FACE) * k;
  if (k > 0) {
    shot.group.getWorldPosition(before);
    const grown = lerp(scale.x, BEAM_SCALE, k) / scale.x;
    position.set(position.x * (1 - k), lerp(position.y, STRIKE_HEIGHT, k), dir * (distance - target + ahead));
    const size = lerp(scale.x, BEAM_SCALE, k);
    scale.set(size, size, lerp(scale.z, BEAM_LENGTH, k));
    shot.rays?.ground((.12 - position.y) / size);
    const cam = stage.camera;
    eye.copy(cam.position).sub(before).multiplyScalar(grown);
    cam.position.copy(shot.group.getWorldPosition(center)).add(eye);
    cam.updateMatrixWorld();
  }
  return distance - TIP_LENGTH + ahead;
}

export class CastleScene {
  private readonly root = new T.Group();
  private readonly ward = new CastleWard();
  private readonly beam: BorrowedBeam;
  private readonly ruin = new Downfall();
  private readonly breach: GateBreach;
  private readonly from = { at: new T.Vector3(), turn: new T.Quaternion(), fov: 53, tip: beamTip(0) };
  private readonly o = new T.Object3D();
  private readonly look = new T.Quaternion();
  private readonly m = new T.Matrix4();
  private readonly v = new T.Vector3();

  constructor(private readonly stage: Stage, private readonly world: World, targetY: number, shot: ProjVisual, private readonly shake: number) {
    const cam = stage.camera;
    this.beam = new BorrowedBeam(shot);
    // 화면 원점이 광선을 따라오던 자리에서 성 앞으로 옮겨 간다
    this.from.at.copy(cam.position).add(this.v.set(stage.focusX, 0, targetY - stage.focusY)); this.from.turn.copy(cam.quaternion); this.from.fov = cam.fov;
    this.breach = new GateBreach(stage, world.demonCastle, targetY, GATE_FACE, [0x5a3a6b, 0x6f4a7c, 0x4a2d5a, 0xffb04a, 0x7a5486, 0x563767, 0x432850]);
    this.root.add(this.ward.root, this.breach.chips, this.ruin.root);
    stage.scene.add(this.root);
  }

  at(t: number, cam: T.PerspectiveCamera): void {
    if (t >= ENDING.sky) this.fall(t, cam); else this.assault(t, cam);
    cam.updateMatrixWorld();
  }

  private assault(t: number, cam: T.PerspectiveCamera): void {
    const E = ENDING, tip = beamTip(t), burst = t - E.shatter;
    const [ox, oy, oz] = chaseOffset(t), size = beamSize(t);
    this.ward.root.visible = true; this.ward.at(t);
    this.ruin.root.visible = false;
    const height = STRIKE_HEIGHT, held = t < E.shatter;
    // 네 신수도 끝까지 함께 밀어붙이다가, 봉인이 떠오르면 한 마리씩 뛰쳐나가 제 봉인을 들이받는다
    this.beam.place(this.root, 0, height, tip, size, t, held ? .3 * ramp(t, 0, .1) + .2 * kick(t, 0, .15) : 0, {
      floor: mix(height, 15, ramp(t, E.gate, E.hall)),
      strike: (cls, at, dir) => {
        const i = CLASS_ORDER.indexOf(cls), { away, dash } = sealStrike(i, t), [x, y, z] = SEALS_AT[i], from = PERCH[i];
        dir.set(-from[0], -from[1], -from[2]).normalize();
        // 버텨 선 자리에서 봉인까지. 코끝이 봉인에 닿는 순간이 dash 1이다
        at.set(x, y, WARD_FACE + 2 + z - this.beam.shot.group.position.z).addScaledVector(dir, -REACH);
        at.x += from[0] * (1 - dash); at.y += from[1] * (1 - dash); at.z += from[2] * (1 - dash);
        return [away, Math.max(0, t - E.seals[i] + STRIKE_OUT), from[3]];
      },
    });
    this.breach.at(t - E.gate);

    // 나서는 신수와 제 봉인 쪽으로 화면이 따라간다(각도는 그대로, 바라보는 자리만)
    const panX = E.seals.reduce((sum, at, i) => sum + .2 * SEALS_AT[i][0] * ramp(t, at - STRIKE_OUT, at - .08) * (1 - ramp(t, at + .1, at + STRIKE_OUT)), 0);
    // 도착한 순간의 구도에서 출발해 곧장 파고들고, 봉인이 깨질 때마다 한 걸음씩 다가선다
    const join = rush(t, 0, .6), tall = Math.max(0, 1 - cam.aspect), out = 1 + .3 * tall;
    this.v.set(ox * out, height + oy * out, tip + oz * out);
    const start = this.from.at.clone(); start.z += (tip - this.from.tip) * .5;
    cam.position.copy(start).lerp(this.v, join);
    this.o.position.copy(cam.position);
    const dive = ramp(t, E.shatter, E.hall);
    this.m.lookAt(cam.position, center.set(panX, height + (CHASE.look[0] + 4.3 * (1 - dive)) * size, tip + CHASE.look[1] * size), T.Object3D.DEFAULT_UP);
    this.look.setFromRotationMatrix(this.m);
    cam.quaternion.copy(this.from.turn).slerp(this.look, join);
    const quake = this.shake * (.5 + 5.5 * kick(t, 0, .13) + E.seals.reduce((sum, at, i) => sum + (2 + .6 * i) * kick(t, at, .11), 0) + 5 * kick(t, E.shatter, .16) + 4 * kick(t, E.gate, .13) + 1.3 * ramp(t, E.seals[3], E.shatter) * (burst < 0 ? 1 : 0));
    cam.translateX(quake * tremor(t, 11) * .8); cam.translateY(quake * tremor(t, 17) * .8);
    setLens(cam, mix(this.from.fov / Math.max(1, 1.3 / Math.max(.3, cam.aspect)), CHASE.fov, join) + 6 * kick(t, 0, .2, .05) + 7 * kick(t, E.shatter, .2, .06) + 4 * E.seals.reduce((sum, at) => sum + kick(t, at, .1), 0));
  }

  private fall(t: number, cam: T.PerspectiveCamera): void {
    const E = ENDING, s = t - E.sky, k = clamp01((t - E.fall) / (E.home - .5 - E.fall));
    this.ward.root.visible = false; this.beam.hide();
    this.breach.at(9);
    this.world.setCastleCollapse(k);
    this.world.dawn = ramp(t, E.sky + .15, E.home - 1.1);
    this.ruin.at(s, t - E.fall, ramp(t, E.home - 1.45, E.home - .4));
    const rumble = this.shake * (1.4 * kick(t, E.sky, .3) + 1.1 * Math.sin(Math.PI * k));
    fly(cam, FALL, t, [rumble * tremor(t, 11), rumble * tremor(t, 17)]);
  }

  /** 침실로 넘어가기 전에 빌린 것을 모두 돌려놓는다. */
  dispose(): void {
    this.beam.dispose(); this.ward.dispose();
    this.root.removeFromParent();
    this.breach.dispose(); this.ruin.dispose();
    this.world.dawn = 0;
  }
}

const E = ENDING;
const FALL: readonly Key[] = [
  [E.sky, 120, 16, 235, -8, 170, -90, 62], [E.sky + .9, 128, 26, 285, -6, 178, -90, 58], [E.fall + 1.3, 116, 70, 372, 0, 128, -80, 52], [E.home, 74, 142, 470, 0, 84, -80, 48],
];
