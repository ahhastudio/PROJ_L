import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { FLING_COLORS, dyeShock } from '../../src/render/fling-bodies';
import { CLASS_COLORS } from '../../src/render/solo-launch';
import { SpiritAura } from '../../src/render/spirit-aura';
import { bindEnergy, MAKERS, setGrowth } from '../../src/render/skill-visuals';
import { JOIN, LEAP, SPIRIT_COLORS, SpiritFusion, chaseAt } from '../../src/render/spirit-fusion';

vi.mock(import('../../src/render/toon'), async (original) => ({ ...await original(), glowTexture: () => new THREE.CanvasTexture({} as HTMLCanvasElement) }));
vi.mock(import('../../src/render/toon-fx'), async (original) => ({ ...await original(), shapeTexture: () => new THREE.Texture() }));

const ages = Array.from({ length: 63 }, (_, i) => i * JOIN / 62);

describe('신수가 공격에 뛰어드는 길', () => {
  it('영웅 곁에서 출발해 한 번도 물러서지 않고 공격까지 달려간다', () => {
    const gaps = ages.map((t) => chaseAt(t).behind);
    expect(gaps[0]).toBe(1);
    expect(gaps.at(-1)).toBeCloseTo(0);
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeLessThan(gaps[i - 1]);
  });

  it('땅을 달리다가 마지막에만 뛰어오르고, 고개를 들었다 숙이며 파고든다', () => {
    for (const t of ages.filter((a) => a <= LEAP)) expect(chaseAt(t).hop).toBe(0);
    expect(chaseAt((LEAP + JOIN) / 2).hop).toBeCloseTo(1);
    expect(chaseAt(JOIN).hop).toBeCloseTo(0);
    expect(chaseAt(LEAP + .05).nose).toBeGreaterThan(0);
    expect(chaseAt(JOIN).nose).toBeLessThan(0);
  });
});

describe('합쳐진 공격에 이는 기운', () => {
  const shape = { wide: 10, lead: 6, ground: -1.2, strength: 1, energy: 1 };
  it.each(['sword', 'archer', 'mage'] as const)('%s: 합쳐지기 전에는 없고, 합쳐진 뒤에 일었다가 힘이 다하면 걷힌다', (cls) => {
    const aura = new SpiritAura(cls);
    expect(aura.mesh.visible).toBe(false);
    aura.update({ ...shape, grown: 0 });
    expect(aura.mesh.visible).toBe(false);
    aura.update({ ...shape, grown: 1 });
    expect(aura.mesh.visible).toBe(true);
    aura.update({ ...shape, grown: 1, energy: 0 });
    expect(aura.mesh.visible).toBe(false);
  });

  it('백호·청룡·주작의 색과 모양이 서로 다르다', () => {
    const look = (['sword', 'archer', 'mage'] as const).map((c) => new SpiritAura(c).mesh.material);
    expect(new Set(look.map((m) => m.vertexShader)).size).toBe(3);
    expect(new Set(look.map((m) => m.uniforms.uWarm.value.getHex())).size).toBe(3);
  });
});

describe('궁수 화살의 색', () => {
  const hue = (hex: number) => new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }).h * 360;
  it('청룡이 합쳐지기 전의 화살은 청룡과 한눈에 갈리는 색이다', () => {
    for (const tone of ['warm', 'deep'] as const) {
      expect(Math.abs(hue(CLASS_COLORS.archer[tone]) - hue(SPIRIT_COLORS.archer[tone])), tone).toBeGreaterThan(60);
    }
  });

  it('감전된 몸의 색은 청룡이 합쳐진 동안에만 청룡의 색이다', () => {
    dyeShock(SPIRIT_COLORS.archer);
    expect(FLING_COLORS.shock).toBe(SPIRIT_COLORS.archer);
    dyeShock(CLASS_COLORS.archer);
    expect(FLING_COLORS.shock).toBe(CLASS_COLORS.archer);
  });
});

describe('신수를 기다리는 공격', () => {
  const full = { reach: 1, force: 1, stage: 2 as const, spirit: 1 };
  const fly = (cls: 'sword' | 'archer' | 'mage') => {
    const shot = MAKERS[cls](), camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 12, 40); camera.updateMatrixWorld();
    shot.light ??= new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
    setGrowth(shot, full); bindEnergy(shot);
    const fusion = shot.fusion = new SpiritFusion(cls, shot);
    shot.lastD = 100;
    const reach = () => shot.growth!.uReach.value;
    return { shot, fusion, reach, at: (t: number) => fusion.update(shot, camera, t, -1, false) };
  };
  const paint = (shot: ReturnType<typeof fly>['shot']) => {
    const out: number[] = [];
    shot.anim[1].traverse((o) => { if (o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial && o.material.uniforms.uHot) out.push(o.material.uniforms.uHot.value.getHex(), o.material.uniforms.uWarm.value.getHex()); });
    return out;
  };

  it('화살은 청룡이 닿을 때까지 가늘고 작게 날다가, 합쳐지면 다 자란 크기보다 커진다', () => {
    const { fusion, reach, at } = fly('archer');
    fusion.launch(); at(0);
    expect([fusion.calm, fusion.lineColor !== SPIRIT_COLORS.archer.warm]).toEqual([1, true]);
    at(JOIN * .8);
    expect(fusion.swell).toBeLessThan(1);
    expect(reach()).toBeLessThan(.5);
    at(JOIN + .4);
    expect(fusion.calm).toBe(0);
    expect(fusion.swell).toBeGreaterThan(1.2);
    expect(reach()).toBe(1);
    expect(fusion.lineColor).toBe(SPIRIT_COLORS.archer.warm);
  });

  it('다시 쓰는 화살은 본래의 색과 크기로 돌아온다', () => {
    const { shot, fusion, at } = fly('archer'), own = paint(shot);
    expect(own.length).toBeGreaterThan(0);
    fusion.launch();
    expect(paint(shot)).not.toEqual(own);
    at(0); at(JOIN + .4);
    fusion.reset();
    expect(paint(shot)).toEqual(own);
    expect([fusion.calm, fusion.swell, fusion.lineColor]).toEqual([0, 1, undefined]);
  });

  it.each(['sword', 'mage'] as const)('%s의 공격은 눌러 두지 않는다', (cls) => {
    const { fusion, reach, at } = fly(cls);
    fusion.launch(); at(0); at(JOIN * .5);
    expect([fusion.calm, fusion.swell, reach(), fusion.lineColor]).toEqual([0, 1, 1, undefined]);
  });
});
