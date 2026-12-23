// 날아온 합동기를 엔딩 동안 빌린다. 모양과 색은 비행 때 그대로 두고 자리·크기·돌림만 시각으로 정한다.
import * as T from 'three';
import { animateRush, driveRays, setRushTrail, SQUAD_BEAM_WIDTH, type ProjVisual } from '../skill-visuals';

/** 들판에서 성문에 닿을 때의 크기, 그때 축 가운데에서 송곳 끝까지의 거리(m) */
export const BEAM_SCALE = 6.4, TIP_LENGTH = 27;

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
    keep(shot.streak);
    if (shot.cls === 'union') for (const o of shot.anim) keep(o);
    this.restore.push(() => { if (shot.beamImpactAge) shot.beamImpactAge.value = 0; if (shot.beamTail) shot.beamTail.value = 1; });
  }

  /** 끝(tip)을 z에 두고 -z를 향해 놓는다. spin: 돌아간 시간(초), squash: 막혀서 납작해진 정도, ribbons: 네 신수의 빛 자락만 남긴다 */
  place(parent: T.Object3D, x: number, y: number, tip: number, size: number, spin: number, squash = 0, ribbons = false): void {
    const { shot } = this, g = shot.group;
    if (g.parent !== parent) parent.add(g);
    g.visible = true;
    g.rotation.set(0, 0, 0);
    g.position.set(x, y, tip + TIP_LENGTH / BEAM_SCALE * size * (1 - .55 * squash));
    g.scale.set(size * (1 + .16 * squash), size * (1 + .16 * squash), size * 1.36 * (1 - .4 * squash));
    if (shot.cls !== 'union' || !shot.anim[0]) return;
    if (shot.energy) shot.energy.value = 1;
    setRushTrail(shot, 1);
    if (shot.beasts) shot.beasts.group.visible = false;
    shot.anim[0].visible = shot.anim[2].visible = true;
    shot.anim[0].rotation.z = this.spin0 + spin * 6;
    animateRush(shot, shot.anim[0].rotation.z / 6, 1, SQUAD_BEAM_WIDTH, true);
    driveRays(shot, 1, 1);
    if (!ribbons) { shot.anim[1].visible = true; return; }
    for (const o of shot.anim) o.visible = false;
    if (shot.streak) shot.streak.visible = false;
  }

  hide(): void { this.shot.group.visible = false; }

  dispose(): void {
    this.hide();
    this.home?.add(this.shot.group);
    this.restore.forEach(f => f());
  }
}
