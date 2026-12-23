import * as THREE from 'three';
import type { CatSkin } from '../sim/cat-skins';
import { toonMaterial } from './toon';

const pattern = { tabby: 0, point: 1, solid: 2, patches: 3, bib: 4, spots: 5, golden: 6 };
interface Coat {
  base: number; marking: number; iris: number; pattern: keyof typeof pattern;
  ears?: number; width?: number; collar: number;
}
export const COATS: Record<CatSkin, Coat> = {
  ginger:   { base: 0xfdae55, marking: 0xe07c39, iris: 0xffda76, pattern: 'tabby', collar: 0x2f8f88 },
  siamese:  { base: 0xffe7c4, marking: 0x61434a, iris: 0x67dbff, pattern: 'point', collar: 0x479abc, ears: -.21, width: .96 },
  fold:     { base: 0xffd399, marking: 0xe89967, iris: 0x91ce94, pattern: 'tabby', collar: 0xc35162, ears: 1, width: 1.045 },
  american: { base: 0xc0c6cf, marking: 0x454255, iris: 0x95e6a5, pattern: 'tabby', collar: 0xb33f48, ears: .09 },
  russianBlue: { base: 0x78839a, marking: 0x454767, iris: 0x49ed9e, pattern: 'solid', collar: 0x964157, ears: .32, width: 1.085 },
  britishGolden: { base: 0xffda92, marking: 0xb56a37, iris: 0xffac39, pattern: 'golden', collar: 0x27618e, ears: .24, width: 1.11 },
  calico:   { base: 0xfff5df, marking: 0x453641, iris: 0xb1de6a, pattern: 'patches', collar: 0x278884 },
  tuxedo:   { base: 0x39354a, marking: 0x282537, iris: 0xffdb55, pattern: 'bib', collar: 0xd6424f },
  snow:     { base: 0xfff9f1, marking: 0xe4deec, iris: 0x78d0ff, pattern: 'solid', collar: 0x8860be, ears: -.15 },
  bengal:   { base: 0xedac62, marking: 0x693728, iris: 0xc0e74d, pattern: 'spots', collar: 0x337870, ears: .13, width: .97 },
};

// 한 마리의 머리·몸·꼬리·눈이 공유한다. 도감에서 바꿔 봐도 마당 고양이에 영향을 주지 않는다.
export class CatCoat {
  private readonly base = { value: new THREE.Color() };
  private readonly marking = { value: new THREE.Color() };
  private readonly iris = { value: new THREE.Color() };
  private readonly kind = { value: 0 };
  private readonly ginger = { value: false };
  private readonly oddEyes = { value: false };

  constructor() { this.set('ginger'); }

  set(id: CatSkin): void {
    const c = COATS[id];
    this.base.value.setHex(c.base);
    this.marking.value.setHex(c.marking);
    this.iris.value.setHex(c.iris);
    this.kind.value = pattern[c.pattern];
    this.ginger.value = id === 'ginger';
    this.oddEyes.value = id === 'snow';
  }

  eyes(): THREE.MeshBasicMaterial {
    const m = new THREE.MeshBasicMaterial({ vertexColors: true });
    m.customProgramCacheKey = () => 'cat-eyes';
    m.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { iris: this.iris, original: this.ginger, oddEyes: this.oddEyes });
      shader.vertexShader = 'varying float eyeSide;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        eyeSide = position.x;`);
      shader.fragmentShader = 'varying float eyeSide; uniform vec3 iris; uniform bool original, oddEyes;\n' +
        shader.fragmentShader.replace('#include <color_fragment>', `
          #include <color_fragment>
          if (!original && vColor.r > .42 && vColor.b < .3) {
            vec3 tint = oddEyes && eyeSide > 0. ? vec3(1., .51, .06) : iris;
            diffuseColor.rgb = tint * (.4 + .8 * vColor.g);
          }`);
    };
    return m;
  }

  fur(part: 'head' | 'body' | 'tail'): THREE.MeshToonMaterial {
    const m = toonMaterial(0xffffff, { vertexColors: true });
    m.customProgramCacheKey = () => 'cat-fur-' + part;
    m.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { baseCoat: this.base, marking: this.marking, kind: this.kind, original: this.ginger });
      shader.vertexShader = 'varying vec3 furPos;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        furPos = position;`);
      shader.fragmentShader = `
        #define CAT_${part.toUpperCase()}
        varying vec3 furPos;
        uniform vec3 baseCoat, marking;
        uniform int kind;
        uniform bool original;
        float furPatch(vec3 p, vec3 center, vec3 radius) {
          float d = length((p - center) / radius);
          float edge = max(.003, fwidth(d) * .6);
          return 1. - smoothstep(1. - edge, 1. + edge, d);
        }
      ` + shader.fragmentShader.replace('#include <color_fragment>', furShader);
    };
    return m;
  }
}

// 빨강·초록 채널에 구운 줄무늬와 흰 털의 경계가 겹치면 귀 안쪽 또는 발바닥이다.
const furShader = `
  vec3 p = furPos;
  vec2 edge = max(fwidth(vColor.rg), vec2(1e-4));
  vec2 on = clamp((vColor.rg - .5) / edge + .5, 0., 1.);
  vec3 cream = vec3(1., .896, .716);
  vec3 pink = vec3(1., .285, .307);
  vec3 coat = mix(original ? vec3(.986, .427, .092) : baseCoat,
                  original ? vec3(.758, .201, .041) : marking, on.x);
  coat = mix(coat, mix(cream, pink, on.x), on.y);
  coat *= 1. - .16 * on.x * (1. - on.y) * (1. - smoothstep(.03, .13, vColor.r - .5));
  if (kind == ${pattern.point}) {
    #ifdef CAT_HEAD
      float mask = length(vec3(p.x, p.y + .17, p.z - .87) / vec3(.94, .78, .95));
      float point = max(1. - smoothstep(.66, 1.14, mask), smoothstep(.52, .88, p.y) * smoothstep(.45, .79, abs(p.x)));
    #elif defined(CAT_TAIL)
      float point = 1.;
    #else
      float point = 1. - smoothstep(.19, .66, p.y);
      if (p.y > 1.1 && p.z > 1.3) point = smoothstep(1.35, 2.12, p.z);
    #endif
    coat = mix(baseCoat, marking, point);
  } else if (kind == ${pattern.solid}) {
    coat = baseCoat;
  } else if (kind == ${pattern.golden}) {
    // 골든 셰이디드. 정수리와 등에 짙은 털끝을 두고 눈 아래에서 턱까지 밝힌다.
    #ifdef CAT_HEAD
      float crown = smoothstep(.05, .96, p.y - .19 * p.z + .17 * abs(p.x));
      float cheeks = 1. - smoothstep(.75, 1.07, length(vec3(abs(p.x) - .36, p.y + .55, p.z - .77) / vec3(.64, .39, .68)));
      float rim = 1. - smoothstep(.30, .41, length(vec2(abs(p.x) - .49, p.y + .065)));
      float bib = max(cheeks, .74 * rim * smoothstep(.62, .86, p.z));
      coat = mix(mix(baseCoat, marking, crown * .88), cream, bib);
    #elif defined(CAT_TAIL)
      coat = mix(baseCoat, marking, .34 + .66 * smoothstep(-.5, 1., vColor.g));
    #else
      float back = smoothstep(.23, 1.42, p.y - .38 * p.z);
      coat = mix(mix(baseCoat, marking, .65 * back), cream, on.y);
    #endif
  } else if (kind == ${pattern.bib}) {
    coat = mix(baseCoat, cream, on.y);
  } else if (kind == ${pattern.patches}) {
    vec3 marmalade = vec3(.98, .338, .065);
    #ifdef CAT_HEAD
      coat = mix(baseCoat, marmalade, furPatch(p, vec3(-.73,.57,.28), vec3(.74,.87,1.09)));
      coat = mix(coat, marking, furPatch(p, vec3(.83,.77,.1), vec3(.68,.68,1.04)));
      coat = mix(coat, marking, furPatch(p, vec3(-.42,.17,-.89), vec3(.48,.55,.46)));
    #elif defined(CAT_TAIL)
      coat = mix(marmalade, marking, on.x);
    #else
      coat = mix(baseCoat, marmalade, furPatch(p, vec3(.95,1.,-.15), vec3(.93,.7,1.4)));
      coat = mix(coat, marking, max(furPatch(p, vec3(-1.14,.86,-.75), vec3(.85,.68,.96)),
                                   furPatch(p, vec3(.38,1.44,-1.54), vec3(.95,1.35,.78))));
    #endif
    coat = mix(coat, baseCoat, on.y);
  } else if (kind == ${pattern.spots}) {
    #ifdef CAT_BODY
      vec3 q = p * vec3(6.,8.,6.);
      float spot = sin(q.x + .6 * sin(q.z)) * cos(q.z + .5 * sin(q.y)) + .6 * sin(q.y + q.z);
      coat = mix(baseCoat, marking, smoothstep(.38, .50, spot) * (1. - .57 * smoothstep(.74,.91,spot)));
      coat = mix(coat, cream, on.y);
    #endif
  }
  if (kind != 0) coat = mix(coat, pink, on.x * on.y);
  diffuseColor.rgb *= coat * pow(vec3(.40 + .60 * vColor.b), vec3(.55, 1.1, 1.1));`;
