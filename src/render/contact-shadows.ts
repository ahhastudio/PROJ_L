// 마당의 주연과 고정 소품 발밑. 바닥의 긴 태양 그림자와 별개로 닿은 자리만 눌러 준다.
// origin 바로 아래의 물체를 한 번에 그린다. 카메라 때문에 숨긴 집, 점프한 배우는 제외한다.
import * as T from 'three';

interface Footprint {
  object: T.Object3D;
  width: number;
  depth: number;
}

export class ContactShadows {
  private readonly footprints: Footprint[] = [];
  private readonly matrix = new T.Matrix4();
  private mesh?: T.InstancedMesh;

  add(object: T.Object3D, width: number, depth = width): void {
    this.footprints.push({ object, width, depth });
  }

  update(origin: T.Group, height: number): void {
    if (!this.footprints.length) return;
    let mesh = this.mesh;
    if (!mesh || mesh.instanceMatrix.count < this.footprints.length) {
      const geo = mesh?.geometry ?? new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
      const mat = mesh?.material ?? new T.ShaderMaterial({
        transparent: true, depthWrite: false,
        vertexShader: `
          #include <common>
          #include <logdepthbuf_pars_vertex>
          varying vec2 disc;
          varying float weight;
          void main(){
            disc = position.xz;
            weight = instanceMatrix[1].y;
            #include <begin_vertex>
            #include <project_vertex>
            #include <logdepthbuf_vertex>
          }`,
        fragmentShader: `
          #include <logdepthbuf_pars_fragment>
          varying vec2 disc;
          varying float weight;
          void main(){
            #include <logdepthbuf_fragment>
            float d = dot(disc,disc);
            float core = 1. - smoothstep(.09,.34,d);
            float soft = 1. - smoothstep(.0,1.,d);
            gl_FragColor = vec4(.022,.012,.054,weight*(.19*core+.34*soft));
            #include <colorspace_fragment>
          }`,
      });
      if (mesh) { mesh.removeFromParent(); mesh.dispose(); }
      mesh = this.mesh = new T.InstancedMesh(geo, mat, T.MathUtils.ceilPowerOfTwo(this.footprints.length));
      mesh.name = 'yard-contact-shadows';
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.renderOrder = -2;
      origin.add(mesh);
    }
    mesh.count = 0;
    const strength = 1 - T.MathUtils.smoothstep(height, 42, 85);
    if (strength > 0) for (const {object, width, depth} of this.footprints) {
      const p = object.position;
      if (!object.visible || object.parent !== origin || p.y > 1 || p.y < -.1) continue;
      const alpha = strength * (1 - T.MathUtils.smoothstep(p.y, 0, 1));
      this.matrix.makeScale(width, alpha, depth).setPosition(p.x, .055, p.z);
      mesh.setMatrixAt(mesh.count++, this.matrix);
    }
    mesh.visible = mesh.count > 0;
    if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
  }
}
