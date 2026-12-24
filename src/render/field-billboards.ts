// tools/bake-field-mobs.mjs로 구운 들판 무리. 가까운 모델과 같은 위치·방향 행렬을 쓴다.
import * as THREE from 'three';
import frames from './field-mobs.json';

const rows = new Map(Object.entries(frames));
const models = new Map<string, { geometry: THREE.PlaneGeometry; materials: THREE.ShaderMaterial }>();
const atlas = typeof document === 'undefined' ? new THREE.Texture()
  : new THREE.TextureLoader().load(new URL('./field-mobs.png', import.meta.url).href);
atlas.colorSpace = THREE.SRGBColorSpace;

/** 로딩 중이거나 이미지를 못 불러오면 기존 3D 무리를 유지한다. */
export function fieldBillboard(type: string, prepare = false) {
  const frame = rows.get(type);
  if (!frame || (!prepare && typeof document !== 'undefined' && !atlas.image)) return null;
  const cached = models.get(type);
  if (cached) return cached;
  const geometry = new THREE.PlaneGeometry(frame.size, frame.size);
  const materials = new THREE.ShaderMaterial({
    fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      atlas: { value: atlas }, row: { value: rows.size - 1 - frame.row }, center: { value: frame.center },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      #include <logdepthbuf_pars_vertex>
      uniform float row, center;
      varying vec2 tile, vUv;
      void main() {
        mat4 body = modelMatrix * instanceMatrix;
        vec4 world = body * vec4(0., center, 0., 1.);
        vec3 eye = cameraPosition - world.xyz;
        float angle = atan(dot(eye, body[0].xyz), dot(eye, body[2].xyz));
        tile = vec2(mod(floor(angle * (8. / PI2) + .5), 8.), row);
        vec4 mvPosition = viewMatrix * world;
        mvPosition.xy += position.xy;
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
      void main() {
        // 가장 작은 밉은 한 칸 8px. 이웃 칸이 가장자리에 비치지 않게 반 픽셀 안에서 읽는다.
        float lod = clamp(log2(64. * max(fwidth(vUv.x), fwidth(vUv.y))), 0., 3.);
        vec4 texel = textureLod(atlas, (tile + clamp(vUv, .0625, .9375)) / 8., lod);
        if (texel.a < .34) discard;
        #include <logdepthbuf_fragment>
        gl_FragColor = vec4(texel.rgb, 1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const model = { geometry, materials };
  models.set(type, model);
  return model;
}
