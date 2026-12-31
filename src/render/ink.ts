import { ARMOUR, INK_NOISE, PEN, BRUSH, COSTUME, GROVE, MASONRY, NIGHTCAP } from './brushwork';
import { DETAILED, ILLUSTRATED } from './art-direction';
// 잉크 만화풍(주소에 ?ink=0을 붙이면 끈다): 그늘의 펜 빗금과 얼룩진 색은 툰 재질에서, 안쪽 잉크선과 종이 느낌은 화면 한 장에서 그린다.
// 빗금은 물체 자리에 붙어 움직이고, 멀어지면 굵기를 유지하며 성기어진다.
import * as THREE from 'three';
import { CombatLight, COMBAT_HALO, COMBAT_POST } from './combat-light';
import { MOOD_POST, StageMood } from './stage-mood';
import { toonTarget } from './toon';

export const INK = typeof location !== 'undefined' && new URLSearchParams(location.search).get('ink') !== '0';

const VERT_PARS = /* glsl */ `
${DETAILED ? 'varying vec3 vRest;' : ''}
varying vec3 vInkP; varying vec3 vInkN;
`;
const VERT_MAIN = /* glsl */ `
{
  mat4 inkM = modelMatrix;
  #ifdef USE_INSTANCING
    inkM = modelMatrix * instanceMatrix;
  #endif
  vInkP = position * vec3(length(inkM[0].xyz), length(inkM[1].xyz), length(inkM[2].xyz));
  vInkN = normal;
  ${DETAILED ? 'vRest = position;' : ''}
}
`;
const FRAG_PARS = /* glsl */ `
varying vec3 vInkP; varying vec3 vInkN;
${INK_NOISE}
/** 펜 빗금 한 겹: 굵기가 들쭉날쭉하고 군데군데 끊긴다. w = 굵기 0..1 */
float inkLine(vec2 q, float freq, float w) {
  float n = inkNoise(vec3(q * freq * 0.22, 3.0));
  float x = q.x * freq + (n - 0.5) * 0.35;
  float thick = w * (0.8 + 0.35 * inkNoise(vec3(floor(x) * 7.3, q.y * freq * 0.12, 1.0)));
  float d = abs(fract(x) - 0.5) * 2.0, aa = fwidth(x) * 2.0;
  return 1.0 - smoothstep(thick - aa, thick + aa, d);
}
float inkHatch(vec2 q, float lod, float w) {
  float f0 = exp2(floor(lod)), k = smoothstep(0.35, 0.65, fract(lod));
  return mix(inkLine(q, f0, w), inkLine(q, f0 * 2.0, w), k);
}
`;
const FRAG_MAIN = /* glsl */ `
{
  vec3 an = abs(vInkN);
  vec2 q = an.y > max(an.x, an.z) ? vInkP.xz : an.x > an.z ? vInkP.zy : vInkP.xy;
  float dist = length(vViewPosition), far = 1.0 - smoothstep(35.0, 90.0, dist);
  // 얼룩진 색
  float blot = inkNoise(vInkP * 2.3) * 0.6 + inkNoise(vInkP * 7.0) * 0.4;
  outgoingLight *= 1.0 + (blot - 0.5) * 0.18 * far;
  #if NUM_DIR_LIGHTS > 0
    vec3 full = BRDF_Lambert(diffuseColor.rgb) * directionalLights[0].color;
    float lit = dot(reflectedLight.directDiffuse, vec3(1.0)) / max(dot(full, vec3(1.0)), 1e-5);
    // 화면에서 약 12픽셀 간격이 되게
    float lod = log2(80.0 / max(dist, 0.3));
    vec2 a = vec2(q.x * 0.82 + q.y * 0.57, q.y * 0.82 - q.x * 0.57), b = vec2(q.x * 0.82 - q.y * 0.57, q.y * 0.82 + q.x * 0.57);
    float ink = 0.0;
    if (far > 0.0) {
      ink = inkHatch(a, lod, 0.22) * 0.6 * (1.0 - smoothstep(0.4, 0.5, lit));
      ink = max(ink, inkHatch(b, lod, 0.16) * 0.6 * (1.0 - smoothstep(0.12, 0.2, lit)));
    }
    outgoingLight *= mix(vec3(1.0), vec3(0.62, 0.6, 0.72), (1.0 - smoothstep(0.5, 0.62, lit)) * 0.6);
    outgoingLight = mix(outgoingLight, outgoingLight * 0.2, ink * far);
  #endif
}
`;

const PAINT = /* glsl */ `
#if NUM_DIR_LIGHTS > 0
{
  vec3 sunDir = directionalLights[0].direction;
  vec3 full = BRDF_Lambert(diffuseColor.rgb) * directionalLights[0].color;
  float key = dot(reflectedLight.directDiffuse,vec3(1.)) / max(dot(full,vec3(1.)),.00001);
  float shade = 1. - smoothstep(.46,.91,key);
  float occlusion = 1. - smoothstep(.05,.59,key);
  #ifdef INK_COLUMN
    // 행군 방향에 상관없이 들판과 같은 햇빛으로 두 색면을 나눈다.
    // 작은 투구와 흰 옷도 볕에 하얀 점으로 튀지 않도록 밝은 끝만 눌러 준다.
    float light = smoothstep(.46,.82,dot(normal,sunDir)) * (1.-shade);
    outgoingLight *= mix(vec3(1.02,.97,.91),vec3(.56,.58,.84),shade);
    outgoingLight += vec3(.012,.009,.035)*shade + vec3(.036,.024,.008)*light;
    outgoingLight /= 1. + .58 * max(0.,max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b))-.48);
  #elif defined(INK_CROWD)
    // 습격의 인스턴스는 몇 픽셀에 불과하다. 큰 색면과 명암 경계만 남긴다.
    outgoingLight *= mix(vec3(1.04,1.,.96),vec3(.60,.61,.86),shade);
    outgoingLight += vec3(.006,.005,.017)*shade;
  #elif defined(INK_GROUND)
    outgoingLight *= mix(vec3(1.),${DETAILED ? 'vec3(.52,.69,1.18)' : 'vec3(.66,.76,1.18)'},occlusion);
    outgoingLight += diffuseColor.rgb * vec3(.0,.024,.085) * occlusion;
  #else
    float dist = length(vViewPosition);
    float detail = 1. - smoothstep(12.,42.,dist);
    vec3 eye = normalize(vViewPosition);
    // 축을 갈아타지 않고 물체 좌표에 비스듬히 투영해 둥근 면에서도 획이 이어진다.
    vec2 q = vInkP.xy + vInkP.z * vec2(.74,-.26);
    #if defined(INK_SKIN) || defined(INK_COTTAGE) || defined(INK_HOME) || defined(USE_MAP)
      float stroke = .5;
    #else
      float stroke = detail > .0 ? inkNoise(vInkP * 3.7) : .5;
    #endif
    // 세 단계 명암에 보랏빛 반사광, 역광 테두리, 빛을 향한 선명한 색면
    float nl = dot(normal,sunDir);
    float ndv = max(0.,dot(normal,eye));
    float light = smoothstep(.75,.82,nl) * smoothstep(.75,.96,key);
    float rim = (1. - smoothstep(.22,.39,ndv)) * smoothstep(.03,.74,nl) * detail;
    #if defined(INK_SKIN) || defined(USE_MAP)
      outgoingLight *= mix(vec3(1.035,1.,.98),vec3(.88,.76,.87),shade);
    #else
      outgoingLight *= mix(vec3(1.06,1.,.98),vec3(.71,.7,.94),shade);
    #endif
    outgoingLight += vec3(.012,.009,.035) * shade * (.45 + .55 * (1. - ndv));
    outgoingLight *= 1. + detail * .055 * (stroke-.5);
    outgoingLight += (diffuseColor.rgb * vec3(.13,.105,.039) + vec3(.045,.031,.015)) * light;
    #ifndef USE_MAP
      ${DETAILED ? `
      // 역광 아래의 가는 금빛과 넓은 하늘 반사광을 분리한다.
      float edgeLight = (1.-smoothstep(.12,.32,ndv))*smoothstep(-.22,.42,nl);
      #ifdef INK_HERO
        // 조준 시 해를 등진 옷과 머리카락에만 부드러운 보조광을 얹는다.
        float fill = shade*(.4+.6*ndv);
        outgoingLight += fill*diffuseColor.rgb*vec3(.39,.33,.32);
        outgoingLight += vec3(.27,.142,.041)*smoothstep(.1,.54,nl)*(1.-smoothstep(.18,.46,ndv));
      #endif
      #ifdef INK_PALISADE
        // 각 판자의 바닥과 바랜 상단. 원주를 따라 나뭇결을 가늘게 긋는다.
        float arc = atan(vRest.x,-vRest.z)*length(vRest.xz);
        float grain = inkNoise(vec3(arc*15.,vRest.y*1.2,1.));
        float boards = .5+.5*sin(arc*25.+.43*grain);
        float base = smoothstep(.04,.75,vRest.y);
        outgoingLight += diffuseColor.rgb * vec3(.43,.31,.23)*shade;
        outgoingLight *= mix(vec3(.51,.49,.67),vec3(1.15,1.08,1.),base);
        outgoingLight *= 1.+detail*(.22*(grain-.5)-.24*fillShape(boards-.04));
      #endif
      #ifdef INK_FOLIAGE
        float leafy = smoothstep(.026,.126,diffuseColor.g-diffuseColor.r);
        outgoingLight *= mix(vec3(1.),mix(vec3(.93,1.,.84),vec3(.74,.93,1.16),shade),leafy);
        outgoingLight += leafy*vec3(.009,.031,.048)*shade;
        outgoingLight += edgeLight*vec3(.25,.23,.055)*detail;
      #else
        outgoingLight += vec3(.40,.25,.075)*edgeLight*detail;
        outgoingLight += vec3(.032,.054,.104)*(1.-smoothstep(.05,.41,ndv))*shade*detail;
      #endif
      ` : 'outgoingLight += vec3(.39,.26,.105) * rim;'}
      // 피부와 회벽은 명암 면으로만 읽히게 하고 깊은 옷 주름에만 가는 펜 선을 남긴다.
      #if !defined(INK_SKIN) && !defined(INK_COTTAGE) && !defined(INK_HOME) && !defined(INK_HAIR) && !defined(INK_CANOPY)
        vec2 pen = mat2(.84,-.54,.54,.84)*q;
        outgoingLight *= 1. - .18 * nib(pen * 8.,.085) * detail * occlusion;
      #endif
      #ifdef INK_HAIR
        float lock = inkNoise(vInkP * vec3(27.,8.,25.));
        float gloss = dot(normal,normalize(eye+sunDir)) + .16 * (lock-.5);
        outgoingLight += vec3(.18,.091,.038) * smoothstep(.93,.98,gloss) * detail;
        outgoingLight *= 1. - .105 * smoothstep(.67,.75,lock) * detail;
      #endif
      ${DETAILED ? COSTUME + NIGHTCAP + ARMOUR + MASONRY : ''}
      ${DETAILED ? GROVE : `
      #ifdef INK_FOLIAGE
        // 잎 무더기는 밝고 어두운 색면, 줄기는 세로로 갈라진 결
        float green = smoothstep(.0,.07,diffuseColor.g - diffuseColor.r);
        float fleck = detail > .0 ? inkNoise(vInkP * mix(vec3(14.,1.6,14.),vec3(4.5,8.,4.5),green)) : .5;
        outgoingLight *= 1. - .32 * detail * smoothstep(.62,.69,fleck);
        outgoingLight += vec3(.117,.106,.033) * detail * smoothstep(.66,.72,1.-fleck) * (1.-shade);
      #endif
      `}
    #endif
  #endif
}
#endif
`;

/** 툰 재질의 셰이더에 빗금을 넣는다(재질을 처음 컴파일하기 전에 한 번). */
function patchToon(): void {
  const s = THREE.ShaderLib.toon;
  s.vertexShader = s.vertexShader.replace('void main() {', `${VERT_PARS}void main() {`).replace('#include <fog_vertex>', `#include <fog_vertex>\n${VERT_MAIN}`);
  s.fragmentShader = s.fragmentShader.replace('void main() {', `${FRAG_PARS}${ILLUSTRATED ? PEN : ''}${DETAILED ? BRUSH : ''}void main() {`).replace('#include <opaque_fragment>', `${ILLUSTRATED ? PAINT : FRAG_MAIN}\n#include <opaque_fragment>`);
}
if (INK) patchToon();

const POST = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tColor, tDepth;
uniform vec2 uRes; uniform float uFar, uDpr;
${COMBAT_POST}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
float distAt(vec2 uv) { return exp2(texture2D(tDepth, uv).x * log2(uFar + 1.0)) - 1.0; }
${MOOD_POST}
vec3 chroma(vec3 c) { return c / max(dot(c, vec3(1.0)), 0.25); }
void main() {
  vec2 px = uDpr / uRes;
  // 화면에 고정된 흔들림·굵기 무늬는 움직일 때 선이 지글거려서 쓰지 않는다
  vec2 sampleUV = waveUV(vUv);
  vec2 uv = clamp(sampleUV, px * 3.0, 1.0 - px * 3.0);
  float z = distAt(uv);
  float w = mix(1.15, 0.6, smoothstep(8.0, 40.0, z));
  vec2 e = px * w;
  float l = 1.0 / distAt(uv - vec2(e.x, 0.0)), r = 1.0 / distAt(uv + vec2(e.x, 0.0)), d = 1.0 / distAt(uv - vec2(0.0, e.y)), u = 1.0 / distAt(uv + vec2(0.0, e.y));
  // 앞쪽(가까운 쪽) 화소에만: 선이 물체 안쪽 가장자리에 붙어 칠과 어긋나지 않는다
  float lap = (max(2.0 / z - l - r, 0.0) + max(2.0 / z - d - u, 0.0)) * z;
  float edge = smoothstep(0.05, 0.14, lap) * (1.0 - smoothstep(12.0, 40.0, z) * 0.75);
  vec3 c1 = chroma(texture2D(tColor, uv + e).rgb), c2 = chroma(texture2D(tColor, uv - e).rgb), c3 = chroma(texture2D(tColor, uv + vec2(e.x, -e.y)).rgb), c4 = chroma(texture2D(tColor, uv + vec2(-e.x, e.y)).rgb);
  edge = max(edge, smoothstep(0.2, 0.42, max(distance(c1, c2), distance(c3, c4))) * 0.7 * (1.0 - smoothstep(9.0, 20.0, z)));
  edge *= 1.0 - smoothstep(45.0, 130.0, z);
  vec3 c = texture2D(tColor, sampleUV).rgb;
  castLight(c, edge, sampleUV, z);
  stageMood(c, edge, sampleUV, z);
  c = min(c,vec3(1.));
  // 색: 채도를 조금 낮추고 대비를 올린 뒤 종이 결
  float y = dot(c, vec3(0.299, 0.587, 0.114));
  #ifdef ILLUSTRATED
    // 따뜻한 빛, 남색 먹, 화면 바깥의 약한 감광. 중간 밝기에서만 종이 결을 보인다.
    c = mix(vec3(y), c, 1.035);
    c = mix(c, c*c*(3.-2.*c),.35);
    c += vec3(.019,.016,.049) * (1. - smoothstep(.08,.64,y));
    c *= vec3(1.015,1.,.975);
    c += (hash(gl_FragCoord.xy)-.5)*.011*y*(1.-y)*4.;
    vec2 v = vUv - vec2(.5,.53);
    c *= 1. - .15 * smoothstep(.085,.55,dot(v,v));
    ${DETAILED ? `
    // 밝은 면 안쪽은 바탕색을 머금는 얇은 선, 실루엣은 진한 자주색.
    float contour = smoothstep(.065,.16,lap);
    vec3 line = vec3(.066,.043,.105) + c*.16*(1.-contour);
    gl_FragColor = vec4(mix(c,line,edge*mix(.68,.96,contour)),1.);
    ` : 'gl_FragColor = vec4(mix(c,vec3(.068,.042,.098),edge*.96),1.);'}
  #else
  c = mix(vec3(y), c, 0.9);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.4);
  c *= vec3(1.02, 0.99, 0.93);
  float grain = noise(vUv / px * 0.9) * 0.6 + noise(vUv / px * 0.33 + 9.0) * 0.4;
  c *= 0.98 + 0.035 * grain;
  vec2 v = vUv - 0.5;
  c *= 1.0 - 0.16 * smoothstep(0.25, 0.75, dot(v, v) * 1.6);
  gl_FragColor = vec4(mix(c, vec3(0.06, 0.04, 0.06), edge), 1.0);
  #endif
}`;

/** 잉크용 그림의 MSAA 표본 수. 휴대폰(특히 iOS)은 다중 표본 깊이를 옮겨 담다 깨져서 땅에 얼룩이 남으므로 끈다.
 *  주소의 ?msaa=0 / ?msaa=1로 강제할 수 있다. 휴대폰은 화면이 촘촘해 계단이 거의 보이지 않는다. */
function inkSamples(): number {
  if (typeof location === 'undefined') return 4;
  const params = new URLSearchParams(location.search);
  const forced = params.get('msaa');
  if (forced !== null) return forced === '0' ? 0 : 4;
  if (params.has('scene') && !params.has('shot')) return 0;
  return typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 ? 0 : 4;
}

/** 장면을 따로 그린 뒤 잉크선과 종이 느낌을 입혀 화면에 올린다. */
export class InkPass {
  readonly target: THREE.WebGLRenderTarget;
  private readonly mat: THREE.ShaderMaterial;
  private readonly halo = new THREE.WebGLRenderTarget(1, 1, {
    depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  });
  private readonly bright = new THREE.Scene();
  private readonly quad = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly size = new THREE.Vector2();

  constructor(private readonly gl: THREE.WebGLRenderer, private readonly battle = new CombatLight(), private readonly mood = new StageMood()) {
    this.target = toonTarget(4, 4, inkSamples());
    // 화면에 바로 그릴 때와 같은 색·섞기로 그리게 한다(sRGB 값 그대로 담는다)
    this.target.texture.colorSpace = THREE.SRGBColorSpace;
    this.target.texture.internalFormat = 'RGBA8';
    (this.target as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    this.mat = new THREE.ShaderMaterial({
      defines: ILLUSTRATED ? { ILLUSTRATED: 1 } : {},
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: POST,
      uniforms: {
        tHalo: { value: this.halo.texture },
        uGloom: { value: mood.gloom }, uMoodDye: { value: mood.dye }, uPrint: { value: mood.print }, uPrintRun: { value: mood.run }, uMoodTime: mood.clock,
        uSource: { value: battle.light }, uShock: { value: battle.shock }, uDye: { value: battle.tint }, uBeat: { value: battle.beat },
        tColor: { value: this.target.texture }, tDepth: { value: this.target.depthTexture }, uRes: { value: new THREE.Vector2() }, uFar: { value: 1 }, uDpr: { value: 1 } },
      depthTest: false, depthWrite: false, toneMapped: false,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    m.frustumCulled = false;
    this.quad.add(m);
    const { tColor, uRes, uSource, uShock, uBeat } = this.mat.uniforms;
    const filter = new THREE.Mesh(m.geometry, new THREE.ShaderMaterial({
      uniforms: { tColor, uRes, uSource, uShock, uBeat },
      vertexShader: this.mat.vertexShader, fragmentShader: COMBAT_HALO,
      depthTest: false, depthWrite: false, toneMapped: false,
    }));
    filter.frustumCulled = false;
    this.bright.add(filter);
  }

  /** 전투의 빛이 번질 때만 쓰는 셰이더까지 미리 만든다. */
  prepare(): void {
    const before = this.gl.getRenderTarget();
    try {
      this.gl.setRenderTarget(this.halo);
      this.gl.compile(this.bright, this.cam);
      this.gl.setRenderTarget(null);
      this.gl.compile(this.quad, this.cam);
    } finally { this.gl.setRenderTarget(before); }
  }

  /** over: 잉크를 입히지 않고 맨 위에 그대로 올릴 화면 덧그림. */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, over: THREE.Object3D | null): void {
    const gl = this.gl, u = this.mat.uniforms;
    gl.getDrawingBufferSize(this.size);
    if (this.target.width !== this.size.x || this.target.height !== this.size.y) this.target.setSize(this.size.x, this.size.y);
    const shown = over?.visible ?? false;
    if (over) over.visible = false;
    gl.setRenderTarget(this.target);
    gl.render(scene, camera);
    if (this.battle.isIn(scene)) this.battle.prepare(camera);
    else this.battle.beat.set(0, 0, 0, 0);
    this.mood.prepare(camera);
    (u.uRes.value as THREE.Vector2).copy(this.size);
    if (this.battle.beat.x > .001) {
      const factor = Math.min(.25, 512 / Math.max(this.size.x, this.size.y));
      this.halo.setSize(Math.ceil(this.size.x * factor), Math.ceil(this.size.y * factor));
      gl.setRenderTarget(this.halo);
      gl.render(this.bright, this.cam);
    }
    gl.setRenderTarget(null);
    u.uFar.value = camera.far;
    u.uDpr.value = gl.getPixelRatio();
    gl.render(this.quad, this.cam);
    if (over && shown) {
      over.visible = true;
      const auto = gl.autoClear;
      gl.autoClear = false;
      gl.render(over as THREE.Scene, this.cam);
      gl.autoClear = auto;
    }
  }
}
