import { brushRandom, ILLUSTRATED } from './art-direction';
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
    t.anisotropy = ILLUSTRATED ? 4 : 8;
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

// 풀과 자갈을 같은 회색 붓자국으로 만들고, 길에서는 폭 방향의 좌표로 갓길을 깎는다.
let strokes: THREE.CanvasTexture | undefined;
function brushTile(): THREE.CanvasTexture {
  if (strokes) return strokes;
  const rand = brushRandom(1328);
  const canvas = document.createElement('canvas');
  const size = canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0,0,size,size);
  for (let i = 0; i < 380; i++) {
    const x = rand()*size, y = rand()*size;
    const count = 2 + Math.floor(rand()*5);
    for (let j = 0; j < count; j++) {
      const dx = rand()*50-25, dy = rand()*22-11, s = .28 + rand()*.86;
      ctx.save();
      ctx.translate(x+dx,y+dy);
      ctx.scale(s,s);
      ctx.rotate(rand()*.95-.48);
      ctx.fillStyle = rand() < .6 ? '#333333' : '#616161';
      ctx.beginPath();
      ctx.moveTo(-11,2); ctx.lineTo(0,-5); ctx.lineTo(8,-3); ctx.lineTo(6,1); ctx.lineTo(-5,4); ctx.fill();
      ctx.fillStyle = rand() < .33 ? '#949494' : '#dedede';
      ctx.beginPath();
      ctx.moveTo(-8,0); ctx.lineTo(2,-6); ctx.lineTo(7,-4); ctx.lineTo(5,-2); ctx.fill();
      ctx.restore();
    }
  }
  strokes = new THREE.CanvasTexture(canvas);
  strokes.wrapS = strokes.wrapT = THREE.RepeatWrapping;
  strokes.anisotropy = 2;
  return strokes;
}

function illustratedGround(field: boolean): string {
  return /* glsl */ `{
    vec2 gq = mat2(.8,-.6,.6,.8)*vGroundPos;
    vec3 micro = texture2D(groundMap,vGroundPos / 7.).rgb;
    vec3 mid = texture2D(groundMap,gq / 23.).rgb;
    float wide = texture2D(groundMap,gq / 73.).b + texture2D(groundMap,vGroundPos/290.).b;
    float brush = texture2D(brushMap,vGroundPos/12.).r - .502;
    float patchTone = smoothstep(.925,1.035,wide + .36*(mid.b-.5));
    float nearDetail = 1. - smoothstep(22.,84.,length(vViewPosition));
    ${field ? `
      float painted = smoothstep(.99,1.025,mid.b + .7*micro.b + .3*mid.r);
      vec3 cool = mix(vec3(.49,.77,.97),vec3(1.14,1.,.76),patchTone);
      cool *= mix(vec3(.82,.94,.97),vec3(1.03,1.03,.91),painted);
      cool = mix(vec3(.92,.96,.94),cool,.16 + .68*nearDetail);
      diffuseColor.rgb *= mix(cool,vec3(.94+.1*patchTone),vSoil);
      diffuseColor.rgb *= mix(micro.r+mid.r,micro.g+mid.g,vSoil) * (.48+.52*wide);
      diffuseColor.rgb *= 1. + brush * nearDetail * 1.42;
    ` : `
      float u = abs(vRoadSide);
      float wear = u + ((micro.g-.5)*.48 + (mid.b-.5)*.83 + brush*.21)*nearDetail;
      if (wear > .99 + .1*(1.-nearDetail)) discard;
      float verge = smoothstep(.76,1.02,wear);
      float track = 1. - smoothstep(.035,.11,abs(wear-.44));
      diffuseColor.rgb *= (micro.g+mid.g)*(.7+.3*wide) * vec3(1.11,.96,.84);
      diffuseColor.rgb *= 1. + .12*patchTone - .13*track + brush*nearDetail*1.7;
      diffuseColor.rgb *= mix(vec3(1.),vec3(.5,.47,.56),verge * nearDetail);
    `}
  }`;
}

/** 재질에 땅 무늬를 더한다. 흙의 몫을 꼭짓점 속성 soil에서 읽거나('field') 늘 흙이다('road'). */
export function groundDetail<M extends THREE.Material>(mat: M, kind: 'field' | 'road'): M {
  const map = detailTexture();
  const field = kind === 'field';
  if (ILLUSTRATED) mat.defines = { ...mat.defines, INK_GROUND: 1 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['groundMap'] = map;
    if (ILLUSTRATED) shader.uniforms.brushMap = { value: brushTile() };
    const road = ILLUSTRATED && !field;
    const attribute = field ? 'attribute float soil;' : road ? 'attribute float roadSide;' : '';
    const assign = field ? 'vSoil = soil;' : road ? 'vRoadSide = roadSide;' : '';
    const vary = `varying highp vec2 vGroundPos;
      ${field ? 'varying float vSoil;' : road ? 'varying float vRoadSide;' : ''}
    `;
    const samplers = ILLUSTRATED ? 'uniform sampler2D groundMap, brushMap;' : 'uniform sampler2D groundMap;';
    const paint = ILLUSTRATED ? illustratedGround(field) : GLSL.replace('SOIL', field ? 'vSoil' : '1.0');
    shader.vertexShader = `${attribute}\n${vary}${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGroundPos = position.xz; ${assign}`);
    shader.fragmentShader = `${samplers}\n${vary}${shader.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>\n${paint}`);
  };
  mat.customProgramCacheKey = () => `ground-${kind}`;
  return mat;
}
