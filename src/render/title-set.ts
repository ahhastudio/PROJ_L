// 풀백 중 렌즈 앞을 지나는 깃발과 불씨, 마지막 마당의 낮잠 자리. 타이틀을 떠날 때 모두 걷어낸다.
import * as THREE from 'three';
import { brushRandom } from './art-direction';
import { box, cone, cyl, limb, merge, part } from './models';
import { addOutline, toonMaterial } from './toon';
import { pennant } from './heraldry';
import { ARRIVE, LOUNGE, type TitleTrip } from './title-trip';
import type { PartyMember } from './actors';
import type { Stage } from './scene';

const { smoothstep, lerp } = THREE.MathUtils;
const TAU = Math.PI * 2;

function painted(parts: THREE.BufferGeometry[], line = .018): THREE.Mesh {
  const m = new THREE.Mesh(merge(parts), toonMaterial(0xffffff, { vertexColors: true }));
  m.castShadow = m.receiveShadow = true;
  addOutline(m, line);
  return m;
}

// 성문 밖에 한 쌍씩 세운 군기. 같은 문양이 작아지며 성까지의 거리를 보여 준다.
function standards(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  for (const y of [9740, 9640, 9540, 9440, 9340, 9240]) {
    for (const side of [-1, 1]) {
      const x = 14 * side;
      parts.push(part(cyl(.28, .42, 24), 0x402232, { x, y: 12, z: -y }),
        part(cone(.98, 3.3), 0xffb438, { x, y: 25, z: -y }),
        part(pennant(10, 6), 0xcf1637, { x: x + side * 5, y: 19.5, z: -y, ry: side < 0 ? Math.PI : 0 }),
        part(box(2.6, 2.6, .24), 0xffc351, { x: x + side * 3, y: 19.5, z: -y + 1.52, rz: .78 }),
        part(box(1.6, 1.6, .3), 0x391c3f, { x: x + side * 3, y: 19.5, z: -y + 1.63, rz: .78 }));
    }
  }
  return painted(parts, .06);
}

// 원근에 따라 길어지는 불티와 꽃가루. 카메라 뒤에서 들어와 소실점 쪽으로 멀어진다.
class Motes {
  readonly mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(), new THREE.MeshBasicMaterial({
    transparent: true, opacity: .8, depthWrite: false, fog: false,
  }), 180);
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly seeds;

  constructor() {
    const random = brushRandom(372);
    this.seeds = Array.from({ length: this.mesh.count }, () => ({
      x: (random() - .5) * 33, h: (random() - .5) * 19, z: random() * 44, size: .024 + random() * .068,
    }));
    this.mesh.frustumCulled = false;
  }

  update(trip: TitleTrip): void {
    const { time, speed, y } = trip, a = (time - ARRIVE) * TAU / 4;
    const hot = smoothstep(y, 7000, 8950), k = smoothstep(speed, 120, 3250);
    const d = this.dummy;
    for (const [i, seed] of this.seeds.entries()) {
      const depth = THREE.MathUtils.euclideanModulo(seed.z - y, 44);
      const size = seed.size * smoothstep(depth, 1, 7) * (1 - smoothstep(depth, 24, 44)) * (.78 + .22 * Math.cos(a * 2 + i));
      d.position.set(seed.x + .58 * Math.sin(a + i), seed.h + .54 * Math.sin(a * 2 + i * 4), -depth);
      d.rotation.set(0, 0, a + i);
      d.scale.set(size * .56, size * 1.5, size * (1 + 39 * k));
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
      this.mesh.setColorAt(i, this.color.setRGB(1, 1 - hot * (.35 + .45 * (i % 2)), .64 - hot * .62));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}

// 네 모서리를 둥글게 부풀린 베개와 등받이.
function pillow(color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, rz = 0) {
  const g = new THREE.SphereGeometry(1, 24, 16), p = g.getAttribute('position');
  const soft = (v: number) => Math.sign(v) * Math.abs(v) ** .69;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, soft(p.getX(i)), soft(p.getY(i)), soft(p.getZ(i)));
  return part(g, color, { x, y, z, sx, sy, sz, rx, rz });
}

function armchair(green: boolean): THREE.Mesh {
  const dark = green ? 0x1b786c : 0x644799, light = green ? 0x66cf9d : 0xc0a3ee;
  const parts = [
    pillow(dark, 0, .34, .08, 1.08, .34, 1.14),
    pillow(0xffdb88, 0, .49, .17, 1.06, .12, 1.11),
    pillow(light, 0, .57, .16, 1.04, .17, 1.1),
    pillow(light, 0, .75, .89, .70, .21, .36, -.13),
    pillow(dark, 0, 1.13, -.78, 1.06, 1.09, .43, -.36),
    pillow(light, 0, 1.42, -.72, .96, .78, .43, -.4),
    pillow(0xffedbb, 0, 1.87, -.84, .87, .40, .39, -.37),
  ];
  for (const side of [-1, 1]) {
    parts.push(pillow(dark, side * .87, .82, -.03, .29, .39, .83, .19),
      pillow(light, side * .85, 1, -.04, .29, .23, .81, .19));
  }
  return painted(parts, .012);
}

// 무릎에서 아래로 흘러내려 양옆이 해먹 안쪽에 닿는 누비이불. 축은 해먹과 공유한다.
function quilt(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, .064, 2, 20, 1, 24).toNonIndexed();
  const p = g.getAttribute('position');
  const band = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + .5, a = p.getZ(i) * 2.06;
    band[i] = u;
    const r = p.getY(i) + .04 * Math.sin(u * Math.PI * 4) ** 2;
    // 어깨 쪽 끝은 팔꿈치 아래로 접어 손이 밖에 놓이도록 한다.
    const tuck = .29 * u * u * smoothstep(a, -.48, .65);
    p.setXYZ(i, -1.2 + u * 1.13 + .09 * Math.cos(a) - .05 * Math.sin(2 * a) - tuck,
      -.56 + (.57 + .30 * u + .18 * Math.sin(u * Math.PI) + r) * Math.cos(a),
      (.68 + u * .1 + r - .16 * smoothstep(Math.abs(a), 1.6, 2.06)) * Math.sin(a));
  }
  const cloth = part(g, 0x39c4c0), c = cloth.getAttribute('color');
  const cream = new THREE.Color(0xffedb4), gold = new THREE.Color(0xffaf39), blue = new THREE.Color(0x308ba7);
  for (let i = 0; i < c.count; i += 3) {
    const u = (band[i] + band[i + 1] + band[i + 2]) / 3;
    const edge = Math.min(u, 1 - u);
    const color = edge < .1 ? cream : edge < .15 ? gold : edge < .2 ? blue : null;
    if (color) for (let j = 0; j < 3; j++) c.setXYZ(i + j, color.r, color.g, color.b);
  }
  return cloth;
}

// 밧줄의 양 끝을 회전축에 놓아 천과 사람이 함께 흔들려도 말뚝에서 떨어지지 않는다.
const PEG = 2.42, HANG = 2.29;
function hammock(): THREE.Group {
  const rack: THREE.BufferGeometry[] = [], fabric: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const x = side * PEG;
    rack.push(part(cyl(.115, .16, 2.58, 9), 0x9a502c, { x, y: 1.29 }),
      part(cyl(.14, .14, .07, 9), 0xffc44f, { x, y: 2.52 }),
      part(cyl(.102, .12, .045, 9), 0xf1b765, { x, y: 2.6 }));
    for (let i = -1; i <= 1; i++) {
      rack.push(part(cyl(.145, .145, .056, 10), 0xffdc92, { x, y: HANG + .061 * i }));
      fabric.push(limb([[x, 0, 0], [1.98 * side, -.39, .25 * i], [1.65 * side, -.55 + Math.abs(i) * .12, .56 * i]], () => .029, 0xfed998, 8, 6));
    }
  }
  // 연속된 U자 곡면에 줄무늬와 가장자리의 파이핑을 입힌다.
  const cloth = (s: number, v: number): [number, number, number] =>
    [1.68 * s, -1.17 + .61 * s * s + v * v * .165, v * (.83 - .24 * s * s)];
  const bands = [0xad2938, 0xff5b3d, 0xffe6a5, 0xffaf27, 0xffe6a5, 0xf34935, 0xd33937];
  bands.forEach((color, i) => {
    const g = new THREE.BoxGeometry(2, .048, 2, 26, 1, 2);
    const p = g.getAttribute('position');
    for (let j = 0; j < p.count; j++) {
      const [x, y, z] = cloth(p.getX(j), (2 * i + 1 + p.getZ(j)) / bands.length - 1);
      p.setXYZ(j, x, y + p.getY(j), z);
    }
    fabric.push(part(g, color));
  });
  for (const v of [-1, 1]) fabric.push(limb(Array.from({ length: 13 }, (_, i) => cloth(i / 6 - 1, v)), () => .045, 0xffdb7c));
  fabric.push(pillow(0xffedbe, .86, -.67, .025, .83, .31, .76, 0, .35), quilt());
  const root = new THREE.Group(), sling = painted(fabric, .014);
  sling.position.y = HANG;
  sling.name = 'sling';
  root.add(painted(rack), sling);
  return root;
}

// 렌즈 바로 앞에서 들어오는 데이지와 잎. 좌우 말뚝 밑을 잔디에 묻는다.
function wildflowers(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [], rand = brushRandom(913);
  for (const side of [-1, 1]) {
    for (let j = 0; j < 18; j++) {
      const x = side * (2.04 + 1.95 * rand()), z = rand() * 1.02 - .46;
      const h = .22 + rand() * (.52 + .24 * (Math.abs(x) - 2));
      const green = j % 2 ? 0x529841 : 0x28754a;
      for (const sign of [-1, 1]) {
        parts.push(part(new THREE.OctahedronGeometry(1), green, {
          x: x + sign * .15, y: h * .25, z, sx: .11, sy: h * .53, sz: .09, rz: -sign * .87,
        }));
      }
      if (j % 2) continue;
      parts.push(part(cyl(.014, .023, h, 5), green, { x, y: h / 2, z }));
      const color = [0xfffbe4, 0xff9661, 0xffdf4c, 0xfffbe4, 0xff85a0][j % 5]!;
      for (let i = 0; i < 6; i++) {
        const u = i * TAU / 6 + j;
        parts.push(part(new THREE.SphereGeometry(1, 6, 4), color, {
          x: x - Math.sin(u) * .09, y: h + Math.cos(u) * .075, z: z - Math.cos(u) * .055,
          sx: .053, sy: .092, sz: .034, rx: -.6, rz: u,
        }));
      }
      parts.push(part(new THREE.IcosahedronGeometry(.066), 0xffad1d, { x, y: h + .024, z: z + .035 }));
    }
  }
  return painted(parts, .008);
}

function napLetters(): THREE.Mesh[] {
  return [0, 1, 2].map(() => painted([
    part(box(.39, .107, .06), 0xfff9d8, { y: .17 }),
    part(box(.39, .107, .06), 0xfff9d8, { y: -.17 }),
    part(box(.11, .46, .06), 0xfff9d8, { rz: -.7 }),
  ], .024));
}

const east = new THREE.Vector3(1, 0, 0), south = new THREE.Vector3(0, 0, 1);
export class TitleSet {
  private readonly camp = new THREE.Group();
  private readonly flags = standards();
  private readonly motes = new Motes();
  private readonly bed = hammock();
  private readonly sling = this.bed.getObjectByName('sling')!;
  private readonly letters = napLetters();
  private readonly cast: { cls: PartyMember['cls']; body: THREE.Object3D; scale: THREE.Vector3 }[];

  constructor(stage: Stage, members: readonly PartyMember[]) {
    this.cast = members.filter(m => m.visible).map(m => ({ cls: m.cls, body: m.actor.object, scale: m.actor.object.scale.clone() }));
    const sword = LOUNGE.get('sword')!;
    stage.place(this.bed, sword.x, sword.y);
    this.bed.add(...this.letters, wildflowers());
    this.camp.add(this.bed);
    if (this.cast.some(m => m.cls === 'priest')) {
      const cot = painted([
        pillow(0xd96136, 0, .32, 0, 1.51, .32, .88),
        pillow(0xffc56d, 0, .5, 0, 1.48, .26, .86),
        pillow(0xfff1cd, .83, .8, 0, .62, .29, .79, 0, .21),
      ]);
      const spot = LOUNGE.get('priest')!;
      stage.place(cot, spot.x, spot.y);
      this.camp.add(cot);
    }
    for (const { cls } of this.cast) {
      if (cls !== 'archer' && cls !== 'mage') continue;
      const spot = LOUNGE.get(cls)!;
      const cushion = armchair(cls === 'archer');
      stage.place(cushion, spot.x, spot.y, 0, spot.facing + Math.PI);
      this.camp.add(cushion);
    }
    stage.origin.add(this.camp, this.flags);
    stage.camera.add(this.motes.mesh);
  }

  update(trip: TitleTrip): void {
    const a = (trip.time - ARRIVE) * TAU / 4, swing = .093 * Math.sin(a);
    const k = 1 - smoothstep(trip.gone, 0, .43);
    this.flags.visible = trip.y > 8000;
    this.motes.mesh.visible = k > 0;
    if (k) this.motes.update(trip);
    this.camp.visible = trip.y < 70 && k > 0;
    this.camp.position.y = -3 * (1 - k);
    this.sling.rotation.x = swing;
    // Party.place가 매 프레임 위치와 방위를 다시 잡으므로 눕힌 축만 원래대로 돌린 뒤 덧그린다.
    for (const { cls, body, scale } of this.cast) {
      body.rotation.x = body.rotation.z = 0;
      body.scale.copy(scale).multiplyScalar(lerp(1, cls === 'sword' ? 1.65 : 1.4, k));
      if (cls === 'sword') {
        body.position.x -= .46 * k;
        body.position.y += k * (1.64 + .018 * Math.cos(2 * a));
        body.position.z -= k * Math.sin(swing) * .65;
        body.rotateOnWorldAxis(south, .21 * k);
        body.rotateOnWorldAxis(east, (.34 + swing) * k);
      } else if (cls === 'priest') {
        body.position.y += (.75 + .017 * Math.sin(a)) * k;
        body.rotateOnWorldAxis(south, .12 * k);
        body.rotateOnWorldAxis(east, .18 * k);
      } else {
        const nod = Math.sin(a + (cls === 'mage' ? .5 : 3.4));
        body.position.y += (.535 + .012 * nod) * k;
        body.rotateX((-.33 + .018 * nod) * k);
        body.rotateZ((cls === 'mage' ? -.11 : .14) * k);
      }
    }
    this.letters.forEach((letter, index) => {
      const u = THREE.MathUtils.euclideanModulo(a / TAU * 2 + index / 3, 1);
      letter.position.set(1.05 + .86 * u + .065 * Math.sin(u * TAU), 2.81 + 1.32 * u, .22);
      letter.rotation.z = .23 * Math.sin(u * TAU);
      letter.scale.setScalar(.001 + (.34 + .52 * u) * smoothstep(u, 0, .17) * (1 - smoothstep(u, .78, 1)));
    });
  }

  dispose(): void {
    for (const { body, scale } of this.cast) {
      body.scale.copy(scale);
      body.rotation.x = body.rotation.z = 0;
    }
    for (const root of [this.camp, this.flags, this.motes.mesh]) {
      root.removeFromParent();
      root.traverse(o => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        if (o.name !== 'outline') o.material.dispose();
      });
    }
    this.motes.mesh.dispose();
  }
}
