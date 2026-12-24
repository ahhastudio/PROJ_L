// 축복 연출: 성직자에게서 받는 영웅에게 빛 구슬이 포물선으로 날아가고, 받은 영웅 발밑에는
// 축복이 끝날 때까지 조합색 고리가 숨 쉬듯 빛난다(끝나기 3초 전부터 깜빡인다).
import { artStage, type ArtStage } from '../attack-evolution';
import { blessingStyle, COLORS } from './blessing-style';
export { blessingStyle } from './blessing-style';
import * as THREE from 'three';
import { CLASS_ORDER, type ClassId, type NodeDef } from '../sim/types';
import type { Stage } from './scene';
import { glowTexture } from './toon';
import { TortoiseBlessing } from './tortoise-blessing';

/** 구슬이 날아가는 시간(초)과 포물선 높이(m). */
const FLIGHT = 0.45, ARC = 1.6;
/** 얇은 광륜과 여덟 개의 다이아몬드, 날개 달린 별. 바닥과 빛의 핵에 각각 한 번만 굽는다. */
const art = new Map<string, THREE.CanvasTexture>();
function blessingArt(kind: 'halo' | 'orb' | 'spark', color: string): THREE.CanvasTexture {
  const halo = kind === 'halo';
  const key = kind + color;
  const cached = art.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d')!;
  g.translate(128, 128);
  const line = (path: Path2D, width: number, paint: string) => {
    g.lineWidth = width;
    g.strokeStyle = paint;
    g.stroke(path);
  };
  const ink = '#22173d', hot = '#fffdf8';
  const circle = new Path2D();
  circle.arc(0, 0, halo ? 93 : 44, 0, Math.PI * 2);
  line(circle, 16, ink);
  line(circle, 12, color);
  line(circle, 3, hot);
  if (kind === 'spark') {
    g.fillStyle = color;
    g.fill(circle);
    g.lineJoin = 'round';
    const spark = new Path2D('M0 -111 L17 -21 L79 0 L17 21 L0 111 L-17 21 L-79 0 L-17 -21 Z');
    line(spark, 18, ink);
    line(spark, 11, color);
    g.fillStyle = hot;
    g.fill(spark);
  } else if (halo) {
    const arc = new Path2D();
    arc.arc(0, 0, 76, .08, .69);
    const gem = new Path2D('M0 -124 L12 -93 L0 -65 L-12 -93 Z');
    for (let j = 0; j < 8; j++) {
      line(arc, 6, color);
      line(arc, 2, hot);
      line(gem, 9, ink);
      line(gem, 5, color);
      g.fillStyle = color;
      g.fill(gem);
      g.rotate(Math.PI / 4);
    }
  } else {
    const feather = new Path2D('M30 -17 Q66 -12 119 -57 Q110 -7 73 -6 L101 -11 Q87 22 56 19 L78 25 Q56 41 29 27 Z');
    for (const sign of [-1, 1]) {
      g.save();
      g.scale(sign, 1);
      line(feather, 10, ink);
      line(feather, 6, hot);
      g.fillStyle = color;
      g.fill(feather);
      g.restore();
    }
    g.lineJoin = 'round';
    const star = new Path2D('M0 -105 Q8 -14 69 0 Q9 6 0 103 Q-9 6 -69 0 Q-8 -14 0 -105');
    line(star, 18, ink);
    line(star, 11, color);
    g.fillStyle = '#fff';
    g.fill(star);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  art.set(key, map);
  return map;
}


/** 축복이 닿을 때 받는 영웅 뒤에서 펼쳐지는 금빛 날개와 빛기둥. */
function goldenWings(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const g = canvas.getContext('2d')!;
  const beam = g.createLinearGradient(116, 0, 268, 0);
  for (const [offset, color] of [[0, '#ffbe2100'], [.24, '#ffca4155'], [.5, '#fffadcee'], [.76, '#ffca4155'], [1, '#ffbe2100']] as const) {
    beam.addColorStop(offset, color);
  }
  g.fillStyle = beam;
  g.fillRect(116, 0, 152, 384);
  g.fillStyle = '#fffbe4';
  for (const x of [145, 155, 229, 239]) g.fillRect(x, 0, 2, 384);
  const fade = g.createLinearGradient(0, 0, 0, 384);
  fade.addColorStop(0, '#0000');
  fade.addColorStop(.36, '#000');
  fade.addColorStop(.89, '#000');
  fade.addColorStop(1, '#0000');
  g.globalCompositeOperation = 'destination-in';
  g.fillStyle = fade;
  g.fillRect(0, 0, 384, 384);
  g.globalCompositeOperation = 'source-over';
  g.translate(192, 265);
  g.lineJoin = 'round';
  const wing = new Path2D('M27 0 Q36 -57 95 -78 Q154 -100 184 -148 Q177 -85 128 -57 L169 -72 Q152 -31 106 -19 L142 -26 Q120 6 83 7 L104 12 Q66 34 27 0 Z');
  for (const sign of [-1, 1]) {
    g.save();
    g.scale(sign, 1);
    g.fillStyle = '#ffe25e';
    g.fill(wing);
    g.strokeStyle = '#77370b';
    g.lineWidth = 11;
    g.stroke(wing);
    g.strokeStyle = '#ffb62f';
    g.lineWidth = 6;
    g.stroke(wing);
    g.fillStyle = '#fffdf0';
    g.fill(new Path2D('M34 -2 Q52 -53 103 -73 L165 -118 Q139 -71 89 -48 L140 -62 Q113 -34 75 -24 L109 -26 Q73 5 34 -2 Z'));
    g.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

// 축복이 닿는 순간, 발밑에서 휘감아 올라오는 리본과 빛 조각. 전부 하나의 메시로 그린다.
function blessingRays(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const geo = new THREE.PlaneGeometry(1, 1, 1, 16);
  const rays = new THREE.InstancedBufferGeometry();
  rays.setIndex(geo.index);
  rays.setAttribute('position', geo.attributes.position);
  rays.setAttribute('uv', geo.attributes.uv);
  rays.instanceCount = 36;
  rays.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.8, 0), 3);
  const mat = new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, depthWrite: false,
    uniforms: {
      age: { value: 0 }, clock: { value: 0 }, strength: { value: 0 },
      color: { value: new THREE.Color() }, blink: { value: 1 },
    },
    vertexShader: /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float age, clock, strength;
varying vec2 vUv;
void main() {
  float id = float(gl_InstanceID);
  float seed = fract(id*.618+.21);
  bool ribbon = id < 8.;
  float u = uv.y, side = 2.*uv.x-1.;
  float burst = 1.-smoothstep(.28,1.,age);
  float t = clamp(age*1.24-seed*.24,0.,1.);
  float rise = fract(seed + clock*(.56+.52*seed));
  float a = 2.4*id + (ribbon ? 2.8*t+2.2*u : clock*.83);
  float w = ribbon ? sin(u*3.14159)*sin(t*3.14159)*(.066+.13*strength)
    : (.039+.075*strength)*(1.-abs(2.*u-1.))*sin(rise*3.14159);
  float r = .71+.56*seed+(ribbon ? .16*sin(u*3.14159) : 0.);
  float h = ribbon ? (1.-(1.-t)*(1.-t))*(.4+(1.65+1.24*strength)*u)+.3*t
    : .08+rise*(.72+.87*strength+burst*1.88)+u*(.19+.32*strength);
  if (ribbon && id >= 2.+strength*6.) w = 0.;
  vec3 p = vec3(cos(a)*r+side*w,h,sin(a)*r+side*w*.5);
  vUv = vec2(side,ribbon ? burst : min(1.,.33+strength*.49+burst));
  gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 color;
uniform float blink;
varying vec2 vUv;
void main() {
  vec3 c = abs(vUv.x)<.26 ? mix(color,vec3(1.),.85) : color;
  gl_FragColor = vec4(c,vUv.y*blink);
  #include <logdepthbuf_fragment>
  #include <colorspace_fragment>
}`,
  });
  mat.forceSinglePass = true;
  return new THREE.Mesh(rays, mat);
}

interface Orb { sprite: THREE.Sprite; lights: THREE.Sprite[]; from: ClassId; to: ClassId; t: number }
type Where = (cls: ClassId) => { wx: number; wy: number } | null;

export class BlessingFx {
  private guardian?: TortoiseBlessing;
  private stageLevel: ArtStage = 0;
  private readonly wings = new Map<ClassId, THREE.Sprite>();
  private readonly rays = new Map<ClassId, ReturnType<typeof blessingRays>>();
  private readonly halos = new Map<ClassId, THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>();
  private readonly innerHalos = new Map<ClassId, THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>();
  private readonly orbs: Orb[] = [];
  private readonly lights = COLORS.map(color => new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, depthWrite: false, fog: false,
  }));
  private readonly sparks = COLORS.map(color => new THREE.SpriteMaterial({
    map: blessingArt('spark', color), transparent: true, depthWrite: false, fog: false,
  }));
  private readonly pools = new Map<ClassId, THREE.Sprite>();
  private style = blessingStyle([], {});
  private readonly orbMat = new THREE.SpriteMaterial({
    map: blessingArt('orb', COLORS[0]), transparent: true, depthWrite: false, fog: false,
  });
  get color(): string { return this.style.color; }
  private readonly spare: Orb[] = [];
  private readonly arrival = new Map<ClassId, number>();
  private time = 0;
  /** 구슬이 닿은 영웅(게임이 소리·번쩍임을 낸다) */
  readonly landed: ClassId[] = [];

  constructor(private readonly stage: Stage) {
    const ring = new THREE.PlaneGeometry(2.28, 2.28).rotateX(-Math.PI / 2);
    const seal = blessingArt('halo', this.color);
    for (const cls of CLASS_ORDER) {
      const mat = new THREE.MeshBasicMaterial({ map: seal, transparent: true, opacity: 0, depthWrite: false, fog: false });
      const halo = new THREE.Mesh(ring, mat);
      halo.visible = false;
      halo.renderOrder = 3;
      const inner = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ map: seal, transparent: true, depthWrite: false, fog: false }));
      inner.scale.setScalar(.59);
      inner.renderOrder = 3;
      inner.visible = false;
      this.innerHalos.set(cls, inner);
      halo.add(inner);
      stage.origin.add(halo);
      this.halos.set(cls, halo);
      const rays = blessingRays();
      rays.visible = false;
      rays.renderOrder = 4;
      stage.origin.add(rays);
      this.rays.set(cls, rays);
      const pool = new THREE.Sprite(this.lights[0].clone());
      pool.visible = false;
      pool.renderOrder = 2;
      stage.origin.add(pool);
      this.pools.set(cls, pool);
    }
  }

  setLevels(nodes: readonly NodeDef[], levels: Record<string, number>): void {
    this.stageLevel = artStage('priest', levels);
    if (this.stageLevel === 2 && !this.wings.size) {
      const map = goldenWings();
      for (const cls of CLASS_ORDER) {
        const wing = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false, fog: false }));
        wing.visible = false;
        wing.renderOrder = 5;
        this.stage.origin.add(wing);
        this.wings.set(cls, wing);
      }
    }
    this.style = blessingStyle(nodes, levels);
    const { color, strength } = this.style;
    this.orbMat.map = blessingArt('orb', color);
    const seal = blessingArt('halo', color);
    for (const [cls, halo] of this.halos) {
      halo.material.map = seal;
      this.pools.get(cls)!.material.color.set(color);
      const rays = this.rays.get(cls)!;
      rays.material.uniforms.color.value.set(color);
      rays.material.uniforms.strength.value = strength;
      (rays.geometry as THREE.InstancedBufferGeometry).instanceCount = 11 + Math.round(25*strength);
    }
  }

  private makeOrb(): Orb {
    const sprite = new THREE.Sprite(this.orbMat);
    const lights = Array.from({ length: 12 }, () => {
      const light = new THREE.Sprite(this.lights[0]);
      light.visible = false;
      light.renderOrder = 4;
      return light;
    });
    sprite.visible = false;
    sprite.renderOrder = 5;
    this.stage.origin.add(sprite, ...lights);
    return { sprite, lights, from: 'priest', to: 'priest', t: 0 };
  }

  /** 로딩하는 동안 처음 축복할 때 나올 것을 만들어 둔다. */
  prepare(): void {
    this.guardian ??= new TortoiseBlessing(this.stage);
    this.spare.push(this.makeOrb());
  }

  /** from(성직자)에게서 to들에게 구슬을 띄운다. */
  cast(from: ClassId, to: readonly ClassId[], guardianLevel?: number): void {
    if (guardianLevel) {
      this.guardian ??= new TortoiseBlessing(this.stage);
      this.guardian.cast(guardianLevel, to);
    }
    for (const cls of to) {
      const orb = this.spare.pop() ?? this.makeOrb();
      orb.sprite.visible = false;
      orb.from = from;
      orb.to = cls;
      orb.t = 0;
      this.orbs.push(orb);
    }
  }

  /** left: 영웅별 남은 축복(초). where: 영웅의 지금 자리(sim). */
  update(dt: number, left: Partial<Record<ClassId, number>>, where: Where): void {
    this.guardian?.update(dt, where);
    this.time += dt;
    this.landed.length = 0;
    const { strength, channels, mask } = this.style;
    for (const [cls, halo] of this.halos) {
      const l = left[cls] ?? 0, at = l > 0 ? where(cls) : null;
      const rays = this.rays.get(cls)!, pool = this.pools.get(cls)!;
      const elapsed = this.time - (this.arrival.get(cls) ?? -1);
      const pending = this.orbs.some(o => o.to === cls) && !this.arrival.has(cls);
      rays.visible = halo.visible = pool.visible = !!at && !pending;
      const wing = this.wings.get(cls);
      if (wing) {
        wing.visible = halo.visible && this.stageLevel === 2 && elapsed < .86;
        if (wing.visible && at) {
          const open = THREE.MathUtils.smoothstep(elapsed, 0, .18);
          const rise = elapsed / .86;
          this.stage.place(wing, at.wx, at.wy, 1.68 + .67 * rise);
          // 가까이 지나가는 동료의 날개가 다른 동료와 현무를 가리지 않게 한다.
          const eye = this.stage.camera.position, origin = this.stage.origin.position;
          const distance = Math.hypot(wing.position.x + origin.x - eye.x, wing.position.z + origin.z - eye.z);
          wing.scale.set(2.2 + 2.8 * open, 3.6 + 1.9 * open, 1).multiplyScalar(Math.min(1, distance / 10));
          wing.material.opacity = 1 - THREE.MathUtils.smoothstep(rise, .42, 1);
        }
      }
      if (!at) this.arrival.delete(cls);
      if (!at || pending) continue;
      const blink = l < 3 ? .62 + .32 * Math.sin(this.time * 10) : 1;
      const landed = Math.max(0, 1 - elapsed / .48);
      this.stage.place(rays, at.wx, at.wy);
      rays.material.uniforms.age.value = elapsed / .7;
      rays.material.uniforms.clock.value = this.time;
      rays.material.uniforms.blink.value = blink;
      this.stage.place(pool, at.wx, at.wy, .37);
      pool.material.opacity = (.27 + .48*strength + .22*landed)*blink;
      pool.scale.setScalar(1.9 + 1.51*strength + 1.22*landed + .12*Math.sin(this.time*6));
      this.stage.place(halo, at.wx, at.wy, 0.06, 0);
      const inner = this.innerHalos.get(cls)!;
      inner.visible = this.stageLevel >= 1;
      inner.material.opacity = blink;
      inner.rotation.y = -this.time * 1.7;
      halo.rotation.y = this.time * (.36+.42*strength) + landed * .8;
      halo.material.opacity = (.74+.24*strength)*blink;
      halo.scale.setScalar(.91+.26*strength + .05*Math.sin(this.time*4) + landed*landed*.58);
    }
    for (const o of [...this.orbs]) {
      o.t += dt;
      const a = where(o.from), b = where(o.to), k = Math.min(1, o.t / FLIGHT);
      if (!a || !b || k >= 1) {
        if (k >= 1 && b) { this.landed.push(o.to); this.arrival.set(o.to, this.time); }
        this.recycle(o);
        this.orbs.splice(this.orbs.indexOf(o), 1);
        continue;
      }
      const e = k * k * (3 - 2 * k);
      const rise = Math.sin(Math.PI * k);
      const merge = THREE.MathUtils.smoothstep(k,.48,.81);
      o.sprite.visible = channels.length === 1 || merge > 0;
      this.stage.place(o.sprite, a.wx+(b.wx-a.wx)*e, a.wy+(b.wy-a.wy)*e, 1.5+rise*ARC-.3*k);
      o.sprite.scale.setScalar((.8+.41*rise+.43*strength)*(channels.length>1 ? merge : 1));
      // 세 가지 원색은 서로 다른 높이로 뻗다가 받는 영웅 위에서 한 색으로 모인다.
      for (let i = 0; i < o.lights.length; i++) {
        const light = o.lights[i], channel = Math.floor(i/4), j = i%4;
        const u = Math.max(0,k-j*.043);
        light.visible = channel < channels.length && u>0;
        if (!light.visible) continue;
        const f = u*u*(3-2*u), arch = Math.sin(Math.PI*u);
        const join = THREE.MathUtils.smoothstep(u,.48,.81);
        const fan = (channel-(channels.length-1)*.5)*arch*(1-join);
        const spark = j === 0 && channels.length > 1;
        light.material = spark ? this.sparks[channels[channel]] : this.lights[join>.75 ? mask : channels[channel]];
        light.renderOrder = spark ? 5 : 4;
        this.stage.place(light, a.wx+(b.wx-a.wx)*f, a.wy+(b.wy-a.wy)*f, 1.5+arch*ARC-.3*u+fan*.86);
        light.scale.setScalar(spark ? (.52+.4*strength)*(1-join)
          : (j===0 ? 1.26+.69*strength : (.98-.22*j)*(.65+.61*strength))
          *(channel>0 ? 1-join : 1));
      }
    }
  }

  private recycle(o: Orb): void {
    o.sprite.visible = false;
    for (const s of o.lights) s.visible = false;
    this.spare.push(o);
  }

  clear(): void {
    this.guardian?.clear();
    this.arrival.clear();
    for (const wing of this.wings.values()) wing.visible = false;
    for (const pool of this.pools.values()) pool.visible = false;
    for (const rays of this.rays.values()) rays.visible = false;
    for (const o of this.orbs) this.recycle(o);
    this.orbs.length = 0;
    for (const halo of this.halos.values()) halo.visible = false;
  }
}
