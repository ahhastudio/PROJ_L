import { DETAILED, ILLUSTRATED } from './art-direction';
// 툰 재질과 뒤집힌 외곽선(inverted hull)
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

let gradient: THREE.DataTexture | null = null;

/** 3단 명암 그라디언트(그림자 / 중간 / 밝음). */
function toonGradient(): THREE.DataTexture {
  if (gradient) return gradient;
  const [dark, mid] = DETAILED ? [86, 164] : [110, 185];
  const data = new Uint8Array([dark, dark, dark, 255, mid, mid, mid, 255, 255, 255, 255, 255]);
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
  mat.shadowSide = THREE.DoubleSide;     // 밑이 뚫린 덤불도 그림자가 꽉 차게
  if (opts.emissive !== undefined) mat.emissive.setHex(opts.emissive);
  if (opts.transparent) {
    mat.transparent = true;
    mat.opacity = opts.opacity ?? 1;
    mat.depthWrite = false;
  }
  return mat;
}

const OUTLINE_COLOR = ILLUSTRATED ? 0x20162b : 0x241820;
/** 외곽선 껍데기를 눈길 방향으로 뒤로 미는 거리(두께의 배수). */
const OUTLINE_PUSH = 3;
// 한 모델의 모든 불투명 부품은 스텐실 번호를 공유한다. 0은 배경이다.
const silhouettes = { house: 1, sword: 2, archer: 3, mage: 4, priest: 5, monster: 6 } as const;
// 같은 종류라도 서로 겹친 두 몬스터의 경계는 남긴다. 상세 배우만 이 번호를 쓴다.
let nextMonster = silhouettes.monster as number;
export function monsterStencil(): THREE.Object3D['onBeforeRender'] {
  const ref = nextMonster;
  nextMonster = ref === 255 ? silhouettes.monster : ref + 1;
  // 재질은 복제본끼리 공유하므로 매번 그리기 직전에 그 배우의 번호로 맞춘다.
  return (_renderer, _scene, _camera, _geometry, material) => { material.stencilRef = ref; };
}

const outlineMaterials = new Map<string, THREE.MeshBasicMaterial>();
const outlineGeometries = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/** 법선 방향으로 thickness만큼 부풀린 뒷면만 그리는 재질. giant: 아주 큰 몸(용과 둥지)은 다가갈수록 선이 화면을 덮으므로, 보이는 굵기가 가까이 선 고양이의 선을 넘지 않게 줄인다 */
function outlineMaterial(thickness: number, ref: number, giant = false): THREE.MeshBasicMaterial {
  const key = `${thickness}:${ref}:${giant}`;
  let mat = outlineMaterials.get(key);
  if (mat) return mat;
  mat = new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide });
  if (ref) {
    mat.stencilWrite = true;
    mat.stencilWriteMask = 0;
    mat.stencilRef = ref;
    mat.stencilFunc = THREE.NotEqualStencilFunc;
  }
  // 두께는 값으로 넘긴다: 글로 박으면 두께마다 셰이더가 하나씩 생긴다. y는 눈길 방향으로 뒤로 미는 거리
  const uOutline = { value: new THREE.Vector2(+thickness.toFixed(4), +(thickness * OUTLINE_PUSH).toFixed(4)) };
  if (giant) mat.defines = { GIANT_NEAR: '.04' };
  const line = giant ? 'outlineWide' : 'uOutline.x', push = giant ? `outlineWide * ${OUTLINE_PUSH}.` : 'uOutline.y';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutline = uOutline;
    shader.vertexShader = 'uniform vec2 uOutline;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\n${giant ? `mat4 outlineAt = modelViewMatrix;
#ifdef USE_INSTANCING
  outlineAt = outlineAt * instanceMatrix;
#endif
float outlineWide = min(uOutline.x, max(-(outlineAt * vec4(position, 1.)).z, 6.) * .0036 / length(outlineAt[0].xyz));
#ifdef USE_INSTANCING
  // 렌즈가 파묻힌 금화는 껍데기 안쪽이 화면을 까맣게 덮으므로 선을 그리지 않는다
  if (length(outlineAt[3].xyz) < length(outlineAt[0].xyz) * 1.7) { transformed *= 0.; outlineWide = 0.; }
#endif
` : ''}transformed += normalize(normal) * ${line}${ILLUSTRATED ? ' * (1.03 - .23 * normal.y - .09 * normal.x)' : ''};`,
    ).replace(
      // 눈길 방향으로 두께의 몇 배만큼 뒤로 민다: 윤곽에서는 그대로 보이고, 코처럼 튀어나온 곳의 껍데기가 얼굴을 뚫고 나와 고리를 그리지 않는다
      '#include <project_vertex>',
      `#include <project_vertex>\nmvPosition.xyz += normalize(mvPosition.xyz) * ${push} * length(modelViewMatrix[0].xyz);\ngl_Position = projectionMatrix * mvPosition;`,
    );
  };
  mat.customProgramCacheKey = () => giant ? 'outline-giant' : 'outline';
  outlineMaterials.set(key, mat);
  return mat;
}

/** 꼭짓점을 합쳐 부드러운 법선을 만든 외곽선용 형상(모서리가 벌어지지 않게). 뼈대 메시면 뼈 가중치도 옮긴다. */
export function outlineGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry {
  let geo = outlineGeometries.get(source);
  if (geo) return geo;
  const bare = new THREE.BufferGeometry();
  bare.setAttribute('position', source.getAttribute('position'));
  for (const name of ['skinIndex', 'skinWeight']) {
    const a = source.getAttribute(name);
    if (a) bare.setAttribute(name, a);
  }
  if (source.index) {
    const end = source.userData.silhouetteCount;
    bare.setIndex(end ? new THREE.BufferAttribute(source.index.array.slice(0,end),1) : source.index);
  }
  geo = mergeVertices(bare, 1e-3);
  geo.computeVertexNormals();
  outlineGeometries.set(source, geo);
  return geo;
}

/**
 * mesh의 자식으로 외곽선 메시를 붙인다. InstancedMesh면 인스턴스 행렬과 개수를 공유하고,
 * SkinnedMesh면 같은 뼈대에 묶여 함께 움직인다(SkeletonUtils.clone이 복제본의 뼈대로 다시 묶는다).
 */
export function addOutline(mesh: THREE.Mesh, thickness = 0.06, silhouette?: keyof typeof silhouettes, giant = false): void {
  const geo = outlineGeometry(mesh.geometry);
  const ref = silhouette ? silhouettes[silhouette] : 0;
  if (ref) {
    // 눈꺼풀·머리카락 등 서로 파고드는 부품의 껍데기가 본체 안쪽에 잔선을 남기지 않게 한다.
    for (const fill of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      fill.stencilWrite = true;
      fill.stencilRef = ref;
      fill.stencilZPass = THREE.ReplaceStencilOp;
    }
  }
  const mat = outlineMaterial(thickness, ref, giant);
  let outline: THREE.Mesh;
  if (mesh instanceof THREE.SkinnedMesh) {
    const skinned = new THREE.SkinnedMesh(geo, mat);
    skinned.bind(mesh.skeleton, mesh.bindMatrix);
    skinned.frustumCulled = mesh.frustumCulled;
    outline = skinned;
  } else if (mesh instanceof THREE.InstancedMesh) {
    const inst = new THREE.InstancedMesh(geo, mat, mesh.instanceMatrix.count);
    inst.instanceMatrix = mesh.instanceMatrix;
    inst.frustumCulled = false;
    inst.onBeforeRender = () => { inst.count = mesh.count; };
    inst.count = mesh.count;
    outline = inst;
  } else {
    outline = new THREE.Mesh(geo, mat);
  }
  if (DETAILED && silhouette === 'house') mesh.receiveShadow = true;
  mesh.castShadow = true;        // 외곽선이 있는 것(나무·집·배우)은 그림자도 진다
  outline.name = 'outline';
  // 다른 부품도 먼저 스텐실에 칠해져야 한다.
  outline.renderOrder = mesh.renderOrder + (ref ? 1 : 0);
  mesh.add(outline);
}

/** 잉크와 컷인에서 깊이는 후처리에 쓰고, 스텐실은 본체와 외곽선을 그릴 때만 쓴다. */
export function toonTarget(width: number, height: number, samples: number): THREE.WebGLRenderTarget {
  const depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedInt248Type);
  depthTexture.format = THREE.DepthStencilFormat;
  return new THREE.WebGLRenderTarget(width, height, {
    samples, depthTexture, stencilBuffer: true, resolveStencilBuffer: false,
  });
}

let glow: THREE.CanvasTexture | null = null;

/** 가운데가 밝고 가장자리로 사라지는 둥근 빛 텍스처(빛 알갱이, 무기 빛, 번쩍임에 공유). */
export function glowTexture(): THREE.CanvasTexture {
  if (glow) return glow;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.25)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  glow = new THREE.CanvasTexture(c);
  glow.colorSpace = THREE.SRGBColorSpace;
  return glow;
}
