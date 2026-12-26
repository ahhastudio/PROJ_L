// 마당 플레이 봇(작업지시서 2단계): 본편 src/game.ts의 마당 프레임을 화면 없이 그대로 따라 한다.
// 공통 부품만 쓴다: GameFlow(차지·자동 발사 박자), CompanionSim(동료·휴식), UnionPick(합동기), FixedStepper·timeScale(날아가는 공격),
// launchBoost(유물), Population·YardVisitors(세계·마당), RaidSim·RaidClock(습격), applyRunResult·applyRaidResult(정산).
// 본편과 다른 점(화면에만 있는 것): 컷인·공격 박자는 고정 초로 기다리고, 히트스톱·지형 파괴 연출과 스크린 효과는 없다.
//
// 플레이어(정책)는 입력만 만든다: 조준 변경, 차지 누름·뗌, 동료 고르기, 스킬트리 열기·구매. 같은 입력 기록을 replay로 다시 넣으면
// 정책 없이 같은 결과가 나와야 한다(tools/yard-replay-check.ts).
import { GameFlow, FixedStepper, RaidClock, AUTO_FIRE_RATIO } from '../src/game-flow';
import { Blessings, raidBlessing } from '../src/sim/blessing';
import { BuffBox, Frenzy, type BoxHit } from '../src/sim/buff-box';
import { CompanionSim, stayHome } from '../src/sim/companions';
import { dragonArrived, dragonAt, tickDragon } from '../src/sim/dragon';
import { FLOOD_HZ } from '../src/sim/flood';
import { minerRate, Takings } from '../src/sim/dwarf-camp';
import { ownedInstances } from '../src/sim/instances';
import { timeScale } from '../src/sim/pacing';
import { Population } from '../src/sim/population';
import {
  applyDragonFire, applyRaidResult, applyRunResult, buyNode, canBuy, newProgress, nodeCost, raidReady, tickRaid, woundDragon,
} from '../src/sim/progress';
import { RaidSim } from '../src/sim/raid';
import { REGIONS, playerLevel } from '../src/sim/regions';
import { launchBoost, ownedRelics } from '../src/sim/relics';
import { Rng } from '../src/sim/rng';
import { RunSim, shotCorridorHalf } from '../src/sim/run';
import { MAX_BACKGROUND_SHOTS, autoShotSlots, computeStats, unlockedClasses } from '../src/sim/stats';
import { UnionPick, castleAim, fourAwake, tickCooldowns } from '../src/sim/unions';
import { corridorMonsters } from '../src/sim/field';
import { stepCleanup } from '../src/game-flow';
import { MAX_TAPS } from '../src/barrage';
import { CLASS_ORDER, type ClassId, type GameData, type Launch, type Monster, type NodeDef, type PartyStats, type Progress, type SimEvent } from '../src/sim/types';
import { YardVisitors } from '../src/sim/yard-visitors';

/** 본편 상수(src/game.ts·src/render/hero-pose.ts와 같은 값). */
const LINGER_SECONDS = 1.3;
const MAX_STEPS_PER_FRAME = 480;
/** 본편 game.ts와 같다: 동료 공격은 동시에 여섯 판까지, 보통 몬스터·손님만 맞힌다. */
const MAX_COMPANION_RUNS = 6;
const ordinaryTarget = (m: Monster): boolean => !!m.awake || !m.key.startsWith('landmark:') && !m.key.startsWith('wonder:')
  && m.type !== 'demonLord' && m.type !== 'humanCastle' && m.type !== 'portal';
/** 동료가 서성이는 마당 안 반지름(m). 화면이 없으니 이 원 위 아무 데서나 바깥으로 쏜다고 본다. */
const COMPANION_RING = 6;
const STRIKE_AT = 0.17;
/** 본편 시작 자리: 북문 앞. */
const HERO_X = 0, HERO_Y = 11.5;
/** 화면 연출 대기(근사): 풀차지 컷인 + 공격 박자, 합동기 컷인 + 공격 박자. 최고 기록 창 닫기, 습격 이야기 장면, 스킬트리 한 번. */
const SOLO_CUT_SECONDS = 0.65 + 0.55;
const UNION_CUT_SECONDS = 2.5 + 0.6;
const BEST_PANEL_SECONDS = 2;
const TREE_SECONDS = 3;
/** 빠른 습격(후보 선별용): 45초 만에 이긴 것으로 친다. 골드·동원 없음. */
const QUICK_RAID_SECONDS = 45;
const AUTO_NODES = new Set(['lazy_autofire', 'lazy_snooze', 'lazy_deepnap', 'lazy_sleepwalk']);
/** 목표 지향 우선 노드: 자동화 + 동료 고용 + 신수 노드 첫 레벨('@1'). */
const GOAL_NODES = (data: GameData) => new Set([...AUTO_NODES, 'archer_unlock', 'mage_unlock', 'priest_unlock',
  ...Object.values(data.balance.union.beasts).map(id => id + '@1')]);

export type Style = 'manual' | 'auto' | 'mixed';
export type IncomePath = 'yard' | 'field' | 'chest' | 'boss' | 'landmark' | 'gems' | 'bestBonus' | 'regionBonus' | 'companion' | 'relicIncome' | 'raidKills' | 'raidBonus';
export type Clock = 'yard' | 'run' | 'menu' | 'raid';

/** 플레이어 입력 하나(프레임 번호에 묶인다). */
export type Input =
  | { f: number; k: 'aim'; bearing: number }
  | { f: number; k: 'hold' }
  | { f: number; k: 'release' }
  | { f: number; k: 'join'; cls: ClassId }
  | { f: number; k: 'tree'; buy: string[] };

export interface PlayEvent { t: number; type: string; [k: string]: unknown }

export interface PlayOptions {
  style?: Style;
  quickRaids?: boolean;
  /** 마당 프레임 길이(초). 본편은 화면 프레임(1/60)이다. 길수록 빠르다. */
  frame?: number;
  /** 총 시간 상한(분). */
  maxMinutes?: number;
  mix?: boolean;
  /** 이 입력 기록을 그대로 다시 넣는다(정책은 쓰지 않는다). */
  replay?: Input[];
  /** 초기 진행(없으면 새 게임). */
  progress?: Progress;
  /** false면 자동화 노드를 먼저 사지 않는다(싼 것부터만). 자동·혼합의 기본은 자동화 우선. */
  priority?: boolean;
  /** 목표 지향: 동료 고용과 신수 노드 첫 레벨도 살 수 있으면 먼저 산다. */
  goals?: boolean;
  /** 버프 상자를 올 때마다 이렇게 연다(공중: 날아온 지 6초, 땅: 내려앉은 지 2초). 없으면 상자를 건드리지 않는다. */
  buffBox?: BoxHit;
  /** 프레임마다 부른다(실험용 개입). */
  onFrame?: (play: YardPlay) => void;
}

interface Flying { sim: RunSim; stepper: FixedStepper; auto: boolean; realElapsed: number; linger: number; launch: Launch; stats: PartyStats }

export class YardPlay {
  readonly p: Progress;
  readonly world: Population;
  readonly visitors: YardVisitors;
  readonly flow: GameFlow;
  readonly companions: CompanionSim;
  private readonly blessings = new Blessings();
  private readonly box: BuffBox;
  private readonly frenzy: Frenzy;
  private boxAge = 0;
  boxes = 0;
  readonly pick = new UnionPick();
  stats: PartyStats;
  aim = 0;
  frameNo = 0;
  readonly clocks: Record<Clock, number> = { yard: 0, run: 0, menu: 0, raid: 0 };
  readonly income: Record<IncomePath, number> = {
    yard: 0, field: 0, chest: 0, boss: 0, landmark: 0, gems: 0, bestBonus: 0, regionBonus: 0, companion: 0, relicIncome: 0, raidKills: 0, raidBonus: 0,
  };
  spent = 0;
  readonly startGold: number;
  readonly inputs = { manualShots: 0, autoShots: 0, unionShots: 0, aimChanges: 0, joins: 0, treeVisits: 0, purchases: 0, mapPicks: 0, raidPlacements: 0 };
  readonly events: PlayEvent[] = [];
  readonly milestones: Record<string, number> = {};
  /** 10분 구간별 수동·자동 발사, 수입. */
  readonly buckets: { manual: number; auto: number; gold: number }[] = [];
  readonly record: Input[] = [];
  private flying: Flying[] = [];
  /** 추적하는 판(풀차지·합동기). 날아오는 용의 자리를 알려 주는 데 쓴다. */
  private tracked: RunSim | null = null;
  /** 컷 연출과 마무리 동안 용은 기다려 준다. */
  private dragonHeld = false;
  /** 동료 공격(본편 companionRuns): 처치 골드만 받고 정산(최고 기록·구역)은 없다. */
  private companionRuns: { sim: RunSim; stepper: FixedStepper; realElapsed: number; stats: PartyStats }[] = [];
  /** 동료의 서 있는 자리·방향. 플레이어 입력용 난수와 섞이지 않게 따로 둔다. */
  private readonly companionRng: Rng;
  private shotNo = 0;
  private readonly takings = new Takings();
  private readonly rng: Rng;
  private readonly dt: number;
  private holding = false;
  private autoSinceManual = 0;
  private replayAt = 0;
  private lastBuyAt = 0;
  longestGap = { from: 0, to: 0, seconds: 0, cheapest: '' as string };

  constructor(private readonly data: GameData, readonly seed: number, readonly opts: PlayOptions = {}) {
    this.p = opts.progress ? structuredClone(opts.progress) : newProgress();
    this.startGold = this.p.gold;
    // 본편과 같다: 인구는 진행의 landmarksDone 배열을 그대로 읽어 봉인한 포탈의 새 증원을 멈춘다
    this.world = new Population(data, this.p.population, this.p.landmarksDone);
    if (opts.mix === false) this.world.mix = false;
    this.visitors = new YardVisitors(data, [], this.world, this.p.population);
    this.rng = new Rng(seed);
    this.companionRng = new Rng(seed ^ 0x2c0f);
    this.flow = new GameFlow(data.balance, new Rng(seed ^ 0x51f7));
    this.companions = new CompanionSim(data);
    const boxRng = new Rng(977);
    this.box = new BuffBox(data.balance.buffBox, () => boxRng.next());
    this.frenzy = new Frenzy(data.balance.buffBox);
    this.stats = computeStats(this.p, data);
    this.dt = opts.frame ?? 0.25;
  }

  get time(): number { return this.clocks.yard + this.clocks.run + this.clocks.menu + this.clocks.raid; }
  get minutes(): number { return this.time / 60; }
  get done(): boolean { return this.p.demonLordDefeated; }
  get totalIncome(): number { return Object.values(this.income).reduce((a, b) => a + b, 0); }

  private log(type: string, extra: Record<string, unknown> = {}): void {
    this.events.push({ t: +this.time.toFixed(3), type, ...extra });
  }
  private mark(name: string): void {
    if (!(name in this.milestones)) { this.milestones[name] = this.minutes; this.log('milestone', { name }); }
  }
  private bucket() {
    const i = Math.floor(this.time / 600);
    while (this.buckets.length <= i) this.buckets.push({ manual: 0, auto: 0, gold: 0 });
    return this.buckets[i];
  }
  private earn(path: IncomePath, gold: number): void {
    if (!(gold > 0)) return;
    this.p.gold += gold;
    this.income[path] += gold;
    this.bucket().gold += gold;
  }

  /** 본편과 같은 판(src/game.ts worldRun). */
  private worldRun(launch: Launch, stats: PartyStats, members: ClassId[], only?: (m: Monster) => boolean): RunSim {
    this.visitors.onAttack(launch.ox, launch.oy, launch.bearing);
    const taken = this.flying.flatMap((x) => x.sim.result().landmarksKilled);
    const progress = { ...this.p, landmarksDone: [...this.p.landmarksDone, ...taken] };
    if ([...this.flying, ...this.companionRuns].some((x) => x.sim.dragonFell)) { progress.wondersDone = [...progress.wondersDone, 'dragon']; delete progress.dragon; }
    const reach = 220;
    const half = shotCorridorHalf(this.data, stats, members);
    const load = (from: number, until: number) => {
      const ms = corridorMonsters(1, launch.ox, launch.oy, launch.bearing, this.data, progress,
        from === 0 ? this.visitors.targets() : [], this.world, from, until, half);
      return only ? ms.filter(only) : ms;
    };
    const sim = new RunSim(this.data, stats, load(0, reach), launch, members);
    sim.stream(reach, load);
    return sim;
  }

  private onRunEvent(sim: RunSim, e: SimEvent): void {
    if (e.type !== 'kill' && e.type !== 'gems') return;
    const m: Monster | undefined = sim.monsters[e.monsterId];
    this.earn(e.type === 'gems' ? 'gems' : pathOf(m), e.gold);
    if (e.type === 'kill') this.takings.add(e.gold, m);
  }

  /** 판 정산(본편 settleShot·endRun·settleStowed): 처치 골드는 이미 받았다. */
  private settle(sim: RunSim, launch: Launch, tracked: boolean): void {
    const result = sim.result();
    const before = this.p.gold;
    const bonus = applyRunResult(this.p, { ...result, gold: 0 }, this.data);
    // applyRunResult가 더한 몫(최고 기록·구역 보너스)을 경로별로 옮겨 적는다
    this.p.gold = before;
    this.earn('bestBonus', bonus.bestBonus);
    this.earn('regionBonus', bonus.regionBonus);
    this.log('settle', { auto: !!launch.auto, ratio: launch.chargeRatio, bearing: +launch.bearing.toFixed(4), distance: Math.round(result.distance), kills: result.kills, landmarks: result.landmarksKilled, regions: bonus.regions });
    if (result.landmarksKilled.some(id => id.startsWith('portal_'))) this.mark('firstPortal');
    if (result.demonLordKilled) this.mark('demonLord');
    if (tracked && bonus.newBest && !result.sealBlocked) this.advanceMenu(BEST_PANEL_SECONDS);
    this.refresh();
  }

  private refresh(): void {
    const before = this.stats;
    this.stats = this.frenzy.apply(this.blessings.apply(computeStats(this.p, this.data)));
    this.pick.sync(this.p, this.stats);
    const s = this.stats;
    if (s.autoFire && !before.autoFire) this.mark('autoFireUnlock');
    if ((s.autoCharge ?? AUTO_FIRE_RATIO) >= 1) this.mark('autoFullCharge');
    if (s.autoAim) this.mark('sleepwalkUnlock');
    for (const c of unlockedClasses(this.p, this.data)) if (c !== 'sword') this.mark(`join_${c}`);
    // 정령이 나타나는 1단계와 결계를 풀 수 있는 최대 단계를 구분한다.
    if (s.union.spirits?.length) this.mark('firstSpirit');
    if (s.union.beasts?.length) this.mark('firstAwakening');
    if (fourAwake(s, CLASS_ORDER)) this.mark('beastsMax');
    if (ownedRelics(this.p, this.data).length > 0) this.mark('firstRelic');
    if (this.p.sealSeen) this.mark('sealSeen');
    if (this.p.bestDistance >= this.data.balance.roadLength) this.mark('castleReach');
  }

  private advanceMenu(sec: number): void { this.clocks.menu += sec; }

  private hasShotSlot(): boolean {
    const slots = (this.stats.barrage ?? 0) + autoShotSlots(this.stats);
    return this.flying.length < Math.min(MAX_BACKGROUND_SHOTS, Math.max(1, slots));
  }

  private launchFromYard(launch: Launch): void {
    const stats = this.stats;
    if (launch.auto && this.p.dragon) { const at = dragonAt(this.p.dragon, this.data); launch = { ...launch, bearing: Math.atan2(at.wx - launch.ox, at.wy - launch.oy), pitch: 0 }; }
    const sim = this.worldRun(launch, stats, []);
    this.flying.push({ sim, stepper: new FixedStepper(1 / this.data.balance.simHz, MAX_STEPS_PER_FRAME), auto: !!launch.auto, realElapsed: 0, linger: 0, launch, stats });
  }

  /** 본편 companionAttack: 동료가 자동 발사와 같은 차지로 한 방을 날리고, 골드는 동료 몫(idle.rate)만 받는다. */
  private companionAttack(cls: ClassId): void {
    if (this.companionRuns.length >= MAX_COMPANION_RUNS) return;
    const wild = this.companionRng.range(-Math.PI, Math.PI), prey = this.p.dragon ? dragonAt(this.p.dragon, this.data) : null;
    const bearing = prey ? Math.atan2(prey.wx, prey.wy) : wild;
    const stats: PartyStats = { ...this.stats, main: cls, goldMult: this.stats.goldMult * this.data.balance.idle.rate };
    const launch: Launch = { auto: true, ox: COMPANION_RING * Math.sin(bearing), oy: COMPANION_RING * Math.cos(bearing), bearing, chargeRatio: this.stats.autoCharge ?? AUTO_FIRE_RATIO, pitch: 0 };
    const sim = this.worldRun(launch, stats, [], ordinaryTarget);
    sim.softenOnDragon(this.data.balance.dragon.ally);
    this.companionRuns.push({ sim, stepper: new FixedStepper(1 / this.data.balance.simHz, MAX_STEPS_PER_FRAME), realElapsed: 0, stats });
  }

  private companionRunsFrame(dt: number): void {
    for (const x of [...this.companionRuns]) {
      const sim = x.sim;
      x.realElapsed += dt;
      if (sim.finished) { this.companionRuns = this.companionRuns.filter((y) => y !== x); woundDragon(this.p, sim.dragonDamage, sim.dragonFell); continue; }
      const scale = timeScale(sim.leadDistance(), x.stats.flightSpeed, x.realElapsed, this.data.balance);
      const n = x.stepper.advance(dt, scale);
      for (let i = 0; i < n && !sim.finished; i++) for (const e of sim.step(x.stepper.step)) {
        if (e.type === 'kill' || e.type === 'gems') { this.earn('companion', e.gold); if (e.type === 'kill') this.takings.add(e.gold, sim.monsters[e.monsterId]); }
      }
    }
  }

  /** 날아가는 공격(본편 stowedFrame). 마당·추적·결과 화면 어디서나 흐른다(트리 제외). */
  private flyingFrame(dt: number): void {
    for (const x of [...this.flying]) {
      const sim = x.sim;
      x.realElapsed += dt;
      if (sim.finished) {
        x.linger += dt;
        if (x.linger < LINGER_SECONDS) continue;
        this.flying = this.flying.filter((y) => y !== x);
        this.settle(sim, x.launch, false);
        continue;
      }
      const scale = timeScale(sim.leadDistance(), x.stats.flightSpeed, x.realElapsed, this.data.balance);
      const n = x.stepper.advance(dt, scale);
      for (let i = 0; i < n && !sim.finished; i++) for (const e of sim.step(x.stepper.step)) this.onRunEvent(sim, e);
    }
  }

  /** 추적하는 판(풀차지·합동기): 본편 startRun → runFrame → endRun. 그동안 마당 세계와 동료는 멈춘다. */
  private trackedRun(launch: Launch): void {
    this.stats = this.frenzy.apply(this.blessings.apply(computeStats(this.p, this.data)));
    const members = this.pick.take(this.p, this.stats, this.data);
    if (members.length) { this.p.unionSeen = true; this.inputs.unionShots++; this.mark('firstUnion'); }
    const locked = !this.p.demonLordDefeated && fourAwake(this.stats, members) ? castleAim(launch, this.data.zones.demonLordAt) : null;
    if (locked) launch = locked;
    const sim = this.worldRun(launch, this.stats, members);
    this.tracked = sim;
    this.log('tracked', { members, bearing: +launch.bearing.toFixed(4), ratio: launch.chargeRatio });
    const stepper = new FixedStepper(1 / this.data.balance.simHz, MAX_STEPS_PER_FRAME);
    const wait = members.length ? UNION_CUT_SECONDS : SOLO_CUT_SECONDS;
    const dt = this.dt;
    let real = 0, linger = 0;
    this.companions.wake();
    for (;;) {
      this.dragonHeld = real < wait + STRIKE_AT || sim.finished;
      const step = this.tick(dt, 'run');
      real += step;
      // 본편 companionsAway: 카메라가 마당을 떠난 뒤에는 남은 동료가 계속 쏜다
      if (real >= wait + STRIKE_AT) for (const shot of this.companions.step(step, this.stats, true, stayHome(this.stats, members))) this.companionAttack(shot.cls);
      if (real < wait + STRIKE_AT) continue;
      if (!sim.finished) {
        const scale = timeScale(sim.leadDistance(), this.stats.flightSpeed, real - wait, this.data.balance);
        const n = stepper.advance(step, scale);
        for (let i = 0; i < n && !sim.finished; i++) for (const e of sim.step(stepper.step)) this.onRunEvent(sim, e);
        continue;
      }
      linger += step;
      if (linger >= LINGER_SECONDS) break;
    }
    this.tracked = null;
    this.dragonHeld = false;
    this.settle(sim, launch, true);
  }

  /** 모든 시계에 공통인 한 틱: 재사용 대기·집 정리·날아가는 공격. 마당 세계는 yardFrame만 움직인다. */
  private tick(dt: number, clock: Clock): number {
    this.clocks[clock] += dt;
    if (clock === 'yard' || clock === 'run') {
      tickRaid(this.p, dt, this.data);
      if (this.blessings.step(dt)) this.refresh();
      if (this.frenzy.step(dt)) this.refresh();
      if (clock === 'run') this.box.step(dt, this.aim, false);
      this.dragonFrame(dt);
    }
    tickCooldowns(this.p, dt);
    this.flyingFrame(dt);
    this.companionRunsFrame(dt);
    if (stepCleanup(this.p, dt).ended) this.refresh();
    return dt;
  }

  /** 본편 dragonFrame: 깨어난 용은 집으로 날아오고, 날아가던 공격은 그 자리의 용을 맞힌다. */
  private dragonFrame(dt: number): void {
    const p = this.p;
    if (!p.dragon) return;
    if (!this.dragonHeld) tickDragon(p, dt, this.data);
    const spot = dragonAt(p.dragon, this.data), sims = [...this.flying, ...this.companionRuns].map((x) => x.sim);
    if (this.tracked) sims.push(this.tracked);
    const fell = sims.some((sim) => sim.dragonFell), hp = sims.reduce((left, sim) => left - sim.dragonDamage, p.dragon.hp);
    for (const sim of sims) if (!sim.dragonFell) sim.carryDragon(fell ? null : spot, hp);
    this.companions.wake();
    if (this.tracked || this.flying.length || !dragonArrived(p, this.data)) return;
    applyDragonFire(p, unlockedClasses(p, this.data), this.data, new Rng(0x7a1d ^ (p.runs * 31 + p.raidsCleared)));
    this.log('dragonFire');
    this.refresh();
  }

  /** 본편 mineGold: 마당 옆 광부. */
  private yardIncome(dt: number): void { this.takings.tick(dt, this.p); this.earn('relicIncome', minerRate(this.p, this.stats) * dt); }

  private boxFrame(dt: number, how: BoxHit): void {
    this.boxAge = this.box.step(dt, this.aim) ? 0 : this.boxAge + dt;
    if (this.box.state !== (how === 'sky' ? 'flying' : 'landed') || this.boxAge < (how === 'sky' ? 6 : 2)) return;
    this.frenzy.start(this.box.open()!);
    this.boxes++;
    this.refresh();
  }

  /** 마당 한 프레임(본편 yardFrame). 입력은 이 프레임에 들어온 것들. */
  private yardFrame(inputs: Input[]): void {
    const dt = this.dt;
    let turned = false, release = false, joined = false;
    for (const i of inputs) {
      if (i.k === 'aim') { this.aim = i.bearing; turned = true; this.inputs.aimChanges++; }
      else if (i.k === 'hold') this.holding = true;
      else if (i.k === 'release') { release = true; }
      else if (i.k === 'join') { joined = true; if (this.pick.press(i.cls, this.p, this.stats) === 'joined') this.inputs.joins++; }
      else if (i.k === 'tree') { this.tree(i.buy); return; }
    }
    this.yardIncome(dt);
    const active = turned || joined || this.holding || release;
    if (!(this.flow.charging && this.pick.joined.length > 0)) {
      for (const shot of this.companions.step(dt, this.stats, active)) {
        // 화면 없는 봇은 성직자의 걷는 시간만 생략한다.
        if (shot.cls === 'priest') {
          this.blessings.bless(this.stats.main, this.stats.autoCharge ?? AUTO_FIRE_RATIO, this.stats);
          this.refresh();
          continue;
        }
        this.companionAttack(shot.cls);
        this.mark('firstCompanionShot');
      }
    }
    if (this.opts.buffBox) this.boxFrame(dt, this.opts.buffBox);
    this.world.step(dt, this.p.demonLordDefeated);
    this.visitors.step(dt, HERO_X, HERO_Y, this.aim, this.holding, this.companions.loafing);
    const tune = { chargeTime: this.stats.chargeTime, sway: this.stats.sway };
    // 본편 raidHeld: 습격이 준비되면 자동 발사를 멈추고, 날던 공격이 다 끝나면 습격으로 간다
    const auto = this.stats.autoFire && !this.p.autoFireOff && !this.raidAvailable();
    const edges = { charging: this.holding && !release, firePressed: false, fireReleased: release, fireCancelled: false };
    const shot = this.flow.yardFrame(edges, dt, this.aim, tune, auto, turned || joined, 0, this.stats.autoFireDelay, this.stats.autoCharge);
    if (release) this.holding = false;
    this.tick(dt, 'yard');
    if (!shot) return;
    if (this.stats.main === 'priest' && !this.pick.joined.length) {
      const target = this.blessings.neediest(this.stats);
      if (target) this.blessings.bless(target, Math.max(.25, shot.chargeRatio), this.stats);
      this.refresh();
      return;
    }
    if (shot.auto && this.stats.autoAim) shot.bearing = this.visitors.aimFor(HERO_X, HERO_Y, shot.bearing) ?? shot.bearing;
    const boost = launchBoost(this.stats.relic, shot.chargeRatio, this.shotNo++);
    const launch: Launch = { auto: shot.auto, ox: HERO_X, oy: HERO_Y, bearing: shot.bearing, chargeRatio: shot.chargeRatio, pitch: shot.pitch, boost, shotNo: this.shotNo - 1 };
    if (shot.auto) {
      if (!this.hasShotSlot()) return;
      this.inputs.autoShots++; this.bucket().auto++; this.autoSinceManual++;
      this.mark('firstAutoShot');
      this.launchFromYard(launch);
    } else {
      this.inputs.manualShots++; this.bucket().manual++; this.autoSinceManual = 0;
      if (shot.chargeRatio < 1 && !this.pick.joined.length) {
        // 본편과 같다: 짧게 눌러 쏜 공격은 연속공격 칸과 따로 MAX_TAPS발까지 난다
        if (this.flying.filter((x) => !x.auto).length < MAX_TAPS) this.launchFromYard(launch);
      }
      else this.trackedRun(launch);
    }
  }

  /** 스킬트리: 그동안 게임이 멈춘다(본편 mode === 'tree'). */
  private tree(buy: string[]): void {
    this.inputs.treeVisits++;
    this.advanceMenu(TREE_SECONDS);
    for (const id of buy) {
      const before = this.p.gold;
      if (!buyNode(this.p, id, this.data)) continue;
      this.spent += before - this.p.gold;
      this.inputs.purchases++;
      this.mark('firstPurchase');
      const guardian = CLASS_ORDER.find(cls => this.data.balance.union.beasts[cls] === id);
      if (guardian) this.mark(`spirit_${guardian}_${this.p.levels[id]}`);
      const gap = this.time - this.lastBuyAt;
      if (gap > this.longestGap.seconds) this.longestGap = { from: this.lastBuyAt, to: this.time, seconds: gap, cheapest: id };
      this.lastBuyAt = this.time;
      this.log('buy', { id, level: this.p.levels[id], cost: before - this.p.gold });
    }
    this.refresh();
  }

  /** 습격(본편 startRaid → raidFrame → endRaid). */
  private raid(): void {
    const p = this.p;
    this.stats = raidBlessing(computeStats(p, this.data));
    if (this.opts.quickRaids) {
      for (let t = 0; t < QUICK_RAID_SECONDS; t += 1) this.tick(1, 'raid');
      applyRaidResult(p, true, 0, unlockedClasses(p, this.data), this.data, new Rng(0x7a1d ^ (p.runs * 31 + p.raidsCleared)), p.foePending);
      this.log('raid', { quick: true, success: true });
      this.refresh();
      return;
    }
    const b = this.data.balance;
    const sim = new RaidSim(this.data, p.raidsCleared, p.runs, p.foePending, undefined, this.world);
    sim.equip([...this.stats.active, ...ownedInstances(this.stats.items)], this.stats.items ?? { pillow: 0, clock: 0, fan: 0, sofa: 0, sprinkler: 0 });
    sim.applyLayout(p.raidLayouts[sim.mapId] ?? {});
    const clock = new RaidClock(b.raid.warnSeconds, b.raid.lingerSeconds, b.raid.placeSeconds, .75);
    // 봇은 저장된 배치(없으면 기본 자리)를 그대로 쓰고 바로 준비를 누른다(배치 입력 없음)
    clock.ready();
    const stepper = new FixedStepper(1 / FLOOD_HZ, 4);
    const dt = 1 / FLOOD_HZ;
    let paid = 0;
    while (clock.phase !== 'done') {
      this.tick(dt, 'raid');
      if (clock.phase === 'place') clock.ready();
      if (clock.phase !== 'warn' && clock.phase !== 'overview' && clock.phase !== 'place') {
        const n = stepper.advance(dt, 1);
        for (let i = 0; i < n && sim.outcome === 'ongoing'; i++) {
          for (const e of sim.step(this.stats, stepper.step)) if (e.type === 'kill') { paid += e.gold; this.earn('raidKills', e.gold); }
        }
      }
      clock.update(dt, sim.outcome);
      if (this.clocks.raid > 4 * 3600) break;
    }
    this.world.standDown();
    const success = sim.outcome === 'success';
    const bonus = Math.max(0, sim.result().gold - paid);
    const before = p.gold;
    applyRaidResult(p, success, bonus, unlockedClasses(p, this.data), this.data, new Rng(0x7a1d ^ (p.runs * 31 + p.raidsCleared)), sim.foe);
    const added = p.gold - before;
    p.gold = before;
    this.earn('raidBonus', added);
    this.log('raid', { quick: false, success, time: +sim.time.toFixed(1), kills: sim.result().kills, bonus: added });
    this.refresh();
  }

  private raidAvailable(): boolean {
    return raidReady(this.p) && this.world.canRaid;
  }

  /** 한 프레임. 마당이면 마당 프레임, 습격이 준비됐고 날아가는 공격이 없으면 습격. */
  frame(): void {
    if (this.raidAvailable() && this.flying.length === 0 && !this.holding) { this.raid(); return; }
    const inputs = this.opts.replay ? this.replayInputs() : policy(this);
    for (const i of inputs) this.record.push(i);
    this.yardFrame(inputs);
    this.frameNo++;
    this.opts.onFrame?.(this);
  }

  private replayInputs(): Input[] {
    const out: Input[] = [];
    const r = this.opts.replay!;
    while (this.replayAt < r.length && r[this.replayAt].f === this.frameNo) out.push(r[this.replayAt++]);
    return out;
  }

  run(): this {
    const limit = (this.opts.maxMinutes ?? 900) * 60;
    while (!this.done && this.time < limit) this.frame();
    this.refresh();
    return this;
  }

  // ---- 정책이 읽는 값 ----
  get charging(): boolean { return this.holding; }
  get chargeHeld(): number { return this.flow.chargeRatio({ chargeTime: this.stats.chargeTime, sway: this.stats.sway }); }
  get autoStreak(): number { return this.autoSinceManual; }
  get flyingCount(): number { return this.flying.length; }
  rngRange(a: number, b: number): number { return this.rng.range(a, b); }

  summary() {
    const round = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * 10) / 10]));
    const audit = this.startGold + this.totalIncome - this.spent;
    return {
      seed: this.seed, style: this.opts.style ?? 'mixed', quickRaids: !!this.opts.quickRaids, frame: this.dt,
      minutes: +this.minutes.toFixed(1), done: this.done,
      clocks: round(Object.fromEntries(Object.entries(this.clocks).map(([k, v]) => [k, v / 60]))),
      milestones: round(this.milestones),
      inputs: this.inputs,
      income: Object.fromEntries(Object.entries(this.income).map(([k, v]) => [k, Math.round(v)])),
      gold: { start: this.startGold, income: Math.round(this.totalIncome), spent: Math.round(this.spent), end: Math.round(this.p.gold), auditError: +(this.p.gold - audit).toFixed(6) },
      longestGap: { fromMin: +(this.longestGap.from / 60).toFixed(1), toMin: +(this.longestGap.to / 60).toFixed(1), minutes: +(this.longestGap.seconds / 60).toFixed(1), nextBuy: this.longestGap.cheapest },
      buckets: this.buckets.map((b, i) => ({ min: i * 10, manual: b.manual, auto: b.auto, goldPerMin: Math.round(b.gold / 10) })),
      population: { remaining: this.world.remaining, yard: this.visitors.count },
      raids: this.events.filter((e) => e.type === 'raid').map((e) => (e.success ? 'O' : 'X')).join(''),
      last: { levels: Object.keys(this.p.levels).length, bestDistance: Math.round(this.p.bestDistance), landmarks: this.p.landmarksDone.length, relics: ownedRelics(this.p, this.data).length },
    };
  }
}

const SPECIAL = new Set(['demonLord', 'gatekeeper', 'barrier', 'humanCastle', 'miniboss', 'portal']);
function pathOf(m: Monster | undefined): IncomePath {
  if (!m) return 'field';
  if (m.visitor) return 'yard';
  if (m.type === 'chest') return 'chest';
  if (m.boss || SPECIAL.has(m.type)) return 'boss';
  if (m.blocksRoad || /^(landmark|ward|wonder|lord|castle)/.test(m.key)) return 'landmark';
  return 'field';
}

// ---- 정책(플레이어) ----

/** 결계를 본 뒤에는 신수 노드(최대까지)와 그 앞 노드만 산다. 이전 봇과 같은 구매 규칙. */
function beastPath(p: Progress, data: GameData): Set<string> | null {
  if (!p.sealSeen || p.demonLordDefeated) return null;
  const want = new Set<string>();
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const add = (id: string, full: boolean): void => {
    const n = byId.get(id)!;
    const lv = p.levels[id] ?? 0;
    if (full ? lv >= n.maxLevel : lv >= 1) return;
    want.add(id);
    for (const r of n.requires) add(r, false);
  };
  for (const id of Object.values(data.balance.union.beasts)) add(id, true);
  return want.size ? want : null;
}

/** 살 수 있는 가장 싼 노드를 차례로 고른다(진행을 바꾸지 않고 복사본으로 계산). */
export function shoppingList(p: Progress, data: GameData, skip?: ReadonlySet<string>, first?: ReadonlySet<string>): string[] {
  const q = structuredClone({ ...p, population: undefined }) as Progress;
  const out: string[] = [];
  const costOf = (n: NodeDef) => nodeCost(n, q.levels[n.id] ?? 0, data.balance.nodePricing);
  for (;;) {
    let pick: NodeDef | null = null, pickCost = Infinity;
    const only = beastPath(q, data);
    // 우선 노드(자동화)를 살 수 있으면 먼저 산다. 돈을 모아 두지는 않는다(모으면 30~55분씩 아무것도 못 사는 구간이 생겼다).
    const ready = first && !only ? data.nodes.filter(n => (first.has(n.id) || (first.has(n.id + '@1') && !(q.levels[n.id] ?? 0))) && !skip?.has(n.id) && canBuy(q, n.id, data)) : [];
    if (ready.length) {
      const next = ready.reduce((a, n) => costOf(n) < costOf(a) ? n : a);
      if (buyNode(q, next.id, data)) { out.push(next.id); continue; }
    }
    for (const n of data.nodes) {
      if (only && !only.has(n.id)) continue;
      if (skip?.has(n.id) || !canBuy(q, n.id, data)) continue;
      const cost = costOf(n);
      if (cost < pickCost) { pick = n; pickCost = cost; }
    }
    if (!pick || !buyNode(q, pick.id, data)) return out;
    out.push(pick.id);
  }
}

/** 조준: 아직 못 깬 구역 중 내 레벨로 갈 만한 가장 낮은 구역의 한가운데. 다 깼으면 정북. 임의로 흔들지 않는다. */
function regionAim(p: Progress): number {
  const lv = playerLevel(p);
  const open = REGIONS.filter((r) => !p.regionsCleared.includes(r.id)).sort((a, b) => a.level - b.level);
  const pick = open.find((r) => r.level <= lv) ?? open[0];
  if (!pick) return 0;
  return ((pick.sector.fromDeg + pick.sector.toDeg) / 2) * Math.PI / 180;
}

/**
 * 플레이어 정책. manual: 자동 노드를 사지 않고 매번 풀차지. auto: 자동 발사를 사면 맡기고, 그 전에는 풀차지.
 * mixed: 자동 발사 네 발마다 한 번 직접 풀차지. 공통: 네 신수가 모이고 재사용 대기가 끝나면 4인 합동기로 마왕성.
 * 살 수 있는 노드가 생기면 그 프레임에 트리를 연다(트리 안에서 살 수 있는 만큼 산다).
 */
function policy(play: YardPlay): Input[] {
  const f = play.frameNo, p = play.p, stats = play.stats, data = (play as unknown as { data: GameData }).data;
  const style = play.opts.style ?? 'mixed';
  const out: Input[] = [];
  if (!play.charging) {
    const list = shoppingList(p, data, style === 'manual' ? AUTO_NODES : undefined, style === 'manual' || play.opts.priority === false ? undefined : play.opts.goals ? GOAL_NODES(data) : AUTO_NODES);
    if (list.length) return [{ f, k: 'tree', buy: list }];
  }
  const union = !p.demonLordDefeated && fourAwake(stats, stats.active) && stats.active.every(c => p.cooldowns[c] <= 0);
  // 깨어난 용이 날아오면 그쪽을 겨눠 직접 풀차지한다
  const wyrm = p.dragon ? dragonAt(p.dragon, data) : null;
  const want = wyrm ? Math.atan2(wyrm.wx - HERO_X, wyrm.wy - HERO_Y) : union ? 0 : regionAim(p);
  if (!play.charging && Math.abs(want - play.aim) > (wyrm ? .02 : 1e-9)) out.push({ f, k: 'aim', bearing: want });
  if (play.charging) {
    if (play.chargeHeld >= 1) out.push({ f, k: 'release' });
    return out;
  }
  const autoOn = stats.autoFire && style !== 'manual';
  const manualTurn = union || !!wyrm || !autoOn || (style === 'mixed' && play.autoStreak >= 4);
  if (!manualTurn) return out;
  if (union) for (const c of stats.active) if (c !== stats.main) out.push({ f, k: 'join', cls: c });
  out.push({ f, k: 'hold' });
  return out;
}
