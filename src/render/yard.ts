import type { HouseSkin } from '../options';
import { bakedProp, preloadHomes } from './prop-assets';
import { DETAILED, ILLUSTRATED } from './art-direction';
// 마당: 한가운데 집, 둘레 둥근 울타리와 정북 문, 사방에 흩어진 소품.
// 카메라와 파티 사이를 가리는 것(집·나무·소품·울타리 칸)은 흐려진다: 집은 반투명, 나머지는 사라진다.
// 카메라가 몸통 안에 들어가면 아예 숨긴다. 판정은 src/yard-occlusion.ts(이력이 있어 가장자리에서 깜빡이지 않는다).
import * as THREE from 'three';
import type { GameData } from '../sim/types';
import type { YardRails } from '../sim/yard-rails';
import { OcclusionTrack, type Occluder, approachAlpha, type Point3 } from '../yard-occlusion';
import { yardPlant } from './canopy';
import { garden, house, type PropKind, type PropModel } from './models';
import { harmRail, RailChips } from './fence-harm';
import type { Stage } from './scene';
import { RelicPile } from './relic-pile';
import { YardRepairs } from './repairs';
import { addOutline, toonMaterial } from './toon';
import { gardenSling, readingBench, swayCrown, washday } from './yard-leisure';
import { GATE_WIDTH, LOW_FENCE_SCALE, disposeRail, barrels, bench, clothesline, fenceSpikes, hammock, mailbox, ringFence, well, woodpile, yardGate } from './yard-models';

const DEG = Math.PI / 180;
const HOUSE_SCALE = 0.9;
const HOUSE_FADE_RADIUS = 5.6;     // 시선이 집 중심에서 이 거리 안을 지나면 가린다고 본다
const HOUSE_FADE_HEIGHT = 9;       // 카메라가 이보다 높으면 지붕 너머로 보인다
const HOUSE_FADE_ALPHA = 0.28;
const FADE_RATE = 10;
/** 가림이 풀리려면 이만큼(m) 더 벗어나야 한다 */
const HYSTERESIS = 0.5;
/** 마당 울타리의 높이 배율: 넘어다보이되 막고 선 것이 보일 만큼 */
const YARD_FENCE = .8;
const chipLevel = (harm: number) => harm >= 1 ? 4 : harm >= .8 ? 3 : harm >= .55 ? 2 : harm >= .25 ? 1 : 0;
/** 소품 원기둥 반지름을 몸 상자 반폭의 이만큼으로(둥근 수관·통은 상자보다 작다) */
const PROP_RADIUS_SHARE = 0.8;
/** 이보다 낮은 소품(꽃밭·밭)은 몸을 가리지 않는다 */
const MIN_OCCLUDER_HEIGHT = 0.9;
/** 이보다 높은 소품은 상자 모서리까지를 몸으로 보아, 카메라가 기둥이나 줄기 앞에 서면 치운다. 낮고 넓은 텃밭은 눈앞을 덮지 않아 뺀다 */
const REACH_HEIGHT = 1.3;
const FENCE_SECTORS = 24;
const FENCE_HEIGHT = 1.45;
/** 울타리 한 단계마다 높아지는 비율과 상한, 무너지는 범위(라디안) */
const FENCE_GROW = 0.1;
const FENCE_GROW_MAX = 0.6;
const FENCE_BREAK_HALF = 0.75;
/** 울타리와 돌문이 솟고 내려가는 빠르기(1/초) */
const FENCE_RATE = 5;
/** 울타리 자리에 남는 경계선: 폭(m)과 색 */
const EDGE_WIDTH = 0.28, EDGE_COLOR = 0xd9c48c;

interface Fadable { mat: THREE.Material; outlines: THREE.Object3D[]; }

/** 흐려지는 것 하나: 그 메시의 재질들, 가림 판정, 지금 흐림 정도. */
interface Fader {
  root: THREE.Object3D;
  parts: Fadable[];
  track: OcclusionTrack;
  alpha: number;
  /** 가릴 때 목표 투명도(집은 반투명, 나머지는 0) */
  faded: number;
  /** 무너져서 안 보인다 */
  broken?: boolean;
  /** 땅속에 내려가 있다 */
  sunk?: boolean;
  /** 낮은 울타리 칸: 시야를 가리지 않아 흐리지 않는다 */
  solid?: boolean;
}

function fadablesOf(root: THREE.Object3D): Fadable[] {
  const out: Fadable[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.name === 'outline') return;
    out.push({ mat: o.material as THREE.Material, outlines: o.children.filter((c) => c.name === 'outline') });
  });
  return out;
}

export class Yard {
  private readonly offStage = new Set<THREE.Object3D>();
  private readonly faders: Fader[] = [];
  private readonly house: Fader;
  private skin: HouseSkin = 'original';
  readonly repairs = new YardRepairs(house());
  /** 집 옆에 쌓아 둔 유물 */
  private readonly relics = new RelicPile();
  /** 울타리 칸들 */
  private readonly fence: { rail: THREE.Mesh; fader: Fader; bearing: number; half: number; spikes: THREE.Mesh | null }[] = [];
  private readonly gate: Fader;
  private defenseScale = 1;
  private spiked = false;
  private up = 0;
  private readonly radius: number;
  private look = '';
  private groupShot = false;
  private readonly targets: Point3[] = [];
  private readonly camPt: Point3 = { x: 0, y: 0, h: 0 };
  private readonly focusPt: Point3 = { x: 0, y: 0, h: 1.1 };
  private readonly focusList: readonly Point3[] = [this.focusPt];

  constructor(stage: Stage, data: GameData, models: Record<PropKind, PropModel>) {
    const R = this.radius = data.balance.yardRadius;
    const add = (obj: THREE.Object3D, r: number, bearingDeg: number, faceDeg = bearingDeg): void => {
      const b = bearingDeg * DEG;
      stage.place(obj, r * Math.sin(b), r * Math.cos(b), 0, faceDeg * DEG);
      stage.origin.add(obj);
      this.fadeIfTall(obj, stage);
    };

    // 집: 문이 정북(울타리 문 쪽)을 본다
    stage.origin.add(this.repairs.ground);
    const h = this.repairs.cottage;
    h.scale.setScalar(HOUSE_SCALE);
    stage.place(h, 0, 0, 0);
    h.rotation.y = Math.PI / 2;           // 모델의 문(+x)을 북(-z)으로
    stage.origin.add(h);
    stage.contacts?.add(h, 5.7, 5.4);
    this.house = {
      root: h, parts: fadablesOf(h), alpha: 1, faded: HOUSE_FADE_ALPHA,
      track: new OcclusionTrack({ x: 0, y: 0, radius: HOUSE_FADE_RADIUS, height: HOUSE_FADE_HEIGHT }, HYSTERESIS),
    };

    // 울타리(칸마다 흐릴 수 있게)와 문
    const gapHalf = (GATE_WIDTH / 2) / R;
    for (const { mesh, bearing, half } of ringFence(R, gapHalf, FENCE_SECTORS)) {
      const section = new THREE.Group();
      section.add(mesh);
      stage.origin.add(section);
      this.addFader(section, { x: R * Math.sin(bearing), y: R * Math.cos(bearing), radius: R * half + .3, height: FENCE_HEIGHT });
      const fader = this.faders[this.faders.length - 1];
      fader.solid = true;
      this.fence.push({ rail: mesh, fader, bearing, half, spikes: null });
    }
    add(yardGate(GATE_WIDTH), R, 0);
    this.gate = this.faders[this.faders.length - 1];
    stage.origin.add(this.chips.mesh);
    this.wearRails();
    this.raiseFence(false, 0);
    // 울타리가 내려가 있어도 마당의 끝이 보이게 땅에 흙길 띠를 두른다
    const edge = new THREE.Mesh(new THREE.RingGeometry(R - EDGE_WIDTH / 2, R + EDGE_WIDTH / 2, 96).rotateX(-Math.PI / 2), toonMaterial(EDGE_COLOR));
    edge.position.y = 0.04;
    if (DETAILED) {
      edge.receiveShadow = true;
      edge.material.color.setHex(0x91653e);
    }
    stage.origin.add(edge);

    // 소품: 어느 쪽에 서도 무언가 보이게 사방에
    const g = garden();
    g.scale.setScalar(0.85);
    add(g, 9.3, 135);
    const laundry = DETAILED ? washday(4.2, stage.breeze) : clothesline(4.2);
    const spare = DETAILED ? gardenSling(stage.breeze) : hammock();
    const logs = woodpile();
    this.offStage.add(logs).add(laundry).add(spare).add(this.relics.root);
    add(laundry, 10.6, 212, 212);
    add(logs, 11.0, 248, 248 + 180);
    add(spare, 10.4, 316, 316);
    add(well(), 11.2, 166);
    add(DETAILED ? readingBench() : bench(), 9.6, 36, 36);
    add(barrels(), 6.3, 64);
    // 집 서쪽 옆: 문·조준선·습격 자리와 떨어진 곳
    add(this.relics.root, 6.65, 282, 282 + 188);
    const mb = mailbox();
    stage.place(mb, 2.1, R - 1.0, 0, Math.PI);
    stage.origin.add(mb);
    stage.contacts?.add(mb, .35);
    this.fadeIfTall(mb, stage);
    this.mailbox = mb;

    const tree = (kind: PropKind, r: number, deg: number, s: number): THREE.Mesh => {
      const crown = DETAILED && (kind === 'roundTree' || kind === 'bush') ? yardPlant(kind, deg + 41) : undefined;
      const m = new THREE.Mesh(crown ?? models[kind].display ?? models[kind].geometry, toonMaterial(0xffffff, { vertexColors: true }));
      if (ILLUSTRATED) m.material.defines = { ...m.material.defines, INK_FOLIAGE: 1 };
      if (crown) {
        m.material.defines!.INK_CANOPY = 1;
        m.receiveShadow = true;
        addOutline(m,kind === 'bush' ? .014 : .023);
      } else if (models[kind].outline > 0) addOutline(m, models[kind].outline);
      m.scale.setScalar(s);
      add(m, r, deg, deg * 7);
      if (DETAILED && kind !== 'flowers') swayCrown(m, stage.breeze);
      if (kind !== 'flowers') stage.contacts?.add(m, (kind === 'bush' ? 1.32 : 1.05)*s);
      return m;
    };
    tree('roundTree', 11.6, 50, 1.25);
    this.offStage.add(tree('roundTree', 12.4, 326, 1.15));
    this.offStage.add(tree('roundTree', 12.4, 226, 1.0));
    for (const [r, deg] of [[12.8, 25], [12.9, 68], [12.8, 112], [12.6, 200], [12.9, 292], [12.7, 338]]) tree('bush', r, deg, 0.8);
    for (const [r, deg] of [[5.2, 140], [5.3, 170], [5.2, 200], [5.4, 225], [6.2, 314], [6.0, 92]]) tree('flowers', r, deg, 1.0);
  }

  /** 저장 복원이나 획득으로 더미의 크기와 외곽선이 달라지면 가림 범위도 다시 잡는다. */
  setRelics(owned: readonly string[], stage: Stage): void {
    if (!this.relics.set(owned)) return;
    const root = this.relics.root;
    const index = this.faders.findIndex(f => f.root === root);
    if (index >= 0) {
      this.fade(this.faders[index], 1);
      this.faders.splice(index, 1);
    }
    root.visible = root.children.length > 0;
    if (root.visible) this.fadeIfTall(root, stage);
  }

  /** 평소엔 낮은 경계만 보이고, 습격 때 강화 높이까지 올라오며 문과 말뚝이 나타난다. */
  raiseFence(up: boolean, dt: number): void {
    this.up = approachAlpha(this.up, up ? 1 : 0, FENCE_RATE, dt);
    if (up && this.yardGateRail?.visible !== false) {
      // 습격에서는 곧게 선다
      if (this.yardGateRail) this.yardGateRail.visible = false;
      this.chips.step(0, true);
      for (const { fader } of this.fence) { fader.root.position.set(0, 0, 0); fader.root.quaternion.identity(); }
      this.house.root.position.set(0, 0, 0);
    }
    const scale = LOW_FENCE_SCALE + (this.defenseScale - LOW_FENCE_SCALE) * this.up;
    for (const { fader, spikes } of this.fence) {
      fader.root.scale.y = scale;
      fader.track.o.height = FENCE_HEIGHT * scale;
      if (spikes) {
        spikes.visible = this.spiked && this.up > .01;
        spikes.position.y = -(1 - this.up) * 1.6;
      }
    }
    const gate = this.gate;
    gate.root.position.y = -(1 - this.up) * gate.track.o.height * 1.1;
    gate.sunk = this.up < .01;
    gate.root.visible = !gate.sunk && gate.alpha > .02;
  }

  /** 용사와 고양이가 몸으로 뚫지 않고 비켜 가는 물건(세계 좌표, 몸통 반지름). 나무는 줄기만 센다. */
  solids(): { x: number; y: number; r: number }[] {
    return this.faders.filter((f) => !f.solid && f !== this.gate && f.root !== this.relics.root && f.track.o.height > 1.3)
      .map(({ track: { o } }) => ({ x: o.x, y: o.y, r: o.height > 4 ? .55 : o.radius < .5 ? .3 : o.radius * .7 }));
  }

  private readonly tilt = new Float64Array(25);
  private readonly jolt = new Float64Array(25);
  private harmTime = 0;
  private readonly foot = new THREE.Vector3();
  private readonly fallAxis = new THREE.Vector3();
  /** 앞길을 막는 문 자리의 칸(마당에서만) */
  private yardGateRail: THREE.Group | null = null;
  /** 칸마다 다친 모습(x가 0..1)과 그리로 다가가는 값. 마지막은 문 자리의 칸 */
  private rails: THREE.Vector3[] = [];
  private readonly chips = new RailChips();
  private readonly damageLevels = new Uint8Array(25);
  private readonly worn = new Float64Array(25);
  private wearRails(): void {
    this.rails = this.fence.map((s, i) => harmRail(s.rail, i, this.worn[i]));
    if (this.yardGateRail) {
      // The gate shares the geometry of the second panel. Only the materials are unique.
      const gate = this.yardGateRail.children[0].children[0] as THREE.Mesh;
      gate.customDepthMaterial?.dispose();
      (gate.material as THREE.Material).dispose();
      for (const child of gate.children) if (child instanceof THREE.Mesh) child.material.dispose();
      this.yardGateRail.removeFromParent();
    }
    this.yardGateRail = null;
  }
  /** 때린 자리의 칸이 덜컹거린다. */
  joltRail(i: number): void { this.jolt[i] = 1; }
  /** 칸마다 남은 힘만큼 금이 가고 부러지며 집 쪽으로 기울고, 무너지면 안쪽으로 넘어진다. 집은 맞을 때 떨린다. */
  harmFence(rails: YardRails, shudder: number, dt: number): void {
    this.harmTime += dt;
    this.chips.step(dt, this.staging);
    if (!this.yardGateRail) {
      const from = this.fence[1], turn = new THREE.Group(), mesh = from.rail.clone(true);
      mesh.material = toonMaterial(0xffffff, { vertexColors: true });
      mesh.material.defines = { ...(from.rail.material as THREE.MeshToonMaterial).defines };
      for (const o of [...mesh.children]) mesh.remove(o);
      addOutline(mesh, .035);
      this.rails[24] = harmRail(mesh, 24, this.worn[24]);
      turn.rotation.y = from.bearing;
      turn.add(mesh);
      this.yardGateRail = new THREE.Group().add(turn);
      from.fader.root.parent!.add(this.yardGateRail);
    }
    this.yardGateRail.visible = !this.staging;
    for (let i = 0; i < 25; i++) {
      const s = this.fence[i], root = s?.fader.root ?? this.yardGateRail, down = rails.down(i), b = s?.bearing ?? 0, harm = 1 - rails.life(i);
      // Trigger only on a rising damage edge. Repair and camera changes never throw debris.
      const level = chipLevel(harm);
      if (level > this.damageLevels[i]) {
        this.jolt[i] = down ? 1 : .55;
        if (!this.staging && root.visible) this.chips.breakAt(b, this.radius, i, down);
      }
      this.damageLevels[i] = level;
      this.worn[i] += (harm - this.worn[i]) * (1 - Math.exp(-9 * dt));
      if (Math.abs(this.worn[i] - harm) < .004) this.worn[i] = harm;
      this.rails[i].x = this.worn[i];
      this.rails[i].z = this.jolt[i] ** 2;
      this.tilt[i] += ((down ? 1.42 : .34 * (1 - rails.life(i))) - this.tilt[i]) * (1 - Math.exp(-(down ? 9 : 5) * dt));
      this.jolt[i] *= Math.exp(-9 * dt);
      const lean = this.tilt[i] + this.jolt[i] * .16 * Math.sin(this.harmTime * 46) + (!down && harm > .85 ? .035 * Math.sin(this.harmTime * 11 + i) : 0);
      const foot = this.foot.set(this.radius * Math.sin(b), .04, -this.radius * Math.cos(b));
      root.quaternion.setFromAxisAngle(this.fallAxis.set(-Math.cos(b), 0, -Math.sin(b)), lean);
      root.scale.y = YARD_FENCE;
      root.position.copy(foot).multiply(root.scale).applyQuaternion(root.quaternion).negate().add(foot);
    }
    const k = shudder < .01 ? 0 : shudder;
    this.house.root.position.set(Math.sin(this.harmTime * 71) * .07 * k, 0, Math.sin(this.harmTime * 53) * .05 * k);
  }

  setFence(level: number, spikes: boolean): void {
    const look = `${level}:${spikes}`;
    if (look === this.look) return;
    this.look = look;
    this.defenseScale = 1 + Math.min(FENCE_GROW_MAX, level * FENCE_GROW);
    this.spiked = spikes;
    for (const f of this.fence) {
      if (spikes && !f.spikes) {
        f.spikes = fenceSpikes(this.radius, f.bearing, f.half);
        f.fader.root.add(f.spikes);
        f.fader.parts = fadablesOf(f.fader.root);
        this.fade(f.fader, f.fader.alpha, true);
      }
      if (f.spikes) f.spikes.visible = spikes && this.up > .01;
    }
  }

  /** 울타리가 bearing 쪽에서 무너졌다. null이면 다시 세운다. */
  breakFence(bearing: number | null): void {
    for (const { fader, bearing: b } of this.fence) {
      fader.broken = bearing !== null && Math.cos(b - bearing) > Math.cos(FENCE_BREAK_HALF);
      fader.root.visible = !fader.broken && !fader.sunk && fader.alpha > 0.02;
    }
  }

  /** 카메라 앞의 나무와 빨랫줄, 해먹 자리와 겹치는 소품만 잠시 치운다. */
  private inTitle = false;
  setTitle(on: boolean): void {
    this.inTitle = on;
    for (const obj of this.offStage) {
      const f = this.faders.find(item => item.root === obj);
      obj.visible = !on && (obj !== this.relics.root || obj.children.length > 0) && (!f || f.alpha > .02);
    }
  }

  /** 연출 카메라가 가리는 물건은 그 프레임에 치운다. */
  setStaging(on: boolean): void {
    if (this.staging && !on) for (const { fader: f } of this.fence) f.root.visible = !f.broken && !f.sunk && f.alpha > .02;
    if (this.staging && !on) for (const f of this.faders) if (f.root === this.mailbox) f.root.visible = f.alpha > .02;
    this.staging = on;
  }

  /** 용사가 공격하는 자리와 방위. 그 앞을 막는 물건은 비쳐 보인다(공격하지 않으면 null). */
  firing: { x: number; y: number; bearing: number } | null = null;
  private inFire(o: Occluder): boolean {
    const f = this.firing;
    if (!f) return false;
    const dx = o.x - f.x, dy = o.y - f.y, u = Math.sin(f.bearing), v = Math.cos(f.bearing), along = dx * u + dy * v;
    return along > -o.radius && along < 18 && Math.abs(dx * v - dy * u) < o.radius + 2.4 + along * .22;
  }

  setTargets(points: readonly Point3[], groupShot = false): void {
    this.groupShot = groupShot;
    const t = this.targets;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (i < t.length) { t[i].x = p.x; t[i].y = p.y; t[i].h = p.h; } else t.push({ x: p.x, y: p.y, h: p.h });
    }
    t.length = points.length;
  }

  /**
   * 카메라(sim 좌표 camX, camY, 높이 camH)와 파티(없으면 초점 fx, fy) 사이를 가리는 것을 흐린다.
   * 집은 반투명(카메라가 몸통 안이면 숨김), 소품·나무·울타리 칸은 사라진다. 이력이 있어 가장자리에서 깜빡이지 않는다.
   */
  update(camX: number, camY: number, camH: number, fx: number, fy: number, dt: number): void {
    const cam = this.camPt;
    cam.x = camX; cam.y = camY; cam.h = camH;
    let targets: readonly Point3[] = this.targets;
    if (targets.length === 0) {
      this.focusPt.x = fx; this.focusPt.y = fy;
      targets = this.focusList;
    }
    for (const f of this.faders) {
      if (this.inTitle && this.offStage.has(f.root)) continue;
      f.track.update(cam, targets);
      const blocks = f.track.hidden || f.track.inside;
      if (f.solid) {
        if (this.staging) f.root.visible = !f.broken && !f.sunk && !blocks;
        continue;
      }
      const fire = this.inFire(f.track.o);
      // 합동기를 찍는 동안에는 배우를 가리지 않게 마당 물건을 모두 치운다
      this.fade(f, this.staging ? 0 : approachAlpha(f.alpha, blocks ? f.faded : fire ? .16 : 1, FADE_RATE, dt));
    }
    if (this.staging && this.mailbox) this.mailbox.visible = false;
    // 집: 가리면 반투명, 카메라가 몸통(처마 포함 상자) 안이면 숨긴다(안에서 보이는 반투명 벽이 파티를 가리지 않게)
    const h = this.house;
    h.track.update(cam, targets);
    const m = this.houseInside ? HYSTERESIS : 0;
    this.houseInside = camH < HOUSE_FADE_HEIGHT && Math.abs(camX) < HOUSE_HALF_EAST + m && Math.abs(camY) < HOUSE_HALF_NORTH + m;
    // 합동 대형을 잡을 때는 카메라 가까이 겹친 지붕과 얼굴도 완전히 걷어 낸다.
    const obscured = this.groupShot ? 0 : HOUSE_FADE_ALPHA;
    this.fade(h, approachAlpha(h.alpha, h.track.hidden ? obscured : 1, FADE_RATE, dt));
    h.root.visible = !this.houseInside && h.alpha > 0.02;
  }

  async setHouseSkin(skin: HouseSkin): Promise<void> {
    if (skin === this.skin) return;
    this.skin = skin;
    if (skin !== 'original' && !bakedProp('homeIntact')) await preloadHomes();
    // 읽는 중 외장을 다시 바꿔도 마지막으로 선택한 집만 붙인다.
    if (skin !== this.skin) return;
    if (!this.repairs.setSkin(skin)) {
      this.skin = 'original';
      this.repairs.setSkin('original');
    }
    // 구간의 가림 이력과 파손 상태, 말뚝은 그대로 두고 외장만 교체한다.
    const rails = ringFence(this.radius, GATE_WIDTH / (2 * this.radius), FENCE_SECTORS, this.skin);
    this.fence.forEach((section, i) => {
      const f = section.fader;
      disposeRail(section.rail);
      section.rail = rails[i].mesh;
      f.root.add(section.rail);
      f.parts = fadablesOf(f.root);
      this.fade(f, f.alpha, true);
    });
    this.wearRails();
    const h = this.house;
    h.parts = fadablesOf(h.root);
    this.fade(h, h.alpha, true);
  }

  private houseInside = false;
  private staging = false;
  /** 대형 바로 옆에 서 있어 연출 카메라에서는 얼굴 옆을 가린다 */
  private mailbox: THREE.Object3D | null = null;

  private fade(f: Fader, alpha: number, force = false): void {
    if (!force && alpha === f.alpha) return;
    f.alpha = alpha;
    const faded = alpha < 0.999;
    // 다 사라졌으면 그리지 않는다(투명 재질의 정렬·외곽선이 남지 않게)
    if (f !== this.house) f.root.visible = !f.broken && !f.sunk && alpha > 0.02;
    for (const p of f.parts) {
      p.mat.transparent = faded;
      p.mat.depthWrite = !faded;
      p.mat.opacity = alpha;
      // 반투명한 집은 불투명 외곽선보다 나중에 그려져 스텐실로 안쪽 선을 가릴 수 없다.
      for (const o of p.outlines) o.visible = f === this.house ? !faded : alpha > 0.9;
    }
  }

  /** 몸이 MIN_OCCLUDER_HEIGHT보다 큰 소품을 가림 판정에 넣는다(원기둥: 몸 상자 가운데, 반폭의 PROP_RADIUS_SHARE). */
  private fadeIfTall(obj: THREE.Object3D, stage: Stage): void {
    obj.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty() || box.max.y - box.min.y < MIN_OCCLUDER_HEIGHT) return;
    const o = stage.origin.position;
    const cx = (box.min.x + box.max.x) / 2 - o.x, cz = (box.min.z + box.max.z) / 2 - o.z;
    const w = box.max.x - box.min.x, d = box.max.z - box.min.z;
    this.addFader(obj, { x: cx, y: -cz, radius: Math.max(w, d) / 2 * PROP_RADIUS_SHARE, height: box.max.y - o.y, reach: box.max.y - o.y > REACH_HEIGHT ? Math.hypot(w, d) / 2 + .2 : undefined });
  }

  private addFader(root: THREE.Object3D, occ: Occluder): void {
    this.faders.push({ root, parts: fadablesOf(root), track: new OcclusionTrack(occ, HYSTERESIS), alpha: 1, faded: 0 });
  }
}

// 집 몸체(지붕 처마 포함)의 반폭(m, sim 동·북). 카메라가 이 안에 들어가면(차지 숄더뷰가 집 쪽으로 물러날 때) 집을 숨긴다.
const HOUSE_HALF_EAST = 4.7;
const HOUSE_HALF_NORTH = 3.8;
