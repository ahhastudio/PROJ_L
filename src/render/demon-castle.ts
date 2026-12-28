// 마왕성에 얹는 조각: 하품하는 마왕의 얼굴을 한 성문, 창·깃발·용암 틈이 있는 성벽, 기와지붕을 쓴 탑.
// 발광부까지 같은 조각에 매달아 무너질 때 벽과 함께 움직인다. 단위는 구운 조각(prop-assets)의 좌표다.
import * as THREE from 'three';
import { DETAILED } from './art-direction';
import { pennant } from './heraldry';
import { box, cone, cyl, limb, merge, part } from './models';
import { addOutline, toonMaterial } from './toon';

const { smoothstep, lerp } = THREE.MathUtils;
const IRON = 0x241831, GOLD = 0xffb638, IVORY = 0xffedbe, CLOTH = 0xb51f3c;
const bell = (v: number, at: number, w: number): number => Math.exp(-(((v - at) / w) ** 2));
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

const MOUTH = 9.4, MOUTH_Y = 7;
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

/** 성문 조각과 함께 무너지는 도깨비 가면. 성벽과 연결된 바탕 위에 깎은 돌과 발광부를 겹친다. */
export function demonFacade(gate: THREE.Mesh): void {
  const work: THREE.BufferGeometry[] = [], paint: THREE.BufferGeometry[] = [];
  const ink = 0x21132e;
  // 입 안쪽만 빛나게 두고, 턱과 이빨은 그림자가 지는 실제 두께를 준다.
  for (const [k, low, high] of [[1.1, 0x521330, ink], [.91, 0xea3620, 0x941329], [.72, 0xff961c, 0xfe4118], [.48, 0xffed8c, 0xff9d22]] as const) {
    paint.push(plate(arch(MOUTH * k), low, high, 10 + (1 - k) * 3, 1, MOUTH_Y + MOUTH * k));
  }
  const head = new THREE.Shape();
  head.moveTo(10, 0);
  head.lineTo(16, 0); head.lineTo(21, 15); head.lineTo(20, 31);
  head.bezierCurveTo(17, 45, -17, 45, -20, 31);
  head.lineTo(-21, 15); head.lineTo(-16, 0); head.lineTo(-10, 0);
  head.lineTo(-10, 7); head.absarc(0, 7, 10, Math.PI, 0, true);
  head.closePath();
  const relief = new THREE.Mesh(part(new THREE.ExtrudeGeometry(head, {
    depth: 8.5, bevelSegments: 1, bevelThickness: 2.5, bevelSize: 1.2, curveSegments: 16,
  }), 0x755d90, { z: 2 }), gate.material);
  // 윗니 사이를 넓게 비워 멀리서도 문이 읽힌다.
  for (const s of [-1, 1]) {
    for (const [x, y, length, width] of [[2.15, 16.1, 3.6, 1.65], [6.5, 14, 8, 2.15]] as const) {
      work.push(limb([[s*x, y, 12], [s*x, y-length*.5, 13], [s*(x-width*.7), y-length, 13.5]],
        t => width*(1-t*t)+.05, IVORY, 12, 10));
    }
    work.push(limb([[s*8, 0, 13], [s*7.6, 3, 14], [s*6.3, 5, 14]], t => 1.85*(1-t*t)+.05, IVORY, 9, 10));
    // 한 쌍의 뿔과 금테. 뿌리는 눈꼬리보다 뒤에 둔다.
    work.push(limb([[s*13, 29, 4], [s*24, 33, 5], [s*31, 45, 4], [s*26, 59, 2]],
      t => 7.4*(1-t**1.55)+.06, IVORY, 24, 12));
    for (const [x,y,r,thickness] of [[19,31,6.9,1.35], [22,32.4,6.35,.58]] as const)
      work.push(part(new THREE.TorusGeometry(r, thickness, 8, 24), GOLD, { x: s*x, y, z: 5, ry: s*1.1, rx: -Math.PI/2 }));
    // 눈썹과 광대는 성벽과 같은 돌을 깎은 부조. 돌출부는 한 덩어리라 줄눈이 없다.
    const block = (points: number[][], color: number, front: number, bevel: number): void => {
      const shape = new THREE.Shape(points.map(([x,y]) => new THREE.Vector2(s*x,y)));
      work.push(part(new THREE.ExtrudeGeometry(shape, {
        depth: front - 12 - bevel, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1,
      }), color, { z: 12 }));
    };
    block([[6.6,18.9],[12,19.7],[18.5,23.2],[17,17.3],[12.4,15.3]], 0x92789e, 15, .55);
    block([[1.5,26],[1.5,28.1],[9,31.8],[8.2,30],[18,33.1],[15.4,29.2],[2.8,24]], 0xac92c0, 16.2, .8);
    // 아치의 쐐기돌과 문기둥
    for (let i = 0; i < 3; i++) {
      const a = i*.49, b = a+.43;
      const at = (r: number, angle: number) => [r*Math.cos(angle), MOUTH_Y+r*Math.sin(angle)];
      block([at(9.2,a), at(11.65,a), at(11.65,b), at(9.2,b)], 0x9d829c, 15.6, .24);
      block([[9.2, i*2.32], [11.65, i*2.32], [11.65, i*2.32+1.84], [9.2, i*2.32+1.84]], 0x967895, 15.4, .18);
    }
    const oval = (x: number, y: number, rx: number, ry: number, color: number, z: number): void => {
      paint.push(part(new THREE.ShapeGeometry(blob(rx,ry), 20), color, { x: s*x, y, z }));
    };
    // 눈구멍과 치켜뜬 눈. 처음 클로즈업에서도 양쪽 동공을 모두 보인다.
    const eye = (k: number, color: number, z: number) => {
      const shape = new THREE.Shape();
      shape.moveTo(-6*s, -2);
      shape.quadraticCurveTo(0, .48, 6.6*s, 4.15);
      shape.bezierCurveTo(6.2*s, -2, 2*s, -5.9, -6*s, -2);
      paint.push(part(new THREE.ShapeGeometry(shape, 24), color, { x: 8.1*s, y: 24.3, sx: k, sy: k, z }));
    };
    eye(1.21, ink, 13.4);
    eye(1.05, 0xf04a26, 13.55);
    eye(.94, 0xffdd41, 13.7);
    oval(7.95, 22.98, 1.93, 1.88, 0xfff3a1, 13.8);
    oval(7.85, 23.13, .92, 2.19, ink, 13.9);
    oval(7.08, 23.75, .54, .54, 0xfffefa, 14);
    // 금 테두리를 두른 턱 장식
    work.push(part(cyl(3.6,4,3,10), IRON, { x: s*18, y: 12, z: 13, rx: Math.PI/2 }),
      part(new THREE.TorusGeometry(3.3,.65,8,16), GOLD, { x: s*18, y: 12, z: 14.5 }),
      part(cone(1.95,5,6), IVORY, { x: s*18.5, y: 12, z: 16, rx: Math.PI/2, rz: -s*.36 }));
  }
  // 이마의 붉은 마름모와 세 갈래 왕관
  for (const x of [-1,0,1]) {
    const h = x ? 9 : 13;
    work.push(part(cone(4,h,4), GOLD, { x: x*9, y: 38+h*.42, z: 7, rz: -x*.48, ry: Math.PI/4 }));
  }
  for (const [r,z,color] of [[5,14,ink],[4.45,14.6,GOLD],[3.4,15.5,0xe51e48]] as const)
    work.push(part(new THREE.OctahedronGeometry(r), color, { y: 36, z, sy: 1.38, sz: .5 }));
  work.push(part(new THREE.OctahedronGeometry(2.45), 0xa386b1, { y: 18.75, z: 14.35, sy: 1.46, sz: .92 }));
  addOutline(relief, .29);
  const mask = new THREE.Mesh(merge(work), toonMaterial(0xffffff, { vertexColors: true, emissive: 0x251324 }));
  if (DETAILED) mask.material.defines!.INK_GATE_RELIEF = 1;
  addOutline(mask, .32);
  gate.add(relief, mask, new THREE.Mesh(merge(paint), new THREE.MeshBasicMaterial({ vertexColors: true })));
}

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
        trim.push(limb([[s * 19, 52, 9], [s * 38, 65, 12], [s * 49, 88, 8], [s * 47, 108, 3], [s * 40, 119, 0]],
          t => 11.5 * (1 - t ** 1.4) + .15, IVORY, 26, 12));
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
