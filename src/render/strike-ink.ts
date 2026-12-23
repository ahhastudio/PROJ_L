import * as THREE from 'three';
import type { ShotClass } from '../sim/types';

const LIMIT = 28;
const STYLE: Record<ShotClass, number> = { sword: 0, archer: 1, mage: 2, priest: 3, union: 4 };

/** 한 번의 그리기로 접촉점의 먹선, 충격파, 날아가는 파편을 모두 그린다. */
export class StrikeInk {
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly center = new THREE.InstancedBufferAttribute(new Float32Array(LIMIT * 4), 4);
  private readonly style = new THREE.InstancedBufferAttribute(new Float32Array(LIMIT * 4), 4);
  private readonly mesh: THREE.Mesh;
  private count = 0;
  private serial = 0;
  private budget = 5;
  /** 청룡이 깃든 화살이 나는 동안: 화살의 먹선을 청룡의 색으로 그린다. */
  dragon = false;

  constructor(origin: THREE.Group) {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geo.setIndex(quad.index);
    this.geo.setAttribute('position', quad.attributes.position);
    this.geo.setAttribute('aCenter', this.center.setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aStyle', this.style.setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, vertexShader: VERT, fragmentShader: FRAG,
    }));
    this.mesh.frustumCulled = false;
    this.geo.instanceCount = 0;
    this.mesh.renderOrder = 6;
    origin.add(this.mesh);
  }

  emit(cls: ShotClass, x: number, y: number, h: number, radius: number, phase: 'fire' | 'hit' | 'critical' | 'finish' = 'hit'): boolean {
    let slot = this.count;
    const critical = phase === 'critical';
    if (phase === 'hit' || critical) {
      if (!this.budget) return false;
      let oldest = .34;
      // 밀집한 무리의 같은 자리에 여러 겹으로 터지지 않게 한다.
      for (let i = 0; i < this.count; i++) {
        const age = this.style.getX(i);
        if (this.style.getW(i) !== 0) continue;
        if (this.count >= LIMIT - 4 && age > oldest) { oldest = age; slot = i; }
        if (age > .32) continue;
        const dx = x - this.center.getX(i), dy = y + this.center.getZ(i);
        if (dx * dx + dy * dy < radius * radius * .28) {
          // 같은 자리에 치명타가 터지면 일반 피격 대신 큰 한 획만 남긴다.
          if (critical && this.style.getY(i) !== 5) { slot = i; break; }
          return false;
        }
      }
      if (slot === this.count && this.count >= LIMIT - 4) return false;
      this.budget--;
    }
    if (slot === LIMIT) return false;
    if (slot === this.count) this.count++;
    this.center.setXYZW(slot, x, h, -y, radius * (critical ? 1.8 : 1));
    this.style.setXYZW(slot, 0, critical ? 5 : cls === 'archer' && this.dragon ? 1.25 : STYLE[cls], (++this.serial * .618034) % 1, phase === 'fire' ? -1 : phase === 'finish' ? 1 : 0);
    return true;
  }

  update(dt: number): void {
    this.budget = 5;
    for (let i = this.count - 1; i >= 0; i--) {
      const phase = this.style.getW(i);
      const age = this.style.getX(i) + dt / (phase < 0 ? .18 : phase > 0 ? .46 : .29);
      if (age < 1) this.style.setX(i, age);
      else {
        this.center.copyAt(i, this.center, --this.count);
        this.style.copyAt(i, this.style, this.count);
      }
    }
    this.mesh.visible = this.count > 0;
    this.geo.instanceCount = this.count;
    if (this.count) this.center.needsUpdate = this.style.needsUpdate = true;
  }
}

const VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aCenter, aStyle;
varying vec2 vPoint;
varying vec4 vStyle;
void main() {
  vStyle = aStyle;
  vPoint = position.xy;
  vec4 eye = modelViewMatrix * vec4(aCenter.xyz, 1.);
  // 접촉면을 몸 앞으로 살짝 당기되 가까운 공격이 시야를 덮지 않도록 한다.
  float r = min(aCenter.w, max(0., -eye.z) * (aStyle.w > .5 ? .35 : .22) / projectionMatrix[1][1]);
  eye.xyz *= 1. - .35 * r / max(.01, -eye.z);
  eye.xy += position.xy * r;
  gl_Position = projectionMatrix * eye;
  #include <logdepthbuf_vertex>
}`;

const FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vPoint;
varying vec4 vStyle;
float lance(vec2 p, float len, float width) {
  return width * (1. - abs(p.x) / len) - abs(p.y);
}
void main() {
  float t = vStyle.x, kind = vStyle.y, seed = vStyle.z;
  float open = 1. - (1. - t) * (1. - t);
  float punch = 1. - smoothstep(.10, .67, t);
  float size = .67 + .33 * smoothstep(0., .22, t);
  vec2 p = vPoint / size;
  float r = length(p);
  float a = atan(p.y, p.x + .00001);
  float aa = clamp(fwidth(r), .003, .05);
  float front = .16 + open * .59;
  float ring = .026 * (1. - t) - abs(r - front);
  float cut;
  vec3 color, rim;
  if (kind > 4.5) {
    // 금색과 청록색이 교차하는 치명타 섬광. 심은 빠르게 줄고 갈라진 외곽만 남는다.
    vec2 q = mat2(.8,-.6,.6,.8)*p;
    vec2 v = vec2(q.x, q.y+.18*q.x*q.x);
    float crossCut = max(lance(v,.99,.115),lance(q.yx,.76,.071));
    cut = max(crossCut,.24 - r - .11*abs(sin(a*4.)));
    ring = .055*(1.-t)-abs(r-front-.12*cos(4.*a+seed));
    ring -= .28*max(0.,cos(a*4.+seed));
    color = vec3(1.,.77,.047);
    rim = vec3(.012,.55,.27);
  } else if (kind < .5) {
    color = vec3(.09,.82,1.); rim = vec3(.015,.17,.93);
    float slope = sign(seed-.5)*(.14+.43*fract(seed*5.));
    float lengthScale = .75+.24*fract(seed*3.);
    vec2 q = vec2(p.x, p.y - slope*p.x + .13*p.x*p.x);
    float slash = lance(q, lengthScale, .099);
    float rake = lance(vec2(q.x+.12,q.y-.14),.65,.022);
    float spark = lance(vec2(q.y, q.x+.24*q.y),.54,.026);
    cut = max(max(slash,rake), spark);
    ring -= .17 * max(0., sin(2.*a+.4));
  } else if (kind < 1.5) {
    // 1 초록 번개, 1.25 청룡이 깃든 화살
    bool dragon = kind > 1.1;
    color = dragon ? vec3(.36,.9,1.) : vec3(.2,1.,.45); rim = dragon ? vec3(.014,.14,.97) : vec3(0.,.42,.12);
    vec2 axis = vec2(p.x + (.5-seed)*.47*p.y, p.y);
    cut = max(lance(axis.yx,.66+.26*seed,.038), lance(axis,.59,.034));
    ring = max(ring, .035*(1.-t) - abs(abs(p.x)+abs(p.y)-front*.83));
  } else if (kind < 2.5) {
    color = vec3(1.,.52,.028); rim = vec3(.86,.035,.005);
    // 폭발 중심은 불덩이 자체가 채운다. 갈라진 가장자리와 뜨거운 수평 섬광만 남긴다.
    float jag = .075*cos(5.*a+seed*6.) + .045*cos(17.*a+seed);
    cut = max(lance(p,.96,.077),lance(vec2(p.y,p.x+p.y*.24),.61,.045));
    ring = .039*(1.-t) - abs(r-front-jag) - .26*max(0.,cos(a*3.+seed));
  } else {
    color = vec3(1.,.83,.20); rim = vec3(1.,.31,.022);
    float shaft = abs(p.x) + .09*abs(p.y) - .10;
    cut = max(-shaft, lance(vec2(p.x,p.y-.09),.57+.18*seed,.06));
    ring = max(ring, .045*(1.-t) - abs(r-front*.74) - .08*abs(sin(4.*a)));
    if (kind > 3.5) {
      color = mix(vec3(.07,.95,1.),color,step(0.,cos(4.*a)));
      cut = max(cut,.42-r-.20*abs(sin(a*4.)));
    }
  }
  // 12개의 각도 구간에서 제각기 다른 속도로 갈라지는 쐐기.
  float s = (a / 6.2831853 + seed)*12.;
  float hash = fract(floor(mod(s,12.))*.38197 + seed);
  float d = r - (.12 + (.46 + .29*hash)*open);
  float chip = (.022+.048*hash)*(1.-t*.84) * (1.-abs(d)/(.09+.12*hash))
             - abs(fract(s)-.5)*r*.524;
  float mark = max(chip, ring);
  if (punch > .01) mark = max(mark, min(cut, .99*punch - r));
  if (kind > 2.5 && kind < 3.5) {
    float column = .063*(1.-t) - abs(p.x) - .024*abs(p.y);
    mark = max(mark, min(column, min(p.y+.35-open*.9, .99-p.y)));
  }
  float ink = .010*(1.-t);
  float alpha = smoothstep(-ink-aa, -ink+aa, mark) * (1.-smoothstep(.57,1.,t));
  if (alpha < .01) discard;
  vec3 fill = mix(rim, color, smoothstep(.002,.022,mark));
  fill = mix(fill,vec3(1.),smoothstep(.018,.047,mark));
  vec3 col = mix(vec3(.022,.009,.05), fill, smoothstep(-aa*.7,aa*.65,mark));
  gl_FragColor = vec4(col,alpha);
  #include <logdepthbuf_fragment>
  #include <colorspace_fragment>
}`;
