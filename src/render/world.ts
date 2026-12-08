// 배경 세계: 집을 중심으로 사방 10km의 땅. 모든 것은 stage.origin(떠다니는 원점) 아래 sim 세계 좌표에 놓인다.
// update(focusX, focusY)가 초점을 화면 원점으로 옮기고, 초점 주변 상세 소품을 다시 채우고, 대기를 맞춘다.
// 부분: 땅·길(ground.ts), 마당(yard.ts), 상세 소품(props.ts), 원경(vista.ts), 결계·성역(wards.ts),
// 이벤트 대상 표식(landmarks.ts), 하늘·대기(atmosphere.ts), 색(palettes.ts).
import * as THREE from 'three';
import type { GameData } from '../sim/types';
import { Atmosphere } from './atmosphere';
import { buildGround, buildRoad } from './ground';
import { LandmarkMarkers } from './landmarks';
import { castle } from './models';
import { blendPalette, newPalette, Weights } from './palettes';
import { PropField } from './props';
import { bearingOfDir, type Stage } from './scene';
import { Vista } from './vista';
import { Wards } from './wards';
import { Yard } from './yard';

/** 마왕성 모델 배율: 첨탑 끝이 약 260m, 성벽 폭 270m. 원경용 대역 없이 이 실제 모델 하나만 둔다. */
const CASTLE_SCALE = 1.8;
/** 대기 색은 초점에서 시선 방향으로 이만큼 앞의 자리 색을 쓴다(돌아서면 하늘빛도 그 구역 쪽으로). */
const ATMOS_LOOK_AHEAD = 300;

export class World {
  private readonly stage: Stage;
  private readonly data: GameData;
  private readonly atmosphere: Atmosphere;
  private readonly props: PropField;
  private readonly vista: Vista;
  private readonly wards: Wards;
  private readonly landmarks: LandmarkMarkers;
  private readonly yard: Yard;
  private readonly moat: THREE.MeshBasicMaterial;
  private readonly weights: Weights;
  private readonly palette = newPalette();
  private readonly dir = new THREE.Vector3();
  private readonly cam: [number, number] = [0, 0];
  private lastT = -1;

  constructor(stage: Stage, data: GameData) {
    this.stage = stage;
    this.data = data;
    this.weights = new Weights(data);
    this.atmosphere = new Atmosphere(stage);
    buildGround(stage, data);
    buildRoad(stage, data);
    this.props = new PropField(stage, data);
    this.yard = new Yard(stage, data, this.props.models);
    this.vista = new Vista(stage, data);
    this.wards = new Wards(stage, data);
    this.landmarks = new LandmarkMarkers(stage, data);
    const c = castle();
    c.scale.setScalar(CASTLE_SCALE);
    stage.place(c, 0, data.zones.demonLordAt);
    stage.origin.add(c);
    this.moat = this.buildMoat();
    this.update(0, 0);
  }

  // ── 매 프레임 ──────────────────────────────────────────────────

  update(focusX: number, focusY: number): void {
    const t = performance.now() / 1000;
    const dt = this.lastT < 0 ? 1 / 60 : Math.min(0.25, t - this.lastT);
    this.lastT = t;
    const stage = this.stage;
    stage.setFocus(focusX, focusY);

    const cam = stage.camera;
    cam.updateMatrixWorld();
    cam.getWorldDirection(this.dir);
    const b = bearingOfDir(this.dir.x, this.dir.z);
    blendPalette(this.weights.at(focusX + Math.sin(b) * ATMOS_LOOK_AHEAD, focusY + Math.cos(b) * ATMOS_LOOK_AHEAD), this.palette);
    this.atmosphere.apply(this.palette);

    this.props.update(focusX, focusY);
    this.wards.update(t);
    const pulse = 0.85 + Math.sin(t * 3) * 0.15;
    this.props.setGlow(pulse);
    this.vista.setGlow(pulse);
    this.moat.color.setRGB(pulse, 0.35 * pulse, 0.1 * pulse);
    stage.renderToSim(cam.position, this.cam);
    this.yard.update(this.cam[0], this.cam[1], cam.position.y, focusX, focusY, dt);
  }

  /** 성역: 집 중심 반지름 reach × progress01의 원. */
  setSanctuary(reach: number, progress01: number): void {
    this.wards.setSanctuary(Math.max(0, reach * Math.min(1, Math.max(0, progress01))));
  }

  /** distance 결계 고리의 bearing 자리가 뚫렸다. */
  setWardBroken(distance: number, bearing: number): void {
    this.wards.setBroken(distance, bearing);
  }

  /** distance 결계 고리의 bearing 자리가 맞아 잠깐 번쩍인다. */
  flashWard(distance: number, bearing: number): void {
    this.wards.flash(distance, bearing, performance.now() / 1000);
  }

  /** 모든 결계 고리를 다시 온전하게(새 판). */
  clearWardBreaks(): void {
    this.wards.clearBroken();
  }

  /** done에 없는 이벤트 대상 자리에 표식을 세운다. */
  setLandmarks(done: string[]): void {
    this.landmarks.setDone(done);
  }

  // ── Task 21까지의 호환(배우 쪽이 아직 정북 길 좌표를 쓴다) ─────────

  /** @deprecated MonsterView 호환: 마왕령 결계의 정북 자리 번쩍임. */
  flashBarrier(): void {
    this.flashWard(this.data.zones.barrierAt, 0);
  }

  /** @deprecated MonsterView 호환: false면 마왕령 결계의 정북 자리를 뚫고, true면 모든 고리를 되돌린다. */
  setBarrierVisible(visible: boolean): void {
    if (visible) this.clearWardBreaks();
    else this.setWardBroken(this.data.zones.barrierAt, 0);
  }

  // ── 고정 물체 ──────────────────────────────────────────────────

  /** 성 앞 용암 해자. 길은 다리처럼 그 위를 지난다. 땅보다 6cm 위. */
  private buildMoat(): THREE.MeshBasicMaterial {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff5a1a });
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
