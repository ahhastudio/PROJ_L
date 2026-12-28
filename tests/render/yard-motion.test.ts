import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { YardMotion } from '../../src/motion/yard';
import { CLASS_ORDER, type ClassId } from '../../src/sim/types';
import { faceOf, yawnPhase } from '../../src/render/face';
import { gardenSling, readingBench, swayCrown, washday } from '../../src/render/yard-leisure';
import { addOutline, toonMaterial } from '../../src/render/toon';

function body(cls: ClassId) {
  const root = new T.Group(), pelvis = new T.Bone(), foot = new T.Bone();
  const spine = new T.Bone(), chest = new T.Bone(), head = new T.Bone();
  spine.name = 'spine_01';
  chest.name = 'spine_03';
  head.name = 'Head';
  head.rotation.y = -.12;
  root.add(pelvis);
  pelvis.add(foot, spine);
  spine.add(chest);
  chest.add(head);
  const motion = new YardMotion(cls, root);
  return { motion, head, spine, chest, pelvis, foot };
}

describe('마당에서 자세를 풀고 걷는 동작', () => {
  it.each(CLASS_ORDER)('%s의 호흡은 하체에 누적되지 않고 전투 전에 원래 뼈 자세로 돌아간다', cls => {
    const { motion, head, spine, chest, foot, pelvis } = body(cls);
    const start = head.quaternion.clone();
    for (let frame = 0; frame < 900; frame++) {
      motion.update(1/60, frame/60, frame/40, 2, frame/42, 1);
      expect(head.quaternion.angleTo(start)).toBeLessThan(.5);
    }
    expect(pelvis.quaternion.equals(new T.Quaternion())).toBe(true);
    expect(foot.quaternion.equals(new T.Quaternion())).toBe(true);
    expect(spine.quaternion.equals(new T.Quaternion())).toBe(false);
    motion.update(1/60, 15, 0, -1, 0, 0);
    expect(head.quaternion.equals(start)).toBe(true);
    expect(spine.quaternion.equals(new T.Quaternion())).toBe(true);
    expect(chest.quaternion.equals(new T.Quaternion())).toBe(true);
  });

  it('카메라 프레임 수에 상관없이 하품과 어깨가 같은 박자에 움직인다', () => {
    const sample = (fps: number) => {
      const { motion, head } = body('sword');
      for (let i=1; i<=fps; i++) motion.update(1/fps, 11+i/fps, 0, 0, 0, 0);
      return head.quaternion;
    };
    expect(faceOf({clock:12,charge:0,shot:null,resting:false})).toBe('yawn');
    expect(yawnPhase(12)).toBeGreaterThan(.3);
    expect(yawnPhase(13)).toBe(0);
    expect(sample(30).angleTo(sample(120))).toBeLessThan(.0001);
    expect(sample(60).x).toBeLessThan(-.05);
  });

  it('방위가 한 바퀴를 넘어도 시선이 반대로 튀지 않는다', () => {
    const { motion, head } = body('archer');
    motion.update(.1, 0, Math.PI-.001, 0, 0, 0);
    const start=head.quaternion.clone();
    motion.update(1/60, 0, -Math.PI+.001, 0, 0, 0);
    expect(head.quaternion.angleTo(start)).toBeLessThan(.02);
  });
});

describe('마당의 바람', () => {
  it('빨래, 해먹과 나뭇잎에만 같은 시계를 연결하고 공용 외곽선은 그대로 둔다', () => {
    const clock={value:1};
    const tree = new T.Mesh(new T.BoxGeometry(1,2,1),toonMaterial(0xffffff));
    addOutline(tree,.013);
    const bench = readingBench();
    const original = (bench.getObjectByName('outline') as T.Mesh).material;
    swayCrown(tree, clock);
    expect((tree.getObjectByName('outline') as T.Mesh).material).not.toBe(original);
    for (const m of [tree, washday(4.2,clock), gardenSling(clock)]) {
      const shell=m.getObjectByName('outline') as T.Mesh;
      for (const mat of [m.material, shell.material, m.customDepthMaterial] as T.Material[]) {
        const shader={ uniforms:{} as Record<string,T.IUniform>, vertexShader:'#include <begin_vertex>\n#include <project_vertex>' };
        mat.onBeforeCompile(shader as never, null as never);
        expect(shader.uniforms.uTime).toBe(clock);
        expect(shader.vertexShader).toContain('transformed');
        if (mat===shell.material) expect(shader.vertexShader).toContain('uOutline.x');
      }
    }
    expect((bench.getObjectByName('outline') as T.Mesh).material).toBe(original);
  });
});
