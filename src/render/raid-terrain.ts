import { floodLandscape } from './flood-view';
import * as THREE from 'three';
import type { RaidTerrain } from '../sim/raid-terrain';
import { merge, part, type PropKind, type PropModel } from './models';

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

/** 습격 미로의 바닥·벽·장식. */
export function raidLandscape(terrain: RaidTerrain, models: Record<PropKind, PropModel>) {
  return floodLandscape(terrain.flood, models, terrain.seed, rampart);
}
