// 마왕성에 얹는 조각: 하품하는 마왕의 얼굴을 한 성문, 창·깃발·용암 틈이 있는 성벽, 기와지붕을 쓴 탑.
// 발광부까지 같은 조각에 매달아 무너질 때 벽과 함께 움직인다. 단위는 구운 조각(prop-assets)의 좌표다.
import * as THREE from 'three';
import { DETAILED } from './art-direction';
import { pennant } from './heraldry';
import { box, cone, cyl, limb, merge, part } from './models';
import { addOutline, toonMaterial } from './toon';

const { smoothstep, lerp } = THREE.MathUtils;
const STONE = 0x6d5785, DEEP = 0x2a1836, PALE = 0xa48bb9, IRON = 0x241831, GOLD = 0xd89a4a, IVORY = 0xf6d79c, CLOTH = 0xb51f3c;
const bell = (v: number, at: number, w: number): number => Math.exp(-(((v - at) / w) ** 2));
const band = (v: number, a: number, b: number, soft: number): number => smoothstep(v, a - soft, a + soft) * (1 - smoothstep(v, b - soft, b + soft));
const tone = (hex: number): THREE.Color => new THREE.Color(hex);

/** 꼭짓점마다 색을 다시 정한다. */
function dye(geo: THREE.BufferGeometry, paint: (p: THREE.Vector3, c: THREE.Color) => void): THREE.BufferGeometry {
  const pos = geo.getAttribute('position'), col = geo.getAttribute('color'), p = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    paint(p.fromBufferAttribute(pos, i), c.fromBufferAttribute(col, i));
    col.setXYZ(i, c.r, c.g, c.b);
  }
  return geo;
}
/** 아래에서 위로 갈수록 밝아지게 */
const rise = (geo: THREE.BufferGeometry, y0: number, y1: number, low = .58, high = 1.14): THREE.BufferGeometry =>
  dye(geo, (p, c) => { c.multiplyScalar(lerp(low, high, smoothstep(p.y, y0, y1))); });

/** 납작한 도형. 아래(low)에서 위(high)로 색이 번진다. */
function plate(shape: THREE.Shape, low: number, high: number, z: number, y0: number, y1: number, curve = 10): THREE.BufferGeometry {
  const a = tone(low), b = tone(high);
  return dye(part(new THREE.ShapeGeometry(shape, curve), 0xffffff, { z }), (p, c) => { c.copy(a).lerp(b, smoothstep(p.y, y0, y1)); });
}

// ── 성문의 얼굴 ──────────────────────────────────────────────────

const MOUTH = 9.4, MOUTH_Y = 7, TILT = .33, EYE_X = 9.6, EYE_Y = 24.2;
const TOP = 42.6;
const halfWidth = (y: number): number => y > 24 ? 21.5 * Math.sqrt(Math.max(0, 1 - ((y - 24) / 18.7) ** 2)) : 17 + 4.5 * smoothstep(y, 0, 24);
/** 입 가장자리에서 떨어진 거리(안쪽은 음수) */
const fromMouth = (x: number, y: number): number => (y < MOUTH_Y ? Math.abs(x) : Math.hypot(x, y - MOUTH_Y)) - MOUTH;
/** 눈을 기준으로 한 자리: 바깥쪽이 치켜 올라간 축 */
function eyeAxes(x: number, y: number): [number, number] {
  const dx = Math.abs(x) - EYE_X, dy = y - EYE_Y, c = Math.cos(TILT), s = Math.sin(TILT);
  return [dx * c + dy * s, dy * c - dx * s];
}
const dome = (x: number, y: number): number => { const u = Math.min(1, Math.abs(x) / Math.max(.01, halfWidth(y))); return 3 + 11.5 * Math.sqrt(1 - u ** 2.7) * (1 - .3 * smoothstep(y, 30, TOP)); };
/** 바탕에서 튀어나오고 꺼진 정도 */
function relief(x: number, y: number): number {
  const ax = Math.abs(x), [ex, ey] = eyeAxes(x, y), m = fromMouth(x, y);
  return -5 * Math.exp(-((ex / 7.1) ** 4) - ((ey / 3.9) ** 4))
    + 5.2 * bell(ey, 5.6, 2.1) * band(ex, -9.2, 9.5, 1.6)
    + 1.5 * bell(ey, -4.8, 1.5) * band(ex, -5, 7, 2.5)
    + 2.9 * bell(ax, 0, 2.5) * band(y, 19.5, 29, 2)
    - 3 * bell(ax, 2.7, 1.1) * bell(y, 19.3, 1.5)
    + 3.7 * bell(ax, 15.4, 3.6) * bell(y, 16.4, 4.6)
    + 2.6 * bell(m, 3.1, 2.1)
    - 1.7 * bell(ax, 11.6 + (17 - y) * .33, 1.1) * band(y, 8, 20, 2.5)
    - 2.2 * bell(ax, 17, 3) * bell(y, 32, 4)
    + 1.9 * bell(ax, 0, 2.7) * band(y, 31, 41, 2)
    + .75 * Math.sin(y * 2.05 + ax * .35) * band(y, 30.5, 38, 1.3) * band(ax, 3, 10, 1.5);
}

function skull(): THREE.BufferGeometry {
  const nx = 96, ny = 92, grid: THREE.Vector3[][] = [], normal: THREE.Vector3[][] = [], shade: THREE.Color[][] = [];
  const deep = tone(DEEP), stone = tone(STONE), pale = tone(PALE), hot = tone(0x9b3140), e = .12;
  const z = (x: number, y: number): number => dome(x, y) + relief(x, y);
  for (let j = 0; j <= ny; j++) {
    const y = TOP * (j / ny) * .9985, w = halfWidth(y);
    grid.push([]); normal.push([]); shade.push([]);
    for (let i = 0; i <= nx; i++) {
      const x = (i / nx * 2 - 1) * w * .999, r = relief(x, y);
      grid[j]!.push(new THREE.Vector3(x, y, z(x, y)));
      const slope = (a: number): number => Math.max(-3, Math.min(3, a));
      normal[j]!.push(new THREE.Vector3(-slope((z(x + e, y) - z(x - e, y)) / (2 * e)), -slope((z(x, y + e) - z(x, y - e)) / (2 * e)), 1).normalize());
      const c = stone.clone();
      if (r < 0) c.lerp(deep, Math.min(1, -r / 2.7)); else c.lerp(pale, Math.min(.75, r / 6));
      // 입에서 새어 나오는 빛이 턱과 입술을 붉게 물들인다
      c.lerp(hot, .55 * Math.exp(-Math.max(0, fromMouth(x, y)) / 4.2) + .2 * (1 - smoothstep(y, 0, 12)));
      shade[j]!.push(c.multiplyScalar(lerp(.86, 1.12, smoothstep(y, 6, 40))));
    }
  }
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const quad = [[j, i], [j, i + 1], [j + 1, i + 1], [j + 1, i]] as const;
    if (quad.some(([a, b]) => fromMouth(grid[a]![b]!.x, grid[a]![b]!.y) < -.2)) continue;
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const [a, b] = quad[k]!, p = grid[a]![b]!, n = normal[a]![b]!, c = shade[a]![b]!;
      pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, list] of [['position', pos], ['normal', nor], ['color', col]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, 3));
  return g;
}

/** 아치 모양의 판 */
function arch(r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, MOUTH_Y); s.absarc(0, MOUTH_Y, r, 0, Math.PI, false); s.closePath();
  return s;
}
/** 눈매: 윗눈꺼풀은 눌리고 아래는 둥글다 */
function almond(w: number, up: number, down: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-w, 0); s.quadraticCurveTo(-w * .2, up * 1.7, w, up * .5); s.quadraticCurveTo(w * .4, -down * 1.9, -w, 0);
  return s;
}
const blob = (rx: number, ry: number): THREE.Shape => new THREE.Shape().absellipse(0, 0, rx, ry, 0, Math.PI * 2, false, 0);
/** 둘레로 갈수록 사라지는 빛(더해서 그리므로 검은색이 투명이다) */
function haze(rx: number, ry: number, color: number, x: number, y: number, z: number, tilt = 0): THREE.BufferGeometry {
  const g = part(new THREE.CircleGeometry(1, 28), color), n = g.getAttribute('position').count;
  const mid = tone(color), pos = g.getAttribute('position'), col = g.getAttribute('color');
  for (let i = 0; i < n; i++) { const k = Math.max(0, 1 - Math.hypot(pos.getX(i), pos.getY(i))); col.setXYZ(i, mid.r * k, mid.g * k, mid.b * k); }
  return g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tilt), new THREE.Vector3(rx, ry, 1)));
}
function shine(parts: THREE.BufferGeometry[]): THREE.Mesh {
  const m = new THREE.Mesh(merge(parts), new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: .34 }));
  m.renderOrder = 2;
  return m;
}

/** 마왕의 하품을 닮은 성문 */
export function demonFacade(gate: THREE.Mesh): void {
  const work: THREE.BufferGeometry[] = [], light: THREE.BufferGeometry[] = [], glow: THREE.BufferGeometry[] = [];
  // 목구멍: 안으로 들어갈수록 뜨겁다
  for (const [k, low, high] of [[1.01, 0x8f1a1c, 0x3c0c22], [.86, 0xe2401a, 0x86151f], [.7, 0xff7a1f, 0xd8321a], [.52, 0xffb032, 0xff6d1e], [.33, 0xffe58a, 0xffa22c]] as const) {
    light.push(plate(arch(MOUTH * k), low, high, 12.2 + (1 - k) * 3, 1, MOUTH_Y + MOUTH * k));
  }
  glow.push(haze(14, 13, 0xff5a1c, 0, 5, 19.5));
  // 입술과 잇몸
  const lip = (r: number, fat: number, z: number, color: number): THREE.BufferGeometry => limb(
    [[-r, 0, z], [-r, MOUTH_Y, z], ...[150, 120, 90, 60, 30].map(a => [r * Math.cos(a * Math.PI / 180), MOUTH_Y + r * Math.sin(a * Math.PI / 180), z] as const), [r, MOUTH_Y, z], [r, 0, z]],
    t => fat * (1 + .16 * Math.sin(t * 31)), color, 54, 9);
  work.push(rise(lip(MOUTH + .9, 1.75, 15.2, 0x4b2a4c), 0, 18, .8, 1.1), lip(MOUTH - .5, 1.05, 15.6, 0x8e2f41));
  // 송곳니: 큰 것 둘이 앞니를 거느린다
  for (const [deg, long, fat] of [[90, 2.6, .8], [73, 3.1, .95], [107, 3.1, .95], [50, 7.6, 1.75], [130, 7.6, 1.75], [30, 3.4, 1], [150, 3.4, 1]] as const) {
    const a = deg * Math.PI / 180, x = (MOUTH - .5) * Math.cos(a), y = MOUTH_Y + (MOUTH - .5) * Math.sin(a);
    work.push(dye(limb([[x, y + .5, 16], [x * .93, y - long * .5, 17.6], [x * .84, y - long, 17]], t => fat * (1 - t) ** .8 + .05, IVORY, 10, 7),
      (p, c) => { c.multiplyScalar(lerp(1.08, .74, smoothstep(p.y, y - long * .5, y + .6))); }));
  }
  for (const s of [-1, 1]) for (const [x, long, fat] of [[8.2, 7.4, 1.7], [5.2, 2.9, 1]] as const) {
    work.push(dye(limb([[s * x, 0, 17], [s * (x + .5), long * .5, 18.8], [s * (x - .5), long, 18]], t => fat * (1 - t) ** .8 + .05, IVORY, 10, 7),
      (p, c) => { c.multiplyScalar(lerp(.62, 1.08, smoothstep(p.y, 0, long))); }));
  }
  // 혀가 길까지 늘어진다
  work.push(dye(limb([[0, .5, 11], [0, .9, 17], [0, .75, 22], [0, .2, 27]], t => 4.3 * Math.sqrt(1 - t * t * .72), 0xc52b45, 18, 12), (p, c) => {
    p.y = 0; c.multiplyScalar(1 - .4 * bell(p.x, 0, .55) - .25 * smoothstep(Math.abs(p.x), 2.6, 4.2));
  }).applyMatrix4(new THREE.Matrix4().makeScale(1, .3, 1)));
  for (const s of [-1, 1]) {
    // 뿔: 마디가 지고 끝이 그을렸다
    const horn = limb([[s * 13.5, 29, 7], [s * 23, 32.5, 8], [s * 30, 41, 7.5], [s * 30.5, 51, 4.5], [s * 26, 59, 2]], t => 7.2 * (1 - t) ** .85 * (1 + .075 * Math.sin(t * 74)) + .1, IVORY, 84, 13);
    const root = tone(0x6a3440), bone = tone(IVORY), tip = tone(0x3b1d2e);
    work.push(dye(horn, (p, c) => {
      const t = Math.min(1, Math.max(0, (p.y - 27) / 32 + (Math.abs(p.x) - 14) / 80));
      c.copy(root).lerp(bone, smoothstep(t, .04, .36)).lerp(tip, smoothstep(t, .66, .97));
      c.multiplyScalar(.9 + .13 * Math.sin(p.y * 2.3 + Math.abs(p.x) * 1.2));
    }));
    work.push(part(new THREE.TorusGeometry(7.1, 1.05, 7, 18), GOLD, { x: s * 15.5, y: 29.8, z: 7.4, ry: s * 1.15, rz: s * .3 }));
    // 눈: 움푹한 그늘 속에서 타오른다
    const tilt = s * TILT, at = (geo: THREE.BufferGeometry, z: number): THREE.BufferGeometry => geo.applyMatrix4(new THREE.Matrix4().makeRotationZ(tilt)
      .premultiply(new THREE.Matrix4().makeTranslation(s * EYE_X, EYE_Y, z)));
    const eye = (k: number, low: number, high: number, z: number): THREE.BufferGeometry => {
      const g = plate(almond(6.1 * k, 1.55 * k, 2.05 * k), low, high, 0, -1.9 * k, 1.5 * k);
      if (s < 0) { g.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI)); }
      return at(g, z);
    };
    const z = dome(EYE_X, EYE_Y) - 1.5;
    light.push(eye(1.13, 0x9c1d1a, 0x4a0d1f, z), eye(1, 0xff7a1c, 0xe2391a, z + .25), eye(.8, 0xffc23a, 0xff8a22, z + .5));
    light.push(at(plate(blob(1.5, 1.75), 0xfff0a4, 0xffd24a, 0, -1.5, 1.5), z + .75), at(plate(blob(.48, 1.95), 0x3a0a16, 0x1d0611, 0, -1, 1), z + 1), at(plate(blob(.36, .42), 0xffffff, 0xffffff, 0, 0, 1).translate(s * 1.1, .75, 0), z + 1.15));
    glow.push(haze(9.5, 6, 0xff6a1a, s * EYE_X, EYE_Y, z + 7, tilt));
    // 턱을 물고 있는 쇠테와 사슬
    work.push(part(cyl(3.5, 3.9, 2.2, 10), IRON, { x: s * 18.6, y: 12.6, z: 10.4, rx: Math.PI / 2, rz: -s * .5 }), part(new THREE.TorusGeometry(3.3, .5, 6, 16), GOLD, { x: s * 18.8, y: 12.6, z: 11.6, ry: s * .5 }),
      part(cone(1.6, 5.4, 7), IVORY, { x: s * 19.8, y: 12.6, z: 14, rx: Math.PI / 2, rz: -s * .5 }));
    // 얼굴에 난 용암 틈
    const crack = (points: [number, number][], fat: number): void => {
      light.push(limb(points.map(([x, y]) => [s * x, y, dome(x, y) + relief(x, y) + .05] as const), t => fat * (1 - t) + .05, 0xff7a2a, 14, 5));
    };
    crack([[13.6, 38.5], [12, 35.5], [13.2, 33], [11.4, 31.2]], .42);
    crack([[18.6, 21.5], [16.8, 19.5], [17.4, 17], [15.6, 15]], .38);
    crack([[15, 3], [13.6, 6], [14.6, 8.4], [13.4, 11]], .45);
  }
  // 이마의 보석과 가시관
  work.push(part(new THREE.OctahedronGeometry(4.5), GOLD, { y: 36, z: 13.4, sy: 1.42, sz: .5 }));
  light.push(dye(part(new THREE.OctahedronGeometry(3.4), 0xff5a26, { y: 36, z: 14.5, sy: 1.42, sz: .62 }), (p, c) => { c.lerp(tone(0xffd368), smoothstep(p.y, 34, 40) * .8 + (p.x < 0 ? .15 : 0)); }));
  glow.push(haze(6, 7, 0xff5a1c, 0, 36, 17.4));
  for (const [x, h] of [[-12.4, 7], [-6.6, 9.5], [6.6, 9.5], [12.4, 7]] as const) {
    const y = 24 + 18.7 * Math.sqrt(1 - (x / 21.5) ** 2);
    work.push(part(cone(1.75, h, 6), IRON, { x, y: y + h * .34, z: 4.8, rz: -x * .035 }), part(cyl(2, 2.2, 1.3, 8), GOLD, { x, y: y - .3, z: 4.8, rz: -x * .035 }));
  }
  const face = new THREE.Mesh(skull(), toonMaterial(0xffffff, { vertexColors: true, emissive: 0x1b0e24 }));
  addOutline(face, .3);
  const mask = new THREE.Mesh(merge(work), toonMaterial(0xffffff, { vertexColors: true, emissive: 0x170c21 }));
  addOutline(mask, .22);
  gate.add(face, mask, new THREE.Mesh(merge(light), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })), shine(glow));
}

// ── 성벽과 탑 ────────────────────────────────────────────────────

/** 뾰족한 아치 창: 불빛, 돌 테두리, 창살 */
function gothic(hot: THREE.BufferGeometry[], trim: THREE.BufferGeometry[], w: number, h: number, x: number, y: number, z: number, yaw = 0): void {
  const shape = (k: number): THREE.Shape => {
    const s = new THREE.Shape(), a = w / 2 + k, top = h + k * 1.6;
    s.moveTo(-a, -k); s.lineTo(a, -k); s.lineTo(a, h * .55); s.quadraticCurveTo(a * .85, h * .84, 0, top); s.quadraticCurveTo(-a * .85, h * .84, -a, h * .55); s.closePath();
    return s;
  };
  const at = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  const frame = (k: number, d: number, color: number, back: number): THREE.BufferGeometry => part(new THREE.ExtrudeGeometry(shape(k), { depth: d, bevelEnabled: false, curveSegments: 6 }), color, { z: back }).applyMatrix4(at);
  trim.push(frame(w * .22, .5, 0x8b7396, -.55), frame(w * .09, .3, 0x1c0f24, -.2));
  hot.push(plate(shape(0), 0xffd45e, 0xf2551f, .16, 0, h).applyMatrix4(at));
  const bar = w * .1;
  trim.push(part(box(bar, h * .96, .3), 0x24132b, { y: h * .47, z: .3 }).applyMatrix4(at), part(box(w, bar, .3), 0x24132b, { y: h * .36, z: .3 }).applyMatrix4(at), part(box(w * .96, bar, .3), 0x24132b, { y: h * .62, z: .3 }).applyMatrix4(at));
}

/** 세로로 드리운 깃발: 주름이 지고 끝이 갈라졌다 */
function drape(w: number, h: number, x: number, y: number, z: number): THREE.BufferGeometry[] {
  const g = part(new THREE.PlaneGeometry(w, h, 10, 12), CLOTH), pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / w, v = .5 - pos.getY(i) / h;
    pos.setXYZ(i, pos.getX(i) * (1 - .1 * v), pos.getY(i) - v * v * v * h * .17 * (1 - Math.abs(u) * 4), Math.sin(u * 13 + v * 1.7) * w * .05 * (.4 + v));
  }
  g.computeVertexNormals();
  dye(g, (p, c) => { const u = p.x / w; if (Math.abs(u) > .4) c.setHex(GOLD); c.multiplyScalar(lerp(1.15, .6, .5 - p.y / h) * (1 + .22 * Math.sin(u * 13 + 1))); });
  const eye = [plate(almond(w * .3, w * .13, w * .15), 0xffc869, 0xe0a046, w * .13, -1, 1), plate(blob(w * .05, w * .14), 0x4a0c1f, 0x4a0c1f, w * .16, -1, 1)];
  return [g, ...eye, part(cyl(w * .06, w * .06, w * 1.35, 6), IRON, { y: h * .5, rz: Math.PI / 2 })].map(k => k.translate(x, y - h / 2, z));
}

/** 처마가 살짝 들린 기와지붕 */
function roof(r: number, h: number, y: number, color: number, sides = 10): THREE.BufferGeometry[] {
  const rows = 9, points: THREE.Vector2[] = [], at = (k: number): number => r * (1 - k) ** 1.42 * (1 - .12 * bell(k, .16, .12));
  for (let i = 0; i < rows; i++) points.push(new THREE.Vector2(at(i / rows) * 1.05 + .12, h * i / rows), new THREE.Vector2(at((i + .96) / rows) * .97 + .1, h * (i + .96) / rows));
  points.push(new THREE.Vector2(.01, h));
  const tiles = dye(part(new THREE.LatheGeometry(points, sides), color, { y }), (p, c) => {
    const k = (p.y - y) / h, row = Math.floor(k * rows + 1e-3);
    c.multiplyScalar((row % 2 ? 1.14 : .86) * lerp(1.12, .82, k) * (.93 + .14 * Math.abs(Math.sin(Math.atan2(p.x, p.z) * sides * .5 + row))));
  });
  const ribs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < sides; i += 2) {
    const a = i / sides * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), q = (k: number): [number, number, number] => [s * (at(k) * 1.05 + .1), y + h * k, c * (at(k) * 1.05 + .1)];
    ribs.push(limb([q(0), q(.2), q(.45), q(.72), q(.95)], t => r * .045 * (1 - .6 * t), GOLD, 12, 5));
  }
  return [tiles, ...ribs, part(cyl(r * 1.03, r * .82, r * .16, sides), IRON, { y: y - r * .07 })];
}

/** 성벽의 용암 틈새와 탑의 등불, 가시가 달린 지붕 */
export function demonTrim(m: THREE.Mesh, keep: boolean, wall: boolean): void {
  const hot: THREE.BufferGeometry[] = [], trim: THREE.BufferGeometry[] = [], cloth: THREE.BufferGeometry[] = [];
  if (wall) {
    for (const x of [-12, 0, 12]) {
      // 두 번 꺾이며 가늘어지는 버팀벽
      trim.push(rise(part(cyl(2.5, 3.2, 13, 4), 0x6a5680, { x, y: 6.5, z: 8.2, ry: Math.PI / 4 }), 0, 13, .62, 1), rise(part(cyl(1.9, 2.3, 11, 4), 0x745f8a, { x, y: 18, z: 7.9, ry: Math.PI / 4 }), 12, 24, .8, 1.12),
        part(cyl(2.2, 3, 1.5, 4), 0x9b84a9, { x, y: 13.2, z: 8.2, ry: Math.PI / 4 }), part(cyl(3, 2, 1.7, 4), 0x3a2546, { x, y: 24.2, z: 7.9, ry: Math.PI / 4 }), part(cone(1.9, 6.6, 4), 0x3a2546, { x, y: 28.2, z: 7.9, ry: Math.PI / 4 }), part(new THREE.OctahedronGeometry(.75), GOLD, { x, y: 32, z: 7.9, sy: 1.6 }));
    }
    for (const x of [-6, 6]) {
      gothic(hot, trim, 3.1, 6.6, x, 8.4, 7.5);
      cloth.push(...drape(4.3, 7.6, x, 24.6, 9.2));
      // 바닥에서 갈라져 오르는 용암
      hot.push(limb([[x - 3.2, 0, 7.6], [x - 2.4, 2.4, 7.6], [x - 3.4, 4.2, 7.6], [x - 2.7, 6.6, 7.6]], t => .62 * (1 - t) + .05, 0xff6420, 10, 5),
        limb([[x + 3.3, 0, 7.6], [x + 2.4, 1.9, 7.6], [x + 3.1, 4.4, 7.6]], t => .5 * (1 - t) + .05, 0xff7a2a, 8, 5), limb([[x + 2.4, 1.9, 7.6], [x + 1.2, 3, 7.6], [x + 1.3, 5, 7.6]], t => .32 * (1 - t) + .04, 0xff9a3a, 6, 4));
    }
    // 총안
    for (let x = -17; x <= 17; x += 3.4) trim.push(rise(part(box(1.9, 2.7, 1.8), 0x5d4a72, { x, y: 21.4, z: 6.6 }), 19, 23, .8, 1.2));
    trim.push(part(box(36.4, 1.1, 2.4), 0x3a2546, { y: 19.8, z: 6.9 }));
  } else {
    const h = keep ? 90 : 46, r = keep ? 21 : 12, n = keep ? 12 : 10;
    // 발코니를 받치는 까치발과 난간
    trim.push(part(cyl(r * 1.22, r * 1.05, r * .2, n), 0x8a6a5a, { y: h }), part(cyl(r * 1.26, r * 1.26, r * .07, n), GOLD, { y: h + r * .12 }));
    for (let i = 0; i < n; i++) {
      const a = (i + .5) / n * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      trim.push(limb([[s * r * .98, h - r * .62, c * r * .98], [s * r * 1.05, h - r * .3, c * r * 1.05], [s * r * 1.22, h - r * .06, c * r * 1.22]], t => r * (.05 + .035 * t), 0x4a3258, 7, 5));
      trim.push(limb([[s * r * 1.16, h + r * .08, c * r * 1.16], [s * r * 1.34, h + r * .4, c * r * 1.34], [s * r * 1.27, h + r * .82, c * r * 1.27]], t => r * .085 * (1 - t) + .06, 0xe0b483, 9, 6));
    }
    // 구운 탑은 모서리가 앞을 보는 육각기둥이다. 창은 면마다 나란히 낸다
    const facing = (a: number, off: number, d: number): [number, number] => [Math.sin(a) * d + Math.cos(a) * off, Math.cos(a) * d - Math.sin(a) * off];
    if (keep) for (const x of [-5.4, 0, 5.4]) gothic(hot, trim, 3.4, x ? 8.6 : 10.4, x, 75, 14.7);
    else for (const a of [-Math.PI / 2, -Math.PI / 6, Math.PI / 6, Math.PI / 2]) for (const off of [-3.1, 3.1]) {
      const [x, z] = facing(a, off, 13.1);
      gothic(hot, trim, 2.7, 6.6, x, 34.6, z, a);
    }
    trim.push(...roof(r * 1.3, r * 2.75, h + r * .14, keep ? 0x7d2140 : 0x8a2744, n));
    const top = h + r * 2.85;
    trim.push(part(cyl(r * .035, r * .06, r * 1.0, 6), 0x301c31, { y: top + r * .32 }), part(pennant(r * 1.48, r * .53), 0xd0284a, { x: r * .74, y: top + r * .5 }),
      part(new THREE.OctahedronGeometry(r * .12), GOLD, { y: top + r * .9, sy: 1.75 }), part(new THREE.SphereGeometry(r * .1, 8, 6), GOLD, { y: top - r * .06 }));
    if (DETAILED && !keep) for (const s of [-1, 1]) {
      const [x, z] = facing(s * Math.PI / 6, 0, 11.6);
      gothic(hot, trim, 3.2, 9, x, 17, z, s * Math.PI / 6);
    }
    if (keep) {
      // 본성 한가운데의 커다란 눈
      const y = 61, z = 35.2;
      trim.push(part(new THREE.TorusGeometry(8.6, 1.35, 8, 28), 0x8b7396, { y, z }), part(new THREE.TorusGeometry(7.4, .45, 6, 28), GOLD, { y, z: z + .8 }), part(cyl(8.8, 8.8, 7, 28), 0x3a2546, { y, z: z - 3.7, rx: Math.PI / 2 }));
      hot.push(plate(blob(7.2, 7.2), 0xc22a1a, 0x6e1221, z, -6, 6).translate(0, y, 0), plate(almond(6.8, 2.7, 2.7), 0xffc23a, 0xff7a1e, z + .3, -3, 3).translate(0, y - .2, 0), plate(blob(.95, 3), 0x25060f, 0x25060f, z + .6, 0, 1).translate(0, y - .2, 0));
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + Math.PI / 8; trim.push(part(box(.4, 3.4, .5), 0x24132b, { x: Math.sin(a) * 5.6, y: y + Math.cos(a) * 5.6, z: z + .6, rz: -a })); }
      m.add(shine([haze(15, 15, 0xff4a1a, 0, y, z + 5)]));
      for (const s of [-1, 1]) {
        const horn = limb([[s * 19, 52, 9], [s * 38, 65, 12], [s * 49, 88, 8], [s * 47, 108, 3], [s * 40, 119, 0]], t => 11.5 * (1 - t) ** .85 * (1 + .06 * Math.sin(t * 82)) + .15, 0xb99584, 90, 12);
        const root = tone(0x553049), bone = tone(0xd3ac8a), tip = tone(0x3a1f33);
        trim.push(dye(horn, (p, c) => { const t = (p.y - 48) / 71; c.copy(root).lerp(bone, smoothstep(t, .05, .4)).lerp(tip, smoothstep(t, .68, 1)); }));
        cloth.push(...drape(7, 20, 0, 0, 0).map(g => g.rotateY(s * Math.PI / 6).translate(...((([x, z]) => [x, 51, z] as const)(facing(s * Math.PI / 6, s * 1.5, 28.4))))));
      }
    }
  }
  const details = new THREE.Mesh(merge(trim), toonMaterial(0xffffff, { vertexColors: true, emissive: 0x150c1d }));
  if (DETAILED) addOutline(details, keep ? .26 : .2);
  m.add(details, new THREE.Mesh(merge(hot), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  if (cloth.length) {
    const flags = new THREE.Mesh(merge(cloth), toonMaterial(0xffffff, { vertexColors: true, emissive: 0x2a0a14 }));
    flags.material.side = THREE.DoubleSide;
    m.add(flags);
  }
}
