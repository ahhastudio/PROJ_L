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
    if (o instanceof T.InstancedMesh && !o.count && o.instanceMatrix.count) { o.count = 1; undo.push(() => { o.count = 0; }); }
    const g = (o as T.Mesh).geometry as T.InstancedBufferGeometry | undefined;
    if (g?.isInstancedBufferGeometry && g.instanceCount === 0) { g.instanceCount = 1; undo.push(() => { g.instanceCount = 0; }); }
    for (const child of o.children) visit(child);
  };
  visit(scene);
  return () => { for (const f of undo) f(); };
}
