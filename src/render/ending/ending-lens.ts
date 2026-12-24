// 엔딩에서 화면 맨 위에 덮는 속도선: 광선이 결계에서 마왕까지 달리는 동안 한순간도 끊기지 않는다.
import * as T from 'three';
import { ENDING, kick, ramp } from '../../ending-cinema';
import type { Stage } from '../scene';
import type { PreloadPrograms } from '../preload-programs';
import { GUARDIAN_DYES } from './fx';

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
  readonly scene = new T.Scene();
  private readonly cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly size = new T.Vector2();
  private readonly aim = new T.Vector2(.5, .5);
  private readonly aspect = { value: 1 };
  private readonly v = new T.Vector3();
  private readonly lines: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;

  constructor(private readonly stage: Stage, dyes: readonly T.Color[] = GUARDIAN_DYES, cache?: PreloadPrograms) {
    this.lines = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
      uniforms: { uAspect: this.aspect, uAim: { value: this.aim }, uSpeed: { value: 0 }, uTime: { value: 0 }, uDyes: { value: dyes } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: LINE_FRAG,
      depthTest: false, depthWrite: false, transparent: true, toneMapped: false,
    }));
    this.lines.frustumCulled = false;
    this.scene.add(this.lines);
    // 첫 장면에서 멈칫하지 않게 미리 만들어 둔다
    try {
      stage.renderer.compile(this.scene, this.cam);
      cache?.keep(stage.renderer, this.scene, this.cam);
    } catch (err) { this.dispose(); throw err; }
    stage.cover = this;
  }

  /** t: 엔딩의 시각, tip: 광선 끝(장면 좌표). 카메라를 다 놓은 뒤에 부른다. */
  at(t: number, tip: T.Vector3, speed = endingSpeed(t)): void {
    const l = this.lines.material.uniforms, cam = this.stage.camera;
    cam.updateMatrixWorld();
    this.v.copy(tip).project(cam);
    if (this.v.z < 1) this.aim.set(T.MathUtils.clamp(.5 + this.v.x * .5, -.2, 1.2), T.MathUtils.clamp(.5 + this.v.y * .5, -.2, 1.2));
    l.uSpeed.value = speed; l.uTime.value = t;
    this.lines.visible = l.uSpeed.value > .01;
  }

  draw(gl: T.WebGLRenderer): void {
    if (!this.lines.visible) return;
    gl.getDrawingBufferSize(this.size);
    this.aspect.value = this.size.x / this.size.y;
    const auto = gl.autoClear;
    gl.autoClear = false;
    try { gl.render(this.scene, this.cam); }
    finally { gl.autoClear = auto; }
  }

  dispose(): void {
    if (this.stage.cover === this) this.stage.cover = null;
    this.lines.geometry.dispose(); this.lines.material.dispose();
  }
}
