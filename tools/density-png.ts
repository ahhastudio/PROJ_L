// 히트맵 PNG: src/ui/density-map.ts와 같은 색 규칙(같은 면적당 마릿수, 안쪽 고리 묶기)을 픽셀로 굽는다. 창을 띄우지 않는다.
import { deflateSync } from 'node:zlib';
import { BEARINGS, OPEN_ARC, RINGS, type Census } from '../src/sim/population';
import { densityLevels } from '../src/ui/density-grid';

const SIZE = 640, MAP_SPREAD = .6;
const COLORS = ['#559372', '#9fc061', '#f6c657', '#ea783d', '#d73748'].map(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)));

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function png(rgb: Uint8Array, w: number, h: number): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  }
  const chunk = (type: string, body: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(body.length);
    const tb = Buffer.concat([Buffer.from(type), body]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(tb));
    return Buffer.concat([len, tb, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** density-map.ts의 그리기를 픽셀 단위로 옮겼다: 지도 반경 → 실제 거리(지수 0.6), 3° × 200m 칸. */
export function renderDensity(c: Census): Buffer {
  const levels = densityLevels(c.bins);
  const rgb = new Uint8Array(SIZE * SIZE * 3);
  const R = SIZE * .46, cx = SIZE / 2, cy = SIZE / 2;
  for (let py = 0; py < SIZE; py++) for (let px = 0; px < SIZE; px++) {
    const dx = px - cx, dy = py - cy, k = Math.hypot(dx, dy) / R;
    let col = [26, 30, 40];
    if (k <= 1) {
      col = [36, 53, 69];
      const bearing = Math.atan2(dx, -dy) * 180 / Math.PI;
      const ring = Math.min(RINGS - 1, Math.floor(Math.pow(k, 1 / MAP_SPREAD) * RINGS));
      const a = Math.floor((bearing + OPEN_ARC / 2) * BEARINGS / OPEN_ARC);
      if (a >= 0 && a < BEARINGS) {
        const level = levels[ring * BEARINGS + a];
        if (level) col = COLORS[level - 1];
      } else col = [51, 72, 90];
    }
    rgb.set(col, (py * SIZE + px) * 3);
  }
  return png(rgb, SIZE, SIZE);
}
