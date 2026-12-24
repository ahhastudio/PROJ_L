// 마왕성의 결계가 공격을 튕겨 낸다: 쫓아오던 카메라가 그대로 이어져 결계에 부딪히고, 밀어붙이다 튕겨 나며 성 전체를 담는다.
// 자리는 모두 성 앞 바닥을 원점으로, +z가 집 쪽이다. 시각만으로 그림이 정해진다(rebuff-cinema.ts).
import * as T from 'three';
import { clamp01, mix, ramp, rush, tremor, WARD_FACE } from '../../ending-cinema';
import { APPROACH, CLASH_SIZE, REBUFF, rebuffForce, rebuffPush, rebuffQuake, rebuffTip, rebuffView } from '../../rebuff-cinema';
import { CLASS_ORDER, type ClassId, type ShotClass } from '../../sim/types';
import type { Stage } from '../scene';
import type { ProjVisual } from '../skill-visuals';
import { CLASS_COLORS } from '../solo-launch';
import { SPIRIT_COLORS } from '../spirit-fusion';
import type { FxColors } from '../toon-fx';
import { unionPalette } from '../union-fx';
import { CastleWard, DEMON_WARD, rebuffPose, STRIKE_HEIGHT } from './castle-ward';
import { Clash } from './clash';
import { setLens } from './path';

/** 부딪힌 기술과 결계의 상태. spirit: 신수가 깃든 공격인가, zeal: 노드로 자란 정도 0..1, awake: 깨어난 신수 */
export interface RebuffShot { cls: ShotClass; union?: string; spirit: boolean; zeal: number; awake: readonly ClassId[]; }
export const rebuffColors = (s: RebuffShot): FxColors => (s.cls === 'union' ? unionPalette(s.union ?? '') : (s.spirit ? SPIRIT_COLORS : CLASS_COLORS)[s.cls]);

/** 기술의 원점에서 앞끝까지(m). */
const nose = (v: ProjVisual, s: T.Vector3): number =>
  (v.cls === 'archer' ? 6.34 * v.anim[1].scale.z * s.x : v.cls === 'mage' ? .85 * s.x : v.cls === 'union' ? 3.4 * s.z : .12 * s.z);
/** 부딪히는 크기까지 키우는 배율. 검기는 폭을, 나머지는 몸 전체를 잰다. */
const swell = (v: ProjVisual, scale: number): number => Math.max(1, CLASH_SIZE[v.cls] / Math.max(.1, scale));

const eye = new T.Vector3(), aim = new T.Vector3(), turn = new T.Quaternion(), m = new T.Matrix4(), up = new T.Vector3(0, 1, 0);

/** 결계에 닿기 전 마지막 구간: 추적하던 구도에서 부딪히는 구도로 옮겨 가며 기술을 키운다. target: 성까지의 거리, contact: 판에서 결계가 있는 거리(m) */
export function frameRebuffApproach(stage: Stage, shot: ProjVisual, target: number, contact: number): number {
  const g = shot.group, left = Math.max(0, contact + g.position.z), k = 1 - T.MathUtils.smoothstep(left, 0, APPROACH);
  if (k <= 0) return left;
  g.scale.multiplyScalar(mix(1, swell(shot, g.scale.x), k));
  g.position.set(g.position.x * (1 - k), mix(g.position.y, STRIKE_HEIGHT, k), mix(g.position.z, WARD_FACE + left + nose(shot, g.scale) - target, k));
  const view = rebuffView(shot.cls, 0, STRIKE_HEIGHT), cam = stage.camera, ox = -stage.focusX, oz = stage.focusY - target;
  eye.set(view.eye[0] + ox, view.eye[1], view.eye[2] + left + oz); aim.set(view.look[0] + ox, view.look[1], view.look[2] + left + oz);
  turn.setFromRotationMatrix(m.lookAt(eye, aim, up));
  cam.position.lerp(eye, k); cam.quaternion.slerp(turn, k);
  cam.updateMatrixWorld();
  return left;
}

export class RebuffScene {
  private readonly root = new T.Group();
  private readonly ward: CastleWard;
  private readonly clash: Clash;
  private readonly from = { at: new T.Vector3(), turn: new T.Quaternion(), fov: 53 };
  private readonly size = new T.Vector3();
  private readonly home;
  private readonly awake: readonly boolean[];

  constructor(stage: Stage, targetY: number, private readonly shot: ProjVisual | undefined, private readonly info: RebuffShot, private readonly shake: number) {
    const cam = stage.camera, colors = rebuffColors(info);
    this.from.at.copy(cam.position).add(eye.set(stage.focusX, 0, targetY - stage.focusY)); this.from.turn.copy(cam.quaternion); this.from.fov = cam.fov;
    this.awake = CLASS_ORDER.map(c => info.awake.includes(c));
    this.ward = new CastleWard(DEMON_WARD, undefined, [colors.warm, colors.hot, colors.deep, colors.warm]);
    this.ward.tint(colors);
    this.clash = new Clash(info.cls, colors, info.zeal, info.spirit);
    this.root.add(this.ward.root, this.clash.root);
    this.home = shot?.group.parent;
    if (shot) {
      const g = shot.group;
      this.size.copy(g.scale).multiplyScalar(swell(shot, g.scale.x));
      if (shot.energy) shot.energy.value = 1;
      if (info.spirit) shot.fusion?.recolor();
      if (shot.streak) shot.streak.visible = false;
      g.rotation.set(0, 0, 0);
      this.root.add(g);
    }
    stage.scene.add(this.root);
  }

  at(t: number, cam: T.PerspectiveCamera): void {
    this.ward.show(rebuffPose(t, this.awake));
    this.clash.at(t);
    this.press(t);
    const v = rebuffView(this.info.cls, t, STRIKE_HEIGHT), join = rush(t, 0, .22), wide = 1 + .3 * Math.max(0, 1 - cam.aspect);
    eye.set(v.eye[0] * wide, v.eye[1], WARD_FACE + (v.eye[2] - WARD_FACE) * wide); aim.set(...v.look);
    cam.quaternion.copy(this.from.turn).slerp(turn.setFromRotationMatrix(m.lookAt(eye, aim, up)), join);
    cam.position.copy(this.from.at).lerp(eye, join);
    const quake = this.shake * rebuffQuake(t);
    cam.translateX(quake * tremor(t, 11) * .8); cam.translateY(quake * tremor(t, 17) * .8);
    setLens(cam, mix(this.from.fov / Math.max(1, 1.3 / Math.max(.3, cam.aspect)), v.fov, join));
  }

  /** 빌린 기술: 결계에 눌려 납작해지며 떨다가, 튕겨 나는 순간 조각으로 부서진다. */
  private press(t: number): void {
    const { shot, size } = this;
    if (!shot) return;
    const g = shot.group, since = t - REBUFF.out, push = rebuffPush(t), gone = 1 - ramp(since, 0, .1), force = rebuffForce(t);
    g.visible = since < .1;
    if (!g.visible) return;
    const flat = .34 * push, wide = 1 + .22 * push;
    g.scale.set(size.x * wide * gone, size.y * (shot.cls === 'sword' ? 1 + .5 * push : wide) * gone, size.z * (1 - flat) * gone);
    if (shot.cls === 'archer') g.scale.set(size.x * gone, size.y * gone, size.z * (1 - .3 * flat) * gone);
    g.rotation.z = shot.cls === 'archer' ? t * 46 : shot.cls === 'sword' ? .05 * force * Math.sin(t * 61) : 0;
    g.position.set(1.3 * force * tremor(t, 23), STRIKE_HEIGHT + 1.1 * force * tremor(t, 31), rebuffTip(t) + nose(shot, g.scale) * mix(1, .72, clamp01(push)));
  }

  dispose(): void {
    const { shot } = this;
    if (shot) { shot.group.visible = false; shot.fusion?.reset(); this.home?.add(shot.group); }
    this.ward.dispose(); this.clash.dispose();
    this.root.removeFromParent();
  }
}
