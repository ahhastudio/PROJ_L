// 로딩하는 동안 한 번, 컷씬과 효과를 보이지 않는 작은 그림판에 미리 그려 본다.
// 셰이더는 처음 쓰이는 순간 만들어져 화면을 붙잡으므로, 놀이가 시작된 뒤에는 하나도 새로 만들지 않게 한다.
// 새 장면을 만들면 여기(또는 그 효과를 가진 묶음의 prepare)에 더하고 tools/shader-check.mjs로 확인한다.
import * as T from 'three';
import { ENDING } from '../ending-cinema';
import { CLASS_ORDER, type GameData } from '../sim/types';
import type { Party } from './actors';
import { BeastPack } from './beasts';
import { makeBreath, makeEmbers, makeFlames, makeScorch, makeSmoke } from './ending/blaze';
import { CastleScene } from './ending/castle-scene';
import { EndingLens } from './ending/ending-lens';
import { LordScene } from './ending/lord-scene';
import { SiegeScene } from './ending/siege-scene';
import { Homecoming } from './homecoming';
import { bindEnergy, MAKERS, setGrowth, type ProjVisual } from './skill-visuals';
import { SweepDust } from './repairs';
import { reveal } from './reveal';
import type { Stage } from './scene';
import { SpiritFusion } from './spirit-fusion';
import type { World } from './world';

/** 셰이더가 다 만들어지기를 기다리는 한도(ms). 넘으면 그대로 시작한다. */
const PATIENCE_MS = 20_000;

type Materials = T.Material | T.Material[];

/** 컷씬이 끝나 재질을 버려도 셰이더는 남긴다: 다음에 같은 장면이 다시 만들지 않게. */
function hold(root: T.Object3D): void {
  root.traverse(o => {
    const m = (o as T.Mesh).material as Materials | undefined;
    for (const one of Array.isArray(m) ? m : m ? [m] : []) one.dispose = () => {};
  });
}

/** 컷씬에서만 나오는 것을 모두 만들어 한 번씩 그려 본다. 끝나면 빌린 것은 제자리로 돌아가고, 짓는 데 오래 걸리는 엔딩의 방만 돌려준다. */
export async function rehearse(stage: Stage, world: World, party: Party, data: GameData, shot: ProjVisual, singles: readonly ProjVisual[], tones: readonly number[], others: readonly T.Scene[]): Promise<LordScene> {
  const { renderer } = stage, extras = new T.Group(), solos = new T.Group(), dawn = world.dawn, veilDown = world.veilDown, human = world.humanCollapse;
  // 직업마다 신수가 깃든 혼자 쏘는 공격과, 기운을 두른 신수들
  for (const cls of CLASS_ORDER) {
    const v = MAKERS[cls]();
    bindEnergy(v); setGrowth(v, { reach: 1, force: 1, stage: 2, spirit: 0 });
    v.light ??= new T.Mesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending }));
    v.fusion = new SpiritFusion(cls, v);
    solos.add(v.group);
  }
  extras.add(new BeastPack(true).prepareRush().group, makeBreath(false), makeBreath(true), makeFlames(1), makeSmoke(1), makeEmbers(1), makeScorch(), new SweepDust());
  stage.origin.add(extras, solos);
  const lord = new LordScene([], shot, true), denied = new LordScene([], undefined, false);
  const castles = [
    new CastleScene(stage, world, data.zones.demonLordAt, shot, 0),
    ...(['break', 'weak', 'guardians'] as const).map(kind => new SiegeScene(stage, world, -data.zones.humanCastleAt, shot, 0, kind, [0, 1, 2, 3], 1, tones)),
  ];
  const home = new Homecoming(stage, party), lens = new EndingLens(stage);
  const scenes = [stage.scene, home.scene, ...others];
  const all = (visit: (scene: T.Scene) => void) => {
    lord.prepare(visit);
    // 결계에 막히는 것은 혼자 쏜 공격일 때도 있다
    const flights = [solos, ...singles.map(v => v.group)], homes = flights.map(o => o.parent!);
    denied.scene.add(...flights); denied.prepare(visit); flights.forEach((o, i) => homes[i].add(o));
    scenes.forEach(visit);
  };

  // 먼저 모두 만들기 시작하게 하고(그래픽 드라이버가 나란히 만든다), 다 되면 한 번씩 그려 그림과 형상까지 올린다
  all(scene => stage.prepare(scene));
  stage.preparePasses();
  await ready(renderer);
  all(scene => { const back = reveal(scene); stage.sketch(scene); back(); });
  lens.at(ENDING.clash, new T.Vector3()); lens.draw(renderer);

  for (const s of [lord.scene, denied.scene, ...scenes, lens.scene]) hold(s);
  home.dispose(); lens.dispose();
  for (const c of castles.reverse()) c.dispose();
  denied.dispose();
  extras.removeFromParent(); solos.removeFromParent();
  world.dawn = dawn; world.veilDown = veilDown; world.setHumanCollapse(human);
  return lord;
}

async function ready(gl: T.WebGLRenderer): Promise<void> {
  const until = performance.now() + PATIENCE_MS;
  const waiting = () => gl.info.programs!.some(p => !(p as unknown as { isReady(): boolean }).isReady());
  while (waiting() && performance.now() < until) await new Promise(r => setTimeout(r, 16));
  // 처음 쓸 때 묻는 변수 목록까지 미리 받아 둔다
  for (const p of gl.info.programs!) { p.getUniforms(); p.getAttributes(); }
}
