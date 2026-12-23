// 유물이 잠든 자리. 보이는 상자는 꿈방울(초승달 위 비눗방울), 숨은 상자는 봉인된 제단(발톱 기둥 넷과 푸른 봉인)이다.
// 안에는 그 상자의 진짜 유물 모델이 떠 있다. 맞으면 흔들리고, 열리면 터지며 유물이 솟는다.
import * as THREE from 'three';
import { relicFrom } from '../sim/relics';
import type { GameData, LandmarkDef } from '../sim/types';
import { ComicPop, flat, spikyStar } from './comic-pop';
import { Confetti } from './confetti';
import { cyl, ico, merge, part } from './models';
import { relicModel, type DisplayRelic } from './relic-models';
import { simToWorld, type Stage } from './scene';
import { addOutline, toonMaterial } from './toon';

type G = THREE.BufferGeometry;
const TAU = Math.PI * 2, DEG = Math.PI / 180;
const SCALE = 1;
/** 보이기 시작하는 거리(m). 숨은 제단은 가까이 가야 보인다. */
export const BUBBLE_RANGE = 1200, SHRINE_RANGE = 380;
/** 열린 뒤 사라지기 시작하는 때와 다 사라지는 때(초) */
const FADE_AT = 1.9, GONE_AT = 2.5;
const SEAL = 0x45d6ff, GOLD = 0xffc02e, STONE = 0x857f95;

const sph = (r: number) => new THREE.SphereGeometry(r, 18, 12);
const vivid = toonMaterial(0xffffff, { vertexColors: true });
/** 유물은 그늘에서도 색이 읽히게 조금 스스로 빛난다. */
const lit = toonMaterial(0xffffff, { vertexColors: true, emissive: 0x2a2320 });
const bright = new THREE.MeshBasicMaterial({ vertexColors: true });

function solid(geo: G, line: number, mat: THREE.Material = vivid): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  addOutline(mesh, line);
  return mesh;
}

/** 두께가 있는 다섯 뿔 별. */
function puffyStar(r: number): G {
  return new THREE.ExtrudeGeometry(spikyStar(5, .5, 0), { depth: .3, bevelEnabled: true, bevelSize: .08, bevelThickness: .08, bevelSegments: 1 })
    .translate(0, 0, -.15).scale(r, r, r);
}

function crescent(r: number, depth: number): G {
  const inner = r * .82, off = r * .46, pts: THREE.Vector2[] = [];
  const a = Math.acos((r * r + off * off - inner * inner) / (2 * r * off)), b = Math.atan2(r * Math.sin(a), r * Math.cos(a) - off);
  for (let i = 0; i <= 40; i++) { const t = a + (TAU - 2 * a) * i / 40; pts.push(new THREE.Vector2(r * Math.cos(t), r * Math.sin(t))); }
  for (let i = 0; i <= 40; i++) { const t = TAU - b - (TAU - 2 * b) * i / 40; pts.push(new THREE.Vector2(off + inner * Math.cos(t), inner * Math.sin(t))); }
  return new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth, bevelEnabled: true, bevelSize: .12, bevelThickness: .15, bevelSegments: 2 }).translate(0, 0, -depth / 2);
}

/** 색과 투명도를 꼭짓점에 담는다(한 번에 그리려고). */
function tint(geo: G, color: number, alpha: number | ((v: number) => number)): G {
  const g = geo.index ? geo.toNonIndexed() : geo, pos = g.getAttribute('position'), c = new THREE.Color(color), out = new Float32Array(pos.count * 4);
  g.deleteAttribute('uv');
  for (let i = 0; i < pos.count; i++) out.set([c.r, c.g, c.b, typeof alpha === 'number' ? alpha : alpha(pos.getY(i))], i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(out, 4));
  return g;
}
const clear = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });

const BUBBLE_R = 2.55, RELIC_Y = 5.3;

function cloudGeo(): G {
  return merge([
    ...([[-2.5, .8, .3, 1.15], [-1.1, .75, 1.2, 1.2], [.6, .7, 1.4, 1.15], [2.2, .8, .7, 1.25], [3.2, .55, -.2, .85], [-3.5, .5, -.1, .8], [0, 1, -.6, 1.5], [1.4, .9, -1, 1.2], [-1.5, .9, -1, 1.2]] as const)
      .map(([x, y, z, r]) => part(sph(r), 0xffffff, { x, y, z, sy: .82 })),
    part(crescent(3.5, .9), 0xffd45a, { y: 4.7, z: -.5, rz: Math.PI / 2 + .12 }),
  ]);
}

function bubbleGeo(): G {
  const R = BUBBLE_R, z = (g: G, d: number) => g.translate(0, 0, d);
  return merge([
    tint(new THREE.CircleGeometry(R, 48), 0x9fdcff, .2),
    tint(z(new THREE.RingGeometry(R * .8, R, 64), .01), 0xc59bff, .28),
    tint(z(new THREE.RingGeometry(R * .9, R, 64), .02), 0x7fe6ff, .45),
    tint(z(new THREE.RingGeometry(R, R + .12, 64), .03), 0x2a1d4a, 1),
    tint(z(new THREE.RingGeometry(R * .72, R * .82, 32, 1, 1.9, .85), .04), 0xffffff, .95),
    tint(new THREE.CircleGeometry(.15, 20).translate(-R * .76, R * .14, .04), 0xffffff, .95),
    tint(z(new THREE.RingGeometry(R * .78, R * .84, 32, 1, 5.1, .5), .04), 0xffffff, .7),
  ]);
}

function zGeo(): G {
  const s = new THREE.ShapeGeometry(new THREE.Shape(([[-.5, .5], [.5, .5], [.5, .26], [-.08, -.26], [.5, -.26], [.5, -.5], [-.5, -.5], [-.5, -.26], [.08, .26], [-.5, .26]] as const).map(([x, y]) => new THREE.Vector2(x, y))));
  return merge([tint(s.clone().scale(1.34, 1.34, 1), 0x22173d, 1), tint(s.clone().translate(0, 0, .03), 0xffffff, 1)]);
}

/** 제단의 바깥 기둥 하나(+x 쪽). 밑동을 축으로 벌어진다. */
function claw(): { stone: G; rune: G } {
  const stone: G[] = [], rune: G[] = [], up = new THREE.Vector3(0, 1, 0), N = 9;
  const at = (t: number) => new THREE.Vector3(1.5 * Math.sin(t * Math.PI * .8) - 2.6 * t * t, 7.4 * t, 0);
  const wide = (t: number) => .85 * (1 - t) ** .8 + .03;
  for (let k = 0; k < N; k++) {
    const p0 = at(k / N), p1 = at((k + 1) / N), d = p1.clone().sub(p0), mid = p0.clone().add(p1).multiplyScalar(.5);
    const g = cyl(wide((k + 1) / N), wide(k / N) * 1.04, d.length() * 1.05, 6)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.normalize())).translate(mid.x, mid.y, mid.z);
    const band = k % 3 === 2;
    stone.push(part(g, band ? 0xe0b04a : STONE));
    if (band || k > 6) continue;
    for (const side of [-1, 1]) {
      const n = new THREE.Vector3(-.2, 0, side).normalize(), w = wide(k / N) * .92;
      rune.push(part(new THREE.OctahedronGeometry(.25).scale(1, 1.5, .5)
        .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n))
        .translate(mid.x + n.x * w, mid.y, mid.z + n.z * w), 0xffffff));
    }
  }
  return { stone: merge(stone), rune: merge(rune) };
}

function daisGeo(): G {
  return merge([
    part(cyl(4.6, 5, .6, 8), 0x8f8a9c, { y: .3 }), part(cyl(3.6, 3.9, .6, 8), 0xaaa5b5, { y: .9 }), part(cyl(2.1, 2.5, .55, 8), 0xc6c1cd, { y: 1.45 }),
    ...Array.from({ length: 8 }, (_, i) => part(ico(.4), i % 2 ? 0x7c7788 : 0x6fa84a, { x: Math.cos(i * .8) * 4.9, y: .25, z: Math.sin(i * .8) * 4.9 })),
  ]);
}

interface Parts {
  root: THREE.Group;
  relic: THREE.Object3D;
  update(age: number, hit: number, open: number, camera: THREE.Camera): void;
}
/** 부모가 돌아가 있어도 카메라를 정면으로 본다. */
function faceCamera(o: THREE.Object3D, yaw: number, camera: THREE.Camera): void {
  o.quaternion.setFromAxisAngle(Y, -yaw).multiply(camera.quaternion);
}
const Y = new THREE.Vector3(0, 1, 0);
const easeOut = (t: number) => 1 - (1 - Math.min(1, t)) ** 3;

export class RelicShrines {
  private readonly spots: { def: LandmarkDef; wx: number; wy: number; relic: string; parts: Parts | null; hitAge: number; openAge: number; seed: number }[];
  private readonly shared;
  private readonly root = new THREE.Group();
  private readonly dreamPop = new ComicPop([0x2a1d4a, 0x8fe0ff, 0xd7b4ff, 0xfffbe6], [0xfff0a0, 0x8fe0ff], .75);
  private readonly sealPop = new ComicPop([0x3a1840, 0xff7a2e, 0xffd23f, 0xfffbe0], [0xffd23f, 0x8ff0ff], .75);
  private readonly paper: Confetti;
  private readonly done = new Set<string>();
  private readonly at = new THREE.Vector3();
  private time = 0;

  constructor(private readonly stage: Stage, data: GameData) {
    this.spots = data.landmarks.filter(l => l.kind === 'chest').map((def, i) => ({
      def, wx: def.r * Math.sin(def.bearingDeg * DEG), wy: def.r * Math.cos(def.bearingDeg * DEG),
      relic: relicFrom('landmark', def.id, data)?.id ?? 'gold_ring', parts: null, hitAge: 9, openAge: -1, seed: i * 1.7,
    }));
    const c = claw(), h = 9;
    this.shared = {
      cloud: cloudGeo(), bubble: bubbleGeo(), z: zGeo(), star: merge([part(puffyStar(1), 0xffe88a)]), dais: daisGeo(), claw: c,
      crystal: merge([part(new THREE.OctahedronGeometry(.36), 0x8fe9ff, { sy: 1.8 })]),
      rings: merge([[4.15, .62, .11], [3, 1.22, .11], [1.75, 1.76, .09]].map(([r, y, w]) => part(new THREE.TorusGeometry(r, w, 6, 48), 0xffffff, { y, rx: Math.PI / 2 }))),
      beam: tint(new THREE.CylinderGeometry(2, 1.7, h, 24, 6, true).translate(0, h / 2, 0), 0xffffff, y => .75 * (1 - y / h) ** 2),
      clear: clear(),
    };
    this.root.name = 'relic-shrines';
    this.root.add(this.dreamPop.root, this.sealPop.root);
    stage.origin.add(this.root);
    this.paper = new Confetti(this.root, 160);
    // 첫 화면에서 셰이더가 함께 준비되도록 가장 가까운 것을 종류마다 하나씩 미리 세운다
    for (const hidden of [false, true]) {
      const first = this.spots.filter(s => !!s.def.hidden === hidden).sort((a, b) => a.def.r - b.def.r)[0];
      if (first) this.build(first);
    }
  }

  /** 이미 연 상자는 세우지 않는다. */
  setDone(done: readonly string[]): void {
    this.done.clear();
    for (const id of done) this.done.add(id);
  }

  /** 새 게임: 열었던 것도 모두 다시 잠든다. */
  reset(): void {
    this.done.clear();
    for (const s of this.spots) { s.openAge = -1; s.hitAge = 9; }
    this.dreamPop.clear(); this.sealPop.clear(); this.paper.clear();
  }

  /** 맞았지만 아직 열리지 않았다. */
  hit(id: string): void {
    const s = this.spots.find(x => x.def.id === id);
    if (s && s.openAge < 0) s.hitAge = 0;
  }

  /** 열린다. 여러 번 불러도 한 번만 터진다. */
  open(id: string): void {
    const s = this.spots.find(x => x.def.id === id);
    if (!s || s.openAge >= 0 || this.done.has(id)) return;
    s.openAge = 0;
    simToWorld(s.wx, s.wy, this.at, (s.def.hidden ? 5.6 : RELIC_Y) * SCALE);
    (s.def.hidden ? this.sealPop : this.dreamPop).burst(this.at, s.def.hidden ? 5.5 : 4.6, this.stage.camera);
    if (!s.def.hidden) this.paper.burst(this.at.x, this.at.y, this.at.z, 110, 15, .4, .9, .5, 0, 2);
  }

  /** 지금 서 있는(보이는) 상자들. */
  get shown(): string[] { return this.spots.filter(s => s.parts?.root.visible).map(s => s.def.id); }

  /** shown이 거짓이면(습격) 모두 감춘다. */
  update(dt: number, shown: boolean): void {
    this.time += dt;
    const { camera, focusX, focusY } = this.stage;
    this.dreamPop.update(dt, camera); this.sealPop.update(dt, camera); this.paper.update(dt);
    for (const s of this.spots) {
      s.hitAge += dt;
      if (s.openAge >= 0) s.openAge += dt;
      const range = s.def.hidden ? SHRINE_RANGE : BUBBLE_RANGE, d = Math.hypot(s.wx - focusX, s.wy - focusY);
      const live = s.openAge >= 0 ? s.openAge < GONE_AT : !this.done.has(s.def.id);
      const on = shown && live && d < range;
      if (!on) { if (s.parts) s.parts.root.visible = false; continue; }
      const p = s.parts ?? this.build(s);
      p.root.visible = true;
      const fade = s.openAge > FADE_AT ? 1 - THREE.MathUtils.smoothstep(s.openAge, FADE_AT, GONE_AT) : 1;
      p.root.scale.setScalar(Math.max(.001, SCALE * fade * Math.min(1, (range - d) / (range * .15))));
      p.update(this.time + s.seed, s.hitAge, s.openAge, camera);
    }
  }

  private build(s: (typeof this.spots)[number]): Parts {
    const geo = relicModel(s.relic as DisplayRelic);
    geo.computeBoundingBox();
    const b = geo.boundingBox!, c = b.getCenter(new THREE.Vector3()), size = s.def.hidden ? 4.6 : 3.1;
    const k = size / Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
    geo.translate(-c.x, -c.y, -c.z).scale(k, k, k);
    const relic = solid(geo, .05, lit), yaw = -s.def.bearingDeg * DEG;
    const parts = s.def.hidden ? this.shrine(relic, yaw) : this.bubble(relic, yaw);
    this.stage.place(parts.root, s.wx, s.wy, 0, s.def.bearingDeg * DEG);
    parts.root.visible = false;
    this.root.add(parts.root);
    return s.parts = parts;
  }

  private bubble(relic: THREE.Mesh, yaw: number): Parts {
    const g = this.shared, root = new THREE.Group(), board = new THREE.Group();
    root.add(solid(g.cloud, .08), relic, board);
    const film = new THREE.Mesh(g.bubble, g.clear);
    film.position.z = 1.6; film.renderOrder = 9;
    board.position.y = RELIC_Y;
    board.add(film);
    const zs = [0, 1, 2].map(() => { const m = new THREE.Mesh(g.z, g.clear); m.renderOrder = 12; board.add(m); return m; });
    const stars = ([[-3.9, 7.1, .5], [3.9, 7.4, .62], [4.7, 4.9, .36], [-4.8, 4.6, .4]] as const).map(([x, y, r]) => {
      const m = solid(g.star, .05); m.position.set(x, y, -.3); m.scale.setScalar(r); root.add(m); return { m, x, y, r };
    });
    return {
      root, relic,
      update(t, hit, open, camera) {
        const o = open < 0 ? 0 : easeOut(open / .7), sway = Math.exp(-hit * 4) * Math.sin(hit * 26) * .16;
        faceCamera(board, yaw, camera);
        board.visible = open < 0;
        board.position.y = RELIC_Y + Math.sin(t * 1.3) * .12;
        film.scale.set(1 + Math.sin(t * 2.1) * .018 + sway, 1 - Math.sin(t * 2.1) * .018 - sway, 1);
        zs.forEach((m, i) => {
          const k = (t * .28 + i / 3) % 1;
          m.position.set(2.1 + k * 2.6 + Math.sin(k * 9) * .16, 1.7 + k * 2.6, 2);
          m.scale.setScalar(.35 + k * .85 - Math.max(0, k - .85) * 7 * .9);
        });
        relic.position.set(0, RELIC_Y + Math.sin(t * 1.3) * .12 + o * 2.4, o * 1.2);
        relic.rotation.set(0, Math.sin(t * .8) * .5 + o * TAU, .22 + sway);
        relic.scale.setScalar(1 + o * .7);
        stars.forEach(({ m, x, y, r }, i) => {
          m.position.set(x * (1 + o * .9), y + Math.sin(t * 1.7 + i * 2) * .2 + o * 1.5, -.3);
          m.rotation.set(0, Math.sin(t + i) * .5 + o * 9, Math.sin(t * .9 + i) * .25);
          m.scale.setScalar(r * (1 + Math.sin(t * 3 + i * 1.8) * .1));
        });
      },
    };
  }

  private shrine(relic: THREE.Mesh, yaw: number): Parts {
    const g = this.shared, root = new THREE.Group(), glow = bright.clone(), beamMat = g.clear.clone();
    const seal = new THREE.Color(SEAL), gold = new THREE.Color(GOLD), white = new THREE.Color(0xffffff);
    const beam = new THREE.Mesh(g.beam, beamMat);
    beam.position.y = 1.7; beam.renderOrder = 6;
    root.add(solid(g.dais, .08), new THREE.Mesh(g.rings, glow), beam, relic);
    const claws = Array.from({ length: 4 }, (_, i) => {
      const turn = new THREE.Group(), lean = new THREE.Group();
      turn.rotation.y = TAU / 8 + i * TAU / 4;
      lean.position.set(4.1, .5, 0);
      lean.add(solid(g.claw.stone, .08), new THREE.Mesh(g.claw.rune, glow));
      turn.add(lean); root.add(turn);
      return lean;
    });
    const crystals = Array.from({ length: 8 }, () => { const m = solid(g.crystal, .045); root.add(m); return m; });
    void yaw;
    return {
      root, relic,
      update(t, hit, open) {
        const o = open < 0 ? 0 : easeOut(open / .6), jolt = Math.exp(-hit * 5), shake = jolt * Math.sin(hit * 60) * .1;
        glow.color.copy(seal).lerp(gold, o).lerp(white, open < 0 ? jolt * .8 : 0);
        beamMat.color.copy(glow.color);
        beamMat.opacity = open < 0 ? .85 + Math.sin(t * 2) * .15 : 1.2 - open * .4;
        beam.scale.set(1 + o * .5 + shake, 1 + o * 3.4, 1 + o * .5 + shake);
        for (const c of claws) c.rotation.z = -o * .42 + shake * .2;
        crystals.forEach((m, i) => {
          const a = i / 8 * TAU + t * .55, out = 2.7 + o * 6;
          m.position.set(Math.cos(a) * out, 4.9 + Math.sin(a * 2 + t) * .45 + o * (2.5 - o * 2) * (1 + i % 3) + shake * 3, Math.sin(a) * out);
          m.rotation.set(o * 7 * (i % 2 ? 1 : -1), -a, .2 + o * 5);
          m.scale.setScalar(open < 0 ? 1 : Math.max(.001, 1 - Math.max(0, open - .5) * 1.2));
        });
        relic.position.y = 5.1 + Math.sin(t * 1.1) * .15 + o * 3;
        relic.rotation.set(0, t * .5 + o * TAU, .2 + shake);
        relic.scale.setScalar(1 + o * .5);
      },
    };
  }
}
