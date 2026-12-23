// 날아온 합동기를 엔딩 동안 빌린다. 모양과 색은 비행 때 그대로 두고 자리·크기·돌림만 시각으로 정한다.
import * as T from 'three';
import { fxTime } from '../toon-fx';
import { beastPhase } from '../../beast-phase';
import { CLASS_ORDER, type ClassId } from '../../sim/types';
import { animateRush, driveRays, setRushTrail, SQUAD_BEAM_WIDTH, SQUAD_ORBIT, type ProjVisual } from '../skill-visuals';

/** 들판에서 성문에 닿을 때의 크기, 그때 축 가운데에서 송곳 끝까지의 거리(m) */
export const BEAM_SCALE = 6.4, TIP_LENGTH = 27;

/** 광선을 함께 밀고 가는 네 신수. radius: 도는 반지름(들판에서 날 때가 1), floor: 축에서 바닥까지(m), strike: 저마다 뛰쳐나간 자리와 향한 쪽(축에서 잰 m), 돌려주는 값은 [떨어져 나간 정도, 뛰쳐나온 뒤 흐른 초, 커지는 배율] */
export interface Escort { radius?: number; floor?: number; strike?: (cls: ClassId, at: T.Vector3, dir: T.Vector3) => readonly [number, number, number]; }

const spot = new T.Vector3(), heading = new T.Vector3();

export class BorrowedBeam {
  private readonly home;
  private readonly spin0: number;
  private readonly restore: (() => void)[] = [];

  constructor(readonly shot: ProjVisual) {
    this.home = shot.group.parent;
    this.spin0 = shot.anim[0].rotation.z;
    const keep = (o: T.Object3D | undefined) => {
      if (!o) return;
      const scale = o.scale.clone(), shown = o.visible;
      this.restore.push(() => { o.scale.copy(scale); o.visible = shown; });
    };
    keep(shot.streak); keep(shot.beasts?.group);
    if (shot.cls === 'union') for (const o of shot.anim) keep(o);
    this.restore.push(() => { if (shot.beamImpactAge) shot.beamImpactAge.value = 0; if (shot.beamTail) shot.beamTail.value = 1; });
  }

  /** 끝(tip)을 z에 두고 -z를 향해 놓는다. spin: 돌아간 시간(초), squash: 막혀서 납작해진 정도, escort: 신수가 함께 난다 */
  place(parent: T.Object3D, x: number, y: number, tip: number, size: number, spin: number, squash = 0, escort?: Escort): void {
    const { shot } = this, g = shot.group;
    if (g.parent !== parent) parent.add(g);
    g.visible = true;
    g.rotation.set(0, 0, 0);
    g.position.set(x, y, tip + TIP_LENGTH / BEAM_SCALE * size * (1 - .55 * squash));
    g.scale.set(size * (1 + .16 * squash), size * (1 + .16 * squash), size * 1.36 * (1 - .4 * squash));
    if (shot.cls !== 'union' || !shot.anim[0]) return;
    if (shot.energy) shot.energy.value = 1;
    setRushTrail(shot, 1);
    shot.anim[0].visible = shot.anim[2].visible = true;
    shot.anim[0].rotation.z = this.spin0 + spin * 6;
    this.escort(escort);
    animateRush(shot, shot.anim[0].rotation.z / 6, 1, SQUAD_BEAM_WIDTH, true);
    driveRays(shot, 1, 1);
    // 봉인을 들이받으러 나선 신수는 빛 자락을 놓고 간다: 자락이 제 얼굴 앞을 감지 않는다
    if (escort?.strike) for (const cls of shot.members ?? []) shot.rays?.thin(CLASS_ORDER.indexOf(cls), 1 - escort.strike(cls, spot, heading)[0]);
    // 납작한 잔광 판은 낮게 뒤따르는 카메라 앞을 흰 유리처럼 가린다
    if (shot.streak) shot.streak.visible = false;
    shot.anim[1].visible = true;
  }

  /** 신수들은 들판에서 돌던 각도와 빠르기 그대로 광선을 감고 돈다. */
  private escort(e: Escort | undefined): void {
    const { shot } = this, pack = shot.beasts, { x, y, z } = shot.group.scale;
    shot.rays?.ground(e?.floor === undefined ? -1e4 : (.2 - e.floor) / y);
    if (!pack) return;
    pack.group.visible = !!e;
    if (!e) return;
    // 광선은 길게 늘어나도 신수의 몸은 늘어나지 않는다
    pack.group.scale.set(1, 1, x / z);
    pack.update(beastPhase(1e3, true), fxTime.value, shot.anim[0].rotation.z, SQUAD_ORBIT * (e.radius ?? 1), true, undefined, e.floor === undefined ? 1e4 : e.floor / y);
    for (const cls of shot.members ?? []) {
      const [k, age, grow] = e.strike?.(cls, spot, heading) ?? [0, 0, 1];
      pack.strike(cls, spot.divideScalar(x), heading, k, grow, age);
    }
  }

  /** 광선은 흩어지고 신수들만 남는다. place 다음에 부른다. */
  onlyGuardians(): void { for (const o of this.shot.anim) o.visible = false; }

  hide(): void { this.shot.group.visible = false; }

  dispose(): void {
    this.hide();
    this.home?.add(this.shot.group);
    this.restore.forEach(f => f());
  }
}
