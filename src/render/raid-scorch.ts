// Scorched Ground: the mage companion's burning patches drawn as flat glowing discs on the raid ground.
import * as THREE from 'three';
import { FIRE } from './toon-fx';

/** RaidSim never keeps more patches than this. */
export const SCORCH_CAPACITY = 64;
/** Height above the ground (m), under the raiders. */
const LIFT = 0.12;

export interface ScorchPatch { x: number; y: number; radius: number; left: number }

/** Brightness 0..1: full until the patch's last second, then fades out. */
export function scorchFade(left: number): number {
  return Math.max(0, Math.min(1, left));
}

/** A disc: hot centre, deep red rim. */
function discGeometry(): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position'), colors = new Float32Array(pos.count * 3);
  const hot = new THREE.Color(FIRE.hot), deep = new THREE.Color(FIRE.deep), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    c.copy(hot).lerp(deep, Math.min(1, Math.hypot(pos.getX(i), pos.getZ(i))));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

export class RaidScorchView {
  /** One draw for every patch; never grows past SCORCH_CAPACITY. */
  readonly mesh: THREE.InstancedMesh;
  private readonly matrix = new THREE.Matrix4();
  private readonly at = new THREE.Vector3();
  private readonly size = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly shade = new THREE.Color();

  constructor(parent: THREE.Object3D) {
    this.mesh = new THREE.InstancedMesh(discGeometry(), new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }), SCORCH_CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.shade.setRGB(1, 1, 1));
    this.mesh.count = 0;
    this.mesh.renderOrder = 4;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  /** Draws the newest patches (world x, y; the scene's z is -y). time makes the glow flicker. */
  update(patches: readonly ScorchPatch[], time = 0): void {
    const n = Math.min(patches.length, SCORCH_CAPACITY), from = patches.length - n;
    for (let i = 0; i < n; i++) {
      const q = patches[from + i];
      const flicker = .88 + .12 * Math.sin(time * 13 + i * 2.3);
      this.matrix.compose(this.at.set(q.x, LIFT + i * .001, -q.y), this.turn, this.size.set(q.radius, 1, q.radius));
      this.mesh.setMatrixAt(i, this.matrix);
      const k = scorchFade(q.left) * flicker;
      this.mesh.setColorAt(i, this.shade.setRGB(k, k, k));
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.instanceColor!.needsUpdate = true;
    }
  }
}
