import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLASS_ORDER } from '../../src/sim/types';
import { describe, expect, it } from 'vitest';
import manifest from '../../src/render/asset-manifest.json';
import type { Anim, ManifestEntry } from '../../src/render/assets';
import { LANDMARK_BUILDERS } from '../../src/render/primitive-landmarks';
import { BUILDERS } from '../../src/render/primitive-rigs';

const ASSETS = join(import.meta.dirname, '..', '..', 'public', 'assets');
const ANIMS: Anim[] = ['idle', 'charge', 'attack', 'hit', 'death', 'walk', 'sweep', 'rest', 'sit'];
const entries = Object.entries(manifest as unknown as Record<string, ManifestEntry>);

/** glb의 JSON 덩어리. */
function glbJson(file: string): { animations?: { name: string }[]; nodes?: { name?: string }[] } {
  const b = readFileSync(file);
  const len = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + len).toString('utf8'));
}
/** glb의 애니메이션 이름들. */
const clipNames = (file: string) => (glbJson(file).animations ?? []).map((a) => a.name);

describe('asset-manifest.json', () => {
  it('모든 항목의 glb가 public/assets에 있고, 적은 클립이 그 안에 있다', () => {
    expect(entries.length).toBeGreaterThan(0);
    for (const [kind, e] of entries) {
      const file = join(ASSETS, e.url);
      expect(existsSync(file), `${kind}: ${e.url}`).toBe(true);
      const names = clipNames(e.animUrl ? join(ASSETS, e.animUrl) : file);
      for (const [anim, clip] of Object.entries(e.clips)) {
        expect(ANIMS, `${kind}.${anim}`).toContain(anim);
        expect(names, `${kind}.${anim}`).toContain(clip);
      }
      // 반복 동작과 공격·쓰러짐은 반드시 클립이 있다(맞음은 클립이 없으면 몸을 젖힌다)
      for (const anim of ['idle', 'walk', 'charge', 'sweep', 'attack', 'death'] as const) if (anim !== 'attack' || !(CLASS_ORDER as readonly string[]).includes(kind)) expect(e.clips[anim], `${kind}.${anim}`).toBeTruthy();     // 용사의 공격은 hero-pose.ts
      if (e.animUrl) expect(e.clips.rest, `${kind}.rest`).toBeTruthy();     // 용사는 노는 동작도
      expect(e.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(e.scale).toBeGreaterThan(0);
    }
  });

  it('glb 종류마다 도형 배우가 있어(불러오기에 실패하면 대신 쓴다) 라이선스 표에 파일이 적혀 있다', () => {
    const license = readFileSync(join(ASSETS, 'LICENSE.md'), 'utf8');
    for (const [kind, e] of entries) {
      expect(BUILDERS[kind] ?? LANDMARK_BUILDERS[kind], kind).toBeTypeOf('function');
      expect(license).toContain(`\`${e.url}\``);
      if (e.animUrl) expect(license).toContain(`\`${e.animUrl}\``);
    }
  });

  it('소켓·쥔 무기·빗자루가 붙는 뼈 이름이 그 glb의 노드에 있다', () => {
    for (const [kind, e] of entries) {
      const nodes = new Set((glbJson(join(ASSETS, e.url)).nodes ?? []).map((n) => n.name));
      const bones = [...Object.values(e.sockets ?? {}).map((s) => s.bone), e.weapon?.bone, e.broom?.bone].filter((b): b is string => !!b);
      for (const bone of bones) expect(nodes.has(bone), `${kind}: ${bone}`).toBe(true);
    }
  });
});
