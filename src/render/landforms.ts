import * as T from 'three';
import { brushRandom } from './art-direction';
import { THEMES, ZONES, smoothstep, type Weights } from './palettes';

// 설원·숲·황무지·마왕령의 무늬를 기존 구역 경계와 같은 폭으로 섞는다.
export function terrainWeights(out: Float32Array, index: number, w: Weights, radius: number, yard: number) {
  const snow = w.theme[THEMES.indexOf('snow')];
  const wild = 1 - w.theme[THEMES.indexOf('kingdom')];
  const castle = w.zone[ZONES.indexOf('castle')];
  out[index] = snow * (1 - castle) * smoothstep(yard + 1, yard + 18, radius);
  out[index + 1] = (wild - snow) * w.zone[ZONES.indexOf('forest')];
  out[index + 2] = (wild - snow) * w.zone[ZONES.indexOf('waste')];
  out[index + 3] = wild * castle;
}

// 열두 개의 지층 조각을 한 변에 놓은 타일. 틈까지 거리, 표면 밝기, 층의 중심까지 거리를 저장한다.
// 모든 화면 픽셀에서 주변 점을 찾지 않고 한 번 구운 결과를 밉맵과 함께 쓴다.
let strata: T.DataTexture | undefined;
export function strataMap() {
  if (strata) return strata;
  const n = 12,
    size = 384,
    rand = brushRandom(351),
    bytes = new Uint8Array(size * size * 4);
  const sites = Array.from({ length: n * n }, () => [0.12 + 0.76 * rand(), 0.12 + 0.76 * rand(), rand()]);
  for (let i = 0; i < size * size; i++) {
    const x = (((i % size) + 0.5) * n) / size,
      y = ((Math.floor(i / size) + 0.5) * n) / size;
    let near = 9,
      next = 9,
      shade = 0;
    for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 1; j++) {
      for (let k = Math.floor(x) - 1; k <= Math.floor(x) + 1; k++) {
        const p = sites[((j + n) % n) * n + ((k + n) % n)];
        const d = (k + p[0] - x) ** 2 + (j + p[1] - y) ** 2;
        if (d < near) {
          next = near;
          near = d;
          shade = p[2];
        } else if (d < next) next = d;
      }
    }
    const gap = Math.sqrt(next) - Math.sqrt(near);
    bytes[i * 4] = 255 * Math.min(1, gap * 1.7);
    bytes[i * 4 + 1] = 255 * shade;
    bytes[i * 4 + 2] = 255 * Math.min(1, Math.sqrt(near));
    bytes[i * 4 + 3] = 255;
  }
  strata = new T.DataTexture(bytes, size, size);
  strata.wrapT = strata.wrapS = T.RepeatWrapping;
  strata.magFilter = T.LinearFilter;
  strata.minFilter = T.LinearMipmapLinearFilter;
  strata.generateMipmaps = true;
  strata.needsUpdate = true;
  return strata;
}

export const TERRAIN_PAINT = /*glsl*/ `
  // 초원과 숲의 큰 붓자국은 구릉을 따라 이어지고, 설원의 눈턱은 바람 방향으로 길어진다.
  vec2 bankUV = gq * vec2(.019,.061) + .113*(mid.rb-.5);
  float bank = texture2D(groundMap,bankUV).b;
  float sweep = bank + .26*(wide-1.) + .13*(micro.b-.5);
  float moss = smoothstep(.512,.535,sweep);
  float deep = 1.-smoothstep(.403,.46,sweep);
  float wild = smoothstep(9.,32.,length(vGroundPos));
  float meadow = (1.-vSoil)*wild;
  diffuseColor.rgb *= mix(vec3(1.),mix(vec3(.8,.88,.99),vec3(1.14,1.06,.9),moss),meadow*.7);
  diffuseColor.rgb *= mix(vec3(1.),vec3(.67,.83,1.),deep*land.y);
  diffuseColor.rgb += land.y*vec3(.018,.038,.011)*moss;

  float lip = smoothstep(.475,.499,sweep)*(1.-smoothstep(.503,.525,sweep));
  vec3 ice = diffuseColor.rgb * mix(vec3(.61,.77,1.),vec3(1.,1.01,1.04),smoothstep(.39,.5,sweep));
  ice += vec3(.124,.158,.157)*(lip + .68*smoothstep(.57,.615,sweep));
  diffuseColor.rgb = mix(diffuseColor.rgb,ice,land.x);

  // 두 가지 크기의 바위판에 같은 균열이 반복되지 않게, 땅의 붓 터치로 경계를 조금 굽힌다.
  vec2 bend = (mid.rb-.5)*1.35 + (micro.bg-.5)*.26;
  vec3 plate = texture2D(strataMap,(gq+bend)/35.).rgb;
  vec3 chip = texture2D(strataMap,(vGroundPos+.42*bend)/8.).rgb;
  float basal = land.z+land.w;
  float seam = (1.-smoothstep(.034,.098,plate.r))*smoothstep(.34,.52,bank+.07*chip.g);
  float fine = (1.-smoothstep(.047,.13,chip.r))*nearDetail*smoothstep(.2,.68,plate.g);
  float bevel = smoothstep(.062,.094,plate.r)*(1.-smoothstep(.094,.147,plate.r));
  vec3 stone = diffuseColor.rgb*(.81+.37*plate.g-.13*plate.b+.08*chip.g);
  stone *= 1.-.52*seam-.28*fine+.28*bevel;
  stone *= mix(vec3(.91,.89,.97),vec3(1.13,1.,.83),moss);
  diffuseColor.rgb = mix(diffuseColor.rgb,stone,basal);
  float molten = land.w*smoothstep(.48,.604,sweep)*nearDetail;
  float rim = 1.-smoothstep(.02,.31,plate.r);
  totalEmissiveRadiance += molten*(vec3(1.32,.132,.009)*seam+vec3(.19,.016,.002)*rim);
`;
