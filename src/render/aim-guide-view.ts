// 차지 중 조준 안내선: 지금 놓으면 나갈 실제 탄도(방위·수평 보정 높낮이·발사 높이)를 직업 색 띠 하나로 그린다.
// 카메라는 탄도선 위에 있어 가까운 과녁에서 조준선(화면 가운데)과 조금 어긋나지만, 이 띠는 어느 거리에서든
// 기술이 지나갈 바로 그 자리를 보여 준다. 띠는 카메라를 향해 서고 폭은 화면에서 거의 일정하며 멀수록 옅어진다.
// 메시 하나, 꼭짓점은 매 프레임 CPU로 고친다(조각 SEGMENTS개).
import * as THREE from 'three';
import { guideAlpha, guideLength, shotLine, type ShotLine, type ShotTuning } from '../aim-guide';
import type { Stage } from './scene';

const SEGMENTS = 64;
/** 화면 세로 반높이에 대한 띠 반폭(NDC): 약 2px(720p) */
const HALF_WIDTH_NDC = 0.0065;
/** 용사 몸 앞 이 거리(m)까지는 차오른다(무기·몸을 덮지 않게) */
const START = 1.6;
/** 확대 0 / 1에서 그리는 길이(m) */
const NEAR_LEN = 70;
const FAR_LEN = 1400;

export class AimGuide {
  private readonly mesh: THREE.Mesh;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly line: ShotLine = { h0: 1.2, slope: 0, length: 0, end: null };
  private readonly color = new THREE.Color();
  private readonly cam = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private alpha = 0;

  constructor(private readonly stage: Stage, private readonly shot: ShotTuning) {
    const n = (SEGMENTS + 1) * 2;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < SEGMENTS; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    g.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
    this.mesh.name = 'aimGuide';
    stage.origin.add(this.mesh);
  }

  /**
   * 한 프레임. on: 차지 중(보인다). (wx, wy): 발사 지점, bearing: 지금 놓으면 나갈 방위, firedPitch: 수평 보정을 거친 높낮이,
   * zoom01: 차지 확대(길이), charge: 차지 비율(진하기), color: 선두 직업 색.
   */
  /** 지금 그려지고 있나(디버그). */
  get shown(): boolean { return this.mesh.visible; }

  update(on: boolean, wx: number, wy: number, bearing: number, firedPitch: number, zoom01: number, charge: number, color: string, dt: number, limit = Infinity): void {
    const want = on ? 0.45 + 0.3 * Math.min(1, Math.max(0, charge)) : 0;
    this.alpha += (want - this.alpha) * (1 - Math.exp(-(on ? 18 : 30) * Math.max(0, dt)));
    if (!on && this.alpha < 0.01) this.alpha = 0;
    this.mesh.visible = this.alpha > 0;
    if (!this.mesh.visible) return;
    const cam = this.stage.camera;
    const tan = Math.tan((cam.fov * Math.PI) / 360);
    // 카메라 자리(origin 기준): 띠를 카메라 쪽으로 세운다
    this.cam.copy(cam.position).sub(this.stage.origin.position);
    const line = shotLine(firedPitch, this.shot, guideLength(zoom01, NEAR_LEN, FAR_LEN), this.line);
    const sb = Math.sin(bearing), cb = Math.cos(bearing);
    // 탄도 방향(화면 좌표): 수평 1m당 (sin b, slope, -cos b)
    this.dir.set(sb, line.slope, -cb).normalize();
    this.color.set(color);
    const L = Math.min(limit, line.length);
    for (let i = 0; i <= SEGMENTS; i++) {
      // 앞쪽에 조각을 더 촘촘히(가까운 곳이 화면에서 크다)
      const u = i / SEGMENTS;
      const d = L * u * u;
      this.p.set(wx + sb * d, line.h0 + line.slope * d, -(wy + cb * d));
      this.to.copy(this.cam).sub(this.p);
      const dist = Math.max(0.1, this.to.length());
      this.side.crossVectors(this.dir, this.to).normalize();
      const hw = HALF_WIDTH_NDC * dist * tan;
      const a = guideAlpha(d, L, START, this.alpha);
      for (let s = 0; s < 2; s++) {
        const k = (i * 2 + s);
        const sign = s === 0 ? -1 : 1;
        this.pos[k * 3] = this.p.x + this.side.x * hw * sign;
        this.pos[k * 3 + 1] = this.p.y + this.side.y * hw * sign;
        this.pos[k * 3 + 2] = this.p.z + this.side.z * hw * sign;
        this.col[k * 4] = this.color.r;
        this.col[k * 4 + 1] = this.color.g;
        this.col[k * 4 + 2] = this.color.b;
        this.col[k * 4 + 3] = a;
      }
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
  }
}
