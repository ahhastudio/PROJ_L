// 발사 컷인의 얼굴 그림: 두 번째 카메라가 실제 3D 배우의 얼굴(FACE_SOCKET, 없으면 몸 위쪽)을 앞에서 비춰
// 렌더 타깃 한 장을 사람 수만큼 나눈 칸에 한 명씩 그린다. 그 카메라는 CUTIN_LAYER만 보므로 배우(와 빛)만 그려지고
// 바탕은 투명하다. 그 그림을 ScreenFx가 비스듬히 나뉜 만화 칸 안에 붙이며 깊이·색의 경계에 먹선을 긋는다.
// 컷인이 도는 동안만 그린다.
import * as THREE from 'three';
import type { ClassId, SpiritLevels } from '../sim/types';
import { FACE_SIZE_DEFAULT, FACE_SOCKET } from './assets';
import { WEAPON_CORE, gatherPoint } from './hero-weapons';
import { reveal } from './reveal';
import type { Stage } from './scene';
import { TRIO_STRIKES } from '../spectacle';
import { GUARDIAN_ENTRY, GUARDIAN_PUNCH, layoutSquad, squadLayout, squadTurn } from './squad-cut';
import { BEASTS, BeastPack } from './beasts';
import { guardianEye } from '../guardian-size';
import { framePanel } from '../storyboard/framing';
import { toonTarget } from './toon';
import { SIDE_GROW } from './duo-cut';

/** 컷인 카메라만 보는 층(배우와 빛에 더 켠다). */

export const CUTIN_LAYER = 5;
/** 주인공 칸이 화면을 채울 때 화면 밖으로 넘치는 배율(칸 가장자리의 흐려지는 띠를 감춘다, duo-cut.ts leadBox와 같은 값). */
const OVERSCAN = 1.1;
const MAX_TILES = 4;
/** 3인 컷인에서 무기를 쥐고 차례를 기다리는 주인공의 칸. 무기가 잘리지 않게 얼굴 크기는 그대로 두고 둘레를 이만큼 더 담는다. */
export const ARMED = 2;
const ARMED_GROW = 1.75;
/** 3인 컷인에서 공격을 마친 동료가 화면 밖으로 나갈 때까지의 진행(trio-cut.ts pass). */
const LEAVE = .152;
// 정면 돌진 끝의 화각 배율과 얼굴 중심 높이(정사각형 칸 기준). 청룡은 머리가 높고 현무는 낮다.
const SQUAD_CLOSE = {
  sword:  { zoom: 1.53, focus: .19 },
  archer: { zoom: 1.58, focus: .49 },
  mage:   { zoom: 1.79, focus: .10 },
  priest: { zoom: 1.57, focus: -.21 },
} as const;
/** 그림의 긴 변 상한(px). */
const MAX_SIDE = 2048;
/** 칸의 빗변: 화면 짧은 쪽을 가로지르는 동안 옆으로 밀리는 몫(화면 높이·폭 대비, screen-fx.ts와 같은 값). */
export const CUT_SLANT = 0.16;
/** 그 카메라가 얼굴에서 떨어진 거리(m)와 볼 수 있는 가장 먼 거리. */
const DIST = 2.2;
export const CUT_FAR = 60;

/** 화면비 aspect에서 n칸으로 나눌 때 칸 하나(빗변까지 감싸는 네모)의 가로/세로. 가로 화면은 세로로 긴 칸, 세로 화면은 가로로 긴 칸. */
export function cutTileAspect(aspect: number, n: number): number {
  return aspect >= 1 ? aspect / n + CUT_SLANT : aspect / (1 / n + CUT_SLANT * aspect);
}

/** 칸 하나가 세로로 담는 폭(m): 머리 크기 head(m)에 비례해 어느 모델이든 머리가 칸에서 차지하는 몫이 같다. */
export function faceSpan(tileAspect: number, head: number): number {
  const h = Number.isFinite(head) && head > 0 ? head : FACE_SIZE_DEFAULT;
  return Math.max(0.62, 0.86 / Math.max(0.1, tileAspect)) * (h / FACE_SIZE_DEFAULT);
}

/** 발동 때 한 번만 뽑는다. 컷인용 배열만 바꾸므로 실제 대형과 기술 순서는 유지된다. */
export function orderCutCast<T extends { cls: ClassId }>(cast: T[], main: ClassId): T[] {
  if (cast.length === 2 && cast[1].cls === main) cast.reverse();
  if (cast.length === 3) {
    // 앞에서 본 왼쪽, 오른쪽 동료가 차례로 기를 보내고 중앙에서 기다리던 주인공이 마무리한다(발동·발사 장면의 좌우와 같다).
    const center = cast.findIndex(m => m.cls === main);
    if (center >= 0) { const [lead] = cast.splice(center, 1); cast.reverse().push(lead); }
  }
  return cast;
}

export class CutInRenderer {
  readonly target: THREE.WebGLRenderTarget;
  spiritLevels?: SpiritLevels;
  /** 셰이더와 나누는 값: hug·lead는 부르는 쪽이 정하고 나머지는 render가 채운다. */
  view: { hug: number; lead: number; leadAspect: number; leadGrow: number; hugSpan: number; sheet: THREE.Vector4[] } = {
    hug: 0, lead: -1, leadAspect: 1, leadGrow: 1, hugSpan: 1, sheet: Array.from({ length: MAX_TILES }, () => new THREE.Vector4(0, 0, 1, 1)),
  };
  /** 컷인 자세를 잡기 전, 본 장면에서 주인공 얼굴이 있던 자리와 향한 쪽 */
  private readonly stageFace = new THREE.Vector3();
  private readonly stageTurn = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion();
  private readonly guardians = new BeastPack().prepare();
  get guardiansReady(): boolean { return this.guardians.ready; }
  private readonly panel = new THREE.Scene();
  private readonly match = new THREE.Matrix4();
  private readonly dest = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private readonly frontal = new THREE.PerspectiveCamera(34, 1, .05, CUT_FAR * 3);
  private readonly cam = new THREE.PerspectiveCamera(30, 4, 0.05, CUT_FAR);
  /** 2인: 앞 영웅의 칸을 찍은 카메라와, 그때 내민 손바닥의 자리(세계) */
  readonly shooter = new THREE.PerspectiveCamera();
  readonly palm = new THREE.Vector3();
  private sun: THREE.DirectionalLight | null = null;
  private readonly hand = new THREE.Vector3();
  private readonly faces = new WeakMap<THREE.Object3D, THREE.Object3D | null>();
  private readonly face = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly savedSun = new THREE.Vector3();
  private readonly clear = new THREE.Color();
  private readonly box = new THREE.Box3();
  private readonly size = new THREE.Vector2();
  private readonly squad = squadLayout();

  constructor(private readonly stage: Stage) {
    this.target = toonTarget(1280, 720, 4);
    this.cam.layers.set(CUTIN_LAYER);
    this.panel.add(this.guardians.group);
    // 빛도 카메라 층을 따르므로 장면의 빛에 컷인 층을 켠다
    stage.scene.traverse((o) => {
      if ((o as THREE.Light).isLight) {
        o.layers.enable(CUTIN_LAYER);
        if ((o as THREE.DirectionalLight).isDirectionalLight && !this.sun) this.sun = o as THREE.DirectionalLight;
      }
    });
  }

  /** 신수와 영웅(heroes)의 칸에 쓸 셰이더를 만들기 시작한다(draw면 신수를 한 번 그려 형상까지 올린다). 컷인은 색을 다르게 담는 그림판이라 본 화면의 셰이더를 못 쓴다. */
  prepare(draw = false, heroes: readonly THREE.Object3D[] = []): void {
    const r = this.stage.renderer, before = r.getRenderTarget(), back = reveal(this.panel);
    try {
      r.setRenderTarget(this.target);
      if (draw) r.render(this.panel, this.frontal); else r.compile(this.panel, this.frontal);
      for (const o of heroes) r.compile(o, this.cam, this.stage.scene);
    } finally {
      back();
      r.setRenderTarget(before);
    }
  }

  /** 컷인 자세를 잡기 전에 부른다: 본 장면 카메라가 보던 주인공 얼굴의 자리를 기억한다. */
  mark(lead: THREE.Object3D): void {
    lead.updateWorldMatrix(true, true);
    const face = this.socketOf(lead) ?? lead;
    face.getWorldPosition(this.stageFace);
    face.getWorldQuaternion(this.stageTurn);
    this.lead = lead;
    face.getWorldDirection(this.fwd);
    this.party0.set(lead, Math.atan2(this.fwd.x, this.fwd.z));
  }
  private lead?: THREE.Object3D;
  private readonly party0 = new WeakMap<THREE.Object3D, number>();

  private socketOf(obj: THREE.Object3D): THREE.Object3D | null {
    let face = this.faces.get(obj);
    if (face === undefined) this.faces.set(obj, face = obj.getObjectByName(FACE_SOCKET) ?? null);
    return face;
  }

  /** objects[i]를 칸 i에 그린다. t: 컷인 진행 0..1(천천히 다가간다). party: 칸에 끼어들지 않게 숨길 파티 모두. */
  render(objects: readonly THREE.Object3D[], t: number, party: readonly THREE.Object3D[] = objects, panels: readonly (ClassId | undefined)[] = [], palms?: THREE.Vector4[], live?: BeastPack, reveal = 0, frames?: THREE.Vector4[], palmDepth?: THREE.Vector2[]): void {
    const r = this.stage.renderer;
    const scene = this.stage.scene;
    if (!objects.length) return;
    // 그림 크기를 화면에 맞춘다(고해상도 화면에서도 얼굴이 흐려지지 않게, 상한 있음)
    r.getDrawingBufferSize(this.size);
    const fit = Math.min(1, MAX_SIDE / Math.max(this.size.x, this.size.y, 1));
    const W = Math.max(64, Math.round(this.size.x * fit)), H = Math.max(64, Math.round(this.size.y * fit));
    if (this.target.width !== W || this.target.height !== H) this.target.setSize(W, H);
    const prevTarget = r.getRenderTarget();
    const prevAuto = r.autoClear, prevShadows = r.shadowMap.autoUpdate;
    const shown = party.map(o => o.visible);
    r.getClearColor(this.clear);
    const prevAlpha = r.getClearAlpha();
    const bg = scene.background;
    if (this.sun) this.savedSun.copy(this.sun.position);
    try {
      scene.background = null;
      r.autoClear = false;
      r.shadowMap.autoUpdate = false;      // 컷인은 해를 잠깐 옮겨 쓰므로 그림자를 다시 만들지 않는다
      r.setClearColor(0x000000, 0);
      this.target.scissorTest = false;
      this.target.viewport.set(0, 0, W, H);
      r.setRenderTarget(this.target);
      r.clear(true, true, true);
      this.drawTiles(objects, t, party, panels, palms, live, reveal, frames, palmDepth);
    } finally {
      party.forEach((o, i) => { o.visible = shown[i]; });
      this.target.scissorTest = false;
      if (this.sun) this.sun.position.copy(this.savedSun);
      scene.background = bg;
      r.setClearColor(this.clear, prevAlpha);
      r.autoClear = prevAuto;
      r.shadowMap.autoUpdate = prevShadows;
      r.setRenderTarget(prevTarget);
    }
  }

  private drawTiles(objects: readonly THREE.Object3D[], t: number, party: readonly THREE.Object3D[], panels: readonly (ClassId | undefined)[], palms: THREE.Vector4[] | undefined, live: BeastPack | undefined, reveal: number, frames?: THREE.Vector4[], palmDepth?: THREE.Vector2[]): void {
    const { renderer: r, scene } = this.stage, { width: W, height: H } = this.target;
    const n = Math.min(MAX_TILES, objects.length);
    const screen = this.size.x / Math.max(1, this.size.y), wide = screen >= 1, tile = cutTileAspect(screen, n);
    const assembled = n === 4;
    const joined = assembled && panels.filter(Boolean).length === 4 && t >= GUARDIAN_ENTRY && this.guardians.ready;
    if (assembled) layoutSquad(t, this.view.lead, this.view.hug, screen, joined, this.squad);
    const target = joined && reveal > 0 ? live : undefined;
    if (target) {
      this.stage.camera.updateMatrixWorld();
      // 이번 프레임의 신수는 컷인에 한 번만 그린다. 다음 전투 갱신 때 가시성이 복원된다.
      target.group.visible = false;
    }
    // 3인은 공격을 마치고 나간 동료의 자리를 남은 사람이 나눠 가져 점점 또렷해진다
    const trio = n === 3, gone = trio ? TRIO_STRIKES.slice(0, 2).filter((at) => t >= at + LEAVE).length : 0, left = n - gone;
    const cols = assembled ? 2 : wide ? left : 1;
    const rows = assembled ? 2 : wide ? 1 : left;
    const v = this.view, alone = v.hug >= 1 && v.lead >= 0;
    v.leadAspect = v.leadGrow = 1;
    for (let i = 0; i < n; i++) {
      // 주인공 얼굴만 화면을 채우는 동안에는 그림 한 장을 다 써서 또렷하게 그린다
      if ((alone && i !== v.lead) || i < gone) continue;
      const slot = i - gone;
      let w = alone ? W : W / cols, h = alone ? H : H / rows, x = alone ? 0 : slot % cols * w, y = alone ? 0 : Math.floor(slot / cols) * h;
      if (assembled && !alone && v.hug > .02 && v.lead >= 0) {
        // 물러나는 중인 주인공은 아직 화면의 절반을 넘는다. 그림도 그만큼 넓게 써서 흐려지지 않게 한다
        const big = Math.floor(W * 2 / 3), third = Math.floor(H / 3), order = (i ^ v.lead) - 1;
        if (i === v.lead) { w = big; h = H; x = y = 0; } else { w = W - big; h = third; x = big; y = order * third; }
      }
      v.sheet[i].set(x / W, y / H, w / W, h / H);
      this.target.viewport.set(x, y, w, h);
      this.target.scissor.set(x, y, w, h);
      this.target.scissorTest = true;
      r.setRenderTarget(this.target);
      const cls = panels[i];
      if (cls && (n === 1 || (assembled && t >= GUARDIAN_ENTRY)) && this.guardians.ready) {
        // 단독 발사는 짧은 한 칸, 합동기는 네 칸이 동시에 렌즈를 향해 돌진한다.
        // 네 신수는 멀리서 생겨나지 않는다: 이미 달려드는 중에 칸을 찢고, 차례로 렌즈를 덮친 뒤에도 계속 다가온다.
        const age = this.squad.drive.w + .02 - .012 * squadTurn(i, this.view.lead), dash = THREE.MathUtils.clamp(age / .34, 0, 1);
        const ram = joined ? this.squad.beat[i].z : 0;
        const k = n === 1 ? THREE.MathUtils.smoothstep(t, 0, .65) : .72 + .28 * (1 - (1 - dash) ** 2.4);
        const follow = n === 1 ? THREE.MathUtils.smoothstep(t, .65, 1)
          : THREE.MathUtils.smoothstep(t, joined ? GUARDIAN_PUNCH - .045 : GUARDIAN_PUNCH, joined ? 1.065 : 1.14);
        const bound = Math.sin(k * Math.PI);
        this.guardians.portrait(cls, this.spiritLevels, target);
        // Compose around the eyes, not the bounding box of the tail and wings.
        const level = this.spiritLevels?.[cls] ?? 5;
        const height = BEASTS[cls].y * .8 + guardianEye(cls, level);
        const far = {sword:15.4,archer:19.8,mage:17.6,priest:19.6}[cls];
        // 초반에는 전신을 보이고, 마지막에 얼굴을 중심으로 각 칸을 채운다.
        // 대열이 전진하는 동안 줌을 시작하고, 네 칸이 열리기까지 얼굴로 계속 접근한다.
        const rush = assembled ? THREE.MathUtils.smoothstep(k, .30, 1) : 0;
        const close = joined ? .35 * rush + .65 * THREE.MathUtils.smoothstep(t, .81, 1.04) : rush;
        const { zoom, focus } = SQUAD_CLOSE[cls];
        this.frontal.aspect = screen;
        const portrait = 1 + .16 * (1 - THREE.MathUtils.smoothstep(screen, .48, 1));
        this.frontal.zoom = 1 + (zoom * portrait - 1) * close;
        this.frontal.updateProjectionMatrix();
        const projection = this.frontal.projectionMatrix;
        projection.elements[9] = focus * close * this.frontal.zoom * Math.min(1, screen) * (1 + .12*follow);
        const near = cls === 'archer' || cls === 'mage' ? .99 : .89;
        const distance = far * (.46+.135*(level-1)) * (THREE.MathUtils.lerp(1.87, near, k) - .084*follow) / Math.min(1,screen);
        const side = i % 2 ? -1 : 1;
        this.frontal.position.set(side*(1.55*(1-k)+.64*bound), height + .85 - 1.26*k, -distance);
        this.frontal.lookAt(0, height - .25*bound - .13*(1-k), 0);
        // 고개를 털며 울부짖는다
        const thrash = joined && age > 0 ? .13 * Math.sin(age * 23) * Math.exp(-age / .3) - .09 * ram : 0;
        this.frontal.rotateZ(side * (.13*bound + .035*(1-follow) + thrash));
        if (joined) {
          // 칸에 가두지 않는다: 날개와 발톱이 칸금을 넘고, 앞선 몸이 이웃을 가린다(깊이를 함께 쓴다).
          const left = 1 - reveal, cell = this.squad.cell[i];
          this.target.viewport.set(0, 0, W, H);
          this.target.scissor.set(0, 0, W, H);
          r.setRenderTarget(this.target);
          if (target) this.matchFlight(cls, target, reveal);
          if (frames) framePanel(this.frontal,frames[i]);
          const p = this.frontal.projectionMatrix.elements, end = this.stage.camera.projectionMatrix.elements;
          const crop = .5 * (1.09 + .19*k + .07*follow) * (1.14 + .1 * dash * (2 - dash) + .2 * Math.max(0, age) + .17 * ram);
          p[0] = THREE.MathUtils.lerp(p[0] * crop, end[0], reveal);
          p[5] = THREE.MathUtils.lerp(p[5] * crop, end[5], reveal);
          p[1] *= crop * left;
          p[4] *= crop * left;
          p[8] = (1 - 2*cell.x + p[8]*crop) * left;
          // 청룡은 고개를 높이 쳐들므로 눈이 화면 안에 남게 내려 앉힌다
          p[9] = (1 - 2*cell.y + p[9]*crop + (cls === 'archer' ? .17 * dash : 0)) * left;
        }
        this.frontal.projectionMatrixInverse.copy(projection).invert();
        r.render(this.panel, this.frontal);
        continue;
      }
      this.aim(objects[i], i, t, tile, n);
      // 합동기 컷인은 각 타일 중심을 기준으로 두 손을 투영한다.
      if (n >= 2 && palms) {
        this.cam.updateMatrixWorld();
        const pair = palms[i];
        for (const j of [0, 1]) {
          const bone = objects[i].getObjectByName(j ? 'hand_l' : 'hand_r');
          if (bone) {
            bone.getWorldPosition(this.hand);
            if (n === 2 && i + j === 0) { this.shooter.copy(this.cam, false); this.palm.copy(this.hand); }
            this.hand.applyMatrix4(this.cam.matrixWorldInverse);
            palmDepth?.[i]?.setComponent(j, -this.hand.z);
            this.hand.applyMatrix4(this.cam.projectionMatrix);
          } else {
            this.hand.set(j ? .24 : -.24, -.4, 0);
            palmDepth?.[i]?.setComponent(j, DIST);
          }
          // 칸 안의 자리(칸 전체 = 1)
          pair.setComponent(j * 2, .5 * this.hand.x);
          pair.setComponent(j * 2 + 1, .5 * this.hand.y);
        }
        // 3인은 손이 아니라 무기에서 쏜다
        const point = trio && gatherPoint(objects[i]);
        if (point) {
          point.getWorldPosition(this.hand).applyMatrix4(this.cam.matrixWorldInverse);
          palmDepth?.[i]?.set(-this.hand.z, -this.hand.z);
          this.hand.applyMatrix4(this.cam.projectionMatrix);
          pair.set(.5 * this.hand.x, .5 * this.hand.y, .5 * this.hand.x, .5 * this.hand.y);
        }
      }
      // 칸마다 한 명: 곁에 선 동료가 끼어들지 않게
      for (const o of party) o.visible = o === objects[i];
      // 큰 무기가 얼굴을 가리지 않게 얼굴만 그린다(3인은 저마다 무기로 공격하므로 쥔 채로)
      const weapon = objects[i].getObjectByName(WEAPON_CORE), held = weapon?.visible ?? false;
      if (weapon && !trio) weapon.visible = false;
      try { r.render(scene, this.cam); }
      finally { if (weapon) weapon.visible = held; }
    }
  }

  /** 전투 카메라를 신수의 몸 기준으로 변환해 위치·회전·배율을 모두 일치시킨다. */
  private matchFlight(cls: ClassId, live: BeastPack, weight: number): void {
    const source = this.guardians.bodyOf(cls)!, destination = live.bodyOf(cls)!;
    source.updateWorldMatrix(true, false);
    destination.updateWorldMatrix(true, false);
    this.match.copy(destination.matrixWorld).invert().premultiply(source.matrixWorld).multiply(this.stage.camera.matrixWorld);
    this.match.decompose(this.dest, this.rotation, this.scale);
    this.frontal.position.lerp(this.dest, weight);
    this.frontal.quaternion.slerp(this.rotation, weight);
  }

  /** 칸 하나의 카메라: 얼굴 앞 조금 옆에서 비스듬히(칸마다 반대로 기울여) 본다. 해는 카메라 쪽 위에서 얼굴을 비춘다. */
  private aim(obj: THREE.Object3D, i: number, t: number, aspect: number, count: number): void {
    const duo = count === 2, trio = count === 3, center = trio && i === 2;
    const phase = trio ? t - TRIO_STRIKES[i] : 0;
    obj.updateWorldMatrix(true, true);
    const face = this.socketOf(obj);
    if (face) face.getWorldPosition(this.face);
    else {
      // 소켓이 없는 모델: 몸 상자 꼭대기에서 조금 아래
      this.box.setFromObject(obj);
      this.face.set((this.box.min.x + this.box.max.x) / 2, this.box.max.y - (this.box.max.y - this.box.min.y) * 0.12, (this.box.min.z + this.box.max.z) / 2);
    }
    (face ?? obj).getWorldDirection(this.fwd);    // 얼굴(없으면 배우)의 앞(+z): 차지 자세로 몸을 틀어도 얼굴을 본다
    this.fwd.y = 0;
    if (this.fwd.lengthSq() < 1e-6) this.fwd.set(0, 0, 1);
    this.fwd.normalize();
    this.right.crossVectors(this.fwd, this.up).normalize();
    const rear = duo && i === 1, squad = count === 4;
    const straight = rear || squad;
    const side = center || straight ? 0 : duo || i % 2 === 0 ? 1 : -1;
    // 세로로 보이는 폭(m). 머리 크기(얼굴 소켓의 faceSize, 매니페스트 size)에 맞춰
    // 줄이고 늘려 어느 모델이든 얼굴이 도형 머리처럼 칸을 채운다
    const head = (face?.userData.faceSize as number | undefined) ?? FACE_SIZE_DEFAULT;
    // 2인은 손을 뻗을 때 정면을 본다. 3인은 공격 직전 각자의 정면을 거쳐 옆으로 비켜선다.
    const align = duo ? THREE.MathUtils.smoothstep(t, .17, .77) : 0;
    const rush = trio ? THREE.MathUtils.smoothstep(phase, -.2, .01) : 0;
    const bank = trio && !center ? THREE.MathUtils.smoothstep(phase, .01, .15) : 0;
    // 4인: 박자마다 다가서고(노려보기 → 제 차례의 포효) 터질 때까지 렌즈로 밀고 든다.
    const beat = this.squad.beat[i], lunge = squad ? beat.x : 0, close = Math.min(1, lunge), swell = squad ? beat.y : 0, push = squad ? this.squad.drive.x : 0;
    const span = squad ? head * (2.95 - .32 * swell - .5 * lunge) * (1 - .44 * push) : trio ? head * 3.58 : duo ? head * (i ? 4.36 : 4.14) : faceSpan(aspect, head);
    // 4인은 화각을 넓히며 실제로 다가가 코앞의 얼굴과 주먹이 렌즈로 쏟아지게 한다(얼굴 크기는 span이 정한다)
    const dist = DIST * (duo ? .89 - .095 * align : trio ? 1 - .15 * rush : squad ? 1 - .1 * swell - .16 * close - .2 * push : 1 - .14 * t);
    const cam = this.cam;
    const angle = trio ? .48 * (1 - rush) + .12 + .75 * bank : duo ? .27 - .18 * align : .32;
    cam.position.copy(this.face).addScaledVector(this.fwd, dist).addScaledVector(this.right, side * dist * angle);
    // 정면 구도는 카메라와 초점을 함께 내려 눈높이를 유지한다.
    const faceDrop = span * (trio ? .046 : duo ? (rear ? .078 : .066) : squad ? .108 - .088 * close + .06 * push : .04);
    cam.position.y -= straight ? faceDrop : trio ? .32 - .18 * rush : duo ? .24 : .1;
    cam.aspect = duo || trio || squad ? 1 : aspect;
    cam.fov = (2 * Math.atan(span / 2 / (squad ? dist : DIST)) * 180) / Math.PI;
    cam.updateProjectionMatrix();
    cam.up.set(0, 1, 0);
    // 얼굴을 칸 한가운데보다 조금 위에
    this.face.y -= faceDrop;
    cam.lookAt(this.face);
    const roll = side * (.13 - .2 * rush + .55 * bank);
    cam.rotateZ(trio ? roll : duo ? side * (.095 - .06 * align) : side * (.08 - .062 * close));
    const hug = i === this.view.lead ? this.view.hug : 0, room = trio && i === ARMED ? ARMED_GROW - 1 : 0;
    if (hug > 0) this.leaveStage(obj, hug, room);
    else if (room) this.widen(1 + room);
    else if (trio) this.spread(SIDE_GROW);
    if (this.sun) {
      const main = this.party0.get(this.lead ?? obj);
      if (main !== undefined) {
        // 마당에서 주인공이 받던 빛 그대로: 그때 보던 쪽을 이 칸의 얼굴이 보는 쪽에 맞춰 해를 돌린다
        this.sun.position.copy(this.savedSun).sub(this.sun.target.position)
          .applyAxisAngle(this.up, Math.atan2(this.fwd.x, this.fwd.z) - main).add(this.sun.target.position);
      } else {
        this.sun.position.copy(this.sun.target.position)
          .addScaledVector(this.fwd, 60).addScaledVector(this.right, side * 30);
        this.sun.position.y += 50;
      }
      if (hug > 0) this.sun.position.lerp(this.savedSun, hug);
    }
  }

  /** 얼굴 크기는 그대로 두고 칸과 화각을 같은 배율로 넓힌다. */
  private widen(grow: number): void {
    this.view.leadGrow = grow;
    this.spread(grow);
  }
  private spread(grow: number): void {
    this.cam.fov = 2 * Math.atan(Math.tan(this.cam.fov * Math.PI / 360) * grow) * 180 / Math.PI;
    this.cam.updateProjectionMatrix();
  }

  /** 본 장면 카메라가 얼굴을 보던 자리·방향·화각에서 컷인 구도로 물러난다(hug 1 → 0). 첫 장은 본 장면의 마지막 장과 겹친다. */
  private leaveStage(obj: THREE.Object3D, hug: number, room: number): void {
    const main = this.stage.camera, cam = this.cam, v = this.view;
    main.getWorldPosition(this.dest);
    main.getWorldQuaternion(this.rotation);
    const screen = this.size.x / Math.max(1, this.size.y), tan = Math.tan(main.fov * Math.PI / 360);
    v.hugSpan = 2 * tan * this.dest.distanceTo(this.stageFace) / (this.size.y / Math.min(this.size.x, this.size.y));
    // 컷인 자세에서는 고개가 돌아가 있다. 얼굴을 기준으로 같은 쪽에서 보도록 카메라를 함께 돌린다.
    const face = this.socketOf(obj) ?? obj;
    face.getWorldPosition(this.hand);
    face.getWorldQuaternion(this.turn).multiply(this.stageTurn.invert());
    this.stageTurn.invert();
    this.dest.sub(this.stageFace).applyQuaternion(this.turn).add(this.hand);
    this.rotation.premultiply(this.turn);
    cam.position.lerp(this.dest, hug);
    cam.quaternion.slerp(this.rotation, hug);
    const own = Math.tan(cam.fov * Math.PI / 360);
    // 물러나는 도중에는 칸과 화각을 같은 배율로 넓혀, 얼굴 크기는 그대로 두고 머리끝과 허리가 칸에 잘리지 않게 한다
    v.leadGrow = 1 + Math.max(room, .75 * THREE.MathUtils.smoothstep(hug, 0, .12)) * (1 - THREE.MathUtils.smoothstep(hug, .8, 1));
    cam.fov = 2 * Math.atan(own * (tan * OVERSCAN / own) ** hug * v.leadGrow) * 180 / Math.PI;
    v.leadAspect = cam.aspect = cam.aspect * (screen / cam.aspect) ** hug;
    cam.updateProjectionMatrix();
  }
}
