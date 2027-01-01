// 얼어붙은 몬스터를 가둔 얼음덩이: 속은 비치고 모서리와 결은 희다. 서 있는 몸(relic-fx.ts)과 날아가는 몸(fling-bodies.ts)이 함께 쓴다.
import * as THREE from 'three';

const material = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: /* glsl */ `#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aLeft;
varying vec3 vP, vN; varying float vLeft;
void main() {
  vP = position; vN = normal; vLeft = aLeft;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
  #include <logdepthbuf_vertex>
}`,
  fragmentShader: /* glsl */ `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vP, vN; varying float vLeft;
void main() {
  vec3 a = abs(vP) * 2., n = abs(vN);
  vec2 q = n.x > .5 ? a.yz : n.y > .5 ? a.xz : a.xy;
  float edge = smoothstep(.87, .91, max(q.x, q.y)), band = fract((vP.x + vP.y + vP.z) * .9 + .2);
  float gleam = step(.42, band) * step(band, .54) + step(.6, band) * step(band, .64);
  vec3 col = mix(vec3(.36, .86, .95), vec3(.72, .98, 1.), smoothstep(-.5, .5, vP.y) * .6 + n.y * .5);
  col = mix(col, vec3(1.), max(edge, gleam * .85));
  gl_FragColor = vec4(pow(col, vec3(2.2)), clamp(mix(.3, .95, max(edge, gleam * .8)) * smoothstep(0., .2, vLeft), 0., 1.));
  #include <logdepthbuf_fragment>
  #include <colorspace_fragment>
}`,
});

export class IceBlocks {
  readonly mesh: THREE.InstancedMesh;
  private readonly left: THREE.InstancedBufferAttribute;

  constructor(private readonly max: number) {
    const geo = new THREE.BoxGeometry();
    this.left = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aLeft', this.left);
    this.mesh = new THREE.InstancedMesh(geo, material, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = 'ice-blocks';
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  clear(): void { this.mesh.count = 0; }
  /** left: 녹기까지 남은 몫 1..0 */
  add(at: THREE.Matrix4, left: number): void {
    if (this.mesh.count >= this.max) return;
    this.left.setX(this.mesh.count, left);
    this.mesh.setMatrixAt(this.mesh.count++, at);
  }
  commit(): void {
    this.mesh.visible = this.mesh.count > 0;
    if (this.mesh.visible) this.mesh.instanceMatrix.needsUpdate = this.left.needsUpdate = true;
  }
}
