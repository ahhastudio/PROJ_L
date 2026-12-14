import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ManifestEntry } from '../../src/render/assets';

// assets.ts는 불러온 종류를 모듈 안에 기억하므로 시험마다 모듈을 새로 불러온다(three도 같은 새 사본을 쓴다).
type Three = typeof import('three');
type Assets = typeof import('../../src/render/assets');
async function fresh(): Promise<{ T: Three; A: Assets }> {
  vi.resetModules();
  const T = await import('three');
  const A = await import('../../src/render/assets');
  return { T, A };
}

/** 뼈 둘(root → arm), 상자 하나, 클립 셋(idle·attack·death)을 가진 가짜 glTF. */
function fakeGltf(T: Three, opts: { armScale?: number; material?: string; clips?: boolean } = {}) {
  const scene = new T.Group();
  const root = new T.Bone(); root.name = 'Root';
  const arm = new T.Bone(); arm.name = 'Arm'; arm.position.y = 1; arm.scale.setScalar(opts.armScale ?? 1);
  root.add(arm);
  const geo = new T.BoxGeometry(1, 2, 1);
  const n = geo.getAttribute('position').count;
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(new Array(n * 4).fill(0), 4));
  geo.setAttribute('skinWeight', new T.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)), 4));
  const mat = new T.MeshStandardMaterial({ color: 0xffffff });
  mat.name = opts.material ?? 'Body';
  const mesh = new T.SkinnedMesh(geo, mat);
  mesh.add(root);
  mesh.bind(new T.Skeleton([root, arm]));
  scene.add(mesh);
  const q = (x: number) => new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), x).toArray();
  const clip = (name: string, x: number, len = 0.5) =>
    new T.AnimationClip(name, len, [new T.QuaternionKeyframeTrack('Arm.quaternion', [0, len], [...q(x), ...q(x)])]);
  const animations = opts.clips === false ? [] : [clip('Idle', 0), clip('Attack', 0.5), clip('Death', 1.2)];
  return { scene, animations };
}

const entry = (over: Partial<ManifestEntry> = {}): ManifestEntry => ({
  url: 'x.glb', scale: 1, color: '#123456', clips: { idle: 'Idle', walk: 'Idle', charge: 'Idle', sweep: 'Idle', attack: 'Attack', death: 'Death' }, ...over,
});
const isGlb = (A: Assets, kind: string) => A.createActor(kind).object.getObjectByName('glbModel') !== undefined;
const never = () => new Promise<never>(() => undefined);
const later = <V>(ms: number, v: V) => new Promise<V>((r) => setTimeout(() => r(v), ms));
const HEROES = ['sword', 'archer', 'mage', 'priest'];
const heroManifest = () => Object.fromEntries(HEROES.map((k) => [k, entry({ url: `${k}.glb`, animUrl: 'anims.glb' })]));

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { warn.mockRestore(); });

describe('용사 묶음(1단계): 넷이 모두 glb이거나 모두 도형', () => {
  it('공유 애니메이션 묶음이 없으면 넷 모두 도형', async () => {
    const { T, A } = await fresh();
    await A.preloadAssets({
      manifest: heroManifest(), fileUrl: (f) => f, heroTimeoutMs: 1000,
      load: (u) => (u === 'anims.glb' ? Promise.reject(new Error('404')) : Promise.resolve(fakeGltf(T, { clips: false }))),
    });
    for (const k of HEROES) expect(isGlb(A, k), k).toBe(false);
  });

  it('용사 몸 하나가 없으면 넷 모두 도형(파티가 섞이지 않는다)', async () => {
    const { T, A } = await fresh();
    await A.preloadAssets({
      manifest: heroManifest(), fileUrl: (f) => f, heroTimeoutMs: 1000,
      load: (u) => (u === 'mage.glb' ? Promise.reject(new Error('404')) : Promise.resolve(fakeGltf(T))),
    });
    for (const k of HEROES) expect(isGlb(A, k), k).toBe(false);
  });

  it('용사 하나가 시간 안에 안 오면 넷 모두 도형이고, 늦게 와도 바뀌지 않는다', async () => {
    const { T, A } = await fresh();
    let arrive!: (g: ReturnType<typeof fakeGltf>) => void;
    await A.preloadAssets({
      manifest: heroManifest(), fileUrl: (f) => f, heroTimeoutMs: 30,
      load: (u) => (u === 'priest.glb' ? new Promise((r) => { arrive = r; }) : Promise.resolve(fakeGltf(T))),
    });
    for (const k of HEROES) expect(isGlb(A, k), k).toBe(false);
    arrive(fakeGltf(T));
    await later(10, 0);
    expect(isGlb(A, 'sword')).toBe(false);
  });

  it('느려도 시간 안에 모두 오면 넷 모두 glb', async () => {
    const { T, A } = await fresh();
    await A.preloadAssets({
      manifest: heroManifest(), fileUrl: (f) => f, heroTimeoutMs: 1000,
      load: (u) => later(u === 'anims.glb' ? 80 : 40, fakeGltf(T)),
    });
    for (const k of HEROES) expect(isGlb(A, k), k).toBe(true);
  });

  it('끝나지 않는 몬스터 요청은 시작(preloadAssets)을 늦추지 않는다', async () => {
    const { T, A } = await fresh();
    const t = Date.now();
    await A.preloadAssets({
      manifest: { ...heroManifest(), goblin: entry({ url: 'goblin.glb' }) }, fileUrl: (f) => f, heroTimeoutMs: 1000,
      load: (u) => (u === 'goblin.glb' ? never() : Promise.resolve(fakeGltf(T))),
    });
    expect(Date.now() - t).toBeLessThan(500);
    expect(isGlb(A, 'sword')).toBe(true);
    expect(isGlb(A, 'goblin')).toBe(false);
  });
});

describe('시작부터 마당에 보이는 몬스터(문지기)', () => {
  it('문지기 glb는 시작 전에 기다려서, 처음부터 도형(돌덩이)으로 보이지 않는다', async () => {
    const { T, A } = await fresh();
    await A.preloadAssets({
      manifest: { ...heroManifest(), gatekeeper: entry({ url: 'gatekeeper.glb' }) }, fileUrl: (f) => f, heroTimeoutMs: 1000,
      load: (u) => (u === 'gatekeeper.glb' ? later(80, fakeGltf(T)) : Promise.resolve(fakeGltf(T))),
    });
    expect(isGlb(A, 'gatekeeper')).toBe(true);
  });

  it('문지기 glb가 끝내 안 오면 시간 제한까지만 기다리고 도형으로 시작한다', async () => {
    const { T, A } = await fresh();
    const t = Date.now();
    await A.preloadAssets({
      manifest: { ...heroManifest(), gatekeeper: entry({ url: 'gatekeeper.glb' }) }, fileUrl: (f) => f, heroTimeoutMs: 300,
      load: (u) => (u === 'gatekeeper.glb' ? never() : Promise.resolve(fakeGltf(T))),
    });
    expect(Date.now() - t).toBeLessThan(900);
    expect(isGlb(A, 'sword')).toBe(true);
    expect(isGlb(A, 'gatekeeper')).toBe(false);
  });
});

describe('몬스터(2단계, 뒤에서)', () => {
  it('실패하면 그 종류는 도형 배우', async () => {
    const { A } = await fresh();
    const r = await A.preloadAssets({ manifest: { goblin: entry() }, load: () => Promise.reject(new Error('404')) });
    await r.background;
    expect(isGlb(A, 'goblin')).toBe(false);
  });

  it('늦게 와도 아직 아무도 만들지 않은 종류는 glb로 바뀌고, 이미 도형으로 만든 종류는 도형으로 남는다', async () => {
    const { T, A } = await fresh();
    const r = await A.preloadAssets({
      manifest: { orc: entry({ url: 'orc.glb' }), golem: entry({ url: 'golem.glb' }) }, fileUrl: (f) => f,
      load: () => later(20, fakeGltf(T)),
    });
    expect(isGlb(A, 'golem')).toBe(false);      // 도착 전에 도형으로 만들었다
    await r.background;
    expect(isGlb(A, 'orc')).toBe(true);
    expect(isGlb(A, 'golem')).toBe(false);
  });

  it('복제가 실패하면 그 배우는 도형으로 대신한다', async () => {
    const { T, A } = await fresh();
    const g = fakeGltf(T);
    await (await A.preloadAssets({ manifest: { demon: entry() }, load: () => Promise.resolve(g) })).background;
    g.scene.clone = () => { throw new Error('clone'); };
    expect(isGlb(A, 'demon')).toBe(false);
  });
});

describe('GlbActor', () => {
  it('소켓은 뼈의 배율을 걷어 내어 실제 크기(1)와 m 단위 자리를 지킨다', async () => {
    const { T, A } = await fresh();
    await (await A.preloadAssets({
      manifest: { gatekeeper: entry({ scale: 0.25, sockets: { [A.WEAPON_TIP]: { bone: 'Arm', offset: [0, 0.5, 0] } } }) },
      load: () => Promise.resolve(fakeGltf(T, { armScale: 2 })),
    })).background;
    const a = A.createActor('gatekeeper');
    a.object.updateMatrixWorld(true);
    const tip = a.object.getObjectByName(A.WEAPON_TIP)!;
    const arm = a.object.getObjectByName('Arm')!;
    const s = tip.getWorldScale(new T.Vector3());
    expect(s.x).toBeCloseTo(1, 5);
    expect(s.y).toBeCloseTo(1, 5);
    const d = tip.getWorldPosition(new T.Vector3()).sub(arm.getWorldPosition(new T.Vector3()));
    expect(d.y).toBeCloseTo(0.5, 5);
  });

  it('발바닥이 땅보다 높이 깔린 길(큰길·마당 오솔길)보다 위에 선다', async () => {
    const { T, A } = await fresh();
    const { ROAD_LIFT } = await import('../../src/render/ground');
    const { PATH_LIFT } = await import('../../src/render/yard-models');
    await (await A.preloadAssets({ manifest: { goblin: entry() }, load: () => Promise.resolve(fakeGltf(T)) })).background;
    const a = A.createActor('goblin');
    a.object.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(a.object.getObjectByName('glbModel')!, true);
    expect(box.min.y).toBeGreaterThan(Math.max(ROAD_LIFT, PATH_LIFT));
    expect(box.min.y).toBeLessThan(0.08);
  });

  it('쓰러진 뒤 풀에서 다시 쓰면 대기 자세에서 시작한다', async () => {
    const { T, A } = await fresh();
    await (await A.preloadAssets({ manifest: { demonLord: entry() }, load: () => Promise.resolve(fakeGltf(T)) })).background;
    const a = A.createActor('demonLord');
    const arm = a.object.getObjectByName('Arm')!;
    a.play('idle');
    a.update(0.1);
    a.play('death');
    for (let i = 0; i < 20; i++) a.update(0.1);
    expect(a.object.visible).toBe(false);
    expect(Math.abs(arm.rotation.x)).toBeGreaterThan(1);
    a.play('idle');
    a.update(0.05);
    expect(a.object.visible).toBe(true);
    expect(arm.rotation.x).toBeCloseTo(0, 5);
    expect(a.object.children[0].scale.x).toBe(1);
  });

  it('맞음(클립 없음) 중에 공격 클립이 끝나도 몸이 젖힌 채 남지 않는다', async () => {
    const { T, A } = await fresh();
    await (await A.preloadAssets({ manifest: { miniboss: entry() }, load: () => Promise.resolve(fakeGltf(T)) })).background;
    const a = A.createActor('miniboss');
    const pose = a.object.children[0];
    a.play('idle');
    a.play('attack');
    a.update(0.35);          // 공격 클립(약 0.45초)이 맞음(0.25초) 도중에 끝나게
    a.play('hit');
    for (let i = 0; i < 12; i++) a.update(0.05);
    expect(pose.rotation.x).toBe(0);
  });
});

describe('용사 glb(공유 애니메이션 묶음·직업 색·쥔 무기)', () => {
  it('animUrl은 한 번만 받고 그 클립을 쓴다; 접두어가 맞는 재질에만 색을 곱한다', async () => {
    const { T, A } = await fresh();
    const urls: string[] = [];
    const m = heroManifest();
    for (const k of HEROES) m[k].tint = { Outfit_: '#ff0000', Skin_MI_Hair: '#00ff00' };
    await A.preloadAssets({
      manifest: m, fileUrl: (f) => f, heroTimeoutMs: 1000,
      load: (u) => { urls.push(u); return Promise.resolve(u === 'anims.glb' ? fakeGltf(T) : fakeGltf(T, { clips: false, material: u === 'sword.glb' ? 'Outfit_MI_Peasant' : 'Skin_MI_Hair_1' })); },
    });
    expect(urls.filter((u) => u === 'anims.glb')).toHaveLength(1);
    const colorOf = (kind: string) => {
      let c = -1;
      A.createActor(kind).object.traverse((o) => {
        const mt = (o as import('three').Mesh).material as import('three').MeshToonMaterial | undefined;
        if (o.name !== 'outline' && mt?.isMeshToonMaterial) c = mt.color.getHex();
      });
      return c;
    };
    expect(colorOf('sword')).toBe(0xff0000);
    expect(colorOf('archer')).toBe(0x00ff00);
    const a = A.createActor('sword');
    const arm = a.object.getObjectByName('Arm')!;
    a.play('attack');
    a.update(0.2);
    expect(Math.abs(arm.rotation.x)).toBeGreaterThan(0.1);     // 묶음의 Attack 클립이 돈다
  });

  it('궁수 소품의 중심은 배우가 움직여도 손의 부착 지점과 일치한다', async () => {
    const { T, A } = await fresh();
    const manifest = heroManifest();
    manifest.archer.weapon = { from: 'archer', bone: 'Arm', offset: [0, .08, 0], rotation: [0, .95, 0] };
    await A.preloadAssets({ manifest, fileUrl: f => f, load: async () => fakeGltf(T, { armScale: 2 }) });
    const a = A.createActor('archer');
    const anchor = a.object.getObjectByName('heldWeapon')!;
    const center = anchor.getObjectByName('archerGrip')!;
    for (const clip of ['idle', 'walk', 'charge', 'attack'] as const) {
      a.play(clip);
      a.update(.15);
      const pos = center.getWorldPosition(new T.Vector3());
      expect(pos.distanceTo(anchor.getWorldPosition(new T.Vector3()))).toBeLessThan(1e-5);
    }
  });

  it('도형 용사의 무기(weaponTip 포함)를 뼈에 쥐고, 빗자루질 때는 빗자루로 바꾼다', async () => {
    const { T, A } = await fresh();
    const held = { from: 'mage', bone: 'Arm', offset: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number] };
    const m = heroManifest();
    m.mage = { ...m.mage, weapon: held, broom: held };
    await A.preloadAssets({ manifest: m, fileUrl: (f) => f, heroTimeoutMs: 1000, load: () => Promise.resolve(fakeGltf(T, { armScale: 2 })) });
    const a = A.createActor('mage');
    const weapon = a.object.getObjectByName('heldWeapon')!;
    const broom = a.object.getObjectByName('heldBroom')!;
    expect(weapon.getObjectByName(A.WEAPON_TIP)).toBeDefined();
    a.object.updateMatrixWorld(true);
    expect(weapon.getWorldScale(new T.Vector3()).x).toBeCloseTo(1, 5);
    a.play('idle'); a.update(0.01);
    expect([weapon.visible, broom.visible]).toEqual([true, false]);
    a.play('sweep'); a.update(0.01);
    expect([weapon.visible, broom.visible]).toEqual([false, true]);
    expect(broom.children[0].visible).toBe(true);
    a.play('idle'); a.update(.01);
    expect(broom.visible).toBe(false);
  });
});

it('3인·4인 모두 처음부터 함께 집중하고 컷인 뒤 평소 표정을 되찾는다', async () => {
  const { T, A } = await fresh();
  const { FACES } = await import('../../src/render/face');
  await A.preloadAssets({
    manifest: heroManifest(), fileUrl: f => f, heroTimeoutMs: 1000,
    load: async () => {
      const g = fakeGltf(T, { material: 'Face' });
      const mesh = g.scene.children[0] as import('three').SkinnedMesh<import('three').BufferGeometry, import('three').MeshStandardMaterial>;
      mesh.material.map = new T.Texture();
      return g;
    },
  });
  const hero = A.createActor('archer');
  const mesh = hero.object.getObjectByProperty('isSkinnedMesh', true) as import('three').SkinnedMesh<import('three').BufferGeometry, import('three').MeshToonMaterial>;
  const face = mesh.material.map!;
  const previous = face.offset.x;
  for (const count of [3, 4]) for (let slot = 0; slot < count; slot++) for (const progress of [0, .3, .49, .7, .95]) {
    hero.setCutPose!(progress, count === 3 ? slot : undefined, count === 4 ? slot : undefined);
    expect(face.offset.x).toBeCloseTo(FACES.indexOf('fierce') / FACES.length);
    hero.setCutPose!(null);
    expect(mesh.material.map).toBe(face);
    expect(face.offset.x).toBe(previous);
  }
});

it('발소리는 용사 걷기 클립의 배속을 따르고 대기 전환 즉시 멈춘다', async () => {
  const { T, A } = await fresh();
  const model = fakeGltf(T);
  model.animations.push(model.animations[0].clone().resetDuration());
  model.animations.at(-1)!.name = 'Running_A';
  await A.preloadAssets({
    manifest: { sword: entry({ clips: { ...entry().clips, walk: 'Running_A' }, walkSpeed: 1 }) },
    fileUrl: f => f, load: async () => model,
  });
  const hero = A.createActor('sword');
  hero.play('walk');
  hero.setWalkSpeed?.(1);
  hero.update(.1);  // 0.5초 클립의 20%
  expect(hero.stepped).toBe(false);
  hero.update(.01);
  expect(hero.stepped).toBe(true);
  hero.update(0);
  expect(hero.stepped).toBe(false);
  hero.setWalkSpeed?.(2.25);  // 1.5배속
  hero.update(.17);
  expect(hero.stepped).toBe(false);
  hero.update(.01);
  expect(hero.stepped).toBe(true);
  hero.update(.14);
  expect(hero.stepped).toBe(false);
  hero.play('idle');
  hero.update(.03);
  expect(hero.stepped).toBe(false);
});
