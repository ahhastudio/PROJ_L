// 엔딩에서 화면 맨 위에 덮는 두 가지: 광선이 달리는 동안 끊기지 않는 속도선과, 광선이 밀어붙이는 화면 위에 비스듬히 꽂히는 비웃는 마왕의 칸.
// 칸은 화면을 통째로 갈아 끼우지 않으므로 광선이 한순간도 사라지지 않는다. 광선이 밀어붙이면 칸에 금이 가고, 끝내 조각나 날아간다.
import * as T from 'three';
import { ENDING, kick, panelIn, panelOut, ramp } from '../../ending-cinema';
import type { Stage } from '../scene';
import { GUARDIAN_DYES } from './fx';

/** 칸의 기울기와, 칸이 시작되는 자리(화면 높이 1, 가운데가 0). 세로 화면에서는 위쪽 절반을 덮는다. */
const SLANT = .3, EDGE = -.07, TALL_EDGE = .03, COLS = 9, ROWS = 6;

/** 화면을 덮는 들쭉날쭉한 삼각형들. 멀쩡할 때는 한 장으로 붙어 있다. */
function shards(): T.BufferGeometry {
  const at: number[] = [], heart: number[] = [], corner: number[] = [], rnd = (i: number, k: number): number => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const node = (x: number, y: number): [number, number] => {
    const i = y * (COLS + 1) + x, inside = x > 0 && x < COLS, within = y > 0 && y < ROWS;
    return [(x + (inside ? .7 * (rnd(i, 1) - .5) : 0)) / COLS, (y + (within ? .7 * (rnd(i, 2) - .5) : 0)) / ROWS];
  };
  let n = 0;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const a = node(x, y), b = node(x + 1, y), c = node(x + 1, y + 1), d = node(x, y + 1);
    for (const tri of rnd(n, 3) > .5 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]) {
      const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
      tri.forEach((p, k) => { at.push(p[0], p[1], 0); heart.push(cx, cy, rnd(n, 4), rnd(n, 5)); corner.push(+(k === 0), +(k === 1), +(k === 2)); });
      n++;
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(at, 3));
  g.setAttribute('heart', new T.Float32BufferAttribute(heart, 4));
  g.setAttribute('corner', new T.Float32BufferAttribute(corner, 3));
  return g;
}

const PANEL_VERT = /* glsl */ `
attribute vec4 heart; attribute vec3 corner;
uniform float uAspect, uOut; uniform vec2 uAim;
varying vec2 vUv; varying vec3 vCorner; varying float vSeed;
void main() {
  vUv = position.xy; vCorner = corner; vSeed = heart.z;
  vec2 wide = vec2(uAspect,1.), from = (position.xy-heart.xy)*wide, away = (heart.xy-uAim)*wide;
  float far = length(away), k = max(0.,uOut-.1*far*(1.-uOut));
  // 광선이 부딪힌 자리에서 바깥으로, 렌즈 쪽으로 커지며 뒤집혀 날아간다
  float turn = k*(heart.z-.5)*7., flip = cos(k*(3.+5.*heart.w)), grow = 1.+k*(.5+1.5*heart.w);
  vec2 q = mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*(from*vec2(flip,1.))*grow;
  vec2 at = heart.xy*wide + away/max(.05,far)*(1.3+1.5*heart.z)*k + vec2(.7*k,-.5*k*k);
  gl_Position = vec4((at+q)/wide*2.-1.,0.,1.);
}`;

const PANEL_FRAG = /* glsl */ `
uniform sampler2D tPanel;
uniform float uAspect, uIn, uOut, uCrack, uHeat;
varying vec2 vUv; varying vec3 vCorner; varying float vSeed;
void main() {
  vec2 p = (vUv-.5)*vec2(uAspect,1.);
  bool tall = uAspect < 1.;
  float rest = tall ? ${TALL_EDGE} : ${EDGE}, end = tall ? .75 : uAspect*.5+.25;
  float edge = mix(end,rest,uIn), d = (tall ? p.y-.16*p.x : p.x-${SLANT}*p.y)-edge;
  if (d < 0.) discard;
  // 얼굴이 칸의 한가운데에 오게 옮겨 뜬다. 꽂히는 동안은 그림이 칸보다 늦게 따라온다
  float mid = tall ? (rest+.5)*.5 : (rest+uAspect*.5)*.5, late = (1.-uIn)*.35;
  vec2 uv = tall ? vec2(vUv.x,vUv.y-mid-late) : vec2(vUv.x-(mid+late)/uAspect,vUv.y);
  vec3 col = texture2D(tPanel,clamp(uv,.002,.998)).rgb;
  // 광선의 빛이 칸의 가장자리로 새어 든다
  col += vec3(1.,.72,.3)*uHeat*.55*exp(-d*7.);
  // 광선 쪽부터 번지는 금
  float rim = min(vCorner.x,min(vCorner.y,vCorner.z)), w = .006+.03*uCrack;
  if (uCrack > 0. && rim < w && d < uCrack*(.35+.9*vSeed)) col = rim < w*.5 ? vec3(1.) : vec3(.12,.05,.13);
  if (uOut > 0. && rim < .05) col = rim < .032 ? vec3(1.,.98,.88) : vec3(1.,.62,.16);
  if (d < .034) col = d < .008 || d > .028 ? vec3(.09,.035,.1) : vec3(1.,.985,.93);
  float a = 1.-smoothstep(.72,1.,uOut);
  if (a <= 0.) discard;
  gl_FragColor = vec4(col,a);
}`;

const LINE_FRAG = /* glsl */ `
uniform float uAspect, uSpeed, uTime; uniform vec2 uAim; uniform vec3 uDyes[4];
varying vec2 vUv;
float hash(float n) { return fract(sin(n)*43758.5453); }
void main() {
  // 들판에서 날 때의 속도선(screen-fx.ts)과 같은 붓획. 광선이 뚫고 가는 자리로 모인다
  vec2 p = (vUv-uAim)*vec2(uAspect,1.);
  float r = length((vUv-.5)*vec2(uAspect,1.))/length(vec2(uAspect,1.)*.5), a = (atan(p.y,p.x)/6.2831853+.5)*120.;
  float cell = floor(a), rnd = hash(cell*2.31), out1 = length(p);
  float ph = fract(out1*1.15-uTime*(2.3+2.6*rnd)+hash(cell*9.13)), dash = smoothstep(0.,.04,ph)*(1.-smoothstep(.22,.55,ph));
  float w = .06+.17*hash(cell*4.71), on = step(1.-uSpeed*.8,hash(cell*7.77)), tip = smoothstep(.4,.9,r)*smoothstep(.16,.42,out1);
  float side = abs(fract(a)-.5), line = on*step(side,w*(.27+tip))*dash*tip, ink = on*step(side,w*(.41+tip))*dash*tip;
  float fringe = smoothstep(.5,1.,r)*uSpeed;
  float dark = max(.2*fringe,ink*.8*uSpeed), light = line*(.35+.6*uSpeed);
  vec3 dye = hash(cell*1.77) > .72 ? mix(uDyes[int(4.*hash(cell*5.9))],vec3(1.),.35) : vec3(1.,.95,.8);
  float alpha = light+dark*(1.-light);
  if (alpha < .004) discard;
  gl_FragColor = vec4((dye*light+vec3(.06,.02,.09)*dark*(1.-light))/alpha,alpha);
}`;

/** 광선이 달리는 속도감 0..1. 결계에 박혀도, 마왕에게 막혀도 다 사라지지는 않는다. */
export function endingSpeed(t: number): number {
  const E = ENDING, rushing = ramp(t, E.shatter - .06, E.shatter + .1), braced = ramp(t, E.clash, E.clash + .2), broke = ramp(t, E.give - .1, E.give + .1);
  const base = .62 + .38 * rushing - .42 * braced * (1 - broke) + .4 * broke * braced;
  return Math.min(1, base + .4 * kick(t, 0, .3) + E.seals.reduce((sum, at) => sum + .3 * kick(t, at, .14), 0) + .5 * kick(t, E.clash, .2)) * (1 - ramp(t, E.void - .02, E.void + .2));
}

export class EndingLens {
  private readonly scene = new T.Scene();
  private readonly cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly size = new T.Vector2();
  private readonly aim = new T.Vector2(.5, .5);
  private readonly aspect = { value: 1 };
  private readonly v = new T.Vector3();
  private shot: T.FramebufferTexture | undefined;
  private readonly panel: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  private readonly lines: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;

  constructor(private readonly stage: Stage) {
    const flat = { depthTest: false, depthWrite: false, transparent: true, toneMapped: false };
    this.lines = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
      uniforms: { uAspect: this.aspect, uAim: { value: this.aim }, uSpeed: { value: 0 }, uTime: { value: 0 }, uDyes: { value: GUARDIAN_DYES } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: LINE_FRAG, ...flat,
    }));
    this.panel = new T.Mesh(shards(), new T.ShaderMaterial({
      uniforms: { tPanel: { value: null }, uAspect: this.aspect, uAim: { value: this.aim }, uIn: { value: 0 }, uOut: { value: 0 }, uCrack: { value: 0 }, uHeat: { value: 0 } },
      vertexShader: PANEL_VERT, fragmentShader: PANEL_FRAG, side: T.DoubleSide, ...flat,
    }));
    this.lines.frustumCulled = this.panel.frustumCulled = false;
    this.panel.renderOrder = 1;
    this.scene.add(this.lines, this.panel);
    // 첫 장면에서 멈칫하지 않게 미리 만들어 둔다
    stage.renderer.compile(this.scene, this.cam);
    stage.cover = this;
  }

  /** 칸에 담을 장면을 지금 카메라로 찍는다. */
  capture(scene: T.Scene): void {
    const { renderer } = this.stage;
    this.stage.resize();
    renderer.getDrawingBufferSize(this.size);
    if (!this.shot || this.shot.image.width !== this.size.x || this.shot.image.height !== this.size.y) {
      this.shot?.dispose();
      this.shot = new T.FramebufferTexture(this.size.x, this.size.y);
      this.shot.minFilter = this.shot.magFilter = T.LinearFilter;
      this.panel.material.uniforms.tPanel.value = this.shot;
    }
    this.stage.snap(scene, this.shot);
  }

  /** t: 엔딩의 시각, tip: 광선 끝(장면 좌표). 카메라를 다 놓은 뒤에 부른다. */
  at(t: number, tip: T.Vector3): void {
    const E = ENDING, l = this.lines.material.uniforms, p = this.panel.material.uniforms, cam = this.stage.camera;
    cam.updateMatrixWorld();
    this.v.copy(tip).project(cam);
    if (this.v.z < 1) this.aim.set(T.MathUtils.clamp(.5 + this.v.x * .5, -.2, 1.2), T.MathUtils.clamp(.5 + this.v.y * .5, -.2, 1.2));
    l.uSpeed.value = endingSpeed(t); l.uTime.value = t;
    this.lines.visible = l.uSpeed.value > .01;
    const out = panelOut(t);
    this.panel.visible = !!this.shot && t >= E.smug - .02 && out < 1;
    p.uIn.value = panelIn(t) - .035 * kick(t, E.smug + .1, .07, .03);
    p.uOut.value = out;
    p.uCrack.value = .75 * ramp(t, E.doubt + .02, E.back - .04) ** 1.4 + .5 * out;
    p.uHeat.value = .5 + .2 * Math.sin(t * 41) + .5 * ramp(t, E.doubt, E.back);
  }

  draw(gl: T.WebGLRenderer): void {
    if (!this.lines.visible && !this.panel.visible) return;
    gl.getDrawingBufferSize(this.size);
    this.aspect.value = this.size.x / this.size.y;
    const auto = gl.autoClear;
    gl.autoClear = false;
    gl.render(this.scene, this.cam);
    gl.autoClear = auto;
  }

  dispose(): void {
    if (this.stage.cover === this) this.stage.cover = null;
    this.shot?.dispose();
    for (const m of [this.lines, this.panel]) { m.geometry.dispose(); m.material.dispose(); }
  }
}
