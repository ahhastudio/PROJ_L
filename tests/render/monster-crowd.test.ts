import * as THREE from 'three';
import { expect, it } from 'vitest';
import { GAME_DATA } from '../../src/sim/data';
import type { Visitor } from '../../src/sim/yard-visitors';
import type { Monster, Projectile } from '../../src/sim/types';
import { createActor } from '../../src/render/assets';
import { MarchRoads, trodden } from '../../src/render/march-roads';
import { MonsterView } from '../../src/render/monster-view';
import { monsterBuild, STANDARD_BUILD } from '../../src/render/monster-build';
import { Population } from '../../src/sim/population';
import { Stage } from '../../src/render/scene';

function monster(id: number, wy: number): Monster {
  return {
    id, key: 'crowd' + id, type: 'goblin', wx: 0, wy, d: wy, x: 0, hp: 1, maxHp: 1, gold: 1,
    height: 1.3, radius: .5, burned: false, alive: true, demonic: false, blocksRoad: false,
  };
}

function stageForTest(): Stage {
  const camera = new THREE.PerspectiveCamera(60, 1, .1, 1000);
  camera.position.y = 1;
  return { camera, origin: new THREE.Group(), place: Stage.prototype.place } as Stage;
}

function actorIndices(): number {
  let count = 0;
  createActor('goblin').object.traverseVisible(o => {
    if (o instanceof THREE.Mesh && o.material.side !== THREE.BackSide) {
      count += (o.geometry.index ?? o.geometry.attributes.position).count;
    }
  });
  return count;
}

it('원거리 무리는 표시할 수에 맞춰 늘어나며 카메라만 돌려도 같은 모델을 쓴다', () => {
  const stage = stageForTest();
  const view = new MonsterView(stage, GAME_DATA, undefined, 0);
  view.setRun([...Array.from({ length: 300 }, (_, i) => monster(i, 30 + i * .2)), monster(300, -15)]);
  view.update(0, 0, .01);
  const mesh = stage.origin.getObjectByName('field-goblin') as THREE.InstancedMesh;
  expect(mesh.geometry.index?.count).toBe(actorIndices());
  expect(mesh.count).toBe(300);
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(0, matrix);
  expect(matrix.elements[14]).toBe(-30);
  stage.camera.rotation.y = Math.PI;
  view.update(0, 0, .01);
  expect(mesh.count).toBe(1);
  mesh.getMatrixAt(0, matrix);
  expect(matrix.elements[14]).toBe(15);
  view.setHidden(true);
  view.update(0, 0, .01);
  expect(mesh.visible).toBe(false);
});

it('초점이 멀리 이동하면 화면 원점을 옮겨도 보이는 무리만 남긴다', () => {
  const stage = stageForTest();
  const view = new MonsterView(stage, GAME_DATA, undefined, 0);
  view.setRun([monster(0, 2020), monster(1, 1980)]);
  view.update(0, 2000, .01);
  const mesh = stage.origin.getObjectByName('field-goblin') as THREE.InstancedMesh;
  expect(mesh.count).toBe(1);
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(0, matrix);
  expect(matrix.elements[14]).toBe(-2020);
});

it('마당이 커지면 기존 배우를 재등록하지 않고 새 손님도 그린다', () => {
  const stage = stageForTest();
  const view = new MonsterView(stage, GAME_DATA, undefined, 0);
  const guest = (id: number): Visitor => ({
    monster: { ...monster(id, 20 + id), visitor: true }, pose: 'wait',
    phase: 0, yaw: 0, speed: 0, hop: 0, alertTime: 0, pitch: 0, roll: 0, tumble: 0, squash: 0, run: null, runAt: 0, kick: 0,
  });
  const guests = [guest(0)];
  view.setVisitors(guests);
  view.update(0, 0, .1);
  const mesh = stage.origin.getObjectByName('field-goblin') as THREE.InstancedMesh;
  expect(mesh.count).toBe(1);
  guests.push(guest(1), guest(2));
  view.update(0, 0, .1);
  expect(mesh.count).toBe(3);
  view.setVisitors([]);
  view.update(0, 0, .1);
  expect(mesh.visible).toBe(false);
});

it('웅크리고 기운 몸은 프레임마다 다시 펴서 겹쳐 눌리거나 돌아가지 않는다', () => {
  const stage = stageForTest(), view = new MonsterView(stage, GAME_DATA);
  const guest: Visitor = {
    monster: { ...monster(0, 20), type: 'spider', visitor: true }, pose: 'taunt',
    phase: 0, yaw: 0, speed: 0, hop: 0, alertTime: 0, pitch: .3, roll: .2, tumble: 0, squash: .2, run: 'scuttle', runAt: 0, kick: 0,
  };
  view.setVisitors([guest]);
  view.update(0, 0, .02);
  const body = stage.origin.children.find(o => o instanceof THREE.Group && o.visible)!, turn = body.quaternion.clone();
  for (let i = 0; i < 60; i++) view.update(0, 0, .02);
  const build = monsterBuild(guest.monster);
  expect(body.scale.y).toBeCloseTo(.8 * build.y);
  expect(body.scale.x).toBeCloseTo(1.1 * build.x);
  expect(body.quaternion.angleTo(turn)).toBeLessThan(1e-3);
  guest.squash = guest.pitch = guest.roll = 0;
  view.update(0, 0, .02); view.update(0, 0, .02);
  expect(body.scale.y).toBe(build.y);
  expect(body.scale.x).toBe(build.x);
});

it('각성 판정은 카메라 안의 배우와 무리를 함께 읽고 화면 밖과 숨겨진 적은 뺀다', () => {
  const stage = stageForTest();
  const view = new MonsterView(stage, GAME_DATA, undefined, 1);
  const front = monster(0, 2010), crowd = monster(1, 2100), behind = monster(2, 1990);
  const side = { ...monster(3, 2020), wx: 32 };
  view.setRun([front, crowd, behind, side]);
  view.update(0, 2000, .01);
  expect(view.screenTargets()).toEqual([front, crowd]);
  stage.camera.rotation.y = Math.PI;
  view.update(0, 2000, .01);
  expect(view.screenTargets()).toEqual([behind]);
  view.setHidden(true);
  expect(view.screenTargets()).toEqual([]);
});

it('기술이 스치면 묶어 그리는 무리도 들썩였다가 제자리로 돌아온다', () => {
  const stage = stageForTest();
  const view = new MonsterView(stage, GAME_DATA, undefined, 0);
  view.setRun([{ ...monster(0, 80), wx: 4 }]);
  view.update(0, 0, .01);
  const mesh = stage.origin.getObjectByName('field-goblin') as THREE.InstancedMesh, matrix = new THREE.Matrix4();
  mesh.getMatrixAt(0, matrix);
  const still = matrix.clone();
  const shot = { id: 3, cls: 'sword', ox: 0, oy: 0, bearing: 0, d: 70, x: 0, alive: true } as Projectile;
  view.followShots([shot]);
  view.update(0, 0, .05);
  shot.d = 90;
  view.update(0, 0, .1);
  mesh.getMatrixAt(0, matrix);
  const middle = new THREE.Vector3(0, .65, 0).applyMatrix4(matrix);
  // 기술이 가던 쪽(북쪽, -z)으로 밀리고 바깥으로는 조금만 벌어진다
  expect(middle.z).toBeLessThan(-80.1);
  expect(middle.x).toBeGreaterThan(4.02);
  expect(middle.y).toBeGreaterThan(.8);
  view.followShots([]);
  for (let i = 0; i < 40; i++) view.update(0, 0, .05);
  mesh.getMatrixAt(0, matrix);
  expect(matrix.elements[12]).toBeCloseTo(still.elements[12], 5);
  expect(matrix.elements[13]).toBeCloseTo(still.elements[13], 5);
});

it('카메라에서 100m를 넘는 무리만 평면으로 그리고, 당겨 보면 가까운 모델로 돌아온다', async () => {
  const { liteReady } = await import('../../src/render/lite-model');
  expect(await liteReady).toBe(true);
  const { default: manifest } = await import('../../src/render/asset-manifest.json');
  const { preloadAssets } = await import('../../src/render/assets');
  const scene = new THREE.Group(), body = new THREE.SphereGeometry(.6, 90, 70);
  scene.add(new THREE.Mesh(body, new THREE.MeshStandardMaterial()));
  const whole = body.index!.count / 3;
  // 이 파일에서 아직 만들지 않은 종류여야 불러온 모델로 바뀐다
  const loaded = await preloadAssets({ manifest: { skeleton: { ...manifest.skeleton, clips: {}, sockets: {}, weapon: undefined, broom: undefined } } as never, fileUrl: f => f, load: async () => ({ scene, animations: [] }) });
  await loaded.background;
  const stage = stageForTest(), view = new MonsterView(stage, GAME_DATA, undefined, 0);
  view.setRun([20, 60, 95, 105, 140, 200].map((d, i) => ({ ...monster(i, d), type: 'skeleton' })));
  stage.camera.fov = 55; stage.camera.updateProjectionMatrix();
  view.update(0, 0, .01);
  const of = (name: string) => stage.origin.getObjectByName(name) as THREE.InstancedMesh, size = (m: THREE.InstancedMesh) => m.geometry.index!.count / 3;
  const near = of('field-skeleton'), far = of('field-skeleton-far');
  expect([near.count, far.count]).toEqual([3, 3]);
  expect(size(near)).toBeLessThan(whole * .5);
  expect(size(far)).toBe(2);
  // 화각을 반으로 좁히면 200m 앞도 100m보다 가까워 보인다
  stage.camera.fov = 25; stage.camera.updateProjectionMatrix();
  view.update(0, 0, .01);
  expect([near.count, far.count]).toEqual([6, 0]);
});

it('차지 공격을 따라 초점이 이동하면 원거리 무리가 중복 없이 3D로 바뀌고 우두머리는 계속 3D다', () => {
  const stage = stageForTest(), view = new MonsterView(stage, GAME_DATA, undefined, 0);
  const group = Array.from({ length: 300 }, (_, i) => monster(i, 220));
  view.setRun([...group, { ...monster(300, 240), boss: true }]);
  const counts = () => ['field-goblin', 'field-goblin-far'].map(name =>
    (stage.origin.getObjectByName(name) as THREE.InstancedMesh).count);
  view.update(0, 0, .03);
  expect(counts()).toEqual([1, 300]);
  view.update(0, 180, .03);
  expect(counts()).toEqual([301, 0]);
  view.update(0, 0, .03);
  expect(counts()).toEqual([1, 300]);
  group[0].alive = false;
  view.update(0, 1, .03);
  expect(counts()).toEqual([1, 299]);
});

it('풀백에서만 무리가 다른 박자로 집을 향해 걷고 원래 들판의 좌표는 유지된다', () => {
  const stage = stageForTest(), view = new MonsterView(stage, GAME_DATA, undefined, 0);
  const orcs = Array.from({ length: 165 }, (_, i) => ({ ...monster(i, 150 + i), type: 'orc', wx: 20 }));
  view.setRun(orcs);
  const draw = (time?: number, scale = 2.7) => view.update(0, 0, .016, true, scale, true, 0, time);
  draw(0);
  const group = stage.origin.getObjectByName('field-orc-walk') as THREE.InstancedMesh;
  expect(group.count).toBe(orcs.length);
  const at = (i: number) => {
    const matrix = new THREE.Matrix4();
    group.getMatrixAt(i, matrix);
    return new THREE.Vector3().setFromMatrixPosition(matrix);
  };
  const first = at(0), last = at(group.count - 1), phase = group.instanceColor!.getX(0);
  expect(phase).not.toBe(group.instanceColor!.getX(1));
  draw(.25);
  expect(at(0).length()).toBeLessThan(first.length());
  expect(at(group.count - 1).length()).toBeLessThan(last.length());
  expect(at(0).y).toBe(0);
  expect(group.instanceColor!.getX(0)).toBeGreaterThan(phase);
  expect(orcs[0]).toMatchObject({ wx: 20, wy: 150 });
  draw(5.9);
  const before = at(0);
  draw(6.2, 1.4);
  expect(at(0).length()).toBeLessThan(before.length());
  draw();
  expect(group.count).toBe(0);
  expect((stage.origin.getObjectByName('field-orc-far') as THREE.InstancedMesh).count).toBe(orcs.length);
});

it('고속 추적 중에는 가까운 배우도 평면으로 바뀌고, 맞으면 그 자리에 3D 몸만 날아간다', () => {
  const stage = stageForTest(), view = new MonsterView(stage, GAME_DATA);
  const mob = monster(1, 260), boss: Monster = { ...monster(2, 270), boss: true };
  stage.camera.position.z = -240;
  view.setRun([mob, boss]);
  view.update(0, 0, .02);
  const actors = () => stage.origin.children.filter(o => o instanceof THREE.Group && o.visible);
  expect(actors()).toHaveLength(2);
  view.update(0, 0, .02, true);
  const flat = stage.origin.getObjectByName('field-goblin-far') as THREE.InstancedMesh;
  expect(flat.count).toBe(1);
  expect(actors()).toHaveLength(1);
  expect(view.screenTargets()).toEqual([mob, boss]);
  view.update(0, 0, .02);
  expect(flat.count).toBe(0);
  expect(actors()).toHaveLength(2);
  view.update(0, 0, .02, true);
  mob.alive = false;
  view.onEvent({ type: 'kill', monsterId: mob.id, gold: 1, by: 'mage' });
  view.update(0, 0, .02, true);
  expect(flat.count).toBe(0);
  const body = stage.origin.getObjectByName('flung-goblin') as THREE.InstancedMesh;
  expect(body.count).toBe(1);
  expect(body.geometry.attributes.position.count).toBeGreaterThan(4);
  const matrix = new THREE.Matrix4();
  body.getMatrixAt(0, matrix);
  expect(matrix.elements[14]).toBeCloseTo(-260, 0);
  view.update(0, 0, .02);
  expect(actors()).toHaveLength(1);
  expect(view.screenTargets()).toEqual([boss]);
});

it('고양이를 조종하면 빨리 달려도 둘레 100m는 입체로, 그 너머는 멀리용으로 그린다', () => {
  const stage = stageForTest(), view = new MonsterView(stage, GAME_DATA, undefined, 0);
  view.setRun([monster(0, 2060), monster(1, 2150), monster(2, 2160)]);
  const count = (name: string) => (stage.origin.getObjectByName(name) as THREE.InstancedMesh | undefined)?.count ?? 0;
  const drawn = () => [count('field-goblin'), count('field-goblin-far') + count('field-goblin-lite')];
  view.update(0, 2000, .01, true, 1, true);
  expect(drawn()).toEqual([0, 3]);
  view.update(0, 2000, .01, true, 1, true, 100);
  expect(drawn()).toEqual([1, 2]);
  view.update(0, 2070, .01, true, 1, true, 100);
  expect(drawn()).toEqual([2, 0]);
});

it('멀리서 듬성듬성 불러 둔 무리도 걸어가면 바로 빠짐없이 채운다', () => {
  const stage = stageForTest(), view = new MonsterView(stage, GAME_DATA, undefined, 0), pop = new Population(GAME_DATA);
  view.population = pop;
  view.setField(1, []);
  const around = (y: number) => {
    let all = 0, seen = 0;
    const drawn = new Set(view.screenTargets().map(m => m.worldId));
    for (let cx = -1; cx <= 0; cx++) for (let cy = Math.floor(y / 100) - 1; cy <= Math.floor(y / 100) + 1; cy++) pop.cellMembers(cx, cy, (id, wx, wy) => {
      if (wy < y + 20 || wy > y + 90 || Math.abs(wx) > 8) return;
      all++; if (drawn.has(id)) seen++;
    });
    return [seen, all];
  };
  view.update(0, 850, .01);
  for (let y = 850; y <= 1010; y += 4) view.update(0, y, .25);
  const [seen, all] = around(1010);
  expect(all).toBeGreaterThan(15);
  expect(seen).toBe(all);
});

it('높이서 내려다볼 때는 화면 끝까지 빠짐없이, 누운 그림이 아닌 입체로 크게 그린다', () => {
  const stage = stageForTest(), pop = new Population(GAME_DATA), view = new MonsterView(stage, GAME_DATA, undefined, 0);
  view.population = pop;
  view.setField(1, []);
  view.update(0, 160, .02);      // 아래에서 듬성듬성 불러 둔 뒤에 올라간다
  const count = () => stage.origin.children.filter((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh && o.visible);
  stage.camera.position.set(0, 150, 18);
  stage.camera.lookAt(0, 0, 0);
  stage.camera.updateMatrixWorld();
  view.update(0, 160, .02); view.update(0, 160, .02);
  const shadows = count().find(m => m.name === 'crowd-shadows')!;
  const drawn = count().filter(m => m !== shadows);
  expect(shadows.count).toBeGreaterThan(0);
  expect(drawn.some((m) => /-far|-walk/.test(m.name))).toBe(false);
  let there = 0;
  const cs = GAME_DATA.balance.cellSize, reach = Math.ceil(100 / cs);
  for (let x = -reach; x < reach; x++) for (let y = -reach; y < reach + 3; y++) pop.cellMembers(x, y, (_id, wx, wy) => { if (Math.abs(wx) < 75 && Math.abs(wy - 160) < 75) there++; });
  expect(there).toBeGreaterThan(5);
  expect(drawn.reduce((n, m) => n + m.count, 0)).toBeGreaterThanOrEqual(there);
  const matrix = new THREE.Matrix4();
  // 개체 배율을 제외한 탑뷰 확대는 모든 몸에 똑같이 1.8이다.
  const targets = view.screenTargets(), pos = new THREE.Vector3();
  let checked = 0;
  for (const mesh of drawn) for (let i = 0; i < mesh.count && checked < 10; i++) {
    mesh.getMatrixAt(i, matrix);
    pos.setFromMatrixPosition(matrix);
    const target = targets.find(m => Math.hypot(m.wx - pos.x, m.wy + pos.z) < .001);
    if (!target) continue; // 화면 가장자리 밖까지 여유를 두고 그린다.
    const body = monsterBuild(target), scale = new THREE.Vector3().setFromMatrixScale(matrix);
    expect(scale.x / body.x).toBeCloseTo(1.8);
    expect(scale.y / body.y).toBeCloseTo(1.8);
    checked++;
  }
  expect(checked).toBe(10);
  stage.camera.position.set(0, 3, 6);
  stage.camera.updateMatrixWorld();
  view.update(0, 160, .02);
  expect(shadows.visible).toBe(false);
});

it('개척한 방향의 땅만 벗기고 방위와 거리가 같으면 지오메트리를 다시 만들지 않는다', () => {
  const roads = new MarchRoads(14), north = { bearing: 0, reach: 300 }, east = { bearing: Math.PI / 2, reach: 100 };
  roads.update([]);
  expect(roads.mesh.visible).toBe(false);
  roads.update([east]);
  expect(roads.mesh.visible).toBe(true);
  const geo = roads.mesh.geometry;
  geo.computeBoundingBox();
  expect(geo.boundingBox!.min.x).toBeGreaterThan(10);
  expect(geo.boundingBox!.max.x).toBeGreaterThan(80);
  expect(geo.boundingBox!.max.x).toBeLessThanOrEqual(100);
  roads.update([{ ...east }]);
  expect(roads.mesh.geometry).toBe(geo);
  // 정면도 뚫은 뒤에는 다른 길과 똑같이 벗겨진다
  roads.update([north, east]);
  roads.mesh.geometry.computeBoundingBox();
  expect(roads.mesh.geometry.boundingBox!.min.z).toBeLessThan(-150);
  roads.update([]);
  expect(roads.mesh.visible).toBe(false);
});

it('옆 길까지 열리면 그 사이 들판도 닳고, 혼자인 길과 왕국 쪽은 옆이 멀쩡하다', () => {
  const a = { bearing: 0, end: 192 }, b = { bearing: .45, end: 192 };
  expect(trodden([a], 0, 60)).toBeCloseTo(1);
  expect(trodden([a], .225, 90)).toBe(0);
  expect(trodden([a, b], .225, 90)).toBeGreaterThan(.35);
  expect(trodden([a, b], .225, 90)).toBeLessThan(trodden([a, b], 0, 90));
  expect(trodden([a, b], Math.PI, 40)).toBe(0);
});

it('악마의 뿔이 카메라를 덮으면 그 몸만 숨기고 멀어지면 다시 보인다', () => {
  const stage = stageForTest(), view = new MonsterView(stage, GAME_DATA);
  const m = { ...monster(0, 6), type: 'demon', radius: .8, height: 2.6, waveZone: 'castle', visitor: true as const };
  view.setVisitors([{ monster: m, pose: 'bash', phase: 0, yaw: 0, speed: 0, hop: 0, alertTime: 0,
    pitch: 0, roll: 0, tumble: 0, squash: 0, run: null, runAt: 0, kick: 0 }]);
  stage.camera.position.set(0, 2, 10);
  view.update(0, 11.5, .02);
  const body = stage.origin.children.find(o => o instanceof THREE.Group && o.visible)!;
  expect(body).toBeDefined();
  stage.camera.position.z = 6;
  view.update(0, 11.5, .02);
  expect(body.visible).toBe(false);
  expect(m.alive).toBe(true);
  stage.camera.position.y = 15;
  view.update(0, 11.5, .02);
  expect(body.visible).toBe(true);
});

it('개별 배우가 없는 대열도 울타리를 반복해서 치고 포탑의 실제 발사 방향을 따라 밀려난다', () => {
  const stage = stageForTest(), view = new MonsterView(stage, GAME_DATA, undefined, 0);
  const v: Visitor = {
    monster: { ...monster(5, 15), visitor: true }, pose: 'bash', marching: true,
    phase: 275, yaw: 0, speed: 0, hop: 0, alertTime: 0, pitch: 0, roll: 0, tumble: 0, squash: 0, run: null, runAt: 0, kick: 0,
  };
  view.setVisitors([v]);
  view.update(0, 0, .01);
  const group = stage.origin.getObjectByName('field-goblin-march') as THREE.InstancedMesh;
  const position = () => {
    const mat = new THREE.Matrix4();
    group.getMatrixAt(0, mat);
    return new THREE.Vector3().setFromMatrixPosition(mat);
  };
  const z = [];
  for (let i = 0; i < 42; i++) {
    v.phase += .05;
    view.update(0, 0, .05);
    z.push(position().z);
  }
  expect(Math.max(...z) - Math.min(...z)).toBeGreaterThan(.35);
  view.defenseImpact(v.monster, -Math.PI / 2, .35);
  view.update(0, 0, .14);
  expect(position().x).toBeLessThan(-.4);
  view.update(0, 0, .41);
  expect(position().x).toBeCloseTo(0);
  v.monster.alive = false;
  view.defenseImpact(v.monster, Math.PI / 2, .35);
  view.update(0, 0, .1);
  expect(group.count).toBe(0);
  const fallen = stage.origin.getObjectByName('flung-goblin') as THREE.InstancedMesh;
  expect(fallen.count).toBe(1);
  const mat = new THREE.Matrix4();
  fallen.getMatrixAt(0, mat);
  const size = new THREE.Vector3().setFromMatrixScale(mat), build = monsterBuild(v.monster);
  expect(size.x / size.z).toBeCloseTo(build.x / build.z);
  // 회전하는 모델의 원점은 발밑이다. 실제 궤도를 따르는 몸 중심으로 확인한다.
  const center = new THREE.Vector3(0, v.monster.height * .5, 0).applyMatrix4(mat);
  expect(center.x).toBeGreaterThan(0);
  expect(center.z).toBeCloseTo(-15);
  expect(v.monster).toMatchObject({ wx: 0, wy: 15 });
});

it('같은 종의 연속 번호도 키와 너비가 각각 달라지고, 보스와 지형에는 적용하지 않는다', () => {
  const m = monster(0, 30);
  const shapes = Array.from({length:1024}, (_, worldId) => monsterBuild({...m, worldId}));
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    expect(shapes.some(s => (s.x-1)*x > .16 && (s.y-1)*y > .12)).toBe(true);
  }
  expect(shapes.every(s => s.x >= .8 && s.x <= 1.2 && s.y >= .84 && s.y <= 1.16)).toBe(true);
  expect(monsterBuild({...m, boss:true})).toEqual(STANDARD_BUILD);
  expect(monsterBuild({...m, blocksRoad:true})).toEqual(STANDARD_BUILD);
  expect(monsterBuild({...m, type:'chest'})).toEqual(STANDARD_BUILD);
});

it('같은 개체는 들판·발사·마당에서 같은 체형을 쓰고, 같은 자리에 온 새 손님은 달라진다', () => {
  const m = {...monster(0, 19), key:'world:7', worldId:7};
  const expected = monsterBuild(m);
  expect(monsterBuild({...m, id:129, wy:40})).toEqual(expected);
  const stage = stageForTest(), view = new MonsterView(stage, GAME_DATA);
  const v: Visitor = {
    monster: {...m, key:'visitor:0', visitor:true}, pose:'wait', phase:0, speed:0,
    yaw:0, hop:0, alertTime:0, pitch:0, roll:0, tumble:0, squash:0, run:null, runAt:0, kick:0,
  };
  view.setVisitors([v]);
  view.update(0,0,.05);
  const actor = stage.origin.children.find(o => o instanceof THREE.Group && o.visible)!;
  expect(actor.scale.toArray()).toEqual([expected.x, expected.y, expected.z]);
  v.monster = {...v.monster, worldId:8};
  view.update(0,0,.016);
  expect(actor.scale.x).not.toBe(expected.x);
  expect(actor.scale.y).toBe(monsterBuild(v.monster).y);
  expect(v.monster).toMatchObject({height:1.3, radius:.5, hp:1, gold:1});
});

it('줌에 따라 개별 배우에서 원경 그림으로 바뀌어도 두 축의 배율을 유지한다', () => {
  const stage = stageForTest(), view = new MonsterView(stage, GAME_DATA);
  const m = monster(17, 180);
  view.setRun([m]);
  view.update(0,150,.01);
  const actor = stage.origin.children.find(o => o instanceof THREE.Group && o.visible)!;
  const at = actor.scale.clone();
  view.update(0,0,.01,true);
  const far = stage.origin.getObjectByName('field-goblin-far') as THREE.InstancedMesh;
  const matrix = new THREE.Matrix4();
  far.getMatrixAt(0,matrix);
  expect(new THREE.Vector3().setFromMatrixScale(matrix).distanceTo(at)).toBeLessThan(.00001);
  view.update(0,150,.01);
  expect(actor.visible).toBe(true);
  expect(actor.scale).toEqual(at);
});

it('눈매는 체형이나 슬롯이 바뀌어도 개체 번호를 따라가고 여섯 가지가 골고루 섞인다', () => {
  const m = monster(0, 30);
  const n = [0,0,0,0,0,0];
  for (let worldId = 0; worldId < 600; worldId++) {
    const { eyes } = monsterBuild({ ...m, worldId });
    expect(monsterBuild({ ...m, worldId, key: 'visitor:3', visitor: true, wx: 18 }).eyes).toBe(eyes);
    n[eyes]++;
  }
  expect(n.every(count => count > 60 && count < 140)).toBe(true);
  expect(monsterBuild({ ...m, boss:true }).eyes).toBe(0);
});

it('탑뷰 앞줄을 묶어도 대상 순서와 이동을 유지하고 근접하면 배우를 다시 쓴다', () => {
  const stage = stageForTest(), view = new MonsterView(stage, GAME_DATA);
  const v: Visitor = {
    monster: { ...monster(7, 16), visitor: true }, pose: 'wait',
    phase: 0, yaw: 0, speed: 0, hop: 0, alertTime: 0, pitch: 0, roll: 0, tumble: 0, squash: 0, run: null, runAt: 0, kick: 0,
  };
  view.setVisitors([v]);
  const look = (height: number) => {
    stage.camera.position.set(0, height, 0);
    stage.camera.lookAt(0, 0, -16);
    view.update(0, 0, .01);
    expect(view.screenTargets()).toEqual([v.monster]);
  };
  look(2);
  const actor = stage.origin.children.find(o => o instanceof THREE.Group && o.visible)!;
  look(49);
  expect(actor.visible).toBe(false);
  const mesh = stage.origin.getObjectByName('field-goblin') as THREE.InstancedMesh;
  expect(mesh.count).toBe(1);
  v.monster.wx = 2;
  look(49);
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(0, matrix);
  expect(matrix.elements[12]).toBe(2);
  look(2);
  expect(mesh.count).toBe(0);
  expect(actor.visible).toBe(true);
});
