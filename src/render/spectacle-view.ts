// 연출 감독: 진행 단계(src/spectacle.ts)에 따라 차지(ChargeFx)·발사 컷인(CutIn + CutInRenderer)·비행 속도감·
// 큰 처치의 잠깐 멈춤과 번쩍임을 묶고, 화면 덧그림(ScreenFx)과 카메라(흔들림·화각)에 값을 넣는다.
// 화면만 다룬다: sim 규칙·입력 상태는 건드리지 않는다. 컷인·멈춤은 Game이 runDt()로 받은 늘인 시간으로 sim을 돌려서 생긴다.
import * as THREE from 'three';
import type { ClassId, SpiritLevels, SpectacleTuning } from '../sim/types';
import { CLASS_ORDER } from '../sim/types';
import {
  CutIn, HitStop, MAX_TIER, TRIO_STRIKES, beatSeconds, breaking, chargeLayers, cutActProgress, cutHug, cutInSeconds, flightFx, hasTeamCut, newChargeLayers, newFlightFx, perTier,
} from '../spectacle';
import { BEAM_AT, BEAM_SECONDS, IGNITE_DIVE, cutPunch } from '../union-cinema';
import type { Actor } from './assets';
import type { Party } from './actors';
import type { CameraRig } from './camera';
import type { BeastPack } from './beasts';
import { GUARDIANS } from '../ui/seals';
import { ChargeFx } from './charge-fx';
import { CutBeam } from './cut-beam';
import { CUTIN_LAYER, CutInRenderer, orderCutCast } from './cut-in';
import type { ImpactSink } from './effects';
import { CUT_CLOCK, MAX_CUT_SLIVERS, ScreenFx, coversScene, srgbColor } from './screen-fx';
import { activeBoard } from '../storyboard/tracks';
import { cutFrames } from '../storyboard/framing';
import { GUARDIAN_ENTRY } from './squad-cut';
import { reveal } from './reveal';
import { StrikeCut } from './strike-cut';
import type { Stage } from './scene';
import type { FxColors } from './toon-fx';

const FLASH_DECAY = 7;          // 1/초
const HELD_FADE = 5;            // 컷인 뒤 붙잡아 둔 차지 연출이 사라지는 빠르기(1/초)
const SPEED_RATE = 4;           // 속도선이 따라가는 빠르기(1/초)
/** 넷이 함께 쏜 컷인: 신수 얼굴이 자리를 잡으면 남은 이만큼(초)은 붙들지 않고 바로 비행으로 넘긴다 */
const RUSH_ON = .55;
const KEEP = 0.8;               // 숄더뷰 파티 자리에서 차지 덧그림을 걷어 내는 정도

export class SpectacleView implements ImpactSink {
  readonly cutIn: CutIn;
  readonly hitStopper: HitStop;
  private tierValue = 0;
  private readonly screen: ScreenFx;
  private readonly panels: (ClassId | undefined)[] = [];
  private bridge = false;
  private bridgeTime = 0;
  private reveal = 0;
  private livePack?: BeastPack;
  /** 만충 2인: 컷인을 걷지 않고 발사 박자 동안에도 붙들어, 앞 영웅이 그 자리에서 쏜다 */
  private hold = false;
  private holdTime = 0;
  private readonly cutBeam = new CutBeam();
  private readonly drawSize = new THREE.Vector2();
  /** 컷인 속에서 쏘는 중인가(발사 박자) */
  get shooting(): boolean { return this.hold && !this.cutIn.active; }
  get squadTransition(): boolean { return this.bridge && !this.cutIn.active; }
  /** 얼굴 칸이 나온 뒤 흐른 실제 시간(초) */
  private get panelSeconds(): number {
    return this.shooting ? this.cutIn.total - BEAM_SECONDS + this.holdTime : this.cutIn.shown + (this.squadTransition ? this.bridgeTime : 0);
  }
  get panelProgress(): number {
    return this.squadTransition || this.shooting ? this.panelSeconds / this.cutIn.total : this.cutIn.progress;
  }
  readonly strike: StrikeCut;
  private yardHeld = false;
  private readonly chargeFx: ChargeFx;
  private readonly cutRenderer: CutInRenderer;
  private readonly layers = newChargeLayers();
  private readonly flight = newFlightFx();
  private readonly srgb: Record<ClassId, THREE.Color>;
  private readonly white = new THREE.Color(1, 1, 1);
  private flashAmt = 0;
  private readonly flashCol = new THREE.Color(1, 1, 1);
  private wasFull = false;
  /** 컷인 동안(그리고 그 뒤 잠깐) 차지 연출을 붙잡아 둔다 */
  private held = 0;
  private heldRatio = 0;
  private readonly cast: ClassId[] = [];
  private readonly cutActors: Actor[] = [];
  private readonly cutObjects: THREE.Object3D[] = [];
  private speed = 0;
  private pendingKick = false;
  private debugFreezeCut = -1;
  /** 프레임 간격의 이동 평균(초): 느리면 비싼 일을 줄인다 */
  private avgDt = 1 / 60;
  private frameNo = 0;
  private firstCutFrame = false;
  /** 이번 판은 발동·발사를 세계 안에서 찍는 합동기인가 */
  private staged = false;
  private readonly punch = { zoom: 1, shake: 0 };

  constructor(private readonly stage: Stage, private readonly rig: CameraRig, private readonly party: Party, private readonly t: SpectacleTuning) {
    const lin = {} as Record<ClassId, THREE.Color>;
    this.srgb = {} as Record<ClassId, THREE.Color>;
    for (const c of CLASS_ORDER) {
      lin[c] = new THREE.Color(t.colors[c]);
      this.srgb[c] = srgbColor(t.colors[c], new THREE.Color());
    }
    this.cutIn = new CutIn(t.cutIn);
    this.hitStopper = new HitStop(t.hitStop);
    this.chargeFx = new ChargeFx(stage, lin, t.charge.readySeconds);
    party.enableLayer(CUTIN_LAYER);
    this.cutRenderer = new CutInRenderer(stage);
    this.screen = new ScreenFx(stage.renderer, stage.scene, this.cutRenderer.target);
    this.cutRenderer.view = this.screen.state;
    stage.overlay = this.screen.mesh;
    this.strike = stage.strike = new StrikeCut(t.colors);
    rig.shakeScale = Math.max(0, t.shake);
  }

  /** 날고 있는 기술이 정한 속도선의 색(effects.lineColor). 없으면 앞장선 용사의 색. */
  lineColor?: () => number | undefined;

  get tier(): number { return this.tierValue; }
  get cutting(): boolean { return this.cutIn.active; }
  /** 얼굴 컷인이 나오기 전 세계 안에서 발동하는 중이면 그 진행 0..1, 아니면 null. */
  get ignition(): number | null { return this.cutIn.active && this.cutIn.ignition < 1 ? this.cutIn.ignition : null; }

  /**
   * 백뷰에서 선두 용사 가슴이 놓이는 화면 자리(NDC). 파티가 그 양옆에 늘어서므로 그 둘레의 차지 덧그림을 걷어 낸다.
   */
  setHeroAnchor(ndcX: number, ndcY: number): void {
    const cx = (ndcX + 1) / 2, cy = (ndcY + 1) / 2;
    const many = this.party.chargers.length;
    this.screen.state.keepRect.set(cx, cy + 0.02, many > 1 ? 0.2 + 0.07 * many : 0.24, many > 1 ? 0.42 : 0.34);
  }

  setTier(tier: number): void {
    this.tierValue = Math.max(0, Math.min(MAX_TIER, Math.floor(tier)));
    this.party.setGlowGain(perTier(this.t.charge.glow, this.tierValue));
  }

  // ── ImpactSink ─────────────────────────────────────────────────

  hitStop(seconds: number): void {
    this.hitStopper.request(seconds);
  }

  flash(amount: number, color: THREE.Color = this.white): void {
    const a = amount * Math.max(0, this.t.flash);
    if (a <= this.flashAmt) return;
    this.flashAmt = a;
    this.flashCol.copy(color);
  }

  // ── 마당 ───────────────────────────────────────────────────────

  /** 마당 한 프레임: 차지 비율에 따라 층을 켜고, 만충 순간의 박자를 친다. */
  yard(dt: number, ratio: number, charging: boolean): void {
    const L = chargeLayers(this.tierValue, charging ? ratio : 0, this.t, this.layers);
    const full = charging && ratio >= 0.999;
    if (full && !this.wasFull) {
      // 만충 박자: 무기 끝 번쩍임 + 발밑 파동 + 화면 번쩍임(단계 0은 아주 약하게)
      this.party.pulse();
      if (this.tierValue >= 1) {
        this.chargeFx.ready();
        this.flash(0.12 + 0.07 * this.tierValue, this.leaderColor());
      }
      if (this.tierValue >= this.t.unlocks.shake) this.rig.shake(0.25);
    }
    this.wasFull = full;
    this.chargeFx.update(dt, this.party.members, this.party.main, charging, L, this.party.chargers);
    this.rig.rumble = L.shake * this.t.charge.shakeMax;
    this.rig.fovScale = 1 - L.focus * this.t.charge.pushIn;
    this.lightningFlash();
    const s = this.screen.state;
    // 여럿이 모으면 넷의 모습이 묻히지 않게 화면을 덮는 빛을 줄인다
    const veil = this.party.chargers.length > 1 ? 0.5 : 1;
    s.focus = L.focus;
    s.edge = L.edge * veil;
    s.gather = L.dust;
    s.dark = L.sky * 0.85 * veil;
    s.speed = 0;
    s.pulse = full && this.tierValue >= 2 ? (0.2 + 0.15 * Math.sin(performance.now() / 70)) * veil : 0;
    this.chargeTint(s.tint);
    s.cutCount = 0;
    s.keep = KEEP;
    this.decayFlash(dt);
    this.speed = 0;
  }

  /**
   * 발사(판 시작). 합동기(union: 참여자)면 그들의 얼굴 컷인을 시작하고 true(차지 자세와 연출은 컷인이 끝날 때까지 붙잡아 둔다).
   * 혼자 쏘면 곧바로 화각 차기.
   */
  launch(ratio: number, union: readonly ClassId[] = [], open: readonly ClassId[] = [], levels?: SpiritLevels, blaze?: FxColors): boolean {
    if (blaze) [blaze.hot, blaze.warm, blaze.deep, blaze.ink].forEach((h, i) => srgbColor('#' + h.toString(16).padStart(6, '0'), this.screen.state.blaze[i]));
    this.cutRenderer.spiritLevels = levels;
    this.panels.length = 0;
    this.cast.length = 0;
    this.bridgeTime = this.holdTime = this.reveal = 0;
    this.hold = false;
    this.bridge = false;
    this.wasFull = false;
    this.heldRatio = ratio;
    this.held = 1;
    this.staged = ratio >= 1 && union.length > 0;
    this.rig.fovScale = 1;
    this.hitStopper.resetRun();
    this.cutObjects.length = 0;
    this.cutActors.length = 0;
    const cast = orderCutCast(this.party.members.filter(m => union.includes(m.cls) && m.visible && !m.cleaning), this.party.main);
    // 정면 카메라에서 보이는 실제 대열에 맞춰 공중 두 마리는 위, 지상 두 마리는 아래에 둔다.
    if (cast.length === 4 && open.length === 4) {
      const front: ClassId[] = ['mage', 'archer', 'priest', 'sword'];
      cast.sort((a, b) => front.indexOf(a.cls) - front.indexOf(b.cls));
    }
    for (const m of cast) {
      this.cast.push(m.cls);
      const i = this.cutObjects.length;
      this.screen.state.cutClasses.setComponent(i, CLASS_ORDER.indexOf(m.cls));
      this.screen.state.cutColors[i].set(this.t.colors[m.cls]);
      if (cast.length === 4) srgbColor(GUARDIANS[m.cls][1], this.screen.state.squadLight[i]);
      if (cast.length === 4 && open.includes(m.cls) && this.cutRenderer.guardiansReady) this.panels[i] = m.cls;
      if (hasTeamCut(cast.length)) {
        this.cutActors.push(m.actor);
      }
      this.cutObjects.push(m.actor.object);
    }
    const n = this.cutObjects.length;
    this.bridge = ratio >= 1 && this.panels.length > 0;
    if (n > 0) {
      // 만충 합동기는 얼굴 컷인 전에 마당에서 발동한다. 덜 모은 공격은 곧바로 컷인부터
      // 2인은 내지르기 직전에 컷인의 시간이 끝난다: 만충이면 그림을 붙든 채 이어서 쏘고, 덜 모았으면 마당에서 쏜다
      this.cutIn.start(cutInSeconds(n, this.t), n, this.staged ? this.t.union.igniteSeconds : 0, n === 2 ? BEAM_SECONDS : 0,
        this.staged && n === 4 && this.strike.begin(this.cast) ? { dive: IGNITE_DIVE, resumes: this.bridge } : undefined);
      this.hold = this.staged && n === 2;
      if (this.hold && blaze) this.cutBeam.begin(blaze, [parseInt(this.t.colors[this.cast[0]].slice(1), 16), parseInt(this.t.colors[this.cast[1]].slice(1), 16)]);
      this.firstCutFrame = true;
      this.flash(0.55);
      this.pendingKick = true;
      return true;
    }
    // 혼자 만충한 경우 발사 박자 안에서만 신수를 띄운다. 합동기처럼 전투를 멈추지 않는다.
    // 연타로 마당의 동시 발사 한도를 넘어도 만충 섬광은 내지 않는다.
    if (ratio >= 1) this.kick();
    return false;
  }

  /** 발사 입력: 컷인을 건너뛴다. */
  skip(): void {
    this.debugFreezeCut = -1;          // 스크린샷용 붙잡기도 풀어 건너뛰기가 실제로 끝나게
    this.bridge = false;
    this.cutIn.skip();
  }

  /**
   * 판의 실제 dt → sim·이펙트에 쓸 늘인 dt. 컷인 동안 0(시간이 멈춘다), 큰 처치 멈춤 동안 slow배.
   * 컷인이 막 끝났으면 화각을 찬다.
   */
  runDt(dt: number): number {
    if (this.cutIn.active) {
      const hold = this.debugFreezeCut;
      this.cutIn.update(hold < 0 ? dt : Math.min(dt, Math.max(0, hold * this.cutIn.total - this.cutIn.shown)));
      // 네 신수의 얼굴을 당기는 마지막 0.35초에 마당 발사를 준비한다.
      // 화면과 콘티는 같은 시계를 계속 쓰고 실제 대열이 준비되면 겹쳐서 넘긴다.
      if (this.bridge && hold < 0 && this.panels.filter(Boolean).length === 4 && this.cutIn.remaining <= (this.cutIn.gathers ? RUSH_ON : .35)) {
        this.cutIn.cancel();
      }
      if (!this.cutIn.active) this.endCut();
      return 0;
    }
    if (this.bridge) this.bridgeTime += dt;
    if (this.hold) this.holdTime += dt;
    return this.hitStopper.advance(dt);
  }

  /** 판 한 프레임(그리고 결과 화면): 속도선·추적 화각·속도 흔들림·연속 처치 맥동, 컷인 조각. speed: 보이는 속도(m/s). */
  run(dt: number, speed: number, flying: boolean, chain: number, holdingYard = false, beastAge?: number, livePack?: BeastPack): void {
    this.livePack = livePack;
    this.yardHeld = holdingYard;
    if (this.shooting && !holdingYard) this.hold = false;
    const s = this.screen.state;
    const f = flightFx(this.tierValue, speed, this.t, this.flight);
    const target = flying && !this.cutIn.active ? f.lines : 0;
    this.speed += (target - this.speed) * (1 - Math.exp(-SPEED_RATE * dt));
    this.rig.followFovAdd += (f.fovWide * (flying ? 1 : 0.5) - this.rig.followFovAdd) * (1 - Math.exp(-5 * dt));
    this.rig.rumble = flying && !this.cutIn.active ? f.shake * this.speed : 0;
    this.rig.fovScale = 1;
    // 컷인 동안 차지 연출을 붙잡아 두고, 끝나면 빠르게 사라지게
    if (!this.cutIn.active) this.held = Math.max(0, this.held - dt * HELD_FADE);
    const L = chargeLayers(this.tierValue, this.heldRatio * this.held, this.t, this.layers);
    // 세계 안에서 발동하는 합동기는 제 기운과 조명이 따로 있다. 얼굴을 덮는 차지 빛과 카메라 앞을 지나는 먼지를 걷고 번개만 남긴다.
    const gather = L.dust;
    if (this.staged) L.aura = L.cracks = L.edge = L.sky = L.focus = L.dust = 0;
    this.chargeFx.update(dt, this.party.members, this.party.main, this.held > 0.02, L, this.party.chargers);
    // 발사 컷은 집중선이 주인공에게 몰리며 줌인을 거든다
    const torn = this.staged && this.cutIn.active && breaking(this.cutIn.count, cutActProgress(this.cutIn.count, this.cutIn.progress));
    const crash = this.staged && holdingYard && (torn || !this.cutIn.active) && !this.bridge && !this.hold;
    s.focus = crash ? 1 : this.ignition !== null ? .3 : this.cutIn.active ? Math.max(L.focus, 0.6) : L.focus * this.held;
    s.edge = L.edge * this.held;
    s.gather = gather * this.held;
    s.dark = this.ignition !== null || torn ? 0 : this.cutIn.active ? Math.max(0.55, L.sky) : L.sky * 0.85 * this.held;
    s.speed = this.speed;
    s.pulse = chain * (0.8 * this.tierValue / MAX_TIER);
    const line = flying ? this.lineColor?.() : undefined;
    if (line === undefined) s.tint.copy(this.leaderColor()); else srgbColor('#' + line.toString(16).padStart(6, '0'), s.tint);
    s.keep = this.cutIn.active ? 0 : KEEP * this.held;
    // 발사 준비 동작이 끝날 때까지 분할 화면을 유지해 정면 질주 사이에 마당이 끼지 않게 한다.
    if (this.bridge && !this.cutIn.active) {
      // 네 칸이 열리는 후반부는 전투 카메라의 회전과 겹친다.
      this.reveal = holdingYard ? 0 : THREE.MathUtils.smoothstep(beastAge ?? 1, 0, this.panels.filter(Boolean).length === 4 ? .44 : .38);
      this.bridge = this.reveal < 1;
    }
    this.updateCutState();
    this.decayFlash(dt);
  }

  /** 트리·결과 등: 차지 연출을 끄고 덧그림을 가라앉힌다. */
  idle(dt: number): void {
    this.hold = false;
    this.chargeFx.hide();
    this.rig.rumble = 0;
    this.rig.fovScale = 1;
    const s = this.screen.state;
    s.focus = s.dark = s.pulse = s.gather = s.edge = s.keep = 0;
    this.speed += (0 - this.speed) * (1 - Math.exp(-SPEED_RATE * dt));
    s.speed = this.speed;
    s.cutCount = 0;
    this.decayFlash(dt);
  }

  /** 판이 끝나 마당으로: 남은 컷인·멈춤을 정리한다. */
  reset(): void {
    this.strike.clear();
    if (this.cutIn.active) this.endCut();
    this.bridge = this.hold = false;
    this.cutIn.cancel();
    this.hitStopper.reset();
    this.held = 0;
    this.speed = 0;
    this.rig.followFovAdd = 0;
    this.screen.state.cutCount = 0;
  }

  /** 컷인 칸의 차례대로 선 직업 */
  get order(): readonly ClassId[] { return this.cast; }
  /** 번쩍임을 끈 설정 */
  get calm(): boolean { return this.t.flash <= 0; }

  /** 렌더 직전(프레임마다): 컷인 얼굴을 그리고 덧그림 값을 셰이더로. */
  beforeRender(dt: number): void {
    this.avgDt += (dt - this.avgDt) * 0.1;
    this.frameNo++;
    const { shooting } = this;
    this.strike.update(dt, this.cutIn.strikeAge, this.cutIn.active, this.cutIn.resumes || (!this.cutIn.active && !this.yardHeld),
      this.t.flash <= 0, this.rig.userShake * this.rig.shakeScale);
    if (this.cutIn.active || this.bridge || shooting) this.stage.resize();
    const s = this.screen.state;
    // 흑백 컷 위에 대표 색이 얹히면 흑백으로 읽히지 않는다
    if (this.stage.mood.inked) {
      s.focus = s.edge = s.pulse = s.speed = s.gather = s.dark = 0;
      this.party.hushTrails();
    }
    this.stage.overlayCoversScene = coversScene(s);
    // 느린 기기(평균 24fps 미만)에서는 컷인 얼굴을 두 프레임에 한 번만 다시 그린다(그림은 남아 있다)
    const slow = this.avgDt > 1 / 24;
    const trio = this.cutActors.length === 3;
    const squad = this.cutActors.length === 4;
    const t = this.screen.state.cutProgress;
    // 느린 기기에서도 세 번의 타격과 이탈 동작은 생략하지 않는다.
    const pushing = trio && TRIO_STRIKES.some(hit => t >= hit - .09 && t < hit + .13);
    const redraw = !slow || squad || pushing || shooting || this.screen.state.hug > 0 || (this.frameNo & 1) === 0 || this.firstCutFrame;
    if (this.ignition === null && (this.cutIn.active || this.bridge || shooting) && !this.strike.covers && redraw) {
      this.firstCutFrame = false;
      try {
        const at = Math.min(1, this.panelProgress);
        cutFrames(this.screen.frames,activeBoard,this.cast,this.stage.camera.aspect<1,at*1000,this.panels,t>=GUARDIAN_ENTRY);
        const lead = this.screen.state.hug > 0 ? this.cutActors[this.screen.state.lead] : undefined;
        if (lead) this.cutRenderer.mark(lead.object);
        this.cutActors.forEach((a, i) => a.setCutPose?.(t, i, this.cutActors.length, this.panelSeconds, this.screen.state.lead));
        this.cutRenderer.render(this.cutObjects, t, this.party.members.map((m) => m.actor.object), this.panels,
          this.screen.state.squadHands, this.bridge ? this.livePack : undefined, this.reveal, this.screen.frames, this.screen.state.palmDepth);
      } finally {
        for (const a of this.cutActors) a.setCutPose?.(null);
      }
    }
    this.chargeFx.economy = slow;
    this.screen.apply(dt);
    this.stage.inset = shooting ? this.cutBeam : null;
    if (shooting) {
      const { x, y } = this.stage.renderer.getDrawingBufferSize(this.drawSize);
      this.cutBeam.shoot(this.cutRenderer, s, this.screen.frames[0].w, this.holdTime - BEAM_AT, this.panelSeconds, x, y);
      this.stage.tear.heart(this.cutBeam.heart.x, this.cutBeam.heart.y);
    }
  }

  /** 컷인 얼굴을 한 번 그려 그 셰이더를 미리 만든다. */
  warmUp(): void {
    const all = this.party.members.map((m) => m.actor.object);
    this.cutRenderer.render(all, 0, all);
    this.cutRenderer.prepare(true);
    this.strike.prepare(this.stage.renderer, true);
    const { renderer } = this.stage, back = reveal(this.cutBeam.scene);
    try { renderer.render(this.cutBeam.scene, this.cutBeam.camera); }
    finally { back(); }
  }

  /** 컷인 속 신수와 빛줄기의 셰이더를 미리 만들기 시작한다. */
  prepare(): void {
    this.strike.prepare(this.stage.renderer);
    // 화면 덧그림만 기본 그림판에 그린다. 들판 전체는 잉크 그림판에서 준비한다.
    this.stage.renderer.compile(this.screen.mesh, this.stage.camera);
    this.cutRenderer.prepare(false, this.party.members.map(m => m.actor.object));
    this.stage.renderer.compile(this.cutBeam.scene, this.cutBeam.camera);
  }

  /** 디버그: 컷인 진행이 p에 이르면 거기서 멈춰 둔다(스크린샷용, 음수면 끔). */
  debugHoldCut(p: number): void {
    this.debugFreezeCut = p;
  }

  // ── 안쪽 ───────────────────────────────────────────────────────

  private endCut(): void {
    this.screen.state.cutCount = 0;
    if (this.pendingKick) this.kick();
  }

  private kick(): void {
    this.pendingKick = false;
    if (this.tierValue < 1) return;     // 단계 0은 그냥 날아간다
    const f = this.t.flight;
    this.rig.kick(perTier(f.fovKick, this.tierValue), f.kickDecay);
    // 세계 안에서 찍는 발사 컷은 제 흑백 컷이 있으므로 색으로 덮지 않는다
    if (!this.staged && (this.cast.length > 1 || this.party.main === 'priest')) this.flash(0.15 + 0.05 * this.tierValue, this.leaderColor());
    this.rig.shake(0.1 + 0.08 * this.tierValue);
  }

  private updateCutState(): void {
    const s = this.screen.state;
    s.cutPunch.set(1, 0, 0);
    s.hug = 0;
    s.lead = -1;
    if ((!this.cutIn.active && !this.bridge && !this.shooting) || this.ignition !== null) { s.cutCount = 0; return; }
    s.cutCount = this.cutIn.count;
    s.cutProgress = cutActProgress(s.cutCount, this.panelProgress);
    s.cutClock = this.panelSeconds * CUT_CLOCK;
    s.lead = this.staged ? this.cast.indexOf(this.party.main) : -1;
    s.hug = s.lead >= 0 ? cutHug(s.cutCount, s.cutProgress) : 0;
    const p = cutPunch(s.cutCount, this.panelProgress, this.cutIn.total, this.punch), wobble = p.shake * .011 * this.t.shake * this.rig.userShake;
    s.cutPunch.set(p.zoom, (Math.random() * 2 - 1) * wobble, (Math.random() * 2 - 1) * wobble);
    for (let i = 0; i < MAX_CUT_SLIVERS; i++) s.cutAppear[i] = s.cutCount === 4
      ? (this.panels[i] ? 1 : 0)
      : i < s.cutCount ? this.cutIn.appear(i) : 0;
    s.cutOut = this.bridge ? this.reveal : this.hold ? 0 : this.cutIn.out;
  }

  private lightningFlash(): void {
    if (this.chargeFx.strike <= 0) return;
    this.flash(0.3 * this.chargeFx.strike);
    this.rig.shake(0.15);
    this.chargeFx.strike = 0;
  }

  private decayFlash(dt: number): void {
    const s = this.screen.state;
    s.flash = this.flashAmt;
    s.flashColor.copy(this.flashCol);
    this.flashAmt *= Math.exp(-FLASH_DECAY * dt);
    if (this.flashAmt < 0.005) this.flashAmt = 0;
  }

  /** 차지하는 동안의 화면 색: 여럿이 모으면 저마다의 색이 차례로 번갈아 든다. */
  private chargeTint(out: THREE.Color): void {
    const c = this.party.chargers;
    if (c.length < 2) { out.copy(this.leaderColor()); return; }
    const t = performance.now() / 260, i = Math.floor(t);
    out.copy(this.srgb[c[i % c.length]]).lerp(this.srgb[c[(i + 1) % c.length]], t - i);
  }

  private leaderColor(): THREE.Color {
    return this.srgb[this.party.main];
  }
}
