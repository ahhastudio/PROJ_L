// 도감(public/assets/relics)의 색과 실루엣을 따른 입체 소품. 단위 cm, 정면 +Z.
import * as THREE from 'three';
import { box, cyl, ico, merge, part } from './models';

type Geo = THREE.BufferGeometry;
type Point = [number, number];
const gold = 0xffb62e,
  brass = 0xb65322,
  lemon = 0xffed90,
  steel = 0x758db7,
  ice = 0xc1eeff;
const white = 0xfff9e0,
  ink = 0x291d3e,
  iron = 0x443957,
  wood = 0x773736,
  wrap = 0xb8542e;
const red = 0xeb254b,
  sky = 0x35ceff,
  jade = 0x08c99b,
  plum = 0x933dee,
  blue = 0x255dd4;

function block(c: number, w: number, h: number, d: number, x = 0, y = 0, z = 0, rz = 0) {
  return part(box(w, h, d), c, { x, y, z, rz });
}
function rod(c: number, r: number, h: number, y: number, x = 0, z = 0, rt = r) {
  return part(cyl(rt, r, h, 8), c, { x, y, z });
}
function stone(c: number, r: number, x: number, y: number, z: number, sy = 1, sz = 1) {
  return part(ico(r), c, { x, y, z, sy, sz });
}
function ring(c: number, r: number, tube: number, y = 0, z = 0, rx = 0) {
  return part(new THREE.TorusGeometry(r, tube, 5, 14), c, { y, z, rx });
}
/** 윤곽을 두께가 있는 칼날·깃털·장식으로 만든다. */
function plate(c: number, depth: number, z: number, points: Point[], side = 1) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x * side, y)));
  return part(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), c, { z: z - depth / 2 });
}
function diamond(c: number, x: number, y: number, z: number, r: number, h = r * 1.25) {
  return part(new THREE.OctahedronGeometry(r), c, { x, y, z, sy: h / r, sz: 0.65 });
}
function jewel(c: number, x: number, y: number, z: number, r: number) {
  return [
    diamond(gold, x, y, z, r),
    diamond(c, x, y, z + r * 0.32, r * 0.8),
    diamond(white, x - r * 0.23, y + r * 0.33, z + r * 0.61, r * 0.16),
  ];
}
function pair(fn: (side: number) => Geo[]): Geo[] {
  return [...fn(-1), ...fn(1)];
}
function shaft(h: number, c = wood, edge = gold) {
  const pieces = [rod(c, 3.7, h, h / 2), rod(edge, 4.8, 5, 3), rod(edge, 5, 5, h - 3)];
  for (let i = 0; i < 4; i++)
    pieces.push(
      rod(c === wood ? wrap : iron, 4, 3, 0)
        .rotateZ(0.23)
        .translate(0, 10 + i * 6, 0),
    );
  return pieces;
}
function blade(giant: boolean) {
  const h = giant ? 191 : 134,
    w = giant ? 19 : 9,
    b = giant ? 46 : 36;
  return [
    ...shaft(b, iron),
    ...jewel(giant ? jade : gold, 0, 6, 2, 6),
    plate(giant ? iron : steel, 7, 0, [
      [-w, b],
      [-w, h - 35],
      [0, h],
      [w, h - 35],
      [w, b],
    ]),
    ...pair((s) => [
      plate(
        ice,
        1,
        4.3,
        [
          [w, b],
          [w, h - 35],
          [0, h],
          [w - 5, h - 37],
          [w - 5, b],
        ],
        s,
      ),
      plate(
        gold,
        10,
        0,
        [
          [0, b - 7],
          [w + 7, b - 3],
          [w + 15, b + 13],
          [w - 4, b + 6],
          [0, b + 6],
        ],
        s,
      ),
    ]),
    block(giant ? sky : white, 2, h - b - 38, 2, 0, (h + b - 18) / 2, 4.5),
    ...jewel(giant ? sky : red, 0, b, 6, giant ? 14 : 10),
    ...(giant ? [79, 95, 111, 127].map((y) => block(sky, 14, 2.5, 2, 4, y, 4, 0.72)) : []),
  ];
}
function dagger(echo: boolean) {
  const gem = echo ? plum : jade;
  return [
    ...shaft(24, echo ? iron : wood),
    block(echo ? iron : gold, 35, 5, 7, 0, 24),
    plate(ice, 6, 0, [
      [-10, 24],
      [-10, 43],
      [-3, 59],
      [14, 74],
      [7, 49],
      [10, 24],
    ]),
    plate(gem, 2, 3, [
      [-6, 24],
      [-3, 45],
      [12, 71],
      [4, 47],
      [8, 24],
    ]),
    ...pair((s) => [
      plate(
        echo ? plum : jade,
        5,
        0,
        echo
          ? [
              [8, 22],
              [24, 29],
              [31, 55],
              [17, 42],
            ]
          : [
              [6, 23],
              [19, 24],
              [26, 41],
              [14, 32],
            ],
        s,
      ),
      plate(
        white,
        1,
        3,
        [
          [12, 26],
          [21, 29],
          [echo ? 30 : 24, echo ? 52 : 39],
        ],
        s,
      ),
    ]),
    ...jewel(echo ? jade : sky, 0, 25, 5, 8),
  ];
}
function spear(beast: boolean) {
  const h = beast ? 147 : 161;
  return [
    ...shaft(h, beast ? iron : wood),
    plate(iron, 8, 0, [
      [-6, h],
      [0, h + 63],
      [13, h + 13],
      [7, h - 2],
    ]),
    plate(ice, 2, 4, [
      [-9, h + 9],
      [0, h + 63],
      [0, h + 18],
      [5, h + 8],
    ]),
    ...(beast
      ? pair((s) => [
          plate(
            brass,
            10,
            0,
            [
              [0, h - 12],
              [21, h - 3],
              [30, h + 16],
              [10, h + 6],
              [0, h + 9],
            ],
            s,
          ),
          plate(
            white,
            6,
            1,
            [
              [13, h + 2],
              [30, h + 16],
              [24, h + 2],
            ],
            s,
          ),
        ])
      : [
          plate(red, 3, 1, [
            [0, h - 2],
            [-19, h],
            [-39, h - 17],
            [-57, h - 15],
            [-39, h - 28],
            [-16, h - 12],
            [0, h - 10],
          ]),
        ]),
    ...jewel(beast ? red : gold, 0, h, 6, 9),
  ];
}
function axe(pick: boolean) {
  const y = pick ? 88 : 131;
  return [
    ...shaft(y + 13),
    block(brass, 23, 26, 16, 0, y),
    ...pair((s) => {
      if (pick && s > 0)
        return [
          plate(gold, 13, 0, [
            [9, y + 12],
            [29, y + 8],
            [40, y - 14],
            [23, y - 18],
            [9, y - 6],
          ]),
        ];
      return [
        plate(
          steel,
          10,
          0,
          pick
            ? [
                [7, y + 11],
                [27, y + 8],
                [45, y - 6],
                [51, y - 24],
                [29, y - 9],
                [6, y - 6],
              ]
            : [
                [8, y + 8],
                [35, y + 26],
                [42, y],
                [34, y - 26],
                [8, y - 8],
              ],
          s,
        ),
        plate(
          ice,
          11,
          0,
          pick
            ? [
                [27, y + 8],
                [45, y - 6],
                [51, y - 24],
                [37, y - 7],
              ]
            : [
                [35, y + 26],
                [42, y],
                [34, y - 26],
                [34, y],
                [30, y + 18],
              ],
          s,
        ),
      ];
    }),
    ...jewel(pick ? jade : ice, 0, y, 10, 10),
  ];
}
function hammer(kind: 'smith' | 'storm' | 'king') {
  const king = kind === 'king',
    storm = kind === 'storm',
    y = king ? 84 : storm ? 96 : 76;
  return [
    ...shaft(y, storm ? ink : wood),
    block(king ? brass : iron, 42, 29, 22, 0, y),
    ...pair((s) => [
      ...(kind === 'smith' && s === 1
        ? [
            plate(steel, 16, 0, [
              [10, y + 9],
              [37, y + 3],
              [37, y - 10],
              [10, y - 9],
            ]),
          ]
        : [block(king ? gold : steel, 15, 35, 27, s * 24, y), block(king ? lemon : ice, 15, 5, 28, s * 24, y + 11)]),
      stone(king ? red : gold, 2.6, s * 11, y + 10, 12),
    ]),
    ...(storm
      ? [
          plate(sky, 3, 12, [
            [-2, y + 17],
            [11, y + 17],
            [2, y + 3],
            [11, y + 3],
            [-9, y - 17],
            [-2, y - 3],
            [-10, y - 3],
          ]),
        ]
      : jewel(king ? sky : gold, 0, y, 12, king ? 13 : 6)),
    ...(king ? jewel(sky, 0, 6, 3, 7) : []),
  ];
}
function staff(frost: boolean) {
  const h = frost ? 152 : 169;
  const parts = shaft(h, frost ? blue : wood);
  if (frost) {
    for (let i = 0; i < 9; i++)
      parts.push(
        plate(ice, 8, 0, [
          [-9, 16],
          [0, 35],
          [8, 15],
        ])
          .rotateZ((i * 2 * Math.PI) / 9)
          .translate(0, h, 0),
      );
    parts.push(ring(steel, 19, 5, h), stone(sky, 17, 0, h, 1), diamond(white, -3, h + 4, 16, 6));
  } else {
    parts.push(
      plate(red, 10, 0, [
        [-13, h - 8],
        [-20, h + 21],
        [-8, h + 12],
        [1, h + 44],
        [9, h + 17],
        [18, h + 27],
        [18, h],
        [0, h - 8],
      ]),
      ...pair((s) =>
        [0, 1, 2].map((i) =>
          plate(
            i === 1 ? red : gold,
            5,
            i * 2,
            [
              [2, h - 5],
              [24 - i * 3, h + i * 8],
              [40 - i * 4, h + 12 + i * 10],
              [28 - i * 5, h - 8 + i * 10],
              [5, h - 11],
            ],
            s,
          ),
        ),
      ),
      ...jewel(gold, 0, h + 9, 10, 13),
      diamond(white, 0, h + 11, 19, 5),
    );
  }
  return parts;
}
function bow(tree: boolean) {
  const c = tree ? gold : jade;
  return [
    ...pair((s) => [
      plate(
        tree ? brass : iron,
        9,
        0,
        [
          [0, 0],
          [22, 22],
          [28, 55],
          [10, 78],
          [-12, 88],
          [1, 65],
          [8, 37],
          [-8, 9],
        ].map(([x, y]): Point => [x, s * y]),
        1,
      ),
      plate(
        c,
        4,
        5,
        [
          [1, 0],
          [18, 19],
          [23, 55],
          [6, 75],
          [13, 50],
          [10, 28],
          [-6, 4],
        ].map(([x, y]): Point => [x, s * y]),
      ),
      ...(tree
        ? [0, 1, 2].map((i) =>
            plate(i === 1 ? jade : 0x93e653, 4, 8, [
              [15, s * (24 + i * 13)],
              [38 - i * 4, s * (36 + i * 15)],
              [28 - i * 3, s * (20 + i * 13)],
            ]),
          )
        : [
            plate(jade, 10, 2, [
              [11, s * 22],
              [34, s * 22],
              [43, s * 39],
              [30, s * 35],
              [25, s * 52],
              [16, s * 41],
            ]),
            diamond(lemon, 27, s * 32, 8, 3),
          ]),
    ]),
    block(white, 1.3, 176, 1.3, -12),
    ...jewel(tree ? jade : red, 0, 0, 8, 14),
  ];
}
function banner() {
  return [
    ...shaft(200),
    diamond(gold, 0, 204, 0, 10),
    plate(red, 4, 0, [
      [0, 191],
      [36, 201],
      [74, 187],
      [99, 190],
      [86, 165],
      [95, 132],
      [55, 149],
      [25, 144],
      [0, 135],
    ]),
    plate(gold, 1, 2.4, [
      [0, 143],
      [25, 152],
      [55, 156],
      [95, 132],
      [55, 149],
      [25, 144],
      [0, 135],
    ]),
    plate(lemon, 2, 3, [
      [23, 182],
      [41, 168],
      [55, 186],
      [62, 169],
      [77, 178],
      [69, 159],
      [35, 160],
    ]),
  ];
}
function twinMoons() {
  return pair((s) =>
    [
      ...shaft(35, iron),
      plate(
        steel,
        6,
        0,
        [
          [-6, 32],
          [-20, 50],
          [-19, 74],
          [-7, 97],
          [-10, 69],
          [6, 33],
        ],
        s,
      ),
      plate(
        ice,
        1,
        4,
        [
          [-5, 35],
          [-12, 57],
          [-7, 97],
          [-3, 66],
          [8, 34],
        ],
        s,
      ),
      ...jewel(sky, 0, 34, 4, 8),
    ].map((p) => p.rotateZ(-s * 0.49).translate(-s * 17, 0, s * 5)),
  );
}
function mace() {
  return [
    ...shaft(84, iron),
    stone(iron, 26, 0, 89, 0),
    ...Array.from({ length: 6 }, (_, i) =>
      plate(ink, 13, 0, [
        [-12, 18],
        [0, 38],
        [12, 18],
      ])
        .rotateZ((i * Math.PI) / 3)
        .translate(0, 89, 0),
    ),
    ...jewel(0xff6500, 0, 89, 20, 12),
    ...pair((s) => [block(red, 4, 26, 4, s * 12, 100, 17, -s * 0.68)]),
  ];
}

function crown(royal: boolean) {
  const parts = [ring(brass, 23, 5, 5, 0, Math.PI / 2), ring(gold, 23, 5, 11, 0, Math.PI / 2)];
  for (let i = 0; i < 7; i++) {
    const h = i === 0 ? 40 : 26;
    parts.push(
      plate(gold, 4, 22, [
        [-12, 11],
        [0, h],
        [12, 11],
      ]).rotateY((i * 2 * Math.PI) / 7),
      stone(i === 0 ? red : jade, 4, 0, 10, 27).rotateY((i * 2 * Math.PI) / 7),
    );
  }
  parts.push(...jewel(red, 0, 27, 24, 10));
  if (royal)
    parts.push(
      ...pair((s) => [
        plate(
          white,
          5,
          24,
          [
            [7, 11],
            [22, 18],
            [27, 34],
            [14, 26],
          ],
          s,
        ),
      ]),
      ...jewel(blue, 0, 12, 29, 8),
    );
  return parts;
}
function helm(black: boolean) {
  return [
    stone(black ? iron : steel, 28, 0, 25, 0, 1.09),
    ...pair((s) => [
      plate(
        black ? ink : iron,
        14,
        16,
        [
          [1, 11],
          [9, 0],
          [24, 6],
          [28, 43],
          [2, 33],
        ],
        s,
      ),
      plate(
        red,
        3,
        24,
        [
          [4, 22],
          [22, 29],
          [17, 22],
          [5, 18],
        ],
        s,
      ),
      plate(
        black ? plum : gold,
        4,
        25,
        [
          [0, 28],
          [27, 39],
          [25, 31],
          [0, 23],
        ],
        s,
      ),
      plate(
        black ? iron : white,
        11,
        2,
        black
          ? [
              [17, 34],
              [38, 66],
              [34, 32],
              [25, 19],
            ]
          : [
              [18, 34],
              [34, 45],
              [39, 61],
              [42, 38],
              [22, 23],
            ],
        s,
      ),
    ]),
    diamond(black ? steel : gold, 0, 32, 25, 9, 25),
    diamond(black ? plum : red, 0, 35, 31, 6),
  ];
}
function glove(frost: boolean) {
  const c = frost ? steel : blue;
  return [
    block(frost ? white : iron, 40, 16, 27, 0, 8),
    block(c, 33, 29, 22, 0, 29),
    ...[0, 1, 2, 3].flatMap((i) => {
      const x = i * 9 - 13,
        y = 47 - Math.abs(i - 1) * 3;
      return [block(c, 8, 16, 19, x, y), diamond(frost ? ice : sky, x, y + 8, 3, 6, frost ? 14 : 7)];
    }),
    block(c, 12, 25, 16, -19, 30, 5, 0.5),
    ...(frost
      ? jewel(sky, 0, 31, 13, 14)
      : [
          plate(lemon, 3, 13, [
            [-3, 45],
            [12, 45],
            [1, 31],
            [11, 32],
            [-11, 11],
            [-3, 25],
            [-12, 25],
          ]),
        ]),
  ];
}
function boots() {
  return pair((s) =>
    [
      block(iron, 24, 8, 37, 0, 4, 7),
      block(wood, 22, 16, 32, 0, 13, 6),
      stone(gold, 12, 0, 13, 19, 0.8),
      rod(wood, 11, 32, 31, 0, 0, 14),
      rod(gold, 15, 8, 45),
      plate(
        ice,
        6,
        6,
        [
          [8, 17],
          [23, 26],
          [18, 26],
          [25, 37],
          [20, 35],
          [21, 46],
          [9, 32],
        ],
        s,
      ),
      ...jewel(jade, 0, 26, 12, 6),
    ].map((p) => p.rotateY(s * 0.18).translate(s * 13, 0, 5 * s)),
  );
}
function shield() {
  return [
    plate(steel, 10, 0, [
      [-42, 26],
      [0, 47],
      [42, 26],
      [34, -18],
      [0, -53],
      [-34, -18],
    ]),
    plate(blue, 5, 6, [
      [-35, 23],
      [0, 39],
      [35, 23],
      [28, -16],
      [0, -44],
      [-28, -16],
    ]),
    ...pair((s) => [
      plate(
        lemon,
        3,
        10,
        [
          [0, 0],
          [29, 16],
          [23, 5],
          [13, 4],
          [21, 1],
          [6, -8],
        ],
        s,
      ),
      ...[20, -12].map((y) => stone(white, 3, s * (y > 0 ? 37 : 32), y, 6)),
    ]),
    diamond(gold, 0, 0, 12, 15, 37),
    ...jewel(red, 0, 7, 19, 11),
  ];
}
function cloak() {
  return [
    plate(steel, 12, 0, [
      [-23, 63],
      [0, 53],
      [23, 63],
      [20, 31],
      [38, 1],
      [7, 8],
      [-15, 0],
      [-35, 4],
      [-20, 29],
    ]),
    plate(white, 4, 7, [
      [-22, 61],
      [-5, 51],
      [-11, 27],
      [-28, 8],
      [-19, 33],
    ]),
    plate(ice, 4, 7, [
      [0, 51],
      [19, 59],
      [11, 23],
      [15, 13],
      [-12, 9],
    ]),
    plate(gold, 2, 10, [
      [-30, 9],
      [-13, 6],
      [14, 13],
      [31, 7],
      [16, 17],
      [-14, 11],
    ]),
    ...jewel(blue, 0, 48, 12, 12),
  ];
}
function tome(holy: boolean) {
  const c = holy ? white : iron,
    edge = holy ? gold : plum;
  return [
    block(lemon, 44, 56, 12),
    block(edge, 7, 60, 19, -22),
    ...pair((s) => [block(c, 47, 61, 4, 0, 0, s * 8), block(edge, 47, 4, 3, 0, s * 24, 11)]),
    plate(red, 3, 7, [
      [6, -20],
      [16, -20],
      [16, -38],
      [11, -35],
      [6, -38],
    ]),
    ...(holy
      ? [
          ...pair((s) => [
            plate(
              gold,
              4,
              13,
              [
                [2, 4],
                [25, 19],
                [20, 6],
                [13, 4],
                [20, 3],
                [6, -4],
              ],
              s,
            ),
          ]),
          ...jewel(blue, 0, 0, 14, 10),
          ring(gold, 8, 2, 17, 13).scale(1, 0.6, 1).translate(0, 7, 0),
        ]
      : [
          plate(ink, 4, 13, [
            [-25, 0],
            [0, 15],
            [25, 0],
            [0, -15],
          ]),
          diamond(red, 0, 0, 16, 19, 10),
          stone(ink, 6, 0, 0, 27, 1.4),
          stone(white, 2, 3, 3, 31),
        ]),
  ];
}
function band(kind: 'hawk' | 'gold' | 'mana') {
  const mana = kind === 'mana',
    hawk = kind === 'hawk';
  return [
    ring(mana ? plum : hawk ? steel : gold, 15, 5),
    ...(mana
      ? [
          ring(gold, 16, 2, 0, 5),
          ring(gold, 16, 2, 0, -5),
          ...pair((s) => [diamond(plum, s * 15, 0, 6, 4), diamond(ice, s * 15, 0, 8, 2)]),
        ]
      : []),
    ...pair((s) => [block(lemon, 5, 10, 9, 12 * s, 9, 1, -s * 0.6)]),
    ...(hawk
      ? [
          diamond(gold, 0, 16, 4, 17, 10),
          stone(0xff7820, 9, 0, 16, 10),
          diamond(ink, 0, 16, 18, 4, 8),
          diamond(white, -3, 20, 18, 2),
          ...pair((s) => [
            plate(
              lemon,
              3,
              4,
              [
                [10, 12],
                [23, 24],
                [19, 13],
              ],
              s,
            ),
          ]),
        ]
      : jewel(mana ? sky : jade, 0, 15, 6, 11)),
  ];
}
function necklace(kind: 'sun' | 'sage' | 'fang') {
  const sun = kind === 'sun',
    fang = kind === 'fang';
  const parts = [ring(fang ? wood : sun ? gold : steel, 20, 3, 18), ...pair((s) => [stone(gold, 5, s * 17, 8, 1)])];
  if (sun) {
    for (let i = 0; i < 8; i++)
      parts.push(
        plate(gold, 4, 5, [
          [-6, 9],
          [0, 23],
          [6, 9],
        ]).rotateZ((i * Math.PI) / 4),
      );
    parts.push(stone(0xff6800, 14, 0, 0, 6), diamond(lemon, 0, 0, 17, 7));
  } else if (fang) {
    parts.push(
      plate(red, 8, 4, [
        [-8, 0],
        [10, 2],
        [5, -17],
        [-15, -31],
        [-7, -14],
      ]),
      block(gold, 23, 10, 12, 0, 1, 5),
      diamond(ice, 0, 1, 12, 4),
    );
  } else {
    parts.push(
      ...pair((s) => [
        plate(
          ice,
          4,
          5,
          [
            [3, 2],
            [22, 7],
            [12, -4],
            [16, -6],
            [4, -11],
          ],
          s,
        ),
      ]),
      diamond(steel, 0, -6, 7, 12, 21),
      ...jewel(blue, 0, -4, 11, 10),
    );
  }
  return parts;
}
function orb(elemental: boolean) {
  const parts = [
    rod(brass, 22, 9, 5, 0, 0, 16),
    rod(gold, 16, 8, 11, 0, 0, 22),
    part(new THREE.DodecahedronGeometry(22), plum, { y: 32 }),
    diamond(white, -5, 36, 21, 4, 9),
    diamond(ice, 7, 41, 20, 3),
    ...jewel(sky, 0, 11, 19, 7),
  ];
  if (elemental) {
    parts.push(ring(gold, 28, 3, 32));
    for (let i = 0; i < 3; i++) {
      const a = (2 * Math.PI * i) / 3;
      parts.push(stone([red, jade, sky][i], 10, Math.sin(a) * 28, 32 + Math.cos(a) * 28, 3));
    }
  }
  return parts;
}
function glass() {
  return [
    rod(sky, 15, 22, 17, 0, 0, 2),
    rod(ice, 2, 22, 39, 0, 0, 15),
    rod(lemon, 13, 7, 10, 0, 0, 3),
    ...pair((s) => [rod(gold, 22, 7, 28 + s * 25), rod(brass, 2.5, 48, 28, s * 18), diamond(blue, 0, 28 + s * 25, 21, 5)]),
  ];
}
function seal() {
  return [
    rod(gold, 20, 9, 6),
    rod(wood, 12, 22, 19, 0, 0, 7),
    stone(wrap, 15, 0, 36, 0),
    rod(gold, 11, 5, 26),
    ring(brass, 16, 3, 0)
      .rotateX(Math.PI / 2)
      .translate(0, 1, 0),
    plate(brass, 2, 0, [
      [-10, 6],
      [-4, 1],
      [0, 9],
      [4, 1],
      [10, 6],
      [6, -5],
      [-6, -5],
    ]).rotateX(Math.PI / 2),
  ];
}
function heart() {
  return [
    ...pair((s) => [
      plate(
        iron,
        9,
        0,
        [
          [12, 6],
          [37, 16],
          [31, 17],
          [42, 32],
          [35, 29],
          [38, 48],
          [15, 31],
        ],
        s,
      ),
      plate(
        red,
        19,
        5,
        [
          [0, 0],
          [26, 25],
          [22, 45],
          [10, 49],
          [0, 40],
        ],
        s,
      ),
      plate(
        brass,
        5,
        16,
        [
          [0, 1],
          [22, 19],
          [18, 11],
          [33, 19],
          [16, 3],
        ],
        s,
      ),
    ]),
    diamond(0xff6b1b, 0, 20, 16, 15),
    diamond(lemon, 0, 21, 23, 7),
    diamond(white, -12, 36, 16, 4),
  ];
}

const models = {
  steel_longsword: () => blade(false),
  wind_dagger: () => dagger(false),
  giant_axe: () => axe(false),
  piercing_spear: () => spear(false),
  hawk_ring: () => band('hawk'),
  fang_necklace: () => necklace('fang'),
  storm_gloves: () => glove(false),
  berserker_helm: () => helm(false),
  swift_boots: boots,
  mana_bracelet: () => band('mana'),
  mage_crystal: () => orb(false),
  sage_necklace: () => necklace('sage'),
  sun_pendant: () => necklace('sun'),
  silver_cloak: cloak,
  gold_ring: () => band('gold'),
  greed_crown: () => crown(false),
  merchant_seal: seal,
  guardian_shield: shield,
  smith_hammer: () => hammer('smith'),
  command_banner: banner,
  twin_moons: twinMoons,
  hydra_bow: () => bow(false),
  phoenix_staff: () => staff(false),
  seraph_tome: () => tome(true),
  echo_dagger: () => dagger(true),
  thunder_hammer: () => hammer('storm'),
  abyss_grimoire: () => tome(false),
  volcanic_mace: mace,
  elemental_orb: () => orb(true),
  chronomancer_glass: glass,
  beast_lance: () => spear(true),
  black_knight_helm: () => helm(true),
  earthsplitter_pick: () => axe(true),
  frost_scepter: () => staff(true),
  yeti_gauntlet: () => glove(true),
  world_tree_bow: () => bow(true),
  dwarf_king_hammer: () => hammer('king'),
  dragon_heart: heart,
  primordial_greatsword: () => blade(true),
  first_king_crown: () => crown(true),
};
export type DisplayRelic = keyof typeof models;
export const PILE_RELICS = Object.keys(models) as DisplayRelic[];

export function relicModel(id: DisplayRelic): Geo {
  return merge(models[id]());
}
