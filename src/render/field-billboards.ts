// tools/bake-field-mobs.mjs로 구운 들판 무리. 가까운 모델과 같은 위치·방향 행렬을 쓴다.
import * as THREE from 'three';
import frames from './field-mobs.json';
import propFrames from './field-props.json';
import titleFrames from './title-walk.json';

type Frame = { row: number; size: number; center: number };
const rows = new Map(Object.entries(frames));
const walks = new Map(Object.entries(titleFrames.frames));
const props = new Map(Object.entries(propFrames));
const models = new Map<Frame, { geometry: THREE.PlaneGeometry; materials: THREE.ShaderMaterial; walking: boolean }>();

function loadAtlas(url: URL) {
  const texture = typeof document === 'undefined' ? new THREE.Texture() : new THREE.TextureLoader().load(url.href);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
const atlas = loadAtlas(new URL('./field-mobs.png', import.meta.url));
const propAtlas = loadAtlas(new URL('./field-props.png', import.meta.url));
const walkAtlas = loadAtlas(new URL('./title-walk.png', import.meta.url));

/** 한 주기에 나아가는 거리. 정면 보행 시트가 준비되기 전에는 일반 무리를 쓴다. */
export function titleStride(type: string): number {
  return typeof document !== 'undefined' && !walkAtlas.image ? 0 : walks.get(type)?.stride ?? 0;
}

/** 로딩 중이거나 이미지를 못 불러오면 기존 3D 무리를 유지한다. */
export function fieldBillboard(type: string, prepare = false, walking = false) {
  const walk = walking && walks.get(type);
  if (walk) return billboard(walk, walkAtlas, walks.size, false, true);
  const frame = rows.get(type);
  if (!frame || (!prepare && typeof document !== 'undefined' && !atlas.image)) return null;
  return billboard(frame, atlas, rows.size, false);
}

export function propBillboard(kind: string) {
  const frame = props.get(kind);
  return frame ? billboard(frame, propAtlas, props.size, true) : null;
}

export const propsReady = () => typeof document === 'undefined' || !!propAtlas.image;

function billboard(frame: Frame, atlas: THREE.Texture, height: number, prop: boolean, walking = false) {
  const cached = models.get(frame);
  if (cached) return cached;
  const geometry = new THREE.PlaneGeometry(frame.size, frame.size);
  const materials = new THREE.ShaderMaterial({
    fog: true,
    defines: { ROWS: height.toFixed(1), VIEWS: (walking ? titleFrames.views : 8).toFixed(1), TILE: '128.',
      ...(prop ? { FIELD_PROP: 1 } : {}), ...(walking ? { TITLE_WALK: 1 } : {}) },
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      atlas: { value: atlas }, row: { value: height - 1 - frame.row }, center: { value: frame.center },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      #include <logdepthbuf_pars_vertex>
      uniform float row, center;
      varying vec2 tile, vUv;
      #ifdef FIELD_PROP
        varying vec3 tint;
      #endif
      void main() {
        mat4 body = modelMatrix * instanceMatrix;
        vec4 world = body * vec4(0., center, 0., 1.);
        vec3 eye = cameraPosition - world.xyz;
        #ifdef TITLE_WALK
          // 풀백의 각 칸은 방향 대신 한 걸음의 시점이다.
          tile = vec2(floor(fract(instanceColor.r) * VIEWS), row);
        #else
          // 다른 가로·세로 배율이 시점 선택에 섞이지 않게 축 길이를 걷어낸다.
          vec2 localEye = vec2(dot(eye, body[0].xyz), dot(eye, body[2].xyz));
          #ifndef FIELD_PROP
            localEye /= vec2(length(body[0].xyz), length(body[2].xyz));
          #endif
          float angle = atan(localEye.x, localEye.y);
          tile = vec2(mod(floor(angle * (VIEWS / PI2) + .5), VIEWS), row);
        #endif
        #ifdef FIELD_PROP
          // 나무와 집은 바닥을 고정한다. 외곽에서 작아지거나 부서진 순간(크기 0)도 본체의 행렬을 따른다.
          tint = instanceColor;
          float scale = length(body[1].xyz);
          vec2 right = vec2(eye.z, -eye.x) / max(length(eye.xz), .0001);
          world.xz += right * position.x * scale;
          world.y += position.y * scale;
        #endif
        vec4 mvPosition = viewMatrix * world;
        #ifndef FIELD_PROP
          mvPosition.xy += position.xy * vec2(length(body[0].xyz), length(body[1].xyz));
        #endif
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
        #include <fog_vertex>
        vUv = uv;
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D atlas;
      varying vec2 tile, vUv;
      #ifdef FIELD_PROP
        varying vec3 tint;
      #endif
      void main() {
        // 가장 거친 밉의 반 픽셀만큼 안에서 읽어 이웃 칸이 비치지 않게 한다.
        float lod = clamp(log2(TILE * max(fwidth(vUv.x), fwidth(vUv.y))), 0., 3.);
        float pad = 4. / TILE;
        vec4 texel = textureLod(atlas, (tile + clamp(vUv, pad, 1. - pad)) / vec2(VIEWS, ROWS), lod);
        #ifdef FIELD_PROP
          texel.rgb *= tint;
        #endif
        if (texel.a < .34) discard;
        #include <logdepthbuf_fragment>
        gl_FragColor = vec4(texel.rgb, 1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const model = { geometry, materials, walking };
  models.set(frame, model);
  return model;
}
