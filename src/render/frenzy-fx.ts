// 폭주 버프: 버프가 도는 동안 모든 영웅 뒤로 만화풍 불꽃 오라가 타오르고, 위로 솟는 화살표(빨강 공격력,
// 초록 범위, 파랑 속도)가 떠오른다. 공중에서 맞힌 버프는 무지갯빛으로 더 크다. 성직자의 축복(발밑 고리)과 겹쳐도 구분된다.
import * as THREE from 'three';
import type { BoxHit } from '../sim/buff-box';
import type { Stage } from './scene';

const HEROES = 4, ARROWS = 7;
/** 받는 순간 크게 솟는 시간(초), 끝나기 전 깜빡이는 시간(초). */
const SURGE = .7, WARN = 5;
const ARROW_COLORS = [0xff4b4b, 0x46e07f, 0x45b8ff] as const;

const vertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform vec2 size;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix*vec4(0.,0.,0.,1.);
  mv.xy += vec2(position.x*size.x,(position.y+.5)*size.y-.12);
  mv.z -= .55;
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`;
const fragment = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float clock, rainbow, alpha, seed;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p,vec2(41.3,289.1)))*4375.85); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
vec3 wheel(float h) { return clamp(abs(fract(h+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.); }
void main() {
  float y = vUv.y, x = vUv.x*2.-1.;
  // 몸을 감싸는 둥근 덩어리 위로 불꽃 혀가 여러 갈래 솟는다. 흔들림은 위로 흐르고 끝으로 갈수록 커진다.
  float lick = noise(vec2(x*3.4+seed,y*1.7-clock*2.6)), fine = noise(vec2(x*7.+seed*2.,y*3.6-clock*4.4));
  float reach = .5+.62*lick*(1.-.45*abs(x))+.12*fine;
  float side = .8*sqrt(max(0.,1.-pow(max(0.,(y-.3)/.85),1.6)))*smoothstep(-.1,.2,y);
  float body = min(side-abs(x)+(fine-.5)*.26,(reach-y)*1.25);
  if (body < 0.) discard;
  vec3 hot = mix(vec3(1.,.62,.1),wheel(y*.75-clock*.5+seed*.13)*.75+.25,rainbow);
  vec3 deep = mix(vec3(.96,.23,.08),hot*.8,rainbow);
  // 셀 채색: 먹선, 짙은 색, 밝은 색 세 단
  vec3 c = body < .035 ? vec3(.13,.07,.2) : body < .15 ? deep : body < .32 ? hot : mix(hot,vec3(1.,.98,.8),.7);
  float inside = body < .15 ? .95 : body < .32 ? .72 : .24;
  gl_FragColor = vec4(c,alpha*inside);
  #include <logdepthbuf_fragment>
  #include <colorspace_fragment>
}`;

type Flame = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

export class FrenzyFx {
  private readonly flames: Flame[] = [];
  private readonly arrows: THREE.InstancedMesh;
  private clock = 0;
  private age = Infinity;
  private readonly m = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();

  constructor(private readonly stage: Stage) {
    const quad = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < HEROES; i++) {
      const flame = new THREE.Mesh(quad, new THREE.ShaderMaterial({
        vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false,
        uniforms: { size: { value: new THREE.Vector2(1, 1) }, clock: { value: 0 }, rainbow: { value: 0 }, alpha: { value: 1 }, seed: { value: i * 3.7 } },
      }));
      flame.frustumCulled = false;
      flame.visible = false;
      flame.renderOrder = 2;
      stage.origin.add(flame);
      this.flames.push(flame);
    }
    const up = new THREE.Shape();
    ([[0, .5], [.42, .04], [.17, .04], [.17, -.42], [-.17, -.42], [-.17, .04], [-.42, .04]] as const)
      .forEach(([x, y], i) => i ? up.lineTo(x, y) : up.moveTo(x, y));
    this.arrows = new THREE.InstancedMesh(new THREE.ShapeGeometry(up),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false }), HEROES * ARROWS);
    this.arrows.frustumCulled = false;
    this.arrows.renderOrder = 5;
    for (let i = 0; i < HEROES * ARROWS; i++) this.arrows.setColorAt(i, this.c.setHex(ARROW_COLORS[i % 3]));
    this.arrows.count = 0;
    this.arrows.visible = false;
    stage.origin.add(this.arrows);
  }

  /** 버프를 막 받았다: 오라가 크게 솟는다. */
  start(): void { this.age = 0; }

  /** left: 남은 초(0이면 끈다). spots: 보이는 영웅들의 자리. */
  update(dt: number, left: number, kind: BoxHit | null, spots: readonly { wx: number; wy: number }[]): void {
    this.clock += dt;
    this.age += dt;
    const on = left > 0 && !!kind, sky = kind === 'sky';
    const surge = Math.max(0, 1 - this.age / SURGE), kick = surge * surge;
    const blink = left < WARN ? .55 + .45 * Math.sin(this.clock * (left < 2 ? 22 : 13)) : 1;
    let n = 0;
    this.flames.forEach((flame, i) => {
      const at = on ? spots[i] : undefined;
      flame.visible = !!at;
      if (!at) return;
      const u = flame.material.uniforms, breathe = 1 + .05 * Math.sin(this.clock * 5 + i * 2);
      (u.size.value as THREE.Vector2).set((sky ? 2.7 : 2.4) * (1 + kick * .3), (sky ? 3.15 : 2.65) * breathe * (1 + kick * .35));
      u.clock.value = this.clock; u.rainbow.value = sky ? 1 : 0; u.alpha.value = (sky ? .9 : .8) * blink;
      this.stage.place(flame, at.wx, at.wy);
      for (let j = 0; j < ARROWS; j++) {
        const seed = (i * 7 + j) * .618 % 1, t = (this.clock * (.55 + .3 * seed) + seed * 3) % 1;
        if (!sky && j > 3) break;
        const a = (j / ARROWS + i * .13) * Math.PI * 2, r = .75 + .35 * seed;
        this.p.set(at.wx + Math.cos(a) * r, .25 + t * (2.3 + kick), -at.wy + Math.sin(a) * r);
        this.s.setScalar(.42 * Math.sin(Math.PI * Math.min(1, t * 1.15)) * (left < WARN ? .5 + .5 * blink : 1) + .001);
        this.arrows.setColorAt(n, this.c.setHex(ARROW_COLORS[j % 3]));
        this.arrows.setMatrixAt(n++, this.m.compose(this.p, this.stage.camera.quaternion, this.s));
      }
    });
    this.arrows.count = n;
    this.arrows.visible = n > 0;
    if (n) this.arrows.instanceMatrix.needsUpdate = this.arrows.instanceColor!.needsUpdate = true;
  }

  clear(): void {
    this.age = Infinity;
    this.arrows.visible = false;
    for (const flame of this.flames) flame.visible = false;
  }
}
