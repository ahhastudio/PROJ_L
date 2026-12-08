// 게으른 용사 진입점.
// 지금은 확인용 장면만 보여준다(없으면 yard):
//   정지 장면 ?scene=yard|meadow|forest|waste|castle|sanctuary
//   ?scene=actors  마당에 네 직업과 몬스터 10종을 한 줄로
//   ?scene=charge  파티가 차지하고 차례로 발사하는 숄더뷰(반복), 성직자는 정리 중
//   ?scene=fx      검기·화살·파이어볼이 고블린 20마리 사이를 지나가는 반복 장면(실제 RunSim)
//   ?scene=fxforest|fxwaste|fxcastle  구간 배경 위 이펙트 확인(시뮬레이션 없이 이벤트만)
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
  interface Window { __sceneReady?: boolean; }
}

const ALL = [...CLASS_ORDER];

/** 정지 장면: 카메라만 놓는다. yard·sanctuary에는 파티가 선다. */
function still(follow: number | null, sanctuary: number, withParty: boolean): SceneSetup {
  return ({ stage, world, rig }) => {
    world.setSanctuary(sanctuary, 1);
    const party = withParty ? new Party(stage) : null;
    party?.sync(ALL, []);
    return (dt) => {
      if (follow === null) rig.setYard(0);
      else rig.follow(follow, 0, dt);
      party?.update(dt);
    };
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

const ACTORS_EYE = new THREE.Vector3(0, 3.2, 9);
const ACTORS_LOOK = new THREE.Vector3(0, 1.6, -8);

/** 마당 앞에 네 직업, 그 뒤 길 위에 몬스터 10종을 한 줄로 세운다. */
const actorsScene: SceneSetup = ({ stage, world, rig }) => {
  const party = new Party(stage);
  party.sync(ALL, []);
  const kinds = Object.keys(GAME_DATA.monsters);
  const xs = [-9.5, -6.4, -5.0, -3.4, -1.6, 0.6, 3.0, 6.0, 0, 11.5];
  const ds = [9, 9, 9, 9, 9, 9.5, 9, 10.5, 0, 13];
  const monsters = kinds.map((k, i) => makeMonster(i, k, ds[i] + (k === 'barrier' ? 9999 : 0), xs[i]));
  const view = new MonsterView(stage, world);
  view.setMonsters(monsters);
  return (dt) => {
    rig.setStatic(ACTORS_EYE, ACTORS_LOOK);
    view.update(rig.focusD, dt);
    party.update(dt);
  };
};

/** 1.6초 차지 → 세 직업 차례로 발사 → 쉼, 2.6초마다 되풀이. */
const chargeScene: SceneSetup = ({ stage, world, rig }) => {
  const party = new Party(stage);
  party.sync(ALL, ['priest']);     // 성직자는 정리 중: 집 옆에서 빗자루질
  const view = new MonsterView(stage, world);
  view.setMonsters([makeMonster(0, 'goblin', 30, -2), makeMonster(1, 'goblin', 34, 1.5), makeMonster(2, 'wolf', 40, 0)]);
  let t = 0;
  const fired = new Set<string>();
  return (dt) => {
    t += dt;
    const c = t % 2.6;
    if (c < dt) fired.clear();
    party.setCharge(c < 1.6 ? c / 1.6 : 0);
    CLASS_ORDER.forEach((cls, i) => {
      if (c >= 1.6 + i * 0.12 && !fired.has(cls)) { fired.add(cls); party.fire(cls); }
    });
    rig.setYard(0);
    view.update(rig.focusD, dt);
    party.update(dt);
  };
};

/** 실제 RunSim: 고블린 20마리 사이로 검기·화살·파이어볼이 지나간다. 4.3초마다 새 판. */
const fxScene: SceneSetup = ({ stage, world, rig }) => {
  const party = new Party(stage);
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
    rig.follow(sim.leadDistance(), lead ? lead.x : 0, dt);
    view.update(rig.focusD, dt);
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
      rig.follow(at, 0, dt);
      view.update(rig.focusD, dt);
      effects.update(dt);
    };
  };
}

const SCENES: Record<string, SceneSetup> = {
  yard: still(null, 0, true),
  meadow: still(600, 0, false),
  forest: still(2500, 0, false),
  waste: still(5500, 0, false),
  castle: still(9600, 0, false),
  sanctuary: still(null, 150, true),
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
  const rig = new CameraRig(stage);
  const tick = setup({ stage, world, rig });
  const step = (dt: number) => {
    tick(dt);
    rig.update(dt);
    world.update(rig.focusD);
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
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// 비동기 오류도 페이지 오류로 드러나게 다시 던진다
start().catch((err: unknown) => { setTimeout(() => { throw err; }); });
