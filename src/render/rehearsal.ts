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
import type { PreloadPrograms } from './preload-programs';
import { waitForPrograms, WarmupScope } from './warmup';
import { reveal } from './reveal';
import type { Stage } from './scene';
import { SpiritFusion } from './spirit-fusion';
import type { World } from './world';

/** 컷씬 전용 모형을 빌리고, 성공한 경우에만 엔딩의 방을 남긴다. */
export async function rehearse(stage: Stage, world: World, party: Party, data: GameData, shot: ProjVisual,
    singles: readonly ProjVisual[], tones: readonly number[], others: readonly T.Scene[],
    cache: PreloadPrograms, deadline: number): Promise<LordScene | undefined> {
  const scope = new WarmupScope(), { renderer } = stage;
  const dawn = world.dawn, veilDown = world.veilDown, human = world.humanCollapse, cover = stage.cover;
  let saved = false;
  try {
    scope.defer(() => {
      stage.cover = cover;
      world.dawn = dawn; world.veilDown = veilDown; world.setHumanCollapse(human);
    });
    const extras = new T.Group(), solos = new T.Group();
    scope.defer(() => {
      extras.removeFromParent(); solos.removeFromParent();
      cache.releaseTemporary(extras, solos);
    });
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
    if (performance.now() >= deadline) return;
    const lord = new LordScene([], shot, true);
    scope.defer(() => { if (!saved) lord.dispose(); });
    const denied = scope.own(new LordScene([], undefined, false));
    if (performance.now() >= deadline) return;
    scope.own(new CastleScene(stage, world, data.zones.demonLordAt, shot, 0));
    for (const kind of ['break', 'weak', 'guardians'] as const) {
      scope.own(new SiegeScene(stage, world, -data.zones.humanCastleAt, shot, 0, kind, [0, 1, 2, 3], 1, tones));
    }
    if (performance.now() >= deadline) return;
    const home = scope.own(new Homecoming(stage, party)), lens = scope.own(new EndingLens(stage, undefined, cache));
    const all = (visit: (scene: T.Scene) => void) => {
      lord.prepare(visit);
      const flights = [solos, ...singles.map(v => v.group)], homes = flights.map(o => o.parent);
      try {
        denied.scene.add(...flights);
        denied.prepare(visit);
      } finally {
        flights.forEach((o, i) => { const parent = homes[i]; if (parent) parent.add(o); else o.removeFromParent(); });
      }
      visit(stage.scene); visit(home.scene); others.forEach(visit);
    };

    // 성공 후에도 남는 방과 해금 장면은 원본 재질이 프로그램을 유지한다.
    all(scene => {
      if (performance.now() < deadline) stage.prepare(scene, stage.camera, scene === lord.scene || others.includes(scene) ? undefined : cache);
    });
    if (performance.now() >= deadline) return;
    stage.preparePasses();
    if (!await waitForPrograms(renderer.info.programs ?? [], deadline)) return;
    all(scene => {
      if (performance.now() >= deadline) return;
      const back = reveal(scene);
      try { stage.sketch(scene); } finally { back(); }
    });
    if (performance.now() >= deadline) return;
    lens.at(ENDING.clash, new T.Vector3()); lens.draw(renderer);
    if (performance.now() >= deadline) return;
    saved = true;
    return lord;
  } finally { scope.close(); }
}
