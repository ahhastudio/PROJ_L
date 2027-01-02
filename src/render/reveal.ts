import * as T from 'three';

const bright = (o: T.Object3D): boolean => { let lit = false; o.traverse(x => { lit ||= (x as T.Light).isLight; }); return lit; };

/** 숨은 것, 화면 밖, 아직 하나도 없는 무리까지 모두 그려지게 한다. 빛은 켜고 끄면 셰이더가 모두 바뀌므로 그대로 둔다. 되돌리는 함수를 준다. */
export function reveal(scene: T.Object3D): () => void {
  const undo: (() => void)[] = [];
  const visit = (o: T.Object3D): void => {
    if (!o.visible) {
      if (bright(o)) return;
      o.visible = true; undo.push(() => { o.visible = false; });
    }
    if (o.frustumCulled) { o.frustumCulled = false; undo.push(() => { o.frustumCulled = true; }); }
    // 셰이더와 버퍼는 한 삼각형, 한 인스턴스만 그려도 준비된다. 여러 재질의 구간은 모두 유지한다.
    if (o instanceof T.InstancedMesh && o.count !== 1 && o.instanceMatrix.count) {
      const count = o.count;
      const sphere = o.boundingSphere; o.count = 1;
      // 하나만 그리는 동안 잰 범위가 남으면, 그 하나가 화면을 벗어날 때 전부 사라진다
      undo.push(() => { o.count = count; o.boundingSphere = sphere; });
    }
    const g = (o as T.Mesh).geometry as T.InstancedBufferGeometry | undefined;
    if (g?.isInstancedBufferGeometry && g.instanceCount !== 1) {
      const count = g.instanceCount;
      g.instanceCount = 1; undo.push(() => { g.instanceCount = count; });
    }
    if (g && !g.groups.length && g.drawRange.count > 3) {
      const count = g.drawRange.count;
      g.drawRange.count = 3; undo.push(() => { g.drawRange.count = count; });
    }
    for (const child of o.children) visit(child);
  };
  visit(scene);
  return () => { for (const f of undo) f(); };
}
