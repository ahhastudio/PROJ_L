// 네 용사가 조립하는 태양 사자. 컷인과 비행체에서 같은 입체 문장을 쓴다.
// 입의 중심이 원점이고 빛이 +Z로 나온다. 색면을 한 번에 그리도록 부품별로 묶는다.
import * as THREE from 'three';
import { CLASS_ORDER } from '../sim/types';
import { GAME_DATA } from '../sim/data';

const colors = CLASS_ORDER.map(c => new THREE.Color(GAME_DATA.balance.spectacle.colors[c]).getHex());

const INK = 0x24152e, BRONZE = 0x9d421c, GOLD = 0xffac19, LIGHT = 0xffed77, WHITE = 0xfffee8;
const paint = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });

class Plates {
  private xyz: number[] = [];
  private rgb: number[] = [];

  plate(color: number, z: number, coords: number[], mirror = 1, depth = 0.04): void {
    const points: THREE.Vector2[] = [];
    for (let i = 0; i < coords.length; i += 2) points.push(new THREE.Vector2(coords[i] * mirror, coords[i + 1]));
    const tint = new THREE.Color(color);
    const vertex = (i: number, back = false) => {
      this.xyz.push(points[i].x, points[i].y, z - (back ? depth : 0));
      this.rgb.push(tint.r, tint.g, tint.b);
    };
    for (const tri of THREE.ShapeUtils.triangulateShape(points, [])) for (const i of tri) vertex(i);
    tint.multiplyScalar(0.32);
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      vertex(i); vertex(j); vertex(j, true);
      vertex(j, true); vertex(i, true); vertex(i);
    }
  }

  disc(color: number, z: number, radius: number, n = 16): void {
    const p = [];
    for (let i = 0; i < n; i++) {
      const a = i * 2 * Math.PI / n;
      p.push(radius * Math.cos(a), radius * Math.sin(a));
    }
    this.plate(color, z, p);
  }

  mesh(): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3));
    return new THREE.Mesh(g, paint);
  }
}

function mask(): THREE.Mesh {
  const p = new Plates();
  p.disc(INK, 0, 0.63, 10);
  p.disc(GOLD, 0.03, 0.57, 10);
  for (const s of [-1, 1]) {
    p.plate(INK, 0.06, [0,-.4, .55,-.47, .91,.15, .74,.26, .99,.89, .4,.72, 0,.9], s, .32);
    p.plate(BRONZE, .09, [0,-.35, .53,-.39, .82,.14, .65,.22, .87,.79, .36,.65, 0,.8], s);
    p.plate(GOLD, .11, [0,.05, .51,-.29, .77,.12, .56,.19, .85,.78, .15,.55], s);
    p.plate(LIGHT, .14, [.13,.46, .85,.78, .55,.4], s);
    p.plate(INK, .17, [0,.28, .69,.52, .51,.13, 0,.06], s);
    p.plate(0xff4125, .2, [.14,.26, .59,.43, .46,.22, .19,.18], s);
    p.plate(WHITE, .22, [.16,.26, .51,.38, .36,.25], s);
  }
  p.plate(INK, .24, [-.36,.61, 0,1.03, .36,.61, 0,.26]);
  p.plate(LIGHT, .26, [-.28,.61, 0,.94, .28,.61, 0,.33]);
  p.plate(0xf14823, .28, [-.16,.61, 0,.83, .16,.61, 0,.44]);
  p.plate(WHITE, .3, [-.11,.62, 0,.78, .03,.65]);
  p.disc(INK, .34, .43);
  p.disc(GOLD, .36, .38);
  p.disc(LIGHT, .38, .33);
  p.disc(BRONZE, .4, .28);
  p.disc(INK, .43, .24);
  p.disc(0xff6434, .46, .17, 8);
  p.disc(WHITE, .49, .11, 8);
  for (const s of [-1, 1]) {
    p.plate(INK, .51, [.33,.1, .61,.01, .43,-.43], s);
    p.plate(WHITE, .53, [.39,.04, .54,-.02, .44,-.27], s);
  }
  return p.mesh();
}

function wing(color: number): THREE.Mesh {
  const p = new Plates();
  p.plate(INK, -.1, [.31,.21, 1.66,.53, 1.39,.04, 1.51,.03, 1.09,-.37, .36,-.25], 1, .22);
  p.plate(GOLD, -.07, [.42,.16, 1.54,.45, 1.27,-.02, 1.37,-.03, 1.05,-.3, .42,-.17]);
  p.plate(LIGHT, -.05, [.54,.13, 1.54,.45, 1.4,.27]);
  p.plate(INK, -.03, [.54,.1, 1.38,.28, 1.18,-.05, .54,-.12]);
  p.plate(color, -.01, [.57,.05, 1.27,.2, 1.15,0, .57,-.07]);
  p.plate(WHITE, .01, [.77,.05, 1.19,.16, 1.11,.09]);
  return p.mesh();
}

export function teamCrest(): THREE.Group {
  const group = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const blade = wing(colors[i]);
    blade.scale.set(i % 2 ? 1 : -1, i < 2 ? 1 : -1, 1);
    blade.position.y = blade.scale.y * .29;
    group.add(blade);
  }
  group.add(mask());
  return group;
}

export const FORMATION_START = 0.23;

export class CrestShot {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-2, 2, 2, -2, .1, 12);
  private readonly crest: THREE.Group;

  constructor() {
    this.camera.position.z = 6;
    this.crest = teamCrest();
    this.scene.add(this.crest);
  }

  pose(t: number): void {
    this.crest.rotation.x = -.46 * (1 - THREE.MathUtils.smoothstep(t, FORMATION_START, .53));
    for (let i = 0; i < 4; i++) {
      const blade = this.crest.children[i], start = .25 + .04 * i;
      const open = 1 - THREE.MathUtils.smoothstep(t, start, start + .18);
      blade.position.x = blade.scale.x * open * .3;
      blade.rotation.z = blade.scale.x * blade.scale.y * open * .72;
    }
  }
}
