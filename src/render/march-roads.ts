// 마물이 밟아 잔디가 벗겨진 땅. 다니는 길 한가운데가 가장 많이 닳고, 옆 길까지 열리면 그 사이 들판도 풀 섬을 남기며 고루 닳는다.
import * as THREE from 'three';
import type { Road } from '../sim/yard-siege';
import { columnHalf, COLUMN_TO, NO_GAP } from '../sim/yard-visitors';
import { DETAILED } from './art-direction';
import { groundDetail } from './ground-detail';
import { toonMaterial } from './toon';
import { ROAD_LIFT } from './ground';
import { hash2, smoothstep } from './palettes';

/** 둘레를 나눈 수 */
const COLS = 360;

/** 두 길 사이 들판이 닳는 정도(길 한가운데가 1) */
const FIELD = .46;

export interface Trodden { bearing: number; end: number }

/** 그 자리가 밟힌 정도 0..1. roads는 방위 순서로 놓는다. */
export function trodden(roads: readonly Trodden[], angle: number, d: number): number {
  let most = 0;
  const turn = Math.PI * 2, gapTo = (i: number) => roads.length < 2 ? turn : ((roads[(i + 1) % roads.length].bearing - roads[i].bearing) % turn + turn) % turn;
  for (const [i, road] of roads.entries()) {
    let off = angle - road.bearing;
    off -= Math.PI * 2 * Math.round(off / (Math.PI * 2));
    if (Math.abs(off) < 1.5) {
      // 양옆 길까지 열리면 무리가 나뉘어 한 길이 덜 닳는다
      const shared = .17 * (Number(gapTo(i) < NO_GAP) + Number(gapTo((i + roads.length - 1) % roads.length) < NO_GAP));
      // 집 가까이에서는 무리가 퍼지므로 더 넓게 닳는다
      const half = columnHalf(d) * (1.2 - .25 * smoothstep(20, 70, d));
      most = Math.max(most, (1 - shared) * (1 - smoothstep(.3, 1.1, Math.abs(d * Math.sin(off)) / half)) * (1 - smoothstep(road.end - 24, road.end, d)));
    }
    if (roads.length < 2) continue;
    const next = roads[(i + 1) % roads.length], gap = gapTo(i), into = ((angle - road.bearing) % turn + turn) % turn;
    if (gap >= NO_GAP || into > gap) continue;
    const end = Math.min(road.end, next.end);
    most = Math.max(most, FIELD * (1 - .3 * smoothstep(60, 170, d)) * (1 - smoothstep(end - 45, end, d)));
  }
  return most;
}

/** 부드러운 얼룩 -.5..5 */
function blotch(x: number, y: number, size: number, layer: number): number {
  const u = x / size, v = y / size, i = Math.floor(u), j = Math.floor(v);
  const a = smoothstep(0, 1, u - i), b = smoothstep(0, 1, v - j), h = (p: number, q: number) => hash2(i + p, j + q, layer, 7);
  return (h(0, 0) * (1 - a) + h(1, 0) * a) * (1 - b) + (h(0, 1) * (1 - a) + h(1, 1) * a) * b - .5;
}

export class MarchRoads {
  readonly mesh: THREE.Mesh;
  private previous: Trodden[] = [];

  constructor(private readonly fence: number, breeze = { value: 0 }) {
    const material = DETAILED
      ? groundDetail(toonMaterial(0xffffff,{vertexColors:true,transparent:true}), 'trail', breeze)
      : new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false});
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.mesh.receiveShadow = DETAILED;
    this.mesh.name = 'march-roads';
    this.mesh.renderOrder = -3;
    this.mesh.visible = false;
  }

  update(roads: readonly Road[]): void {
    this.mesh.visible = roads.some(r => r.reach > this.fence);
    const same = (r: Road, i: number) => r.bearing === this.previous[i].bearing && Math.min(r.reach, COLUMN_TO) === this.previous[i].end;
    if (!this.mesh.visible || roads.length === this.previous.length && roads.every(same)) return;
    this.previous = roads.map(r => ({ bearing: r.bearing, end: Math.min(r.reach, COLUMN_TO) }));
    const open = this.previous.filter(r => r.end > this.fence).sort((a, b) => a.bearing - b.bearing);
    const positions: number[] = [], colors: number[] = [], soil: number[] = [], indices: number[] = [];
    const dirt = new THREE.Color(DETAILED ? 0xc39359 : 0xd89f60);
    let before: number[] = [];
    for (let d = this.fence; d <= COLUMN_TO; d += d < 45 ? 1.5 : d < 90 ? 3 : 6) {
      const row: number[] = [];
      for (let k = 0; k < COLS; k++) {
        const angle = k / COLS * Math.PI * 2, tread = trodden(open, angle, d) * smoothstep(this.fence, this.fence + 4, d);
        if (tread <= 0) { row.push(-1); continue; }
        const x = d * Math.sin(angle), y = d * Math.cos(angle), spot = blotch(x, y, 9, 1) + .5 * blotch(x, y, 3.5, 2);
        const worn = Math.min(1, Math.max(0, tread + spot * 1.15 * smoothstep(0, .3, tread)));
        const shade = .95 + spot * .2 - .1 * tread;
        row.push(positions.length / 3);
        positions.push(x, ROAD_LIFT + .005, -y);
        colors.push(dirt.r * shade, dirt.g * shade, dirt.b * shade, .88 * smoothstep(.34, .66, worn));
        soil.push(.96 - .9 * worn);
      }
      if (before.length) for (let k = 0; k < COLS; k++) {
        const n = (k + 1) % COLS, a = before[k], b = before[n], c = row[k], e = row[n];
        if (a >= 0 && b >= 0 && c >= 0) indices.push(a, b, c);
        if (b >= 0 && e >= 0 && c >= 0) indices.push(b, e, c);
      }
      before = row;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
    if (DETAILED) geo.setAttribute('roadSide', new THREE.Float32BufferAttribute(soil, 1));
    geo.setIndex(indices);
    if (DETAILED) geo.computeVertexNormals();
    this.mesh.geometry.dispose();
    this.mesh.geometry = geo;
  }
}
