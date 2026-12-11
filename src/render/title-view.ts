// 메인 화면의 3D 장면: 나무에 기대 조는 용사와 동료들. 가끔 자면서 큰 칼을 까딱하면 줄지어 오던 고블린이 마왕성 쪽으로 날아간다.
// 마당 북쪽에 차린다(자리는 sim 좌표: x 동, y 북). 끝나면 remove()로 통째로 걷어 낸다.
import * as THREE from 'three';
import { createActor, type Actor } from './assets';
import { buildGreatSword } from './hero-weapons';
import { merge, part, type Place } from './models';
import type { Stage } from './scene';
import { addOutline, toonMaterial } from './toon';
import { TitleLoop, type Toss } from '../title-loop';

/** 카메라 자리와 보는 곳(화면 좌표, 초점은 집). */
export const TITLE_EYE = new THREE.Vector3(3.6, 1.75, -5.2);
export const TITLE_LOOK = new THREE.Vector3(1.06, 1.8, -10.64);
const TREE = { x: -0.95, y: 8.95 };
const HILT = { x: 1.0, y: 9.15 };
/** 칼이 가리키는 방위와 크기. */
const SWORD_BEARING = 0.42, SWORD_SCALE = 2.5;
/** 고블린 줄: 맨 앞자리와 간격(m), 마릿수. */
const LINE = { x: 1.0, y: 13.0, gap: 3.1, n: 14 };

export class TitleView {
  private readonly root = new THREE.Group();
  private readonly actors: Actor[] = [];
  private readonly goblins: Actor[] = [];
  private readonly sword = new THREE.Group();
  private readonly wave: THREE.Mesh;
  private readonly loop = new TitleLoop(LINE.n, LINE.gap);
  private readonly tossed: Toss = { forward: 0, height: 0, spin: 0, size: 1 };
  private clock = 0;

  constructor(private readonly stage: Stage) {
    stage.origin.add(this.root);
    const tree = bigTree();
    this.root.add(tree);
    this.sleeper('sword', 0.35, 8.75, 0.85, 2.15, 0.55, 1.35, true);
    this.sleeper('archer', 0.05, 7.15, 0, 2.5);
    this.sleeper('mage', 0.5, 7.5, 0, 2.6);
    this.sleeper('priest', 1.75, 7.75, 0.12, 1.75, 0.08, 1, true);
    for (let i = 0; i < LINE.n; i++) {
      const g = createActor('goblin');
      g.play('walk');
      g.update(i * 0.37);
      this.goblins.push(g);
      this.root.add(g.object);
    }
    const blade = new THREE.Group();
    buildGreatSword(blade);
    blade.scale.setScalar(SWORD_SCALE);
    // 칼끝(+y)이 앞(-z), 날(+z)이 위로
    blade.rotation.set(-Math.PI / 2, 0, 0);
    blade.position.y = 0.34;
    this.sword.add(blade);
    this.sword.rotation.order = 'YXZ';
    stage.place(this.sword, HILT.x, HILT.y, 0, SWORD_BEARING);
    this.root.add(this.sword);
    this.wave = crescent();
    this.root.add(this.wave);
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh && o !== this.wave) o.castShadow = o.receiveShadow = true; });
    tree.traverse((o) => { o.castShadow = false; });      // 잎 그늘에 밑동이 까매지지 않게
    this.update(0);
  }

  /** 자는 용사 하나. back: 나무나 짐에 기대 일으킨 정도(라디안), bearing: 발치가 향하는 방위. */
  private sleeper(kind: string, x: number, y: number, back: number, bearing: number, lift = 0, size = 1, flat = false): void {
    const a = createActor(kind), seat = new THREE.Group(), tilt = new THREE.Group();
    tilt.rotation.x = back;
    tilt.position.y = lift;
    tilt.add(a.object);
    seat.add(tilt);
    seat.scale.setScalar(size);
    this.stage.place(seat, x, y, 0, bearing + Math.PI);     // 배우는 +z가 앞
    // flat: 몸을 펴고 등을 기댄다. 아니면 저마다의 쉬는 자세
    if (flat) (a as Actor & { setBed?: (on: boolean) => void }).setBed?.(true);
    a.play(flat ? 'idle' : 'rest');
    a.update(2);
    for (const n of ['heldWeapon']) { const w = a.object.getObjectByName(n); if (w) w.visible = false; }
    this.actors.push(a);
    this.root.add(seat);
  }

  /** 시작: 지금 바로 휘두른다. */
  swing(): void { this.loop.swing(); }

  update(dt: number): void {
    this.clock += dt;
    this.loop.update(dt);
    this.actors.forEach((a, i) => {
      a.update(dt);
      a.object.scale.set(1, 1, 1 + 0.02 * Math.sin(this.clock * 2.2 + i * 1.3));     // 새근새근
    });
    this.sword.rotation.x = this.loop.lift;
    const w = this.loop.waveAt;
    this.wave.visible = w !== null;
    if (w !== null) {
      this.stage.place(this.wave, LINE.x, LINE.y + w, 0);
      this.wave.scale.setScalar(1 + Math.min(1.2, w * 0.03));
    }
    this.goblins.forEach((g, i) => {
      const t = this.loop.goblin(i, this.tossed);
      this.stage.place(g.object, LINE.x + (t.height > 0 ? Math.sin(i * 2.7) * t.forward * 0.05 : Math.sin(i * 5.1) * 0.12), LINE.y + t.forward, t.height, 0);
      g.object.rotation.x = -t.spin;
      g.object.rotation.z = t.height > 0 ? Math.sin(i * 1.9) * t.spin * 0.3 : 0;
      g.object.visible = t.size > 0.01;
      g.object.scale.setScalar(Math.max(0.01, t.size));
      g.update(t.height > 0 ? dt * 3 : dt);
    });
  }

  remove(): void { this.stage.origin.remove(this.root); }
}

/** 기대어 잘 만큼 큰 나무: 굵은 밑동과 뿌리, 구름 같은 잎. */
function bigTree(): THREE.Group {
  const g = new THREE.Group();
  const bark = 0x9a5f38, dark = 0x7a4828;
  const trunk: THREE.BufferGeometry[] = [
    part(new THREE.CylinderGeometry(0.62, 0.95, 3.4, 10), bark, { y: 1.7, rz: 0.05 }),
    part(new THREE.CylinderGeometry(0.28, 0.46, 1.8, 8), bark, { x: 0.7, y: 3.3, rz: -0.75 }),
    part(new THREE.CylinderGeometry(0.28, 0.46, 1.8, 8), bark, { x: -0.7, y: 3.3, rz: 0.7 }),
    part(new THREE.SphereGeometry(0.2, 8, 6), dark, { x: 0.35, y: 2.1, z: 0.62, sz: 0.4, sy: 1.3 }),
  ];
  for (const [a, len] of [[0.2, 1.5], [1.1, 1.2], [2.4, 1.1], [3.6, 1.2], [5.0, 1.4], [5.8, 1.3]]) {
    trunk.push(part(new THREE.ConeGeometry(0.36, len, 7), bark, { x: Math.cos(a) * 0.9, y: 0.2, z: -Math.sin(a) * 0.9, rz: -Math.PI / 2 + 0.28, ry: 0 } as Place).clone());
  }
  const wood = new THREE.Mesh(merge(trunk), toonMaterial(0xffffff, { vertexColors: true }));
  addOutline(wood, 0.05);
  const blob = (r: number, c: number, x: number, y: number, z: number): THREE.BufferGeometry => part(new THREE.SphereGeometry(r, 14, 10), c, { x, y, z, sy: 0.78 });
  for (const b of [blob(2.0, 0x6cc24a, 0.3, 4.9, 0.1), blob(1.5, 0x5fb84a, 1.9, 4.4, 0.4), blob(1.5, 0x5fb84a, -1.6, 4.3, 0.2), blob(1.35, 0x78cc52, 0.7, 4.1, 1.2)]) {
    const m = new THREE.Mesh(merge([b]), toonMaterial(0xffffff, { vertexColors: true }));
    addOutline(m, 0.07);
    g.add(m);
  }
  g.add(wood);
  g.position.set(TREE.x, 0, -TREE.y);
  return g;
}

/** 땅을 훑고 가는 하늘빛 반달. */
function crescent(): THREE.Mesh {
  const s = new THREE.Shape();
  s.absarc(0, 0, 1.9, 0.12, Math.PI - 0.12, false);
  s.absarc(0, -0.75, 1.95, Math.PI - 0.5, 0.5, true);
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s, 20), new THREE.MeshBasicMaterial({ color: 0x9fe6ff, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false }));
  m.visible = false;
  return m;
}
