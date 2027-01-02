import { brushRandom, DETAILED, ILLUSTRATED } from './art-direction';
// 땅·길의 잔무늬: 구역 색(꼭짓점 색) 위에 무채색 밝기 무늬(public/assets/ground.jpg, 평균 0.5)를 ×2로 곱한다.
// R=풀, G=흙, B=큰 얼룩. 자리는 메시의 로컬 좌표(= sim 세계 좌표)라 떠다니는 원점이 움직여도 미끄러지지 않고,
// 멀리서는 밉맵이 평균(0.5 → ×1)으로 모여 무늬가 저절로 사라진다. 파일이 없으면 ×1(무늬 없음)로 남는다.
import * as THREE from 'three';
import { LITTER_HELPERS, LITTER_PAINT } from './ground-litter';
import { TERRAIN_PAINT, strataMap } from './landforms';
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

function illustratedGround(field: boolean, terrain: boolean, trail = false): string {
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
      ${DETAILED ? `
      // 그림책의 큰 색면을 먼저 잡고, 가까이에서만 붓 터치를 읽게 한다.
      float green = smoothstep(.02,.14,diffuseColor.g-diffuseColor.r)*(1.-vSoil);
      vec3 grass = diffuseColor.rgb * mix(vec3(.62,.81,1.13),vec3(.89,.82,.98),patchTone);
      grass += vec3(.006,.019,.045)*(1.-patchTone);
      diffuseColor.rgb = mix(diffuseColor.rgb,grass,green);
      diffuseColor.rgb *= 1. + brush * nearDetail * .92;
      ${terrain ? TERRAIN_PAINT + LITTER_PAINT : ''}
      ` : 'diffuseColor.rgb *= 1. + brush * nearDetail * 1.42;'}
    ` : `
      float u = abs(vRoadSide);
      float wear = u + ((micro.g-.5)*.48 + (mid.b-.5)*.83 + brush*.21)*nearDetail;
      if (wear > .99 + .1*(1.-nearDetail)) discard;
      float verge = smoothstep(.76,1.02,wear);
      float track = ${trail ? '0.' : '1. - smoothstep(.035,.11,abs(wear-.44))'};
      diffuseColor.rgb *= (micro.g+mid.g)*(.7+.3*wide) * vec3(1.11,.96,.84);
      diffuseColor.rgb *= 1. + .12*patchTone - .13*track + brush*nearDetail*1.7;
      diffuseColor.rgb *= mix(vec3(1.),vec3(.5,.47,.56),verge * nearDetail${trail ? ' * .55' : ''});
      ${DETAILED ? `
      float along = length(vGroundPos);
      float drift = .024*sin(along*.53)+.032*sin(along*.18)+.065*(mid.g-.5);
      float tire = ${trail ? '1.' : 'abs(u-.435+drift+.17*(micro.g-.5))'};
      float pressed = (1.-smoothstep(.023,.05,tire))*smoothstep(.35,.5,mid.b);
      float edge = smoothstep(.024,.05,tire)*(1.-smoothstep(.055,.082,tire));
      float broken = smoothstep(.435,.57,mid.b+.45*(micro.r-.5));
      float bank = smoothstep(.67,.93,wear+.18*(mid.g-.5));
      diffuseColor.rgb *= 1.+(.13*edge-.235*pressed+.085*broken-.12*bank)*nearDetail;
      diffuseColor.rgb *= mix(vec3(1.),vec3(.78,.94,.77),bank*broken*nearDetail);
      ` : ''}
    `}
    ${DETAILED ? `
    // 높은 시점에서는 설원과 풀밭의 밝은 무늬를 눌러 길 위 대열이 먼저 읽히게 한다.
    float overhead = smoothstep(.52,.94,abs(viewMatrix[1].z))*smoothstep(28.,105.,length(vViewPosition));
    ${field ? `
    float value = dot(diffuseColor.rgb,vec3(.299,.587,.114));
    diffuseColor.rgb *= 1. - .25*overhead*smoothstep(.22,.75,value);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.17,.24,.31),.10*overhead);
    ` : `
    diffuseColor.rgb *= mix(vec3(1.),vec3(1.13,1.04,.98),overhead);
    `}
    // 구름 그림자 두 겹. 큰 무늬를 지면 좌표에 놓아 카메라가 달려도 같이 밀리지 않는다.
    vec2 cloudUV = gq*vec2(.009,.014) - vec2(.0018,.0011)*uBreeze;
    float cloud = texture2D(groundMap,cloudUV).b;
    float sunBreak = smoothstep(.444,.55,cloud + .09*(mid.b-.5));
    float nearHome = 1.-smoothstep(4.,23.,length(vGroundPos));
    float clear = mix(sunBreak,1.,nearHome*.72);
    diffuseColor.rgb *= mix(vec3(.68,.8,.96),vec3(1.06,1.,.97),clear);
    diffuseColor.rgb += vec3(.006,.014,.031)*(1.-clear);
    ` : ''}
  }`;
}

/** 재질에 땅 무늬를 더한다. 흙의 몫을 꼭짓점 속성 soil에서 읽거나('field') 늘 흙이다('road'). 'trail'은 바퀴 자국 없는 밟힌 땅. bare는 집에서 그 거리(m)까지 길을 지운다. */
export function groundDetail<M extends THREE.Material>(mat: M, kind: 'field' | 'land' | 'road' | 'trail', breeze = { value: 0 }, bare?: { value: number }): M {
  const map = detailTexture();
  const field = kind !== 'road' && kind !== 'trail', terrain = DETAILED && kind === 'land';
  if (ILLUSTRATED) mat.defines = { ...mat.defines, INK_GROUND: 1 };
  mat.onBeforeCompile = (shader) => {
    if (DETAILED) shader.uniforms.uBreeze = breeze;
    if (bare) shader.uniforms.uBare = bare;
    shader.uniforms['groundMap'] = map;
    if (ILLUSTRATED) shader.uniforms.brushMap = { value: brushTile() };
    const road = ILLUSTRATED && !field;
    if (terrain) shader.uniforms.strataMap = { value: strataMap() };
    const attribute = terrain ? 'attribute float soil; attribute vec4 terrain;' : field ? 'attribute float soil;' : road ? 'attribute float roadSide;' : '';
    const assign = terrain ? 'vSoil = soil; land = terrain;' : field ? 'vSoil = soil;' : road ? 'vRoadSide = roadSide;' : '';
    const vary = `varying highp vec2 vGroundPos;
      ${terrain ? 'varying vec4 land;' : ''}
      ${field ? 'varying float vSoil;' : road ? 'varying float vRoadSide;' : ''}
    `;
    const samplers = (bare ? 'uniform float uBare;' : '') + (terrain ? 'uniform sampler2D strataMap;' : '') + (ILLUSTRATED ? 'uniform sampler2D groundMap, brushMap; uniform float uBreeze;' : 'uniform sampler2D groundMap;');
    const paint = (bare ? 'if (length(vGroundPos) < uBare) discard;\n' : '') + (ILLUSTRATED ? illustratedGround(field, terrain, kind === 'trail') : GLSL.replace('SOIL', field ? 'vSoil' : '1.0'));
    shader.vertexShader = `${attribute}\n${vary}${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGroundPos = position.xz; ${assign}`);
    shader.fragmentShader = `${samplers}\n${vary}${terrain && ILLUSTRATED ? LITTER_HELPERS : ''}${shader.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>\n${paint}`);
  };
  mat.customProgramCacheKey = () => `ground-${kind}${bare ? '-bare' : ''}`;
  return mat;
}
