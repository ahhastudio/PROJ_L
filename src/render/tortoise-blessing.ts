import * as THREE from 'three';
import { bakedProp } from './prop-assets';
import { guardianForm } from './guardian-forms';
import { tortoiseSpirit } from './beasts';
import type { Stage } from './scene';
import type { ClassId } from '../sim/types';

type Spot = { wx: number; wy: number };
const TAU = 2 * Math.PI;
const smooth = THREE.MathUtils.smoothstep;

// 등판의 일곱 육각형을 중심으로 두 겹의 청록색 광륜과 금색 눈금을 그린다.
function shellSeal() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const g = canvas.getContext('2d')!;
  g.translate(256, 256);
  g.lineJoin = 'round';
  g.shadowColor = '#00ffda';
  g.shadowBlur = 9;
  const stroke = (color: string, width: number) => {
    g.strokeStyle = '#063969';
    g.lineWidth = width + 5;
    g.stroke();
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  };
  for (const r of [185, 221, 236]) {
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    stroke(r === 221 ? '#fbdf95' : '#7dfff0', r === 185 ? 6 : 3);
  }
  for (let i = 0; i < 36; i++) {
    g.rotate(TAU / 36);
    g.beginPath();
    g.moveTo(0, 197);
    g.lineTo(0, i % 3 ? 204 : 214);
    stroke(i % 3 ? '#69fff4' : '#fff6c3', 5);
  }
  for (let i = 0; i < 7; i++) {
    const x = i ? 110 * Math.cos(i * TAU / 6) : 0;
    const y = i ? 110 * Math.sin(i * TAU / 6) : 0;
    g.beginPath();
    for (let j = 0; j < 6; j++) {
      const a = (j + .5) * TAU / 6;
      g.lineTo(x + 56 * Math.cos(a), y + 56 * Math.sin(a));
    }
    g.closePath();
    g.fillStyle = '#0acdb842';
    g.fill();
    stroke(i ? '#68ffda' : '#fff6c3', 4);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const SEGMENTS = 18;
const up = new THREE.Vector3(0, 1, 0);

/** 수동 완충 때만 만들어 이후 시전마다 재사용한다. */
export class TortoiseBlessing {
  private readonly root = new THREE.Group();
  private readonly body = tortoiseSpirit();
  private readonly seal = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: shellSeal(), transparent: true, depthWrite: false, fog: false }));
  private readonly ground = this.seal.clone();
  private readonly beams = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 10),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { opacity: { value: 1 } },
      vertexShader: `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        varying float edge;
        void main() {
          vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.);
          vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal);
          edge = abs(dot(n, normalize(p.xyz)));
          gl_Position = projectionMatrix * p;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        varying float edge;
        uniform float opacity;
        void main() {
          #include <logdepthbuf_fragment>
          vec3 color = mix(vec3(.01, .95, .82), vec3(.96, 1., .9), smoothstep(.72, .97, edge));
          gl_FragColor = vec4(color, opacity * smoothstep(.06, .82, edge));
          #include <colorspace_fragment>
        }`,
    }), SEGMENTS * 3);
  private readonly light = new THREE.Object3D();
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly delta = new THREE.Vector3();
  private targets: readonly ClassId[] = [];
  private level = 0;
  private age = 0;

  constructor(private readonly stage: Stage) {
    if (this.body) this.root.add(this.body);
    this.root.visible = false;
    this.ground.material = this.seal.material.clone();
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = .08;
    this.seal.renderOrder = this.ground.renderOrder = 2;
    this.beams.renderOrder = 5;
    this.beams.frustumCulled = false;
    this.root.add(this.seal, this.ground, this.beams);
    stage.origin.add(this.root);
  }

  cast(level: number, targets: readonly ClassId[]): void {
    this.level = level;
    if (this.body) {
      this.body.geometry = guardianForm('priest', level, bakedProp('tortoise')!);
      this.body.material.uniforms.uLevel.value = level;
    }
    this.targets = targets;
    this.age = 0;
    this.root.visible = true;
  }

  clear(): void { this.root.visible = false; }

  update(dt: number, where: (cls: ClassId) => Spot | null): void {
    if (!this.root.visible) return;
    this.age += dt;
    const at = where('priest'), t = this.age;
    if (!at || t >= 1.45) { this.clear(); return; }
    const rise = smooth(t, 0, .22), fade = smooth(t, .8, 1.45);
    const intensity = rise * (1 - fade);
    const size = .65 + .07 * this.level;
    const eye = this.stage.camera.position;
    this.stage.place(this.root, at.wx, at.wy);
    const yaw = Math.atan2(eye.x - this.stage.origin.position.x - at.wx, eye.z - this.stage.origin.position.z + at.wy);
    this.root.rotation.y = yaw;
    const height = 1.32 + .7 * rise + .28 * t;
    if (this.body) {
      this.body.position.set(0, height, -3.9);
      this.body.rotation.y = Math.PI - .48 + .2 * t;
      this.body.scale.setScalar(.75 + .21 * rise);
      const u = this.body.material.uniforms;
      u.uTime.value = t * .6;
      u.uSweep.value = t * 1.35;
      u.uLight.value = (1 - rise) + fade * .73;
      u.uOpacity.value = intensity;
    }
    this.seal.position.set(0, height + 1.4, -6.2);
    this.seal.rotation.z = .35 * t;
    this.seal.scale.setScalar(size * (5 + 3 * rise + t));
    this.seal.material.opacity = .86 * intensity;
    this.ground.rotation.z = -t;
    this.ground.scale.setScalar(size * (2 + 4.5 * rise + t));
    this.ground.material.opacity = intensity;
    this.beams.count = 0;
    this.beams.material.uniforms.opacity.value = .95 * (1 - smooth(t, .51, .93));
    if (t >= .93) return;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    for (const cls of this.targets) {
      const end = where(cls);
      if (!end) continue;
      const x = end.wx - at.wx, z = at.wy - end.wy;
      this.from.set(0, 1.6, 0);
      for (let i = 1; i <= SEGMENTS; i++) {
        const u = i / SEGMENTS * smooth(t, 0, .45);
        this.to.set((cos*x - sin*z)*u, 1.6 + Math.sin(Math.PI*u)*1.6 - .4*u, (sin*x + cos*z)*u);
        this.delta.subVectors(this.to, this.from);
        this.light.position.lerpVectors(this.from, this.to, .5);
        const width = .027 + .025 * Math.sin(Math.PI*u);
        this.light.scale.set(width, this.delta.length() + .02, width);
        this.light.quaternion.setFromUnitVectors(up, this.delta.normalize());
        this.light.updateMatrix();
        this.beams.setMatrixAt(this.beams.count++, this.light.matrix);
        this.from.copy(this.to);
      }
    }
    this.beams.instanceMatrix.needsUpdate = true;
  }
}
