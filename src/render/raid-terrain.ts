import { floodLandscape } from './flood-view';
// 충돌 원 하나가 그대로 나무 한 그루, 성벽 한 칸, 얼음 봉우리 한 덩어리다.
import * as THREE from 'three';
import type { RaidTerrain } from '../sim/raid-terrain';
import { Rng } from '../sim/rng';
import { merge, part, type PropKind, type PropModel } from './models';
import { DETAILED, ILLUSTRATED } from './art-direction';
import { addOutline, toonMaterial } from './toon';

const colors = {
  default: { ground: '#206840', fleck: '#f5ed8a' },
  autumn: { ground: '#db651e', fleck: '#ffe561' },
  kingdom: { ground: '#ab8463', fleck: '#ffdfb2' },
  snow: { ground: '#d3f6ff', fleck: '#ffffff' },
};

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

export function raidLandscape(terrain: RaidTerrain, models: Record<PropKind, PropModel>) {
  if (terrain.flood) return floodLandscape(terrain.flood,models,terrain.seed,rampart);
  const root = new THREE.Group();
  const rng = new Rng(terrain.seed);
  const { theme, bearing } = terrain;
  const stone = theme === 'snow' || theme === 'kingdom';
  const parts = terrain.obstacles.map(k => {
    if (k.structure) return rampart(k.structure === 'tower').scale(k.r,k.r,k.r).rotateY(-bearing).translate(k.x, 0, -k.y);
    const key = theme === 'snow' ? (rng.next() < .5 ? 'rock' : 'rock2')
      : theme === 'autumn' ? 'autumnTree' : rng.next() < .5 ? 'pine' : 'pine2';
    const source = models[key].display ?? models[key].geometry;
    const model = source.index ? source.toNonIndexed() : source.clone();
    model.computeBoundingBox();
    const box = model.boundingBox!, size = box.getSize(new THREE.Vector3());
    const scale = 2 * k.r / Math.max(size.x, size.z);
    model.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    // 위에서 보아도 충돌 범위를 읽을 수 있게 수관과 바위의 가로 폭을 기준으로 맞춘다.
    model.scale(scale, stone ? 1.35 * k.r / size.y : Math.min(scale, 3 * k.r / size.y), scale);
    if (stone) {
      const c = model.getAttribute('color'), pos = model.getAttribute('position');
      for (let i = 0; i < c.count; i++) {
        const snow = THREE.MathUtils.smoothstep(pos.getY(i) / k.r, .79, 1.05);
        c.setXYZ(i, .38*c.getX(i) + .76*snow, .74*c.getY(i) + .8*snow, c.getZ(i) + .21 + .66*snow);
      }
    }
    return model.rotateY(-bearing + rng.range(-.58, .58)).translate(k.x, 0, -k.y);
  });
  const material = toonMaterial(0xffffff, { vertexColors: true });
  if (ILLUSTRATED && !stone) material.defines!.INK_FOLIAGE = 1;
  if (DETAILED && stone) material.defines!.INK_STONE = 1;
  const obstacles = new THREE.Mesh(merge(parts), material);
  addOutline(obstacles, stone ? .15 : .13);
  const ground = groundTint(terrain);
  root.add(obstacles, ground);
  return { root, update() {}, dispose() {
    root.removeFromParent();
    ground.material.map!.dispose();
    ground.material.dispose();
    ground.geometry.dispose();
    for (const child of obstacles.children) if (child instanceof THREE.Mesh) child.geometry.dispose();
    obstacles.material.dispose();
    obstacles.geometry.dispose();
  } };
}
