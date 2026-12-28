// 세계수 꼭대기를 도는 왕벌들. 어디로 나는지는 게임이 정하고(BeeSpot) 여기서는 그 자리에 몸짓을 입힌다.
// 맞은 벌은 입으로 바람이 새는 풍선처럼 빙글빙글 날아가, 하늘 끝에서 별 하나로 반짝이고 사라진다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { QUEEN, type BeeSpot } from '../sim/bees';
import { BeeModel, LENGTH, hazed, hullMaterial } from './bee-model';
import { ComicPop, flat, spikyStar } from './comic-pop';
import { simToWorld, type Stage } from './scene';
import { outlineGeometry, toonMaterial } from './toon';

const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** 맞은 순간부터 별이 꺼질 때까지(초) */
export const KNOCK_SECONDS = 2.6;
/** 찌그러진 채 버티는 시간과 하늘 끝의 점이 되는 때(초). 소리 beeHit의 '팅'이 별과 같은 때에 울린다. */
const SQUASH = .2, GONE = 2.1;
const TEASE_SECONDS = 1.2;
/** 몸길이(m) */
const spanOf = (id: number) => id === QUEEN ? 300 : 200;
const TINTS = [0xffffff, 0xfff1c0, 0xffc449] as const;
const PUFFS = 68, PUFF_LIFE = .68;
const TURN = Math.PI * 2;

interface Bee {
  model: BeeModel;
  /** 마지막으로 본 자리와 거기서 잰 빠르기(m, m/s) */
  at: THREE.Vector3; speed: THREE.Vector3;
  yaw: number; pitch: number; roll: number; fly: number;
  phase: number; tease: number; seen: boolean;
}

/** 바람이 샌 자국: 외곽선과 자리를 함께 쓰는 뭉게구름. 한꺼번에 수십 개가 뜨므로 blaze.ts의 연기보다 성기게 빚는다. */
function makePuffs(): THREE.InstancedMesh {
  const lump = (r: number, x: number, y: number, z: number) => new THREE.SphereGeometry(r, 9, 7).translate(x, y, z);
  const geo = mergeGeometries([lump(.74, 0, 0, 0), lump(.52, .5, .22, .2), lump(.48, -.48, .3, -.1), lump(.46, -.1, -.3, .5)]), skin = hazed(toonMaterial(0xffffff));
  const puffs = new THREE.InstancedMesh(geo, skin, PUFFS), line = new THREE.InstancedMesh(outlineGeometry(geo), hullMaterial(.07, .16), PUFFS), c = new THREE.Color();
  for (let i = 0; i < PUFFS; i++) puffs.setColorAt(i, c.setHex(TINTS[i % 3]));
  line.instanceMatrix = puffs.instanceMatrix;
  line.onBeforeRender = () => { line.count = puffs.count; };
  puffs.add(line);
  puffs.frustumCulled = line.frustumCulled = puffs.visible = false;
  return puffs;
}

/** 한 마리가 날아가는 동안의 모든 것. 자리는 시각만으로 정해져 연기도 지나온 길에 놓인다. */
class Knock {
  id = -1;
  t = Infinity;
  span = 1;
  readonly at = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly way = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly pop = new ComicPop([0x123c22, 0x2ee57a, 0xffe03a, 0xffffff], [0x2ee57a, 0xffe03a, 0xffffff], .55);
  private readonly puffs = makePuffs();
  private readonly star = new THREE.Group();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly c = new THREE.Color();
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(private readonly stage: Stage) {
    const shape = new THREE.ShapeGeometry(spikyStar(4, .17, 0));
    [[0xffc928, 1], [0xffffff, .72]].forEach(([color, size], i) => {
      const mesh = new THREE.Mesh(shape, flat(color));
      mesh.scale.setScalar(size); mesh.renderOrder = 24 + i;
      this.star.add(mesh);
    });
    for (const sign of [-1, 1]) {
      const echo = new THREE.Mesh(shape, flat(0xffed87));
      echo.position.set(sign * 1.26, sign * .68, 0);
      echo.renderOrder = 24;
      this.star.add(echo);
    }
    this.star.visible = false;
    stage.origin.add(this.pop.root, this.puffs, this.star);
  }

  get live(): boolean { return this.t < KNOCK_SECONDS; }

  start(id: number, at: THREE.Vector3, bearing: number): void {
    this.id = id; this.t = 0; this.span = spanOf(id);
    this.from.copy(at); this.at.copy(at);
    simToWorld(Math.sin(bearing), Math.cos(bearing), this.way);
    this.side.set(-this.way.z, 0, this.way.x);
    // 집 쪽 얼굴에서 터진다
    this.pop.burst(this.v.copy(at).addScaledVector(this.way, -.42 * this.span), this.span * .8, this.stage.camera);
  }

  /** 맞고 나서 t초의 자리 */
  path(t: number, out: THREE.Vector3): THREE.Vector3 {
    const u = clamp((t - SQUASH) / (GONE - SQUASH), 0, 1), S = this.span / 200;
    // 처음에는 툭 튕기고 고리를 그리다가 끝에서 하늘로 쭉 빨려 간다
    const kick = 1 - (1 - u) ** 6;
    const loop = TURN * Math.min(1, u / .66);
    const lift = 155 * kick + 1745 * u ** 3;
    return out.copy(this.from)
      .addScaledVector(this.way, 170 * kick + 1830 * u ** 3.2)
      .addScaledVector(this.side, S * (172 * Math.sin(loop) * (1 - smoothstep(u, .48, .66)) + 360 * u ** 2))
      .setY(this.from.y + lift + 117 * S * (1 - Math.cos(loop)));
  }

  /** 바람이 빠져 쪼그라든 정도. 끝에는 점이 된다. */
  private left(t: number): number {
    const u = clamp((t - SQUASH) / (GONE - SQUASH), 0, 1);
    return Math.max(.03, (1 - .97 * u ** 2.08));
  }

  update(dt: number, model: BeeModel | undefined): void {
    if (!this.live) return;
    const { way, at, v, w, q, e, m, s, stage } = this, t = this.t += dt;
    if (!this.live) { this.clear(); if (model) model.group.visible = false; return; }
    this.pop.update(dt, stage.camera);
    this.path(t, at);

    if (model) {
      const g = model.group, held = t < SQUASH, size = this.span / LENGTH * this.left(t);
      g.visible = t < GONE;
      g.position.copy(at);
      // 바람이 앞(입)으로 새니 뒤로 난다: 얼굴은 지나온 길을 보되, X가 된 눈이 보이게 카메라 쪽으로 튼다
      if (held) v.copy(way).negate();
      else {
        this.path(t - .02, v).sub(this.path(t + .02, w)).normalize();
        v.addScaledVector(w.copy(stage.camera.position).sub(stage.origin.position).sub(at).normalize(), 1.68).normalize();
      }
      if (held) g.position.addScaledVector(this.side, this.span * .026 * Math.sin(t * 54));
      const yaw = Math.atan2(v.x, v.z), pitch = -Math.asin(clamp(v.y, -1, 1)), flap = Math.sin(t * 47);
      g.rotation.set(pitch * .8, yaw, held ? 0 : .34 * Math.sin(9 * (t - SQUASH)) + TURN * (smoothstep(t, .43, 1.25) + .5 * smoothstep(t, 1.32, GONE)), 'YXZ');
      const flatten = held ? .45 * Math.sin(Math.PI * Math.min(1, t / SQUASH) ** .5) : 0;
      // 바람 빠지는 풍선처럼 몸이 푸르르 떤다
      const f = held ? 0 : .055 * flap;
      g.scale.set(size * (1 + flatten * .6 + f), size * (1 + flatten * .6 - f), size * (1 - flatten + (held ? 0 : .1)));
      model.pose({ fly: held ? .3 : .8, moon: 0, wag: 0, brace: 0, dazed: true, t });
    }

    // 살아 있는 연기만 앞에서부터 채운다. 색은 늘 같은 연기를 따라간다
    let n = 0;
    for (let i = 0; i < PUFFS; i++) {
      const born = SQUASH + (GONE - SQUASH - .12) * i / PUFFS, life = (t - born) / PUFF_LIFE;
      if (life <= 0 || life >= 1) continue;
      this.path(born, v).addScaledVector(way, Math.sin(i * 5.1) * this.span * .05).addScaledVector(this.side, Math.sin(i * 2.7) * this.span * .06);
      v.y += Math.sin(i * 3.9) * this.span * .05 - this.span * .12 * life;
      const size = this.span * (.032 + .068 * this.left(born)) * Math.sin(Math.PI * life ** .4) * (i % 3 === 2 ? .48 : .89 + .22 * Math.sin(i * 7.3));
      this.puffs.setColorAt(n, this.c.setHex(TINTS[i % 3]));
      this.puffs.setMatrixAt(n++, m.compose(v, q.setFromEuler(e.set(i, i * 2.3, i * .7)), s.setScalar(Math.max(.001, size))));
    }
    this.puffs.count = n;
    this.puffs.visible = n > 0;
    this.puffs.instanceColor!.needsUpdate = true;
    this.puffs.instanceMatrix.needsUpdate = true;

    // 별은 곁에서 보든 마당에서 보든 화면에서 같은 크기로 반짝인다
    const k = (t - GONE + .04) / (KNOCK_SECONDS - GONE);
    this.star.visible = k > 0 && k < 1;
    if (this.star.visible) {
      this.star.position.copy(at);
      const far = v.copy(at).add(stage.origin.position).distanceTo(stage.camera.position);
      this.star.quaternion.copy(stage.camera.quaternion);
      this.star.rotateZ(.64 * k);
      for (let i = 2; i < 4; i++) {
        const delay = (i - 1) * .12;
        this.star.children[i].scale.setScalar(.31 * Math.sin(Math.PI * clamp((k - delay) / .65, 0, 1)));
      }
      this.star.scale.setScalar(Math.max(.001, far * .13 * Math.sin(Math.PI * k ** .45)));
    }
  }

  clear(): void { this.t = Infinity; this.id = -1; this.pop.clear(); this.puffs.visible = this.star.visible = false; }
}

export class BeesView {
  private readonly bees = new Map<number, Bee>();
  private readonly knocks: Knock[];
  /** 맞아서 사라진 벌. 게임이 자리 목록에서 지울 때까지 다시 그리지 않는다. */
  private readonly downed = new Set<number>();
  private time = 0;
  private readonly v = new THREE.Vector3();

  constructor(private readonly stage: Stage) {
    // 날아가는 동안 다음 벌을 맞힐 수 있어 두 벌을 둔다
    this.knocks = [new Knock(stage), new Knock(stage)];
    for (const id of [0, 1, 2, QUEEN]) this.bee(id);
  }

  private bee(id: number): Bee {
    let b = this.bees.get(id);
    if (!b) {
      const model = new BeeModel(id === QUEEN);
      model.group.visible = false;
      this.stage.origin.add(model.group);
      this.bees.set(id, b = { model, at: new THREE.Vector3(), speed: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, fly: 0, phase: id * 3.7, tease: Infinity, seen: false });
    }
    return b;
  }

  get falling(): { at: THREE.Vector3; span: number; t: number } | null {
    const k = this.knocks.filter(k => k.live).sort((a, b) => a.t - b.t)[0];
    return k ? { at: k.at, span: k.span, t: k.t } : null;
  }

  /** 카메라는 맞힌 벌을 일정 시간차로 따라간다. 다른 벌이 뒤이어 맞아도 시선을 뺏지 않는다. */
  follow(id: number, target: THREE.Vector3): boolean {
    const k = this.knocks.find(k => k.live && k.id === id);
    if (!k) return false;
    k.path(k.t - .062, target);
    return true;
  }

  knock(id: number, bearing: number): void {
    const b = this.bees.get(id);
    if (!b?.seen || this.downed.has(id)) return;
    this.downed.add(id);
    b.tease = Infinity;
    // 둘 다 날고 있으면 먼저 맞은 쪽을 거둔다
    const k = this.knocks.find(k => !k.live) ?? this.knocks.reduce((a, b) => a.t > b.t ? a : b);
    if (k.live) { this.bees.get(k.id)!.model.group.visible = false; k.clear(); }
    k.start(id, b.at, bearing);
  }

  tease(id: number): void { const b = this.bees.get(id); if (b && !this.downed.has(id)) b.tease = 0; }

  update(dt: number, spots: readonly BeeSpot[], shown: boolean): void {
    this.time += dt;
    for (const [id, b] of this.bees) {
      const spot = shown && !this.downed.has(id) ? spots.find(s => s.id === id) : undefined;
      b.model.group.visible = !!spot;
      if (spot) this.fly(b, spot, dt); else if (!this.downed.has(id)) { b.seen = false; b.tease = Infinity; }
    }
    for (const k of this.knocks) {
      if (!shown) k.clear();
      else if (k.live) k.update(dt, this.bees.get(k.id)?.model);
    }
    for (const id of this.downed) if (!spots.some(s => s.id === id) && !this.knocks.some(k => k.id === id)) this.downed.delete(id);
  }

  private fly(b: Bee, spot: BeeSpot, dt: number): void {
    const { v } = this, g = b.model.group, t = this.time + spot.id * 3.7;
    simToWorld(spot.wx, spot.wy, v, spot.h);
    // 처음 나타났으면 집을 보고 떠 있는 채로 시작한다
    const home = Math.atan2(-spot.wx, spot.wy), fresh = !b.seen;
    if (fresh) { b.seen = true; b.at.copy(v); b.speed.set(0, 0, 0); b.yaw = home; b.pitch = b.roll = b.fly = 0; }
    if (dt > 0) b.speed.lerp(b.at.sub(v).multiplyScalar(-1 / dt), 1 - Math.exp(-14 * dt));
    b.at.copy(v);
    b.tease += dt;
    const teasing = b.tease < TEASE_SECONDS, moon = teasing ? smoothstep(b.tease, 0, .16) * (1 - smoothstep(b.tease, TEASE_SECONDS - .18, TEASE_SECONDS)) : 0;
    const flat = Math.hypot(b.speed.x, b.speed.z), going = spot.resting || teasing ? 0 : smoothstep(flat, 25, 140);
    // 놀릴 때는 돌아보는 얼굴도 보이게 비스듬히 등진다. 날 때는 가는 쪽을, 멈추면 집을 본다. 돌아서면서도 얼굴이 조금은 집 쪽으로 남는다
    const ahead = Math.atan2(b.speed.x, b.speed.z), want = teasing ? home + 2.15 : home + Math.atan2(Math.sin(ahead - home), Math.cos(ahead - home)) * .82 * going;
    const k = 1 - Math.exp(-(teasing ? 16 : 9) * dt), veer = Math.atan2(Math.sin(want - b.yaw), Math.cos(want - b.yaw));
    b.yaw += veer * k;
    b.fly += (going - b.fly) * k;
    b.pitch += (going * clamp(.12 - b.speed.y / 500 + flat / 1900, -.45, .5) - b.pitch) * k;
    b.roll += (going * clamp(-veer * .7, -.5, .5) - b.roll) * k;
    // 멈춘 벌은 맞는 자리에서 벗어나지 않게 조금만 까딱인다(10m 안)
    b.phase += dt * lerp(4.2, 9, b.fly);
    const bob = lerp(6, 16, b.fly) * Math.sin(b.phase), shake = spot.brace * 5 * Math.sin(t * 71);
    g.position.copy(v); g.position.y += bob * (1 - .5 * spot.brace);
    g.position.x += shake * Math.cos(home); g.position.z -= shake * Math.sin(home);
    g.rotation.set(b.pitch, b.yaw, b.roll + .05 * Math.sin(t * 2.9) * (1 - b.fly) + .12 * spot.brace * Math.sin(t * 83), 'YXZ');
    g.scale.setScalar(spanOf(spot.id) / LENGTH);
    b.model.pose({ fly: b.fly, moon, wag: teasing ? .42 * moon * Math.sin(b.tease * 21) : .05 * Math.sin(t * 5), brace: spot.brace, dazed: false, t });
  }
}
