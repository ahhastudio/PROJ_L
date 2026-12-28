import { FloodView } from './flood-view';
import type { FloodGrid } from '../sim/flood';
import { DETAILED, ILLUSTRATED } from './art-direction';
// 습격 무리는 거리와 관계없이 종류별 저폴리 메시 한 장에 모은다.
// 걷는 흔들림은 꼭짓점 셰이더가 만들고, 쓰러진 몸은 잠깐 날아가 사라진다.
import * as THREE from 'three';
import { merge, part } from './models';
import type { Monster } from '../sim/types';
import { bakedProp } from './prop-assets';
import type { Stage } from './scene';
import { toonMaterial } from './toon';
import { monsterBuild, type MonsterBuild } from './monster-build';

const MAX_CORPSES = 900;
const CORPSE_SECONDS = 1.2;
const GRAVITY = 16;

interface Corpse { phase: number; type: string; x: number; y: number; h: number; vx: number; vy: number; vh: number; spin: number; yaw: number; size: number; build: MonsterBuild; t: number; }
interface Layer { mesh: THREE.InstancedMesh; phase: THREE.InstancedBufferAttribute; n: number; }

// 습격에서는 사망 연출까지 같은 경량 메시를 쓴다. 구운 모델이 없는 종도 근접 모델을 만들지 않는다.
function raidBody({ type, radius, height }: Monster): THREE.BufferGeometry {
  const baked = bakedProp('mobfar-' + type);
  if (baked) return baked.clone();
  const pieces: THREE.BufferGeometry[] = [];
  const shape = (color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rz = 0, ry = 0) =>
    pieces.push(part(new THREE.OctahedronGeometry(1), color, { x, y, z, sx, sy, sz, rz, ry }));
  if (type === 'wolf') {
    shape(0x535575, 0,.46,0, .83,.38,1.51);
    shape(0x908da0, 0,.65,1.09, .69,.34,.88);
    shape(0x403a5d, 0,.61,-1.56, .37,.24,.85);
    for (const d of [-1,1]) {
      shape(0x38314e, d*.38,.87,.98, .22,.19,.23);
      for (const z of [-.76,.76]) shape(0x312e45, d*.45,.25,z, .22,.25,.29);
    }
  } else if (type === 'spider') {
    shape(0x462456, 0,.56,-.31, .87,.44,.89);
    shape(0xe14c34, 0,.45,.59, .52,.32,.5);
    for (const d of [-1,1]) for (const z of [-.75,-.25,.25,.75]) {
      shape(0x281a38, d*.89,.26,z, .84,.13,.15, -d*.33, -d*z*.82);
    }
  } else if (type === 'dragon') {
    shape(0xb13746, 0,.52,0, .67,.33,1.19);
    shape(0xf5773a, 0,.69,1.05, .45,.24,.64);
    shape(0x6c1640, 0,.49,-1.38, .29,.17,1.06);
    for (const d of [-1,1]) {
      shape(0x821937, d*.91,.65,0, 1.03,.12,.84, d*.32, d*.39);
      shape(0xe9553b, d*1.48,.76,-.32, .84,.08,.44, d*.27, d*.59);
      shape(0xffca66, d*.27,.86,.82, .09,.15,.25, -d*.54);
    }
  } else {
    // 파일을 아직 받지 못한 경우에만 쓰는 실루엣.
    shape(0x5b416e, 0,.36,0, .84,.36,.67);
    shape(0xb4a1b6, 0,.82,0, .61,.18,.61);
  }
  return merge(pieces).scale(radius, height, radius);
}

export class HordeView {
  private readonly root = new THREE.Group();
  private contacts?: THREE.InstancedMesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly kinds = new Map<string, Layer>();
  private readonly time = { value: 0 };
  private monsters: readonly Monster[] = [];
  private builds: MonsterBuild[] = [];
  private corpses: Corpse[] = [];
  private blast: { x: number; y: number; r: number } | null = null;
  private readonly m4 = new THREE.Matrix4();
  private readonly pos = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly scl = new THREE.Vector3();

  private flood?: FloodView;
  constructor(private stage: Stage) {
    this.root.visible = false;
    stage.origin.add(this.root);
  }

  /** 떼를 세운다(한 습격 동안 같은 배열). */
  start(monsters: readonly Monster[], grid?: FloodGrid, onHit?: (m: Monster) => void): void {
    this.stop();
    this.monsters = monsters;
    if (grid) {
      this.flood = new FloodView(monsters, grid, onHit);
      this.root.add(this.flood.mesh);
      this.root.visible = true;
      return;
    }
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
    this.builds = monsters.map(monsterBuild);
    const counts = new Map<string, { sample: Monster; count: number }>();
    for (const m of monsters) {
      const row = counts.get(m.type);
      if (row) row.count++;
      else counts.set(m.type, { sample: m, count: 1 });
    }
    for (const [type, row] of counts) this.kinds.set(type, this.layer(raidBody(row.sample), row.count + MAX_CORPSES));
    this.root.visible = true;
  }

  stop(): void {
    this.flood?.dispose();
    this.flood = undefined;
    if (this.contacts) {
      this.root.remove(this.contacts);
      this.contacts.geometry.dispose();
      this.contacts.material.dispose();
      this.contacts.dispose();
      this.contacts = undefined;
    }
    for (const l of this.kinds.values()) {
      this.root.remove(l.mesh);
      l.mesh.geometry.dispose();
      (l.mesh.material as THREE.Material).dispose();
      l.mesh.dispose();
    }
    this.kinds.clear();
    this.corpses = [];
    this.monsters = [];
    this.builds = [];
    this.blast = null;
    this.root.visible = false;
  }

  /** 폭발: 뒤이어 쓰러지는 놈들이 여기서 바깥으로 날아간다. */
  exploded(x: number, y: number, r: number): void {
    if (this.flood) this.flood.exploded(x, y, r);
    else this.blast = { x, y, r: r + 2 };
  }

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
      vh: (out ? 9 : 5) * (0.6 + Math.random() * 0.7), spin: 6 + Math.random() * 10, yaw: Math.random() * 6.3, size: sizeOf(m), build: this.builds[id], t: 0,
    });
  }

  /** phase: 큰 습격 계산 박자 사이에서 지난 몫(0~1). 무리 그림이 두 박자 사이를 끊김 없이 잇는다. */
  update(dt: number, phase?: number): void {
    if (!this.root.visible) return;
    if (this.flood) {
      this.flood.update(dt,this.stage.renderer.domElement.height,phase);
      return;
    }
    this.time.value += dt;
    for (const k of this.kinds.values()) k.n = 0;
    const contacts = this.contacts;
    if (contacts) contacts.count = 0;
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i], build = this.builds[i];
      if (!m.alive) continue;
      const k = this.kinds.get(m.type)!;
      const s = sizeOf(m);
      if (contacts) {
        const r = s * Math.min(2.3, m.radius * 1.26);
        contacts.setMatrixAt(contacts.count++, this.m4.makeScale(r * build.x, 1, r * .81 * build.z).setPosition(m.wx - .24*r, .07, -m.wy));
      }
      this.q.setFromEuler(this.e.set(0, m.raidYaw ?? Math.atan2(-m.wx, m.wy), 0));
      this.put(k, this.pos.set(m.wx, 0, -m.wy), this.scl.copy(build).multiplyScalar(s), phaseOf(m));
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
      this.put(this.kinds.get(c.type)!, this.pos.set(c.x, c.h, -c.y), this.scl.copy(c.build).multiplyScalar(s), c.phase);
    }
    for (const l of this.kinds.values()) {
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
// 예전 대열의 평균 표시 배율. 개체별 차이는 들판과 같은 값을 쓴다.
const sizeOf = (m: Monster): number => m.boss ? 1 : 1.205;
