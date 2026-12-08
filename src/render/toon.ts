// 툰 재질과 뒤집힌 외곽선(inverted hull)
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

let gradient: THREE.DataTexture | null = null;

/** 3단 명암 그라디언트(그림자 / 중간 / 밝음). */
function toonGradient(): THREE.DataTexture {
  if (gradient) return gradient;
  const data = new Uint8Array([110, 110, 110, 255, 185, 185, 185, 255, 255, 255, 255, 255]);
  gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.generateMipmaps = false;
  gradient.needsUpdate = true;
  return gradient;
}

export interface ToonOptions {
  emissive?: number;
  transparent?: boolean;
  opacity?: number;
  vertexColors?: boolean;
}

export function toonMaterial(color: number, opts: ToonOptions = {}): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({
    color,
    gradientMap: toonGradient(),
    vertexColors: opts.vertexColors ?? false,
  });
  if (opts.emissive !== undefined) mat.emissive.setHex(opts.emissive);
  if (opts.transparent) {
    mat.transparent = true;
    mat.opacity = opts.opacity ?? 1;
    mat.depthWrite = false;
  }
  return mat;
}

const OUTLINE_COLOR = 0x241820;
const outlineMaterials = new Map<number, THREE.MeshBasicMaterial>();
const outlineGeometries = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/** 법선 방향으로 thickness만큼 부풀린 뒷면만 그리는 재질. 두께별로 공유한다. */
function outlineMaterial(thickness: number): THREE.MeshBasicMaterial {
  let mat = outlineMaterials.get(thickness);
  if (mat) return mat;
  mat = new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\ntransformed += normalize(normal) * ${thickness.toFixed(4)};`,
    );
  };
  mat.customProgramCacheKey = () => `outline-${thickness}`;
  outlineMaterials.set(thickness, mat);
  return mat;
}

/** 꼭짓점을 합쳐 부드러운 법선을 만든 외곽선용 형상(모서리가 벌어지지 않게). */
function outlineGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry {
  let geo = outlineGeometries.get(source);
  if (geo) return geo;
  const bare = new THREE.BufferGeometry();
  bare.setAttribute('position', source.getAttribute('position'));
  if (source.index) bare.setIndex(source.index);
  geo = mergeVertices(bare, 1e-3);
  geo.computeVertexNormals();
  outlineGeometries.set(source, geo);
  return geo;
}

/** mesh의 자식으로 외곽선 메시를 붙인다. InstancedMesh면 인스턴스 행렬과 개수를 공유한다. */
export function addOutline(mesh: THREE.Mesh, thickness = 0.06): void {
  const geo = outlineGeometry(mesh.geometry);
  const mat = outlineMaterial(thickness);
  let outline: THREE.Mesh;
  if (mesh instanceof THREE.InstancedMesh) {
    const inst = new THREE.InstancedMesh(geo, mat, mesh.instanceMatrix.count);
    inst.instanceMatrix = mesh.instanceMatrix;
    inst.frustumCulled = false;
    inst.onBeforeRender = () => { inst.count = mesh.count; };
    inst.count = mesh.count;
    outline = inst;
  } else {
    outline = new THREE.Mesh(geo, mat);
  }
  outline.name = 'outline';
  outline.renderOrder = mesh.renderOrder;
  mesh.add(outline);
}
