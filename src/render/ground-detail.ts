// 땅·길의 잔무늬: 구역 색(꼭짓점 색) 위에 무채색 밝기 무늬(public/assets/ground.jpg, 평균 0.5)를 ×2로 곱한다.
// R=풀, G=흙, B=큰 얼룩. 자리는 메시의 로컬 좌표(= sim 세계 좌표)라 떠다니는 원점이 움직여도 미끄러지지 않고,
// 멀리서는 밉맵이 평균(0.5 → ×1)으로 모여 무늬가 저절로 사라진다. 파일이 없으면 ×1(무늬 없음)로 남는다.
import * as THREE from 'three';
import { THEMES, ZONES, type Weights } from './palettes';

/** 흙 무늬의 몫 0(풀)..1(흙): 황무지·마왕령·설원은 흙, 나머지는 풀. */
export function soilShare(w: Weights): number {
  const bare = w.zone[ZONES.indexOf('waste')] + w.zone[ZONES.indexOf('castle')];
  return Math.min(1, Math.max(bare, w.theme[THEMES.indexOf('snow')]));
}

let texture: { value: THREE.Texture } | null = null;

function detailTexture(): { value: THREE.Texture } {
  if (texture) return texture;
  const plain = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat);
  plain.needsUpdate = true;
  const slot: { value: THREE.Texture } = { value: plain };
  texture = slot;
  if (typeof document === 'undefined') return slot;
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
  new THREE.TextureLoader().load(`${base.endsWith('/') ? base : `${base}/`}assets/ground.jpg`, (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    slot.value = t;
  }, undefined, () => console.warn('땅 무늬를 불러오지 못해 민무늬로 둡니다'));
  return slot;
}

/** 나누는 수가 무늬 한 장이 덮는 폭(m). 서로 어긋난 배율·각도로 두 번씩 섞어 반복을 숨긴다. */
const GLSL = `{
  vec2 gq = mat2(0.8, -0.6, 0.6, 0.8) * vGroundPos;
  vec3 d1 = texture2D(groundMap, vGroundPos / 7.0).rgb;
  vec3 d2 = texture2D(groundMap, gq / 23.0).rgb;
  float blot = texture2D(groundMap, gq / 67.0).b + texture2D(groundMap, vGroundPos / 290.0).b;
  diffuseColor.rgb *= mix(d1.r + d2.r, d1.g + d2.g, SOIL) * blot;
}`;

/** 재질에 땅 무늬를 더한다. 흙의 몫을 꼭짓점 속성 soil에서 읽거나('field') 늘 흙이다('road'). */
export function groundDetail<M extends THREE.Material>(mat: M, kind: 'field' | 'road'): M {
  const map = detailTexture();
  const field = kind === 'field';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['groundMap'] = map;
    const vary = `varying highp vec2 vGroundPos;\n${field ? 'varying float vSoil;\n' : ''}`;
    shader.vertexShader = `${vary}${field ? 'attribute float soil;\n' : ''}${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGroundPos = position.xz;${field ? '\nvSoil = soil;' : ''}`);
    shader.fragmentShader = `uniform sampler2D groundMap;\n${vary}${shader.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>\n${GLSL.replace('SOIL', field ? 'vSoil' : '1.0')}`);
  };
  mat.customProgramCacheKey = () => `ground-${kind}`;
  return mat;
}
