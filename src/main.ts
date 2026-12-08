// 게으른 용사 진입점.
// 지금은 확인용 장면만 보여준다(없으면 yard):
//   마당 ?scene=yard|yard-e|yard-s|yard-w  집 둘레 네 방향에 서서 그쪽을 본다
//   차지 줌 ?scene=zoom0|zoom50|zoom100  정북 조준, 확대 0 / 0.5 / 1
//   추적 ?scene=vista(북 1,200m)|meadow|forest|waste|castle(북쪽 각 구간)|east-forest|south-waste|west-meadow
//   ?scene=sanctuary  성역 원,  ?scene=ward  북 1,400m에서 1,500m 결계 고리(맞은 자리 번쩍임·뚫림)
//   ?scene=actors|charge|fx|fxforest|fxwaste|fxcastle  배우·이펙트 확인(Task 21 전까지 옛 정북 길 좌표)
// 게임 흐름은 이후 태스크에서 이 자리를 대신한다.
import * as THREE from 'three';
import { GAME_DATA } from './sim/data';
import { RunSim } from './sim/run';
import { monsterGold, monsterHp } from './sim/spawn';
import { CLASS_ORDER } from './sim/types';
import type { Monster, PartyStats, Projectile, SimEvent } from './sim/types';
import { MonsterView, Party } from './render/actors';
import { preloadAssets } from './render/assets';
import { CameraRig } from './render/camera';
import { Effects } from './render/effects';
import { Stage } from './render/scene';
import { World } from './render/world';

interface Ctx { stage: Stage; world: World; rig: CameraRig; }
/** 장면 하나: 매 프레임 카메라를 잡고 장면 속 것들을 움직인다. */
type SceneTick = (dt: number) => void;
type SceneSetup = (ctx: Ctx) => SceneTick;

declare global {
  interface Window { __sceneReady?: boolean; __shotFreeze?: boolean; }
}

const ALL = [...CLASS_ORDER];

const DEG = Math.PI / 180;

/** 마당에서 용사가 서는 자리(sim 좌표)와 조준 방위. 집(반지름 5) 바깥, 울타리(14) 안. */
interface Spot { x: number; y: number; bearing: number; }
const SPOTS: Record<'n' | 'e' | 's' | 'w', Spot> = {
  n: { x: 0, y: 11.5, bearing: 0 },
  e: { x: 11, y: -0.8, bearing: 90 * DEG },
  s: { x: -0.8, y: -11, bearing: 180 * DEG },
  w: { x: -11, y: 0.8, bearing: 270 * DEG },
};

/**
 * Task 21 전까지의 임시 연결: Party는 아직 origin 아래 옛 길 좌표(x, -d)에 배우를 놓으므로,
 * 새로 붙은 배우들을 용사 자리에 놓인 기준 그룹 밑으로 옮겨 그 자리·방위에 서게 한다.
 */
function partyAt(stage: Stage, spot: Spot): Party {
  const before = new Set(stage.origin.children);
  const party = new Party(stage);
  const anchor = new THREE.Group();
  stage.place(anchor, spot.x, spot.y, 0, spot.bearing);
  for (const c of [...stage.origin.children]) if (!before.has(c)) anchor.add(c);
  stage.origin.add(anchor);
  return party;
}

/** 마당 숄더뷰: spot에 서서 zoom만큼 확대. sanctuary > 0이면 성역 원도. */
function yardScene(spot: Spot, zoom: number, withParty = true): SceneSetup {
  return ({ stage, rig }) => {
    const party = withParty ? partyAt(stage, spot) : null;
    party?.sync(ALL, []);
    return (dt) => {
      rig.setYard(spot.x, spot.y, spot.bearing, zoom);
      party?.update(dt);
    };
  };
}

/** 기술 추적 시점: 집에서 bearingDeg 방위로 r m 떨어진 자리를 따라가는 카메라. */
function followScene(r: number, bearingDeg: number, extra?: (world: World, t: number) => void): SceneSetup {
  return ({ world, rig }) => {
    const b = bearingDeg * DEG;
    const x = r * Math.sin(b), y = r * Math.cos(b);
    let t = 0;
    return (dt) => {
      t += dt;
      rig.follow(x, y, b, dt);
      extra?.(world, t);
    };
  };
}

/** 성역 원: 습격 시점(용사 뒤 위)에서 집 둘레로 넓어진 원을 본다. */
const sanctuaryScene: SceneSetup = ({ stage, world, rig }) => {
  world.setSanctuary(60, 1);
  const party = partyAt(stage, SPOTS.n);
  party.sync(ALL, []);
  return (dt) => {
    rig.setRaid(SPOTS.n.x, SPOTS.n.y, SPOTS.n.bearing);
    party.update(dt);
  };
};

/** 북 1,400m에서 1,500m 결계 고리: 정북 자리는 1.2초마다 번쩍이고, 오른쪽 조금 옆은 뚫려 있다. */
function wardEffects(): (world: World, t: number) => void {
  let next = 0;
  let broken = false;
  return (world, t) => {
    if (!broken) { world.setWardBroken(1500, 0.045); broken = true; }
    if (t >= next) { world.flashWard(1500, -0.02); next = t + 1.2; }
  };
}

function makeMonster(id: number, type: string, d: number, x: number): Monster {
  const def = GAME_DATA.monsters[type];
  const hp = monsterHp(type, d, GAME_DATA);
  return {
    id, key: String(id), type, d, x, wx: x, wy: d, hp, maxHp: hp, gold: monsterGold(type, d, GAME_DATA),
    radius: def.radius, undead: def.undead, blocksRoad: def.blocksRoad, alive: true, burned: false,
  };
}

// 집 북쪽 벽 바로 앞에서 북쪽을 본다(화면 좌표, 초점은 집)
const ACTORS_EYE = new THREE.Vector3(0, 3.4, -4.4);
const ACTORS_LOOK = new THREE.Vector3(0, 1.6, -20);

/** 마당 앞에 네 직업, 그 뒤 길 위에 몬스터 10종을 한 줄로 세운다. */
const actorsScene: SceneSetup = ({ stage, world, rig }) => {
  const party = partyAt(stage, SPOTS.n);
  party.sync(ALL, []);
  // 이벤트 대상(miniboss·chest)은 아직 배우가 없다(Task 21). 이 장면은 Task 18부터 그 때문에 멈춰 있었다.
  const kinds = Object.keys(GAME_DATA.monsters).filter((k) => k !== 'miniboss' && k !== 'chest');
  const xs = [-9.5, -6.4, -5.0, -3.4, -1.6, 0.6, 3.0, 6.0, 0, 11.5];
  const ds = [9, 9, 9, 9, 9, 9.5, 9, 10.5, 0, 13];
  const monsters = kinds.map((k, i) => makeMonster(i, k, ds[i] + 9 + (k === 'barrier' ? 9999 : 0), xs[i]));   // 울타리 밖
  const view = new MonsterView(stage, world);
  view.setMonsters(monsters);
  return (dt) => {
    rig.setStatic(ACTORS_EYE, ACTORS_LOOK);
    view.update(rig.focusY, dt);
    party.update(dt);
  };
};

/** 1.6초 차지 → 세 직업 차례로 발사 → 쉼, 2.6초마다 되풀이. */
const chargeScene: SceneSetup = ({ stage, world, rig }) => {
  const party = partyAt(stage, SPOTS.n);
  party.sync(ALL, ['priest']);     // 성직자는 정리 중: 집 옆에서 빗자루질
  const view = new MonsterView(stage, world);
  view.setMonsters([makeMonster(0, 'goblin', 30, -2), makeMonster(1, 'goblin', 34, 1.5), makeMonster(2, 'wolf', 40, 0)]);
  let t = 0;
  const fired = new Set<string>();
  return (dt) => {
    t += dt;
    const c = t % 2.6;
    if (c < dt) fired.clear();
    const charge = c < 1.6 ? c / 1.6 : 0;
    party.setCharge(charge);
    CLASS_ORDER.forEach((cls, i) => {
      if (c >= 1.6 + i * 0.12 && !fired.has(cls)) { fired.add(cls); party.fire(cls); }
    });
    rig.setYard(SPOTS.n.x, SPOTS.n.y, 0, charge);     // 차지하는 동안 확대된다
    view.update(rig.focusY, dt);
    party.update(dt);
  };
};

/** 실제 RunSim: 고블린 20마리 사이로 검기·화살·파이어볼이 지나간다. 4.3초마다 새 판. */
const fxScene: SceneSetup = ({ stage, world, rig }) => {
  const party = partyAt(stage, SPOTS.n);
  party.sync(ALL, []);
  const view = new MonsterView(stage, world);
  const effects = new Effects(stage, rig, world, view);
  const stats: PartyStats = {
    active: ['sword', 'archer', 'mage'], chargeTime: 1.5, sway: 0, flightSpeed: 40, goldMult: 1, autoFire: false,
    sword: { power: 40, halfWidth: 3 },
    archer: { power: 9, halfWidth: 0.5, pierceKeep: 0.5 },
    mage: { power: 40, halfWidth: 0.5, radius: 4, pierce: 2 },
    priest: { reach: 60, powerSave: 0.25, undeadDps: 5 },
    combo: { holyBlade: 0, fireArrow: 0, shatter: 0 },
  };
  effects.setSwordHalfWidth(stats.sword.halfWidth);
  // 손으로 놓은 고블린 20마리, 네 무리. 검기는 둘째 무리에서 힘이 다하고, 화살이 그 뒤를 잇다 멈추면
  // 파이어볼이 둘째·셋째·넷째 무리에서 차례로 터진다(관통 2).
  const spots: [number, number][] = [
    [22, -3], [23, -1.5], [24.5, 0.5], [22.5, 2], [25, 3.5],
    [42, -4], [44, -2.5], [43, 1], [45.5, 3], [47, -0.5], [48, 1.2], [50, 0.6],
    [66, 2.5], [68, 1], [70, -1], [71, -3],
    [92, 0.8], [94, 2.5], [95, -2], [97, 4],
  ];

  let sim: RunSim;
  let elapsed = 0;
  const restart = () => {
    elapsed = 0;
    const monsters = spots.map(([d, x], i) => makeMonster(i, 'goblin', d, x)).sort((a, c) => a.d - c.d);   // RunSim은 d 오름차순을 받는다
    sim = new RunSim(GAME_DATA, stats, monsters, { ox: 0, oy: 0, bearing: 0, chargeRatio: 1 });
    view.setMonsters(monsters);
  };
  restart();
  const tick = 1 / GAME_DATA.balance.simHz;
  let acc = 0;
  return (dt) => {
    elapsed += dt;
    if (elapsed > 4.3) restart();
    acc += dt;
    while (acc >= tick) {
      acc -= tick;
      for (const e of sim.step(tick)) {
        if (e.type === 'launch') party.fire(e.cls);
        view.onEvent(e);
        effects.onEvent(e, sim.projectiles);
      }
    }
    effects.sync(sim.projectiles);
    let lead = sim.projectiles[0];
    for (const p of sim.projectiles) if (p.alive && (!lead.alive || p.d > lead.d)) lead = p;
    rig.follow(lead ? lead.x : 0, sim.leadDistance(), 0, dt);     // 정북 발사(bearing 0, 발사 지점 원점)
    view.update(rig.focusY, dt);
    effects.update(dt);
    party.update(dt);
  };
};

/**
 * 구간 배경 위 이펙트 확인: 거리 at에 몬스터를 세우고, 가짜 기술 셋을 그 앞에 띄운 채
 * 1.2초마다 맞음·처치·폭발 이벤트를 흘린다(시뮬레이션 없이 이펙트만).
 */
function fxZone(at: number, type: string): SceneSetup {
  return ({ stage, world, rig }) => {
    const view = new MonsterView(stage, world);
    const effects = new Effects(stage, rig, world, view);
    const spots: [number, number][] = [[14, -3], [16, 2.5], [19, 0], [22, -1.5], [24, 3.5]];
    let monsters: Monster[] = [];
    const reset = () => {
      monsters = spots.map(([d, x], i) => ({ ...makeMonster(i, type, at + d, x), hp: 10, maxHp: 10 }));
      view.setMonsters(monsters);
      };
    reset();
    const proj = (id: number, cls: 'sword' | 'archer' | 'mage', d: number, x: number): Projectile => ({
      id, cls, d: at + d, x, ox: 0, oy: 0, bearing: 0, power: 1, pierceLeft: 0, skipUntilD: 0, alive: true,
    });
    const projectiles = [proj(1, 'sword', 6, 0), proj(2, 'archer', 9, -3.5), proj(3, 'mage', 11, 3)];
    let t = 0, step = -1;
    return (dt) => {
      t += dt;
      const s = Math.floor((t % 3.6) / 0.6);
      if (s !== step) {
        step = s;
        if (s === 0) reset();
        const m = monsters[s % monsters.length];
        const emit = (e: SimEvent) => { view.onEvent(e); effects.onEvent(e, projectiles); };
        if (s === 1 || s === 4) {
          emit({ type: 'explode', projId: 3, d: m.d, x: m.x, radius: 4 });
        }
        emit({ type: 'hit', projId: 1, monsterId: m.id, damage: 1234 });
        m.alive = false;
        emit({ type: 'kill', monsterId: m.id, gold: 56789, by: 'sword' });
      }
      effects.sync(projectiles);
      rig.follow(0, at, 0, dt);
      view.update(rig.focusY, dt);
      effects.update(dt);
    };
  };
}

const SCENES: Record<string, SceneSetup> = {
  yard: yardScene(SPOTS.n, 0),
  'yard-e': yardScene(SPOTS.e, 0),
  'yard-s': yardScene(SPOTS.s, 0),
  'yard-w': yardScene(SPOTS.w, 0),
  zoom0: yardScene(SPOTS.n, 0),
  zoom50: yardScene(SPOTS.n, 0.5),
  zoom100: yardScene(SPOTS.n, 1),
  vista: followScene(1200, 0),
  meadow: followScene(600, 0),
  forest: followScene(2500, 0),
  waste: followScene(5500, 0),
  castle: followScene(9600, 0),
  'east-forest': followScene(2500, 90),
  'south-waste': followScene(5500, 180),
  'west-meadow': followScene(640, 270),
  sanctuary: sanctuaryScene,
  ward: followScene(1400, 0, wardEffects()),
  actors: actorsScene,
  charge: chargeScene,
  fx: fxScene,
  fxforest: fxZone(2500, 'spider'),
  fxwaste: fxZone(5500, 'skeleton'),
  fxcastle: fxZone(9500, 'demon'),
};

async function start(): Promise<void> {
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const name = new URLSearchParams(location.search).get('scene') ?? 'yard';
  const setup = SCENES[name];
  if (!setup) throw new Error(`알 수 없는 장면: ${name}`);
  await preloadAssets();

  const stage = new Stage(canvas);
  const world = new World(stage, GAME_DATA);
  world.setLandmarks([]);
  const rig = new CameraRig(stage, GAME_DATA.balance.camera);
  const tick = setup({ stage, world, rig });
  const step = (dt: number) => {
    tick(dt);
    rig.update(dt);
    world.update(rig.focusX, rig.focusY);
  };
  step(1 / 60);
  rig.snap();                      // 첫 프레임부터 자리 잡은 상태로

  let last = performance.now();
  let frames = 0;
  const frame = (now: number) => {
    const dt = Math.min(0.25, (now - last) / 1000);   // 느린 소프트웨어 렌더링에서도 거의 실시간으로
    last = now;
    step(dt);
    stage.render();
    if (++frames === 3) window.__sceneReady = true;
    if (!window.__shotFreeze) requestAnimationFrame(frame);     // 스크린샷 도구가 찍기 직전에 멈춘다
  };
  requestAnimationFrame(frame);
}

// 비동기 오류도 페이지 오류로 드러나게 다시 던진다
start().catch((err: unknown) => { setTimeout(() => { throw err; }); });
