// 마당: 한가운데 집, 둘레 둥근 울타리와 정북 문, 문에서 울타리 문까지 오솔길, 사방에 흩어진 소품.
// 집이 카메라와 초점(용사) 사이를 가리면 반투명해진다.
import * as THREE from 'three';
import type { GameData } from '../sim/types';
import { garden, house, type PropKind, type PropModel } from './models';
import type { Stage } from './scene';
import { addOutline, toonMaterial } from './toon';
import { barrels, bench, clothesline, hammock, mailbox, path, ringFence, well, woodpile, yardGate } from './yard-models';

const DEG = Math.PI / 180;
const HOUSE_SCALE = 0.9;
const GATE_WIDTH = 3.6;
const HOUSE_FADE_RADIUS = 5.6;     // 시선이 집 중심에서 이 거리 안을 지나면 가린다고 본다
const HOUSE_FADE_HEIGHT = 9;       // 카메라가 이보다 높으면 지붕 너머로 보인다
const HOUSE_FADE_ALPHA = 0.28;
const FADE_RATE = 8;
// 집 몸체(지붕 처마 포함)의 반폭(m, sim 동·북). 카메라가 이 안에 들어가면(차지 숄더뷰가 집 쪽으로 물러날 때) 집을 숨긴다.
const HOUSE_HALF_EAST = 4.7;
const HOUSE_HALF_NORTH = 3.8;

interface Fadable { mat: THREE.Material; outlines: THREE.Object3D[]; }

export class Yard {
  private readonly fadables: Fadable[] = [];
  private alpha = 1;
  private readonly house: THREE.Object3D;

  constructor(stage: Stage, data: GameData, models: Record<PropKind, PropModel>) {
    const R = data.balance.yardRadius;
    const add = (obj: THREE.Object3D, r: number, bearingDeg: number, faceDeg = bearingDeg): void => {
      const b = bearingDeg * DEG;
      stage.place(obj, r * Math.sin(b), r * Math.cos(b), 0, faceDeg * DEG);
      stage.origin.add(obj);
    };

    // 집: 문이 정북(울타리 문 쪽)을 본다
    const h = house();
    h.scale.setScalar(HOUSE_SCALE);
    stage.place(h, 0, 0, 0);
    h.rotation.y = Math.PI / 2;           // 모델의 문(+x)을 북(-z)으로
    stage.origin.add(h);
    this.house = h;
    h.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.name === 'outline') return;
      const outlines = o.children.filter((c) => c.name === 'outline');
      this.fadables.push({ mat: o.material as THREE.Material, outlines });
    });

    // 울타리와 문
    const gapHalf = (GATE_WIDTH / 2) / R;
    stage.origin.add(ringFence(R, gapHalf));
    add(yardGate(GATE_WIDTH), R, 0);
    // 집 문(북쪽 벽 서쪽)에서 울타리 문까지 오솔길
    stage.origin.add(path([[-2.16, 3.6], [-1.9, 6.5], [-0.9, 10], [0, R], [0, R + 2]], 0.75, 0xc89a62));

    // 소품: 어느 쪽에 서도 무언가 보이게 사방에
    const g = garden();
    g.scale.setScalar(0.85);
    add(g, 9.3, 135);
    add(clothesline(4.2), 10.6, 212, 212);
    add(woodpile(), 11.0, 248, 248 + 180);
    add(hammock(), 10.4, 316, 316);
    add(well(), 11.2, 166);
    add(bench(), 9.6, 36, 36);
    add(barrels(), 6.3, 64);
    const mb = mailbox();
    stage.place(mb, 2.1, R - 1.0, 0, Math.PI);
    stage.origin.add(mb);

    const tree = (kind: PropKind, r: number, deg: number, s: number): void => {
      const m = new THREE.Mesh(models[kind].geometry, toonMaterial(0xffffff, { vertexColors: true }));
      if (models[kind].outline > 0) addOutline(m, models[kind].outline);
      m.scale.setScalar(s);
      add(m, r, deg, deg * 7);
    };
    tree('roundTree', 11.6, 50, 1.25);
    tree('roundTree', 12.4, 326, 1.15);
    tree('roundTree', 12.4, 226, 1.0);
    for (const [r, deg] of [[12.8, 25], [12.9, 68], [12.8, 112], [12.6, 200], [12.9, 292], [12.7, 338]]) tree('bush', r, deg, 0.8);
    for (const [r, deg] of [[5.2, 140], [5.3, 170], [5.2, 200], [5.4, 225], [6.2, 300], [6.0, 92]]) tree('flowers', r, deg, 1.0);
  }

  /**
   * 카메라(sim 좌표 camX, camY, 높이 camH)와 초점(fx, fy) 사이를 집이 가리면 반투명하게.
   * 카메라가 집 몸체 안에 들어가면 집을 아예 숨긴다(안에서 보이는 반투명 벽이 용사를 가리지 않게).
   */
  update(camX: number, camY: number, camH: number, fx: number, fy: number, dt: number): void {
    this.house.visible = !(camH < HOUSE_FADE_HEIGHT && Math.abs(camX) < HOUSE_HALF_EAST && Math.abs(camY) < HOUSE_HALF_NORTH);
    const target = camH < HOUSE_FADE_HEIGHT && segmentNearOrigin(camX, camY, fx, fy) < HOUSE_FADE_RADIUS ? HOUSE_FADE_ALPHA : 1;
    this.alpha += (target - this.alpha) * (1 - Math.exp(-FADE_RATE * dt));
    if (Math.abs(this.alpha - target) < 0.005) this.alpha = target;
    const faded = this.alpha < 0.999;
    for (const f of this.fadables) {
      f.mat.transparent = faded;
      f.mat.opacity = this.alpha;
      for (const o of f.outlines) o.visible = this.alpha > 0.9;
    }
  }
}

/** 선분 (ax, ay)–(bx, by)에서 원점까지 가장 가까운 거리. */
function segmentNearOrigin(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / l2)) : 0;
  return Math.hypot(ax + dx * t, ay + dy * t);
}
