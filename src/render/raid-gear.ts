// 습격 카메라에서 실루엣이 보이도록 테두리까지 면으로 만든다. 움직이는 부분만 분리한다.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { merge, part } from './models';
const ink = 0x281c37,
  gold = 0xffad2d,
  honey = 0xffdf70,
  white = 0xfff6d7,
  blue = 0x394c87,
  mint = 0x1ac7ae,
  red = 0xd63836,
  plum = 0x692236,
  sea = 0x13576e;
const box = (w: number, h: number, d: number, c: number, x: number, y: number, z: number, r = 0.05, rz = 0) =>
  part(new RoundedBoxGeometry(w, h, d, 1, r), c, { x, y, z, rz });
const cyl = (r: number, h: number, c: number, x: number, y: number, z: number, rx = 0, rz = 0, rt = r) =>
  part(new T.CylinderGeometry(rt, r, h, 16), c, { x, y, z, rx, rz });
const ball = (a: number, b: number, d: number, c: number, x: number, y: number, z: number, rz = 0) =>
  part(new T.SphereGeometry(1, 12, 8), c, { sx: a, sy: b, sz: d, x, y, z, rz });
const ring = (r: number, t: number, c: number, x: number, y: number, z: number) =>
  part(new T.TorusGeometry(r, t, 6, 24), c, { x, y, z });
const pi = Math.PI,
  H = pi / 2;
const star = (size: number, c: number, x: number, y: number, z: number) => {
  const s = new T.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i * pi) / 5,
      r = i % 2 ? 0.46 * size : size;
    s[i ? 'lineTo' : 'moveTo'](-Math.sin(a) * r, Math.cos(a) * r);
  }
  s.closePath();
  return part(new T.ExtrudeGeometry(s, { depth: 0.024, bevelEnabled: false }), c, { x, y, z });
};
export function carriage() {
  const parts = [
    box(1.46, 0.43, 1.39, ink, 0, 0.38, 0.05, 0.15),
    box(1.32, 0.36, 1.31, 0xa3542d, 0, 0.53, 0.05, 0.14),
  ];
  for (const d of [-1, 1]) {
    parts.push(
      cyl(0.56, 0.33, ink, 0.78 * d, 0.56, 0, 0, H),
      cyl(0.46, 0.35, 0xad5127, 0.78 * d, 0.56, 0, 0, H),
      cyl(0.22, 0.4, gold, 0.78 * d, 0.56, 0, 0, H),
    );
    parts.push(
      ring(.415, .036, 0xe48736, 0, 0, 0).rotateY(H).translate(.96*d, .56, 0),
      cyl(.152, .44, ink, .78*d, .56, 0, 0, H),
      cyl(.096, .46, honey, .78*d, .56, 0, 0, H),
    );
    for (let i = 0; i < 6; i++) {
      const a = i*pi/3;
      parts.push(cyl(.037, .05, gold, .96*d, .56+.32*Math.sin(a), .32*Math.cos(a), 0, H));
    }
  }
  return merge(parts);
}

export function barrel() {
  const tube = merge([
    cyl(0.51, 1.55, ink, 0, 0, 0, 0, 0, 0.58),
    cyl(0.54, 1.21, blue, 0, -0.04, 0, 0, 0, 0.6),
    cyl(0.59, 0.15, gold, 0, -0.58, 0),
    cyl(0.68, 0.32, ink, 0, 0.6, 0),
    cyl(0.7, 0.17, gold, 0, 0.6, 0),
    ball(0.49, 0.28, 0.49, ink, 0, -0.74, 0),
    cyl(.575, .055, honey, 0, .29, 0),
    cyl(.59, .048, gold, 0, -.34, 0),
    cyl(.56, .05, 0x140f2c, 0, .76, 0),
    ring(.57, .046, honey, 0, 0, 0).rotateX(H).translate(0, .762, 0),
    star(.185, honey, 0, -.03, .55),
    ...[-1, 1].map(d => star(.19, gold, 0, 0, .555).rotateY(d*H)),
  ]);
  return tube.rotateX(-1.08).translate(0, .99, -.18);
}

// 포신 끝 위치를 발사체의 시작점과 공유한다.
export const MUZZLE = { height: 1.59, offset: 1.07 };
export function pillow() {
  const p = new RoundedBoxGeometry(1.29, 0.87, 0.51, 2, 0.23),
    a = p.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i),
      y = a.getY(i),
      z = a.getZ(i);
    a.setXYZ(i, x * (0.81 + 1.7 * y * y), y * (0.82 + 0.69 * x * x), z * (1.23 - 1.55 * x * x - 1.7 * y * y));
  }
  const pillow = merge([
    part(p, white),
    part(p.clone(), ink, { sx: 1.095, sy: 1.14, sz: 0.68, z: -0.09 }),
    part(p.clone(), 0x73bceb, { sx: 1.05, sy: 1.07, sz: 0.76, z: -0.055 }),
    star(0.228, 0xbc6622, 0, 0, 0.31),
    star(0.179, gold, 0, 0, 0.338),
  ]);
  return pillow.rotateZ(-.16).rotateX(-.59);
}
export function clock() {
  const p = [
    cyl(0.86, 0.45, ink, 0, 1, 0, H),
    cyl(0.8, 0.49, red, 0, 1, 0, H),
    ring(0.692, 0.084, red, 0, 1, 0.247),
    ring(0.6, 0.048, ink, 0, 1, 0.25),
    cyl(0.59, 0.055, white, 0, 1, 0.249, H),
    box(0.114, 0.5, 0.045, ink, -0.112, 1.155, 0.31, 0.02, 0.63),
    box(0.11, 0.41, 0.05, ink, 0.135, 1.09, 0.31, 0.02, -0.94),
    ball(0.096, 0.096, 0.058, red, 0, 1, 0.34),
    ring(.771, .026, 0xff9554, 0, 1, .24),
    ring(.68, .052, plum, 0, 1, -.24),
    cyl(.595, .05, 0x9b2538, 0, 1, -.25, H),
    star(.26, gold, 0, 1, -.3),
    ball(.052,.052,.044,honey,0,1,.39),
  ];
  for (let i = 0; i < 12; i++)
    p.push(
      box(
        0.048,
        i % 3 ? 0.072 : 0.128,
        0.026,
        plum,
        Math.sin((i * pi) / 6) * 0.491,
        1 + Math.cos((i * pi) / 6) * 0.491,
        0.29,
        0.01,
        (-i * pi) / 6,
      ),
    );
  for (const d of [-1, 1])
    p.push(
      ball(.39, .31, .33, ink, .62 * d, 1.78, 0, -d * .65),
      ball(.37, .29, .32, gold, .62 * d, 1.82, 0, -d * .65),
      ball(.175,.068,.19,plum,d*.61,.075,0),
      cyl(.046,.16,honey,.78*d,2.01,0,0,-d*.65),
      ball(0.36, 0.28, 0.31, gold, 0.62 * d, 1.81, 0.044, -d * 0.65),
      box(0.82, 0.11, 0.57, ink, 0.56 * d, 1.7, 0.052, 0.05, -d * 0.65),
      box(0.19, 0.48, 0.21, ink, d * 0.51, 0.22, 0, 0.05, d * 0.49),
      ball(0.15, 0.09, 0.13, honey, 0.55 * d, 1.94, 0.25, -d * 0.6),
    );
  return merge(p);
}
export function hammer() {
  return merge([
    cyl(.049, .36, ink, 0, .17, 0),
    box(.29, .15, .19, plum, 0, .36, 0),
    box(.22, .11, .2, gold, 0, .385, 0),
  ]);
}
export function fanBody() {
  return merge([
    cyl(0.72, 0.26, ink, 0, 0.14, 0.18),
    cyl(0.64, 0.25, mint, 0, 0.26, 0.18, 0, 0, 0.47),
    cyl(.18, 1.08, sea, 0, .83, 0),
    cyl(.207, .105, gold, 0, .58, 0),
    cyl(.26, .17, ink, 0, .42, 0, 0, 0, .2),
    box(0.38, 0.11, 0.22, gold, 0, 0.37, 0.58),
  ]);
}
export function fanHead() {
  return merge([
    cyl(0.99, 0.29, ink, 0, 0, 0.05, H),
    cyl(0.92, 0.31, sea, 0, 0, 0.05, H),
    ring(0.88, 0.09, mint, 0, 0, -0.083),
    ring(0.8, 0.035, ink, 0, 0, -0.11),
    ring(.845, .049, sea, 0, 0, -.284),
    ring(.625, .017, mint, 0, 0, -.298),
    ...Array.from({length: 6}, (_, i) => cyl(.019, .68, sea, 0, .52, -.30).rotateZ(i*pi/3)),
    cyl(.242, .21, ink, 0, 0, -.28, H),
    cyl(.2, .12, gold, 0, 0, -.38, H),
    cyl(.72, .14, mint, 0, 0, .185, H, 0, .54),
    cyl(.46, .22, sea, 0, 0, .27, H, 0, .32),
    ring(.315,.035,gold,0,0,.375),
    star(.187,honey,0,0,.38),
    ball(0.074, 0.074, 0.05, honey, 0.05, 0.055, -0.429),
  ]);
}
export function fanBlades() {
  const p = [];
  for (let i = 0; i < 3; i++) {
    const a = (i * pi * 2) / 3 + 0.2;
    p.push(
      merge([
        ball(0.247, 0.363, 0.062, 0x67f8d5, 0.09, 0.448, -0.075, -0.45),
        ball(0.118, 0.233, 0.024, white, 0.16, 0.49, -0.119, -0.46),
      ]).rotateZ(a),
    );
  }
  return merge(p);
}
// 소파만 실제 지형 칸 길이(미터)를 그대로 받는다.
export function sofa(l: number) {
  const p = [
    box(l, 1.5, 3.28, ink, 0, 0.81, 0, 0.51),
    box(l, 2.86, 1.35, ink, 0, 1.46, 1.18, 0.59),
    box(l - 0.26, 2.7, 1.24, plum, 0, 1.62, 1.17, 0.56),
  ];
  const n = Math.max(1, Math.round((l - 2.3) / 2.81)),
    w = Math.max(0.6, (l - 2.3) / n);
  for (let i = 0; i < n; i++) {
    const x = -l * 0.5 + 1.15 + w * (i + 0.5);
    p.push(
      box(w - 0.04, 1.42, 2.53, plum, x, 1.25, -0.5, 0.46),
      box(w - 0.22, 1.2, 2.19, 0xe8553c, x, 1.46, -0.49, 0.51),
      box(w - 0.07, 2.23, 1.33, 0xb32838, x, 2.05, 1.05, 0.46),
      ball(0.15, 0.054, 0.15, plum, x, 2.06, -0.55),
    );
  }
  for (const d of [-1, 1]) {
    const x = d * (l / 2 - 0.65);
    p.push(
      box(1.48, 2.23, 3.88, ink, x, 1.12, 0, 0.68),
      box(1.29, 2.22, 3.59, 0xc1322d, x, 1.27, 0, 0.62),
      cyl(0.51, 0.19, gold, x, 1.42, -1.92, H),
      cyl(0.38, 0.21, plum, x, 1.42, -1.92, H),
      box(1.35, 0.18, 0.28, gold, x, 2.23, -1.1),
    );
  }
  if (l > 5)
    p.push(
      box(1.69, 1.61, 0.74, 0xffc74f, -l * 0.5 + 2.02, 2.42, -0.21, 0.35, 0.28)
        .rotateX(-0.39)
        .translate(0, 0.05, 0.94),
    );
  return merge(p);
}
export const NOZZLES = 4,
  NOZZLE_ANGLE = 0.51,
  NOZZLE_RADIUS = 1.04,
  NOZZLE_HEIGHT = 1.89;
export function sprinklerBase() {
  return merge([
    cyl(0.73, 0.26, ink, 0, 0.16, 0),
    cyl(0.65, 0.23, blue, 0, 0.33, 0, 0, 0, 0.46),
    cyl(.37, .57, sea, 0, .685, 0),
    cyl(0.39, 0.23, gold, 0, 0.96, 0),
    cyl(.31, .44, 0x54bcdc, 0, 1.18, 0),
    cyl(.47, .106, sea, 0, .47, 0),
    cyl(.41, .075, honey, 0, .88, 0),
    ...Array.from({ length: 8 }, (_,i) => cyl(.048,.05,gold,.568,.353,0).rotateY(i*pi/4)),
  ]);
}
export function sprinkler() {
  const p = [
    ball(0.51, 0.44, 0.51, ink, 0, 1.54, 0),
    ball(0.43, 0.47, 0.43, 0x1687de, 0, 1.57, 0),
    ball(0.128, 0.06, 0.16, 0x7cffff, -0.12, 2.00, 0.05),
  ];
  for (let i = 0; i < NOZZLES; i++) {
    const arm = merge([
      cyl(0.17, 0.73, ink, 0.61, 1.52, 0, 0, H),
      cyl(0.185, 0.35, gold, 0.57, 1.52, 0, 0, H),
      cyl(0.274, 0.34, ink, 0.87, 1.59, 0, 0, -0.52),
      cyl(.25,.067,honey,.937,1.70,0,0,-.52),
      cyl(0.21, 0.19, 0x189eed, 0.949, 1.726, 0, 0, -0.52),
      ball(0.145, 0.21, 0.145, 0x83faff, NOZZLE_RADIUS, NOZZLE_HEIGHT, 0, -0.55),
    ]);
    p.push(arm.rotateY((i * 2 * pi) / NOZZLES + NOZZLE_ANGLE));
  }
  return merge(p);
}
