import { ILLUSTRATED } from './art-direction';
// 원경: 상세 소품 반경 밖, 10km 끝까지 사방을 실제 위치·실제 크기의 단순한 큰 덩어리로 채운다
// (숲의 수관, 언덕과 마을, 바위 능선과 메사, 첨탑과 용암빛). 끝 너머에는 지평선 산맥.
// 180m 칸마다 결정적 해시로 고르고, 2km 타일 × 종류별 InstancedMesh로 묶어 타일 단위로 시야 밖을 버린다.
// 초점 가까이(상세 소품 반경 안)의 덩어리는 정점 셰이더에서 땅으로 줄어들어 상세 소품에게 자리를 넘긴다.
// 빠른 기술을 쫓을 때는 카메라가 초점을 수백 m 앞지르므로, 날아가는 길에 걸친 덩어리도 길 밖에 들어맞게 줄인다.
import * as THREE from 'three';
import type { GameData } from '../sim/types';
import { box, cone, cyl, ico, merge, part, prism } from './models';
import type { FlightLane } from './camera';
import { hash2, pickWeighted, THEMES, Weights, ZONES, type ThemeId, type ZoneId } from './palettes';
import { Clearings } from './props';
import { simToWorld, type Stage } from './scene';
import { toonMaterial } from './toon';

type VistaKind = 'grove' | 'canopy' | 'snowCanopy' | 'hill' | 'village' | 'ridge' | 'mesa' | 'spires' | 'iceSpires' | 'lavaGlow';
/** [종류, 가중치, 색(흰 꼭짓점에 곱한다)] */
type Entry = readonly [VistaKind | null, number, number?];

const CELL = 180;
const INNER = 200;                 // 이보다 집에 가까운 칸은 비운다(마당 주변은 상세 소품 몫)
const OUTER = 10400;
const TILE = 2000;
/** 길 양옆으로 원경 덩어리를 더 비우는 폭(m): 길이 곧 마왕성까지의 시야 통로다. */
const ROAD_SIGHTLINE = 40;
/** 초점에서 이 거리 사이에서 덩어리가 0 → 제 크기로 자란다(상세 소품은 250~340m에서 사라진다). */
export const VISTA_FADE_IN = 230;
export const VISTA_FADE_OUT = 390;
/** 날아가는 길 한가운데에서 이만큼(m)은 원경 덩어리가 들어오지 못한다. 카메라가 길 옆으로 비켜 서는 거리보다 넉넉하다. */
const LANE_CLEAR = 45;
/** 이만큼 앞(초, 최소 m)에 있는 덩어리부터 비키기 시작해 다 비켜 있을 때까지. 멀리서 미리 줄어 눈에 띄지 않는다. */
const LANE_AHEAD = [.8, .3] as const, LANE_AHEAD_MIN = [900, 400] as const;
/** 길을 비우고 되돌리는 빠르기(1/초). */
const LANE_RATE = 5;

interface KindDef { geo: () => THREE.BufferGeometry; scale: [number, number]; foot: number; glow?: boolean; }

const W = 0xffffff;

function shades(base: number, n: number, i: number): number {
  const k = 0.84 + ((i * 37) % n) / n * 0.16;
  const c = new THREE.Color(base).multiplyScalar(k);
  return c.getHex();
}

const KINDS: Record<VistaKind, KindDef> = {
  grove: {
    scale: [0.8, 1.5], foot: 20,
    geo: () => merge([
      part(ico(9), shades(W, 5, 0), { y: 4, sy: 0.5 }),
      part(ico(5.5), shades(W, 5, 1), { x: -8, y: 7, z: 3 }),
      part(ico(6.5), shades(W, 5, 2), { x: 3, y: 8.5, z: -4 }),
      part(ico(5), shades(W, 5, 3), { x: 10, y: 6.5, z: 5 }),
      part(ico(4.5), shades(W, 5, 4), { x: -2, y: 6, z: 9 }),
    ]),
  },
  canopy: {
    scale: [0.8, 1.4], foot: 26,
    geo: () => merge([
      [0, 0, 18], [-12, 6, 15], [11, -5, 16], [4, 12, 14], [-6, -13, 17], [17, 9, 13], [-18, -3, 14],
    ].map(([x, z, h], i) => part(cone(4.8, h, 6), shades(W, 7, i), { x, y: 2 + h / 2, z }))),
  },
  snowCanopy: {
    scale: [0.8, 1.4], foot: 26,
    geo: () => merge([
      [0, 0, 18], [-12, 6, 15], [11, -5, 16], [4, 12, 14], [-6, -13, 17], [17, 9, 13], [-18, -3, 14],
    ].flatMap(([x, z, h], i) => [
      part(cone(4.8, h, 6), shades(0x2d5e4c, 7, i), { x, y: 2 + h / 2, z }),
      part(cone(2.9, h * 0.4, 6), 0xf4f8ff, { x, y: 2 + h * 0.8, z }),
    ])),
  },
  hill: {
    scale: [80, 200], foot: 1,
    geo: () => merge([part(new THREE.IcosahedronGeometry(1, 1), W, { y: -0.1, sy: 0.25 })]),
  },
  village: {
    scale: [0.8, 1.2], foot: 25,
    geo: () => merge([[0, 0, 0], [-14, 6, 1.2], [12, -4, 2.1], [4, 14, 0.6], [-6, -12, 2.8]].flatMap(([x, z, ry]) => [
      part(box(8, 5, 6.5), 0xf1dfb8, { x, y: 2.5, z, ry }),
      part(prism(9.5, 4, 7.5), 0xd2603f, { x, y: 5, z, ry: ry + Math.PI / 2 }),
    ])),
  },
  ridge: {
    scale: [80, 160], foot: 1,
    geo: () => merge([
      part(new THREE.DodecahedronGeometry(1, 0), W, { y: 0, sy: 0.32, sz: 0.38 }),
      part(new THREE.DodecahedronGeometry(0.6, 0), shades(W, 3, 1), { x: 0.6, y: 0, sy: 0.4, sz: 0.3 }),
    ]),
  },
  mesa: {
    scale: [50, 120], foot: 1,
    geo: () => merge([
      part(cyl(0.8, 1, 0.45, 7), W, { y: 0.22 }),
      part(cyl(0.5, 0.7, 0.3, 7), shades(W, 3, 1), { x: 0.35, y: 0.55 }),
    ]),
  },
  spires: {
    scale: [35, 70], foot: 0.3,
    geo: () => merge([[0, 0, 1], [-0.25, 0.1, 0.7], [0.22, -0.12, 0.8]].flatMap(([x, z, h]) => [
      part(cone(0.1, h, 5), 0x2a2228, { x, y: h / 2, z }),
      part(cone(0.035, h * 0.15, 5), 0xc0392b, { x, y: h * 0.95, z }),
    ])),
  },
  iceSpires: {
    scale: [25, 50], foot: 0.3,
    geo: () => merge([[0, 0, 1, 0.1], [-0.2, 0.12, 0.7, -0.2], [0.18, -0.1, 0.8, 0.25], [0.05, 0.22, 0.5, 0]].map(([x, z, h, rz], i) =>
      part(cone(0.12, h, 4), shades(W, 4, i), { x, y: h / 2, z, rz }))),
  },
  lavaGlow: {
    scale: [25, 55], foot: 1, glow: true,
    geo: () => merge([part(cone(1, 0.12, 8), W, { y: 0.06 })]),
  },
};

const T: Record<ThemeId, Record<ZoneId, Entry[]>> = {
  default: {
    yard: [['grove', 2, 0x5aae46], ['hill', 1, 0x7fc455], ['village', 0.5]],
    meadow: [['grove', 2, 0x52a843], ['hill', 1.5, 0x6cbf47], ['village', 1]],
    forest: [['canopy', 5, 0x2f7a4f], ['canopy', 2, 0x3f9a62], ['hill', 0.4, 0x3f8a55]],
    waste: [['ridge', 2, 0x9a8c8a], ['mesa', 1.5, 0xa48a80], ['grove', 0.5, 0x7a6a62]],
    castle: [['spires', 2], ['ridge', 1, 0x3a2c30], ['lavaGlow', 1, 0xff6a1a]],
  },
  autumn: {
    yard: [['grove', 2, 0xe0782e], ['grove', 1, 0xf0b040], ['hill', 1, 0xb4c552], ['village', 0.5]],
    meadow: [['grove', 2, 0xe0702a], ['grove', 1.2, 0xc8422a], ['grove', 1, 0xf2b23a], ['hill', 1, 0xc8a040], ['village', 0.6]],
    forest: [['canopy', 3, 0xd8602a], ['grove', 2, 0xc23a28], ['canopy', 2, 0xe8a030], ['canopy', 1, 0x6a5a2a]],
    waste: [['grove', 2, 0xe0702a], ['canopy', 2, 0xe8a030], ['hill', 1, 0xc88a3a]],
    castle: [['spires', 2], ['ridge', 1, 0x4a2420], ['lavaGlow', 1, 0xff6a1a]],
  },
  kingdom: {
    yard: [['grove', 2, 0x5aae46], ['hill', 1, 0x9fc455], ['village', 0.5]],
    meadow: [['grove', 1, 0x6cb04a], ['hill', 1.2, 0xc8c45a], ['village', 1.4]],
    forest: [['grove', 1, 0x6cb04a], ['hill', 1.2, 0xc8c45a], ['village', 1.4]],
    waste: [['grove', 1, 0x6cb04a], ['hill', 1.2, 0xc8c45a], ['village', 1.4]],
    castle: [['grove', 1, 0x6cb04a], ['hill', 1.2, 0xc8c45a], ['village', 1.4]],
  },
  snow: {
    yard: [['snowCanopy', 1], ['hill', 1.5, 0xeef4fa]],
    meadow: [['hill', 2, 0xf2f6fb], ['snowCanopy', 1.5], ['village', 0.4]],
    forest: [['snowCanopy', 5], ['hill', 0.5, 0xe4edf5]],
    waste: [['iceSpires', 2, 0xcfeaff], ['ridge', 1.5, 0xc8d0dc]],
    castle: [['spires', 2], ['iceSpires', 1, 0xa8c8e8], ['lavaGlow', 0.5, 0xff6a1a]],
  },
};

/** 구간별 칸당 덩어리 수(숲은 빽빽하게). */
const PER_CELL: Record<ZoneId, number> = { yard: 1, meadow: 1, forest: 2, waste: 1, castle: 1 };

const HORIZON_PEAKS = 220;
const PEAK_COLOR: Record<ThemeId, number> = { default: 0x6a5a6e, autumn: 0x7a4c3e, kingdom: 0x8a9a86, snow: 0xe6edf6 };

interface Batch { matrices: number[]; colors: number[]; }

export class Vista {
  private readonly uniforms = {
    vistaIn: { value: VISTA_FADE_IN }, vistaOut: { value: VISTA_FADE_OUT },
    /** 길의 자리(xy)와 방향(zw), 비우는 정도·비키는 거리(시작, 끝) */
    vistaLane: { value: new THREE.Vector4(0, 0, 0, -1) }, vistaRoom: { value: new THREE.Vector3(0, LANE_AHEAD_MIN[0], LANE_AHEAD_MIN[1]) },
  };
  private readonly glowMats: THREE.MeshBasicMaterial[] = [];

  constructor(stage: Stage, data: GameData) {
    const weights = new Weights(data);
    const clear = new Clearings(data);
    const batches = new Map<string, Batch>();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const c = new THREE.Color();
    const n = Math.ceil(OUTER / CELL);
    for (let cx = -n; cx < n; cx++) {
      for (let cy = -n; cy < n; cy++) {
        const r0 = Math.hypot((cx + 0.5) * CELL, (cy + 0.5) * CELL);
        if (r0 < INNER - CELL || r0 > OUTER + CELL) continue;
        for (let k = 0; k < 2; k++) {
          const wx = (cx + hash2(cx, cy, 31, k * 8)) * CELL;
          const wy = (cy + hash2(cx, cy, 31, k * 8 + 1)) * CELL;
          const r = Math.hypot(wx, wy);
          if (r < INNER || r > OUTER) continue;
          const w = weights.at(wx, wy);
          const theme = THEMES[Weights.pick(w.theme, hash2(cx, cy, 31, k * 8 + 2))];
          const zone = ZONES[Weights.pick(w.zone, hash2(cx, cy, 31, k * 8 + 3))];
          if (k >= PER_CELL[zone]) continue;
          const [kind, , tint] = pickWeighted(T[theme][zone], hash2(cx, cy, 31, k * 8 + 4));
          if (!kind) continue;
          const def = KINDS[kind];
          const sc = def.scale[0] + (def.scale[1] - def.scale[0]) * hash2(cx, cy, 31, k * 8 + 5);
          if (clear.blocked(wx, wy, def.foot * sc, def.foot * sc + ROAD_SIGHTLINE)) continue;
          const yaw = hash2(cx, cy, 31, k * 8 + 6) * Math.PI * 2;
          q.setFromAxisAngle(up, yaw);
          simToWorld(wx, wy, p);
          if (kind === 'hill') s.set(sc, sc * (0.6 + hash2(cx, cy, 31, k * 8 + 7) * 0.8), sc);
          else s.set(sc, sc, sc);
          m.compose(p, q, s);
          const key = `${kind}:${Math.floor(wx / TILE)}:${Math.floor(wy / TILE)}`;
          let b = batches.get(key);
          if (!b) { b = { matrices: [], colors: [] }; batches.set(key, b); }
          b.matrices.push(...m.elements);
          const v = 0.9 + hash2(cx, cy, 31, k * 8 + 7) * 0.2;
          c.setHex(tint ?? W).multiplyScalar(v);
          b.colors.push(c.r, c.g, c.b);
        }
      }
    }

    const geos = new Map<VistaKind, THREE.BufferGeometry>();
    const mats = new Map<VistaKind, THREE.Material>();
    for (const [key, b] of batches) {
      const kind = key.split(':')[0] as VistaKind;
      const def = KINDS[kind];
      let geo = geos.get(kind);
      if (!geo) { geo = def.geo(); geos.set(kind, geo); }
      let mat = mats.get(kind);
      if (!mat) { mat = this.material(kind, geo, def.glow ?? false); mats.set(kind, mat); }
      const count = b.colors.length / 3;
      const mesh = new THREE.InstancedMesh(geo, mat, count);
      mesh.instanceMatrix.array.set(b.matrices);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(b.colors), 3);
      mesh.computeBoundingSphere();
      stage.origin.add(mesh);
    }
    stage.origin.add(this.horizon(weights));
  }

  /** 용암빛 맥동(밝기 배율). */
  setGlow(k: number): void {
    for (const mat of this.glowMats) mat.color.setRGB(k, k, k);
  }

  /** 기술이 날아가는 길을 비운다. null이면(추적이 아니면) 천천히 되돌린다. */
  clearLane(lane: FlightLane | null, dt: number): void {
    const room = this.uniforms.vistaRoom.value;
    room.x += ((lane ? 1 : 0) - room.x) * (1 - Math.exp(-LANE_RATE * dt));
    if (!lane) return;
    this.uniforms.vistaLane.value.set(lane.x, lane.z, lane.dx, lane.dz);
    room.y = Math.max(LANE_AHEAD_MIN[0], lane.speed * LANE_AHEAD[0]);
    room.z = Math.max(LANE_AHEAD_MIN[1], lane.speed * LANE_AHEAD[1]);
  }

  private material(kind: VistaKind, geo: THREE.BufferGeometry, glow: boolean): THREE.Material {
    if (!geo.boundingBox) geo.computeBoundingBox();
    const { min, max } = geo.boundingBox!;
    // 땅에 깔린 용암빛은 앞을 가리지 않으므로 그대로 둔다
    const reach = glow ? 0 : Math.max(-min.x, max.x, -min.z, max.z);
    const mat = glow ? new THREE.MeshBasicMaterial({ vertexColors: true }) : toonMaterial(0xffffff, { vertexColors: true });
    if (glow) this.glowMats.push(mat as THREE.MeshBasicMaterial);
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms, { vistaReach: { value: reach } });
      shader.vertexShader = 'uniform float vistaIn, vistaOut, vistaReach;\nuniform vec4 vistaLane;\nuniform vec3 vistaRoom;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#ifdef USE_INSTANCING
  vec4 vistaC = modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
  float vistaSize = vistaReach * length( instanceMatrix[0].xyz );
#else
  vec4 vistaC = modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
  float vistaSize = vistaReach;
#endif
  float vistaK = smoothstep( vistaIn, vistaOut, length( vistaC.xz ) );
  if ( vistaRoom.x > 0.001 && vistaSize > 0.0 ) {
    vec2 vistaTo = vistaC.xz - vistaLane.xy;
    float vistaSide = abs( vistaTo.x * vistaLane.w - vistaTo.y * vistaLane.z );
    float vistaFit = clamp( ( vistaSide - ${LANE_CLEAR.toFixed(1)} ) / vistaSize, 0.0, 1.0 );
    float vistaNear = 1.0 - smoothstep( vistaRoom.z, vistaRoom.y, dot( vistaTo, vistaLane.zw ) - vistaSize );
    vistaK = min( vistaK, mix( 1.0, vistaFit, vistaNear * vistaRoom.x ) );
  }
  transformed *= vistaK;`,
      );
    };
    mat.customProgramCacheKey = () => `vista-${glow ? 'glow' : 'toon'}-${kind === 'lavaGlow' ? 1 : 0}`;
    return mat;
  }

  /** 10km 끝 너머 지평선 산맥. 정북(마왕성 뒤)은 낮게 비워 성의 실루엣이 하늘에 걸리게 한다. */
  private horizon(weights: Weights): THREE.InstancedMesh {
    const geo = merge([
      part(cone(1, 1, 6), W, { y: 0.5 }),
      part(cone(0.6, 0.7, 6), shades(W, 3, 1), { x: 0.7, y: 0.35, z: 0.2, ry: 0.5 }),
      part(cone(0.5, 0.55, 6), shades(W, 3, 2), { x: -0.75, y: 0.27, z: -0.1, ry: 0.9 }),
    ]);
    const mesh = new THREE.InstancedMesh(geo, toonMaterial(0xffffff, { vertexColors: true }), HORIZON_PEAKS);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const c = new THREE.Color();
    const tint = new THREE.Color();
    const peakTint = new THREE.Color(0x9bceff);
    for (let i = 0; i < HORIZON_PEAKS; i++) {
      const b = ((i + hash2(i, 0, 41, 0) * 0.8) / HORIZON_PEAKS) * Math.PI * 2;
      const r = 12500 + hash2(i, 0, 41, 1) * 6500;
      const north = Math.min(1, Math.abs(Math.atan2(Math.sin(b), Math.cos(b))) / 0.16);   // 정북 ±9°에서 낮아진다
      const h = (250 + hash2(i, 0, 41, 2) * 650) * (0.12 + 0.88 * north * north);
      const wdt = 900 + hash2(i, 0, 41, 3) * 1300;
      simToWorld(r * Math.sin(b), r * Math.cos(b), p);
      q.setFromAxisAngle(up, hash2(i, 0, 41, 4) * Math.PI * 2);
      // 북쪽 골짜기를 비워 두고 양쪽 봉우리는 겹쳐 보이도록 높인다.
      const rise = ILLUSTRATED ? 1 + north * (.4 + .68 * hash2(i, 0, 41, 6)) : 1;
      s.set(wdt, h * rise, wdt);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
      weights.atPolar(r, b);
      c.setRGB(0, 0, 0);
      for (let t = 0; t < THEMES.length; t++) {
        tint.setHex(PEAK_COLOR[THEMES[t]]).multiplyScalar(weights.theme[t]);
        c.add(tint);
      }
      if (ILLUSTRATED) c.multiply(peakTint);
      mesh.setColorAt(i, c.multiplyScalar(0.85 + hash2(i, 0, 41, 5) * 0.3));
    }
    mesh.frustumCulled = false;
    return mesh;
  }
}
