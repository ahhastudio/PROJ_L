// 가벼운 모델: 원본 꼭짓점은 그대로 두고, 모양이 덜 변하는 순서로 삼각형을 합쳐 목록만 줄인다.
// 뼈대, 색, 얼굴 그림을 원본과 함께 쓰므로 움직임과 색이 그대로 이어진다.
import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { outlineGeometry } from './toon';

export const liteReady: Promise<void> = MeshoptSimplifier.ready;

export const triangles = (g: THREE.BufferGeometry): number => (g.index?.count ?? g.attributes.position?.count ?? 0) / 3;

/** 화면에 그려지는 겉모습. 외곽선용 뒷면 껍질은 뺀다. */
export function bodyMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverseVisible(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const mats: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some(m => m.visible && m.side !== THREE.BackSide)) out.push(o);
  });
  return out;
}

export const countTriangles = (root: THREE.Object3D): number => bodyMeshes(root).reduce((n, m) => n + triangles(m.geometry), 0);

/** 삼각형을 target개 가까이로 줄인 형상. 꼭짓점 자료는 원본과 함께 쓴다. error: 크기에 견준 변형 허용치(닿으면 target보다 많이 남긴다) */
export function simplify(src: THREE.BufferGeometry, target: number, error = 1): THREE.BufferGeometry {
  const { position, normal, color, uv } = src.attributes, count = position.count;
  const index = src.index ? Uint32Array.from(src.index.array) : Uint32Array.from({ length: count }, (_, i) => i);
  const at = new Float32Array(count * 3), extra = new Float32Array(count * 8);
  for (let i = 0; i < count; i++) {
    at.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
    if (normal) extra.set([normal.getX(i), normal.getY(i), normal.getZ(i)], i * 8);
    if (color) extra.set([color.getX(i), color.getY(i), color.getZ(i)], i * 8 + 3);
    if (uv) extra.set([uv.getX(i), uv.getY(i)], i * 8 + 6);
  }
  const groups = src.groups.length ? src.groups : [{ start: 0, count: index.length, materialIndex: 0 }];
  const share = target / (index.length / 3), out = src.clone(), parts: number[] = [];
  out.clearGroups();
  for (const g of groups) {
    const piece = index.slice(g.start, g.start + Math.min(g.count, index.length - g.start));
    const want = Math.max(12, Math.round(piece.length / 3 * share)) * 3;
    const [less] = MeshoptSimplifier.simplifyWithAttributes(piece, at, 3, extra, 8, [.35, .35, .35, .6, .6, .6, 1, 1], null, Math.min(want, piece.length), error, ['Permissive']);
    out.addGroup(parts.length, less.length, g.materialIndex);
    for (const i of less) parts.push(i);
  }
  if (!src.groups.length) out.clearGroups();
  out.setIndex(parts);
  return out;
}

/** 배우 하나를 통째로 target개 안팎으로 줄인다. 작은 부품이 사라지지 않게 큰 부품을 더 많이 줄인다. */
export function makeLite(root: THREE.Object3D, target: number, error = 1): void {
  const meshes = bodyMeshes(root), size = meshes.map(m => triangles(m.geometry) ** .8), sum = size.reduce((a, b) => a + b, 0);
  const done = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  meshes.forEach((m, i) => {
    const want = target * size[i] / sum;
    if (!done.has(m.geometry) && want < triangles(m.geometry)) done.set(m.geometry, simplify(m.geometry, want, error));
  });
  for (const m of meshes) {
    const less = done.get(m.geometry);
    if (!less) continue;
    // 외곽선 껍질은 별도 형상이다. 줄인 몸에서 다시 만들어야 몸보다 커 보이지 않는다.
    for (const shell of m.children) {
      if (shell instanceof THREE.Mesh && (shell.material as THREE.Material).side === THREE.BackSide) shell.geometry = outlineGeometry(less);
    }
    m.geometry = less;
  }
}
