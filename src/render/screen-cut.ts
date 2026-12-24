// 발사 장면과 비행을 잇는 화면 찢기. 다 그린 화면을 한 장 떠서 조각으로 밀어내고, 벌어진 틈으로 다음 장면을 보인다.
// 비행은 틈이 벌어지는 동안 이미 시작되어 있으므로 시간을 더 쓰지 않는다.
import * as THREE from 'three';
import type { FxColors } from './toon-fx';

/** SLASH: 베인 선을 따라 두 쪽으로 갈라진다. SHATTER: 화살이 박힌 자리부터 유리처럼 깨진다. BURN: 빛이 화면을 덮었다가 달궈진 조각으로 깨진다. 조각은 뒤에서 튀어나오는 것에 밀려 렌즈 쪽으로 날아온다. */
export const SLASH = 1, SHATTER = 2, BURN = 3;
export type CutKind = typeof SLASH | typeof SHATTER | typeof BURN;

/** 깨진 조각의 수: 부채꼴 SPOKES개를 안·가운데·바깥 세 겹으로 자른다. */
const SPOKES = 13, SHARDS = SPOKES * 3;
interface Shards { pos: THREE.Vector4[]; inv: THREE.Vector4[]; wedge: THREE.Vector4[]; rim: THREE.Vector4[]; }
const shards = (): Shards => {
  const four = (): THREE.Vector4[] => Array.from({ length: SHARDS }, () => new THREE.Vector4());
  return { pos: four(), inv: four(), wedge: four(), rim: four() };
};
const hash = (x: number, y: number): number => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };

/** 화면을 깨뜨린 조각들의 자리. open: 튀어 나간 정도(0이면 금만 간 화면). */
export function shatter(out: Shards, seed: number, open: number): void {
  const step = Math.PI * 2 / SPOKES, jag = (s: number): number => (s + .5 * (hash(s % SPOKES, seed) - .5)) * step;
  const rim = (s: number, i: number): number => (i === 1 ? .17 : .47) * (.72 + .56 * hash(s * 3 + i, seed + 2));
  for (let i = 0; i < 3; i++) for (let s = 0; s < SPOKES; s++) {
    const n = i * SPOKES + s, a0 = jag(s), a1 = s === SPOKES - 1 ? jag(0) + Math.PI * 2 : jag(s + 1), mid = (a0 + a1) / 2, half = (a1 - a0) / 2;
    const dx = Math.cos(mid), dy = Math.sin(mid), inner = i ? rim(s, i) : 0, outer = i < 2 ? rim(s, i + 1) : 9, r = (inner + Math.min(outer, 1.1)) / 2;
    const h1 = hash(s + i * 17, seed + 5), h2 = hash(s * 5 + i, seed + 8), h3 = hash(s * 2 + i * 9, seed + 11);
    // 바깥으로 튀고, 커지고, 제자리에서 돌고, 비스듬한 축으로 뒤집힌다
    const go = open * (1.35 - .2 * i) * (.7 + .6 * h1), slide = (h3 - .5) * .35 * open, zoom = 1 + open * (.5 + 1.1 * h2);
    const flip = open * (1.4 + 2.6 * h3), spin = open * (h2 - .5) * 2.4, squash = 1 / Math.max(.2, Math.abs(Math.cos(flip))) - 1;
    const c = Math.cos(spin) / zoom, k = Math.sin(spin) / zoom, ax = Math.cos(h2 * 6.28), ay = Math.sin(h2 * 6.28);
    const vx = ax * c + ay * -k, vy = ax * k + ay * c;
    out.pos[n].set(dx * (r + go) - dy * slide, dy * (r + go) + dx * slide, dx * r, dy * r);
    out.inv[n].set(c + ax * vx * squash, k + ax * vy * squash, -k + ay * vx * squash, c + ay * vy * squash);
    out.wedge[n].set(dx, dy, Math.sin(half), Math.cos(half));
    out.rim[n].set(i ? inner : -9, outer, .04 + (h2 > .72 ? .24 : 0), 1 - .38 * Math.max(0, Math.sin(flip)));
  }
}

const FRAG = /* glsl */ `
#define SHARDS ${SHARDS}
varying vec2 vUv;
uniform sampler2D tShot;
uniform vec3 uHot, uWarm, uDeep, uInk;
/** 화면 비율, 씨앗, 흐른 초, 뒤에 다음 장면이 있는가 */
uniform vec4 uView;
/** 중심 uv, 벤 방향 */
uniform vec4 uLine;
/** 들어온 정도(선·금·불길), 벌어진 정도(높이 1 기준) */
uniform vec2 uGo;
uniform int uKind;
/** 흑백 순간: 진행(음수면 없음), 퍼져 나오는 중심 uv */
uniform vec3 uInked;
/** 조각마다: 지금 자리와 깨지기 전 자리 / 움직임을 되돌리는 행렬 / 쐐기의 방향과 반각(sin, cos) / 안팎 테두리, 밝기, 그늘 */
uniform vec4 uPos[SHARDS], uInv[SHARDS], uWedge[SHARDS], uRim[SHARDS];
float hash(vec2 p) { p = fract(p*vec2(.1031,.1030)); p += dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
vec4 shot(vec2 p) {
  vec2 uv = p/vec2(uView.x,1.)+uLine.xy;
  // 밀려난 조각의 바깥은 비어 있다. 아직 다음 장면이 없으면 가장자리를 늘여 채운다
  if (uView.w > .5 && (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.)) return vec4(0.);
  return vec4(texture2D(tShot,clamp(uv,.001,.999)).rgb,1.);
}
// 컷인 그림을 손바닥에서부터 흑백으로 물들였다가, 반전 고리가 지나간 뒤 가운데부터 색을 돌려준다(stage-mood.ts SWING과 같은 박자).
vec3 inked(vec3 c) {
  float k = uInked.x, T = uView.z;
  vec2 q = (vUv-uInked.yz)*vec2(uView.x,1.);
  float r = length(q);
  vec2 dir = q/max(r,.0001);
  float n = noise(dir*3.6+uView.y+T*vec2(2.6,-1.9))*.5+noise(dir*13.+uView.y*1.7+T*vec2(-7.,5.))*.5, rag = .86+.28*n;
  float ink = 2.4*pow(clamp(k/.34,0.,1.),1.4), sweep = clamp((k-.26)/.5,0.,1.), back = 2.5*pow(clamp((k-.56)/.44,0.,1.),1.6);
  float paper = smoothstep(.36,.4,dot(c,vec3(.27,.64,.09)));
  if (abs(r-(.5+2.*pow(sweep,1.4))*rag) < .1*smoothstep(0.,.35,sweep)) paper = 1.-paper;
  float front = min(abs(r-ink*rag),back > .001 ? abs(r-back*rag) : 9.), lip = (.012+.05*n*n)*(.4+r);
  float rim = 1.-smoothstep(lip-.005,lip+.005,front), on = max(step(r,ink*rag)*step(back*rag,r)*step(.0001,ink),rim);
  return mix(c,mix(vec3(.028,.012,.07),vec3(1.,.985,.93),max(paper,rim)),on);
}
// 불길의 결: 화면 밖으로 달리는 흰 심, 주황, 붉은 혀, 먹 붓결
float lick(vec2 d) { return .62*noise(d*2.6+uView.y+vec2(uView.z*2.,-uView.z*1.6))+.38*noise(d*8.+uView.y*1.7-uView.z*4.); }
vec3 flame(vec2 p) {
  float r = length(p), T = uView.z;
  vec2 d = p/max(r,.0001);
  float n = lick(d), curl = noise(p*4.4-d*T*7.+uView.y+n*1.6), flow = .64*curl+.36*noise(vec2(n*13.+curl*2.4+uView.y,r*3.2-T*15.)), heat = .9-.42*r+1.6*(flow-.5)-.45*uGo.y;
  return heat > .72 ? uHot : heat > .42 ? uWarm : heat > .16 ? uDeep : uInk;
}
void main() {
  vec2 p = (vUv-uLine.xy)*vec2(uView.x,1.);
  float seed = uView.y, T = uView.z, r = length(p);
  vec4 c;
  if (uKind == 1) {
    vec2 dir = uLine.zw, n = vec2(-dir.y,dir.x);
    float x = dot(p,dir), half1 = uView.x*.5+.6;
    // 칼이 지나간 만큼만 갈라진다. 칼끝 쪽은 아직 가늘다
    float head = mix(-half1,half1+.9,uGo.x), tip = clamp((head-x)/.9,0.,1.);
    float y = dot(p,n)+.07*x*x-.02, side = y > 0. ? 1. : -1.;
    // 종이가 찢기듯 두 단면이 서로 다르게 뜯긴다. 벌어지기 전에는 가운데가 굵고 양 끝이 가는 칼자국이다
    float fray = (noise(vec2(x*8.,seed+side))-.5)*.034+(noise(vec2(x*33.,seed+4.*side))-.5)*.02;
    float belly = mix(max(0.,1.-pow(abs(x)/half1,1.6)),1.,smoothstep(.05,.3,uGo.y));
    float gap = uGo.y*pow(tip,.7)*(1.-.14*x)*belly;
    float edge = abs(y)-gap-fray*smoothstep(0.,.04,gap);
    if (edge > 0. || tip <= 0.) {
      // 두 쪽은 벌어지며 선을 따라 서로 반대로 미끄러지고 기운다
      float slip = gap*.4+.05*uGo.x*tip*smoothstep(0.,.016,uGo.y), turn = side*gap*.16;
      vec2 q = p-side*(n*gap+dir*slip);
      q = mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*q;
      c = shot(q);
      // 베인 자리의 흰 날과 먹선
      float torn = .004+smoothstep(.01,.08,gap)*.026*noise(vec2(x*17.,seed+9.*side))*(.6+.8*noise(vec2(x*61.,seed)));
      float lit = tip*(1.-smoothstep(torn,torn+.003,edge)), dark = tip*(1.-smoothstep(torn+.006,torn+.01,edge));
      c.rgb = mix(mix(c.rgb,uInk,dark),vec3(1.,.99,.94),lit);
    } else {
      // 틈: 칼빛이 차 있다가 다음 장면이 드러나면 가장자리로 물러난다
      float glow = mix(gap,.05*(1.-smoothstep(.3,1.1,gap)),uView.w*smoothstep(.1,.42,gap)), in1 = gap-abs(y);
      if (uView.w > .5 && in1 > glow) discard;
      float k = in1/max(gap,.001), run = noise(vec2(x*2.4-T*17.,y*46.+seed));
      vec3 col = k > .52 ? uHot : k > .3+.3*(run-.5) ? uWarm : k > .1 ? uDeep : uInk;
      if (run > .74 && k > .2) col = uWarm;
      c = vec4(col,1.);
    }
  } else {
    bool fire = uKind == 3;
    // 불길이 화면을 다 덮은 뒤에 금이 간다. 금은 가운데에서 바깥으로 번진다
    float grow = max(0.,uGo.y-.02), crack = fire ? clamp(uGo.y/.02,0.,1.) : uGo.x, reach = 1.9*crack;
    if (fire && crack <= 0.) {
      vec2 d = p/max(r,.0001);
      float n = lick(d), cover = uGo.x*2.6*(.62+.76*n);
      if (r > cover) { c = shot(p*(1.-.12*uGo.x)); if (uInked.x >= 0. && uInked.x < 1.) c.rgb = inked(c.rgb); }
      else { float rim = cover-r; c = vec4(rim < .05*(.5+n) ? (rim < .014 ? uInk : uDeep) : flame(p),1.); }
    } else {
      // 화면이 큰 조각으로 깨져, 저마다 뒤집히고 커지며 렌즈 쪽으로 튀어 나간다. 조각마다의 움직임은 미리 계산해 온다(shatter)
      c = vec4(0.);
      int hit = -1;
      vec2 at = vec2(0.);
      float deep = 0.;
      for (int i = 0; i < SHARDS; i++) {
        vec2 v = p-uPos[i].xy, q = vec2(dot(uInv[i].xy,v),dot(uInv[i].zw,v))+uPos[i].zw;
        vec4 w = uWedge[i];
        float al = dot(q,w.xy), ac = abs(q.y*w.x-q.x*w.y), inside = min(al*w.z-ac*w.w,min(al-uRim[i].x,uRim[i].y-al));
        if (inside < .0025*step(dot(q,q),reach*reach)) continue;
        vec2 edge = abs(q/vec2(uView.x,1.)+uLine.xy-.5);
        if (!fire && uView.w > .5 && max(edge.x,edge.y) > .5) continue;
        hit = i; at = q; deep = inside;
      }
      if (hit >= 0) {
        vec3 t = fire ? flame(at) : shot(at).rgb;
        float seen = step(length(at),reach), w = .0045+.006*smoothstep(0.,.15,grow), off = deep-.0025;
        // 뒤집히는 면마다 빛이 다르다
        t = mix(t,vec3(1.,.99,.94),seen*uRim[hit].z*(fire ? .4 : 1.))*uRim[hit].w;
        t = mix(t,fire ? uDeep : uInk,seen*(1.-smoothstep(w*2.3,w*2.3+.004,off)));
        t = mix(t,fire ? uHot : vec3(1.,.99,.94),seen*(1.-smoothstep(w,w+.003,off)));
        if (fire) t = mix(t,uInk,seen*step(.01,grow)*(1.-smoothstep(w*.45,w*.45+.002,off)));
        c = vec4(t,1.);
      }
      if (!fire) {
        // 박힌 자리에서 튀는 별빛
        float a = atan(p.y,p.x)/6.2831853+.5, sp = pow(1.-abs(fract(a*23.+.3)-.5)*2.,1.6)*(.4+.6*hash(vec2(floor(a*23.+.3),seed+3.)));
        float star = (.1+.62*sp)*uGo.x*(1.-smoothstep(.0,.1,grow));
        if (r < star && r > grow*1.1*(.4+.6*sp)) { float q = r/star; c = vec4(q < .55 ? uHot : q < .8 ? uWarm : q < .94 ? uDeep : uInk,1.); }
      }
      if (c.a < .5) { if (uView.w > .5) discard; c = vec4(fire ? uHot : mix(uDeep,uInk,.5),1.); }
    }
  }
  if (c.a < .5) discard;
  gl_FragColor = c;
}`;

export class ScreenCut {
  private readonly quad = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly size = new THREE.Vector2();
  private readonly view = new THREE.Vector4(1, 0, 0, 0);
  private readonly line = new THREE.Vector4(.5, .5, 1, 0);
  private readonly go = new THREE.Vector2();
  private readonly ink = new THREE.Vector3(-1, .5, .5);
  private readonly mat: THREE.ShaderMaterial;
  private readonly parts = shards();
  private shot: THREE.FramebufferTexture | null = null;
  /** 지금 화면을 계속 떠 오는가(다음 장면이 아직 시작되지 않았다) */
  private live = false;
  private on = false;

  constructor() {
    const color = (): THREE.IUniform => ({ value: new THREE.Vector3(1, 1, 1) });
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tShot: { value: null }, uHot: color(), uWarm: color(), uDeep: color(), uInk: color(), uView: { value: this.view }, uLine: { value: this.line }, uGo: { value: this.go }, uInked: { value: this.ink }, uKind: { value: SLASH },
        uPos: { value: this.parts.pos }, uInv: { value: this.parts.inv }, uWedge: { value: this.parts.wedge }, uRim: { value: this.parts.rim } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG,
      depthTest: false, depthWrite: false, toneMapped: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    mesh.frustumCulled = false;
    this.quad.add(mesh);
  }

  get active(): boolean { return this.on; }

  /** x·y: 화면 속 중심(0..1), angle: 벤 방향(라디안, 화면 오른쪽 0, 반시계). */
  begin(kind: CutKind, colors: FxColors, x = .5, y = .5, angle = 0): void {
    const u = this.mat.uniforms;
    u.uKind.value = kind;
    for (const [name, hex] of [['uHot', colors.hot], ['uWarm', colors.warm], ['uDeep', colors.deep], ['uInk', colors.ink]] as const) {
      (u[name].value as THREE.Vector3).set((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255);
    }
    this.line.set(x, y, Math.cos(angle), Math.sin(angle));
    this.view.y = Math.random() * 40;
    this.go.set(0, 0);
    this.ink.set(-1, .5, .5);
    this.on = true;
  }

  /** 흑백이 퍼져 나오는 화면 속 중심(uv). */
  heart(x: number, y: number): void { this.ink.y = x; this.ink.z = y; }

  /** enter: 선·금·불길이 들어온 정도 0..1, open: 틈(화면 높이 1 기준), t: 흐른 초, live: 아직 앞 장면을 찍고 있다, ink: 흑백 순간의 진행(0..1 밖이면 없음). */
  play(enter: number, open: number, t: number, live: boolean, ink = -1): void {
    this.ink.x = ink;
    this.go.set(enter, open);
    if (this.mat.uniforms.uKind.value !== SLASH) shatter(this.parts, this.view.y, Math.max(0, open - .02));
    this.view.z = t;
    this.view.w = live ? 0 : 1;
    this.live = live;
  }

  clear(): void { this.on = false; }

  /** 화면에 다 그린 뒤 그 위에 덮는다. */
  draw(gl: THREE.WebGLRenderer): void {
    if (!this.on) return;
    gl.getDrawingBufferSize(this.size);
    const { x: w, y: h } = this.size;
    // 화면 크기가 바뀌면 떠 둔 그림은 쓸 수 없다
    if (this.shot && (this.shot.image.width !== w || this.shot.image.height !== h)) { this.shot.dispose(); this.shot = null; }
    if (!this.shot) {
      if (!this.live) { this.on = false; return; }
      this.shot = new THREE.FramebufferTexture(w, h);
      this.shot.minFilter = this.shot.magFilter = THREE.LinearFilter;
      this.mat.uniforms.tShot.value = this.shot;
    }
    this.view.x = w / h;
    if (this.live) gl.copyFramebufferToTexture(this.shot);
    const auto = gl.autoClear;
    gl.autoClear = false;
    try { gl.render(this.quad, this.cam); }
    finally { gl.autoClear = auto; }
  }

  /** 셰이더와 그림판을 미리 만든다. */
  warmUp(gl: THREE.WebGLRenderer): void {
    const { on, live } = this;
    this.on = this.live = true;
    try { this.draw(gl); }
    finally { this.on = on; this.live = live; }
  }
}
