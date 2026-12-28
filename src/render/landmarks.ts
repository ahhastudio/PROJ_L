import { DETAILED } from './art-direction';
import { pennant } from './heraldry';
// 이벤트 대상 자리 표식: 중간보스 소굴(바위 무더기·동굴 입구)과 깃발, 하늘로 솟는 빛기둥. 보물상자는 빛기둥만 세우고 모습은 relic-shrines.ts가 그린다. 균열문 위의 빛줄기와 소용돌이는 rift-gate.ts.
// 대상 자체(배우)는 MonsterView 몫이고, 여기서는 남은 대상의 자리만 알린다. 마당에서 확대하면 빛기둥이 보인다.
import * as THREE from 'three';
import type { GameData, LandmarkDef } from '../sim/types';
import { box, cone, cyl, merge, part } from './models';
import { smoothstep } from './palettes';
import { riftSky } from './rift-gate';
import type { Stage } from './scene';
import { addOutline, toonMaterial } from './toon';

const PILLAR_HEIGHT = 260;
const PILLAR_RADIUS = 3;
/** 꿈방울을 덮어 물들이지 않도록, 상자의 빛기둥은 이 높이부터 서서히 나타난다 */
const CHEST_CLEAR = [9, 26] as const;
const COLORS: Record<Exclude<LandmarkDef['kind'], 'portal'>, { flag?: number; beam: number }> = {
  miniboss: { flag: 0xc0392b, beam: 0xff5a3a },
  chest: { beam: 0xffd84a },
};

/** 소굴: 둥근 바위 무더기와 어두운 입구 */
function den(flag = 0xc0392b): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(part(new THREE.DodecahedronGeometry(4.5, 0), 0x7a7480, { y: 1.6, sy: 0.6 }));
  parts.push(part(new THREE.DodecahedronGeometry(2.6, 0), 0x8d8a93, { x: 4.2, y: 1.0, z: 1.5, sy: 0.7 }));
  parts.push(part(new THREE.DodecahedronGeometry(2.2, 0), 0x6f6a72, { x: -4.0, y: 0.9, z: 2.0, sy: 0.7 }));
  parts.push(part(box(3.2, 2.6, 0.4), 0x1c141c, { y: 1.3, z: 3.6 }));
  for (let i = 0; i < 4; i++) parts.push(part(cone(0.18, 0.9, 4), 0xe8e0d0, { x: -1.2 + i * 0.8, y: 2.7, z: 3.7, rx: Math.PI }));
  // 깃대와 깃발
  parts.push(part(cyl(0.12, 0.15, 9, 5), 0x6e4630, { x: 3.4, y: 4.5, z: -2.2 }));
  parts.push(part(DETAILED ? pennant(3.1,1.66) : box(2.6, 1.6, 0.08), flag, { x: DETAILED ? 4.95 : 4.7, y: 8.0, z: -2.2 }));
  parts.push(part(cone(0.3, 0.6, 5), 0xf2c94c, { x: 3.4, y: 9.3, z: -2.2 }));
  const mesh = new THREE.Mesh(merge(parts), toonMaterial(0xffffff, { vertexColors: true }));
  if (DETAILED) mesh.material.defines!.INK_STONE = 1;
  addOutline(mesh, 0.06);
  return mesh;
}

function pillar(color: number, clear?: readonly [number, number]) {
  const geo = new THREE.CylinderGeometry(PILLAR_RADIUS, PILLAR_RADIUS * 1.6, PILLAR_HEIGHT, 10, clear ? 40 : 8, true);
  const pos = geo.getAttribute('position');
  const cols = new Float32Array(pos.count * 4);
  const c = new THREE.Color(color);
  for (let i = 0; i < pos.count; i++) {
    const k = 1 - smoothstep(-PILLAR_HEIGHT / 2, PILLAR_HEIGHT / 2, pos.getY(i));
    const a = (0.1 + 0.6 * k * k) * (clear ? smoothstep(clear[0], clear[1], pos.getY(i) + PILLAR_HEIGHT / 2) : 1);
    cols[i * 4] = c.r; cols[i * 4 + 1] = c.g; cols[i * 4 + 2] = c.b; cols[i * 4 + 3] = a;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 4));
  // 덧셈 혼합은 밝은 하늘 앞에서 하얗게 바래므로, 색을 지키는 일반 반투명(꼭짓점 알파)으로 그린다
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = PILLAR_HEIGHT / 2;
  mesh.renderOrder = 6;
  return mesh;
}

export class LandmarkMarkers {
  private readonly markers = new Map<string, THREE.Group>();
  private readonly pillars: { site: THREE.Group; beam: ReturnType<typeof pillar> }[] = [];
  private readonly clock = { value: 0 };

  constructor(private readonly stage: Stage, data: GameData) {
    for (const l of data.landmarks) {
      if (l.hidden) continue;   // 숨은 상자는 자리 표식(깃발·빛기둥)이 없다
      const g = new THREE.Group();
      if (l.kind === 'portal') g.add(riftSky(this.clock));
      else {
        const { flag, beam } = COLORS[l.kind];
        if (l.kind === 'miniboss') g.add(den(flag));
        const light = pillar(beam, l.kind === 'chest' ? CHEST_CLEAR : undefined);
        this.pillars.push({ site: g, beam: light });
        g.add(light);
      }
      const b = (l.bearingDeg * Math.PI) / 180;
      stage.place(g, l.r * Math.sin(b), l.r * Math.cos(b), 0, b);   // 앞(-z)이 바깥, 입구(+z)가 집 쪽
      stage.origin.add(g);
      this.markers.set(l.id, g);
    }
  }

  update(t: number): void {
    this.clock.value = t;
    // 원거리 길잡이가 근접 장면을 가리지 않게 한다. 초점은 추적 중 카메라보다 수백 m 늦을 수 있다.
    const { camera, origin } = this.stage;
    const x = camera.position.x - origin.position.x, z = camera.position.z - origin.position.z;
    for (const { site, beam } of this.pillars) {
      if (!site.visible) continue;
      const d = Math.hypot(site.position.x - x, site.position.z - z);
      beam.visible = d > 90;
      beam.material.opacity = smoothstep(90, 240, d);
    }
  }

  setDone(done: string[]): void {
    for (const [id, g] of this.markers) g.visible = !done.includes(id);
  }

  /** 끝난 표식은 그대로 두고, 나머지를 한꺼번에 감추거나 되살린다. */
  show(on: boolean): void {
    for (const g of this.markers.values()) g.scale.setScalar(on ? 1 : 1e-6);
  }
}
