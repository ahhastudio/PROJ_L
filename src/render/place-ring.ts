// 습격 배치 중 끌고 있는 영웅·물건의 발밑 원과 사거리 원. 놓을 수 있으면 밝은 초록, 없으면 붉은색.
import * as THREE from 'three';
import type { ArcherSegment } from '../sim/raid';
import type { Stage } from './scene';

/**
 * 땅에 그리는 조준 모양. 방위는 +y가 0, 시계 방향.
 * keyhole: 가까운 원(near) + 바라보는 쪽 부채꼴(±half, range까지). cone: 부채꼴만. bar: 가로놓인 막대(along 방위로 length).
 */
export type Arc =
  | { key: string; kind: 'laser'; path: readonly ArcherSegment[]; color: number }
  | { key: string; kind: 'keyhole'; x: number; y: number; facing: number; near: number; half: number; range: number; color: number }
  | { key: string; kind: 'cone'; x: number; y: number; facing: number; half: number; range: number; color: number }
  | { key: string; kind: 'bar'; x: number; y: number; along: number; length: number; width: number; color: number };

/** 여러 조각을 한 메시로 */
function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const p of parts) { const n = p.index ? p.toNonIndexed() : p; pos.push(...n.getAttribute('position').array); if (n !== p) n.dispose(); p.dispose(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}
/** 방위 b로 r0..r1까지 뻗은 너비 w의 띠(눕히기 전: +y가 방위 0) */
function spoke(b: number, r0: number, r1: number, w: number): THREE.BufferGeometry {
  const ux = Math.sin(b), uy = Math.cos(b), nx = uy * w / 2, ny = -ux * w / 2;
  const q = [[ux * r0 - nx, uy * r0 - ny], [ux * r0 + nx, uy * r0 + ny], [ux * r1 + nx, uy * r1 + ny], [ux * r1 - nx, uy * r1 - ny]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap(i => [q[i][0], q[i][1], 0]), 3));
  return g;
}
// 두 겹으로 그려 잔디와 설원 양쪽에서 읽히게 한다. 원은 반사점, 꺾쇠는 진행 방향.
function laserGeometry(path: readonly ArcherSegment[], outline: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const pad = outline ? .36 : 0;
  for (const [i, { ox, oy, bearing, length }] of path.entries()) {
    const dx = Math.sin(bearing), dy = Math.cos(bearing);
    parts.push(spoke(bearing, 0, length, .52 + 2 * pad).translate(ox, oy, 0));
    if (i > 0) parts.push(new THREE.RingGeometry(1.12 - pad, 1.88 + pad, 24).translate(ox, oy, 0));
    for (let d = Math.min(15, length * .65); length > 7 && d < length - 2; d += 29) {
      for (const angle of [-.7, .7]) {
        parts.push(spoke(bearing + angle, -2.8 - pad, pad, .8 + 2 * pad).translate(ox + dx * d, oy + dy * d, 0));
      }
    }
  }
  return join(parts).rotateX(-Math.PI / 2);
}

/** 테두리 굵기(m) */
const EDGE = .45;
/**
 * 방위 0(+y)을 보는 모양을 눕혀 만든다(속과 테두리). 메시를 y축으로 -방위만큼 돌리면 그 방위를 본다.
 * 막대는 테두리 없이 속만.
 */
function arcGeometry(a: Arc): { fill: THREE.BufferGeometry; edge: THREE.BufferGeometry | null } {
  if (a.kind === 'laser') return { fill: laserGeometry(a.path, true), edge: laserGeometry(a.path, false) };
  if (a.kind === 'bar') return { fill: new THREE.PlaneGeometry(a.width, a.length).rotateX(-Math.PI / 2), edge: null };
  const start = Math.PI / 2 - a.half, sweep = a.half * 2, far = Math.max(a.kind === 'keyhole' ? a.near : 0, a.range);
  const rim = new THREE.RingGeometry(far - EDGE, far, 48, 1, start, sweep);
  if (a.kind === 'cone') return {
    fill: new THREE.CircleGeometry(far, 48, start, sweep).rotateX(-Math.PI / 2),
    edge: join([rim, spoke(a.half, 0, far, EDGE), spoke(-a.half, 0, far, EDGE)]).rotateX(-Math.PI / 2),
  };
  return {
    // 두 조각이 겹치지 않아 투명도가 고르다
    fill: join([new THREE.CircleGeometry(a.near, 48), new THREE.RingGeometry(a.near, far, 48, 1, start, sweep)]).rotateX(-Math.PI / 2),
    edge: join([
      rim, new THREE.RingGeometry(a.near - EDGE, a.near, 64, 1, Math.PI / 2 + a.half, Math.PI * 2 - sweep),
      spoke(a.half, a.near - EDGE, far, EDGE), spoke(-a.half, a.near - EDGE, far, EDGE),
    ]).rotateX(-Math.PI / 2),
  };
}
function arcShape(a: Arc): string {
  if (a.kind === 'laser') return 'laser ' + a.path.map(s => [s.ox, s.oy, s.bearing, s.length].join(',')).join(';');
  if (a.kind === 'bar') return `bar ${a.length} ${a.width}`;
  if (a.kind === 'cone') return `cone ${a.half} ${a.range}`;
  return `key ${a.near} ${a.half} ${a.range}`;
}

const HOVER = '\0hover';

export class PlaceRing {
  private readonly root = new THREE.Group();
  private readonly edge = new THREE.MeshBasicMaterial({ color: 0x8dff7a, transparent: true, opacity: .9, depthWrite: false, fog: false });
  private readonly fill = new THREE.MeshBasicMaterial({ color: 0x8dff7a, transparent: true, opacity: .06, depthWrite: false, fog: false });
  private readonly dot = new THREE.MeshBasicMaterial({ color: 0x8dff7a, transparent: true, opacity: .55, depthWrite: false, fog: false });

  constructor(stage: Stage) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(.97, 1, 96).rotateX(-Math.PI / 2), this.edge);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2), this.fill);
    const foot = new THREE.Mesh(new THREE.CircleGeometry(2.2, 32).rotateX(-Math.PI / 2), this.dot);
    const edge = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.9, 32).rotateX(-Math.PI / 2), this.edge);
    for (const m of [ring, disc, foot, edge]) m.renderOrder = 5;
    ring.name = 'range';
    disc.name = 'range';
    this.root.add(disc, ring, foot, edge);
    this.root.visible = false;
    stage.origin.add(this.root);
  }

  /** (x, y)를 가운데로 반지름 radius(m)의 원을 보인다. */
  show(x: number, y: number, radius: number, ok: boolean): void {
    this.root.visible = true;
    this.root.position.set(x, .12, -y);
    for (const c of this.root.children) if (c.name === 'range') c.scale.setScalar(radius);
    const color = ok ? 0x8dff7a : 0xff5a4e;
    this.edge.color.setHex(color);
    this.fill.color.setHex(color);
    this.dot.color.setHex(color);
  }

  private readonly arcs = new Map<string, { root: THREE.Group; fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; edge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; shape: string }>();
  private readonly arcRoot = new THREE.Group();
  private arcsOn = false;

  private arcMesh(key: string, a: Arc, fillOpacity: number, edgeOpacity: number, order: number): void {
    let e = this.arcs.get(key);
    const shape = arcShape(a);
    if (!e) {
      if (!this.arcsOn) { this.root.parent!.add(this.arcRoot); this.arcsOn = true; }
      const mat = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
      const root = new THREE.Group(), fill = new THREE.Mesh(new THREE.BufferGeometry(), mat()), edge = new THREE.Mesh(new THREE.BufferGeometry(), mat());
      root.add(fill, edge);
      this.arcRoot.add(root);
      this.arcs.set(key, e = { root, fill, edge, shape: '' });
    }
    if (e.shape !== shape) {
      const g = arcGeometry(a);
      e.fill.geometry.dispose(); e.edge.geometry.dispose();
      e.fill.geometry = g.fill;
      e.edge.geometry = g.edge ?? new THREE.BufferGeometry();
      e.edge.visible = !!g.edge;
      e.shape = shape;
    }
    e.root.visible = true;
    // 반사점이 나무나 성벽에 가려지지 않도록 배치 중에만 경로를 위에 그린다.
    const laser = a.kind === 'laser';
    e.fill.material.depthTest = e.edge.material.depthTest = !laser;
    if (laser) {
      e.root.position.set(0, .11, 0);
      e.root.rotation.y = 0;
      order = 7;
      fillOpacity = .85;
      edgeOpacity = 1;
    } else {
      e.root.position.set(a.x, .11, -a.y);
      e.root.rotation.y = -(a.kind === 'bar' ? a.along : a.facing);
    }
    e.fill.renderOrder = order; e.edge.renderOrder = order + 1;
    e.fill.material.color.setHex(laser ? 0x103932 : a.color); e.edge.material.color.setHex(a.color);
    e.fill.material.opacity = fillOpacity; e.edge.material.opacity = edgeOpacity;
  }

  /** 놓인 것들의 조준 모양을 땅에 깐다(목록에 없는 것은 걷는다). 속은 옅게, 테두리로 알아본다. */
  setArcs(arcs: readonly Arc[]): void {
    const seen = new Set<string>();
    for (const a of arcs) { seen.add(a.key); this.arcMesh(a.key, a, a.kind === 'bar' ? .3 : .05, .75, 3); }
    for (const [k, e] of this.arcs) if (k !== HOVER && !seen.has(k)) e.root.visible = false;
  }

  /** 끌고 있는 것의 조준 모양(놓을 수 없으면 붉게). null이면 걷는다. */
  preview(a: Arc | null, ok = true): void {
    if (a) this.arcMesh(HOVER, { ...a, color: ok ? a.color : 0xff5a4e }, a.kind === 'bar' ? .55 : .16, .95, 5);
    else { const e = this.arcs.get(HOVER); if (e) e.root.visible = false; }
  }

  /** 끌던 것의 원과 조준 모양을 걷는다(놓인 것들의 조준 모양은 그대로). */
  hide(): void { this.root.visible = false; this.preview(null); }

  /** 배치가 끝났다: 모두 걷는다. */
  clear(): void {
    this.hide();
    for (const e of this.arcs.values()) e.root.visible = false;
  }
}
