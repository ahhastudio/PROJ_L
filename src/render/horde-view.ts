import { DETAILED, ILLUSTRATED } from './art-direction';
// 습격의 떼를 그린다: 종류마다 가까운 몸(도형 배우를 한 덩어리로 구운 것)과 먼 몸(덩어리 둘) 인스턴스 메시.
// 걷는 흔들림은 꼭짓점 셰이더가 만들고, 쓰러진 몸은 잠깐 날아가 사라진다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Monster } from '../sim/types';
import './assets';                 // primitive-rigs와 서로 물려 있어 먼저 불러야 한다
import { bakedProp } from './prop-assets';
import { BUILDERS } from './primitive-rigs';
import type { Stage } from './scene';
import { toonMaterial } from './toon';

/** 초점에서 이보다 가까우면 자세한 몸(m). */
const NEAR = 90;
const MAX_CORPSES = 900;
const CORPSE_SECONDS = 1.2;
const GRAVITY = 16;

interface Corpse { phase: number; type: string; x: number; y: number; h: number; vx: number; vy: number; vh: number; spin: number; yaw: number; size: number; t: number; }
interface Layer { mesh: THREE.InstancedMesh; phase: THREE.InstancedBufferAttribute; n: number; }
interface Kind { near: Layer; far: Layer; }

/** 배우의 몸(외곽선·빛 빼고)을 꼭짓점 색 한 덩어리로 굽는다. */
function bakeBody(kind: string): THREE.BufferGeometry {
  const root = BUILDERS[kind]().root;
  root.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    const mat = m.material as THREE.MeshToonMaterial;
    if (mat.side === THREE.BackSide || mat.transparent || !mat.color) return;
    parts.push(painted(m.geometry, mat.color, m.matrixWorld));
  });
  return mergeGeometries(parts);
}

/** 떼에 쓰려고 미리 가볍게 구운 몸(tools/bake-mobs.py). 없으면 undefined. */
function mobBody(name: string): THREE.BufferGeometry | undefined {
  const g = bakedProp(name);
  return g && (g.index ? g.toNonIndexed() : g.clone());
}

function painted(src: THREE.BufferGeometry, color: THREE.Color, at: THREE.Matrix4): THREE.BufferGeometry {
  const s = src.index ? src.toNonIndexed() : src;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', s.getAttribute('position').clone());
  g.setAttribute('normal', s.getAttribute('normal').clone());
  const n = g.getAttribute('position').count;
  const rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(rgb, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  return g.applyMatrix4(at);
}

/** 먼 몸: 몸통과 머리 두 덩어리. */
function farBody(near: THREE.BufferGeometry, height: number, radius: number): THREE.BufferGeometry {
  // 가까운 몸의 평균 색: 멀어질 때 색이 튀지 않게
  const c = near.getAttribute('color'), p = near.getAttribute('position');
  const color = new THREE.Color(0, 0, 0), tri = new THREE.Triangle();
  let total = 0;
  for (let i = 0; i < c.count; i += 3) {
    const area = tri.setFromAttributeAndIndices(p, i, i + 1, i + 2).getArea();
    total += area;
    color.r += c.getX(i) * area; color.g += c.getY(i) * area; color.b += c.getZ(i) * area;
  }
  color.multiplyScalar(1 / Math.max(total, 1e-6));
  const ball = new THREE.IcosahedronGeometry(1, 0);
  const m = new THREE.Matrix4();
  return mergeGeometries([
    painted(ball, color, m.makeScale(radius * 0.8, height * 0.36, radius * 0.6).setPosition(0, height * 0.36, 0)),
    painted(ball, color.clone().multiplyScalar(1.25), m.makeScale(radius * 0.55, height * 0.17, radius * 0.55).setPosition(0, height * 0.83, 0)),
  ]);
}

/** 그 종류의 무리를 한 번에 그릴 가까운 몸과 먼 몸. 도형이 없는 종류면 null. */
export function mobBodies(type: string, height: number, radius: number): { near: THREE.BufferGeometry; far: THREE.BufferGeometry } | null {
  const near = mobBody(`mob-${type}`) ?? (BUILDERS[type] ? bakeBody(type) : null);
  return near && { near, far: mobBody(`mobfar-${type}`) ?? farBody(near, height, radius) };
}

export class HordeView {
  private readonly root = new THREE.Group();
  private contacts?: THREE.InstancedMesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly kinds = new Map<string, Kind>();
  private readonly time = { value: 0 };
  private monsters: readonly Monster[] = [];
  private corpses: Corpse[] = [];
  private blast: { x: number; y: number; r: number } | null = null;
  private readonly m4 = new THREE.Matrix4();
  private readonly pos = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly scl = new THREE.Vector3();

  constructor(stage: Stage) {
    this.root.visible = false;
    stage.origin.add(this.root);
  }

  /** 떼를 세운다(한 습격 동안 같은 배열). */
  start(monsters: readonly Monster[]): void {
    this.stop();
    this.monsters = monsters;
    // 높은 시점에서도 발밑이 잔디와 구별되도록 살아 있는 무리의 접지 그림자를 한 번에 그린다.
    if (ILLUSTRATED && monsters.length) {
      const plane = new THREE.CircleGeometry(1, 9).rotateX(-Math.PI / 2);
      const ink = new THREE.MeshBasicMaterial({
        color: 0x281734, transparent: true, opacity: .58, depthWrite: false, fog: false,
      });
      this.contacts = new THREE.InstancedMesh(plane, ink, monsters.length);
      this.contacts.frustumCulled = false;
      this.contacts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.contacts.count = 0;
      this.root.add(this.contacts);
    }
    const counts = new Map<string, Monster[]>();
    for (const m of monsters) { const l = counts.get(m.type); if (l) l.push(m); else counts.set(m.type, [m]); }
    for (const [type, l] of counts) {
      const body = mobBodies(type, l[0].height, l[0].radius)!;
      this.kinds.set(type, {
        near: this.layer(body.near, l.length + MAX_CORPSES),
        far: this.layer(body.far, l.length),
      });
    }
    this.root.visible = true;
  }

  stop(): void {
    if (this.contacts) {
      this.root.remove(this.contacts);
      this.contacts.geometry.dispose();
      this.contacts.material.dispose();
      this.contacts.dispose();
      this.contacts = undefined;
    }
    for (const k of this.kinds.values()) for (const l of [k.near, k.far]) {
      this.root.remove(l.mesh);
      l.mesh.geometry.dispose();
      (l.mesh.material as THREE.Material).dispose();
      l.mesh.dispose();
    }
    this.kinds.clear();
    this.corpses = [];
    this.monsters = [];
    this.blast = null;
    this.root.visible = false;
  }

  /** 폭발: 뒤이어 쓰러지는 놈들이 여기서 바깥으로 날아간다. */
  exploded(x: number, y: number, r: number): void { this.blast = { x, y, r: r + 2 }; }

  /** 이번 프레임의 폭발은 끝났다. */
  settle(): void { this.blast = null; }

  killed(id: number): void {
    const m = this.monsters[id];
    if (!m) return;
    const b = this.blast;
    const out = b && Math.hypot(m.wx - b.x, m.wy - b.y) <= b.r ? b : null;
    const dx = m.wx - (out?.x ?? 0), dy = m.wy - (out?.y ?? 0), d = Math.max(0.01, Math.hypot(dx, dy));
    const v = (out ? 9 : 6) * (0.6 + Math.random() * 0.8);
    if (this.corpses.length >= MAX_CORPSES) this.corpses.shift();
    this.corpses.push({
      phase: phaseOf(m), type: m.type, x: m.wx, y: m.wy, h: 0.2, vx: (dx / d) * v + (Math.random() - 0.5) * 4, vy: (dy / d) * v + (Math.random() - 0.5) * 4,
      vh: (out ? 9 : 5) * (0.6 + Math.random() * 0.7), spin: 6 + Math.random() * 10, yaw: Math.random() * 6.3, size: sizeOf(m.id), t: 0,
    });
  }

  update(focusX: number, focusY: number, dt: number): void {
    if (!this.root.visible) return;
    this.time.value += dt;
    for (const k of this.kinds.values()) k.near.n = k.far.n = 0;
    const contacts = this.contacts;
    if (contacts) contacts.count = 0;
    for (const m of this.monsters) {
      if (!m.alive) continue;
      const k = this.kinds.get(m.type)!;
      const s = sizeOf(m.id);
      if (contacts) {
        const r = s * Math.min(2.3, m.radius * 1.26);
        contacts.setMatrixAt(contacts.count++, this.m4.makeScale(r, 1, r * .81).setPosition(m.wx - .24*r, .07, -m.wy));
      }
      this.q.setFromEuler(this.e.set(0, m.raidYaw ?? Math.atan2(-m.wx, m.wy), 0));
      const layer = m.boss || Math.hypot(m.wx - focusX, m.wy - focusY) < NEAR ? k.near : k.far;
      this.put(layer, this.pos.set(m.wx, 0, -m.wy), this.scl.setScalar(s), phaseOf(m));
    }
    if (contacts) contacts.instanceMatrix.needsUpdate = true;
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i];
      c.t += dt;
      if (c.t >= CORPSE_SECONDS) { this.corpses.splice(i, 1); continue; }
      c.vh -= GRAVITY * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.h += c.vh * dt;
      if (c.h < 0.1) { c.h = 0.1; c.vh *= -0.3; c.vx *= 0.5; c.vy *= 0.5; c.spin *= 0.5; }
      const s = c.size * Math.min(1, (CORPSE_SECONDS - c.t) / 0.3);
      this.q.setFromEuler(this.e.set(c.spin * c.t, c.yaw, 0));
      this.put(this.kinds.get(c.type)!.near, this.pos.set(c.x, c.h, -c.y), this.scl.setScalar(s), c.phase);
    }
    for (const k of this.kinds.values()) for (const l of [k.near, k.far]) {
      l.mesh.count = l.n;
      l.mesh.visible = l.n > 0;
      l.mesh.instanceMatrix.needsUpdate = true;
      l.phase.needsUpdate = true;
    }
  }

  private put(l: Layer, pos: THREE.Vector3, scale: THREE.Vector3, phase: number): void {
    l.mesh.setMatrixAt(l.n, this.m4.compose(pos, this.q, scale));
    l.phase.setX(l.n, phase % 6.2832);
    l.n++;
  }

  private layer(geo: THREE.BufferGeometry, max: number): Layer {
    const phase = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    phase.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPhase', phase);
    const mat = toonMaterial(0xffffff, { vertexColors: true });
    if (DETAILED) mat.defines!.INK_CROWD = 1;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      shader.vertexShader = `attribute float aPhase;\nuniform float uTime;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
        // 개체마다 고정된 색조. 대장은 금빛으로 구분하고 쓰러질 때도 같은 색을 쓴다.
        float dye = fract(abs(aPhase) * 0.618);
        vColor.rgb *= aPhase < 0.0 ? vec3(1.5, 1.32, 0.55)
          : mix(vec3(0.63, 0.73, 1.28), vec3(1.24, 1.15, 0.72), dye);
        float leg = 1.0 - smoothstep(0.1, 0.8, position.y);
        transformed.z += sin(uTime * 11.0 + aPhase + sign(position.x) * 1.5708) * 0.3 * leg;
        transformed.x += sin(uTime * 5.5 + aPhase) * 0.09 * position.y;
        transformed.y += abs(sin(uTime * 11.0 + aPhase)) * 0.15;`);
    };
    mat.customProgramCacheKey = () => 'horde';
    const mesh = new THREE.InstancedMesh(geo, mat, max);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.root.add(mesh);
    return { mesh, phase, n: 0 };
  }
}

const phaseOf = (m: Monster): number => (m.boss ? -1 : 1) * (m.id + 1) * 1.7;
const sizeOf = (id: number): number => 0.9 + ((id * 37) % 30) / 100;
