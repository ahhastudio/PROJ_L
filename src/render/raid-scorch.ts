// Scorched Ground: the mage companion's burning patches drawn as burning ground.
import * as THREE from 'three';
import { BLAZE } from './shot-bodies';
import { FRAG_HEAD, FRAG_TAIL, VERT_HEAD, VERT_TAIL, uniforms } from './toon-fx';
import { SCORCH_CAPACITY } from '../sim/raid';
/** Height above the ground (m), under the raiders. */
const LIFT = 0.12;

export interface ScorchPatch { x: number; y: number; radius: number; left: number }

/** Brightness 0..1: full until the patch's last second, then fades out. */
export function scorchFade(left: number): number {
  return Math.max(0, Math.min(1, left));
}

/** Charred ground with a ragged burning edge and a few licks of flame, in the mage's colours. The flames sit in the world, so overlapping patches read as one burning field. */
function fire(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: uniforms(BLAZE), transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `${VERT_HEAD}
varying vec2 vAt; varying float vHeat;
void main() {
  vHeat = instanceColor.r;
  vec4 at = instanceMatrix * vec4(position, 1.);
  vAt = at.xz;
  vec3 q = at.xyz;
  ${VERT_TAIL.replace('vN = normalize(normalMatrix * normal);', 'vN = vec3(0., 1., 0.);')}`,
    fragmentShader: /* glsl */ `${FRAG_HEAD}
varying vec2 vAt; varying float vHeat;
void main() {
  float d = length(vUv - .5) * 2., wave = n3(vec3(vAt * .45, uTime * 1.6));
  float edge = .84 + .16 * wave;
  if (d > edge) discard;
  // Broad, twisted licks of flame rather than a fine pattern: this is seen from high above.
  vec2 at = mat2(.8, .6, -.6, .8) * vAt * .13;
  at += (vec2(n3(vec3(at * 2.3, uTime * .7)), n3(vec3(at * 2.3 + 9., uTime * .7))) - .5) * 1.5;
  float lick = n3(vec3(at * vec2(1.7, 1.), uTime * .9)), rim = smoothstep(edge - .13, edge - .03, d);
  float burn = max(smoothstep(.62, .8, lick), rim * (.6 + .5 * wave));
  vec3 col = mix(uInk, uDeep, step(.22, burn)); col = mix(col, uWarm, step(.62, burn));
  gl_FragColor = vec4(col, mix(.3, .8, step(.22, burn)) * vHeat);
  ${FRAG_TAIL}`,
  });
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
    this.mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2), fire(), SCORCH_CAPACITY);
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
