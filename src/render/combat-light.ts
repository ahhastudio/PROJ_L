import * as THREE from 'three';
import type { ShotClass } from '../sim/types';

const colors = { sword: 0x49baff, archer: 0x2ee57a, mage: 0xff641a, priest: 0xffd463, union: 0xffeed6 };

/** 단독 공격 추적 중의 노출, 광원과 충격파. 조준을 틀어도 광원은 실제 비행 위치를 따른다. */
export class CombatLight {
  readonly light = new THREE.Vector4();
  readonly shock = new THREE.Vector4();
  readonly tint = new THREE.Color();
  readonly beat = new THREE.Vector4();
  /** 배경을 누르는 정도(1은 평소). 쫓는 고양이의 털색이 보이게 낮춘다 */
  shade = 1;
  private readonly hit = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private parent?: THREE.Object3D;
  private source?: THREE.Object3D;
  private age = 0;
  private gradual = false;
  private impactAge = 2;
  private release = 0;
  private width = 1;
  private requested = false;

  track(group: THREE.Group, source: THREE.Object3D, cls: ShotClass, width: number, color?: number, strength = 1): void {
    if (this.parent !== group || !this.release || !this.source) this.age = 0;
    this.parent = group;
    this.source = source;
    this.gradual = cls === 'sword' || cls === 'archer' || cls === 'mage';
    this.width = width;
    this.tint.setHex(color ?? colors[cls], THREE.LinearSRGBColorSpace).multiplyScalar(strength);
    this.requested = true;
  }

  strike(group: THREE.Group, x: number, y: number, height: number, cls: ShotClass): void {
    if (!this.source || this.parent !== group) {
      this.source = undefined;
      this.width = 5;
      this.tint.setHex(colors[cls], THREE.LinearSRGBColorSpace);
    }
    this.release = 1;
    this.parent = group;
    this.hit.set(x, height, -y);
    this.impactAge = 0;
  }

  step(group: THREE.Group, dt: number, follow: boolean): void {
    if (this.parent !== group) return;
    if (!follow) {
      this.impactAge = 2;
      this.release = 0;
      this.source = undefined;
    }
    this.age += dt;
    this.impactAge += dt;
    if (this.requested && follow) this.release = 1;
    else this.release = Math.max(0, this.release - dt * 3.7);
    this.requested = false;
  }

  private project(p: THREE.Vector3, camera: THREE.PerspectiveCamera, out: THREE.Vector4, radius: number): void {
    const v = this.eye.copy(p).applyMatrix4(this.parent!.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    if (v.z > -.25) { out.set(0,0,0,0); return; }
    const d = -v.z, size = radius * camera.projectionMatrix.elements[5] / (2*d);
    v.applyMatrix4(camera.projectionMatrix);
    out.set(.5+.5*v.x, .5+.5*v.y, d, Math.min(.75,size));
  }

  isIn(scene: THREE.Scene): boolean {
    if (!this.release) return false;
    for (let node = this.parent; node; node = node.parent ?? undefined) {
      if (!node.visible) return false;
      if (node === scene) return true;
    }
    return false;
  }

  prepare(camera: THREE.PerspectiveCamera): void {
    this.beat.set(0,0,0,0);
    if (!this.release || !this.parent?.visible) return;
    this.project(this.source?.position ?? this.hit, camera, this.light, this.width);
    this.project(this.hit, camera, this.shock, 1);
    const impact = this.shock.w > 0 ? Math.min(1, this.impactAge / .32) : 1;
    const launch = this.gradual ? 0 : 1 - THREE.MathUtils.smoothstep(this.age, .035, .29);
    const exposure = this.gradual ? THREE.MathUtils.smoothstep(this.age, 0, .14) : 1;
    this.beat.set(this.release * exposure * this.shade, launch, impact, this.light.w > 0 ? 1 : 0);
  }
}

// 지면과 적의 깊이를 이용해 기술에 가까운 곳만 밝힌다. 컷인과 HUD는 이 단계 뒤에 합성된다.
export const COMBAT_POST = /* glsl */ `
uniform sampler2D tHalo;
uniform vec4 uSource, uShock, uBeat;
uniform vec3 uDye;
vec2 waveUV(vec2 uv) {
  if (uBeat.x <= .001 || uBeat.z >= 1.) return uv;
  vec2 aspect = vec2(uRes.x / uRes.y,1.);
  vec2 p = (uv-uShock.xy)*aspect;
  float r = length(p), t = uBeat.z;
  float ring = 1.-smoothstep(.005,.083,abs(r-.49*(1.-(1.-t)*(1.-t))));
  return clamp(uv-p*(.017*ring*(1.-t)/max(.025,r))/aspect,vec2(.001),vec2(.999));
}
void castLight(inout vec3 c, inout float edge, vec2 uv, float z) {
  if (uBeat.x <= .001) return;
  float t = uBeat.z;
  vec2 aspect = vec2(uRes.x / uRes.y,1.);
  vec2 p = (uv-uSource.xy)*aspect;
  vec2 f = (uv-uShock.xy)*aspect;
  float r = length(f);
  float burst = 1.-smoothstep(.04,.64,t);
  float air = max(uBeat.y,burst);
  float spread = clamp(uSource.w,.064,.52);
  float glow = exp(-dot(p,p)*2.35/(spread*spread))*uBeat.w;
  float depth = abs(z-uSource.z)/max(uSource.z,1.);
  float lit = glow*(1.-smoothstep(.04,.74,depth));
  float y = dot(c,vec3(.27,.64,.09));
  // 밝은 부분은 하얗게 남기고 나머지 풍경을 순간적으로 남색 그림자에 넣는다.
  float white = min(c.r,min(c.g,c.b));
  float bright = smoothstep(.64,.94,white);
  float hue = smoothstep(.36,.92,dot(c-vec3(y),uDye-vec3(.5))*1.65);
  float keep = max(bright,hue);
  vec3 shadow = mix(vec3(y),c,.58) * vec3(.49,.53,.65) + vec3(.021,.016,.063);
  shadow *= 1.-.53*air;
  float edgeShade = smoothstep(.19,.72,length((uv-.5)*aspect));
  c = mix(c,shadow,uBeat.x*(.68+.23*edgeShade+.09*air)*(1.-keep));
  c += uBeat.x * uDye * (.18*lit+.075*glow+.22*keep+.3*burst*exp(-r*7.));
  // 빛이 실제로 번지는 윤곽은 검기와 불꽃의 매 프레임 실루엣에서 얻는다.
  vec3 halo = texture2D(tHalo,uv,1.35).rgb*.22 + texture2D(tHalo,uv,2.75).rgb*.36 + texture2D(tHalo,uv,4.1).rgb*.54;
  c += uBeat.x*halo*mix(vec3(1.),uDye,.77)*(1.-.91*max(keep,smoothstep(.51,.96,max(c.r,max(c.g,c.b)))));
  edge *= 1.-uBeat.x*keep*.95;
  if (t<1.) {
    // 첫 접촉의 한두 프레임. 명암을 두 단계로 눌러 찍고 붓자국을 바깥으로 뽑는다.
    float stamp = (1.-smoothstep(.08,.26,t))*(1.-smoothstep(.11,.57,r));
    if (stamp > .0) {
      float a = atan(f.y,f.x+.00001);
      float brush = sin(a*24.+r*5.)*.54 + sin(a*51.-r*11.)*.26 + sin(a*119.)*.2;
      float ray = smoothstep(.38,.49,brush-r*1.43+t*.7);
      float ink = smoothstep(.56,.68,y+.37*hue+.12*brush);
      vec3 printColor = mix(vec3(.031,.015,.086),mix(uDye,vec3(1.),.69),max(ink,ray));
      c = mix(c,printColor,stamp*.84);
    }
    float ring = 1.-smoothstep(.0,.014,abs(r-.49*(1.-(1.-t)*(1.-t))));
    c += uDye*ring*.17*(1.-t);
    // 첫 두세 프레임에 비스듬한 빛이 충돌점을 가른다.
    float cut = abs(f.y-.28*f.x);
    float slit = 1.-smoothstep(.001,.008+.024*(1.-t),cut+.072*abs(f.x));
    c += slit*vec3(1.,.98,.88)*(1.-smoothstep(.05,.34,t));
  }
}
`;


// 투사체 부근의 흰 심과 고채도 발광부만 골라 저해상도에 모은다.
export const COMBAT_HALO = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tColor;
uniform vec2 uRes;
uniform vec4 uSource, uShock, uBeat;
vec3 hot(vec2 uv) {
  vec3 c = texture2D(tColor,uv).rgb;
  float peak = max(c.r,max(c.g,c.b));
  float rest = c.r+c.g+c.b-peak;
  return c*smoothstep(.951,.998,peak)*smoothstep(.82,1.65,rest);
}
void main() {
  vec2 pixel = 1./uRes;
  vec3 sum = hot(vUv+pixel)+hot(vUv-pixel)+hot(vUv+vec2(pixel.x,-pixel.y))+hot(vUv+vec2(-pixel.x,pixel.y));
  vec2 ratio = vec2(uRes.x/uRes.y,1.);
  float beam = uBeat.w*(1.-smoothstep(.12,.29+uSource.w,length((vUv-uSource.xy)*ratio)));
  float hit = (1.-uBeat.z)*(1.-smoothstep(.1,.5,length((vUv-uShock.xy)*ratio)));
  gl_FragColor = vec4(sum*(.25*max(beam,hit)),1.);
}
`;
