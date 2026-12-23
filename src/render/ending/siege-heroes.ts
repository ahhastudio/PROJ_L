// 인간 성의 봉인을 깨뜨리는 영웅들: 검기·화살·불덩이가 카메라 뒤에서 날아와 제 봉인에 꽂히고, 성직자의 축복이 광선을 타고 흘러가 부풀린다.
import * as T from 'three';
import { BEATS, heroStrike } from '../../siege-cinema';
import { ramp, WARD_FACE } from '../../ending-cinema';
import { bindEnergy, MAKERS, setGrowth, type ProjVisual } from '../skill-visuals';
import { BLAZE, ICE, VOLT } from '../shot-bodies';
import { SEALS_AT, STRIKE_HEIGHT } from './castle-ward';

/** 다 자란 공격의 모습 */
const GROWN = { reach: 1, force: 1, stage: 2, spirit: 0 } as const;
/** 영웅이 쏘는 기술의 빛깔(shot-bodies.ts). 깨진 봉인도 이 색으로 터진다. 성직자는 축복의 금빛이다. */
export const SHOT_TONES = [ICE.warm, VOLT.warm, BLAZE.warm, 0xffd75e] as const;
/** 영웅마다 카메라에서 본 출발 자리(오른쪽·위·뒤, m), 크기, 앞머리를 든 각도(낮은 카메라에 초승달의 면이 보이게) */
const SHOTS = [
  { cls: 'sword', from: [-52, 40, 14], size: [26, 16, 19], tilt: .85 },
  { cls: 'archer', from: [40, 12, 26], size: [9, 9, 9], tilt: 0 },
  { cls: 'mage', from: [-6, 44, 26], size: [12, 12, 12], tilt: 0 },
] as const;
const RINGS = 4, BLESS = .5;

export class HeroStrikes {
  readonly root = new T.Group();
  private readonly shots: ProjVisual[];
  private readonly rings: T.Mesh<T.RingGeometry, T.MeshBasicMaterial>[] = [];
  private readonly m = new T.Matrix4();
  private readonly at0 = new T.Vector3();
  private readonly at1 = new T.Vector3();

  constructor() {
    this.shots = SHOTS.map(({ cls }) => {
      const v = MAKERS[cls]();
      bindEnergy(v);
      setGrowth(v, GROWN);
      if (v.drawn) v.drawn.value = 1;
      if (v.bolt) v.bolt.trail.visible = false;
      // 비치는 결계보다 나중에 그려 몸이 막에 덮이지 않는다
      v.group.traverse(o => { if (o instanceof T.Group) o.renderOrder = 1; });
      this.root.add(v.group);
      return v;
    });
    const ring = new T.RingGeometry(.93, 1, 64);
    for (let i = 0; i < RINGS; i++) {
      const m = new T.Mesh(ring, new T.MeshBasicMaterial({ color: SHOT_TONES[3], transparent: true, depthWrite: false, fog: false, side: T.DoubleSide }));
      m.renderOrder = 13;
      this.rings.push(m); this.root.add(m);
    }
  }

  /** t: 부딪힌 뒤 흐른 초, eye: 카메라 자리, tip: 광선의 끝, size: 광선의 크기 */
  at(t: number, eye: T.Vector3, tip: number, size: number): void {
    this.shots.forEach((v, i) => {
      const k = heroStrike(i, t), { from, size: s, tilt } = SHOTS[i], [x, y, z] = SEALS_AT[i], g = v.group;
      g.visible = k !== null;
      if (k === null) return;
      this.at0.set(eye.x + from[0], Math.max(6, eye.y + from[1]), eye.z + from[2]);
      this.at1.set(x, STRIKE_HEIGHT + y, WARD_FACE + 1.5 + z);
      g.position.copy(this.at0).lerp(this.at1, k);
      g.quaternion.setFromRotationMatrix(this.m.lookAt(this.at0, this.at1, T.Object3D.DEFAULT_UP));
      g.scale.set(s[0], s[1], s[2]);
      g.rotateX(tilt);
    });
    // 축복: 금빛 고리들이 광선을 타고 앞으로 흘러가 결계에서 활짝 열린다
    this.rings.forEach((m, i) => {
      const u = (t - BEATS[3] + BLESS - .07 * i) / BLESS;
      m.visible = u > 0 && u < 1.25;
      if (!m.visible) return;
      const go = Math.min(1, u) ** 1.4, open = Math.max(0, u - .85) / .4;
      m.position.set(0, STRIKE_HEIGHT, tip + (1 - go) * 78 + 3);
      m.scale.setScalar(size * (3.1 + 6 * open));
      m.material.opacity = ramp(u, 0, .12) * (1 - open);
    });
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse(o => {
      if (!(o instanceof T.Mesh || o instanceof T.Sprite)) return;
      if (o instanceof T.Mesh) o.geometry.dispose();
      o.material.dispose();
    });
  }
}
