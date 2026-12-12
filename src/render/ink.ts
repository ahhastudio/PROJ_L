// 잉크 만화풍(주소에 ?ink=0을 붙이면 끈다): 그늘의 펜 빗금과 얼룩진 색은 툰 재질에서, 안쪽 잉크선과 종이 느낌은 화면 한 장에서 그린다.
// 빗금은 물체 자리에 붙어 움직이고, 멀어지면 굵기를 유지하며 성기어진다.
import * as THREE from 'three';

export const INK = typeof location !== 'undefined' && new URLSearchParams(location.search).get('ink') !== '0';

const VERT_PARS = /* glsl */ `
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
}
`;
const FRAG_PARS = /* glsl */ `
varying vec3 vInkP; varying vec3 vInkN;
float inkHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float inkNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(inkHash(i), inkHash(i + vec3(1,0,0)), f.x), mix(inkHash(i + vec3(0,1,0)), inkHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(inkHash(i + vec3(0,0,1)), inkHash(i + vec3(1,0,1)), f.x), mix(inkHash(i + vec3(0,1,1)), inkHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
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

/** 툰 재질의 셰이더에 빗금을 넣는다(재질을 처음 컴파일하기 전에 한 번). */
function patchToon(): void {
  const s = THREE.ShaderLib.toon;
  s.vertexShader = s.vertexShader.replace('void main() {', `${VERT_PARS}void main() {`).replace('#include <fog_vertex>', `#include <fog_vertex>\n${VERT_MAIN}`);
  s.fragmentShader = s.fragmentShader.replace('void main() {', `${FRAG_PARS}void main() {`).replace('#include <opaque_fragment>', `${FRAG_MAIN}\n#include <opaque_fragment>`);
}
if (INK) patchToon();

const POST = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tColor, tDepth;
uniform vec2 uRes; uniform float uFar, uDpr; uniform vec2 uProj;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
float distAt(vec2 uv) { return exp2(texture2D(tDepth, uv).x * log2(uFar + 1.0)) - 1.0; }
vec3 posAt(vec2 uv) { float z = distAt(uv); return vec3((uv * 2.0 - 1.0) * uProj * z, -z); }
vec3 normAt(vec2 uv, vec2 e) {
  vec3 p = posAt(uv);
  vec3 l = p - posAt(uv - vec2(e.x, 0.0)), r = posAt(uv + vec2(e.x, 0.0)) - p;
  vec3 d = p - posAt(uv - vec2(0.0, e.y)), u = posAt(uv + vec2(0.0, e.y)) - p;
  vec3 n = cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u);
  return n / max(length(n), 1e-12);
}
vec3 chroma(vec3 c) { return c / max(dot(c, vec3(1.0)), 0.25); }
void main() {
  vec2 px = uDpr / uRes;
  // 화면에 고정된 흔들림·굵기 무늬는 움직일 때 선이 지글거려서 쓰지 않는다
  vec2 uv = clamp(vUv, px * 3.0, 1.0 - px * 3.0);
  float z = distAt(uv);
  float w = mix(1.15, 0.6, smoothstep(8.0, 40.0, z));
  vec2 e = px * w;
  float l = 1.0 / distAt(uv - vec2(e.x, 0.0)), r = 1.0 / distAt(uv + vec2(e.x, 0.0)), d = 1.0 / distAt(uv - vec2(0.0, e.y)), u = 1.0 / distAt(uv + vec2(0.0, e.y));
  float lap = (abs(l + r - 2.0 / z) + abs(d + u - 2.0 / z)) * z;
  float edge = smoothstep(0.03, 0.12, lap) * (1.0 - smoothstep(12.0, 40.0, z) * 0.75);
  vec3 n1 = normAt(uv + e, px), n2 = normAt(uv - e, px), n3 = normAt(uv + vec2(e.x, -e.y), px), n4 = normAt(uv + vec2(-e.x, e.y), px);
  float crease = max(1.0 - dot(n1, n2), 1.0 - dot(n3, n4));
  edge = max(edge, smoothstep(0.5, 1.0, crease) * 0.7 * (1.0 - smoothstep(9.0, 20.0, z)));
  vec3 c1 = chroma(texture2D(tColor, uv + e).rgb), c2 = chroma(texture2D(tColor, uv - e).rgb), c3 = chroma(texture2D(tColor, uv + vec2(e.x, -e.y)).rgb), c4 = chroma(texture2D(tColor, uv + vec2(-e.x, e.y)).rgb);
  edge = max(edge, smoothstep(0.2, 0.42, max(distance(c1, c2), distance(c3, c4))) * 0.7 * (1.0 - smoothstep(9.0, 20.0, z)));
  edge *= 1.0 - smoothstep(45.0, 130.0, z);
  vec3 c = texture2D(tColor, vUv).rgb;
  // 색: 채도를 조금 낮추고 대비를 올린 뒤 종이 결
  float y = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(y), c, 0.9);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.4);
  c *= vec3(1.02, 0.99, 0.93);
  float grain = noise(vUv / px * 0.9) * 0.6 + noise(vUv / px * 0.33 + 9.0) * 0.4;
  c *= 0.98 + 0.035 * grain;
  vec2 v = vUv - 0.5;
  c *= 1.0 - 0.16 * smoothstep(0.25, 0.75, dot(v, v) * 1.6);
  gl_FragColor = vec4(mix(c, vec3(0.06, 0.04, 0.06), edge), 1.0);
}`;

/** 잉크용 그림의 MSAA 표본 수. 휴대폰(특히 iOS)은 다중 표본 깊이를 옮겨 담다 깨져서 땅에 얼룩이 남으므로 끈다.
 *  주소의 ?msaa=0 / ?msaa=1로 강제할 수 있다. 휴대폰은 화면이 촘촘해 계단이 거의 보이지 않는다. */
function inkSamples(): number {
  if (typeof location === 'undefined') return 4;
  const forced = new URLSearchParams(location.search).get('msaa');
  if (forced !== null) return forced === '0' ? 0 : 4;
  return typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 ? 0 : 4;
}

/** 장면을 따로 그린 뒤 잉크선과 종이 느낌을 입혀 화면에 올린다. */
export class InkPass {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly mat: THREE.ShaderMaterial;
  private readonly quad = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly size = new THREE.Vector2();

  constructor(private readonly gl: THREE.WebGLRenderer) {
    this.target = new THREE.WebGLRenderTarget(4, 4, { samples: inkSamples(), depthTexture: new THREE.DepthTexture(4, 4, THREE.FloatType) });
    // 화면에 바로 그릴 때와 같은 색·섞기로 그리게 한다(sRGB 값 그대로 담는다)
    this.target.texture.colorSpace = THREE.SRGBColorSpace;
    this.target.texture.internalFormat = 'RGBA8';
    (this.target as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: POST,
      uniforms: { tColor: { value: this.target.texture }, tDepth: { value: this.target.depthTexture }, uRes: { value: new THREE.Vector2() }, uFar: { value: 1 }, uDpr: { value: 1 }, uProj: { value: new THREE.Vector2() } },
      depthTest: false, depthWrite: false, toneMapped: false,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    m.frustumCulled = false;
    this.quad.add(m);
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
    gl.setRenderTarget(null);
    (u.uRes.value as THREE.Vector2).copy(this.size);
    u.uFar.value = camera.far;
    u.uDpr.value = gl.getPixelRatio();
    const t = Math.tan((camera.fov * Math.PI) / 360);
    (u.uProj.value as THREE.Vector2).set(t * camera.aspect, t);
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
