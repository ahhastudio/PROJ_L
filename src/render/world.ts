// 배경 세계: 땅, 길, 하늘, 안개, 구간 소품, 관문, 결계, 마왕성, 성역.
// 떠다니는 원점: update(focusD)는 모든 것을 focusD 기준으로 옮겨 카메라가 원점 가까이에 머물게 한다.
// 좌표 대응: sim d → 화면 -z, sim x → 화면 x. 화면 z = -(d - focusD).
import * as THREE from 'three';
import type { GameData } from '../sim/types';
import { CAMERA_FAR, type Stage } from './scene';
import { castle, castleSilhouetteShape, fence, garden, gate, house, propModels, type PropKind } from './models';
import { toonMaterial, addOutline } from './toon';

// ── 구간별 색 ─────────────────────────────────────────────────────

interface Palette {
  skyTop: number; horizon: number; ground: number; road: number; 
  fogNear: number; fogFar: number;
  hemiSky: number; hemiGround: number; hemi: number; sun: number; sunI: number;
}

const PALETTES: Record<string, Palette> = {
  yard: {
    skyTop: 0x5fb6f0, horizon: 0xffe7c2, ground: 0x93d05a, road: 0xc89a62,
    fogNear: 120, fogFar: 1300, hemiSky: 0xfff4dc, hemiGround: 0x7a9a5a, hemi: 1.7, sun: 0xfff1d0, sunI: 2.0,
  },
  meadow: {
    skyTop: 0x3aa4ff, horizon: 0xd6f1ff, ground: 0x74cc48, road: 0xcf9f62,
    fogNear: 120, fogFar: 1200, hemiSky: 0xf2fbff, hemiGround: 0x5f9a45, hemi: 1.7, sun: 0xffffff, sunI: 2.1,
  },
  forest: {
    skyTop: 0x6a9fb4, horizon: 0xb4d2cc, ground: 0x3f8a55, road: 0x9c7a52,
    fogNear: 25, fogFar: 380, hemiSky: 0xd8f0f0, hemiGround: 0x2f5a44, hemi: 1.6, sun: 0xd9f2ff, sunI: 1.4,
  },
  waste: {
    skyTop: 0x7d7396, horizon: 0xc9b9b6, ground: 0x988a88, road: 0x7f6d62,
    fogNear: 60, fogFar: 700, hemiSky: 0xe6dcef, hemiGround: 0x6a5a5a, hemi: 1.5, sun: 0xffe2c8, sunI: 1.5,
  },
  castle: {
    skyTop: 0x1a0610, horizon: 0x7a2420, ground: 0x2f2428, road: 0x4a3434,
    fogNear: 80, fogFar: 950, hemiSky: 0xff9a7a, hemiGround: 0x3a1418, hemi: 1.3, sun: 0xff8a5a, sunI: 1.6,
  },
};

/** 구간 경계를 이만큼(m) 걸쳐 부드럽게 섞는다. */
const BLEND = 160;
const PROP_AHEAD = 1300;
const PROP_BEHIND = 60;
const SILHOUETTE_DIST = 1600;
const SILHOUETTE_HEIGHT = 170;
const GROUND_HALF_WIDTH = 1600;
const GROUND_BEHIND = 400;
const GROUND_BEYOND = 1200;
const YARD_CLEAR_D = 20;          // 마당 안쪽에는 길가 소품을 두지 않는다
const BARRIER_FLASH = 0.25;       // 결계 번쩍임 길이(초)

function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** 정수 n에서 0..1 난수(결정적). 같은 자리에는 늘 같은 소품이 놓인다. */
function hash01(n: number): number {
  let h = (n | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// ── 길가 소품 배치 규칙 ───────────────────────────────────────────

interface Layer {
  id: number; spacing: number; xMin: number; xMax: number;
  ahead: number;            // 이만큼 앞까지만 놓는다
  onRoad: boolean;          // true면 x는 길 가운데서 잰다(길 위 자갈)
  pick: Record<string, [PropKind | null, number][]>;   // 구간 id → (소품, 가중치)
  scale: [number, number];
}

const LAYERS: Layer[] = [
  { // 길 바로 옆
    id: 1, spacing: 4, xMin: 2.0, xMax: 22, ahead: PROP_AHEAD, onRoad: false, scale: [0.8, 1.3],
    pick: {
      yard: [['grass', 5], ['flowers', 3], ['bush', 2], ['roundTree', 1], [null, 2]],
      meadow: [['grass', 6], ['flowers', 4], ['bush', 2], ['roundTree', 1.2], [null, 1]],
      forest: [['pine', 5], ['roundTree', 1.5], ['bush', 2], ['rock', 0.6], ['grass', 2]],
      waste: [['rock', 3], ['tomb', 2.5], ['deadTree', 1.5], ['grass', 1], [null, 2]],
      castle: [['spire', 2], ['rock', 2.5], ['lava', 2], ['deadTree', 0.8], [null, 2]],
    },
  },
  { // 조금 먼 들판
    id: 2, spacing: 11, xMin: 22, xMax: 150, ahead: PROP_AHEAD, onRoad: false, scale: [1.0, 1.8],
    pick: {
      yard: [['roundTree', 2], ['bush', 2], ['cottage', 0.6], ['grass', 2]],
      meadow: [['roundTree', 2], ['cottage', 1.2], ['bush', 2], ['flowers', 1]],
      forest: [['pine', 8], ['roundTree', 2]],
      waste: [['rock', 3], ['deadTree', 2], ['tomb', 1.5], ['mesa', 0.4]],
      castle: [['spire', 3], ['rock', 2], ['lava', 1.5]],
    },
  },
  { // 지평선의 언덕과 산
    id: 3, spacing: 70, xMin: 360, xMax: 1100, ahead: PROP_AHEAD, onRoad: false, scale: [50, 110],
    pick: {
      yard: [['hill', 1]], meadow: [['hill', 1]], forest: [['hill', 1]],
      waste: [['mesa', 1]], castle: [['peak', 1]],
    },
  },
  { // 길 위 자갈(가까이에서만 보인다)
    id: 4, spacing: 2.5, xMin: 0.3, xMax: 5.0, ahead: 120, onRoad: true, scale: [0.7, 1.6],
    pick: {
      yard: [['pebble', 1], [null, 1]], meadow: [['pebble', 1], [null, 1]], forest: [['pebble', 1], [null, 1]],
      waste: [['pebble', 1], [null, 0.5]], castle: [['pebble', 1], [null, 1]],
    },
  },
];

interface Pool {
  mesh: THREE.InstancedMesh;
  outline: THREE.InstancedMesh | null;
  used: number;
}

export class World {
  private readonly stage: Stage;
  private readonly data: GameData;
  private readonly root: THREE.Group;               // stage.origin: d 기준으로 놓인 고정 물체들, z = focusD만큼 밀린다
  private readonly props = new THREE.Group();       // 매 프레임 다시 배치하는 소품(원점 기준)
  private readonly sky: THREE.Mesh;
  private readonly silhouette: THREE.Mesh;
  private readonly silhouetteMat: THREE.MeshBasicMaterial;
  private readonly fog: THREE.Fog;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly pools = new Map<PropKind, Pool>();
  private readonly sanctuary: THREE.Mesh;
  private readonly barrierMat: THREE.MeshBasicMaterial;
  private readonly barrierTex: THREE.CanvasTexture;
  private readonly barrierWall: THREE.Mesh;
  private barrierFlashUntil = 0;
  private readonly lavaMats: { mat: THREE.MeshBasicMaterial; base: THREE.Color }[] = [];
  private readonly palette: Palette = { ...PALETTES.yard };
  private readonly scratchPalette: Palette = { ...PALETTES.yard };
  private readonly color = new THREE.Color();
  private readonly color2 = new THREE.Color();
  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scl = new THREE.Vector3();
  private readonly axisY = new THREE.Vector3(0, 1, 0);

  constructor(stage: Stage, data: GameData) {
    this.stage = stage;
    this.data = data;
    const scene = stage.scene;
    this.root = stage.origin;
    scene.add(this.props);

    this.fog = new THREE.Fog(PALETTES.yard.horizon, PALETTES.yard.fogNear, PALETTES.yard.fogFar);
    scene.fog = this.fog;
    scene.background = new THREE.Color(PALETTES.yard.horizon);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x777777, 1.5);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.position.set(60, 80, 25);
    scene.add(this.hemi, this.sun, this.sun.target);

    this.sky = this.buildSky();
    scene.add(this.sky);
    this.silhouetteMat = new THREE.MeshBasicMaterial({
      color: 0x3a2a44, fog: false, depthTest: false, depthWrite: false,
    });
    this.silhouette = new THREE.Mesh(castleSilhouetteShape(), this.silhouetteMat);
    this.silhouette.renderOrder = -5;
    this.silhouette.frustumCulled = false;
    scene.add(this.silhouette);

    this.buildGround();
    this.buildRoad();
    this.buildYard();
    this.buildGates();
    const barrier = this.buildBarrier();
    this.barrierMat = barrier.mat;
    this.barrierTex = barrier.tex;
    this.barrierWall = barrier.wall;
    const c = castle();
    c.position.z = -data.zones.demonLordAt;
    this.root.add(c);
    this.buildMoat();
    this.sanctuary = this.buildSanctuary();
    this.buildPools();
    this.update(0);
  }

  // ── 매 프레임 ──────────────────────────────────────────────────

  update(focusD: number): void {
    const t = performance.now() / 1000;
    this.root.position.z = focusD;
    this.paletteAt(focusD, this.palette);
    this.applyAtmosphere();

    const cam = this.stage.camera;
    this.sky.position.copy(cam.position);
    this.placeSilhouette(focusD);
    this.placeProps(focusD);

    this.barrierTex.offset.y = (t * 0.08) % 1;
    const flash = Math.max(0, (this.barrierFlashUntil - t) / BARRIER_FLASH);
    this.barrierMat.opacity = Math.min(1, 0.5 + Math.sin(t * 2.2) * 0.08 + flash * 0.5);
    const pulse = 0.85 + Math.sin(t * 3) * 0.15;
    for (const { mat, base } of this.lavaMats) mat.color.setRGB(base.r * pulse, base.g * pulse * 0.92, base.b * pulse * 0.85);
    (this.sanctuary.material as THREE.MeshBasicMaterial).opacity = 0.75 + Math.sin(t * 4) * 0.12;
  }

  /** 성역 빛 띠: 길 위 d = 0 ~ reach × progress01. */
  setSanctuary(reach: number, progress01: number): void {
    const len = Math.max(0, reach * Math.min(1, Math.max(0, progress01)));
    this.sanctuary.visible = len > 0.01;
    this.sanctuary.scale.z = Math.max(0.01, len);
  }

  /** 결계가 맞았을 때 잠깐 밝게 번쩍인다. */
  flashBarrier(): void {
    this.barrierFlashUntil = performance.now() / 1000 + BARRIER_FLASH;
  }

  /** 결계 벽을 보이거나 지운다(깨지면 false). 기둥은 남는다. */
  setBarrierVisible(visible: boolean): void {
    this.barrierWall.visible = visible;
  }

  // ── 색과 대기 ──────────────────────────────────────────────────

  /** d 지점의 구간 색을 경계에서 섞어 out에 채운다. */
  private paletteAt(d: number, out: Palette): void {
    const zones = this.data.zones.zones;
    Object.assign(out, PALETTES[zones[0].id]);
    for (let i = 1; i < zones.length; i++) {
      const w = smoothstep(zones[i].from - BLEND / 2, zones[i].from + BLEND / 2, d);
      if (w <= 0) break;
      lerpPalette(out, PALETTES[zones[i].id], w, this.color, this.color2);
    }
  }

  private applyAtmosphere(): void {
    const p = this.palette;
    this.fog.color.setHex(p.horizon);
    this.fog.near = p.fogNear;
    this.fog.far = p.fogFar;
    (this.stage.scene.background as THREE.Color).setHex(p.horizon);
    this.hemi.color.setHex(p.hemiSky);
    this.hemi.groundColor.setHex(p.hemiGround);
    this.hemi.intensity = p.hemi;
    this.sun.color.setHex(p.sun);
    this.sun.intensity = p.sunI;
    // 하늘 반구: 아래쪽은 지평선(안개) 색, 위로 갈수록 하늘 꼭대기 색
    const geo = this.sky.geometry;
    const posA = geo.getAttribute('position');
    const colA = geo.getAttribute('color') as THREE.BufferAttribute;
    const top = this.color.setHex(p.skyTop);
    const hor = this.color2.setHex(p.horizon);
    const r = (geo.boundingSphere?.radius ?? 1);
    for (let i = 0; i < posA.count; i++) {
      const k = smoothstep(0.0, 0.45, posA.getY(i) / r);
      colA.setXYZ(i, hor.r + (top.r - hor.r) * k, hor.g + (top.g - hor.g) * k, hor.b + (top.b - hor.b) * k);
    }
    colA.needsUpdate = true;
  }

  private placeSilhouette(focusD: number): void {
    const cam = this.stage.camera;
    const castleDist = this.data.zones.demonLordAt - focusD;
    // 진짜 성이 안개를 뚫고 보일 만큼 가까워지면 실루엣을 지운다
    const fade = smoothstep(this.palette.fogFar * 0.45, this.palette.fogFar * 1.05, castleDist);
    this.silhouette.visible = fade > 0.01;
    // 안개가 짙을수록 실루엣도 흐려진다
    const haze = 0.12 + 0.55 * (1 - Math.min(1, this.palette.fogFar / 1300));
    // 하늘보다 먼저 그려지는 불투명 평면이라, 사라질 때는 지평선 색으로 녹아든다
    const mix = 1 - (1 - haze) * fade;
    this.color.setHex(0x2c1440).lerp(this.color2.setHex(this.palette.horizon), mix);
    this.silhouetteMat.color.copy(this.color);
    this.silhouette.position.set(0, -6, cam.position.z - SILHOUETTE_DIST);
    this.silhouette.scale.set(SILHOUETTE_HEIGHT, SILHOUETTE_HEIGHT, 1);
  }

  // ── 소품 풀 ────────────────────────────────────────────────────

  private buildPools(): void {
    const models = propModels();
    // 한 층에서 동시에 보일 수 있는 최대 자리 수 × 양쪽
    let capacity = 0;
    for (const l of LAYERS) capacity += Math.ceil((l.ahead + PROP_BEHIND) / l.spacing + 2) * 2;
    for (const kind of Object.keys(models) as PropKind[]) {
      const model = models[kind];
      const mat: THREE.Material = model.glow
        ? new THREE.MeshBasicMaterial({ vertexColors: true })
        : toonMaterial(0xffffff, { vertexColors: true });
      if (model.glow) this.lavaMats.push({ mat: mat as THREE.MeshBasicMaterial, base: new THREE.Color(1, 1, 1) });
      const mesh = new THREE.InstancedMesh(model.geometry, mat, capacity);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      mesh.frustumCulled = false;
      mesh.count = 0;
      if (model.outline > 0) addOutline(mesh, model.outline);
      const outline = (mesh.children[0] as THREE.InstancedMesh | undefined) ?? null;
      this.props.add(mesh);
      this.pools.set(kind, { mesh, outline, used: 0 });
    }
  }

  private placeProps(focusD: number): void {
    for (const pool of this.pools.values()) pool.used = 0;
    const half = this.data.balance.roadHalf;
    const roadEnd = this.data.zones.demonLordAt;
    const zones = this.data.zones.zones;
    for (const layer of LAYERS) {
      const first = Math.floor((focusD - PROP_BEHIND) / layer.spacing);
      const last = Math.ceil((focusD + layer.ahead) / layer.spacing);
      for (let i = first; i <= last; i++) {
        for (const side of [-1, 1]) {
          const seed = i * 8 + (side > 0 ? 1 : 0) + layer.id * 1000003;
          const d = (i + hash01(seed) * 0.9) * layer.spacing;
          if (d < YARD_CLEAR_D && (layer.id === 1 || layer.id === 2)) continue;
          if (d > roadEnd - 40 && layer.id !== 3) continue;     // 성 앞은 비워 둔다
          if (layer.onRoad && d < 0) continue;
          if (d < -GROUND_BEHIND + 50) continue;
          // 경계 근처에서는 구간을 조금씩 섞는다
          const zd = d + (hash01(seed + 2) - 0.5) * BLEND;
          let zone = zones[0].id;
          for (const z of zones) if (zd >= z.from) zone = z.id;
          const table = layer.pick[zone];
          const kind = pickWeighted(table, hash01(seed + 3));
          if (!kind) continue;
          const pool = this.pools.get(kind)!;
          if (pool.used >= pool.mesh.instanceMatrix.count) continue;
          const u = hash01(seed + 4);
          const x = side * ((layer.onRoad ? 0 : half) + layer.xMin + (layer.xMax - layer.xMin) * u * u);
          const s = layer.scale[0] + (layer.scale[1] - layer.scale[0]) * hash01(seed + 5);
          this.pos.set(x, 0, -(d - focusD));
          this.quat.setFromAxisAngle(this.axisY, hash01(seed + 6) * Math.PI * 2);
          if (kind === 'cottage') this.quat.setFromAxisAngle(this.axisY, side > 0 ? -Math.PI / 2 : Math.PI / 2);
          this.scl.set(s, s, s);
          if (layer.id === 3) this.scl.set(s * 1.6, s * (0.35 + hash01(seed + 7) * 0.4), s);
          this.matrix.compose(this.pos, this.quat, this.scl);
          pool.mesh.setMatrixAt(pool.used, this.matrix);
          this.tint(kind, zd, layer.id, hash01(seed + 8), this.scratchPalette);
          pool.mesh.setColorAt(pool.used, this.color);
          pool.used++;
        }
      }
    }
    for (const pool of this.pools.values()) {
      pool.mesh.count = pool.used;
      if (pool.outline) pool.outline.count = pool.used;
      pool.mesh.instanceMatrix.needsUpdate = true;
      if (pool.mesh.instanceColor) pool.mesh.instanceColor.needsUpdate = true;
    }
  }

  /** 소품 인스턴스 색: 구간에 따라 물들이고 조금씩 흔든다. 결과는 this.color. */
  private tint(kind: PropKind, d: number, layer: number, r: number, pal: Palette): void {
    const c = this.color;
    if (layer === 3) {
      // 먼 언덕은 그 자리 땅색을 조금 어둡게
      this.paletteAt(d, pal);
      c.setHex(pal.ground).multiplyScalar(0.75 + r * 0.2);
      if (kind === 'peak') c.setHex(0x2a1c24).multiplyScalar(0.8 + r * 0.4);
      if (kind === 'mesa') c.setHex(0xa48a80).multiplyScalar(0.8 + r * 0.2);
      return;
    }
    const v = 0.88 + r * 0.24;
    c.setRGB(v, v, v);
    const zones = this.data.zones;
    if (kind === 'grass' && d > zones.gatekeepers[2]) c.setRGB(3.0 * v, 0.9 * v, 1.6 * v);     // 마른 풀
    else if (kind === 'grass' && d > zones.gatekeepers[1]) c.setRGB(0.7 * v, 0.9 * v, 0.8 * v);
    else if (kind === 'rock' && d > zones.gatekeepers[3]) c.setRGB(0.42 * v, 0.3 * v, 0.34 * v);
    else if (kind === 'deadTree' && d > zones.gatekeepers[3]) c.setRGB(0.4 * v, 0.3 * v, 0.3 * v);
    else if (kind === 'bush' && d > zones.gatekeepers[1]) c.setRGB(0.7 * v, 0.85 * v, 0.85 * v);
  }

  // ── 고정 물체 만들기 ───────────────────────────────────────────

  private buildSky(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(CAMERA_FAR * 0.9, 24, 16);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3), 3));
    geo.computeBoundingSphere();
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
    const sky = new THREE.Mesh(geo, mat);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    return sky;
  }

  /** 길 전체를 덮는 땅. 줄마다 그 자리 구간의 땅색, 자리마다 살짝 다른 얼룩. */
  private buildGround(): void {
    const dStart = -GROUND_BEHIND;
    const dEnd = this.data.balance.roadLength + GROUND_BEYOND;
    const rowStep = 20;
    const rows = Math.ceil((dEnd - dStart) / rowStep);
    const xs = [-GROUND_HALF_WIDTH, -700, -350, -180, -100, -60, -35, -20, -12, -8, -4, 0,
      4, 8, 12, 20, 35, 60, 100, 180, 350, 700, GROUND_HALF_WIDTH];
    const cols = xs.length;
    const positions = new Float32Array((rows + 1) * cols * 3);
    const colors = new Float32Array((rows + 1) * cols * 3);
    const pal = { ...PALETTES.yard };
    for (let r = 0; r <= rows; r++) {
      const d = dStart + r * rowStep;
      this.paletteAt(d, pal);
      for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 3;
        positions[i] = xs[c]; positions[i + 1] = 0; positions[i + 2] = -d;
        const n = 0.9 + hash01(r * 131 + c * 7919) * 0.16;
        this.color.setHex(pal.ground).multiplyScalar(n);
        colors[i] = this.color.r; colors[i + 1] = this.color.g; colors[i + 2] = this.color.b;
      }
    }
    const index: number[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c, b = a + 1, e = a + cols, f = e + 1;
        index.push(a, b, e, b, f, e);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    // 땅에는 명암 단계가 필요 없으니 평평한 램버트 대신 툰 재질 그대로(법선이 위라 한 단계로 보인다)
    const mesh = new THREE.Mesh(geo, toonMaterial(0xffffff, { vertexColors: true }));
    mesh.frustumCulled = false;
    this.root.add(mesh);
  }

  /** 반폭 roadHalf의 흙길(가장자리는 진한 흙). d = 0에서 마왕 자리까지. */
  private buildRoad(): void {
    const half = this.data.balance.roadHalf;
    const dEnd = this.data.zones.demonLordAt;
    const rowStep = 10;
    const rows = Math.ceil(dEnd / rowStep);
    // 가장자리 진한 흙 + 가운데 수레바퀴 자국 두 줄
    const xs = [-half - 0.6, -half, -half + 0.8, -3.2, -2.6, -2.0, 2.0, 2.6, 3.2, half - 0.8, half, half + 0.6];
    const shade = [0.72, 0.8, 1.0, 1.0, 0.86, 1.0, 1.0, 0.86, 1.0, 1.0, 0.8, 0.72];
    const cols = xs.length;
    const positions = new Float32Array((rows + 1) * cols * 3);
    const colors = new Float32Array((rows + 1) * cols * 3);
    const pal = { ...PALETTES.yard };
    for (let r = 0; r <= rows; r++) {
      const d = r * rowStep;
      this.paletteAt(d, pal);
      for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 3;
        const wobble = (c === 0 || c === cols - 1) ? (hash01(r * 17 + c) - 0.5) * 0.8 : 0;
        positions[i] = xs[c] + wobble; positions[i + 1] = 0; positions[i + 2] = -d;
        const n = shade[c] * (0.94 + hash01(r * 977 + c * 31) * 0.1);
        this.color.setHex(pal.road).multiplyScalar(n);
        colors[i] = this.color.r; colors[i + 1] = this.color.g; colors[i + 2] = this.color.b;
      }
    }
    const index: number[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c, b = a + 1, e = a + cols, f = e + 1;
        index.push(a, b, e, b, f, e);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const mat = toonMaterial(0xffffff, { vertexColors: true });
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -2;
    mat.polygonOffsetUnits = -4;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    this.root.add(mesh);
  }

  /** 앞마당: 집, 울타리, 텃밭, 나무. 용사는 d = 0, x = 0에 선다. */
  private buildYard(): void {
    const half = this.data.balance.roadHalf;
    const h = house();
    h.position.set(-half - 8, 0, -9);
    this.root.add(h);
    const g = garden();
    g.position.set(half + 6, 0, -9);
    this.root.add(g);
    // 울타리: 마당을 두르고 길 쪽은 비워 둔다
    const front = -YARD_CLEAR_D + 2, back = 10, side = half + 14;
    this.root.add(fence(-side, back, -side, front));
    this.root.add(fence(side, back, side, front));
    this.root.add(fence(-side, front, -half - 1.2, front));
    this.root.add(fence(half + 1.2, front, side, front));
    // 문기둥
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.0, 0.4), toonMaterial(0xe9d3a6));
      post.position.set(s * (half + 1.2), 1.0, front);
      addOutline(post, 0.04);
      this.root.add(post);
    }
  }

  private buildGates(): void {
    const half = this.data.balance.roadHalf;
    const banners = [0xffd34a, 0x3f9a62, 0x8a6fb0, 0xb3202a];   // 다음 구간을 알리는 깃발 색
    this.data.zones.gatekeepers.forEach((d, i) => {
      const g = gate(half + 2.5, banners[Math.min(i, banners.length - 1)]);
      g.position.z = -d;
      this.root.add(g);
    });
  }

  /** 9,900m의 반투명 결계 벽(육각 무늬가 흐른다). */
  private buildBarrier(): { mat: THREE.MeshBasicMaterial; tex: THREE.CanvasTexture; wall: THREE.Mesh } {
    const canvas = document.createElement('canvas');
    canvas.width = 128; canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(45,6,40,1)');
    grad.addColorStop(1, 'rgba(30,4,28,1)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(235,120,225,1)';
    ctx.lineWidth = 3;
    const R = 16, hW = Math.sqrt(3) * R;
    for (let row = -1; row < 6; row++) {
      for (let col = -1; col < 6; col++) {
        const cx = col * hW + (row % 2 ? hW / 2 : 0), cy = row * R * 1.5;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = Math.PI / 6 + k * Math.PI / 3;
          const px = cx + Math.cos(a) * R, py = cy + Math.sin(a) * R;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const W = 1000, H = 55;
    tex.repeat.set(W / 10, H / 10);
    // 덧셈 혼합이므로 꼭짓점 색이 어두울수록 투명하다: 바닥은 진하고 위로 갈수록 사라진다
    const geo = new THREE.PlaneGeometry(W, H, 1, 8);
    const pos = geo.getAttribute('position');
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const k = 1 - smoothstep(-H / 2, H / 2, pos.getY(i));
      cols[i * 3] = cols[i * 3 + 1] = cols[i * 3 + 2] = k * k * k;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const mat = new THREE.MeshBasicMaterial({
      map: tex, vertexColors: true, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false,
      blending: THREE.AdditiveBlending, fog: false,
    });
    const wall = new THREE.Mesh(geo, mat);
    wall.position.set(0, H / 2, -this.data.zones.barrierAt);
    wall.renderOrder = 5;
    this.root.add(wall);
    // 결계 양 끝의 기둥과 빛나는 돌
    for (const s of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.2, 22, 6), toonMaterial(0x2a1e2c));
      pillar.position.set(s * (this.data.balance.roadHalf + 9), 11, -this.data.zones.barrierAt);
      addOutline(pillar, 0.15);
      this.root.add(pillar);
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(2.2, 0), new THREE.MeshBasicMaterial({ color: 0xff6ad5 }));
      orb.position.set(s * (this.data.balance.roadHalf + 9), 25, -this.data.zones.barrierAt);
      this.root.add(orb);
    }
    return { mat, tex, wall };
  }

  /** 성 앞 용암 해자. 길은 다리처럼 그 위를 지난다. */
  private buildMoat(): void {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff5a1a, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    this.lavaMats.push({ mat, base: mat.color.clone() });
    const half = this.data.balance.roadHalf;
    for (const s of [-1, 1]) {
      const w = 80;
      const moat = new THREE.Mesh(new THREE.PlaneGeometry(w, 14), mat);
      moat.rotation.x = -Math.PI / 2;
      moat.position.set(s * (half + 0.8 + w / 2), 0.03, -(this.data.zones.demonLordAt - 18));
      this.root.add(moat);
    }
  }

  /** 성역 띠: 길이 1m 기준 메시를 z로 늘인다. 가운데가 밝고 가장자리로 갈수록 옅다. */
  private buildSanctuary(): THREE.Mesh {
    const half = this.data.balance.roadHalf - 0.3;
    // 가장자리 두 줄이 밝게 빛나고 가운데는 은은하다
    const xs = [-half, -half + 0.35, -half + 1.6, half - 1.6, half - 0.35, half];
    const glow = [0.05, 0.6, 0.025, 0.025, 0.6, 0.05];   // 덧셈 혼합은 화면(sRGB) 공간이라 작은 값도 밝다
    const positions: number[] = [], colors: number[] = [];
    const gold = new THREE.Color(0xffc93a);
    for (let r = 0; r <= 1; r++) {
      for (let c = 0; c < xs.length; c++) {
        positions.push(xs[c], 0, -r);
        colors.push(gold.r * glow[c], gold.g * glow[c], gold.b * glow[c]);
      }
    }
    const index: number[] = [];
    for (let c = 0; c < xs.length - 1; c++) {
      const a = c, b = c + 1, e = c + xs.length, f = e + 1;
      index.push(a, b, e, b, f, e);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(index);
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false,
      blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0.04;
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;
    mesh.visible = false;
    this.root.add(mesh);
    return mesh;
  }
}

function pickWeighted<T>(table: [T, number][], r: number): T {
  let total = 0;
  for (const [, w] of table) total += w;
  let acc = r * total;
  for (const [v, w] of table) {
    acc -= w;
    if (acc <= 0) return v;
  }
  return table[table.length - 1][0];
}

function lerpPalette(out: Palette, to: Palette, w: number, a: THREE.Color, b: THREE.Color): void {
  const keys: (keyof Palette)[] = ['skyTop', 'horizon', 'ground', 'road', 'hemiSky', 'hemiGround', 'sun'];
  for (const k of keys) {
    a.setHex(out[k]).lerp(b.setHex(to[k]), w);
    out[k] = a.getHex();
  }
  out.fogNear += (to.fogNear - out.fogNear) * w;
  out.fogFar += (to.fogFar - out.fogFar) * w;
  out.hemi += (to.hemi - out.hemi) * w;
  out.sunI += (to.sunI - out.sunI) * w;
}
