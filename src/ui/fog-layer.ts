// 지도 안개 그리기: 아직 밝히지 않은 칸을 빗금 친 종이로 덮는다. 미니맵과 전체 지도가 함께 쓴다.
import { FOG_BINS, FOG_RING, type Fog } from '../sim/fog';
import { mapPoint } from './minimap';

const BIN = (Math.PI * 2) / FOG_BINS;

/** 한 고리에서 안개인 칸의 구간들 [처음, 끝](끝이 359를 넘으면 정북을 감싸 돈다). */
export function fogRuns(fog: Fog, ring: number): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  for (let b = 0; b < FOG_BINS; b++) {
    const dark = !fog.cell(ring, b);
    if (dark && start < 0) start = b;
    if (!dark && start >= 0) { out.push([start, b - 1]); start = -1; }
  }
  if (start >= 0) {
    // 마지막 구간이 0번 칸부터의 구간과 이어지면 하나로 합친다
    if (out.length > 0 && out[0][0] === 0 && start > 0) out[0] = [start, out[0][1] + FOG_BINS];
    else out.push([start, FOG_BINS - 1]);
  }
  return out;
}

interface Cached { version: number; path: Path2D; }
const cache = new WeakMap<Fog, Map<string, Cached>>();

/** 정북이 위인 반지름 R 지도의 안개 모양(fog.version·R·max가 바뀔 때만 다시 만든다). */
export function fogPath(fog: Fog, R: number, max: number): Path2D {
  let byR = cache.get(fog);
  if (!byR) cache.set(fog, (byR = new Map()));
  const key = `${R}:${max}`;
  const hit = byR.get(key);
  if (hit && hit.version === fog.version) return hit.path;
  const path = new Path2D();
  for (let ring = 0; ring < fog.rings; ring++) {
    const runs = fogRuns(fog, ring);
    if (runs.length === 0) continue;
    const r0 = -mapPoint(0, ring * FOG_RING, 0, max).y * R;
    const r1 = -mapPoint(0, Math.min(max, (ring + 1) * FOG_RING), 0, max).y * R;
    for (const [a, b] of runs) {
      const s = a * BIN - Math.PI / 2, e = (b + 1) * BIN - Math.PI / 2;
      path.moveTo(Math.cos(s) * r0, Math.sin(s) * r0);
      path.arc(0, 0, r1, s, e);
      path.arc(0, 0, r0, e, s, true);
      path.closePath();
    }
  }
  byR.set(key, { version: fog.version, path });
  return path;
}

/** 원점이 집, 반지름 R인 지도 위에 안개를 덮는다. view: 위로 오는 방위(정북이 위면 0). */
export function drawFog(g: CanvasRenderingContext2D, fog: Fog, R: number, view: number, max: number, hatch = 5): void {
  const path = fogPath(fog, R, max);
  g.save();
  g.rotate(-view);
  g.fillStyle = 'rgba(214, 200, 168, 0.94)';
  g.fill(path);
  g.clip(path);
  g.rotate(view);
  g.beginPath();
  for (let x = -R * 2; x < R * 2; x += hatch) { g.moveTo(x, R * 1.2); g.lineTo(x + R * 1.3, -R * 1.2); }
  g.lineWidth = Math.max(1, hatch * 0.22);
  g.strokeStyle = 'rgba(29, 20, 32, 0.32)';
  g.stroke();
  g.restore();
}
