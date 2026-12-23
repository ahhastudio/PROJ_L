// 개별 애니메이션을 받지 않는 몬스터도 같은 배우의 원본 형상을 쓴다.
// 종류별로 대기 자세를 한 번만 계산한다. 얼굴 그림, 뼈에 붙은 장식과 원래 법선도 보존한다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createActor, type Actor } from './assets';
import { applyLite } from './lite-model';
import type { Stage } from './scene';

interface Model { geometry: THREE.BufferGeometry; materials: THREE.MeshToonMaterial[]; }
const models = new Map<string, Model>();
const farModels = new Map<string, Model | null>();

/** 지금 자세 그대로 굳힌 한 부품의 형상(배우 좌표). */
export function posedPart(mesh: THREE.Mesh): THREE.BufferGeometry {
  const src = mesh.geometry;
  const count = src.attributes.position.count;
  const part = new THREE.BufferGeometry();
  const positions = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
  const normals = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
  const colors = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
  const uv = new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2);
  const p = new THREE.Vector3(), n = new THREE.Vector4();
  const { normal, color } = src.attributes;
  for (let i = 0; i < count; i++) {
    mesh.getVertexPosition(i, p);
    positions.setXYZ(i, p.x, p.y, p.z);
    n.set(normal.getX(i), normal.getY(i), normal.getZ(i), 0);
    if (mesh instanceof THREE.SkinnedMesh) mesh.applyBoneTransform(i, n);
    normals.setXYZ(i, n.x, n.y, n.z);
    if (color) colors.setXYZ(i, color.getX(i), color.getY(i), color.getZ(i));
    if (src.attributes.uv) uv.setXY(i, src.attributes.uv.getX(i), src.attributes.uv.getY(i));
  }
  part.setIndex(src.index ?? Array.from({ length: count }, (_, i) => i));
  part.setAttribute('position', positions);
  part.setAttribute('normal', normals);
  part.setAttribute('color', colors);
  part.setAttribute('uv', uv);
  return part.applyMatrix4(mesh.matrixWorld);
}

export function monsterModel(type: string): Model {
  let model = models.get(type);
  if (!model) models.set(type, model = bake(createActor(type)));
  return model;
}

/** 멀리 있는 무리용으로 더 줄인 모델. 이미 가벼워 더 줄일 것이 없으면 null. */
export function farMonsterModel(type: string): Model | null {
  let model = farModels.get(type);
  if (model === undefined) {
    const actor = createActor(type);
    farModels.set(type, model = applyLite(actor.object, 'far') ? bake(actor) : null);
  }
  return model;
}

/** 대기 자세로 굳혀 한 형상으로 합친다. */
function bake(actor: Actor): Model {
  actor.play('idle');
  actor.update(0);
  actor.object.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  const materials: THREE.MeshToonMaterial[] = [];
  actor.object.traverseVisible(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const mat = o.material as THREE.MeshToonMaterial;
    // 외곽선용 뒷면 껍질은 제외한다. 화면 잉크 패스가 경계를 그린다.
    if (!mat.color || mat.side === THREE.BackSide || !mat.visible) return;
    const copy = mat.clone();
    copy.defines = { ...mat.defines };
    copy.stencilWrite = false;
    // 임의의 깜빡임이 무리 전체의 표정으로 고정되지 않게 한다.
    if (copy.name === 'Face' && copy.map) {
      copy.map.offset.x = 0;
      // 얼굴은 머리 위 한 겹의 그림이다. 반투명 앞뒤를 따로 그릴 필요가 없다.
      copy.forceSinglePass = true;
    }
    materials.push(copy);
    parts.push(posedPart(o));
  });
  return { geometry: mergeGeometries(parts, true), materials };
}

/** 카메라 회전과 떠다니는 원점을 반영해 화면 밖 개체를 인스턴스 목록에서 뺀다. */
export class CrowdFrustum {
  private readonly frustum = new THREE.Frustum();
  private readonly sphere = new THREE.Sphere();
  private readonly view = new THREE.Matrix4();
  private readonly next = new THREE.Matrix4();
  private readonly offset = new THREE.Matrix4();
  private enabled = false;

  update(stage: Stage, fx: number, fy: number): boolean {
    const camera = stage.camera;
    if (!camera) return false;
    camera.updateMatrixWorld();
    this.next.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(this.offset.makeTranslation(-fx, 0, fy));
    if (this.enabled && this.view.equals(this.next)) return false;
    this.enabled = true;
    this.view.copy(this.next);
    this.frustum.setFromProjectionMatrix(this.view);
    return true;
  }

  visible(x: number, y: number, height: number, radius: number, padded = true): boolean {
    if (!this.enabled) return true;
    this.sphere.center.set(x, height * .5, -y);
    this.sphere.radius = padded ? Math.max(height, radius * 2) + .5 : Math.max(height * .5, radius);
    return this.frustum.intersectsSphere(this.sphere);
  }
}
