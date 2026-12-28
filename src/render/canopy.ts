// 수관과 밑동은 연속된 단면으로, 새순과 꽃은 얇게 접은 면으로 만든다.
// 배치마다 메시를 늘리지 않도록 한 형상에 색을 구워 넣는다.
import * as T from 'three';
import { brushRandom } from './art-direction';
import type { PropKind } from './models';

const TAU = Math.PI * 2;
const { sin, cos } = Math;
type Ring = [x: number, y: number, z: number, radius: number];
type Hue = [shadow: number, light: number];
const spring: Hue[] = [
  [0x226557, 0x83cb35],
  [0x25804c, 0xa1df3e],
  [0x1e6551, 0x58b63f],
  [0x428738, 0xb6de40],
];
const maple: Hue[] = [
  [0xa33033, 0xff9429],
  [0xc84320, 0xffbf2c],
  [0x932842, 0xf46324],
  [0xde5a19, 0xffcd44],
];
const wood: Hue = [0x572e36, 0xb36936];

export class Plant {
  private pos: number[] = [];
  private rgb: number[] = [];
  private indices: number[] = [];
  private tint = new T.Color();
  private end = 0;
  readonly rand: () => number;
  constructor(seed: number) {
    this.rand = brushRandom(seed);
  }

  vertex(x: number, y: number, z: number, hue: Hue, t: number) {
    this.tint.setHex(hue[0]).lerp(paint.setHex(hue[1]), T.MathUtils.clamp(t, 0, 1));
    this.rgb.push(this.tint.r, this.tint.g, this.tint.b);
    return this.pos.push(x, y, z) / 3 - 1;
  }

  // 아래에서 위로 올라가며 단면을 잇는다. 뿌리와 가지의 단면은 줄기 방향으로 기울인다.
  rings(n: number, count: number, emit: (level: number, a: number, i: number) => void) {
    const start = this.pos.length / 3;
    for (let j = 0; j < count; j++) {
      for (let i = 0; i < n; i++) {
        emit(j, (TAU * i) / n, i);
        const a = start + j * n + i,
          b = start + j * n + ((i + 1) % n);
        if (j) this.indices.push(a - n, a, b - n, b - n, a, b);
        if (i && i < n - 1 && j === 0) this.indices.push(start, a, b);
        if (i && i < n - 1 && j === count - 1) this.indices.push(a - i, b, a);
      }
    }
  }

  limb(path: Ring[], n: number, hue = wood) {
    const axis = new T.Vector3(),
      side = new T.Vector3(),
      across = new T.Vector3();
    this.rings(n, path.length, (j, a, i) => {
      const [x, y, z, r] = path[j];
      if (!i) {
        const p = path[Math.max(0, j - 1)],
          q = path[Math.min(path.length - 1, j + 1)];
        axis.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
        side.set(axis.y, -axis.x, 0).normalize();
        across.crossVectors(side, axis);
      }
      const u = cos(a) * r * (1 + 0.09 * cos(3 * a + j * 0.37)),
        v = sin(a) * r;
      this.vertex(
        x + u * side.x + v * across.x,
        y + u * side.y + v * across.y,
        z + v * across.z,
        hue,
        0.42 + 0.18 * cos(a * 3) + 0.15 * sin(a * 5 + 0.3 * j) + 0.17 * sin((Math.PI * j) / path.length),
      );
    });
  }

  // 큼직한 그늘은 아래쪽에 모으고 상단에는 밝은 색면을 둔다.
  tuft(x: number, y: number, z: number, rx: number, ry: number, rz: number, hue: Hue, n: number, rows: number, lobes = 3) {
    const phase = this.rand() * TAU;
    this.rings(n, rows, (j, a) => {
      const h = j / (rows - 1),
        angle = (h - 0.5) * 2.83;
      const ripple = sin(lobes * a + phase + 0.8 * h);
      const r = Math.pow(cos(angle), 0.81) * (1 + 0.081 * ripple + 0.041 * cos(5 * a - 1.3 * h));
      const dy = sin(angle) + 0.09 * r * cos(a * 3 - phase) + 0.045 * sin(a * 2 + phase);
      this.vertex(x + rx * r * cos(a), y + ry * dy, z + rz * r * sin(a), hue, 0.36 + 0.55 * dy + 0.11 * ripple);
    });
  }

  // 작은 잎마다 굵은 검은 선이 생기지 않도록 큰 덩어리까지만 외곽선을 그린다.
  finishSilhouette() {
    this.end = this.indices.length;
  }

  leaf(x: number, y: number, z: number, a: number, l: number, rise: number, hue: Hue, width = 0.33) {
    const u = cos(a) * l,
      v = sin(a) * l;
    const point = (d: number, side: number, h: number, tint: number) =>
      this.vertex(x + u * d - v * side, y + l * (d * rise + h), z + v * d + u * side, hue, tint);
    const base = point(0, 0, 0, 0.04),
      tip = point(1, 0, 0, 1);
    const left = point(0.48, width, 0.11, 0.61),
      right = point(0.42, -width, 0.11, 0.74);
    const ridge = point(0.46, 0, 0.22, 0.98),
      back = point(0.46, 0, 0.038, 0.36);
    const ring = [base, left, tip, right];
    for (let i = 0; i < 4; i++) {
      const p = ring[i],
        q = ring[(i + 1) % 4];
      this.indices.push(p, q, ridge, q, p, back);
    }
  }

  flower(x: number, y: number, z: number, r: number, hue: Hue) {
    const offset = this.rand() * TAU;
    const center = this.vertex(x, y, z, hue, 0.11),
      back = this.vertex(x, y - 0.29 * r, z, hue, 0);
    for (let j = 0; j < 5; j++) {
      const a = offset + (TAU * j) / 5;
      const edge = (angle: number, length: number, h: number) =>
        this.vertex(
          x + r * length * cos(angle),
          y + r * (h + 0.43 * sin(angle) * length),
          z + r * length * sin(angle),
          hue,
          length,
        );
      const l = edge(a - 0.62, 0.54, 0.24),
        p = edge(a - 0.28, 1, 0.46),
        q = edge(a + 0.28, 1, 0.42),
        b = edge(a + 0.62, 0.54, 0.22);
      this.indices.push(center, p, l, center, q, p, center, b, q, back, l, p, back, p, q, back, q, b);
    }
    this.tuft(x, y + r * 0.29, z, r * 0.39, r * 0.33, r * 0.39, [0xd16a16, 0xffe750], 6, 3);
  }

  geometry() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundingBox();
    if (this.end) g.userData.silhouetteCount = this.end;
    return g;
  }
}
const paint = new T.Color();

function deciduous(seed: number, close: boolean, autumn: boolean, slender: boolean) {
  const p = new Plant(seed),
    rand = p.rand,
    hues = autumn ? maple : spring;
  const s = slender ? 0.83 : 1;
  const bend = (rand() - 0.5) * 0.61;
  p.limb(
    [
      [0, -0.12, 0, 0.54],
      [0, 0.19, 0, 0.43],
      [-0.09, 0.73, 0.04, 0.33],
      [bend, 1.42, 0, 0.31],
      [0.02, 1.95, -0.06, 0.24],
      [0.28, 2.65, 0.13, 0.17],
      [0.21, 3.51, 0.2, 0.08],
    ],
    close ? 15 : 8,
  );
  for (let i = 0; i < (close ? 6 : 4); i++) {
    const a = (TAU * i) / (close ? 6 : 4) + rand() * 0.35,
      x = cos(a),
      z = sin(a),
      reach = 0.74 + rand() * 0.38;
    p.limb(
      [
        [x * reach, -0.036, z * reach, 0.035],
        [0.53 * x, 0.085, 0.53 * z, 0.14],
        [0.29 * x, 0.32, 0.29 * z, 0.19],
        [-0.07, 0.83, 0.01, 0.135],
      ],
      close ? 7 : 4,
    );
  }
  const offset = TAU * rand();
  const masses: Ring[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 5 + offset,
      x = cos(a),
      z = sin(a);
    const d = (0.99 + rand() * 0.38) * s,
      height = 2.43 + 0.4 * (i % 2) + rand() * 0.48;
    p.limb(
      [
        [bend, 1.26 + 0.14 * (i % 3), 0, 0.183],
        [0.54 * x, 1.77 + 0.12 * (i % 3), 0.53 * z, 0.155],
        [d * x, 2.02 + 0.11 * (i % 2), d * z, 0.107],
        [d * x * 1.06, height, d * z * 1.06, 0.057],
      ],
      close ? 8 : 5,
    );
    masses.push([d * x, height, d * z, 0.74 + rand() * 0.29]);
  }
  masses.push([0.05, 3.01, 0, 1.33], [-0.72, 3.42, -0.17, 1.03], [0.63, 3.54, 0.41, 0.99], [0.22 + bend, 3.89, -0.12, 0.98]);
  for (const [i, [x, y, z, r]] of masses.entries()) {
    const hue = hues[i === 8 ? 3 : [2, 0, 1, 0, 2, 0, 1, 0][i]];
    p.tuft(x, y, z, r * s, 0.8 * r, r * 0.95 * s, hue, close ? 14 : 8, close ? 7 : 5);
    if (close)
      for (let j = 0; j < 4; j++) {
        const a = j * 1.57 + i * 1.22,
          b = 0.72 * r * s,
          h = (rand() - 0.32) * r;
        p.tuft(x + cos(a) * b, y + h, z + sin(a) * b, 0.53 * r, 0.44 * r, 0.5 * r, hue, 9, 5);
      }
  }
  p.finishSilhouette();
  if (close) {
    for (const [x, y, z, r] of masses)
      for (let j = 0; j < 17; j++) {
        const a = j * 2.4,
          h = rand() * 1.65 - 0.67,
          d = r * s * Math.sqrt(1 - h * h) * 0.96;
        const hue: Hue = h > 0.33 ? [0x488837, 0xd5ed54] : [0x1c6046, 0x80c839];
        for (const sign of [-1, 1])
          p.leaf(
            x + d * cos(a),
            y + h * r * 0.78,
            z + d * sin(a),
            a + sign * 0.72,
            0.13 + rand() * 0.18,
            h * 0.85 + rand() * 0.76,
            hue,
          );
      }
    for (let i = 0; i < 22; i++) {
      const a = i * 2.4,
        d = 0.52 + rand() * 0.42;
      for (let j = -1; j < 2; j++)
        p.leaf(d * cos(a), 0.014, d * sin(a), a + j * 0.97, 0.17 + rand() * 0.22, 0.32 + rand() * 0.78, [0x235947, 0x98d446]);
    }
  }
  return p.geometry();
}

function shrub(seed: number, close: boolean) {
  const p = new Plant(seed),
    rand = p.rand;
  const bunches: Ring[] = [
    [0, 0.55, 0, 0.8],
    [-0.58, 0.42, 0.13, 0.57],
    [0.53, 0.39, -0.08, 0.59],
    [-0.24, 0.31, -0.48, 0.52],
    [0.17, 0.32, 0.48, 0.52],
  ];
  for (const [i, [x, y, z, r]] of bunches.entries()) {
    p.tuft(x, y, z, r, r * 0.78, r * 0.92, spring[(i + 2) % 3], close ? 12 : 7, close ? 6 : 4);
    if (close)
      for (let j = 0; j < 3; j++) {
        const a = i + j * 2.09;
        p.tuft(x + cos(a) * r * 0.61, y + 0.17 * r, z + sin(a) * r * 0.61, r * 0.51, r * 0.55, r * 0.48, spring[(i + j) % 3], 8, 5);
      }
  }
  p.finishSilhouette();
  for (const [x, y, z, r] of bunches)
    for (let j = 0; j < (close ? 18 : 2); j++) {
      const a = j * 2.4 + seed,
        h = rand() * 1.5 - 0.56,
        d = r * Math.sqrt(1 - h * h) * 0.89;
      const u = x + d * cos(a),
        v = z + d * sin(a),
        b = y + h * r * 0.78;
      const hue: Hue = h > 0.29 ? [0x387837, 0xc5e64a] : [0x174e48, 0x72c239];
      for (const sign of [-1, 1])
        p.leaf(u, b, v, a + sign * 0.82, 0.14 + rand() * 0.14, 0.26 + h * 0.55 + rand() * 0.58, hue, 0.37);
      if (close && j % 6 === 0 && h > -0.25)
        p.flower(
          u + 0.109 * cos(a),
          b + 0.127,
          v + 0.109 * sin(a),
          0.085 + rand() * 0.044,
          seed % 3 ? [0xec6182, 0xffe6cf] : [0xffcd66, 0xfffcdf],
        );
    }
  return p.geometry();
}

export function yardPlant(kind: 'roundTree' | 'bush', seed: number) {
  return kind === 'bush' ? shrub(seed, true) : deciduous(seed, true, false, false);
}

export function wildPlant(kind: PropKind): T.BufferGeometry | undefined {
  if (kind === 'lava') return caldera();
  if (kind === 'snowdrift') return drift();
  if (kind === 'pine' || kind === 'pine2' || kind === 'snowPine') return fir(kind === 'pine2', kind === 'snowPine');
  if (kind === 'flowers') return wildflowers();
  if (kind === 'grass') return blades(582);
  if (kind === 'bush') return shrub(86, false);
  if (kind === 'roundTree' || kind === 'roundTree2' || kind === 'autumnTree')
    return deciduous(kind === 'roundTree' ? 59 : 807, false, kind === 'autumnTree', kind === 'roundTree2');
}

// 멀리서도 보이는 용암 줄기 사이로 식은 암반이 드러난다. 발광 재질 한 장으로 합친다.
function caldera() {
  const p = new Plant(713);
  const n = 26;
  const rim = Array.from({ length: n }, (_, i) => 1.7 + 0.31 * sin((6 * Math.PI * i) / n) + 0.56 * p.rand());
  const contour = [
    [1, -0.014, 0x2d182a],
    [0.94, 0.045, 0x4d2030],
    [0.79, 0.067, 0xe33815],
    [0.69, 0.076, 0xff8213],
    [0.28, 0.087, 0xffca43],
  ];
  p.rings(n, contour.length, (j, a, i) => {
    const [size, h, color] = contour[j];
    const r = rim[i] * size;
    p.vertex(r * cos(a) + 0.18 * (1 - size), h, r * 0.75 * sin(a), [color, 0xff4a12], j > 1 ? 0.44 * p.rand() : 0);
  });
  const basalt: Hue = [0xa22b16, 0x261626];
  for (let i = 0; i < 14; i++) {
    const a = 2.4 * i,
      d = i < 10 ? 1.38 + 0.36 * p.rand() : 0.17 + 0.69 * p.rand();
    const r = 0.21 + 0.35 * p.rand();
    p.rings(6, 3, (j, t) => {
      const s = r * (0.87 + 0.36 * p.rand()) * (1 - 0.16 * j);
      p.vertex(d * cos(a) + s * cos(t), 0.026 + j * 0.12 * r + 0.04 * j, 0.74 * d * sin(a) + s * 0.68 * sin(t), basalt, j * 0.52);
    });
  }
  return p.geometry();
}

function drift() {
  const p = new Plant(619);
  const snow: Hue = [0x80a5da, 0xfffefa];
  p.tuft(-0.2, -0.088, 0, 1.38, 0.39, 0.88, snow, 10, 5);
  p.tuft(0.86, -0.04, 0.22, 0.91, 0.24, 0.45, snow, 8, 4);
  p.tuft(0.49, -0.023, -0.72, 0.58, 0.13, 0.29, snow, 7, 3);
  return p.geometry();
}

// 가지가 내려앉는 높이에서 가지 끝과 눈의 처짐을 함께 계산한다.
function fir(short: boolean, snow: boolean) {
  const p = new Plant(short ? 94 : 188);
  const height = short ? 5.6 : snow ? 6.6 : 7.2;
  const reach = short ? 1.33 : snow ? 1.88 : 1.95;
  const lean = short ? -0.33 : 0.26;
  const tiers = short ? 3 : 4;
  const needles: Hue = snow ? [0x133b51, 0x48967d] : [0x143e46, 0x4eac68];
  p.limb(
    [
      [0, -0.08, 0, 0.43],
      [0, 0.52, 0, 0.3],
      [0.07, 1.6, 0.02, 0.23],
      [lean * 0.83, height * 0.81, 0, 0.07],
    ],
    7,
  );
  for (let j = 0; j < tiers; j++) {
    const k = j / (tiers - 1),
      y = height * (0.16 + 0.49 * k),
      r = reach * (1 - 0.54 * k);
    const top = height * (0.43 - 0.08 * k),
      n = short ? 10 : 14;
    const cap = (ice: boolean) => {
      const hue: Hue = ice ? [0x729dd3, 0xfffdf1] : needles;
      const profile = ice
        ? [
            [0.19, 0.34],
            [0.13, 0.94],
            [0.23, 1.03],
            [0.45, 0.69],
            [1.02, 0.032],
          ]
        : [
            [0.09, 0.2],
            [0, 1],
            [0.17, 0.92],
            [0.56, 0.43],
            [1, 0.04],
          ];
      p.rings(n, profile.length, (level, a, i) => {
        const [t, width] = profile[level];
        const tooth = (i % 2 ? -0.15 : 0.085) + 0.071 * cos(3 * a + j);
        const bend = (1 - t) * tooth;
        const d = r * width * (1 + bend);
        const angle = a + j * 1.4;
        const h = y + top * (t - 0.31 * bend + 0.027 * sin(3 * a + j));
        p.vertex(
          lean * (h / height) ** 2 + cos(angle) * d,
          h,
          sin(angle) * d,
          hue,
          level === 0 ? 0 : 0.14 + 0.32 * level - 0.86 * bend - 0.2 * (1 - k),
        );
      });
    };
    cap(false);
    if (snow) cap(true);
  }
  p.finishSilhouette();
  return p.geometry();
}

function wildflowers() {
  const p = new Plant(39);
  for (let i = 0; i < 4; i++) {
    const a = i * 2.4,
      x = 0.28 * cos(a),
      z = 0.29 * sin(a),
      h = 0.42 + 0.27 * p.rand();
    p.limb(
      [
        [x * 0.68, 0, z * 0.68, 0.022],
        [x * 0.77, h * 0.6, z * 0.77, 0.016],
        [x, h, z, 0.014],
      ],
      4,
      [0x34722f, 0x8ac334],
    );
    for (let j = 0; j < 3; j++) p.leaf(x * 0.76, h * (0.16 + j * 0.15), z * 0.76, a + j * 2.6, 0.19, 0.52, [0x267237, 0xb0dc3f]);
    p.flower(x, h, z, 0.105 + p.rand() * 0.048, i % 3 ? [0xff9637, 0xfffae3] : [0xe2375c, 0xff9a93]);
  }
  return p.geometry();
}

function blades(seed: number) {
  const p = new Plant(seed);
  for (let i = 0; i < 21; i++) {
    const a = i * 2.4,
      d = 0.085 + 0.21 * p.rand();
    const x = i < 10 ? 0 : i < 16 ? 0.63 : -0.54,
      z = i < 10 ? 0 : i < 16 ? 0.22 : -0.4;
    p.leaf(
      x + d * cos(a),
      -0.02,
      z + d * sin(a),
      a + 0.55,
      (i < 10 ? 0.17 : 0.09) + 0.12 * p.rand(),
      0.68 + 1.34 * p.rand(),
      i % 3 ? [0x1b602e, 0x83ba32] : [0x488636, 0xc7db46],
      0.21,
    );
  }
  return p.geometry();
}

/** 텃밭의 둥근 호박, 배추와 잎이 올라온 당근. */
export function kitchenGarden() {
  const p = new Plant(482);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 6; i++) {
      const x = 2 * row - 2 + 0.13 * (p.rand() - 0.5),
        z = -2.7 + i * 1.08 + 0.07 * (p.rand() - 0.5);
      if (row === 1 && i % 2 === 0) {
        p.tuft(x, 0.608, z, 0.46, 0.34, 0.42, [0xb73d1b, 0xffb12c], 24, 8, 8);
        p.limb(
          [
            [x, 0.88, z, 0.079],
            [x, 0.984, z, 0.063],
            [x + 0.08, 1.051, z, 0.043],
          ],
          7,
          [0x61412a, 0x969833],
        );
        p.leaf(x, 0.952, z, 1.1, 0.27, 0.03, spring[1], 0.47);
      } else if (row === 2) {
        p.tuft(x, 0.65, z, 0.34, 0.29, 0.34, [0x6fa836, 0xe4ed72], 12, 6);
        for (let j = 0; j < 12; j++) {
          const a = 2.4 * j,
            d = 0.13 + 0.066 * cos(j);
          p.leaf(x + d * cos(a), 0.465, z + d * sin(a), a, 0.29 + 0.062 * sin(j), 0.63 + 0.77 * p.rand(), spring[j % 2], 0.57);
        }
      } else {
        for (const side of [-1, 1]) {
          const at = x + side * 0.275;
          p.tuft(at, 0.371, z, 0.146, 0.14, 0.146, [0xb74924, 0xff9c27], 8, 5);
          for (let j = 0; j < 6; j++)
            p.leaf(at, 0.47, z, 2.4 * j + p.rand(), 0.157 + 0.097 * p.rand(), 0.63 + p.rand() * 1.44, spring[(i + j) % 3]);
        }
      }
    }
  }
  return p.geometry();
}
