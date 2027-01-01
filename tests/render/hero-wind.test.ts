import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { auraGust, bakeWind, blow, createWind, strikeGust, wearWind } from '../../src/render/hero-wind';
import { addOutline, toonMaterial } from '../../src/render/toon';
import { CLASS_ORDER, type ClassId } from '../../src/sim/types';
import { IGNITE_BURST } from '../../src/union-cinema';

interface Part { mesh: string; name: string; geo: THREE.BufferGeometry; }
/** glb에서 자리와 면만 읽는다. */
function parts(cls: ClassId): Part[] {
  const file = readFileSync(`public/assets/${cls}.glb`), size = file.readUInt32LE(12);
  const j = JSON.parse(file.toString('utf8', 20, 20 + size)), bin = file.subarray(28 + size);
  const view = (i: number) => { const a = j.accessors[i], b = j.bufferViews[a.bufferView]; return { a, at: (b.byteOffset ?? 0) + (a.byteOffset ?? 0), step: b.byteStride as number | undefined }; };
  return j.meshes.flatMap((m: { name: string; primitives: { attributes: Record<string, number>; indices: number; material: number }[] }) => m.primitives.map((p) => {
    const pos = view(p.attributes.POSITION), ix = view(p.indices), geo = new THREE.BufferGeometry(), wide = ix.a.componentType === 5125;
    geo.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: pos.a.count * 3 }, (_, i) => bin.readFloatLE(pos.at + Math.floor(i / 3) * (pos.step ?? 12) + (i % 3) * 4)), 3));
    geo.setIndex(Array.from({ length: ix.a.count }, (_, i) => (wide ? bin.readUInt32LE(ix.at + i * 4) : bin.readUInt16LE(ix.at + i * 2))));
    return { mesh: m.name, name: j.materials[p.material].name as string, geo };
  }));
}
const heavy = (geo: THREE.BufferGeometry, test: (p: THREE.Vector3) => boolean): number => {
  const pos = geo.getAttribute('position'), root = geo.getAttribute('aRoot'), p = new THREE.Vector3();
  let most = 0;
  for (let i = 0; i < pos.count; i++) if (test(p.fromBufferAttribute(pos, i))) most = Math.max(most, root.getW(i));
  return most;
};

describe('합동기의 바람', () => {
  const heroes = {} as Record<ClassId, Part[]>, moved = {} as Record<ClassId, string[]>;
  beforeAll(() => {
    for (const cls of CLASS_ORDER) {
      heroes[cls] = parts(cls);
      moved[cls] = heroes[cls].filter((p) => bakeWind(p.geo, cls, p.name)).map((p) => `${p.mesh}:${p.name}`);
    }
  });
  const geo = (cls: ClassId, name: string) => heroes[cls].find((p) => p.name === name && p.geo.getAttribute('aRoot'))!.geo;

  it('머리카락·모자·옷자락에만 새기고 얼굴·피부·팔다리에는 새기지 않는다', () => {
    for (const cls of CLASS_ORDER) {
      expect(moved[cls]).toEqual(expect.arrayContaining(['LazyHead:Hair', 'LazyBody:Tank', 'LazyBody:Binding']));
      expect(moved[cls].filter((n) => /Face|Skin|Ear|Slipper|Sole|Crease|Shorts/.test(n))).toEqual([]);
    }
    expect(moved.mage).toEqual(expect.arrayContaining(['LazyHead:PropA', 'LazyHead:PropB']));
  });

  it('뿌리와 얼굴 앞은 그대로이고 끝이 가장 크게 움직인다', () => {
    // 검사: 머리통에 붙은 머리는 0, 삐친 가닥의 끝은 크게
    expect(heavy(geo('sword', 'Hair'), () => true)).toBeGreaterThan(.8);
    // 단발의 앞쪽(이마·볼)과 윗머리
    for (const cls of ['archer', 'priest'] as const) expect(heavy(geo(cls, 'Hair'), (p) => p.y > 1.65 && p.y < 1.9)).toBeLessThan(.6);
    expect(heavy(geo('archer', 'Hair'), (p) => p.z > .3 && p.y < 1.9)).toBe(0);
    // 마법사: 입과 턱 앞은 비어 있고, 뒷머리와 모자 꼬리가 움직인다
    const hair = geo('mage', 'Hair'), pos = hair.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) < 1.5 && pos.getZ(i) > .25) expect(Math.abs(pos.getX(i))).toBeGreaterThan(.28);
    }
    expect(heavy(hair, p => p.y > 1.6)).toBe(0);
    expect(heavy(hair, p => p.y < .85 && p.z < 0)).toBeGreaterThan(.8);
    expect(heavy(geo('mage', 'PropA'), (p) => p.x < .1)).toBeLessThan(.05);
    expect(heavy(geo('mage', 'PropA'), (p) => p.x > .45 && p.y < 1.7)).toBeGreaterThan(.8);
    // 윗단만 들리고 어깨는 그대로
    expect(heavy(geo('sword', 'Tank'), (p) => p.y > .8)).toBe(0);
  });

  it('모자 방울은 한 덩이로 돈다', () => {
    const g = geo('mage', 'PropB'), pos = g.getAttribute('position'), root = g.getAttribute('aRoot'), seen = new Set<string>();
    for (let i = 0; i < pos.count; i++) if (pos.getX(i) > .43 && pos.getY(i) < 1.7) seen.add([root.getX(i), root.getY(i), root.getZ(i), root.getW(i)].join());
    expect(seen.size).toBe(1);
  });

  it('외곽선은 본체와 같은 자리에서 똑같이 휜다', () => {
    const src = parts('sword').find((p) => p.name === 'Hair')!.geo, mesh = new THREE.Mesh(src, toonMaterial(0xffffff));
    addOutline(mesh, .02, 'sword');
    const shell = (mesh.getObjectByName('outline') as THREE.Mesh).geometry;
    expect(bakeWind(src, 'sword', 'Hair', shell)).toBe(true);
    const key = (g: THREE.BufferGeometry, i: number) => new THREE.Vector3().fromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute, i).toArray().join();
    const all = (g: THREE.BufferGeometry, i: number) => ['aRoot', 'aLift'].flatMap((n) => { const a = g.getAttribute(n); return [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)]; });
    const at = new Map<string, number[]>();
    for (let i = src.getAttribute('position').count - 1; i >= 0; i--) at.set(key(src, i), all(src, i));
    for (let i = 0; i < shell.getAttribute('position').count; i++) expect(all(shell, i)).toEqual(at.get(key(shell, i)));
  });

  it('바람이 0이면 셰이더가 쓰는 값이 모두 0이고, 떨림은 초당 12장으로 끊긴다', () => {
    const w = createWind();
    blow(w, .8, 1.01, 0x123456);
    const a = w.uWind.value.clone();
    expect(a.x).toBe(.8);
    expect(w.uKi.value.getHex()).toBe(0x123456);
    blow(w, .8, 1.07);
    expect(w.uWind.value.y).toBe(a.y);
    blow(w, .8, 1.09);
    expect(w.uWind.value.y).toBeGreaterThan(a.y);
    blow(w, 0, 5);
    expect(w.uWind.value.toArray()).toEqual([0, 0, 0]);
    blow(w, NaN, NaN);
    expect(w.uWind.value.x).toBe(0);
  });

  it('기운이 터질 때와 내지르는 순간에 가장 세다', () => {
    expect(auraGust(0)).toBe(0);
    let peak = 0, when = 0;
    for (let k = 0; k <= 1; k += .005) { const g = auraGust(k); expect(g).toBeGreaterThanOrEqual(0); if (g > peak) { peak = g; when = k; } }
    expect(when).toBeGreaterThanOrEqual(IGNITE_BURST);
    expect(when).toBeLessThan(IGNITE_BURST + .05);
    expect(peak).toBeLessThan(1.3);
    expect(auraGust(1)).toBeCloseTo(strikeGust(-1), 1);
    expect(strikeGust(0)).toBeGreaterThan(strikeGust(.3));
  });

  it('배우마다 제 바람을 갖고, 바람이 없는 부품의 외곽선과 다른 배우는 건드리지 않는다', () => {
    const bone = new THREE.Bone(), skin = (name: string, bake: boolean) => {
      const g = new THREE.BoxGeometry(), n = g.getAttribute('position').count;
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(n * 4).fill(0), 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Array(n * 4).fill(.25), 4));
      if (bake) for (const a of ['aRoot', 'aLift']) g.setAttribute(a, new THREE.Float32BufferAttribute(new Array(n * 4).fill(1), 4));
      const m = new THREE.SkinnedMesh(g, toonMaterial(0xffffff));
      m.material.name = name;
      m.material.defines = { ...m.material.defines, INK_HAIR: 1 };
      m.bind(new THREE.Skeleton([bone]));
      addOutline(m, .02, 'sword');
      if (bake) for (const a of ['aRoot', 'aLift']) (m.getObjectByName('outline') as THREE.Mesh).geometry.setAttribute(a, g.getAttribute(a));
      return m;
    };
    const build = () => new THREE.Group().add(hair.clone(), body.clone());
    const hair = skin('Hair', true), body = skin('Skin', false);
    const shell = (g: THREE.Object3D, i: number) => (g.children[i].getObjectByName('outline') as THREE.Mesh).material as THREE.Material;
    const fill = (g: THREE.Object3D, i: number) => (g.children[i] as THREE.Mesh).material as THREE.Material;
    const one = build(), two = build(), a = createWind(), b = createWind(), plain = shell(one, 1);
    wearWind(one, a);
    wearWind(two, b);
    const uniforms = (m: THREE.Material) => { const s = { uniforms: {} as Record<string, unknown>, vertexShader: 'void main() {}', fragmentShader: '' }; m.onBeforeCompile(s as never, null as never); return s; };
    expect(uniforms(fill(one, 0)).uniforms.uWind).toBe(a.uWind);
    expect(uniforms(shell(one, 0)).uniforms.uWind).toBe(a.uWind);
    expect(uniforms(fill(two, 0)).uniforms.uWind).toBe(b.uWind);
    expect(uniforms(shell(two, 0)).uniforms.uWind).toBe(b.uWind);
    // 안 움직이는 부품의 껍데기는 모두가 나눠 쓰는 재질 그대로
    expect(shell(one, 1)).toBe(plain);
    expect(shell(two, 1)).toBe(plain);
    expect(uniforms(plain).uniforms.uWind).toBeUndefined();
    // 셰이더는 배우끼리 나눠 쓴다
    expect(fill(two, 0)).not.toBe(fill(one, 0));
    expect(fill(two, 0).customProgramCacheKey()).toBe(fill(one, 0).customProgramCacheKey());
    expect(fill(two, 0).defines).toEqual(fill(one, 0).defines);
    expect(fill(one, 0).customProgramCacheKey()).not.toBe(fill(one, 1).customProgramCacheKey());
    expect(uniforms(fill(two, 0)).vertexShader.match(/attribute vec4 aRoot/g)).toHaveLength(1);
  });
});
