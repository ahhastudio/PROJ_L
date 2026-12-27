// 개척한 길에서 마물이 밟은 땅. 북쪽 큰길은 ground.ts에서 이미 그린다.
import * as THREE from 'three';
import type { Road } from '../sim/yard-siege';
import { columnHalf, COLUMN_TO } from '../sim/yard-visitors';
import { ROAD_LIFT } from './ground';
import { hash2, smoothstep } from './palettes';

export class MarchRoads {
  readonly mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false,
  }));
  private previous: Road[] = [];

  constructor(private readonly fence: number) {
    this.mesh.name = 'march-roads';
    this.mesh.renderOrder = -3;
    this.mesh.visible = false;
  }

  update(roads: readonly Road[]): void {
    this.mesh.visible = roads.some(r => Math.abs(r.bearing) > .08);
    if (!this.mesh.visible || roads.length === this.previous.length && roads.every((r, i) =>
      r.bearing === this.previous[i].bearing && r.reach === this.previous[i].reach)) return;
    this.previous = roads.map(r => ({ ...r }));
    const positions: number[] = [], colors: number[] = [], indices: number[] = [];
    const dirt = new THREE.Color(0xd89f60);
    const sides = [-1, -.79, -.58, -.43, -.29, 0, .29, .43, .58, .79, 1];
    for (const { bearing, reach } of roads) {
      if (Math.abs(bearing) <= .08) continue;
      const sin = Math.sin(bearing), cos = Math.cos(bearing), seed = Math.round(bearing * 1000);
      const end = Math.min(reach, COLUMN_TO), steps = Math.ceil((end - this.fence) / 1.5);
      for (let j = 0; j <= steps; j++) {
        const d = this.fence + (end - this.fence) * j / steps;
        const width = columnHalf(d) * .94;
        const fade = smoothstep(this.fence, this.fence + 5, d) * (1 - smoothstep(end - 22, end, d));
        for (const [k, u] of sides.entries()) {
          const noise = hash2(seed, j, k, 1) - .5;
          const x = width * u * (1 + noise * .18);
          const rut = Math.abs(u) === .43;
          const shade = (rut ? .66 : .92) + noise * .24;
          const alpha = (1 - smoothstep(.45, 1, Math.abs(u))) * fade * ((rut ? .85 : .64) + noise * .24);
          const a = positions.length / 3;
          positions.push(d * sin + x * cos, ROAD_LIFT + .005, x * sin - d * cos);
          colors.push(dirt.r * shade, dirt.g * shade, dirt.b * shade, alpha);
          if (j && k) indices.push(a - sides.length - 1, a - sides.length, a - 1, a - sides.length, a, a - 1);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
    geo.setIndex(indices);
    this.mesh.geometry.dispose();
    this.mesh.geometry = geo;
  }
}
