import * as THREE from 'three';
import { currentLanguage } from '../i18n';
import type { Language } from '../options';
import type { ClassId } from '../sim/types';

// 기존 영어·중국어 일러스트의 러닝셔츠는 그대로 둔다. 이미 로드한 배우도 즉시 갈아입는다.
const style: Record<Language, number> = { en: 0, 'zh-CN': 0, de: 1, es: 2, 'pt-BR': 3, tr: 4, ja: 5 };
const outfit = { get value() { return style[currentLanguage()]; } };
const dye: Record<ClassId, number> = { sword: 0xda3036, archer: 0x36a558, mage: 0x9752c2, priest: 0xffb51a };

// tools/lazykit.py의 팔·종아리 단면에 여유를 둔다. 외곽선도 같은 변형을 거친다.
function sleeve(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.uniforms.uSleepwear = outfit;
  shader.vertexShader = 'uniform int uSleepwear;\n' + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
    #include <begin_vertex>
    if (uSleepwear != 0) {
      bool winter = uSleepwear == 1 || uSleepwear == 4;
      float sideX = abs(position.x);
      vec2 arm = position.yz - vec2(1.107,0.);
      if (sideX > .15 && sideX < (winter ? .71 : .43) && length(arm) < .12) {
        transformed.yz += arm * (.30 + .12 * smoothstep(.24,.43,sideX));
      }
      vec2 calf = position.xz - vec2(sign(position.x)*.171,0.);
      if (winter && position.y > .11 && position.y < .26 && length(calf) < .13) {
        transformed.xz += calf * .52;
      }
    }
  `);
}

export function dressHero(mat: THREE.MeshToonMaterial, name: string, hero: ClassId): void {
  if (!['Tank','Shorts','Skin','Binding','Turnup'].includes(name)) return;
  mat.defines!.HERO_SLEEPWEAR = 1;
  if (name === 'Turnup') mat.defines!.INK_SHORTS = 1;
  const color = new THREE.Color(dye[hero]);
  mat.onBeforeCompile = shader => {
    shader.uniforms.uSleepwear = outfit;
    shader.uniforms.uDye = { value: color };
    if (name === 'Skin') sleeve(shader);
  };
}

export function fitSleeveOutline(mat: THREE.MeshBasicMaterial): void {
  const compile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    compile.call(mat, shader, renderer);
    sleeve(shader);
  };
}

export const CLOTH_PARS = /* glsl */ `
#ifdef HERO_SLEEPWEAR
  uniform int uSleepwear;
  uniform vec3 uDye;
  float stripe(float x, float pitch, float width) {
    float blur = max(.001, fwidth(x)/pitch);
    float d = abs(fract(x/pitch+.5)-.5);
    float band = 1.-smoothstep(width*.5-blur*.53,width*.5+blur*.53,d);
    return mix(band,width,smoothstep(.35,.85,blur));
  }
#endif
`;

// 몸통은 정면·등판, 소매는 팔을 따라 같은 천을 재단한다. 피부와 단추는 분리한다.
export const CLOTH = /* glsl */ `
#ifdef HERO_SLEEPWEAR
  if (uSleepwear != 0) {
    vec3 p = vRest;
    bool winter = uSleepwear == 1 || uSleepwear == 4;
    float x = abs(p.x);
    float cuff = winter ? .71 : .43;
    bool arm = x > .18 && length(p.yz-vec2(1.107,0.)) < .126;
    bool pants = p.y < .51;
    float cover = 1.;
    #ifdef INK_SKIN
      float top = step(.955,p.y)*step(p.y,1.222)*step(x,cuff);
      float leg = winter ? step(.115,p.y)*step(p.y,.36) : 0.;
      cover = max(top,leg);
    #endif
    #ifdef INK_SHORTS
      pants = true;
    #endif
    vec3 navy = vec3(.014,.033,.095);
    vec3 cream = vec3(1.,.917,.77);
    vec3 green = vec3(.007,.235,.061);
    vec3 ink = vec3(.014,.008,.026);
    vec3 cloth = uDye;
    vec2 uv = arm ? vec2(p.z+.52*(p.y-1.107),x) : vec2(p.x+.21*p.z,p.y);
    float collar = length(vec2(p.x, (p.y-1.21)*.86));
    float neck = fillShape(collar-.148)*step(.09,abs(p.z));
    float edge = arm ? fillShape(x-cuff)*fillShape(cuff-.046-x) : neck;
    float front = smoothstep(.065,.15,p.z);
    if (uSleepwear == 1) {
      float a = stripe(uv.x,.208,.43);
      float b = stripe(uv.y,.208,.43);
      cloth = mix(cloth,navy,.46*(a+b));
      cloth = mix(cloth,cream,.36*max(stripe(uv.x+.104,.208,.058),stripe(uv.y+.104,.208,.058)));
    } else if (uSleepwear == 4) {
      cloth = mix(cloth,cream,stripe(uv.x,.125,.44));
    } else if (!pants) {
      if (uSleepwear == 2) cloth = mix(cream,navy,stripe(uv.y,.133,.42));
      if (uSleepwear == 3) cloth = vec3(1.,.674,.019);
      if (uSleepwear == 5) {
        cloth = mix(navy,vec3(.129,.21,.41),.69*stripe(uv.x,.054,.14));
        float lapel = min(abs(p.x-.80*(p.y-.958)),abs(p.x+.80*(p.y-.958))+max(.958-p.y,0.));
        edge = max(arm ? edge : 0.,front*fillShape(lapel-.037));
      }
    }
    vec3 trim = uSleepwear == 3 ? green : (uSleepwear <= 2 ? navy : cream);
    cloth = mix(cloth,trim,edge);
    if (winter) {
      float placket = front*step(.54,p.y)*step(p.y,1.07);
      vec2 button = vec2(p.x,mod(p.y-.56,.136)-.068);
      cloth = mix(cloth,ink,placket*fillShape(x-.027));
      cloth = mix(cloth,cream,placket*fillShape(length(button)-.018));
    }
    // 바지 끈과 상의 밑단
    if (p.z > .38 && p.y < .52) cloth = cream;
    if (abs(p.y-.544) < .024 && p.z < .38) cloth *= .65;
    vec3 tint = mix(vec3(1.04,1.,.97),vec3(.48,.44,.67),shade);
    outgoingLight = mix(outgoingLight,cloth*tint*(1.-.34*occlusion)+vec3(.24,.16,.084)*rim,cover);
  }
#endif
`;
