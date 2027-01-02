// 배경 세계: 집을 중심으로 사방 10km의 땅. 모든 것은 stage.origin(떠다니는 원점) 아래 sim 세계 좌표에 놓인다.
// update(focusX, focusY)가 초점을 화면 원점으로 옮기고, 초점 주변 상세 소품을 다시 채우고, 대기를 맞춘다.
// 부분: 땅·길(ground.ts), 마당(yard.ts), 상세 소품(props.ts), 원경(vista.ts), 결계·성역(wards.ts),
// 이벤트 대상 표식(landmarks.ts), 하늘·대기(atmosphere.ts), 색(palettes.ts).
import type { YardRails } from '../sim/yard-rails';
import type { HouseSkin } from '../options';
import * as THREE from 'three';
import type { GameData } from '../sim/types';
import type { RaidTerrain } from '../sim/raid-terrain';
import { raidLandscape } from './raid-terrain';
import { Atmosphere } from './atmosphere';
import type { FlightLane } from './camera';
import { MarchRoads } from './march-roads';
import { buildGround, buildRoad } from './ground';
import { DEMON_WARD, makeVeil } from './ending/castle-ward';
import { humanCastle } from './human-castle';
import { LandmarkMarkers } from './landmarks';
import { castle } from './models';
import { blendPalette, dawnPalette, skyPalette, newPalette, Weights } from './palettes';
import { PropField, type BrokenProp, type PropLook } from './props';
import { bearingOfDir, type Stage } from './scene';
import { Sea } from './sea';
import { Vista } from './vista';
import { Wards } from './wards';
import { Wonders } from './wonders';
import { Yard } from './yard';

/** 마왕성 모델 배율: 첨탑 끝이 약 260m, 성벽 폭 270m. 원경용 대역 없이 이 실제 모델 하나만 둔다. */
const CASTLE_SCALE = 1.8;
/** 대기 색은 초점에서 시선 방향으로 이만큼 앞의 자리 색을 쓴다(돌아서면 하늘빛도 그 구역 쪽으로). */
const ATMOS_LOOK_AHEAD = 300;

export class World {
  private readonly stage: Stage;
  private readonly road: THREE.Mesh;
  readonly tracks: MarchRoads;
  /** 집에서 이 거리(m)까지는 북쪽 큰길을 그리지 않는다. 마당에서는 공격이 길을 낸 뒤에야 땅이 벗겨진다. */
  readonly bare = { value: 0 };
  private landscape: ReturnType<typeof raidLandscape> | null = null;
  private readonly data: GameData;
  private readonly atmosphere: Atmosphere;
  /** 초점 둘레의 소품·몬스터·이펙트 */
  readonly field: Stage;
  private readonly props: PropField;
  private readonly vista: Vista;
  private readonly wards: Wards;
  private readonly sea: Sea;
  private readonly landmarks: LandmarkMarkers;
  readonly wonders: Wonders;
  private readonly yard: Yard;
  private readonly moat: THREE.MeshBasicMaterial;
  private readonly flow = { value: 0 };
  private readonly castle: Ruin;
  readonly demonCastle: THREE.Object3D;
  private readonly human: Ruin;
  readonly humanCastle: THREE.Object3D;
  /** 인간 성을 덮은 결계의 막(맞은 때)과, 결계가 깨졌는가 */
  private readonly veil = makeVeil();
  private veilHit = -1e3;
  veilDown = false;
  /** 마왕성을 덮은 결계의 막, 맞은 때, 이번 판에 뚫렸는가 */
  private readonly demonVeil = makeVeil(DEMON_WARD);
  private demonHit = -1e3;
  private demonBroken = false;
  /** 마왕성이 무너진 정도(0 서 있음 .. 1 다 무너짐). */
  get castleCollapse(): number { return this.castle.k; }
  /** 인간 성이 무너진 정도. */
  get humanCollapse(): number { return this.human.k; }
  private readonly weights: Weights;
  private readonly palette = newPalette();
  private readonly dir = new THREE.Vector3();
  private readonly cam: [number, number] = [0, 0];
  private lastT = -1;
  /** 엔딩에서 마왕성의 붉은 하늘이 새벽으로 개는 정도 0..1 */
  dawn = 0;
  /** 하늘로 쏜 공격을 따라 구름 위로 오른 정도 0..1 */
  loft = 0;

  constructor(stage: Stage, data: GameData) {
    this.stage = stage;
    this.data = data;
    this.weights = new Weights(data);
    this.atmosphere = new Atmosphere(stage);
    buildGround(stage, data);
    this.road = buildRoad(stage, data, this.bare);
    this.tracks = new MarchRoads(data.balance.yardRadius, stage.breeze);
    stage.origin.add(this.tracks.mesh);
    this.field = stage.layer();
    this.props = new PropField(this.field, data);
    this.yard = new Yard(stage, data, this.props.models);
    this.vista = new Vista(stage, data);
    this.wards = new Wards(stage, data);
    this.sea = new Sea(stage, data);
    this.landmarks = new LandmarkMarkers(stage, data);
    this.wonders = new Wonders(stage);
    const c = castle();
    c.scale.setScalar(CASTLE_SCALE);
    stage.place(c, 0, data.zones.demonLordAt);
    stage.origin.add(c);
    this.demonCastle = c;
    this.castle = new Ruin(c);
    // 인간 성은 정남에서 집을 마주 본다
    const h = humanCastle();
    h.scale.setScalar(CASTLE_SCALE);
    stage.place(h, 0, -data.zones.humanCastleAt);
    h.rotation.y = Math.PI;
    stage.origin.add(h);
    this.human = new Ruin(h);
    this.humanCastle = h;
    const veil = new THREE.Group();
    veil.add(this.veil);
    stage.place(veil, 0, -data.zones.humanCastleAt);
    veil.rotation.y = Math.PI;
    stage.origin.add(veil);
    const dark = new THREE.Group();
    dark.add(this.demonVeil);
    stage.place(dark, 0, data.zones.demonLordAt);
    stage.origin.add(dark);
    this.moat = this.buildMoat();
    this.update(0, 0);
  }

  /** 습격 중에는 북쪽 큰길을 가리고, 이번 습격의 길만 표시한다. */
  setRaidTerrain(terrain: RaidTerrain | null): void {
    if (!terrain && !this.landscape) return;
    this.landscape?.dispose();
    this.landscape = terrain ? raidLandscape(terrain, this.props.models) : null;
    if (this.landscape) this.stage.origin.add(this.landscape.root);
    this.road.visible = !terrain;
    this.props.setRaidTerrain(terrain);
  }

  // ── 매 프레임 ──────────────────────────────────────────────────

  /** lane: 추적하는 기술이 날아가는 길(CameraRig.lane). 그 길을 가로막는 원경을 비켜 놓는다. */
  update(focusX: number, focusY: number, lane: FlightLane | null = null, fastFlight = false, keep = 0, above = false, beastShot = false): void {
    const t = performance.now() / 1000;
    const dt = this.lastT < 0 ? 1 / 60 : Math.min(0.25, t - this.lastT);
    this.lastT = t;
    this.stage.breeze.value += dt;
    const stage = this.stage;
    stage.setFocus(focusX, focusY);

    const cam = stage.camera;
    cam.updateMatrixWorld();
    cam.getWorldDirection(this.dir);
    const b = bearingOfDir(this.dir.x, this.dir.z);
    blendPalette(this.weights.at(focusX + Math.sin(b) * ATMOS_LOOK_AHEAD, focusY + Math.cos(b) * ATMOS_LOOK_AHEAD), this.palette);
    if (this.dawn > 0) dawnPalette(this.palette, this.dawn);
    if (this.loft > 0) skyPalette(this.palette, this.loft);
    this.atmosphere.apply(this.palette);

    this.landscape?.update();
    this.props.update(focusX, focusY, fastFlight, keep, above);
    this.props.cull(stage, beastShot);
    this.wards.update(t);
    this.sea.update(t);
    this.landmarks.update(t);
    this.wonders.strolling = keep > 0;
    this.wonders.update(t, stage.camera);
    this.updateVeil(t, focusX, focusY);
    const pulse = 0.85 + Math.sin(t * 3) * 0.15;
    this.props.setGlow(pulse);
    this.vista.setGlow(pulse);
    this.vista.clearLane(lane, dt);
    this.flow.value = t;
    this.moat.color.setRGB(pulse, 0.35 * pulse, 0.1 * pulse);
    stage.renderToSim(cam.position, this.cam);
    this.yard.update(this.cam[0], this.cam[1], cam.position.y, focusX, focusY, dt);
  }

  /** 마왕성의 막을 흐린다. 이번 프레임에만 적용한다(다음 update에서 원래대로). */
  fadeDemonVeil(fade: number): void {
    this.demonVeil.material.uniforms.uFade.value *= 1 - fade;
    this.demonVeil.visible &&= fade < 1;
  }

  /** 멀리서는 보이지 않다가 다가갈수록 드러난다. */
  private updateVeil(t: number, focusX: number, focusY: number): void {
    const u = this.veil.material.uniforms, far = Math.hypot(focusX, focusY + this.data.zones.humanCastleAt);
    u.uFade.value = 1 - THREE.MathUtils.smoothstep(far, 900, 2300);
    u.uHit.value = Math.min(9, t - this.veilHit);
    this.veil.visible = !this.veilDown && this.human.k === 0 && u.uFade.value > 0;
    const d = this.demonVeil.material.uniforms;
    d.uFade.value = .75 - .75 * THREE.MathUtils.smoothstep(Math.hypot(focusX, focusY - this.data.zones.demonLordAt), 900, 2300);
    d.uHit.value = Math.min(9, t - this.demonHit);
    this.demonVeil.visible = !this.demonBroken && this.castle.k === 0 && d.uFade.value > 0;
  }

  /** 인간 성의 결계가 (wx, wy)에서 높이 h로 맞았다. */
  hitVeil(wx: number, wy: number, h: number): void {
    this.veilHit = performance.now() / 1000;
    // 성은 돌아서 있으므로 성에서 본 오른쪽은 sim의 왼쪽이다
    strike(this.veil, wx - this.stage.focusX, h, this.stage.focusY - wy);
  }

  /** 마왕성이 무너진다(t 0 → 1). */
  setCastleCollapse(t: number): void { this.castle.set(t); }

  /** 인간 성이 무너진다(t 0 → 1). */
  setHumanCollapse(t: number): void { this.human.set(t); }

  /** 마당 가림 판정의 과녁(파티가 선 자리, sim·가슴 높이). 비우면 초점. */
  setTitle(on: boolean): void { this.yard.setTitle(on); }
  setStaging(on: boolean): void { this.yard.setStaging(on); }
  /** 용사가 공격하는 자리와 방위(없으면 null) */
  setFiring(at: { x: number; y: number; bearing: number } | null): void { this.yard.firing = at; }

  setYardTargets(points: readonly { x: number; y: number; h: number }[], groupShot = false): void {
    this.yard.setTargets(points, groupShot);
  }

  /** 습격에 진 뒤 집 수리 모습(남은 초, 전체 초). */
  setCleanup(remaining: number, duration: number, dt: number, burnt = false): void {
    this.yard.repairs.update(remaining, duration, dt, burnt);
  }

  /** 집 업그레이드의 모습(울타리 단계, 가시). */
  setFence(level: number, spikes: boolean): void { this.yard.setFence(level, spikes); }

  /** 울타리가 그 방위에서 무너졌다(null이면 다시 세운다). */
  breakFence(bearing: number | null): void { this.yard.breakFence(bearing); }
  setHouseSkin(skin: HouseSkin): Promise<void> { return this.yard.setHouseSkin(skin); }

  /** 마당 유물 더미: 가진 유물만 놓는다. */
  setRelics(owned: readonly string[]): void { this.yard.setRelics(owned, this.stage); }

  /** 울타리와 돌문을 땅에서 올리거나(up) 내린다. */
  raiseFence(up: boolean, dt: number): void { this.yard.raiseFence(up, dt); }

  /** 마당에서 다친 울타리와 떨리는 집 */
  harmFence(rails: YardRails, shudder: number, dt: number): void { this.yard.harmFence(rails, shudder, dt); }
  dropRail(i: number): void { this.yard.joltRail(i); }
  yardSolids(): { x: number; y: number; r: number }[] { return this.yard.solids(); }

  /** 성역: 집 중심 반지름 reach × progress01의 원. */
  setSanctuary(reach: number, progress01: number): void {
    this.wards.setSanctuary(Math.max(0, reach * Math.min(1, Math.max(0, progress01))));
  }

  /** 이 거리의 결계는 고리가 아니라 마왕성을 덮은 막이다. */
  private demonWard(distance: number): boolean { return Math.abs(distance - this.data.zones.barrierAt) < 50; }

  /** distance 결계 고리의 bearing 자리가 뚫렸다. */
  setWardBroken(distance: number, bearing: number): void {
    if (this.demonWard(distance)) this.demonBroken = true;
    else this.wards.setBroken(distance, bearing);
  }

  /** distance 결계 고리의 bearing 자리가 맞아 잠깐 번쩍인다. */
  flashWard(distance: number, bearing: number): void {
    if (this.demonWard(distance)) {
      this.demonHit = performance.now() / 1000;
      strike(this.demonVeil, distance * Math.sin(bearing) - this.stage.focusX, 14, this.stage.focusY - distance * Math.cos(bearing));
    } else this.wards.flash(distance, bearing, performance.now() / 1000);
  }

  /** 모든 결계 고리를 다시 온전하게(새 판). */
  clearWardBreaks(): void {
    this.wards.clearBroken();
    this.demonBroken = false;
  }

  /**
   * 기술이 (ax, ay)→(bx, by)를 폭 halfWidth로 지나갔다: 그 안의 나무·덤불·집·바위 등을 부순다(화면만).
   * 마당 집·울타리, 결계·성, 이벤트 대상 표식은 PropField 밖이라 부서지지 않는다.
   */
  breakProps(
    ax: number, ay: number, bx: number, by: number, halfWidth: number, onBreak?: (p: BrokenProp) => void, ha = 0, hb = 0,
  ): number {
    return this.props.breakAlong(ax, ay, bx, by, halfWidth, onBreak, ha, hb);
  }

  /** 이번 들판에서 부서진 소품 수. */
  get brokenProps(): number { return this.props.brokenCount; }

  yardObstacles(radius: number) { return this.props.yardObstacles(radius); }

  /** 부서진 소품을 모두 되돌린다(새 들판). */
  restoreProps(): void {
    this.props.restore();
  }

  /** 부서지는 소품의 파편 색·키. */
  propLook(kind: BrokenProp['kind']): PropLook | undefined {
    return this.props.look(kind);
  }

  /** done에 없는 이벤트 대상 자리에 표식을 세운다. */
  setLandmarks(done: string[]): void {
    this.landmarks.setDone(done);
  }

  /** 엔딩 동안 하늘의 표식(빛기둥·깃발)을 감춘다. */
  showLandmarks(on: boolean): void { this.landmarks.show(on); }

  // ── 고정 물체 ──────────────────────────────────────────────────

  /** 성 앞 용암 해자. 길은 다리처럼 그 위를 지난다. 땅보다 6cm 위. */
  private buildMoat(): THREE.MeshBasicMaterial {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff5a1a, transparent: true });
    // 식은 껍질이 갈라진 사이로 뜨거운 속이 보이고, 가장자리는 들쭉날쭉하다
    mat.onBeforeCompile = s => {
      s.uniforms.uFlow = this.flow;
      s.vertexShader = 'varying vec2 vBank;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvBank = position.xy;');
      s.fragmentShader = `varying vec2 vBank; uniform float uFlow;
        float cell(vec2 p){ vec2 i = floor(p), f = fract(p); float a = 9., b = 9.;
          for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 g = vec2(x, y), h = fract(sin(vec2(dot(i + g, vec2(127.1, 311.7)), dot(i + g, vec2(269.5, 183.3)))) * 43758.5453);
            float d = length(g + .5 + .4 * sin(uFlow * .5 + 6.283 * h) - f); if (d < a) { b = a; a = d; } else b = min(b, d); }
          return b - a; }
        ` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float rim = 8. - abs(vBank.y) - 1.1 * sin(vBank.x * .43) - .6 * sin(vBank.x * 1.17 + 1.);
        float seam = cell(vec2(vBank.x * .19, vBank.y * .34 + .1 * uFlow));
        float hot = 1. - smoothstep(.05, .34, seam);
        diffuseColor.rgb = mix(vec3(.36, .055, .05) * diffuseColor.r, mix(diffuseColor.rgb, vec3(1., .74, .24), smoothstep(.5, 1., hot)), smoothstep(.05, .6, hot));
        diffuseColor.rgb = mix(vec3(.13, .05, .08), diffuseColor.rgb, smoothstep(.5, 1.5, rim));
        diffuseColor.a = smoothstep(0., .3, rim);`);
    };
    const half = this.data.balance.roadHalf;
    const w = 120;
    for (const s of [-1, 1]) {
      const moat = new THREE.Mesh(new THREE.PlaneGeometry(w, 16), mat);
      moat.rotation.x = -Math.PI / 2;
      this.stage.place(moat, s * (half + 0.8 + w / 2), this.data.zones.demonLordAt - 20, 0.06);
      this.stage.origin.add(moat);
    }
    return mat;
  }
}

/** 막에서 물결이 번질 자리: 화면 좌표의 맞은 곳을 막의 가운데에서 본 방향으로 바꾼다. */
function strike(veil: ReturnType<typeof makeVeil>, x: number, y: number, z: number): void {
  veil.worldToLocal((veil.material.uniforms.uAt.value as THREE.Vector3).set(x, y, z)).normalize();
}

/** 무너지는 성 하나: 조각마다 조금씩 늦게, 점점 빠르게 땅으로 꺼지며 기운다(꼭대기의 85%만큼 꺼져 낮은 잔해 더미가 남는다). */
class Ruin {
  k = 0;
  /** 무너지기 전 조각들의 높이·기울기와 꼭대기 높이(성 좌표, 처음 무너뜨릴 때 잡아 둔다) */
  private rest: { o: THREE.Object3D; y: number; rz: number; rx: number; top: number }[] | null = null;

  constructor(private readonly group: THREE.Group) {}

  /** t 0(서 있음) .. 1(다 무너짐). 화면만 바꾼다. */
  set(t: number): void {
    const k = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
    this.k = k;
    if (!this.rest) {
      if (k === 0) return;
      const c = this.group;
      c.updateWorldMatrix(true, true);
      const base = c.getWorldPosition(new THREE.Vector3()).y;
      const box = new THREE.Box3();
      this.rest = c.children.map((o) => ({
        o, y: o.position.y, rz: o.rotation.z, rx: o.rotation.x, top: (box.setFromObject(o).max.y - base) / c.scale.y,
      }));
    }
    const n = this.rest.length;
    this.rest.forEach((r, i) => {
      // 조각마다 시작이 다르다(결정적인 섞기), 각자 남은 시간 동안 가속하며 꺼진다
      const delay = ((i * 7919) % n) / n * 0.45;
      const u = Math.min(1, Math.max(0, (k - delay) / (1 - delay)));
      const side = i % 2 === 0 ? 1 : -1;
      r.o.position.y = r.y - u * u * r.top * 0.85;
      r.o.rotation.z = r.rz + side * u * 0.22;
      r.o.rotation.x = r.rx + u * 0.12;
    });
  }
}
