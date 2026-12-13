// 충돌 원 하나가 그대로 나무 한 그루, 성벽 한 칸, 얼음 봉우리 한 덩어리다.
import * as THREE from 'three';
import type { RaidTerrain } from '../sim/raid-terrain';
import { Rng } from '../sim/rng';
import { merge, part } from './models';
import { toonMaterial } from './toon';

const colors = {
  default: { ground: '#206840', fleck: '#f5ed8a' },
  autumn: { ground: '#db651e', fleck: '#ffe561' },
  kingdom: { ground: '#ab8463', fleck: '#ffdfb2' },
  snow: { ground: '#d3f6ff', fleck: '#ffffff' },
};

function tree(autumn: boolean, rng: Rng) {
  const parts = [part(new THREE.CylinderGeometry(.13, .28, 1.5, 6), 0x633622, { y: .75 })];
  if (autumn) {
    const palette = [
      [0x932038, 0xe53222, 0xff6b1c], [0xb23814, 0xfc731c, 0xffbb28],
      [0xb95a14, 0xffab14, 0xffdc36], [0x861831, 0xc51732, 0xfa4827],
    ][rng.int(0, 3)];
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, r = rng.range(.51, .68);
      const edge = i < 5;
      parts.push(part(new THREE.DodecahedronGeometry(r), palette[edge ? i % 2 : 2], {
        x: Math.cos(a) * (edge ? .51 : .23), z: Math.sin(a) * (edge ? .51 : .23),
        y: (edge ? 1.15 : 1.63) + rng.range(-.12, .12), sy: .87, ry: a,
      }));
    }
  } else {
    const greens = rng.next() < .5 ? [0x114137, 0x17624b, 0x30874f, 0x73b649] : [0x103634, 0x13594f, 0x207764, 0x4c9b63];
    for (let i = 0; i < greens.length; i++) {
      const cone = new THREE.ConeGeometry(1.09 - .18 * i, 1.54, 12);
      // 서로 어긋나는 뾰족한 가지 끝
      const pos = cone.attributes.position;
      for (let j = 0; j < pos.count; j++) {
        if (Math.cos(6 * Math.atan2(pos.getX(j), pos.getZ(j))) < 0) {
          pos.setXYZ(j, pos.getX(j) * .76, pos.getY(j) + .14, pos.getZ(j) * .76);
        }
      }
      parts.push(part(cone, greens[i], { y: 1.07 + .41 * i, ry: i * .5, z: -.08 * i }));
    }
  }
  return merge(parts);
}

function rampart(tower: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const box = (color: number, x: number, y: number, z: number, w: number, h: number, d: number) =>
    parts.push(part(new THREE.BoxGeometry(w, h, d), color, { x, y, z }));
  const height = tower ? 1.55 : .78, depth = tower ? 1.8 : 1.27;
  box(0x796460, 0, height / 2, 0, 2, height, depth);
  box(0xdab186, 0, height, 0, 2.1, .23, depth + .17);
  if (tower) {
    parts.push(part(new THREE.ConeGeometry(1.48, 1.48, 4), 0x394c87, { y: height + .83, ry: Math.PI / 4 }));
    parts.push(part(new THREE.OctahedronGeometry(.19), 0xf5b640, { y: height + 1.56 }));
    box(0xb12b3f, 0, height - .52, .93, .66, .96, .07);
  } else {
    box(0x9e8473, 0, height + .13, 0, 2.06, .04, .72);
    for (const x of [-.72, 0, .72]) for (const z of [-.55, .55]) {
      box(0xffdda1, x, height + .28, z, .42, .41, .38);
    }
  }
  return merge(parts);
}

function glacier(rng: Rng) {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI * .4;
    const r = i ? .52 : .83, h = i ? rng.range(.75, 1.64) : 2.08;
    const x = i ? Math.sin(a) * .61 : 0, z = i ? Math.cos(a) * .61 : 0;
    const rotation = { ry: a, rx: -.23, rz: -x * .45 };
    parts.push(part(new THREE.CylinderGeometry(.48 * r, r, h, 5), i % 2 ? 0x348ac1 : 0x62cfec,
      { x, y: h * .39, z, ...rotation }));
    parts.push(part(new THREE.ConeGeometry(.51 * r, h * .4, 5), 0xe8fcff,
      { x: x * (1 + h * .29), z: z - h * .15, y: h * 1.05, ...rotation }));
  }
  return merge(parts);
}

// 위에서 보는 카메라에 맞춰 지면 색과 그림자를 한 장에 굽는다. 세로축은 집에서 적 쪽.
const DEPTH = 120;
function groundTint({ bearing, theme, obstacles, seed }: RaidTerrain) {
  const rng = new Rng(seed ^ 0x15a432);
  const pal = colors[theme];
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 768;
  const ctx = canvas.getContext('2d')!;
  const scale = canvas.height / DEPTH;
  ctx.setTransform(scale, 0, 0, -scale, canvas.width / 2, canvas.height);
  const spot = (x: number, d: number, r: number, color: string, alpha: number) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, d, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const wash = ctx.createLinearGradient(0, 15, 0, DEPTH);
  wash.addColorStop(0, pal.ground + '00');
  wash.addColorStop(.64, pal.ground + (theme === 'snow' ? 'bc' : '60'));
  wash.addColorStop(1, pal.ground + '00');
  ctx.fillStyle = wash;
  ctx.fillRect(-DEPTH, 0, 2 * DEPTH, DEPTH);
  const c = Math.cos(bearing), s = Math.sin(bearing);
  for (const k of obstacles) {
    const x = k.x * c - k.y * s, d = k.x * s + k.y * c, r = k.r;
    for (let i = 0; i < 32; i++) {
      const a = rng.range(0, 2 * Math.PI), dist = r * rng.range(.85, 1.86);
      const u = x + dist * Math.cos(a), v = d + dist * Math.sin(a);
      spot(u, v, r * rng.range(.44, 1), pal.ground, .094);
      spot(u, v, rng.range(.12, .46), pal.fleck, .8);
    }
    spot(x - r * .66, d + r * .38, r, '#261c37', .34);
    spot(x, d, r * .84, '#352139', .22);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(DEPTH * 2, DEPTH).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  plane.rotation.y = -bearing;
  plane.position.set(s * DEPTH / 2, .07, -c * DEPTH / 2);
  plane.renderOrder = -4;
  return plane;
}

export function raidLandscape(terrain: RaidTerrain) {
  const root = new THREE.Group();
  const rng = new Rng(terrain.seed);
  const { theme, bearing } = terrain;
  const parts = terrain.obstacles.map(k => {
    const model = k.structure ? rampart(k.structure === 'tower')
      : theme === 'snow' ? glacier(rng) : tree(theme === 'autumn', rng);
    const yaw = k.structure ? 0 : rng.range(-.58, .58);
    return model.scale(k.r, k.r, k.r).rotateY(-bearing + yaw).translate(k.x, 0, -k.y);
  });
  const obstacles = new THREE.Mesh(merge(parts), toonMaterial(0xffffff, { vertexColors: true }));
  const ground = groundTint(terrain);
  root.add(obstacles, ground);
  return { root, dispose() {
    root.removeFromParent();
    ground.material.map!.dispose();
    ground.material.dispose();
    ground.geometry.dispose();
    obstacles.material.dispose();
    obstacles.geometry.dispose();
  } };
}
