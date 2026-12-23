// 마왕의 몸짓. 앉은 자세와 선 자세를 한 번씩 떠 두고, 그 위에 팔다리의 방향을 직접 정한다.
// 클립을 이어 돌리지 않으므로 같은 시각에는 언제나 같은 자세다.
import * as T from 'three';
import { createActor } from '../assets';
import { LordFace } from './lord-face';

type Dir = readonly [number, number, number];
/** 팔다리 하나: 윗마디와 아랫마디(와 손)가 향하는 쪽. 몸을 기준으로 x는 화면 오른쪽, y는 위, z는 앞이다. */
export interface Limb { upper: Dir; lower: Dir; tip?: Dir; }
export interface LordPose {
  /** 0 왕좌에 앉음, 1 섬 */
  stand: number;
  /** 화면 왼쪽(마왕의 오른손)과 화면 오른쪽(왼손) */
  right?: Limb; left?: Limb; legR?: Limb; legL?: Limb;
  /** 팔다리를 위의 방향으로 옮긴 정도 */
  reach: number; stride: number;
  /** 허리를 숙인 각(앞이 +), 머리를 숙인 각, 돌린 각, 갸웃한 각 */
  bend: number; nod: number; turn: number; cant: number;
}
export const LORD_SCALE = 3.1;
const Y = new T.Vector3(0, 1, 0), X = new T.Vector3(1, 0, 0), Z = new T.Vector3(0, 0, 1);

interface Joint { bone: T.Object3D; sit: T.Quaternion; up: T.Quaternion; sitAt: T.Vector3; upAt: T.Vector3; }

export class LordBody {
  readonly face = new LordFace();
  readonly object: T.Object3D;
  /** 이 장면만의 재질 복제본 */
  readonly materials = new Set<T.Material>();
  private readonly joints: Joint[] = [];
  private readonly named = new Map<string, T.Object3D>();
  private readonly q = new T.Quaternion();
  private readonly turned = new T.Quaternion();
  private readonly v = new T.Vector3();

  constructor() {
    const actor = createActor('demonLord');
    this.object = actor.object;
    this.object.scale.setScalar(LORD_SCALE);
    actor.setUnarmed?.(true);
    this.object.traverse(o => {
      if ((o as T.Bone).isBone) {
        const name = o.name.replace(/_\d+$/, m => (o.name.startsWith('Head') ? '' : m));
        this.named.set(name, o);
      }
      // 무기는 왕좌에 앉은 게으른 마왕에게 없다
      if (o.parent && /^(hand|wrist)_r$/.test(o.parent.name) && !(o as T.Bone).isBone) o.visible = false;
    });
    const bones: T.Object3D[] = [];
    this.object.traverse(o => { if ((o as T.Bone).isBone) bones.push(o); });
    const take = (anim: 'rest' | 'idle', at: number) => {
      actor.resetPreview?.(); actor.play(anim); actor.update(at);
      return bones.map(b => [b.quaternion.clone(), b.position.clone()] as const);
    };
    const sit = take('rest', .45), up = take('idle', .5);
    bones.forEach((bone, i) => this.joints.push({ bone, sit: sit[i][0], up: up[i][0], sitAt: sit[i][1], upAt: up[i][1] }));
    this.object.traverse(o => {
      if (!(o instanceof T.Mesh) || Array.isArray(o.material)) return;
      const old: T.Material = o.material, m = old.clone();
      m.onBeforeCompile = old.onBeforeCompile;
      const key = old.customProgramCacheKey();
      m.customProgramCacheKey = () => key;
      if (m.name === 'Face') (m as T.MeshToonMaterial).map = this.face.texture;
      o.material = m; o.frustumCulled = false;
      this.materials.add(m);
    });
  }

  bone(name: string): T.Object3D | undefined { return this.named.get(name); }

  pose(p: LordPose): void {
    for (const j of this.joints) {
      j.bone.quaternion.copy(j.sit).slerp(j.up, p.stand);
      j.bone.position.copy(j.sitAt).lerp(j.upAt, p.stand);
    }
    this.object.updateWorldMatrix(true, true);
    this.object.getWorldQuaternion(this.turned);
    this.lean('spine_01', X, p.bend * .5); this.lean('spine_03', X, p.bend * .5);
    this.lean('Head', X, p.nod - p.bend * .7); this.lean('Head', Y, p.turn); this.lean('Head', Z, p.cant);
    if (p.reach > 0) {
      if (p.right) this.limb(['upperarm_r', 'lowerarm_r', 'hand_r'], p.right, p.reach);
      if (p.left) this.limb(['upperarm_l', 'lowerarm_l', 'hand_l'], p.left, p.reach);
    }
    if (p.stride > 0) {
      if (p.legR) this.limb(['thigh_r', 'calf_r', ''], p.legR, p.stride);
      if (p.legL) this.limb(['thigh_l', 'calf_l', ''], p.legL, p.stride);
    }
    this.object.updateMatrixWorld(true);
  }

  /** 몸 기준 축으로 뼈를 더 돌린다. */
  private lean(name: string, axis: T.Vector3, angle: number): void {
    const bone = this.named.get(name);
    if (!bone?.parent || !angle) return;
    bone.parent.getWorldQuaternion(this.q).invert();
    this.v.copy(axis).applyQuaternion(this.turned).applyQuaternion(this.q);
    bone.quaternion.premultiply(this.q.setFromAxisAngle(this.v.normalize(), angle));
    bone.updateWorldMatrix(false, false);
  }

  private limb(names: readonly string[], l: Limb, k: number): void {
    [l.upper, l.lower, l.tip ?? l.lower].forEach((dir, i) => {
      const bone = this.named.get(names[i]);
      if (!bone?.parent) return;
      bone.parent.updateWorldMatrix(true, false);
      bone.parent.getWorldQuaternion(this.q).invert();
      this.v.set(...dir).normalize().applyQuaternion(this.turned).applyQuaternion(this.q);
      bone.quaternion.slerp(this.q.setFromUnitVectors(Y, this.v), k);
      bone.updateWorldMatrix(false, false);
    });
  }

  dispose(): void { this.materials.forEach(m => m.dispose()); this.face.dispose(); }
}

export const mixLimb = (a: Limb, b: Limb, k: number): Limb => {
  const m = (p: Dir, q: Dir): Dir => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
  return { upper: m(a.upper, b.upper), lower: m(a.lower, b.lower), tip: m(a.tip ?? a.lower, b.tip ?? b.lower) };
};
