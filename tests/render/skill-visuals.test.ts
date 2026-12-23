import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BeastPack } from '../../src/render/beasts';
import { SQUAD_FIRE, SQUAD_MERGE, SQUAD_RATE, beastPhase, beastSeconds, guardianAngle } from '../../src/beast-phase';
import { CLASS_ORDER } from '../../src/sim/types';
import { CameraRig } from '../../src/render/camera';
import type { Stage } from '../../src/render/scene';
import { POWER_ART, artStage } from '../../src/attack-evolution';
import { SEED } from '../../src/shot-growth';
import { MAKERS, driveRays, setUnionArms, setUnionBody, setGrowth, arrowStroke, bindEnergy, flightEnergy, setArrowWidth, setWaveScale, slashWave, flysSlanted, waveTilt } from '../../src/render/skill-visuals';
import type { Projectile } from '../../src/sim/types';
import { makeBlast } from '../../src/render/toon-fx';
import { makeUnionBody } from '../../src/render/union-bodies';
import { GAME_DATA } from '../../src/sim/data';

vi.mock(import('../../src/render/toon'), async (original) => ({
  ...await original(),
  glowTexture: () => new THREE.CanvasTexture({} as HTMLCanvasElement),
}));

vi.mock('../../src/render/prop-assets', () => ({
  bakedProp: () => new THREE.BufferGeometry(),
}));

describe('신수 동행', () => {
  it('검사의 백호는 발사 후 검기 중앙을 따라간다', () => {
    const pack = new BeastPack();
    pack.setMembers(['sword'], ['sword']);
    const actor = pack.group.children.find(c => c.visible && c instanceof THREE.Group)!;
    pack.flank(.6, 1);
    expect(actor.position.x).toBeCloseTo(0);
  });

  it.each([2, 3])('%i인 합동기는 개방된 신수만 회전한다', n => {
    const pack = new BeastPack();
    const members = CLASS_ORDER.slice(0, n);
    pack.setMembers(members, [members[0]]);
    const actors = pack.group.children.filter(c => c instanceof THREE.Group);
    const phase = beastPhase(Infinity, n);
    pack.update(phase, 0, 0, 3, true, 2);
    const start = actors[0].position.x;
    pack.update(phase, .5, Math.PI, 3, true, 2);
    expect(actors[0].position.x * start).toBeLessThan(0);
    expect(actors.filter(actor => actor.visible && actor.children[0].visible)).toEqual([actors[0]]);
  });
});

describe('2·3인 합동기의 비행', () => {
  it.each(GAME_DATA.unions.filter((u) => u.members.length < 4).map((u) => [u.id, u.members] as const))('%s: 몸 뒤에 꼬리를 늘어뜨리지 않고, 참여한 신수의 짧은 빛 자락만 나선을 그린다', (id, members) => {
    const v = MAKERS.union(), u = v.rays!.mesh.material.uniforms, parts = v.group.children.length;
    setUnionArms(v, members);
    setUnionBody(v, id);
    // 고유한 몸 말고는 더 붙는 것이 없다
    expect(v.group.children.length).toBe(parts + 1);
    // 마당에서는 자락도 나오지 않는다
    driveRays(v, 1, 1);
    expect(v.rays!.mesh.visible).toBe(false);
    driveRays(v, 1, 1, true);
    expect(v.rays!.mesh.visible).toBe(true);
    expect(u.uLong.value).toBeLessThan(10);
    expect(u.uForm.value).toBe(0);
    const on = (u.uHead.value as THREE.Vector4[]).map((h) => h.w > 0);
    expect(on).toEqual(CLASS_ORDER.map((c) => members.includes(c)));
  });
});

describe('4인 합동기의 회오리와 색 광선', () => {
  const FLOOR = 3.35, ORBIT = 4.85;
  const run = (pack: BeastPack, s: number) => {
    const spin = Math.max(0, s - SQUAD_MERGE) * (6 / SQUAD_RATE);
    pack.update(beastPhase(s, 4, true), s / SQUAD_RATE, spin, ORBIT, true, undefined, FLOOR);
    return { spin, at: CLASS_ORDER.map((c) => pack.at(c)!.clone()) };
  };

  it('네 신수가 튀지 않고 이어 돌며 땅에 묻히지 않고 광선의 네 팔 자리로 모인다', () => {
    const pack = new BeastPack();
    pack.setMembers(CLASS_ORDER, CLASS_ORDER);
    const end = beastSeconds(4, true), step = SQUAD_RATE / 60;
    let last = run(pack, 0).at;
    for (let s = step; s < end + .5; s += step) {
      const { at } = run(pack, s);
      at.forEach((p, i) => {
        expect(p.distanceTo(last[i]), `${CLASS_ORDER[i]} ${s.toFixed(2)}`).toBeLessThan(4);      // 각도가 끊겨 튀면 9m 넘게 움직인다
        expect(p.y + FLOOR, `${CLASS_ORDER[i]} ${s.toFixed(2)}`).toBeGreaterThan(.5);
      });
      last = at;
    }
    const { at, spin } = run(pack, end);
    at.forEach((p, i) => {
      const a = guardianAngle(i, 4) + spin;
      expect(p.x).toBeCloseTo(Math.cos(a) * ORBIT);
      expect(p.y).toBeCloseTo(Math.max(.9 - FLOOR, Math.sin(a) * ORBIT));
    });
  });

  it('색 광선은 신수가 돌기 시작할 때 꼬리에서 풀려나와 에너지파를 감고, 고유 몸이 있는 합동기에는 나오지 않는다', () => {
    const v = MAKERS.union(), rays = v.rays!, u = rays.mesh.material.uniforms;
    v.beasts!.setMembers(CLASS_ORDER, CLASS_ORDER);
    run(v.beasts!, SQUAD_MERGE);
    driveRays(v, 0, 0);
    expect(rays.mesh.visible).toBe(false);
    const { at } = run(v.beasts!, SQUAD_FIRE);
    driveRays(v, beastPhase(SQUAD_FIRE, 4, true).light, 0);
    expect(rays.mesh.visible).toBe(true);
    (u.uHead.value as THREE.Vector4[]).forEach((h, i) => {
      expect(Math.cos(h.x) * h.y).toBeCloseTo(at[i].x);
      expect(Math.sin(h.x) * h.y).toBeCloseTo(at[i].y);
    });
    driveRays(v, 1, 1);
    expect(u.uForm.value).toBe(1);
    // 마왕에게 닿은 뒤에는 얼굴을 가리지 않게 거둔다
    v.beamImpactAge!.value = .5;
    driveRays(v, 1, 1);
    expect(rays.mesh.visible).toBe(false);
    v.beamImpactAge!.value = 0;
    v.body = makeUnionBody('sword_mage')!;
    driveRays(v, 1, 1);
    expect(rays.mesh.visible).toBe(false);
  });
});

describe('일반 모드 공격력 이펙트', () => {
  it.each(CLASS_ORDER)('%s의 첫 공격력 노드만 5·10레벨에 단계를 바꾼다', cls => {
    const id = POWER_ART[cls].node;
    expect(GAME_DATA.nodes.find(n => n.id === id)).toMatchObject({ branch: cls, maxLevel: 10 });
    const others = Object.fromEntries(GAME_DATA.nodes.filter(n => n.id !== id).map(n => [n.id, n.maxLevel]));
    expect(artStage(cls, others)).toBe(0);
    expect([0, 4, 5, 9, 10].map(lv => artStage(cls, { [id]: lv }))).toEqual([0, 0, 1, 1, 2]);
  });

  it.each(['sword', 'archer', 'mage'] as const)('%s: 강해져도 새 조각을 붙이지 않고 같은 몸이 자라며, 풀에서 다시 꺼내면 처음 모습으로 돌아온다', cls => {
    const v = MAKERS[cls]();
    const parts = v.group.getObjectsByProperty('isMesh', true) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[];
    const grown = parts.filter(o => o.material.uniforms?.uForce);
    expect(grown.length).toBeGreaterThan(1);
    const seen = () => grown.map(o => ['uForce', 'uReach', 'uStage', 'uSpirit'].map(k => o.material.uniforms[k].value));
    setGrowth(v, { force: .8, reach: .6, stage: 2, spirit: 1 });
    // 신수의 몫은 신수가 깃드는 순간(SpiritFusion)에 더해진다
    for (const one of seen()) expect(one).toEqual([.8, .6, 2, 0]);
    setGrowth(v, SEED);
    for (const one of seen()) expect(one).toEqual([0, 0, 0, 0]);
    expect(v.group.getObjectsByProperty('isMesh', true)).toHaveLength(parts.length);
  });
});

describe('공격 이펙트', () => {
  it('검기의 너비는 어디서 보아도 판정 폭 그대로이고, 높이와 깊이는 앞을 가리지 않는 데서 멈춘다', () => {
    const wave = MAKERS.sword();
    let tall = 0;
    for (const [width, view] of [[2, 1], [5, 2.4], [21, 2.4], [60, 2.4]]) {
      setWaveScale(wave, width, 1, view, 1.5);
      expect(wave.group.scale.x).toBeCloseTo(width);
      expect(wave.group.scale.y).toBeGreaterThanOrEqual(tall);
      expect(wave.group.scale.y).toBeLessThan(5.8 * 2.4 ** .4 + .01);
      expect(wave.group.scale.z).toBeLessThanOrEqual(5.5);
      tall = wave.group.scale.y;
    }
  });

  it.each(['sword', 'priest', 'archer', 'mage'] as const)('%s 남은 힘은 빛만 바꾸며 재사용하면 복구된다', cls => {
    const v = MAKERS[cls]();
    bindEnergy(v);
    const size = v.group.scale.clone();
    const shader = v.group.getObjectsByProperty('isMesh', true).find(o =>
      (o as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material.uniforms?.uEnergy) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const u = shader.material.uniforms.uEnergy;
    expect(flightEnergy(v, 1, 0)).toBe(1);
    flightEnergy(v, 0, 0.1);
    expect(u.value).toBeGreaterThan(0);
    expect(u.value).toBeLessThan(1);
    flightEnergy(v, 0, 1);
    expect(u.value).toBeCloseTo(0);
    expect(v.group.scale).toEqual(size);
    bindEnergy(v);
    expect(u.value).toBe(1);
  });

  it('검사·마법사·성직자 등불은 확대와 흔들림 중에도 받침이 땅 위에 남는다', () => {
    const lamp = makeUnionBody('sword_mage_priest')!;
    const visual = new THREE.Group();
    visual.add(lamp.group);
    const base = lamp.group.children[0].children[0] as THREE.Mesh;
    const point = new THREE.Vector3();
    for (const scale of [1, Math.sqrt(2.4), 3]) {
      visual.scale.setScalar(scale);
      visual.position.y = lamp.minHeight!(scale);
      for (const tilt of [-0.65, 0, 0.65]) {
        visual.rotation.set(0.25, 0, tilt, 'YXZ');
        for (const t of [0, Math.PI / 8, 3 * Math.PI / 8]) {
          lamp.update(t, 0);
          visual.updateMatrixWorld(true);
          const pos = base.geometry.attributes.position;
          let y = Infinity;
          for (let i = 0; i < pos.count; i++) y = Math.min(y, point.fromBufferAttribute(pos, i).applyMatrix4(base.matrixWorld).y);
          expect(y - 0.07 * scale).toBeGreaterThan(0.29);
        }
      }
    }
    expect(makeUnionBody('sword_archer_mage')!.minHeight).toBeUndefined();
  });

  it('회오리는 양 끝에서 사라지는 띠가 회전하고, 바닥에서 위로 넓어진다', () => {
    const body = makeUnionBody('sword_archer')!;
    const ribbons = body.group.children.filter(o => o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial) as THREE.Mesh[];
    expect(ribbons.length).toBeGreaterThan(1);
    for (const ribbon of ribbons) {
      const pos = ribbon.geometry.getAttribute('position');
      const row = pos.count / 2;
      const at = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, i);
      expect(at(0).distanceTo(at(row))).toBeCloseTo(0);
      expect(at(row - 1).distanceTo(at(pos.count - 1))).toBeCloseTo(0);
      expect(at(0).y).toBeLessThan(at(row - 1).y);
      expect(Math.hypot(at(0).x, at(0).z)).toBeLessThan(Math.hypot(at(row - 1).x, at(row - 1).z));
    }
    body.update(0, 0);
    const angle = ribbons[0].rotation.y;
    body.update(0.1, 2);
    expect(ribbons[0].rotation.y).not.toBe(angle);
  });

  it('성직자의 공격 폭은 넓어져도 별의 가로세로 비율은 일정하다', () => {
    const wave = MAKERS.priest();
    for (const width of [3, 6.5, 3]) {
      setWaveScale(wave, width, 1, 1.8, 1.2);
      const seal = wave.anim[0].getWorldScale(new THREE.Vector3());
      expect(seal.x).toBeCloseTo(seal.y);
      expect(wave.group.scale.x).toBeCloseTo(width);
    }
  });

  it('강화한 화살을 풀에서 다시 꺼내 쓸 때 폭과 높이가 돌아온다', () => {
    const v = MAKERS.archer();
    const arrow = v.anim[1], height = v.height;
    setArrowWidth(v, 3);
    expect(arrow.scale.x).toBeGreaterThan(1);
    expect(v.height).toBeGreaterThan(height);
    setArrowWidth(v, 0.5);
    expect(arrow.scale.toArray().map(n => +n.toFixed(6))).toEqual([1, 1, 1.25]);
    expect(v.height).toBe(height);
  });

  it('화살의 몸과 바람 고리는 화살 안에 있어 함께 꺾이고, 지나온 자취만 밖에 남는다', () => {
    const v = MAKERS.archer(), painted = (v.group.getObjectsByProperty('isMesh', true) as THREE.Mesh[]).filter(o => o.material instanceof THREE.ShaderMaterial && o !== v.bolt!.trail);
    expect(painted.length).toBeGreaterThan(0);
    for (const o of painted) {
      let up: THREE.Object3D | null = o;
      while (up && up !== v.anim[1]) up = up.parent;
      expect(up).toBe(v.anim[1]);
    }
  });

  it('범위를 넓히기 전의 화살은 곧게 날고 자취도 남기지 않는다', () => {
    const v = MAKERS.archer(), p = { d: 0, x: 0, slope: 0 } as Projectile;
    for (let i = 0; i < 60; i++) {
      p.d = i * 3;
      expect(arrowStroke(v, p, 185, true, 0, i / 60)).toBe(0);
      expect(v.anim[1].rotation.y).toBeCloseTo(0);
      expect(v.bolt!.trail.visible).toBe(false);
    }
  });

  it.each([.9, 1.7, 4.5])('넓힌 화살은 번개처럼 꺾는다: 폭 %f m에서 0.2초 안에 반대쪽을 찍고, 한 획의 절반은 곧게 난다', (span) => {
    const v = MAKERS.archer(), p = { d: 0, x: 0, slope: 0 } as Projectile, at: number[] = [];
    for (let i = 0; i < 90; i++) { p.d = i * 185 / 60; at.push(arrowStroke(v, p, 185, true, span, i / 60)); }
    expect(v.bolt!.trail.visible).toBe(true);
    const turns = at.map((x, i) => (Math.abs(x) > span * .9 && Math.sign(x) !== Math.sign(at.slice(0, i).reverse().find((q) => Math.abs(q) > span * .9) ?? 0) ? i : -1)).filter((i) => i >= 0);
    expect(turns.length).toBeGreaterThan(6);
    for (let i = 1; i < turns.length; i++) expect((turns[i] - turns[i - 1]) / 60).toBeLessThan(.2);
    const still = at.filter((x, i) => i && Math.abs(x - at[i - 1]) < span * .05).length;
    expect(still / at.length).toBeGreaterThan(.3);
  });

  it('화살의 좌우 흔들림 폭은 span 인자를 따르고 비행 시간에 따라 바뀐다', () => {
    for (const span of [0.8, 2]) {
      const v = MAKERS.archer();
      const p = { d: 0, x: 0, slope: 0 } as Projectile;
      let widest = 0;
      const seen = new Set<number>();
      for (let i = 0; i < 60; i++) {
        p.d = i * 0.5;
        const off = arrowStroke(v, p, 60, false, span, i * 0.2);
        seen.add(Math.round(off * 1000));
        widest = Math.max(widest, Math.abs(off));
      }
      expect(widest).toBeCloseTo(span);
      expect(seen.size).toBeGreaterThan(3);
      expect(v.anim[1].rotation.y).not.toBe(0);
    }
  });

  it('화살, 불덩이, 폭발은 가려짐을 검사하되 잉크 후처리에 깊이를 남기지 않는다', () => {
    for (const obj of [MAKERS.archer().group, MAKERS.mage().group, makeBlast().ball]) {
      obj.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        expect(child.material.depthTest).toBe(true);
        expect(child.material.depthWrite).toBe(false);
      });
    }
  });

  it.each([60, 900])('세로 화면에서 합동기의 중심을 따라간다 (속도 %i)', (speed) => {
    const camera = new THREE.PerspectiveCamera(55, 390 / 844, 0.1, 40000);
    const rig = new CameraRig({ camera } as Stage, GAME_DATA.balance.camera);
    rig.drama = 1;
    for (let i = 0; i < 120; i++) {
      rig.follow(0, 0, Math.PI / 4, 1 / 30, 1.2, speed);
      rig.update(1 / 30);
      if (i < 60) continue;
      camera.updateMatrixWorld();
      const center = new THREE.Vector3(0, 2.2, 0).project(camera);
      expect(Math.abs(center.x)).toBeLessThan(0.2);
    }
  });
});

describe('모으지 않고 쏜 검기', () => {
  const at = (gone: number, width = 4) => {
    const wave = MAKERS.sword();
    setWaveScale(wave, width, 1, 1); slashWave(wave, gone);
    const [lead, rise, up, drawn] = wave.slash!.value.toArray();
    return { x: wave.group.scale.x, lead, rise, up, drawn };
  };
  it('칼끝에서 작게 시작해 판정 폭까지 벌어지고, 칼이 지나간 만큼 그려진다', () => {
    expect(at(0).x).toBeLessThan(1.5);
    expect(at(30).x).toBeCloseTo(4);
    expect(at(0).drawn).toBeLessThan(.5);
    expect(at(4).drawn).toBe(1);
  });
  it('한쪽 뿔이 확실히 들려 뒤에서 봐도 문틀이 아니라 비껴 벤 획이고, 배는 앞을 찌른다', () => {
    for (const width of [2, 4]) expect(at(30, width).rise).toBeGreaterThan(at(30, width).x * .3);
    expect(at(30).lead).toBeGreaterThan(at(30).up);
    // 아주 넓어져도 하늘을 가리거나 뿔이 화면을 가로질러 뒤로 늘어지지 않는다
    expect(at(200, 21).rise).toBeLessThan(4);
    expect(at(200, 21).lead).toBeLessThanOrEqual(9);
  });
  it('짧게 눌러 쏜 실제 공격(마당용 복제)에도 적용된다', () => {
    expect(flysSlanted('yard', false)).toBe(true);
    expect(flysSlanted('normal', false)).toBe(true);
    expect(flysSlanted('follow', true)).toBe(false);
    expect(flysSlanted('raid', false)).toBe(false);
  });
  it('따라가는 검기는 기울어 나갔다가 수평으로 펴지고, 넓을수록 덜 기운다', () => {
    expect(waveTilt(2, 0)).toBeGreaterThan(.4);
    expect(waveTilt(2, 40)).toBe(0);
    expect(waveTilt(12, 0) * 12).toBeLessThan(1.2);
  });
  it('모아 쏘아 카메라가 따라갈 때는 세운 채 난다', () => {
    const wave = MAKERS.sword();
    setWaveScale(wave, 4, 1, 1); slashWave(wave, 10);
    setWaveScale(wave, 4, 1, 1.8);
    expect(wave.slash!.value.toArray()).toEqual([0, 0, 0, 1]);
  });
});
