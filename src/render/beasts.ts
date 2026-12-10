// 합동기의 사방신: 검사 백호, 궁수 청룡, 마법사 주작, 성직자 현무. 몸은 public/assets/beasts.glb(tools/bake-beasts.py).
// 나란히 달리다가 빛으로 풀리며 가운데 나선의 자기 팔 자리로 모인다(박자는 src/beast-phase.ts). 앞은 -z.
import * as THREE from 'three';
import { CLASS_ORDER, type ClassId } from '../sim/types';
import type { BeastPhase } from '../beast-phase';
import { bakedProp } from './prop-assets';
import { glowTexture } from './toon';

export type BeastKind = 'tiger' | 'dragon' | 'phoenix' | 'tortoise';
/** body 몸, accent 무늬·갈기, glow 테두리 빛, light 나선의 색, y 달리는 높이(기술 가운데 기준 m), move 꼭짓점 움직임(GLSL). */
interface BeastLook { kind: BeastKind; body: number; accent: number; glow: number; light: number; y: number; move: string; }

export const BEASTS: Record<ClassId, BeastLook> = {
  sword: {
    kind: 'tiger', body: 0xe9f1ff, accent: 0x1c2740, glow: 0xffffff, light: 0xe4f0ff, y: -1.9,
    // 앞다리와 뒷다리를 번갈아 젓고 꼬리를 흔든다
    move: 'float leg = max(0.0, 1.05 - q.y); q.z += sin(uTime * 15.0 + (q.z < 0.0 ? 0.0 : 2.6)) * leg * 0.55; q.x += sin(q.z * 1.5 - uTime * 9.0) * 0.12 * max(0.0, q.z - 1.6);',
  },
  archer: {
    kind: 'dragon', body: 0x1f7bff, accent: 0xb8f4ff, glow: 0x9fe4ff, light: 0x3aa0ff, y: 1.0,
    // 온몸으로 물결친다(머리는 덜)
    move: 'float w = smoothstep(-4.0, 1.5, q.z); q.x += sin(q.z * 0.85 - uTime * 8.0) * 0.75 * w; q.y += cos(q.z * 0.85 - uTime * 8.0) * 0.5 * w;',
  },
  mage: {
    kind: 'phoenix', body: 0xff3d12, accent: 0xffd23a, glow: 0xffe08a, light: 0xff5a1e, y: 1.2,
    // 날갯짓과 꼬리깃의 너울
    move: 'float ax = max(0.0, abs(q.x) - 0.4) * (1.0 - smoothstep(1.6, 2.8, q.z)); q.y += (sin(uTime * 9.0) * 0.45 + 0.12) * ax; float tl = max(0.0, q.z - 1.0); q.x += sin(q.z * 1.1 - uTime * 7.0) * 0.14 * tl; q.y += cos(q.z * 1.1 - uTime * 7.0) * 0.08 * tl;',
  },
  priest: {
    kind: 'tortoise', body: 0x24358f, accent: 0x2fd6bd, glow: 0x9fd0ff, light: 0x4a62e8, y: -1.4,
    // 헤엄치듯 다리를 젓고 뱀이 머리를 흔든다
    move: 'float lg = max(0.0, abs(q.x) - 0.95) * step(q.y, 0.7); q.z += sin(uTime * 8.0 + sign(q.x) * 1.2 + q.z) * lg * 0.6; q.y += cos(uTime * 8.0 + q.z) * lg * 0.4; float sn = max(0.0, q.y - 2.2); q.x += sin(uTime * 5.0 - q.y * 1.5) * 0.28 * sn;',
  },
};

const VERTEX = (move: string) => `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 color;
uniform float uTime; uniform float uExpand;
varying float vAccent; varying vec3 vN; varying vec3 vView; varying vec3 vP;
void main() {
  vec3 q = position;
  vP = position; vAccent = color.r;
  ${move}
  q += normal * uExpand;
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  vN = normalMatrix * normal; vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;
const FRAGMENT = `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uBody; uniform vec3 uAccent; uniform vec3 uGlow; uniform float uLight; uniform float uTime; uniform float uHull;
varying float vAccent; varying vec3 vN; varying vec3 vView; varying vec3 vP;
float n3(vec3 p) { return fract(sin(dot(floor(p), vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() {
  #include <logdepthbuf_fragment>
  // 빛으로 풀릴 때 꼬리 쪽에서부터 알갱이로 흩어진다
  float grain = n3(vP * 7.0) * 0.55 + clamp(0.45 - vP.z * 0.06, 0.0, 0.45);
  if (grain < uLight * 1.05) discard;
  vec3 n = normalize(vN); vec3 v = normalize(vView);
  float facing = abs(dot(n, v));
  vec3 c = mix(uBody, uAccent, smoothstep(0.35, 0.65, vAccent));
  float lit = dot(n, normalize(vec3(0.35, 0.8, 0.45)));
  c *= lit > 0.35 ? 1.0 : lit > -0.1 ? 0.82 : 0.62;
  c = mix(c, uGlow, pow(1.0 - facing, 2.2) * 0.85);
  c = mix(c, uGlow, min(1.0, uLight * 1.6));
  c = mix(c, uGlow, uHull);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

interface Beast {
  look: BeastLook; holder: THREE.Group; body: THREE.Mesh; aura: THREE.Sprite; uniforms: Record<string, THREE.IUniform>[];
}

export class BeastPack {
  readonly group = new THREE.Group();
  private readonly beasts = new Map<ClassId, Beast>();
  private members: readonly ClassId[] = [];
  private open: readonly ClassId[] = [];

  constructor() {
    for (const cls of CLASS_ORDER) {
      const look = BEASTS[cls];
      const geo = bakedProp(look.kind);
      if (!geo) continue;
      const holder = new THREE.Group();
      const body = new THREE.Mesh(geo);
      const uniforms: Record<string, THREE.IUniform>[] = [];
      const mat = (expand: number, hull: number) => {
        const u = {
          uBody: { value: new THREE.Color(look.body) }, uAccent: { value: new THREE.Color(look.accent) }, uGlow: { value: new THREE.Color(look.glow) },
          uLight: { value: 0 }, uTime: { value: 0 }, uExpand: { value: expand }, uHull: { value: hull },
        };
        uniforms.push(u);
        return new THREE.ShaderMaterial({
          uniforms: u, vertexShader: VERTEX(look.move), fragmentShader: FRAGMENT, side: hull ? THREE.BackSide : THREE.FrontSide,
        });
      };
      body.material = mat(0, 0);
      body.frustumCulled = false;
      const hull = new THREE.Mesh(geo, mat(0.06, 1));
      hull.frustumCulled = false;
      body.add(hull);
      const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: look.light, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
      holder.add(body, aura);
      this.group.add(holder);
      this.beasts.set(cls, { look, holder, body, aura, uniforms });
    }
  }

  /** 신수 몸을 불러왔는가(못 불러왔으면 처음부터 나선만). */
  get ready(): boolean { return this.beasts.size === CLASS_ORDER.length; }

  /** members: 합동기 참여자, open: 그중 신수가 열린 영웅(나머지는 빛 구슬로 함께 난다). */
  setMembers(members: readonly ClassId[], open: readonly ClassId[]): void {
    this.members = members;
    this.open = open;
    for (const [cls, b] of this.beasts) b.holder.visible = members.includes(cls);
  }

  /** spin: 나선이 지금 돈 각도, radius: 나선 반지름(m). */
  update(p: BeastPhase, time: number, spin: number, radius: number): void {
    this.group.visible = p.light < 1 || p.twist < 1;
    if (!this.group.visible) return;
    const n = this.members.length;
    this.members.forEach((cls, i) => {
      const b = this.beasts.get(cls);
      if (!b) return;
      // 달릴 때의 나란한 자리 → 나선의 자기 팔 자리
      const gap = n > 2 ? 4.4 : 5.2;
      const side = (i - (n - 1) / 2) * gap;
      const a = spin + (i / n) * Math.PI * 2;
      const hop = b.look.kind === 'tiger' ? Math.abs(Math.sin(time * 7.5)) * 0.5 : Math.sin(time * 3 + i * 1.7) * 0.2;
      const k = p.light;
      b.holder.position.set(
        side * (1 - k) + Math.cos(a) * radius * k,
        ((this.open.includes(cls) ? b.look.y : 0) + hop) * (1 - k) + Math.sin(a) * radius * k,
        (1 - p.grow) * 6 + (i % 2 ? -1.2 : 0.6) * (1 - k),
      );
      const thin = 1 - 0.75 * k, s = p.grow;
      b.body.scale.set(s * thin, s * thin, s * (1 + 0.3 * k));
      const open = this.open.includes(cls);
      b.body.visible = open && k < 1;
      b.aura.position.y = open ? 1.6 * (1 - k) : 0;        // 달리는 동안은 몸 가운데에(땅에 잘리지 않게)
      b.aura.scale.setScalar(s * (open ? 3.2 + 2.8 * k : 2.2 + 1.5 * k) * (1 - p.twist));
      b.aura.material.opacity = (open ? 0.12 + 0.3 * k : 0.6) * (1 - p.twist);
      for (const u of b.uniforms) { u.uLight.value = k; u.uTime.value = time; }
    });
  }
}
