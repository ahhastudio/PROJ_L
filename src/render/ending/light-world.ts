// 광선에 삼켜진 안쪽: 뒤에서 앞으로 쏟아지는 빛의 강. 처음엔 희게 몰아치다가, 마왕이 흩어질수록 느리고 고요한 노을빛이 된다.
import * as T from 'three';
import { FRAG_TAIL } from '../toon-fx';
import { fx, GUARDIAN_DYES, rnd } from './fx';

/** 빛이 흘러가는 쪽. 먼지도 같은 바람을 탄다. */
export const FLOW = new T.Vector3(9, 3.4, -8).normalize();

function backdrop() {
  return fx(new T.SphereGeometry(300, 48, 32), { uFlow: { value: FLOW }, uRage: { value: 1 }, uRun: { value: 0 }, uDyes: { value: GUARDIAN_DYES } }, /* glsl */ `
void main() {
  vP = position; vUv = uv; vN = vec3(0.,0.,1.); vV = vN;
  vec4 mv = modelViewMatrix*vec4(position,1.);
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`, /* glsl */ `
uniform vec3 uFlow, uDyes[4]; uniform float uRage, uRun;
void main() {
  vec3 d = normalize(vP), e1 = normalize(cross(uFlow,vec3(0.,1.,0.))), e2 = cross(e1,uFlow);
  float along = dot(d,uFlow), a = atan(dot(d,e2),dot(d,e1));
  float depth = tan(acos(clamp(along,-.999,.999))*.5);
  // 소실점으로 빨려 드는 거리: 가까울수록 빠르다
  float z = 1./max(.02,depth);
  vec2 ring = vec2(cos(a),sin(a));
  float broad = fbm(vec3(ring*2.2,z*.22-uRun*.8)), thin = n3(vec3(ring*17.,z*.5-uRun*2.3)), hair = n3(vec3(ring*46.,z*.8-uRun*4.1));
  vec3 calm = mix(vec3(.96,.63,.5),vec3(.44,.3,.56),smoothstep(-.25,.75,d.y-along*.3));
  calm = mix(calm,vec3(1.,.86,.6),smoothstep(.45,.98,along));
  vec3 rage = mix(vec3(1.,.72,.24),vec3(1.,.93,.66),smoothstep(-.4,.9,along));
  vec3 col = mix(calm,rage,uRage);
  // 넓은 물결은 두 층, 그 위에 가는 빛줄기
  col = mix(col,mix(vec3(1.,.78,.6),vec3(1.,.97,.82),uRage),smoothstep(.53,.545,broad)*mix(.34,.8,uRage));
  col = mix(col,mix(vec3(.62,.36,.56),vec3(1.,.55,.12),uRage),(1.-smoothstep(.36,.375,broad))*mix(.4,.55,uRage));
  float lane = fract(a/6.2831853*4.+z*.05-uRun*.16)*4.;
  // 네 신수의 빛은 길고 가는 줄기로만 섞인다
  float reed = n3(vec3(ring*31.,z*.2-uRun*1.7+floor(lane)*5.));
  col = mix(col,mix(uDyes[int(lane)],vec3(1.),smoothstep(.82,.9,reed)),smoothstep(.745,.76,reed)*smoothstep(.06,.2,depth)*mix(.42,.8,uRage));
  col = mix(col,vec3(1.,.97,.84),smoothstep(.72,.735,thin)*mix(.3,.7,uRage));
  col = mix(col,vec3(1.,.99,.93),smoothstep(.76,.78,hair)*mix(.4,.95,uRage));
  // 소실점의 해
  float sun = acos(clamp(along,-1.,1.));
  col = mix(col,vec3(1.,.96,.8),1.-smoothstep(.2,.24,sun));
  col = mix(col,vec3(1.),1.-smoothstep(.13,.16,sun));
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`, { depthWrite: false, side: T.BackSide });
}

/** 바람을 타고 흐르는 빛 알갱이. */
function motes(count: number) {
  const g = new T.InstancedBufferGeometry(), at = new Float32Array(count * 4);
  g.setAttribute('position', new T.Float32BufferAttribute([0, -1, 0, 1, 0, 0, 0, 1, 0, -1, 0, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (let i = 0; i < count; i++) at.set([rnd(i, 1), rnd(i, 2), rnd(i, 3), rnd(i, 4)], i * 4);
  g.setAttribute('seed', new T.InstancedBufferAttribute(at, 4)); g.instanceCount = count;
  return fx(g, { uFlow: { value: FLOW }, uRun: { value: 0 }, uRage: { value: 1 } }, /* glsl */ `
attribute vec4 seed; uniform vec3 uFlow; uniform float uRun, uRage; varying float vTone;
void main() {
  vec3 at = (fract(seed.xyz+uFlow*uRun*(.12+.1*seed.w))-.5)*vec3(58.,40.,58.)+vec3(0.,8.,0.);
  vec4 mv = modelViewMatrix*vec4(at,1.), ahead = modelViewMatrix*vec4(at+uFlow,1.);
  vec2 dir = normalize(ahead.xy-mv.xy+vec2(.0001,0.)), side = vec2(-dir.y,dir.x);
  float near = smoothstep(10.,24.,-mv.z), size = (.05+.14*seed.w*seed.w)*near;
  mv.xy += (dir*position.x*(1.+14.*uRage*(.3+seed.w))+side*position.y)*size;
  vTone = seed.w; vP = position; vUv = uv; vN = vec3(0.,0.,1.); vV = vN;
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`, /* glsl */ `
varying float vTone;
void main() { gl_FragColor = vec4(vTone > .6 ? vec3(1.,.99,.9) : vec3(1.,.83,.45),1.);
  ${FRAG_TAIL}`, { transparent: true, depthWrite: false });
}

export class LightWorld {
  readonly root = new T.Group();
  private readonly back = backdrop();
  private readonly dust = motes(420);
  /** 빛이 쏟아져 오는 쪽의 해와, 반대쪽을 채우는 보랏빛 */
  private readonly key = new T.DirectionalLight(0xfff0c4, 2.4);
  private readonly rim = new T.DirectionalLight(0xffc06a, 1.8);
  private readonly fill = new T.HemisphereLight(0xffe9d0, 0xb4628e, 1.5);

  constructor() {
    this.back.renderOrder = -10;
    this.key.position.set(-14, 16, 20); this.rim.position.copy(FLOW).multiplyScalar(30);
    this.root.add(this.back, this.dust, this.key, this.rim, this.fill);
  }

  /** run: 흘러간 거리, rage: 몰아침 1 → 고요 0 */
  at(run: number, rage: number): void {
    for (const m of [this.back, this.dust]) { m.material.uniforms.uRun.value = run; m.material.uniforms.uRage.value = rage; }
    this.key.intensity = 2 + .7 * rage;
  }

  dispose(): void { for (const m of [this.back, this.dust]) { m.geometry.dispose(); m.material.dispose(); } }
}
