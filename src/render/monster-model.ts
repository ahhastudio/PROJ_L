// 개별 애니메이션을 받지 않는 몬스터도 같은 배우의 원본 형상을 쓴다.
// 종류별로 대기 자세를 한 번만 계산한다. 얼굴 그림, 뼈에 붙은 장식과 원래 법선도 보존한다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createActor, type Actor } from './assets';
import { DETAILED } from './art-direction';
import { Assault } from '../motion/assault';
import { siegeStrike } from '../motion/siege-strikes';
import { SWING_HIT } from '../sim/yard-visitors';
import { FACES, type Face } from './face';
import { applyLite, simplify, triangles } from './lite-model';

export interface MonsterModel { geometry: THREE.BufferGeometry; materials: THREE.MeshToonMaterial[]; }
const models = new Map<string, MonsterModel>();
const farModels = new Map<string, MonsterModel | null>();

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
    else colors.setXYZ(i, 1, 1, 1);
    if (src.attributes.uv) uv.setXY(i, src.attributes.uv.getX(i), src.attributes.uv.getY(i));
  }
  part.setIndex(src.index ?? Array.from({ length: count }, (_, i) => i));
  part.setAttribute('position', positions);
  part.setAttribute('normal', normals);
  part.setAttribute('color', colors);
  part.setAttribute('uv', uv);
  return part.applyMatrix4(mesh.matrixWorld);
}

// toonFrom과 도형 배우가 만든 단색 부품만 합친다. 질감별 잉크 효과, 앞뒷면, 발광은 따로 유지한다.
function paintKey(m: THREE.MeshToonMaterial): string | null {
  if (!m.isMeshToonMaterial || m.name === 'Face' || m.transparent || m.alphaTest || m.map || m.alphaMap ||
      m.emissiveMap || m.lightMap || m.aoMap || m.normalMap || m.bumpMap || m.displacementMap ||
      !m.depthWrite || !m.depthTest || m.blending !== THREE.NormalBlending || m.polygonOffset ||
      m.opacity !== 1 || m.wireframe || m.clippingPlanes || !m.colorWrite) return null;
  return JSON.stringify([m.defines, m.side, m.gradientMap?.id, m.emissive.toArray(), m.emissiveIntensity,
    m.depthFunc, m.fog, m.toneMapped]);
}

// posedPart가 새로 만든 색 배열에만 재질색을 곱한다. 원본 배우와 다른 거리 단계는 건드리지 않는다.
function bakeTint(part: THREE.BufferGeometry, paint: THREE.MeshToonMaterial): void {
  const c = part.attributes.color, { r, g, b } = paint.color;
  for (let i = 0; i < c.count; i++) {
    if (paint.vertexColors) c.setXYZ(i, r * c.getX(i), g * c.getY(i), b * c.getZ(i));
    else c.setXYZ(i, r, g, b);
  }
}

/** 한 재질당 연속된 인덱스 구간 하나만 그린다. 두 자세가 있는 경우에도 부품 단위로 함께 옮긴다. */
export function mergeMonsterParts(parts: THREE.BufferGeometry[], paints: THREE.MeshToonMaterial[], face: Face): MonsterModel {
  const batches = new Map<string | number, number[]>();
  paints.forEach((m, i) => {
    const key = paintKey(m) ?? i;
    const batch = batches.get(key);
    if (batch) batch.push(i);
    else batches.set(key, [i]);
  });
  const ordered: THREE.BufferGeometry[] = [], materials: THREE.MeshToonMaterial[] = [], counts: number[] = [];
  for (const batch of batches.values()) {
    const mat = paints[batch[0]], copy = mat.clone();
    copy.defines = { ...mat.defines };
    copy.stencilWrite = false;
    if (copy.name === 'Face' && copy.map) {
      copy.map = copy.map.clone();
      copy.map.offset.x = FACES.indexOf(face) / FACES.length;
      copy.forceSinglePass = true;
    }
    if (batch.length > 1) {
      copy.color.setScalar(1);
      copy.vertexColors = true;
    }
    let count = 0;
    for (const i of batch) {
      const g = parts[i];
      if (batch.length > 1) bakeTint(g, paints[i]);
      ordered.push(g);
      count += g.index!.count;
    }
    materials.push(copy);
    counts.push(count);
  }
  const geometry = mergeGeometries(ordered);
  let start = 0;
  counts.forEach((count, i) => { geometry.addGroup(start, count, i); start += count; });
  return { geometry, materials };
}

export function monsterModel(type: string, marching = false): MonsterModel {
  const key = marching ? type + '-march' : type;
  const cached = models.get(key);
  if (cached) return cached;
  const model = marching ? marchPose(type) : bake(createActor(type));
  models.set(key, model);
  return model;
}

/** 보행과 공격 자세를 한 번만 굽고 같은 형상의 정점과 법선만 섞는다. 무리의 그리기 횟수는 그대로다. */
function marchPose(type: string): MonsterModel {
  const actor = createActor(type), a = new Assault(.5);
  actor.setVisitorPose?.('wait', 0, true, a);
  actor.play('idle');
  actor.update(0);
  const model = posedMonster(actor, 'fierce');
  const move = siegeStrike(type);
  if (!actor.setVisitorPose || !move) return model;
  const keys = [.39, move.drive, SWING_HIT, move.recover];
  const morph = model.geometry.morphAttributes;
  morph.position = [];
  morph.normal = [];
  for (let i = 0; i < 4 + keys.length; i++) {
    a.walking = i < 4;
    a.cycle = (i % 4) / 4;
    a.stride = 1.42;
    a.lean = .095;
    if (!a.walking) a.swingAt(type, keys[i - 4]);
    actor.play(a.walking ? 'walk' : 'idle');
    actor.update(i === 0 || i === 4 ? .26 : 0);
    const sample = posedMonster(actor, 'fierce');
    morph.position.push(sample.geometry.attributes.position);
    morph.normal.push(sample.geometry.attributes.normal);
  }
  return model;
}

/** 멀리 있는 무리용으로 더 줄인 모델. 이미 가벼워 더 줄일 것이 없으면 null. */
export function farMonsterModel(type: string): MonsterModel | null {
  let model = farModels.get(type);
  if (model === undefined) {
    const actor = createActor(type);
    model = applyLite(actor.object, 'far') ? bake(actor) : null;
    if (DETAILED && model) for (const m of model.materials) m.defines!.INK_COLUMN = 1;
    farModels.set(type, model);
  }
  return model;
}

// 화면 높이의 약 2% 이하인 대열. 조립이 끝난 자세에서 한 번 더 줄여
// 팔다리마다 최소 삼각형 예산을 따로 쓰지 않는다. 재질 구간과 색은 그대로 둔다.
const distant = new WeakMap<MonsterModel, MonsterModel>();
export function distantMonsterModel(model: MonsterModel): MonsterModel {
  const cached = distant.get(model);
  if (cached) return cached;
  const geometry = model.geometry, n = triangles(geometry);
  const reduced = n > 300 ? simplify(geometry, Math.max(200, n * .24), .24) : geometry;
  const result = triangles(reduced) < n * .9 ? { geometry: reduced, materials: model.materials } : model;
  distant.set(model, result);
  return result;
}

/** 대기 자세로 굳혀 한 형상으로 합친다. */
function bake(actor: Actor): MonsterModel {
  actor.play('idle');
  actor.update(0);
  return posedMonster(actor);
}

/** 현재 관절 자세를 유지해 들판 무리와 타이틀 걸음 시트에 공통으로 쓴다. */
export function posedMonster(actor: Actor, face: Face = 'sleepy'): MonsterModel {
  const parts: THREE.BufferGeometry[] = [];
  const materials: THREE.MeshToonMaterial[] = [];
  actor.object.updateMatrixWorld(true);
  actor.object.traverseVisible(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const mat = o.material as THREE.MeshToonMaterial;
    // 외곽선용 뒷면 껍질은 제외한다. 화면 잉크 패스가 경계를 그린다.
    if (!mat.color || mat.side === THREE.BackSide || !mat.visible) return;
    materials.push(mat);
    parts.push(posedPart(o));
  });
  return mergeMonsterParts(parts, materials, face);
}
