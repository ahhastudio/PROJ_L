// Break the silhouette itself. Body, ink shell and shadow deform from the same rest
// coordinates, so the broken ends are solid even when the player looks straight down.
import * as THREE from 'three';

const BEND = /* glsl */ `
uniform vec3 uRail; // wear, seed, fresh impact
uniform vec2 uAlong;
varying vec3 vWood;
float knot(float x) { return fract(sin(x * 53.21 + uRail.y * 13.7) * 4375.13); }
void bendRail(vec3 rest, inout vec3 shape) {
  float x = dot(rest.xz, uAlong);
  float wear = uRail.x;
  vWood = vec3(x, rest.y, 0.);
  if (wear < .16) return;
  // A breach grows from one off-centre impact. Adjacent stakes share the
  // larger bend but lose their tips individually. Keep both feet planted.
  float hit = (knot(12.) - .5) * .96;
  float d = abs(x-hit);
  float piece = floor(x * 5.8 + .5);
  float seed = knot(piece + 30.);
  float reach = min(1., d * .95);
  float first = .36 + reach * .39 + seed * .24;
  float snap = smoothstep(first, first + .075, wear);
  float crushed = smoothstep(.68 + reach * .18, 1., wear) * (1. - .82 * reach);
  float lost = snap * (.22 + .31 * knot(piece + 8.));
  lost = mix(lost, .84 + .06 * seed, crushed * (1. - .36 * reach));
  float tip = smoothstep(.83, 1.06, rest.y);
  float cut = snap * (.023 + .066 * seed) * tip;
  float bend = smoothstep(.18, .9, wear) * rest.y;
  shape.y -= rest.y * lost + cut * (1. - crushed);
  shape.xz += uAlong * (bend * .069 * sin(x * 5.6 + uRail.y) + tip * snap * (seed - .5) * .13);
  shape.xz += vec2(-uAlong.y,uAlong.x) * bend * (.09 * sin(x * 7. + uRail.y) + .12 * snap);
  vWood.z = max(snap, crushed);
}
`;

const GRAIN = /* glsl */ `
uniform vec3 uRail;
varying vec3 vWood;
float railRand(float x) { return fract(sin(x * 53.21 + uRail.y * 13.7) * 4375.13); }
vec3 scarWood(vec3 wood) {
  vec2 p = vWood.xy;
  float wear = uRail.x, snapped = vWood.z;
  float aa = clamp(.6 * max(fwidth(p.x), fwidth(p.y)), .003, .04);
  if(wear < .12 && uRail.z < .002) return wood;
  // Spindle shaped splits with a short branching cut, a shaded lip and exposed sapwood.
  float cell = floor(p.x * 2.9 + .5);
  float a = railRand(cell + 5.), b = railRand(cell + 19.);
  float grow = smoothstep(.13 + .22 * a, .52, wear);
  float side = b > .5 ? 1. : -1.;
  float y = p.y - (.84 + .17 * a);
  float x = (p.x - cell / 2.9) * side + .09 * (b - .5);
  float t = -y / (.25 + .65 * grow);
  float split = x - .038 * abs(t - .35) + .067 * smoothstep(.23,.31,t)
                 - .061 * smoothstep(.51,.55,t) + .028 * smoothstep(.7,.8,t);
  float slit = abs(split) - (.012 + .019 * grow) * (1. - smoothstep(.45,1.,t));
  float fork = abs(x + .047 + .45 * (t - .36)) - .015 * grow;
  float gap = min(slit, max(fork, .37 - t));
  float fade = grow * (1. - smoothstep(.78,1.,t)) * smoothstep(-.07,.09,t);
  float ink = (1. - smoothstep(-aa,aa,gap)) * fade;
  float rim = (1. - smoothstep(.0,.022+aa,gap)) * fade * step(.0,split);
  float chip = smoothstep(.21,.68,snapped) * smoothstep(.79,.82,p.y + .065 * sin(x * 68. + b));
  float shadow = snapped * smoothstep(.7,.79,p.y) * (1. - chip);
  float dry = smoothstep(.16,.8,wear);
  wood *= mix(vec3(1.), vec3(.66,.46,.52), dry);
  wood = mix(wood, vec3(.098,.033,.038), shadow * .85);
  wood = mix(wood, mix(vec3(.69,.27,.059),vec3(1.,.68,.24),smoothstep(.82,1.,p.y)), chip);
  wood = mix(wood, vec3(1.,.54,.18), .8 * rim);
  wood = mix(wood, vec3(.028,.009,.022), ink);
  float flash = uRail.z * (.23 + .77 * smoothstep(.0,.9,p.y));
  return mix(wood, vec3(1.,.74,.27), flash * .81);
}
`;

function bend(mat: THREE.Material, wear: THREE.Vector3, axis: THREE.Vector2, body = false): void {
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, gl) => {
    before.call(mat, shader, gl);
    shader.uniforms.uRail = { value: wear };
    shader.uniforms.uAlong = { value: axis };
    shader.vertexShader = BEND + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nbendRail(position, transformed);');
    if (body) shader.fragmentShader = GRAIN + shader.fragmentShader.replace('#include <opaque_fragment>',
      'outgoingLight = scarWood(outgoingLight);\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => `${key}|splitWood${body ? 1 : 0}`;
}

export function harmRail(rail: THREE.Mesh, seed: number, harm = 0): THREE.Vector3 {
  const wear = new THREE.Vector3(harm, seed * 1.37, 0);
  const geometry = rail.geometry;
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const { x, z } = geometry.boundingSphere!.center;
  const axis = new THREE.Vector2(-z, x).normalize();
  bend(rail.material as THREE.Material, wear, axis, true);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  bend(depth, wear, axis);
  rail.customDepthMaterial = depth;
  for (const o of rail.children) if (o.name === 'outline' && o instanceof THREE.Mesh) {
    const from = o.material as THREE.Material, own = from.clone();
    own.onBeforeCompile = from.onBeforeCompile;
    own.customProgramCacheKey = from.customProgramCacheKey;
    bend(own, wear, axis);
    o.material = own;
  }
  return wear;
}

// One draw call for all flying splinters, including when several roads are attacked together.
const CHIP_LIMIT = 64;
export class RailChips {
  private readonly pose = new THREE.Object3D();
  private readonly pool = Array.from({ length: CHIP_LIMIT }, () => ({
    x: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, t: 1, size: 0,
  }));
  private cursor = 0;
  readonly mesh: THREE.InstancedMesh;

  constructor() {
    const g = new THREE.OctahedronGeometry(1);
    const normal = g.getAttribute('normal'), colors: number[] = [];
    for (let i = 0; i < normal.count; i++) {
      const side = normal.getY(i) < 0 ? 0x65302b : normal.getX(i) > 0 ? 0xffcf72 : 0xcd672b;
      colors.push(...new THREE.Color(side).toArray());
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const mesh = this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ vertexColors: true }), CHIP_LIMIT);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0; mesh.visible = mesh.frustumCulled = false;
  }

  breakAt(b: number, radius: number, sector: number, down: boolean): void {
    const x = Math.sin(b), z = -Math.cos(b);
    for (let j = 0; j < (down ? 12 : 5); j++) {
      const c = this.pool[this.cursor++ % CHIP_LIMIT], u = (j * .618 + sector * .37) % 1;
      const v = (j * .41 + sector * .19) % 1, across = (u - .5) * 1.38;
      c.x = x * radius - z * across; c.z = z * radius + x * across;
      c.vx = -z * across * 2.8 + x * (v - .73) * 3;
      c.vz = x * across * 2.8 + z * (v - .73) * 3;
      c.vy = (down ? 2.7 : 1.65) + 2.5 * v;
      c.spin = (j % 2 ? -1 : 1) * (8 + 11 * u);
      c.size = (down ? .16 : .105) * (.6 + u);
      c.t = 0;
    }
    this.mesh.visible = true;
  }

  step(dt: number, hidden: boolean): void {
    if (!this.mesh.visible) return;
    let n = 0;
    const p = this.pose;
    for (const c of this.pool) {
      if (hidden) c.t = 1;
      if (c.t >= 1) continue;
      const t = c.t += dt, y = .61 + t * (c.vy - 9 * t);
      if (y <= 0) { c.t = 1; continue; }
      p.position.set(c.x + c.vx * t, y, c.z + c.vz * t);
      p.rotation.set(t * c.spin, c.spin + t * 5, t * 11);
      p.scale.set(.36, 1, .29).multiplyScalar(c.size * Math.min(1, y * 5));
      p.updateMatrix();
      this.mesh.setMatrixAt(n++, p.matrix);
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
