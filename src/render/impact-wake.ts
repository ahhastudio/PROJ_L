import * as THREE from 'three';
import type { ShotClass } from '../sim/types';

const COUNT = 768;
const dyes = { sword: 0x63eaff, mage: 0xff9511, archer: 0x75cfff, priest: 0xffe475, union: 0xfff2b0 };

/** 흙먼지, 뽑혀 나온 돌, 진행 방향으로 튀는 불티를 한 묶음으로 그린다.
 * 발사체가 지나간 세계 좌표에 남겨 둔다. 빠른 추적 중에도 매 프레임 쓸 수 있는 양은 일정하다.
 */
export class ImpactWake {
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly source = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4);
  private readonly motion = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4);
  private readonly paint = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4);
  private count = 0;
  private serial = 0;
  private allowance = 3;
  private readonly dye = new THREE.Color();

  constructor(origin: THREE.Group) {
    const plane = new THREE.PlaneGeometry(2,2);
    this.geo.setIndex(plane.index);
    this.geo.setAttribute('position',plane.attributes.position);
    this.geo.setAttribute('source',this.source.setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('motion',this.motion.setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('paint',this.paint.setUsage(THREE.DynamicDrawUsage));
    this.geo.instanceCount = 0;
    const cloud = new THREE.Mesh(this.geo,new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, vertexShader: VERT, fragmentShader: FRAG,
    }));
    cloud.frustumCulled = false;
    cloud.renderOrder = 4;
    origin.add(cloud);
  }

  private add(kind: number, x: number, y: number, h: number, vx: number, vy: number, vh: number, size: number): void {
    if (this.count === COUNT) return;
    const i = this.count++, seed = (++this.serial*.618033989)%1;
    this.source.setXYZW(i,x,h,-y,0);
    this.motion.setXYZW(i,vx,vh,-vy,size);
    this.paint.setXYZW(i,this.dye.r,this.dye.g,this.dye.b,kind+seed*.98);
  }

  impact(cls: ShotClass, x: number, y: number, h: number, strength: number): void {
    if (this.allowance <= 0) return;
    this.allowance--;
    this.dye.setHex(dyes[cls]);
    const big = strength > 1;
    const count = big ? 118 : 25, phase = this.serial*.09;
    for (let i = 0; i < count; i++) {
      const a = i*2.39996+phase, u = Math.cos(a), v = Math.sin(a);
      const r = (i*.317+.1)%1, k = strength*(.4+.8*r);
      if (i%6===0 && h<5) {
        this.add(0,x+u*.45,y+v*.45,.16, u*k*6,v*k*6, 1.2+k*1.4, k*1.18);
      } else if (i%4===1 && h<5) {
        this.add(1,x,y,.12, u*k*7,v*k*7, 4+k*6, .06+.24*r*strength);
      } else {
        this.add(2,x,y,h, u*16*k,v*16*k, (r-.32)*21*k, .041+k*.059);
      }
    }
  }

  trail(cls: ShotClass, position: THREE.Vector3, bearing: number, width: number, color?: number, amount = 1): void {
    this.dye.setHex(color ?? dyes[cls]);
    const s = Math.sin(bearing), c = Math.cos(bearing);
    // amount: 노드로 자란 만큼 불티가 늘고 흙과 돌이 일어난다
    for (let j = 0; j < 4 + 10 * amount; j++) {
      const k = (this.serial*.754877666)%1, side = j%2 ? 1 : -1;
      const x = side * width * (.52+.54*k), d = 1 + k * 4;
      const wx = position.x+c*x-s*d, wy = -position.z-s*x-c*d;
      const speed = 5+13*k;
      this.add(2,wx,wy,position.y+.65*Math.sin(this.serial*4),c*side*4-s*speed,-s*side*4-c*speed,7*k-1,.032+.053*k);
      if (j<2 && position.y<4.5 && k<.12+amount) {
        this.add(0,wx,wy,.18,c*side*5,-s*side*5,1.9,(.31+.74*k)*(.45+.55*amount));
        this.add(1,wx,wy,.15,c*side*7,-s*side*7,6+k*5,.06+.13*k);
      }
    }
  }

  update(dt: number): void {
    this.allowance = 3;
    for (let j=this.count-1; j>=0; j--) {
      const kind = Math.floor(this.paint.getW(j));
      const age = this.source.getW(j) + dt;
      if (age < (kind===0 ? .56 : kind===1 ? .86 : .25)) this.source.setW(j,age);
      else {
        this.source.copyAt(j,this.source,--this.count);
        this.motion.copyAt(j,this.motion,this.count);
        this.paint.copyAt(j,this.paint,this.count);
      }
    }
    this.geo.instanceCount = this.count;
    if (this.count) this.source.needsUpdate = this.motion.needsUpdate = this.paint.needsUpdate = true;
  }
}

const VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 source, motion, paint;
varying vec4 vPaint;
varying vec3 vUvAge;
void main() {
  float kind = floor(paint.w), seed = fract(paint.w), age = source.w;
  float t = age/(kind < .5 ? .56 : kind < 1.5 ? .86 : .25);
  vec3 v = motion.xyz;
  float time = kind < .5 ? age*(1.-.42*t) : age;
  vec3 p = source.xyz + time*v;
  if(kind > .5) p.y -= (kind<1.5 ? 18. : 6.)*age*age;
  vec4 eye = modelViewMatrix*vec4(p,1.);
  float radius = motion.w;
  if(kind < .5) radius *= .27+1.47*sqrt(t);
  float spin = seed*6.28+time*(seed-.5)*19.;
  vec2 axis = vec2(cos(spin),sin(spin));
  float stretch = 1.;
  if(kind > 1.5) {
    vec2 vel = (modelViewMatrix*vec4(v,0.)).xy;
    axis = vel/max(length(vel),.001);
    stretch = 2.8+(1.-t)*min(20.,length(vel)*.78);
    radius = max(radius, -.00148*eye.z);
  }
  radius = min(radius,max(.0,-eye.z)*.11)*(1.-smoothstep(.66,1.,t));
  eye.xy += mat2(axis,vec2(-axis.y,axis.x))*vec2(position.x*stretch,position.y)*radius;
  gl_Position = projectionMatrix*eye;
  vPaint = paint;
  vUvAge = vec3(position.xy,t);
  #include <logdepthbuf_vertex>
}`;
const FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec4 vPaint;
varying vec3 vUvAge;
void main() {
  vec2 p = vUvAge.xy;
  float t = vUvAge.z, seed = fract(vPaint.w);
  float a = atan(p.y,p.x+.0001);
  float r = length(p);
  vec3 c;
  float alpha = 1.;
  if (vPaint.w<1.) {
    float lump = .09*sin(5.*a+seed*41.+t*2.)+.054*sin(9.*a-t*4.);
    float d = r-lump;
    if(d>.85) discard;
    float value = p.y + lump + .34*cos(a*3.+seed*33.)+.45*d;
    c = value>.29 ? vec3(.52,.415,.315) : vec3(.155,.13,.155);
    if(d>.79) c = mix(c,vec3(.062,.042,.062),.56);
    c += vPaint.rgb * (1.-t)*(.14+.4*step(.57,value));
    alpha = .87*(1.-smoothstep(.24,1.,t));
  } else if(vPaint.w<2.) {
    float d = max(abs(p.y+.24*p.x)*1.46,abs(p.x)+.34*abs(p.y));
    if(d>.8+.1*cos(a*3.+seed*6.)) discard;
    c = vec3(.022,.015,.029);
    if(p.y>.09 && d<.7) c = vec3(.16,.11,.08)+vPaint.rgb*.3*(1.-t);
  } else {
    float d = abs(p.x)+abs(p.y);
    if(d>1.) discard;
    c = mix(vPaint.rgb,vec3(1.),1.-smoothstep(.05,.78,d));
    alpha = (1.-smoothstep(.18,1.,t));
  }
  gl_FragColor=vec4(c,alpha);
  #include <logdepthbuf_fragment>
  #include <colorspace_fragment>
}`;
