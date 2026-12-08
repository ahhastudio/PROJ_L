import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { WEAPON_TIP, createActor, preloadAssets, type ManifestEntry } from '../../src/render/assets';

/** 뼈 둘(root → arm), 상자 하나, 클립 셋(idle·attack·death)을 가진 가짜 glTF. */
function fakeGltf(opts: { armScale?: number } = {}): { scene: THREE.Group; animations: THREE.AnimationClip[] } {
  const scene = new THREE.Group();
  const root = new THREE.Bone(); root.name = 'Root';
  const arm = new THREE.Bone(); arm.name = 'Arm'; arm.position.y = 1; arm.scale.setScalar(opts.armScale ?? 1);
  root.add(arm);
  const geo = new THREE.BoxGeometry(1, 2, 1);
  const n = geo.getAttribute('position').count;
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(n * 4).fill(0), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)), 4));
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x336699 }));
  mesh.add(root);
  mesh.bind(new THREE.Skeleton([root, arm]));
  scene.add(mesh);
  const q = (x: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), x).toArray();
  const clip = (name: string, x: number, len = 0.5) =>
    new THREE.AnimationClip(name, len, [new THREE.QuaternionKeyframeTrack('Arm.quaternion', [0, len], [...q(x), ...q(x)])]);
  return { scene, animations: [clip('Idle', 0), clip('Attack', 0.5), clip('Death', 1.2)] };
}

const entry = (sockets?: ManifestEntry['sockets'], scale = 1): ManifestEntry => ({
  url: 'x.glb', scale, color: '#123456', clips: { idle: 'Idle', walk: 'Idle', charge: 'Idle', sweep: 'Idle', attack: 'Attack', death: 'Death' }, sockets,
});

const isGlb = (kind: string) => createActor(kind).object.getObjectByName('glbModel') !== undefined;
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('preloadAssets (glb 불러오기는 시작을 막지 않는다)', () => {
  it('불러오기가 실패하면 그 종류는 도형 배우', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await preloadAssets({ manifest: { goblin: entry() }, load: () => Promise.reject(new Error('404')), timeoutMs: 1000 });
    expect(isGlb('goblin')).toBe(false);
    warn.mockRestore();
  });

  it('끝나지 않는 요청은 시간 제한 뒤 도형 배우로 시작하고, 기다리지 않는다', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const t = Date.now();
    await preloadAssets({ manifest: { wolf: entry() }, load: () => new Promise(() => undefined), timeoutMs: 30 });
    expect(Date.now() - t).toBeLessThan(1000);
    expect(isGlb('wolf')).toBe(false);
    warn.mockRestore();
  });

  it('늦게 도착하면: 아직 아무도 만들지 않은 종류는 glb로 바뀌고, 이미 도형으로 만든 종류는 도형으로 남는다(섞이지 않게)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let resolveOrc!: (g: ReturnType<typeof fakeGltf>) => void;
    let resolveGolem!: (g: ReturnType<typeof fakeGltf>) => void;
    await preloadAssets({
      manifest: { orc: { ...entry(), url: 'orc.glb' }, golem: { ...entry(), url: 'golem.glb' } },
      load: (url) => new Promise((res) => { if (url.includes('orc')) resolveOrc = res; else resolveGolem = res; }),
      timeoutMs: 10,
    });
    expect(isGlb('golem')).toBe(false);      // golem은 도형으로 이미 만들어졌다
    resolveOrc(fakeGltf());
    resolveGolem(fakeGltf());
    await tick();
    expect(isGlb('orc')).toBe(true);
    expect(isGlb('golem')).toBe(false);
    warn.mockRestore();
  });

  it('복제가 실패하면 그 배우는 도형으로 대신한다', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const g = fakeGltf();
    await preloadAssets({ manifest: { demon: entry() }, load: () => Promise.resolve(g), timeoutMs: 1000 });
    g.scene.clone = () => { throw new Error('clone'); };
    expect(isGlb('demon')).toBe(false);
    warn.mockRestore();
  });
});

describe('GlbActor', () => {
  it('소켓은 뼈의 배율을 걷어 내어 실제 크기(1)와 m 단위 자리를 지킨다', async () => {
    await preloadAssets({
      manifest: { gatekeeper: entry({ [WEAPON_TIP]: { bone: 'Arm', offset: [0, 0.5, 0] } }, 0.25) },
      load: () => Promise.resolve(fakeGltf({ armScale: 2 })), timeoutMs: 1000,
    });
    const a = createActor('gatekeeper');
    a.object.updateMatrixWorld(true);
    const tip = a.object.getObjectByName(WEAPON_TIP)!;
    const arm = a.object.getObjectByName('Arm')!;
    const s = tip.getWorldScale(new THREE.Vector3());
    expect(s.x).toBeCloseTo(1, 5);
    expect(s.y).toBeCloseTo(1, 5);
    const d = tip.getWorldPosition(new THREE.Vector3()).sub(arm.getWorldPosition(new THREE.Vector3()));
    expect(d.y).toBeCloseTo(0.5, 5);
  });

  it('쓰러진 뒤 풀에서 다시 쓰면 대기 자세에서 시작한다(쓰러진 자세에 멈춰 있지 않다)', async () => {
    await preloadAssets({ manifest: { demonLord: entry() }, load: () => Promise.resolve(fakeGltf()), timeoutMs: 1000 });
    const a = createActor('demonLord');
    const arm = a.object.getObjectByName('Arm')!;
    a.play('idle');
    a.update(0.1);
    a.play('death');
    for (let i = 0; i < 20; i++) a.update(0.1);
    expect(a.object.visible).toBe(false);
    expect(Math.abs(arm.rotation.x)).toBeGreaterThan(1);    // 쓰러진 자세(1.2)에 멈춰 있다
    a.play('idle');
    a.update(0.05);
    expect(a.object.visible).toBe(true);
    expect(arm.rotation.x).toBeCloseTo(0, 5);
    const pose = a.object.children[0];
    expect(pose.scale.x).toBe(1);
  });

  it('맞음(클립 없음) 중에 공격 클립이 끝나도 몸이 젖힌 채 남지 않는다', async () => {
    await preloadAssets({ manifest: { miniboss: entry() }, load: () => Promise.resolve(fakeGltf()), timeoutMs: 1000 });
    const a = createActor('miniboss');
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
  it('animUrl의 클립을 쓰고, 그 파일은 여러 종류가 함께 한 번만 받는다; 옷 재질에만 직업 색을 곱한다', async () => {
    const urls: string[] = [];
    const anims = fakeGltf();
    const body = () => {
      const g = fakeGltf();
      g.animations = [];
      const mesh = g.scene.children[0] as THREE.SkinnedMesh;
      (mesh.material as THREE.MeshStandardMaterial).name = 'Outfit_MI_Peasant';
      (mesh.material as THREE.MeshStandardMaterial).color.set(0xffffff);
      return g;
    };
    const e = (url: string, tint: string): ManifestEntry => ({ ...entry(), url, animUrl: 'anims.glb', tint: { Outfit_: tint } });
    await preloadAssets({
      manifest: { sword: e('sword.glb', '#ff0000'), archer: e('archer.glb', '#00ff00') },
      load: (url) => { urls.push(url); return Promise.resolve(url.endsWith('anims.glb') ? anims : body()); },
      fileUrl: (f) => f,
      timeoutMs: 1000,
    });
    expect(urls.filter((u) => u === 'anims.glb')).toHaveLength(1);
    const a = createActor('sword');
    const arm = a.object.getObjectByName('Arm')!;
    a.play('attack');
    a.update(0.2);
    expect(Math.abs(arm.rotation.x)).toBeGreaterThan(0.1);     // 묶음의 Attack 클립이 돈다
    let color = 0;
    a.object.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshToonMaterial | undefined;
      if ((o as THREE.Mesh).isMesh && o.name !== 'outline' && m?.isMeshToonMaterial) color = m.color.getHex();
    });
    expect(color).toBe(0xff0000);
  });

  it('도형 용사의 무기(weaponTip 포함)를 뼈에 쥐고, 빗자루질 때는 빗자루로 바꾼다', async () => {
    const held = { from: 'mage', bone: 'Arm', offset: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number] };
    await preloadAssets({
      manifest: { mage: { ...entry(), clips: { ...entry().clips, sweep: 'Idle' }, weapon: held, broom: held } },
      load: () => Promise.resolve(fakeGltf({ armScale: 2 })), timeoutMs: 1000,
    });
    const a = createActor('mage');
    const weapon = a.object.getObjectByName('heldWeapon')!;
    const broom = a.object.getObjectByName('heldBroom')!;
    expect(weapon.getObjectByName(WEAPON_TIP)).toBeDefined();
    a.object.updateMatrixWorld(true);
    expect(weapon.getWorldScale(new THREE.Vector3()).x).toBeCloseTo(1, 5);
    a.play('idle'); a.update(0.01);
    expect([weapon.visible, broom.visible]).toEqual([true, false]);
    a.play('sweep'); a.update(0.01);
    expect([weapon.visible, broom.visible]).toEqual([false, true]);
  });
});
