// 발사 장면과 비행을 잇는 화면 찢기. 다 그린 화면을 한 장 떠서 조각으로 밀어내고, 벌어진 틈으로 다음 장면을 보인다.
// 비행은 틈이 벌어지는 동안 이미 시작되어 있으므로 시간을 더 쓰지 않는다.
import * as THREE from 'three';
import type { FxColors } from './toon-fx';

/** SLASH: 베인 선을 따라 두 쪽으로 갈라진다. SHATTER: 화살이 박힌 자리부터 깨져 흩어진다. BURN: 불길이 덮었다가 가운데부터 타서 뚫린다. */
export const SLASH = 1, SHATTER = 2, BURN = 3;
export type CutKind = typeof SLASH | typeof SHATTER | typeof BURN;

const FRAG = /* glsl */ `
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
  } else if (uKind == 2) {
    float N = 15., a = atan(p.y,p.x)/6.2831853+.5, id = -1., local = 0., wide = 1.;
    // 조각의 각은 고르지 않다
    float k = a*N, i0 = floor(k), l0 = .34*(hash(vec2(i0,seed))-.5), l1 = .34*(hash(vec2(mod(i0+1.,N),seed))-.5), f = k-i0;
    id = i0; local = f;
    if (f < l0) { id = mod(i0-1.+N,N); local = f+1.; }
    else if (f > 1.+l1) { id = mod(i0+1.,N); local = f-1.; }
    float lo = .34*(hash(vec2(id,seed))-.5), hi = 1.+.34*(hash(vec2(mod(id+1.,N),seed))-.5), mid = (lo+hi)*.5;
    float ang = (local-mid)*6.2831853/N, spanA = (hi-lo)*3.1415927/N;
    float grow = uGo.y;
    c = vec4(0.);
    bool hit = false;
    // 안쪽 조각부터 바깥 조각까지, 바깥으로 갈수록 멀리 밀려난다
    float inner = 0.;
    for (int i = 0; i < 4; i++) {
      float fi = float(i), outer = i == 3 ? 9. : (.13+.2*fi+.07*fi*fi)*(.7+.6*hash(vec2(id*3.+fi,seed+2.)));
      float speed = (.75+.55*fi)*(.75+.5*hash(vec2(id,fi+seed)));
      float go = grow*speed+(i == 0 ? 0. : .012*uGo.x), rho = r-go, chord = rho*cos(ang);
      if (rho > 0. && chord >= inner && chord < outer) {
        // 조각마다 줄어들며 틈이 벌어진다
        float off = min((spanA-abs(ang))*rho, min(i == 0 ? 9. : chord-inner, outer-chord)), slit = min(.05,.35*grow*fi+.09*grow);
        if (grow < .0001 || off > slit) {
          vec2 d = p/max(r,.0001);
          vec2 q = d*rho+vec2(-d.y,d.x)*(hash(vec2(id+fi*7.,seed+5.))-.5)*(.05*uGo.x+.5*grow);
          c = shot(q);
          float w = .0035+.004*smoothstep(0.,.2,grow), reach = uGo.x*1.9;
          float line = (1.-smoothstep(w,w+.003,off-slit))*step(r,reach);
          float shade = hash(vec2(id*5.+fi,seed+8.));
          if (c.a > 0.) {
            c.rgb = mix(c.rgb,mix(uWarm,vec3(1.),.6),(.1+.4*step(.7,shade))*smoothstep(0.,.05,uGo.x*step(r,reach)*.05)*.6);
            c.rgb = mix(c.rgb,uInk,(1.-smoothstep(w*2.4,w*2.4+.004,off-slit))*step(r,reach));
            c.rgb = mix(c.rgb,vec3(1.,.99,.94),line);
          }
          hit = c.a > 0.;
        }
      }
      inner = outer;
    }
    // 박힌 자리에서 튀는 별빛
    float sp = pow(1.-abs(fract(a*23.+.3)-.5)*2.,1.6)*(.4+.6*hash(vec2(floor(a*23.+.3),seed+3.)));
    float star = (.1+.62*sp)*uGo.x*(1.-smoothstep(.02,.3,grow));
    if (r < star && r > grow*1.1*(.4+.6*sp)) { float q = r/star; c = vec4(q < .55 ? uHot : q < .8 ? uWarm : q < .94 ? uDeep : uInk,1.); hit = true; }
    if (!hit) { if (uView.w > .5) discard; c = vec4(mix(uDeep,uInk,.5),1.); }
  } else {
    vec2 d = p/max(r,.0001);
    float n = .62*noise(d*2.6+seed+vec2(T*2.,-T*1.6))+.38*noise(d*8.+seed*1.7-T*4.);
    float cover = uGo.x*2.6*(.62+.76*n), hole = uGo.y*(.5+n);
    if (r > cover) { c = shot(p*(1.-.12*uGo.x)); if (uInked.x >= 0. && uInked.x < 1.) c.rgb = inked(c.rgb); }
    else {
      if (uView.w > .5 && r < hole) discard;
      // 화면 밖으로 달리는 불길: 흰 심, 주황, 붉은 혀, 먹 붓결
      float curl = noise(p*4.4-d*T*7.+seed+n*1.6), flow = .64*curl+.36*noise(vec2(n*13.+curl*2.4+seed,r*3.2-T*15.)), rim = min(cover-r,uView.w > .5 ? r-hole : 9.);
      float heat = .9-.42*r+1.6*(flow-.5)-.45*uGo.y;
      vec3 col = heat > .72 ? uHot : heat > .42 ? uWarm : heat > .16 ? uDeep : uInk;
      if (rim < .05*(.5+n)) col = rim < .014 ? uInk : uDeep;
      c = vec4(col,1.);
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
  private shot: THREE.FramebufferTexture | null = null;
  /** 지금 화면을 계속 떠 오는가(다음 장면이 아직 시작되지 않았다) */
  private live = false;
  private on = false;

  constructor() {
    const color = (): THREE.IUniform => ({ value: new THREE.Vector3(1, 1, 1) });
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tShot: { value: null }, uHot: color(), uWarm: color(), uDeep: color(), uInk: color(), uView: { value: this.view }, uLine: { value: this.line }, uGo: { value: this.go }, uInked: { value: this.ink }, uKind: { value: SLASH } },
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
    gl.render(this.quad, this.cam);
    gl.autoClear = auto;
  }

  /** 셰이더와 그림판을 미리 만든다. */
  warmUp(gl: THREE.WebGLRenderer): void {
    this.on = this.live = true;
    this.draw(gl);
    this.on = false;
  }
}
