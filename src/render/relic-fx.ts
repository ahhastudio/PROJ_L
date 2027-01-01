import * as THREE from 'three';
import type { Monster, Projectile, RelicCue } from '../sim/types';
import type { RelicDye } from '../fling';
import { IceBlocks } from './ice-block';
import { createActor, type Actor } from './assets';
import { makeFlame, FIRE } from './toon-fx';
import type { Stage } from './scene';

const TAU = 2 * Math.PI;
const WHITE = 0xfffce9, GOLD = 0xffbd24, ICE = 0x5ef6ff, BLUE = 0x3662ff;
const LIME = 0x9aff45, GREEN = 0x00c999, VIOLET = 0xae54ff, PINK = 0xff64bb;
const LAVA = 0xff4525, INK = 0x321d50;
const BOLT = 0xffdc1c, AMBER = 0xff9a00, ABYSS = 0x5a10b4, FROST = 0xa8f6ff;
/** 각성한 화살이 휩쓴 번개(유물의 번개가 아니다)를 나타내는 반경 */
export const SWEEP_ARC = 2;
/** 얼음덩이를 그리는 가장 먼 거리(m)와 수 */
const ICE_FAR = 160, ICE_MAX = 160;

/** 벼락 줄기: 가운데는 희고 바깥으로 노랑, 가장자리만 주황. 렌즈 바로 앞의 줄기는 가늘어져 화면을 덮지 않는다. */
const boltMaterial = new THREE.ShaderMaterial({
  vertexShader: /* glsl */ `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vAxis, vMid, vAt; varying float vWide;
void main() {
  mat4 m = modelViewMatrix * instanceMatrix;
  vAxis = normalize((m * vec4(0., 1., 0., 0.)).xyz); vMid = m[3].xyz;
  float near = smoothstep(5., 18., length(vMid));
  vWide = max(length(instanceMatrix[0].xyz) * near, 1e-4);
  vec4 at = m * vec4(position.x * near, position.y, position.z * near, 1.);
  vAt = at.xyz;
  gl_Position = projectionMatrix * at;
  #include <logdepthbuf_vertex>
}`,
  fragmentShader: /* glsl */ `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vAxis, vMid, vAt; varying float vWide;
void main() {
  // 화면에서 줄기의 가운데 선까지 잰 거리
  vec3 side = normalize(cross(vAxis, normalize(-vAt)));
  float q = abs(dot(vAt - vMid, side)) / vWide;
  vec3 col = q < .16 ? vec3(1.) : q < .6 ? vec3(1., .78, .04) : vec3(1., .47, 0.);
  gl_FragColor = vec4(pow(col, vec3(2.2)) * 1.7, 1.);
  #include <logdepthbuf_fragment>
  #include <colorspace_fragment>
}`,
});
const duration: Record<RelicCue['kind'], number> = {
  cinder: .14, moon: .29, split: .24, flame: .56, judgment: .38, echo: .38, arc: .34, pull: .5,
  fuse: .32, eruption: .5, element: .44, time: .64, quake: .46, freeze: 1.2, giant: .51,
  reset: .84, breath: .35, knight: .86,
};

interface Live { cue: RelicCue; age: number }
const { lerp } = THREE.MathUtils;
const UP = new THREE.Vector3(0, 1, 0);

/** 각진 결정·빛줄기와 지면 고리·불길 세 묶음만 갱신한다. 외곽선은 무대의 InkPass가 그린다. */
export class RelicFx {
  private readonly live: Live[] = [];
  private readonly guards: Actor[] = [];
  private readonly shards: THREE.InstancedMesh;
  private readonly rings: THREE.InstancedMesh;
  private readonly flames: THREE.InstancedMesh;
  private readonly bolts: THREE.InstancedMesh;
  private readonly ice = new IceBlocks(ICE_MAX);
  /** 효과가 스친 자리(세계 좌표, 반경, 물감) */
  onStain?: (wx: number, wy: number, r: number, dye: RelicDye) => void;
  /** 지금 얼어 있는 몬스터들 */
  iced?: () => Iterable<Monster>;
  private readonly matrix = new THREE.Matrix4();
  private readonly rot = new THREE.Quaternion();
  private readonly dir = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly tint = new THREE.Color();
  private readonly trails: { x: number; y: number; z: number; color: number; size: number }[] = [];

  constructor(private stage: Stage) {
    const crystal = new THREE.OctahedronGeometry(1);
    const shade = [];
    const normals = crystal.getAttribute('normal');
    for (let i = 0; i < normals.count; i++) {
      const k = normals.getY(i) < 0 ? .43 : normals.getX(i) > 0 ? .78 : 1;
      shade.push(k, k, k);
    }
    crystal.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
    this.shards = new THREE.InstancedMesh(crystal, new THREE.MeshBasicMaterial({ vertexColors: true }), 768);
    this.rings = new THREE.InstancedMesh(new THREE.TorusGeometry(1, .033, 5, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial(), 80);
    const fire = makeFlame(FIRE);
    this.flames = new THREE.InstancedMesh(fire.geometry, fire.material, 72);
    this.bolts = new THREE.InstancedMesh(crystal, boltMaterial, 256);
    stage.origin.add(this.ice.mesh);
    for (const batch of [this.shards, this.rings, this.flames, this.bolts]) {
      batch.count = 0;
      batch.visible = false;
      batch.frustumCulled = false;
      stage.origin.add(batch);
    }
  }

  /** 로딩하는 동안 기사 하나를 만들어 숨겨 둔다. */
  prepare(): this {
    const guard = createActor('knight');
    guard.object.visible = false;
    this.stage.origin.add(guard.object);
    this.guards.push(guard);
    return this;
  }

  private readonly seen = new WeakMap<object, number>();

  clear(): void {
    this.live.length = this.trails.length = 0;
    for (const guard of this.guards) guard.object.visible = false;
    this.shards.visible = this.rings.visible = this.flames.visible = this.bolts.visible = this.ice.mesh.visible = false;
  }

  emit(cue: RelicCue): void {
    if (cue.kind === 'knight') {
      let guard = this.guards.find(g => g.object.position.x === cue.wx && g.object.position.z === -cue.wy);
      if (!guard) {
        guard = this.guards.find(g => !g.object.visible) ?? createActor('knight');
        if (!guard.object.parent) { this.stage.origin.add(guard.object); this.guards.push(guard); }
        guard.object.position.set(cue.wx, 0, -cue.wy);
      }
      guard.object.visible = true;
      this.seen.set(guard, 0);
      guard.object.rotation.y = Math.atan2((cue.tx ?? 2 * cue.wx) - cue.wx, cue.wy - (cue.ty ?? 2 * cue.wy));
      guard.play(cue.tx == null ? 'idle' : 'attack', cue.tx == null);
    }
    if (cue.kind === 'arc' && cue.radius < SWEEP_ARC) { this.onStain?.(cue.wx, cue.wy, 2.6, 'volt'); this.onStain?.(cue.tx!, cue.ty!, 2.6, 'volt'); }
    else if (cue.kind === 'pull') this.onStain?.(cue.wx, cue.wy, cue.radius, 'abyss');
    else if (cue.kind === 'freeze') this.onStain?.(cue.wx, cue.wy, cue.radius + .5, 'frost');
    // 잦은 탐색·연쇄가 화면 전체를 가리지 않게 같은 종류의 오래된 것부터 교체한다.
    const limit = cue.kind === 'pull' ? 3 : cue.kind === 'arc' || cue.kind === 'split' ? 8 : cue.kind === 'freeze' ? 12 : 6;
    let count = 0;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const other = this.live[i].cue;
      if (other.kind !== cue.kind) continue;
      if (cue.kind === 'pull' && Math.hypot(other.wx - cue.wx, other.wy - cue.wy) < 4) return;
      if (++count >= limit) { this.live.splice(i, 1); break; }
    }
    if (this.live.length >= 44) this.live.shift();
    this.live.push({ cue, age: 0 });
  }

  trail(p: Projectile, pos: THREE.Vector3): void {
    if (this.trails.length >= 24) return;
    const color = p.extra === 'echo' ? VIOLET : p.extra === 'moon' ? p.lane! < 0 ? PINK : ICE : LIME;
    this.trails.push({ x: pos.x, y: pos.y, z: pos.z, color, size: p.giant ?? 1 });
  }

  private put(batch: THREE.InstancedMesh, x: number, y: number, z: number, w: number, h: number, color: number): void {
    if (batch.count >= batch.instanceMatrix.count || w <= .001 || h <= .001) return;
    this.matrix.compose(this.pos.set(x, y, z), this.rot, this.scale.set(w, h, w));
    batch.setMatrixAt(batch.count, this.matrix);
    if (batch !== this.flames && batch !== this.bolts) batch.setColorAt(batch.count, this.tint.setHex(color));
    batch.count++;
  }

  private cut(x: number, y: number, z: number, u: number, v: number, w: number, width: number, color: number, into = this.shards): void {
    const len = this.dir.set(u - x, v - y, w - z).length();
    if (len < .001) return;
    this.rot.setFromUnitVectors(UP, this.dir.divideScalar(len));
    this.put(into, (x + u) / 2, (y + v) / 2, (z + w) / 2, width, len * .61, color);
  }

  private ring(x: number, y: number, z: number, radius: number, color: number): void {
    this.rot.identity();
    this.put(this.rings, x, y, z, radius, Math.min(2, radius), color);
  }

  update(dt: number): void {
    this.shards.count = this.rings.count = this.flames.count = this.bolts.count = 0;
    this.freeze();
    for (const guard of this.guards) if (guard.object.visible) {
      guard.update(dt);
      // 자리를 옮겼거나 적이 없어 창을 던지지 않으면 물러난다
      const idle = (this.seen.get(guard) ?? 0) + dt;
      this.seen.set(guard, idle);
      if (idle > 2.5) guard.object.visible = false;
    }
    for (const t of this.trails) {
      this.ring(t.x, t.y, t.z, .94 * t.size, t.color);
      for (const s of [-1, 1]) this.cut(t.x + s, t.y - .4, t.z, t.x + s * 1.5, t.y + .4, t.z, .18, t.color);
    }
    this.trails.length = 0;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const l = this.live[i];
      const t = (l.age += dt) / duration[l.cue.kind];
      if (t >= 1) this.live.splice(i, 1);
      else this.draw(l.cue, t);
    }
    for (const b of [this.shards, this.rings, this.flames, this.bolts]) {
      b.visible = b.count > 0;
      if (!b.visible) continue;
      for (const attr of [b.instanceMatrix, b.instanceColor]) {
        if (!attr) continue;
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, b.count * attr.itemSize);
        attr.needsUpdate = true;
      }
    }
  }

  /** 얼어붙은 몬스터를 저마다 조금씩 다르게 돌아간 얼음덩이에 가둔다. */
  private freeze(): void {
    this.ice.clear();
    for (const m of this.iced?.() ?? []) {
      if (!m.alive || Math.hypot(m.wx - this.stage.focusX, m.wy - this.stage.focusY) > ICE_FAR) continue;
      const w = Math.max(1.5, m.radius * 2.7), h = m.height * 1.2 + .3;
      this.rot.setFromEuler(this.turn.set((m.id % 5 - 2) * .04, m.id * 1.7, 0, 'YXZ'));
      this.ice.add(this.matrix.compose(this.pos.set(m.wx, h * .48, -m.wy), this.rot, this.scale.set(w, h, w)), Math.min(1, (m.frozen ?? 0) * 3));
    }
    this.ice.commit();
  }
  private readonly turn = new THREE.Euler();

  /** 꺾이며 이어지는 벼락 한 줄기. 높은 데서 시작하면 내리꽂히는 기둥이다. */
  private fork(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, n: number, sway: number, wide: number, beat: number): void {
    const len = Math.max(.01, Math.hypot(x1 - x0, z1 - z0)), high = y0 > 5, sx = high ? 1 : -(z1 - z0) / len, sz = high ? .4 : (x1 - x0) / len;
    let a = x0, b = y0, c = z0;
    for (let j = 1; j <= n; j++) {
      const f = j / n, o = j === n ? 0 : (j % 2 ? 1 : -1) * sway * (.25 + 1.1 * Math.abs(Math.sin(beat * 5.1 + j * 2.9 + x1)));
      const u = lerp(x0, x1, f) + o * sx, v = lerp(y0, y1, f) + (high ? 0 : Math.abs(o) * .8), w = lerp(z0, z1, f) + o * sz;
      this.cut(a, b, c, u, v, w, wide, BOLT, this.bolts);
      a = u; b = v; c = w;
    }
  }

  private draw(e: RelicCue, t: number): void {
    const x = e.wx, z = -e.wy, r = e.radius, dx = (e.tx ?? x) - x, dz = -(e.ty ?? e.wy) - z;
    const k = 1 - t, ease = 1 - k * k, swell = Math.min(1, k * 3);
    switch (e.kind) {
      case 'cinder': {
        const h = 1 + 4 * t * k * Math.min(6, 1.6 + r * .32);
        const size = Math.min(1.6, .66 + r * .09);
        const trail = Math.max(0, t - .28);
        this.cut(x + dx * trail, h, z + dz * trail, x + dx * t, h, z + dz * t, size * .45, LAVA);
        this.cut(x + dx * trail, h + .18, z + dz * trail, x + dx * t, h + .18, z + dz * t, size * .2, GOLD);
        this.rot.identity();
        this.put(this.flames, x + dx * t, h, z + dz * t, size, size, WHITE);
        return;
      }
      case 'arc': {
        if (r < SWEEP_ARC) {
          // 천둥 망치: 하늘에서 내리꽂힌 노란 벼락이 옆으로 튄다
          const fade = Math.min(1, k * 2.2), beat = Math.floor(t * 7), tx = x + dx, tz = z + dz;
          this.fork(x, 1.2, z, tx, 1.2, tz, 5, .8, .42 * fade, beat);
          // 벼락 기둥은 서넛에 하나만: 줄지어 서면 울타리처럼 보인다
          if (Math.abs(Math.sin(tx * 12.9 - tz * 7.3)) < .5) this.fork(tx + 2.5, 15, tz - 1, tx, .3, tz, 9, 1.3, .42 * fade, beat);
          this.ring(tx, .16, tz, 1 + 2.2 * ease, BOLT);
          for (let j = 0; j < 6; j++) {
            const q = j * TAU / 6 + tx * 1.7 % TAU, g = .6 + 2.2 * ease, u = Math.cos(q), w = Math.sin(q);
            this.cut(tx + g * u, .5, tz + g * w, tx + (g + 1.1) * u, 1.6 * k + .4, tz + (g + 1.1) * w, .24 * fade, j % 2 ? AMBER : BOLT);
          }
          return;
        }
        let a = x, b = 1, c = z;
        for (let j = 1; j <= 7; j++) {
          const f = j / 7, offset = j === 7 ? 0 : (j % 2 ? 1 : -1) * (.3 + .14 * Math.sin(38 * t + j));
          const u = x + dx * f - offset * dz * .12, v = 1 + offset, w = z + dz * f + offset * dx * .12;
          this.cut(a, b, c, u, v, w, .17 * swell, j % 2 ? ICE : WHITE);
          this.cut(a, b - .11, c, u, v - .11, w, .13 * swell, BLUE);
          a = u; b = v; c = w;
        }
        return;
      }
      case 'split': case 'knight': {
        const royal = e.kind === 'knight';
        if (royal) {
          this.ring(x, .12, z, 1.25, GOLD);
          this.ring(x, 2.8, z, .51, GOLD);
          if (e.tx == null || t > .45) return;
        }
        const f = Math.min(1, t * (royal ? 3 : 1.6)), tail = Math.max(0, f - .65);
        const y = 1 + Math.sin(f * Math.PI) * (royal ? 1.5 : .65);
        this.cut(x + dx * tail, 1, z + dz * tail, x + dx * f, y, z + dz * f, .13 * k, royal ? GOLD : GREEN);
        this.cut(x + dx * f * .82, y, z + dz * f * .82, x + dx * f, y, z + dz * f, .29 * k, royal ? WHITE : LIME);
        return;
      }
      case 'flame': case 'eruption': {
        const blast = e.kind === 'eruption';
        const d = blast ? r * ease : r * .69;
        this.ring(x, .16, z, d, blast ? GOLD : LAVA);
        this.rot.identity();
        for (let j = 0; j < 7; j++) {
          const a = j * 2.4 + t * .65;
          const s = (blast ? 1.5 : .76) * (.75 + .22 * Math.sin(14 * t + j)) * swell;
          const gap = j ? d * (.44 + .13 * (j % 3)) : 0;
          this.put(this.flames, x + gap * Math.cos(a), s * .6, z + gap * Math.sin(a), s, s, WHITE);
        }
        for (let j = 0; j < 9; j++) {
          const u = Math.cos(j * 2.4), w = Math.sin(j * 2.4);
          const h = (blast ? 6 : 2.5) * ease * (.4 + (j % 4) * .21);
          this.cut(x + d * u, h, z + d * w, x + (d + .23) * u, h + .58, z + (d + .23) * w, .11 * swell, j % 2 ? GOLD : LAVA);
        }
        return;
      }
      case 'breath': {
        const q = Math.atan2(dz, dx);
        this.rot.identity();
        for (let j = 0; j < 9; j++) {
          const a = q + (j % 3 - 1) * .33, range = r * (.18 + .23 * Math.floor(j / 3) + t * .42);
          const size = (.45 + range * .074) * swell;
          this.put(this.flames, x + range * Math.cos(a), size, z + range * Math.sin(a), size, size, WHITE);
        }
        for (let j = 0; j < 15; j++) {
          const a = q + (j % 5 - 2) * .22 + .03 * Math.sin(t * 14 + j);
          const u = Math.cos(a), w = Math.sin(a), d = r * (.6 + ease * .4) * (1 - .15 * (j % 3));
          this.cut(x + u * d * t, .6, z + w * d * t, x + u * d, 1 + (j % 3) * k, z + w * d, (.26 + (j % 2) * .25) * k, [LAVA, GOLD, 0xff8124][j % 3]);
        }
        for (const s of [-1, 1]) {
          const u = Math.sin(q) * s, w = -Math.cos(q) * s;
          this.cut(x + u, 1, z + w, x + 2 * u - dx * .15, 3.8 * k + 1, z + 2 * w - dz * .15, .56 * k, INK);
          this.cut(x + u, 1.5, z + w, x + u + dx * .16, 1.4, z + w + dz * .16, .3 * k, GOLD);
        }
        return;
      }
      case 'pull':
        // 심연의 마도서: 가운데로 감겨 들며 솟는 보라 소용돌이
        this.ring(x, .14, z, r * (.25 + .75 * k), ABYSS);
        this.ring(x, .5, z, r * .62 * k + .4, VIOLET);
        for (let j = 0; j < 5; j++) {
          for (let i = 0; i < 7; i++) {
            const a = t * 9 + j * TAU / 5 + i * .34, d = r * (.35 + .65 * k) * (1 - i / 8), d2 = d * .8;
            this.cut(x + d * Math.cos(a), .25 + i * i * .085, z + d * Math.sin(a), x + d2 * Math.cos(a + .4), .25 + (i + 1) ** 2 * .085, z + d2 * Math.sin(a + .4),
              (.62 - i * .05) * swell, i > 4 ? PINK : i % 2 ? VIOLET : ABYSS);
          }
        }
        return;
      case 'judgment': case 'element': {
        const holy = e.kind === 'judgment';
        this.ring(x, .18, z, r * ease, holy ? GOLD : ICE);
        for (let j = 0; j < 3; j++) {
          const a = j * TAU / 3 + t * 5, d = holy ? .36 : r * .5 * k;
          const u = x + d * Math.cos(a), w = z + d * Math.sin(a);
          this.cut(u, .1, w, u, 11 * k + 2, w, .24 * swell, holy ? [GOLD, WHITE, GOLD][j] : [ICE, LAVA, LIME][j]);
        }
        if (holy) {
          this.ring(x, 4 + t, z, 1.4 * swell, WHITE);
          this.cut(x - 2, 5, z, x + 2, 5, z, .29 * swell, GOLD);
          this.cut(x, 5, z - 2, x, 5, z + 2, .29 * swell, GOLD);
        }
        return;
      }
      case 'time':
        this.ring(x, 1.8 + t, z, r * swell, GOLD);
        this.cut(x, 1.8 + t, z, x + Math.cos(-t * TAU) * r, 1.8 + t, z + Math.sin(-t * TAU) * r, .18 * swell, WHITE);
        for (let j = 0; j < 12; j++) {
          const u = Math.cos(j * TAU / 12) * r, w = Math.sin(j * TAU / 12) * r;
          this.cut(x + u, 1.8 + t, z + w, x + u * .8, 1.8 + t, z + w * .8, .12 * swell, ICE);
        }
        return;
      case 'fuse':
        this.ring(x, .14, z, r * k, LAVA);
        this.ring(x, .2, z, r * .32 * ease, GOLD);
        return;
      case 'reset': {
        this.ring(x, .12, z, r * ease, GREEN);
        this.ring(x, 3 * ease, z, r * .58 * swell, GOLD);
        for (let j = 0; j < 8; j++) {
          const a = j * TAU / 8 + t, u = Math.cos(a), w = Math.sin(a);
          const h = 2 * ease + (j % 3) * .26;
          this.cut(x, .1, z, x + u * .68, h, z + w * .68, .16 * swell, GOLD);
          this.cut(x + u * .65, h, z + w * .65, x + u * 2, h + 1.15, z + w * 2, .12 * swell, GREEN);
          this.cut(x + u * 1.4, h + .55, z + w * 1.4, x + u * 2.7, h + 1.65, z + w * 2.7, .52 * swell, j % 2 ? GREEN : LIME);
        }
        return;
      }
      default: {
        const frost = e.kind === 'freeze';
        const quake = e.kind === 'quake';
        const color = quake ? GOLD : e.kind === 'echo' ? VIOLET : frost ? FROST : e.kind === 'giant' ? LIME : ICE;
        const size = frost ? r : r * ease;
        this.ring(x, .12, z, size, color);
        for (let j = 0; j < 12; j++) {
          const a = TAU * j / 12 + (frost ? 0 : t * 1.8);
          const u = Math.cos(a), v = Math.sin(a), d = size * (j % 2 ? .9 : .61);
          const y = frost ? .02 : quake ? .08 : .25;
          const h = frost ? (j % 3 ? 1.7 : 3) : quake ? .24 : 1.3;
          const reach = d * (frost ? 1.2 : quake ? 1.4 : .8);
          this.cut(x + u * d, y, z + v * d, x + u * reach, y + h * swell, z + v * reach, (frost ? .62 : .23) * swell,
            j % 3 ? color : quake ? INK : WHITE);
        }
      }
    }
  }
}
