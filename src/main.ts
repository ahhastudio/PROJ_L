// 게으른 용사 진입점. ?scene이 없으면 게임을 시작한다(?debug=1 또는 개발 서버면 window.__game).
// ?debug=gold: 현재 진행도의 임시 복사본으로 마당에서 시작한다. 골드 +100조.
// ?debug=flood&count=200000&map=pine_ring: 맵을 생략하면 전장 선택. 기본은 2만 5천 마리, 영웅 넷과 1레벨 물건 배치. &place=1~5로 물건 레벨 지정, &place=0은 배치 없이 즉시 전투. &max=1은 영웅·물건 풀 강화.
// ?debug=full: 임시 진행도에 전 영웅·스킬 최대 강화, 합동기 대기 시간 없음.
// 확인용 장면(?scene=…):
//   마당 ?scene=yard|yard-e|yard-s|yard-w  집 둘레 네 방향에 서서 그쪽을 본다
//   차지 줌 ?scene=zoom0|zoom50|zoom100  정북 조준, 확대 0 / 0.5 / 1
//   추적 ?scene=vista(북 1,200m)|meadow|forest|waste|castle(북쪽 각 구간)|east-forest|south-waste|west-meadow
//   ?scene=sanctuary  성역 원,  ?scene=ward  북 1,465m에서 1,500m 결계 고리(맞은 자리 번쩍임·뚫림)
//   ?scene=actors|charge  배우 확인,  ?scene=poses0|poses50|poses100|poses-side0|…|poses-attack  파티 넷의 차지 자세(마당 구도 또는 빈터 앞 비스듬히), 만충에서 놓은 공격 순간,  ?scene=field  마당 동쪽 자리에서 zoom 0.4로 들판 무리
//   ?scene=fx(북)|fx-e(동)  실제 RunSim 발사,  ?scene=fxforest|fxwaste|fxcastle  구간 배경 위 이펙트
//   ?scene=hud|hud-run  HUD만(&touch=1이면 터치 UI),  ?scene=tree  스킬트리 화면만
// ?shot=1(스크린샷 도구)일 때만 window.__shotFreeze로 프레임 루프를 멈출 수 있다.
import { FLOOD_MAPS, floodSetup } from './sim/flood';
import type { WonderId } from './sim/types';
import { ASLEEP, CRUISE, DragonModel, WINGSPAN, type DragonPose } from './render/dragon-model';
import { DwarfModel, loadDwarf, MINER } from './render/dwarf-model';
import { campCamera } from './render/dwarf-camp';
import { WONDERS } from './render/wonders';
import { dragonAt } from './sim/dragon';
import { QUEEN, type BeeSpot } from './sim/bees';
import { TREE_SECONDS } from './render/elves';
import { BeesView } from './render/bees-view';
import './ui/ink.css';
import './ui/journal.css';
import './ui/battle.css';
import * as THREE from 'three';
import { SOLO_SECONDS, beastCamera } from './beast-phase';
import { chargeZoom } from './game-flow';
import { GAME_DATA } from './sim/data';
import { corridorMonsters, toWorld } from './sim/field';
import { findUnion } from './sim/unions';
import { newProgress } from './sim/progress';
import { RaidSim } from './sim/raid';
import { computeStats } from './sim/stats';
import { HordeView } from './render/horde-view';
import { RunSim } from './sim/run';
import { monsterGold, monsterHp } from './sim/spawn';
import { CLASS_ORDER } from './sim/types';
import type { ClassId, Monster, PartyStats, Projectile, SimEvent } from './sim/types';
import { Party } from './render/actors';
import { createActor, preloadAssets } from './render/assets';
import { preloadHomes, preloadProps } from './render/prop-assets';
import { preloadCat } from './render/yard-cat';
import { loadOptions } from './options';
import { CameraRig } from './render/camera';
import { Effects } from './render/effects';
import { MonsterView } from './render/monster-view';
import { Stage } from './render/scene';
import { World } from './render/world';
import { temporaryStorage, type KV } from './save/save';
import type { Game } from './game';

interface Ctx { stage: Stage; world: World; rig: CameraRig; }
/** 장면 하나: 매 프레임 카메라를 잡고 장면 속 것들을 움직인다. */
type SceneTick = (dt: number) => void;
type SceneSetup = (ctx: Ctx) => SceneTick;

declare global {
  interface Window { __sceneReady?: boolean; __shotFreeze?: boolean; __game?: Game; }
}

/** 게임을 시작하기 전에 몬스터 모델을 기다리는 가장 긴 시간(ms). */
const MONSTER_WAIT_MS = 8000;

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

/** 장면의 들판 시드. 북쪽 자리(SPOTS.n)에서 정북 30~40m와 160m 근처에 고블린 무리가 있다. */
const FIELD_SEED = 2110;
/** fx-e의 시드. 동쪽 자리(SPOTS.e)에서 정동 30~40m와 70~80m에 무리가 있다. */
const EAST_SEED = 529;
const BALANCE = GAME_DATA.balance;

/** spot에 서서 그 방위를 보는 파티(해금 전부). */
function partyAt(stage: Stage, spot: Spot, cleaning: typeof ALL = []): Party {
  const party = new Party(stage, BALANCE);
  party.sync(ALL, cleaning);
  party.assemble(ALL);
  party.setPose(spot.x, spot.y, spot.bearing);
  return party;
}

/** seed의 들판 몬스터(이벤트 대상 모두 남음). */
function fieldView(stage: Stage, world: World, seed = FIELD_SEED): MonsterView {
  const view = new MonsterView(stage, GAME_DATA, world);
  view.setField(seed, []);
  return view;
}

/** 마당 백뷰: spot에 서서 zoom만큼 확대. 둘레에 seed의 들판 무리. */
function yardScene(spot: Spot, zoom: number, seed = FIELD_SEED): SceneSetup {
  return ({ stage, world, rig }) => {
    const party = partyAt(stage, spot);
    const view = fieldView(stage, world, seed);
    return (dt) => {
      rig.setYard(spot.x, spot.y, spot.bearing, zoom);
      view.update(rig.focusX, rig.focusY, dt);
      party.update(dt);
    };
  };
}

/** 기술 추적 시점: 집에서 bearingDeg 방위로 r m 떨어진 자리를 따라가는 카메라. 둘레에 들판 무리. */
/** 큰 볼거리를 집 쪽 dist(m) 앞에서 본다(0이면 마당에서). */
function wonderScene(id: WonderId, dist: number, wake = -1): SceneSetup {
  return ({ stage, world, rig }) => {
    const w = WONDERS.find((k) => k.id === id)!;
    if (wake >= 0 && id !== 'dragon') world.wonders.play(id, 'hit', wake);
    let t = 0;
    const R = Math.hypot(w.x, w.y), k = dist > 0 ? (R - dist) / R : 0.004;
    const x = w.x * k, y = w.y * k, view = fieldView(stage, world);
    const eye = new THREE.Vector3(0, dist > 0 ? (id === 'dragon' ? 320 : 45) : 8, 0), look = new THREE.Vector3(w.x / R, 0, -w.y / R).multiplyScalar(dist || 900).setY(dist > 0 ? dist * (id === 'dragon' ? 0.26 : 0.18) : 60);
    return (dt) => {
      // 용은 .5초 뒤에 깨고, 3.4초 뒤에 날아오르고, 7초 뒤에 떨어진다
      t += dt;
      if (wake >= 0 && id === 'dragon') {
        if (t > .5) world.wonders.play(id, t > 7 ? 'fallen' : 'hit', t > 7 ? (t - 7) / 2.8 : (t - .5) / 2.8);
        if (t > 3.4 && t < 7) world.wonders.dragon.fly(dragonAt({ t: t - 2.4 }, GAME_DATA));
      }
      rig.setStatic(eye, look, x, y);
      rig.snap();
      view.update(x, y, dt);
    };
  };
}

/** 벌이 다 사라진 세계수: 엘프들이 환호하고 장궁을 건넨다. ?t=초 */
const treeGift: SceneSetup = ({ stage, world, rig }) => {
  const { x, y } = WONDERS.find(w => w.id === 'tree')!, view = fieldView(stage, world), t = Number(new URLSearchParams(location.search).get('t') ?? 3);
  const R = Math.hypot(x, y), ux = x / R, uy = y / R, eye = new THREE.Vector3(-ux * 460 + uy * 34, 120, uy * 460 + ux * 34), look = new THREE.Vector3(-ux * 176, 142, uy * 176);
  let at = 0;
  return dt => {
    at = Math.min(t, at + dt);
    world.wonders.play('tree', 'fallen', at / TREE_SECONDS);
    rig.setStatic(eye, look, x, y);
    rig.snap();
    view.update(x, y, dt);
  };
};

/** 세계수 위의 왕벌. yard: 마당에서 올려다본 세 마리, close: 왕벌과 여왕벌을 비스듬한 앞에서, tease: 엉덩이 흔들기, knock: 맞고 날아가는 벌을 옆에서, far-knock: 같은 순간을 마당에서.
 *  느린 렌더링에서도 [초]가 맞게 벽시계를 따라가고, 주소에 &at=1.2를 붙이면 그 순간에 멈춘다. */
function beeScene(shot: 'yard' | 'close' | 'tease' | 'knock' | 'far-knock'): SceneSetup {
  return ({ stage, world, rig }) => {
    const { x, y } = WONDERS.find(w => w.id === 'tree')!, far = Math.hypot(x, y), ux = x / far, uy = y / far;
    const bees = new BeesView(stage), view = fieldView(stage, world), at = new URLSearchParams(location.search).get('at');
    const spot = (id: number, side: number, h: number, brace = 0): BeeSpot => ({ id, wx: x + uy * side, wy: y - ux * side, h, resting: !brace, brace });
    const solo = shot === 'knock' || shot === 'tease', big = new URLSearchParams(location.search).has('queen') ? QUEEN : 1;
    const spots = shot === 'close' ? [spot(0, -150, 1130), spot(QUEEN, 165, 1150)] : solo ? [spot(big, 0, 1150)] : [spot(0, -330, 1110), spot(1, 0, 1210), spot(2, 330, 1090)];
    // 마당 구도의 오른쪽 벌은 날아가는 옆모습이다
    const dart = (t: number) => { const s = spots[2], u = (t % 1.6) / 1.6, side = 180 + 300 * u; s.resting = false; s.wx = x + uy * side; s.wy = y - ux * side; };
    const eye = new THREE.Vector3(), look = new THREE.Vector3(), aim = new THREE.Vector3();
    let t = 0, frames = 0, start = 0;
    const advance = (dt: number) => {
      t += dt;
      if (shot === 'yard') dart(t);
      if (shot === 'tease' && t - dt < .3 && t >= .3) bees.tease(big);
      bees.update(dt, spots, true);
      if ((shot === 'knock' || shot === 'far-knock') && !bees.falling && spots.some(s => s.id === big)) {
        bees.knock(big, Math.atan2(x, y));
        spots.splice(spots.findIndex(s => s.id === big), 1);
      }
      const f = bees.falling;
      if (f) aim.copy(f.at); else if (t < .1) aim.set(x, 1150, -y);
    };
    return () => {
      if (++frames === 3) start = performance.now();
      const until = at !== null ? Number(at) : start ? (performance.now() - start) / 1000 : 0;
      if (t === 0) advance(1 / 60);
      while (t < until) advance(1 / 60);
      bees.update(0, spots, true);          // 별과 터짐은 방금 자리 잡은 카메라에 맞춘다
      const yard = shot === 'yard' || shot === 'far-knock', fx = yard ? 0 : x, fy = yard ? 0 : y;
      if (yard) { eye.set(0, 1.7, 0); look.set(ux * 900, shot === 'yard' ? 260 : 420, -uy * 900); }
      else if (solo && shot === 'knock') { look.copy(aim).sub(new THREE.Vector3(x, 0, -y)); eye.copy(look).add(new THREE.Vector3(uy * 560 - ux * 190, -70, ux * 560 + uy * 190)); }
      else { const d = shot === 'close' ? 560 : 420, a = shot === 'close' ? .5 : 0; look.set(0, 1130, 0); eye.set(-(ux * Math.cos(a) + uy * Math.sin(a)) * d, 1050, (uy * Math.cos(a) - ux * Math.sin(a)) * d); }
      rig.setStatic(eye, look, fx, fy); rig.snap();
      view.update(fx, fy, 1 / 60);
    };
  };
}

/** 드워프 야영지. lit이면 불이 닿은 장면의 t초(주소의 &t=), 아니면 평소 모습(gone: 이사 간 뒤) */
function campScene(lit: boolean, gone = false): SceneSetup {
  return ({ stage, world, rig }) => {
    const { camp } = world.wonders, view = fieldView(stage, world), eye = new THREE.Vector3(), look = new THREE.Vector3(), t = Number(new URLSearchParams(location.search).get('t') ?? 0);
    world.wonders.rest(gone ? ['dwarf'] : []);
    camp.big = lit ? 2.4 : Number(new URLSearchParams(location.search).get('big') ?? 2.4);
    void camp.prepare().then(() => { if (lit) { camp.play(); camp.seek(t); } });
    return (dt) => {
      const at = campCamera(lit ? t : 0, eye, look), back = lit ? 1 : Math.max(1, t);
      rig.setStatic(eye.multiplyScalar(back), look.multiplyScalar(back), at.x, at.y);
      rig.snap();
      view.update(at.x, at.y, dt);
    };
  };
}

/** 날아다니는 용의 자세: 순항 → 내리꽂기 → 제자리 → 숨 들이켜기 → 불 뿜기 → 맞았을 때, 2초씩. yaw: 보는 쪽 */
function dragonPoses(yaw: number, close = false): SceneSetup {
  return ({ stage, world, rig }) => {
    const model = new DragonModel(), view = fieldView(stage, world), eye = new THREE.Vector3(Math.sin(yaw) * 44, 18, Math.cos(yaw) * 44), look = new THREE.Vector3(0, 22, 0);
    if (close) { eye.set(Math.sin(yaw) * 17, 32, 9 + Math.cos(yaw) * 17); look.set(0, 29, 9); }
    const poses: Partial<DragonPose>[] = [{}, { rear: -1, jaw: .5, power: .4 }, { upright: 1, nod: .3 }, { upright: 1, rear: 1, jaw: .3, glow: .6 }, { upright: .8, rear: -.8, nod: .35, jaw: 1, glow: 1 }, { eyes: 'wince', jaw: .8, upright: .5, rear: .6 }];
    stage.place(model.group, 600, 0, 22); stage.origin.add(model.group);
    model.group.scale.setScalar(26 / WINGSPAN);
    let t = 0;
    return dt => {
      t += dt;
      model.pose({ ...CRUISE, beat: t * 1.1, t, ...poses[Math.floor(t / 2) % poses.length] });
      rig.setStatic(eye, look, 600, 0); rig.snap();
      view.update(600, 0, dt);
    };
  };
}

/** 웅크려 자는 용. yaw: 보는 쪽 */
function dragonSleeps(yaw: number, high = 16): SceneSetup {
  return ({ stage, world, rig }) => {
    const model = new DragonModel(), view = fieldView(stage, world), eye = new THREE.Vector3(Math.sin(yaw) * 34, high, Math.cos(yaw) * 34), look = new THREE.Vector3(0, 3, 0);
    stage.place(model.group, 600, 0, 3.9); stage.origin.add(model.group);
    model.group.scale.setScalar(7);
    let t = 0;
    return dt => { t += dt; model.pose({ ...CRUISE, ...ASLEEP, t }); rig.setStatic(eye, look, 600, 0); rig.snap(); view.update(600, 0, dt); };
  };
}

function followScene(r: number, bearingDeg: number, extra?: (world: World, t: number) => void): SceneSetup {
  return ({ stage, world, rig }) => {
    const b = bearingDeg * DEG;
    const x = r * Math.sin(b), y = r * Math.cos(b);
    const view = fieldView(stage, world);
    let t = 0;
    return (dt) => {
      t += dt;
      rig.follow(x, y, b, dt);
      view.update(rig.focusX, rig.focusY, dt);
      extra?.(world, t);
    };
  };
}

/** 자리를 골라 보는 장면: 방위 b(도), 거리 r에서 바깥을 본다. back·h: 물러선 거리와 높이, side: 옆으로 돈 각(도), look: 바라보는 높이(주소로 바꾼다). */
function spotScene(preset: { b: number; r: number; back: number; h: number; side: number; look: number }): SceneSetup {
  return ({ stage, world, rig }) => {
    const q = new URLSearchParams(location.search), at = (k: keyof typeof preset) => Number(q.get(k) ?? preset[k]);
    const b = at('b') * DEG, a = b + at('side') * DEG, x = at('r') * Math.sin(b), y = at('r') * Math.cos(b), view = fieldView(stage, world);
    const eye = new THREE.Vector3(-Math.sin(a) * at('back'), at('h'), Math.cos(a) * at('back')), look = new THREE.Vector3(0, at('look'), 0);
    world.setLandmarks([]);
    return (dt) => { rig.setStatic(eye, look, x, y); rig.snap(); view.update(x, y, dt); };
  };
}

/** 성역 원: 습격 시점(용사 뒤 위)에서 집 둘레로 넓어진 원을 본다. */
const sanctuaryScene: SceneSetup = ({ stage, world, rig }) => {
  world.setSanctuary(60, 1);
  const party = partyAt(stage, SPOTS.n);
  return (dt) => {
    rig.setRaid(SPOTS.n.x, SPOTS.n.y, SPOTS.n.bearing);
    party.update(dt);
  };
};

/** 북 1,465m에서 1,500m 결계 고리(낮은 벽이라 가까이서 본다): 정북 자리는 1.2초마다 번쩍이고, 오른쪽 조금 옆은 뚫려 있다. */
function wardEffects(): (world: World, t: number) => void {
  let next = 0;
  let broken = false;
  return (world, t) => {
    if (!broken) { world.setWardBroken(1500, 0.045); broken = true; }
    if (t >= next) { world.flashWard(1500, -0.02); next = t + 1.2; }
  };
}

/** 장면용 몬스터: 발사 좌표계(ox, oy, bearing)의 (d, x) 자리. */
function makeMonster(id: number, type: string, d: number, x: number, ox = 0, oy = 0, bearing = 0): Monster {
  const def = GAME_DATA.monsters[type];
  const w = toWorld(d, x, ox, oy, bearing);
  const r = Math.hypot(w.wx, w.wy);
  const hp = monsterHp(type, r, GAME_DATA);
  return {
    id, key: `scene:${id}`, type, d, x, wx: w.wx, wy: w.wy, hp, maxHp: hp, gold: monsterGold(type, GAME_DATA),
    radius: def.radius, height: def.height, demonic: def.demonic, blocksRoad: def.blocksRoad, alive: true, burned: false,
  };
}

// 집 북쪽 벽 바로 앞에서 북쪽을 본다(화면 좌표, 초점은 집)
const ACTORS_EYE = new THREE.Vector3(0, 3.4, -4.4);
const ACTORS_LOOK = new THREE.Vector3(0, 1.6, -20);

/** 마당 앞에 네 직업, 울타리 밖에 몬스터 12종(결계는 배우 없음)을 세운다. 중간보스·보물상자는 뒤쪽 양옆. */
const actorsScene: SceneSetup = ({ stage, world, rig }) => {
  const party = partyAt(stage, SPOTS.n);
  const kinds = Object.keys(GAME_DATA.monsters);
  const spots: Record<string, [number, number]> = {
    goblin: [18, -9.5], wolf: [18, -6.4], orc: [18, -5.0], spider: [18, -3.4], skeleton: [18, -1.6], golem: [18.5, 0.6],
    demon: [18, 3.0], gatekeeper: [19.5, 6.0], barrier: [9999, 0], demonLord: [22, 11.5], miniboss: [31, -13.5], chest: [21, -14], knight: [18, 5.0],
  };
  const monsters = kinds.filter((k) => spots[k]).map((k, i) => makeMonster(i, k, spots[k][0], spots[k][1]));
  const view = new MonsterView(stage, GAME_DATA, world);
  view.setRun(monsters);
  return (dt) => {
    rig.setStatic(ACTORS_EYE, ACTORS_LOOK);
    view.update(rig.focusX, rig.focusY, dt);
    party.update(dt);
  };
};

/**
 * 차지 자세 확인: 파티 넷이 r만큼 차지한 실제 마당 구도(북쪽 자리), side면 마당 동쪽 빈터(집을 보고 선다)에서 앞쪽 비스듬히 가까이 본다.
 * attack(초)이면 만충을 1초 붙든 뒤 놓고 넷이 공격해 그 초가 지난 장면에서 스스로 멈춘다(고정 dt, 스크린샷용).
 */
const POSE_OPEN: Spot = { x: 10, y: 1, bearing: 270 * DEG };
function poseCamera(profile = false): { eye: THREE.Vector3; look: THREE.Vector3 } {
  const b = POSE_OPEN.bearing;
  const fx = Math.sin(b), fy = Math.cos(b), lx = -Math.cos(b), ly = Math.sin(b);
  const mx = POSE_OPEN.x + fx * 1.0 + lx * 1.2, my = POSE_OPEN.y + fy * 1.0 + ly * 1.2;
  // 화면 좌표(정적 카메라의 초점은 집): (동, 위, -북). profile이면 대형 왼쪽 옆에서(앞이 화면 오른쪽)
  const ex = profile ? mx + lx * 6.5 + fx * 0.6 : mx + fx * 4.2 + lx * 1.4;
  const ey = profile ? my + ly * 6.5 + fy * 0.6 : my + fy * 4.2 + ly * 1.4;
  return { eye: new THREE.Vector3(ex, 1.5, -ey), look: new THREE.Vector3(mx, 1.1, -my) };
}
const posesScene = (r: number, side: boolean, attack = -1, profile = false): SceneSetup => ({ stage, world, rig }) => {
  const spot = side ? POSE_OPEN : SPOTS.n;
  const party = partyAt(stage, spot);
  party.setCharge(r, CLASS_ORDER);
  if (side) party.setGlowGain(0.3);       // 가까이서 자세가 보이게 무기 끝 빛은 은은하게
  const view = fieldView(stage, world);
  const cam = poseCamera(profile);
  let t = 0, fired = false;
  const STEP = 1 / 30;
  return (dt) => {
    if (side) rig.setStatic(cam.eye, cam.look);
    else rig.setYard(spot.x, spot.y, spot.bearing, chargeZoom(r));
    view.update(rig.focusX, rig.focusY, dt);
    if (attack < 0) { party.update(dt); return; }
    // 고정 dt로 진행: 만충 1초 → 놓고 넷이 공격 → attack초 뒤 자세로 멈춤(한 번에 진행)
    while (!fired || t < 1 + attack) {
      t += STEP;
      if (t >= 1 && !fired) {
        fired = true;
        party.setCharge(0);
        for (const cls of CLASS_ORDER) party.fire(cls);
      }
      party.update(STEP);
    }
  };
};

/** 그림체 확인: 집 앞에 선 용사 넷과 몬스터를 가까이 본다. */
const styleScene: SceneSetup = ({ stage, world, rig }) => {
  const party = partyAt(stage, { x: 3.2, y: 8.4, bearing: 0 });
  const mob = [['goblin', -1.6, 9.8], ['goblin', -2.7, 9.4], ['goblin', -0.9, 8.6], ['orc', -3.9, 8.2]].map(([kind, x, y]) => {
    const a = createActor(kind as string);
    stage.place(a.object, x as number, y as number, 0, Math.PI);
    stage.origin.add(a.object);
    a.play('idle');
    return a;
  });
  world.setYardTargets([{ x: 0, y: 9, h: 1 }]);
  const eye = new THREE.Vector3(0.2, 2.3, -15), look = new THREE.Vector3(0, 2.4, -6);
  return (dt) => {
    rig.setStatic(eye, look);
    party.update(dt);
    for (const a of mob) a.update(dt);
  };
};

/** 몬스터를 한 줄로 세워 가까이서 본다. */
const mobsScene = (kinds: string[], gap: number, dist: number): SceneSetup => ({ stage, rig }) => {
  const mob = kinds.map((kind, i) => {
    const a = createActor(kind);
    stage.place(a.object, (i - (kinds.length - 1) / 2) * gap, 45, 0, 0);
    stage.origin.add(a.object);
    a.play('walk');
    return a;
  });
  const eye = new THREE.Vector3(0, dist * 0.35, -45 + dist), look = new THREE.Vector3(0, dist * 0.2, -45);
  return (dt) => {
    rig.setStatic(eye, look);
    for (const a of mob) a.update(dt);
  };
};

/** 초상화 원본: 단색 바탕 앞의 얼굴 하나(찍어서 src/ui/portraits에 잘라 넣는다). */
/** 무기를 쥔 모습 확인: 같은 용사를 앞·옆·뒤에서(윗줄은 평소, 아랫줄은 만충). */
const holdScene = (cls: ClassId): SceneSetup => ({ stage, rig }) => {
  const H = 300, actors = [0, 1, 2, 3, 4, 5].map((i) => {
    const a = createActor(cls);
    stage.place(a.object, ((i % 3) - 1) * 2.9, 0, H + (i < 3 ? 2.7 : 0), [Math.PI, Math.PI * 1.5, 0][i % 3] + 0.35);
    stage.origin.add(a.object);
    a.play('idle');
    if (i >= 3) (a as unknown as { setCharge(r: number): void }).setCharge(1);
    return a;
  });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), new THREE.MeshBasicMaterial({ color: 0x9fc4d8, fog: false }));
  back.position.set(0, H, -6);
  stage.origin.add(back);
  const eye = new THREE.Vector3(0, H + 3, 6.2), look = new THREE.Vector3(0, H + 2.5, 0);
  return (dt) => { rig.setStatic(eye, look); for (const a of actors) a.update(dt); };
};

const faceScene = (cls: ClassId, color: number): SceneSetup => ({ stage, rig }) => {
  const a = createActor(cls);
  const H = 300;
  stage.place(a.object, 0, 0, H);
  stage.origin.add(a.object);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color, fog: false }));
  back.position.set(0, H, -4);
  stage.origin.add(back);
  a.play('idle');
  a.update(5);
  for (const n of ['heldWeapon', 'heldBroom']) { const w = a.object.getObjectByName(n); if (w) w.visible = false; }
  // 5초: 하품하거나 깜빡이지 않는 때
  const eye = new THREE.Vector3(0.5, H + 1.34, 3.0), look = new THREE.Vector3(0, H + 1.19, 0);
  return () => rig.setStatic(eye, look);
};

/** 광부 아이콘을 찍는 자리 */
const minerFace: SceneSetup = ({ stage, rig }) => {
  const H = 300, back = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: 0xffd76a, fog: false }));
  back.position.set(0, H, -6);
  stage.origin.add(back);
  void loadDwarf().then(rig => {
    const d = new DwarfModel(rig, MINER, true, false);
    d.pose('wave', .1);
    d.group.position.set(0, H, 0);
    d.group.rotation.y = -.16;
    stage.origin.add(d.group);
  });
  const eye = new THREE.Vector3(.2, H + 1.6, 2.75), look = new THREE.Vector3(0, H + 1.5, 0);
  return () => rig.setStatic(eye, look);
};

/** 노는 자세: 파티 넷이 쉬는 모습. */
const restScene: SceneSetup = (ctx) => {
  const party = partyAt(ctx.stage, POSE_OPEN);
  party.setResting(true);
  const cam = poseCamera();
  return (dt) => {
    ctx.rig.setStatic(cam.eye, cam.look);
    party.update(dt);
  };
};

/** 1.6초 차지 → 세 직업 차례로 발사 → 쉼, 2.6초마다 되풀이. 성직자는 정리 중(현관 옆 빗자루질). */
const chargeScene: SceneSetup = ({ stage, world, rig }) => {
  const party = partyAt(stage, SPOTS.n, ['priest']);
  const view = fieldView(stage, world);
  let t = 0;
  const fired = new Set<string>();
  return (dt) => {
    t += dt;
    const c = t % 2.6;
    if (c < dt) fired.clear();
    const charge = c < 1.6 ? c / 1.6 : 0;
    party.setCharge(charge, CLASS_ORDER);
    CLASS_ORDER.forEach((cls, i) => {
      if (c >= 1.6 + i * 0.12 && !fired.has(cls)) { fired.add(cls); party.fire(cls); }
    });
    rig.setYard(SPOTS.n.x, SPOTS.n.y, 0, charge);     // 차지하는 동안 확대된다
    view.update(rig.focusX, rig.focusY, dt);
    party.update(dt);
  };
};

const FX_STATS: PartyStats = {
  active: ['sword', 'archer', 'mage'], main: 'sword', chargeTime: 1.5, sway: 0, flightSpeed: 40, goldMult: 1, autoFire: false,
  sword: { power: 40, halfWidth: 3, keep: 0 },
  archer: { power: 9, halfWidth: 0.5, pierceKeep: 0.5 },
  mage: { power: 40, halfWidth: 0.5, radius: 4, cost: 6 },
  priest: { power: 0, halfWidth: 3 },
  union: { power: 1, cooldownMult: 1 },
    house: { hp: 1, fence: 0, spikes: 0, rest: 1, tidy: 1, tower: 1 },
};

/**
 * 실제 RunSim: spot에서 그 방위로 발사. 몬스터는 seed의 발사선 몬스터(corridorMonsters)이고 MonsterView도
 * 같은 seed의 들판을 보여 주므로, 쏘기 전에 보이던 무리가 그대로 맞는다. period초마다 새 판.
 */
function fxScene(seed: number, spot: Spot, period: number): SceneSetup {
  return ({ stage, world, rig }) => {
    const party = partyAt(stage, spot);
    const view = new MonsterView(stage, GAME_DATA, world);
    const effects = new Effects(stage, rig, world, view);
    effects.setSwordHalfWidth(FX_STATS.sword.halfWidth);
    const progress = newProgress();
    const launch = { ox: spot.x, oy: spot.y, bearing: spot.bearing, chargeRatio: 1, pitch: 0 };
    let sim: RunSim;
    let elapsed = 0;
    const restart = () => {
      elapsed = 0;
      world.clearWardBreaks();
      view.setField(seed, progress.landmarksDone);
      const monsters = corridorMonsters(seed, spot.x, spot.y, spot.bearing, GAME_DATA, progress);
      sim = new RunSim(GAME_DATA, FX_STATS, monsters, launch);
      view.setRun(monsters);
    };
    restart();
    const tick = 1 / BALANCE.simHz;
    let acc = 0;
    return (dt) => {
      elapsed += dt;
      if (elapsed > period) restart();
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
      let lead: Projectile | undefined;
      for (const p of sim.projectiles) if (p.alive && (!lead || p.d > lead.d)) lead = p;
      const w = toWorld(sim.leadDistance(), lead ? lead.x : 0, spot.x, spot.y, spot.bearing);
      rig.follow(w.wx, w.wy, spot.bearing, dt);
      view.update(rig.focusX, rig.focusY, dt);
      effects.update(dt);
      party.update(dt);
    };
  };
}

/**
 * 구간 배경 위 이펙트 확인: 집에서 정북 거리 at에 몬스터를 세우고, 가짜 기술 셋을 그 앞에 띄운 채
 * 0.6초마다 맞음·처치·폭발 이벤트를 흘린다(시뮬레이션 없이 이펙트만). 발사 좌표계는 집 원점·정북.
 */
function fxZone(at: number, type: string): SceneSetup {
  return ({ stage, world, rig }) => {
    const view = new MonsterView(stage, GAME_DATA, world);
    const effects = new Effects(stage, rig, world, view);
    const spots: [number, number][] = [[14, -3], [16, 2.5], [19, 0], [22, -1.5], [24, 3.5]];
    let monsters: Monster[] = [];
    const reset = () => {
      monsters = spots.map(([d, x], i) => ({ ...makeMonster(i, type, at + d, x), hp: 10, maxHp: 10 }));
      view.setRun(monsters);
    };
    reset();
    const proj = (id: number, cls: 'sword' | 'archer' | 'mage', d: number, x: number): Projectile => ({
      id, cls, d: at + d, x, ox: 0, oy: 0, bearing: 0, power: 1, skipUntilD: 0, alive: true, blast: 0,
      h0: 1.2, slope: 0, endD: 0, endReason: null,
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
      view.update(rig.focusX, rig.focusY, dt);
      effects.update(dt);
    };
  };
}

/** 습격의 떼: index번째 습격을 seconds초 흘린 뒤 이어서. 쏘지 않는 파티. shot이면 첫 프레임에 폭발을 하나 낸다. */
function hordeScene(index: number, seconds: number, shot = false): SceneSetup {
  return ({ stage, world, rig }) => {
    const p = newProgress();
    Object.assign(p.levels, { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 });
    const stats = computeStats(p, GAME_DATA);
    const idle = { ...stats, active: [] };
    const sim = new RaidSim(GAME_DATA, index, 11);
    const horde = new HordeView(stage);
    world.setRaidTerrain(sim.terrain);
    horde.start(sim.monsters);
    const spot: Spot = { x: 0, y: 0, bearing: sim.bearing };
    spot.x = Math.sin(sim.bearing) * 11.5; spot.y = Math.cos(sim.bearing) * 11.5;
    const party = partyAt(stage, spot);
    party.setPosts(new Map(ALL.map((c) => [c, { ...sim.positionOf(c), facing: sim.facingOf(c) }])), sim.bearing);
    for (let i = 0; i < seconds * 60; i++) sim.step(idle, 1 / 60);
    let t = 0;
    let hit = !shot;
    return (dt) => {
      const c = BALANCE.raid.camera, fx = Math.sin(spot.bearing), fy = Math.cos(spot.bearing);
      rig.setStatic(new THREE.Vector3(-fx * c.eye, c.up, fy * c.eye), new THREE.Vector3(fx * c.look, 0, -fy * c.look), spot.x, spot.y, true);
      rig.snap();
      if (!hit && (t += dt) > 0) {
        hit = true;
        const target = sim.monsters.reduce((a, b) => Math.abs(b.d - 55) < Math.abs(a.d - 55) ? b : a);
        const x = target.wx, y = target.wy;
        horde.exploded(x, y, 14);
        for (const m of sim.monsters) if (m.alive && Math.hypot(m.wx - x, m.wy - y) < 14) { m.alive = false; horde.killed(m.id); }
      }
      horde.update(Math.min(dt, shot && t < 0.5 ? 0.06 : 0.033));
      t += 0.06;
      party.update(dt);
    };
  };
}

/** 합동기 신수: 튀어나온 지 seconds초의 순간에 멈춰 게임과 같은 카메라로 본다. */
function beastScene(seconds: number, members: ClassId[], open = members): SceneSetup {
  return ({ stage, world, rig }) => {
    const effects = new Effects(stage, rig, world);
    effects.setBeasts(open);
    const p: Projectile = {
      id: 1, cls: 'union', d: 60, x: 0, ox: 0, oy: 0, bearing: 0, power: 1, skipUntilD: 0, alive: true, blast: 0,
      h0: 1.2, slope: 0, endD: 0, endReason: null, union: findUnion(members, GAME_DATA) ?? undefined,
    };
    const eye = new THREE.Vector3(), look = new THREE.Vector3();
    return (dt) => {
      // 느린 그래픽에서도 첫 프레임에 그 순간까지 간다
      let step = 0;
      for (let i = 0; i < 160; i++) {
        effects.sync([p]);
        const left = seconds - (effects.beastAge()?.seconds ?? Infinity);
        step = Math.min(dt, Math.max(0, left), 1 / 30);
        if (step < 1e-4) break;
        p.d += 40 * step;
        effects.update(step);
      }
      const c = beastCamera(seconds, open, members.length === 4, stage.camera.aspect);
      eye.set(c.right, c.up, -c.ahead);
      look.set(0, c.lookY, -c.look);
      rig.setStatic(eye, look, 0, p.d, false, c);
      rig.snap();
    };
  };
}

/** 기술 모양만: 처치 없이 cls의 기술이 앞으로 날아가는 것을 추적 카메라로 본다. */
function skillScene(cls: Projectile['cls'], at: number, members: ClassId[] = [], archerWidth = 0.5): SceneSetup {
  return ({ stage, world, rig }) => {
    const effects = new Effects(stage, rig, world);
    effects.setBreakWidths(archerWidth, 0.5);
    effects.setBeasts(members);
    const p: Projectile = {
      id: 1, cls, d: at, x: 0, ox: 0, oy: 0, bearing: 0, power: 1, skipUntilD: 0, alive: true, blast: 0,
      h0: 1.2, slope: 0, endD: 0, endReason: null, union: findUnion(members, GAME_DATA) ?? undefined,
    };
    return (dt) => {
      p.d += 40 * dt;
      effects.sync([p]);
      effects.skipBeasts();
      rig.drama = members.length > 0 ? 1 : 0;
      rig.follow(0, p.d, 0, dt);
      effects.update(dt);
    };
  };
}

/** 파이어볼 폭발을 가까이에서: 터지고 at초 지난 순간에 멈춘다. */
function boomScene(at: number): SceneSetup {
  return ({ stage, world, rig }) => {
    const effects = new Effects(stage, rig, world);
    const p: Projectile = {
      id: 1, cls: 'mage', d: 300, x: 0, ox: 0, oy: 0, bearing: 0, power: 1, skipUntilD: 0, alive: true, blast: 5,
      h0: 1.2, slope: 0, endD: 0, endReason: null,
    };
    let t = 0, fired = false;
    return () => {
      rig.follow(0, 292, 0, 1 / 30);
      if (fired && t >= at) return;            // 그 순간을 붙든다
      if (!fired) { fired = true; effects.onEvent({ type: 'explode', projId: 1, d: 300, x: 0, radius: 5 }, [p]); }
      t += 1 / 30;
      effects.update(1 / 30);
    };
  };
}

const SCENES: Record<string, SceneSetup> = {
  ...Object.fromEntries([0, 1, 2, 3].map((i) => [`fx-beast-solo-${i}`, beastScene((i + 0.6) * SOLO_SECONDS, ALL)])),
  ...Object.fromEntries([0.4, 0.9, 1.1, 1.25].map((s) => [`fx-beasts-${Math.round(s * 100)}`, beastScene(4 * SOLO_SECONDS + s, ALL)])),
  // 움직임 확인용 연속 장면: 신수 하나가 홀로 나오는 동안 네 순간, 다 같이 달리는 동안 여섯 순간
  ...Object.fromEntries([0, 1, 2, 3].flatMap((i) => [0, 1, 2, 3].map((k) => [`fx-beast-move-${i}-${k}`, beastScene((i + 0.2 + 0.12 * k) * SOLO_SECONDS, ALL)]))),
  ...Object.fromEntries([0, 1, 2, 3, 4, 5].map((k) => [`fx-beasts-move-${k}`, beastScene(4 * SOLO_SECONDS + 0.08 + 0.1 * k, ALL)])),
  'horde-0': hordeScene(0, 14),
  'horde-3': hordeScene(3, 17),
  'horde-far': hordeScene(3, 4),
  'horde-hit': hordeScene(3, 16, true),
  'fx-beast-pair': beastScene(0.7, ['sword', 'archer'], ['archer']),
  'fx-union': skillScene('union', 300, ['sword', 'archer', 'mage', 'priest']),
  ...Object.fromEntries(GAME_DATA.unions.map((u) => [`fx-u-${u.id}`, skillScene('union', 300, u.members)])),
  'fx-union2': skillScene('union', 300, ['archer', 'priest']),
  'fx-union3': skillScene('union', 300, ['sword', 'mage', 'priest']),
  'fx-archer': skillScene('archer', 300),
  'fx-archer-mid': skillScene('archer', 300, [], 1.5),
  'fx-archer-thick': skillScene('archer', 300, [], 3),
  'fx-sword': skillScene('sword', 300),
  'fx-mage': skillScene('mage', 300),
  'fx-boom1': boomScene(0.1),
  'fx-boom2': boomScene(0.3),
  'fx-priest': skillScene('priest', 300),
  yard: yardScene(SPOTS.n, 0),
  'yard-e': yardScene(SPOTS.e, 0),
  'yard-s': yardScene(SPOTS.s, 0),
  'yard-w': yardScene(SPOTS.w, 0),
  'yard-house': yardScene({ x: 3, y: 12.5, bearing: 200 * DEG }, 0),      // 집 정면
  zoom0: yardScene(SPOTS.n, 0),
  zoom50: yardScene(SPOTS.n, 0.5),
  zoom100: yardScene(SPOTS.n, 1),
  vista: followScene(1200, 0),
  meadow: followScene(600, 0),
  forest: followScene(2500, 0),
  waste: followScene(5500, 0),
  castle: followScene(9600, 0),
  shore: spotScene({ b: 106, r: 10120, back: 210, h: 34, side: 0, look: 4 }),
  rift: spotScene({ b: 106, r: 9630, back: 46, h: 9, side: 24, look: 12 }),
  'east-forest': followScene(2500, 90),
  'south-waste': followScene(5500, 180),
  kingdom: followScene(4150, 180),
  'wake-dragon': wonderScene('dragon', 1300, 0.6),
  'wake-bones': wonderScene('bones', 900, 0.45),
  'wonder-tree': wonderScene('tree', 1500),
  'tree-gift': treeGift,
  'wonder-tree-far': wonderScene('tree', 0),
  'wonder-dwarf': wonderScene('dwarf', 800),
  'wonder-dwarf-far': wonderScene('dwarf', 0),
  camp: campScene(false), 'camp-lit': campScene(true), 'camp-gone': campScene(false, true),
  'wonder-dragon': wonderScene('dragon', 1300),
  'wonder-dragon-far': wonderScene('dragon', 0),
  'wonder-bones': wonderScene('bones', 900),
  'wonder-bones-far': wonderScene('bones', 0),
  bees: beeScene('yard'),
  'bees-close': beeScene('close'),
  'bee-tease': beeScene('tease'),
  'bee-knock': beeScene('knock'),
  'bee-knock-yard': beeScene('far-knock'),
  'dragon-front': dragonPoses(.5),
  'dragon-side': dragonPoses(1.5),
  'dragon-back': dragonPoses(2.7),
  'dragon-face': dragonPoses(.75, true),
  'dragon-sleep': dragonSleeps(0),
  'dragon-sleep-side': dragonSleeps(1.57),
  'dragon-sleep-top': dragonSleeps(-1.2, 40),
  'west-meadow': followScene(640, 270),
  sanctuary: sanctuaryScene,
  ward: followScene(1465, 0, wardEffects()),
  actors: actorsScene,
  style: styleScene,
  mobs: mobsScene(['skeleton', 'wolf', 'spider', 'demon', 'knight'], 1.9, 6.5),
  bosses: mobsScene(['golem', 'miniboss', 'demonLord', 'gatekeeper'], 5, 15),
  'face-sword': faceScene('sword', 0x8fb8ff),
  'face-archer': faceScene('archer', 0x8fe08a),
  'face-mage': faceScene('mage', 0xff9a5a),
  'face-priest': faceScene('priest', 0xffe17a),
  'face-miner': minerFace,
  ...Object.fromEntries(CLASS_ORDER.map((c) => [`hold-${c}`, holdScene(c)])),
  charge: chargeScene,
  poses0: posesScene(0.02, false),
  poses50: posesScene(0.5, false),
  poses100: posesScene(1, false),
  'poses-side0': posesScene(0, true),
  'poses-side50': posesScene(0.5, true),
  'poses-side100': posesScene(1, true),
  'poses-rest': restScene,
  'poses-attack': posesScene(1, true, 0.18),
  ...Object.fromEntries([0, 12, 20, 45].map((c) => [`poses-back${c}`, posesScene(1, false, c / 100)])),
  ...Object.fromEntries([5, 12, 20, 28, 36, 45, 55, 70].map((c) => [`poses-hit${c}`, posesScene(1, true, c / 100)])),
  'poses-profile0': posesScene(0, true, -1, true),
  'poses-profile100': posesScene(1, true, -1, true),
  field: yardScene(SPOTS.e, 0.4, EAST_SEED),
  fx: fxScene(FIELD_SEED, SPOTS.n, 6),
  'fx-e': fxScene(EAST_SEED, SPOTS.e, 5),
  fxforest: fxZone(2500, 'spider'),
  fxwaste: fxZone(5500, 'skeleton'),
  fxcastle: fxZone(9500, 'demon'),
};

/** localStorage가 막힌 환경(사생활 보호 모드 등)에서도 시작은 된다: 그때는 이번 세션 동안만 기억한다. */
function storage(): KV {
  try {
    const ls = window.localStorage;
    const probe = '__lazyhero_probe';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch {
    return temporaryStorage();
  }
}

async function startGame(params: URLSearchParams): Promise<void> {
  const titlePreview = document.documentElement.hasAttribute('data-title-preview');
  const show = params.get('show') === 'union';
  const raidPreview = params.get('show') === 'raid';
  const openingPreview = params.get('show') === 'opening';
  const debug = raidPreview || openingPreview ? [] : params.getAll('debug');
  const floodTest = !show && debug.includes('flood');
  const map = params.get('map');
  if (floodTest && !FLOOD_MAPS.some(id => id === map)) {
    const { showFloodMaps } = await import('./ui/flood-maps');
    showFloodMaps(document.getElementById('ui')!, GAME_DATA, floodSetup(params.get('count')).count);
    return;
  }
  const { Game } = await import('./game');
  const { playUnionShow, showStorage } = await import('./union-show');
  const touch = params.get('touch') === '1' || window.matchMedia?.('(pointer: coarse)').matches === true;
  const dev = (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV === true;
  const goldTest = !show && debug.includes('gold');
  const fullTest = !show && debug.includes('full');
  const flood = floodTest ? floodSetup(params.get('count'), map) : undefined;
  // 두 습격 디버그 주소 모두 기본은 배치부터. 즉시 전투는 명시적인 place=0만 허용한다.
  const place = params.get('place');
  const floodPlace = place === '0' ? 0 : Math.min(5, Math.max(1, Math.floor(Number(place) || 1)));
  const sandbox = goldTest || fullTest || !!flood;
  const source = openingPreview ? temporaryStorage() : show || raidPreview ? showStorage() : storage();
  const kv = flood ? temporaryStorage() : sandbox || titlePreview ? temporaryStorage(source) : source;
  if (params.get('shot') !== '1') void preloadCat().catch(() => {});  // 리허설에서 다시 시도한다
  // 저장된 외장은 첫 렌더링 전에 준비한다. 기본 집은 선택창에서 필요할 때만 추가 모델을 받는다.
  const [assets] = await Promise.all([
    preloadAssets(), preloadProps(), loadOptions(kv).houseSkin !== 'original' ? preloadHomes() : undefined,
  ]);
  // 몬스터 모델까지 기다린다(너무 늦으면 도형으로 시작한다). 도중에 들어오면 멈칫하고 모습도 섞인다
  await Promise.race([assets.background, new Promise((r) => setTimeout(r, MONSTER_WAIT_MS))]);
  const game = new Game(
    document.getElementById('game') as HTMLCanvasElement, document.getElementById('ui')!, kv,
    { touch, raidPreview, openingPreview, fullTest, flood,
      onAchievements: titlePreview || show || raidPreview || openingPreview || debug.length || params.has('shot') ? undefined
        : ids => window.dispatchEvent(new CustomEvent('lazyhero:achievements', { detail: ids })),
      floodPlace, floodMax: floodTest && params.get('max') === '1', shot: params.get('shot') === '1',
      trip: titlePreview || params.get('trip') === '1',
      title: !show && !raidPreview && !openingPreview && !sandbox && (titlePreview || params.get('shot') !== '1' || params.get('title') === '1') },
  );
  if (dev || flood || debug.includes('1')) window.__game = game;
  if (sandbox) document.title = '[DEV · Unsaved] ' + document.title;
  if (goldTest) game.debugGold(100_000_000_000_000);
  await game.rehearse();
  const startButton = titlePreview && document.querySelector<HTMLButtonElement>('#start');
  if (startButton) {
    if (params.get('shot') !== '1') {
      startButton.disabled = false;
      startButton.textContent = 'PRESS ANY KEY';
      await new Promise<void>(resolve => {
        const start = (e: Event) => {
          if (e instanceof KeyboardEvent && (e.repeat || e.ctrlKey || e.altKey || e.metaKey)) return;
          e.preventDefault();
          window.removeEventListener('keydown', start);
          startButton.removeEventListener('click', start);
          resolve();
        };
        window.addEventListener('keydown', start);
        startButton.addEventListener('click', start);
      });
    }
    startButton.remove();
  }
  game.start();
  if (show) playUnionShow(game);
}

async function start(): Promise<void> {
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const params = new URLSearchParams(location.search);
  // 전용 주소는 기존 임시 습격을 사용한다. 본편 저장이나 다른 시연 모드로 넘어가지 않는다.
  if (document.documentElement.hasAttribute('data-raid-preview')) {
    const raid = new URLSearchParams({ debug: 'flood' });
    for (const key of ['place', 'map', 'count', 'touch', 'shot', 'max']) {
      if (params.has(key)) raid.set(key, params.get(key)!);
    }
    await startGame(raid);
    return;
  }
  const name = params.get('scene');
  if (name === null) { await startGame(params); return; }
  if (name === 'hud' || name === 'hud-run') {
    const { mountHudDemo } = await import('./ui/hud-demo');
    mountHudDemo(document.getElementById('ui')!, { touch: params.get('touch') === '1', phase: name === 'hud-run' ? 'run' : 'yard' });
    return;
  }
  if (name === 'tree') {
    const { mountTreeDemo } = await import('./ui/tree-demo');
    mountTreeDemo();
    let n = 0;
    const ready = () => { if (++n >= 3) window.__sceneReady = true; else requestAnimationFrame(ready); };
    requestAnimationFrame(ready);
    return;
  }
  const shot = params.get('shot') === '1';
  const setup = SCENES[name];
  if (!setup) throw new Error(`알 수 없는 장면: ${name}`);
  // 개발 장면은 몬스터 glb까지 기다려 스크린샷이 늘 같게 한다(게임 시작은 기다리지 않는다)
  const [assets] = await Promise.all([preloadAssets(), preloadProps()]);
  await assets.background;

  const stage = new Stage(canvas);
  const world = new World(stage, GAME_DATA);
  world.setLandmarks([]);
  const rig = new CameraRig(stage, GAME_DATA.balance.camera);
  const tick = setup({ stage, world, rig });
  const step = (dt: number) => {
    tick(dt);
    rig.update(dt);
    world.update(rig.focusX, rig.focusY, rig.lane);
  };
  step(1 / 60);
  rig.snap();                      // 첫 프레임부터 자리 잡은 상태로

  let last = performance.now();
  let frames = 0;
  const frame = (now: number) => {
    const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));   // 느린 소프트웨어 렌더링에서도 거의 실시간으로(첫 프레임 시각이 last보다 이를 수 있어 0 아래는 자른다)
    last = now;
    step(dt);
    stage.render();
    if (++frames === 3) window.__sceneReady = true;
    if (!(shot && window.__shotFreeze)) requestAnimationFrame(frame);     // 스크린샷 도구가 찍기 직전에 멈춘다
  };
  requestAnimationFrame(frame);
}

// 비동기 오류도 페이지 오류로 드러나게 다시 던진다
start().catch((err: unknown) => { setTimeout(() => { throw err; }); });
