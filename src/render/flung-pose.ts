// 맞고 튕겨 나가는 몸의 자세. 배우의 뼈를 직접 돌려 두 자세를 굳히고, 셰이더가 그 사이를 오가며 팔다리를 허우적거리게 한다.
// 자세 0: 배를 얻어맞아 접힌 몸(팔다리와 고개가 온 쪽에 남는다). 자세 1: 대자로 뻗은 몸.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createActor, type Actor } from './assets';
import { FACES } from './face';
import { posedPart } from './monster-model';

/** turns: 배우 기준 축(+x 왼쪽, +y 위, +z 앞)으로 도는 각(라디안). aims: 그 뼈가 다음 뼈를 가리킬 방향. 부모 뼈부터 차례로 놓는다. */
interface Struck {
  turns: readonly (readonly [bone: string, x: number, y: number, z: number])[];
  aims: readonly (readonly [bone: string, child: string, x: number, y: number, z: number])[];
}
const POSES: readonly Struck[] = [
  {
    turns: [['spine_01', .3, 0, 0], ['spine_03', .2, 0, 0], ['Head', -.12, .1, .14]],
    aims: [
      ['upperarm_l', 'lowerarm_l', .42, .5, .9], ['lowerarm_l', 'hand_l', .2, .75, .7],
      ['upperarm_r', 'lowerarm_r', -.5, .1, .9], ['lowerarm_r', 'hand_r', -.15, .3, .95],
      ['thigh_l', 'calf_l', .3, .12, 1], ['calf_l', 'foot_l', .2, .35, .9],
      ['thigh_r', 'calf_r', -.38, -.25, 1], ['calf_r', 'foot_r', -.2, -.1, 1],
    ],
  },
  {
    turns: [['spine_01', -.24, 0, .1], ['spine_03', -.2, 0, .08], ['Head', -.22, .24, -.24]],
    aims: [
      ['upperarm_l', 'lowerarm_l', .9, .72, -.1], ['lowerarm_l', 'hand_l', .7, 1, .1],
      ['upperarm_r', 'lowerarm_r', -1, .28, -.2], ['lowerarm_r', 'hand_r', -1, -.15, .1],
      ['thigh_l', 'calf_l', .8, -.6, -.2], ['calf_l', 'foot_l', .75, -.5, -.6],
      ['thigh_r', 'calf_r', -.75, -.5, .45], ['calf_r', 'foot_r', -.9, -.75, .1],
    ],
  },
];
const UP = new THREE.Vector3(0, 1, 0);

/** 뼈 하나를 배우 기준 축으로 돌린다(자식은 따라온다). */
function turn(root: THREE.Object3D, bone: THREE.Object3D, q: THREE.Quaternion): void {
  const frame = root.getWorldQuaternion(new THREE.Quaternion());
  const parent = frame.invert().multiply(bone.parent!.getWorldQuaternion(new THREE.Quaternion()));
  bone.quaternion.premultiply(parent.clone().invert().multiply(q).multiply(parent));
  bone.updateMatrixWorld(true);
}

/** 배우에게 튕겨 나가는 자세를 씌운다. 네발짐승과 거미는 다리를 부챗살로 벌린다. */
export function strikePose(actor: Actor, pose: 0 | 1): void {
  const root = actor.object, q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), to = new THREE.Vector3();
  root.updateMatrixWorld(true);
  for (const [name, x, y, z] of POSES[pose].turns) {
    const bone = root.getObjectByName(name);
    if (bone) turn(root, bone, q.setFromEuler(e.set(x, y, z)));
  }
  for (const [name, child, x, y, z] of POSES[pose].aims) {
    const bone = root.getObjectByName(name), next = root.getObjectByName(child);
    if (!bone) continue;
    // 도형 배우의 팔다리는 한 마디다: 처음에는 아래로 늘어져 있다
    if (next) next.getWorldPosition(to).sub(bone.getWorldPosition(p)).applyQuaternion(root.getWorldQuaternion(q).invert());
    else to.set(0, -1, 0);
    turn(root, bone, q.setFromUnitVectors(to.normalize(), p.set(x, y, z).normalize()));
  }
  for (let i = 0; i < 8; i++) {
    const leg = root.getObjectByName('leg_' + i);
    if (!leg) break;
    leg.getWorldPosition(p);
    root.worldToLocal(p).setY(0).normalize();
    // 바깥쪽으로 들어 올린다. 자세마다 엇갈려 버둥거리는 것처럼 보인다
    const lift = (i + pose) % 2 ? 1.05 : .28;
    turn(root, leg, q.setFromAxisAngle(p.cross(UP).normalize(), lift));
  }
}

export interface FlungModel { geometry: THREE.BufferGeometry; materials: THREE.MeshToonMaterial[]; }
const models = new Map<string, FlungModel>();

/** 종류별 튕겨 나가는 몸: position·normal은 자세 0, aPose·aPoseN은 자세 1. 얼굴은 맞은 표정이다. */
export function flungModel(type: string): FlungModel {
  const cached = models.get(type);
  if (cached) return cached;
  const actor = createActor(type);
  const bake = (pose: 0 | 1, parts: THREE.BufferGeometry[], materials?: THREE.MeshToonMaterial[]) => {
    actor.play('idle');
    actor.update(0);
    strikePose(actor, pose);
    actor.object.updateMatrixWorld(true);
    actor.object.traverseVisible(o => {
      if (!(o instanceof THREE.Mesh)) return;
      const mat = o.material as THREE.MeshToonMaterial;
      if (!mat.color || mat.side === THREE.BackSide || !mat.visible) return;
      parts.push(posedPart(o));
      if (!materials) return;
      const copy = mat.clone();
      copy.defines = { ...mat.defines };
      copy.stencilWrite = false;
      if (copy.name === 'Face' && copy.map) {
        copy.map = copy.map.clone();
        copy.map.offset.x = FACES.indexOf('hurt') / FACES.length;
        copy.forceSinglePass = true;
      }
      materials.push(copy);
    });
  };
  const a: THREE.BufferGeometry[] = [], b: THREE.BufferGeometry[] = [], materials: THREE.MeshToonMaterial[] = [];
  bake(0, a, materials);
  bake(1, b);
  a.forEach((g, i) => { g.setAttribute('aPose', b[i].attributes.position); g.setAttribute('aPoseN', b[i].attributes.normal); });
  const model = { geometry: mergeGeometries(a, true), materials };
  models.set(type, model);
  return model;
}
