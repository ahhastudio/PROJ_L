import * as T from 'three';

/** 로딩 중에만 쓰는 장면을 버려도 프로그램은 남도록, 프로그램당 대표 재질 하나만 컴파일한다.
 * 실제 재질은 평소처럼 dispose한다. 복사본은 그리지 않고 형상이나 장면을 보관하지 않는다. */
export class PreloadPrograms {
  private readonly kept = new Map<number, T.Material>();
  private readonly permanent = new Set<T.Material>();
  private readonly geometry = new Set<T.BufferGeometry>();

  constructor(scene: T.Scene) {
    scene.traverse(o => {
      const { geometry, material: m } = o as T.Mesh;
      if (geometry) this.geometry.add(geometry);
      if (Array.isArray(m)) m.forEach(v => this.permanent.add(v));
      else if (m) this.permanent.add(m);
    });
  }

  /** 원본을 컴파일한 직후 같은 조명, 그림판과 형상으로 등록한다. */
  keep(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.Camera): void {
    const samples = new T.Group();
    scene.traverse(o => {
      const m = (o as T.Mesh).material;
      if (!m) return;
      for (const material of Array.isArray(m) ? m : [m]) {
        if (this.permanent.has(material)) continue;
        const state = renderer.properties.get(material) as { currentProgram?: { id: number } };
        const id = state.currentProgram?.id;
        if (id === undefined || this.kept.has(id)) continue;
        const copy = material.clone();
        if (material.defines) copy.defines = { ...material.defines };
        const key = material.customProgramCacheKey();
        copy.customProgramCacheKey = () => key;
        copy.onBeforeCompile = material.onBeforeCompile;
        if (copy instanceof T.ShaderMaterial && !copy.lights) copy.uniforms = {};
        this.kept.set(id, copy);
        // 원본의 스키닝, 인스턴싱, 형상 속성을 빌린다. 실제 장면의 부모나 자식은 바꾸지 않는다.
        const sample = Object.create(o) as T.Mesh;
        sample.children = [];
        sample.parent = samples;
        sample.material = copy;
        // add를 쓰면 원본에서 물려받은 added 이벤트도 호출된다.
        samples.children.push(sample);
      }
    });
    if (!samples.children.length) return;
    renderer.compile(samples, camera, scene);
    // 컴파일에만 필요한 콜백과 캔버스 그림이 임시 장면을 붙잡지 않게 한다.
    for (const sample of samples.children) {
      const copy = (sample as T.Mesh).material as T.Material;
      copy.onBeforeCompile = T.Material.prototype.onBeforeCompile;
      if (copy instanceof T.MeshBasicMaterial || copy instanceof T.MeshToonMaterial || copy instanceof T.SpriteMaterial) copy.map = null;
    }
  }

  /** 임시 이펙트가 실제 배우와 공유하는 형상과 재질은 유지한다. */
  releaseTemporary(...roots: T.Object3D[]): void {
    const paints = new Set<T.Material>(), shapes = new Set<T.BufferGeometry>();
    for (const root of roots) root.traverse(o => {
      const { geometry, material } = o as T.Mesh;
      if (geometry && !this.geometry.has(geometry)) shapes.add(geometry);
      if (material) for (const m of Array.isArray(material) ? material : [material]) {
        if (!this.permanent.has(m)) paints.add(m);
      }
      if (o instanceof T.InstancedMesh) o.dispose();
    });
    for (const g of shapes) g.dispose();
    for (const m of paints) m.dispose();
  }

  /** 게임으로 넘기기 전 임시 목록은 비운다. 준비가 실패했거나 컨텍스트를 잃으면 캐시도 비운다. */
  finish(canvas: HTMLCanvasElement): void {
    this.permanent.clear(); this.geometry.clear();
    canvas.addEventListener('webglcontextlost', () => this.dispose(), { once: true });
  }

  dispose(): void {
    for (const m of this.kept.values()) m.dispose();
    this.kept.clear();
    this.permanent.clear(); this.geometry.clear();
  }
}
