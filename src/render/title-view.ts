// 메인 화면의 3D 장면: 해 뜰 녘의 들판에 놓인 커다란 침대. 용사가 하품하며 칼로 자명종을 내리치면 그 바람에 고블린 떼가 마왕성까지 나자빠진다.
// 게임 세계와 따로 차린다(떠다니는 원점 밖, 화면 좌표 그대로). 있는 동안 게임 세계는 감춘다. 메뉴는 협탁의 서랍에 얹힌다(글자는 ui/title.ts).
import * as THREE from 'three';
import { createActor, type Actor } from './assets';
import { buildGreatSword } from './hero-weapons';
import { mobBodies } from './horde-view';
import { castle, merge, part } from './models';
import type { Stage } from './scene';
import { addOutline, toonMaterial } from './toon';
import { TitleLoop } from '../title-loop';

const EYE = new THREE.Vector3(0.1, 2.9, 7.2);
const LOOK = new THREE.Vector3(0, 2.06, 0);
/** 이보다 좁은 화면에서는 모두 들어오게 물러난다. */
const FULL_ASPECT = 1.7;
/** 들판의 높이(침대 위가 0). */
const FIELD_Y = -1.1;
const CLOCK = new THREE.Vector3(0.55, 0.05, 2.3);
const STAND = new THREE.Vector3(-3.05, 0.02, 1.9);
export const DRAWERS = 4;
const DRAWER_W = 1.7, DRAWER_H = 0.5, DRAWER_GAP = 0.08, PULL = 0.32;
const GOBLINS = 650;

/** 화면 속 네모(px). */
export interface Plate { x: number; y: number; w: number; h: number; }

type Sleeper = Actor & { setBed?: (on: boolean) => void; setFace?: (face: 'yawn' | 'sleepy' | 'sleep' | null) => void };

export class TitleView {
  readonly eye = new THREE.Vector3();
  readonly look = LOOK;
  private readonly root = new THREE.Group();
  private readonly heroes: Sleeper[] = [];
  private readonly hero: Sleeper;
  private readonly hand: THREE.Object3D | null;
  private readonly sword = new THREE.Group();
  private readonly clock: Clock;
  private readonly drawers: { group: THREE.Group; front: THREE.MeshToonMaterial; out: number }[] = [];
  private readonly wave: THREE.Mesh;
  private readonly star: THREE.Mesh;
  private readonly mob: THREE.InstancedMesh | null;
  private readonly spots: { x: number; z: number; s: number; turn: number; dist: number }[] = [];
  private readonly loop = new TitleLoop();
  private readonly lights: { light: THREE.Light; pos: THREE.Vector3 }[] = [];
  private selected = -1;
  private time = 0;
  private readonly fall = { down: 0, hop: 0 };
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(private readonly stage: Stage) {
    stage.origin.visible = false;
    stage.scene.add(this.root);
    this.root.add(backdrop(), field(), mattress(), headboard());
    const far = castle();
    far.scale.setScalar(0.4);
    far.position.set(-52, FIELD_Y, -270);
    this.root.add(far);

    // 이불 속의 동료들
    (['archer', 'mage', 'priest'] as const).forEach((kind, i) => {
      const a = createActor(kind) as Sleeper, tilt = new THREE.Group();
      hideWeapon(a);
      a.setBed?.(true);
      a.play('idle');
      a.update(2);
      tilt.add(a.object);
      tilt.rotation.x = 0.62;
      tilt.scale.setScalar(1.45);
      tilt.position.set(-0.15 + i * 1.3, 1.0, -2.6);
      this.heroes.push(a);
      this.root.add(tilt);
    });
    const quilt = quiltOver();
    quilt.position.set(1.15, 0.12, -1.95);
    this.root.add(quilt);

    // 막 깬 용사
    this.hero = createActor('sword') as Sleeper;
    hideWeapon(this.hero);
    this.hero.play('sit');
    this.hero.update(1);
    this.hero.object.position.set(3.0, 0, 1.9);
    this.hero.object.rotation.y = -0.5;
    this.hero.object.scale.setScalar(2.05);
    this.root.add(this.hero.object);
    this.hand = this.hero.object.getObjectByName('hand_r') ?? null;
    const blade = new THREE.Group();
    buildGreatSword(blade);
    blade.scale.setScalar(2.1);
    // 칼끝(+y)이 화면 왼쪽(-x), 날(+z)이 위아래로
    blade.rotation.set(0, 0, Math.PI / 2);
    const face = new THREE.Group();
    face.add(blade);
    face.rotation.x = -1.4;       // 넓은 면이 보이게 눕힌다
    this.sword.add(face);
    this.root.add(this.sword);

    this.clock = new Clock();
    this.clock.group.position.copy(CLOCK);
    this.root.add(this.clock.group);
    this.star = star();
    this.star.position.copy(CLOCK).add(new THREE.Vector3(0, 0.5, 0.35));
    this.root.add(this.star);
    this.root.add(this.nightstand());

    this.wave = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 64, 1, Math.PI * 0.12, Math.PI * 0.76), new THREE.MeshBasicMaterial({ color: 0xb8f0ff, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
    this.wave.rotation.x = -Math.PI / 2;
    this.wave.position.set(CLOCK.x, FIELD_Y + 0.25, CLOCK.z);
    this.root.add(this.wave);

    this.mob = this.goblins();
    if (this.mob) this.root.add(this.mob);
    const flat = new Set<THREE.Object3D>([this.wave, this.star]);
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh && !flat.has(o) && !o.userData.noShadow) o.castShadow = o.receiveShadow = true; });
    stage.scene.traverse((o) => { if ((o as THREE.DirectionalLight).isDirectionalLight) this.lights.push({ light: o as THREE.Light, pos: o.position.clone() }); });
    for (const d of this.drawers) d.group.traverse((o) => { o.castShadow = false; });      // 빠져나온 서랍이 아래 글자를 가리지 않게
    for (const l of this.lights) l.light.position.set(-70, 120, 80);
    this.frame(stage.camera.aspect);
    this.update(0);
  }

  /** 고른 서랍이 빠져나온다(-1이면 없음). */
  select(i: number): void { this.selected = i; }

  /** 시작: 지금 바로 내리친다. */
  swing(): void { this.loop.swing(); }

  /** 화면 비율에 맞춘 카메라 자리. */
  private frame(aspect: number): void {
    this.eye.copy(EYE).sub(LOOK).multiplyScalar(Math.max(1, FULL_ASPECT / Math.max(0.3, aspect))).add(LOOK);
  }

  update(dt: number): void {
    this.time += dt;
    this.loop.update(dt);
    this.frame(this.stage.camera.aspect);
    this.heroes.forEach((a, i) => {
      a.update(dt);
      a.object.scale.set(1, 1, 1 + 0.02 * Math.sin(this.time * 2.2 + i * 1.3));       // 새근새근
    });
    this.hero.setFace?.(this.loop.ringing ? 'sleepy' : this.loop.crush > 0.5 ? 'yawn' : 'sleepy');
    this.hero.update(dt);
    // 칼자루는 손을 따라간다
    this.hero.object.updateWorldMatrix(true, true);
    if (this.hand) this.hand.getWorldPosition(this.sword.position);
    else this.sword.position.set(2.1, 0.9, 2.4);
    this.v.copy(CLOCK).setY(0.42).sub(this.sword.position);
    this.sword.rotation.set(0, Math.atan2(this.v.z, -this.v.x), 0);
    this.sword.rotateZ(Math.atan2(-this.v.y, Math.hypot(this.v.x, this.v.z)) - this.loop.lift);

    this.clock.update(this.loop.crush, this.loop.ringing, this.time);
    const b = this.loop.burst;
    this.star.visible = b > 0;
    this.star.scale.setScalar(0.5 + (1 - b) * 0.9);
    this.star.rotation.z = (1 - b) * 0.25;
    (this.star.material as THREE.MeshBasicMaterial).opacity = Math.min(1, b * 2);

    const w = this.loop.waveAt;
    this.wave.visible = w !== null && w > 3;
    if (w !== null) this.wave.scale.setScalar(Math.max(0.01, w));
    this.drawers.forEach((d, i) => {
      d.out += ((i === this.selected ? 1 : 0) - d.out) * (1 - Math.exp(-14 * dt));
      d.group.position.z = d.out * PULL;
      d.front.color.setHex(i === this.selected ? 0xffcf3f : 0xf3dfb6);
    });
    this.standGoblins();
  }

  /** 서랍 앞면이 화면의 어디에 있나(위에서부터). w·h는 화면 크기(px). */
  plates(w: number, h: number): Plate[] {
    const cam = this.stage.camera;
    return this.drawers.map(({ group }) => {
      group.updateWorldMatrix(true, false);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        this.v.set((sx * DRAWER_W) / 2, group.userData.y + (sy * DRAWER_H) / 2, 0.06).applyMatrix4(group.matrixWorld).project(cam);
        const px = ((this.v.x + 1) / 2) * w, py = ((1 - this.v.y) / 2) * h;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    });
  }

  remove(): void {
    this.stage.scene.remove(this.root);
    this.stage.origin.visible = true;
    for (const l of this.lights) l.light.position.copy(l.pos);
  }

  /** 서랍 넷짜리 협탁과 그 위의 초·책·찻잔. */
  private nightstand(): THREE.Group {
    const g = new THREE.Group(), H = DRAWERS * (DRAWER_H + DRAWER_GAP) + 0.2, W = DRAWER_W + 0.3;
    const wood = 0x9a5a34, dark = 0x7a4426;
    g.add(inked([
      part(new THREE.BoxGeometry(W, H, 1.2), dark, { y: H / 2, z: -0.62 }),
      part(new THREE.BoxGeometry(W + 0.2, 0.14, 1.45), wood, { y: H + 0.05, z: -0.58 }),
    ], 0.035));
    for (let i = 0; i < DRAWERS; i++) {
      const y = H - 0.14 - DRAWER_H / 2 - i * (DRAWER_H + DRAWER_GAP), d = new THREE.Group();
      const front = toonMaterial(0xf3dfb6), face = new THREE.Mesh(new THREE.BoxGeometry(DRAWER_W, DRAWER_H, 0.12), front);
      face.position.set(0, y, 0);
      addOutline(face, 0.022);
      const box = new THREE.Mesh(new THREE.BoxGeometry(DRAWER_W - 0.12, DRAWER_H - 0.1, 0.6), toonMaterial(0xc99a5e));
      box.position.set(0, y - 0.02, -0.34);
      d.add(face, box, inked([part(new THREE.SphereGeometry(0.06, 10, 8), 0xb8c0c8, { y: y - DRAWER_H * 0.36, z: 0.1 })], 0.014));
      d.userData.y = y;
      this.drawers.push({ group: d, front, out: 0 });
      g.add(d);
    }
    // 초
    g.add(inked([
      part(new THREE.CylinderGeometry(0.3, 0.34, 0.08, 12), 0xb8c0c8, { x: -0.6, y: H + 0.16, z: -0.5 }),
      part(new THREE.CylinderGeometry(0.14, 0.17, 0.5, 10), 0xfff6e0, { x: -0.6, y: H + 0.44, z: -0.5 }),
      part(new THREE.SphereGeometry(0.07, 8, 6), 0xfff6e0, { x: -0.47, y: H + 0.56, z: -0.4, sy: 2 }),
    ], 0.022));
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffb02e }));
    flame.scale.y = 1.8;
    flame.position.set(-0.6, H + 0.84, -0.5);
    addOutline(flame, 0.02);
    // 책과 찻잔
    g.add(flame, inked([
      part(new THREE.BoxGeometry(0.62, 0.13, 0.5), 0x8f4fa0, { x: 0.12, y: H + 0.19, z: -0.6, ry: 0.15 }),
      part(new THREE.BoxGeometry(0.55, 0.12, 0.46), 0x4a9a5a, { x: 0.1, y: H + 0.32, z: -0.6, ry: -0.2 }),
      part(new THREE.CylinderGeometry(0.16, 0.14, 0.28, 12), 0xfff0d8, { x: 0.72, y: H + 0.26, z: -0.35 }),
      part(new THREE.TorusGeometry(0.09, 0.03, 6, 12), 0xfff0d8, { x: 0.92, y: H + 0.26, z: -0.35 }),
    ], 0.022));
    g.position.copy(STAND);
    g.rotation.y = 0.16;
    return g;
  }

  /** 들판을 메운 고블린 떼(한 번에 그린다). 가까울수록 성기게. */
  private goblins(): THREE.InstancedMesh | null {
    const body = mobBodies('goblin', 1.3, 0.5);
    if (!body) return null;
    const rnd = (n: number): number => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
    for (let i = 0; i < GOBLINS; i++) {
      const k = (i + 0.5) / GOBLINS, z = -7 - 115 * k ** 1.35;
      const x = (rnd(i + 1) - 0.55) * (26 - z * 1.9);
      this.spots.push({ x, z, s: 1.25 + rnd(i + 900) * 0.3, turn: (rnd(i + 400) - 0.5) * 1.1, dist: Math.hypot(x - CLOCK.x, z - CLOCK.z) });
    }
    const m = new THREE.InstancedMesh(body.near, toonMaterial(0xffffff, { vertexColors: true }), GOBLINS);
    m.frustumCulled = false;
    return m;
  }

  private standGoblins(): void {
    if (!this.mob) return;
    this.spots.forEach((g, i) => {
      this.loop.fallen(g.dist, this.fall);
      const bob = this.fall.down < 0.01 ? Math.abs(Math.sin(this.time * 5 + i)) * 0.07 : 0;
      this.q.setFromEuler(this.e.set(-1.5 * this.fall.down - this.fall.hop * 2, g.turn, Math.sin(this.time * 5 + i) * 0.07 * (1 - this.fall.down), 'YXZ'));
      this.m4.compose(this.v.set(g.x, FIELD_Y + bob + this.fall.down * 0.25 + this.fall.hop * 1.6, g.z - this.fall.down * 0.8), this.q, this.s.setScalar(g.s));
      this.mob!.setMatrixAt(i, this.m4);
    });
    this.mob.instanceMatrix.needsUpdate = true;
  }
}

function hideWeapon(a: Actor): void {
  const w = a.object.getObjectByName('heldWeapon');
  // 쥔 무기는 배우가 매 프레임 다시 켜기도 하므로 크기로 없앤다
  if (w) w.scale.setScalar(1e-4);
}

/** 조각들을 한 덩어리로 묶고 먹선을 두른다. */
function inked(parts: THREE.BufferGeometry[], outline: number): THREE.Mesh {
  const m = new THREE.Mesh(merge(parts), toonMaterial(0xffffff, { vertexColors: true }));
  addOutline(m, outline);
  return m;
}

/** 종 둘 달린 자명종. 찌그러지면 납작해지고 종이 용수철째 튀어나온다. */
class Clock {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly bells: { pivot: THREE.Group; spring: THREE.Mesh; side: number }[] = [];

  constructor() {
    const R = 0.62, red = 0xe8493a;
    const disc = (r: number, d: number): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, d, 26).rotateX(Math.PI / 2);
    const ticks: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; ticks.push(part(new THREE.BoxGeometry(0.04, 0.1, 0.02), 0x1d1420, { x: Math.sin(a) * 0.43, y: Math.cos(a) * 0.43, z: 0.23, rz: -a })); }
    this.body.add(
      inked([part(disc(R, 0.4), red)], 0.03),
      inked([part(disc(R * 0.84, 0.05), 0xfff6e0, { z: 0.2 })], 0.012),
      new THREE.Mesh(merge([...ticks, part(new THREE.BoxGeometry(0.05, 0.36, 0.02), 0x1d1420, { x: -0.07, y: 0.13, z: 0.24, rz: 0.5 }), part(new THREE.BoxGeometry(0.06, 0.26, 0.02), 0x1d1420, { x: 0.1, y: 0.06, z: 0.24, rz: -1.1 })]), toonMaterial(0xffffff, { vertexColors: true })),
      inked([-1, 1].map((s) => part(new THREE.CylinderGeometry(0.06, 0.09, 0.3, 8), 0x8a8f98, { x: s * 0.38, y: -0.6, rz: s * 0.5 })), 0.022),
    );
    this.body.position.y = 0.68;
    this.group.add(this.body);
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      const bell = inked([part(new THREE.SphereGeometry(0.25, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xf2c14e)], 0.024);
      const coil = Array.from({ length: 60 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.63) * 0.07, -(i / 59), Math.sin(i * 0.63) * 0.07));
      const spring = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 80, 0.02, 5), toonMaterial(0x6b7078));
      pivot.add(bell, spring);
      this.group.add(pivot);
      this.bells.push({ pivot, spring, side });
    }
  }

  update(crush: number, ringing: boolean, t: number): void {
    const jolt = ringing ? Math.sin(t * 70) : 0;
    this.group.rotation.z = jolt * 0.07;
    this.group.position.y = CLOCK.y + (ringing ? Math.abs(Math.sin(t * 17)) * 0.12 : 0);
    this.body.scale.set(1 + crush * 0.35, 1 - crush * 0.58, 1);
    this.body.position.y = 0.68 * (1 - crush * 0.62);
    for (const { pivot, spring, side } of this.bells) {
      const bob = crush * Math.sin(t * 9 + side) * 0.08;
      pivot.position.set(side * (0.36 + crush * 0.5), 1.22 - crush * 0.05 + bob, 0);
      pivot.rotation.z = -side * (0.5 + crush * 0.35 + bob * 2);
      spring.visible = crush > 0.05;
      spring.scale.y = Math.max(0.05, crush * 0.72);
    }
  }
}

/** 뭉게뭉게 주름진 침대보. */
function mattress(): THREE.Mesh {
  const W = 26, D = 12, g = new THREE.PlaneGeometry(W, D, 90, 60).rotateX(-Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    // 먼 가장자리는 둥글게 떨어진다
    const edge = Math.max(0, (-z - D / 2 + 1.2) / 1.2);
    p.setY(i, Math.sin(x * 1.3 + z * 0.9) * 0.05 + Math.sin(z * 2.1 - x * 0.5) * 0.04 - 0.06 - edge * edge * 1.6);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, toonMaterial(0xffffff));
  (m.material as THREE.MeshToonMaterial).map = patches(['#fff1d8', '#f7c9b4', '#ffe3bd', '#f4b7a8'], 13, 6);
  m.position.set(1, 0, 1);
  return m;
}

/** 동료들을 덮은 붉은 체크 이불. */
function quiltOver(): THREE.Mesh {
  const W = 4.5, D = 3, g = new THREE.PlaneGeometry(W, D, 60, 30).rotateX(-Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const side = Math.max(0, 1 - Math.abs(x / (W / 2)) ** 6), foot = Math.max(0, 1 - Math.max(0, z / (D / 2)) ** 4);
    // 셋의 몸이 봉긋
    const bumps = 0.5 + 0.5 * Math.cos((x / 1.3) * Math.PI * 2);
    p.setY(i, side * Math.sqrt(foot) * (0.75 + 0.3 * bumps - z * 0.12) + Math.sin(x * 7 + z * 3) * 0.015);
  }
  g.computeVertexNormals();
  const mat = toonMaterial(0xffffff);
  mat.map = patches(['#e8584c', '#fff3dd'], 10, 7);
  mat.side = THREE.DoubleSide;
  const m = new THREE.Mesh(g, mat);
  addOutline(m, 0.03);
  return m;
}

function headboard(): THREE.Group {
  const g = new THREE.Group(), wood = 0xa5683c, dark = 0x83502c;
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) parts.push(part(new THREE.BoxGeometry(0.78, 2.1 + Math.sin((i / 8) * Math.PI) * 0.6, 0.24), i % 2 ? wood : 0xb07446, { x: -3 + i * 0.78, y: 1.0 }));
  for (const x of [-3.6, 3.75]) { parts.push(part(new THREE.CylinderGeometry(0.2, 0.22, 2.9, 10), dark, { x, y: 1.1 }), part(new THREE.SphereGeometry(0.32, 14, 10), wood, { x, y: 2.75 })); }
  g.add(inked(parts, 0.04));
  // 베개
  for (let i = 0; i < 3; i++) {
    const pillow = inked([part(new THREE.SphereGeometry(1, 18, 10).scale(0.72, 0.36, 0.3), 0xffffff)], 0.03);
    pillow.position.set(-1.65 + i * 1.3, 1.25, 0.42);
    pillow.rotation.x = -0.5;
    g.add(pillow);
  }
  g.position.set(1.5, 0, -3.9);
  return g;
}

function field(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1600, 420).rotateX(-Math.PI / 2), toonMaterial(0xd9a06e));
  m.position.set(0, FIELD_Y, -180);
  return m;
}

/** 해 뜨는 하늘: 먹선으로 그린 해와 햇살, 구름. */
function backdrop(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 1024;
  const g = c.getContext('2d')!;
  const horizon = 700, sunX = 828;
  const sky = g.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#b48ad0'); sky.addColorStop(0.4, '#f39ba6'); sky.addColorStop(0.75, '#ffb98a'); sky.addColorStop(1, '#ffdf9a');
  g.fillStyle = sky;
  g.fillRect(0, 0, 2048, 1024);
  g.fillStyle = 'rgba(255, 236, 150, 0.42)';
  for (let i = 0; i < 26; i++) {
    const a = Math.PI + (i / 26) * Math.PI + 0.06, w = 0.035 + (i % 3) * 0.008, r = 1500;
    g.beginPath();
    g.moveTo(sunX, horizon);
    g.lineTo(sunX + Math.cos(a - w) * r, horizon + Math.sin(a - w) * r);
    g.lineTo(sunX + Math.cos(a + w) * r, horizon + Math.sin(a + w) * r);
    g.fill();
  }
  g.lineWidth = 5; g.strokeStyle = '#2a1a22';
  g.fillStyle = '#ffe46a';
  g.beginPath(); g.arc(sunX, horizon - 12, 104, 0, Math.PI * 2); g.fill(); g.stroke();
  const cloud = (x: number, y: number, k: number): void => {
    const lobes = [[-95, -20, 30], [-45, -38, 48], [20, -46, 56], [78, -30, 42], [116, -16, 24]];
    const draw = (): void => { g.beginPath(); for (const [dx, dy, r] of lobes) { g.moveTo(x + (dx + r) * k, y + dy * k); g.arc(x + dx * k, y + dy * k, r * k, 0, Math.PI * 2); } g.rect(x - 110 * k, y - 24 * k, 235 * k, 26 * k); };
    // 테두리를 먼저 굵게 긋고 속을 덮어 겉선만 남긴다
    draw(); g.lineWidth = 10; g.stroke();
    draw(); g.fillStyle = '#ffe9d2'; g.fill();
  };
  for (const [x, y, k] of [[560, 560, 0.5], [1060, 600, 0.45], [1330, 420, 0.9], [420, 360, 0.8], [1560, 590, 0.7], [960, 300, 0.55]]) cloud(x, y, k);
  // 먼 산
  g.fillStyle = '#b97f98';
  g.beginPath(); g.moveTo(0, horizon + 4);
  for (let x = 0; x <= 2048; x += 32) g.lineTo(x, horizon - 22 - Math.abs(Math.sin(x * 0.011) * 24 + Math.sin(x * 0.029) * 14));
  g.lineTo(2048, horizon + 4); g.fill(); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const H = 520, m = new THREE.Mesh(new THREE.PlaneGeometry(H * 2, H), new THREE.MeshBasicMaterial({ map: t, fog: false, depthWrite: false }));
  m.userData.noShadow = true;
  m.renderOrder = -9;
  // 그림 속 지평선이 들판 끝에 온다. 해는 마왕성 뒤
  m.position.set(52, FIELD_Y + 2 + (horizon / 1024 - 0.5) * H, -340);
  return m;
}

function patches(colors: readonly string[], nx: number, ny: number): THREE.CanvasTexture {
  const c = document.createElement('canvas'), s = 64;
  c.width = nx * s; c.height = ny * s;
  const g = c.getContext('2d')!;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    g.fillStyle = colors[(i + j * (colors.length > 2 ? 3 : 1)) % colors.length];
    g.fillRect(i * s, j * s, s, s);
    g.strokeStyle = 'rgba(120, 60, 50, 0.35)';
    g.lineWidth = 2;
    g.setLineDash([7, 6]);
    g.strokeRect(i * s + 4, j * s + 4, s - 8, s - 8);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** 내리친 자리의 만화 번쩍임. */
function star(): THREE.Mesh {
  const s = new THREE.Shape(), n = 11;
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2, r = i % 2 ? 0.75 : 1.5 + (i % 4) * 0.12;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: 0xfff6c0, transparent: true, depthWrite: false, fog: false }));
}
