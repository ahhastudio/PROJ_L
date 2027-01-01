// 마당에 들어와 할 일 없는 마물들이 여는 춤판: 지붕 위의 미러볼, 박자마다 색이 바뀌며 마당을 도는 조명, 떠오르는 음표.
// 춤추는 수가 모이면 켜지고 흩어지면 꺼진다.
import * as THREE from 'three';
import type { Effects } from './effects';

const LIGHTS = 6, ENOUGH = 14, BALL_AT = 12.5, BALL_SIZE = 1.25, SPOT = 2.7, TAU = Math.PI * 2;
const HUES = [0xff4fa0, 0x35c8ff, 0xffd02e, 0x8f5bff, 0x4fe08a, 0xff8038];
// 이 화면은 로그 깊이로 가린다. 빠뜨리면 땅에 묻혀 안 보인다
const VERT = `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  #include <logdepthbuf_vertex>
}`;
const DEPTH = '#include <logdepthbuf_pars_fragment>\n', WRITE = '\n  #include <logdepthbuf_fragment>\n';
// 땅에 떨어진 둥근 빛(beam 0)과 미러볼에서 뻗는 빛기둥(beam 1)
const LIGHT = `${DEPTH}uniform vec3 color; uniform float strength, beam; varying vec2 vUv;
void main() {${WRITE}  float a;
  if (beam > .5) a = .24 * (.25 + .75 * vUv.y);
  else { float r = length(vUv - .5) * 2.; a = r > 1. ? 0. : r > .9 ? .85 : .5; }
  gl_FragColor = vec4(beam > .5 ? mix(vec3(1.), color, .35 + .65 * (1. - vUv.y)) : mix(color, vec3(1.), .18), a * strength);
}`;
const MIRROR = `${DEPTH}uniform float beat; varying vec2 vUv;
float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
void main() {${WRITE}  vec2 g = vUv * vec2(18., 10.), c = floor(g), f = fract(g);
  float n = h(c + floor(beat * 2.)), line = step(.1, f.x) * step(.1, f.y);
  vec3 tone = n > .82 ? vec3(1.) : n > .66 ? vec3(1., .62, .85) : n > .5 ? vec3(.55, .85, 1.) : mix(vec3(.36, .4, .58), vec3(.72, .77, .9), n * 2.);
  gl_FragColor = vec4(mix(vec3(.1, .07, .16), tone, line), 1.);
}`;

interface Lamp { mesh: THREE.Mesh; uniforms: { color: { value: THREE.Color }; strength: { value: number }; beam: { value: number } } }

export class Disco {
  private root?: THREE.Group;
  private readonly spots: Lamp[] = [];
  private readonly beams: Lamp[] = [];
  private readonly ball = { beat: { value: 0 } };
  private globe!: THREE.Mesh;
  private on = 0;
  private due = 0;
  private next = 0;
  private readonly eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly down = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private readonly dark = new THREE.Vector3(0, -1, 0);

  constructor(private readonly origin: THREE.Object3D, private readonly effects: Effects) {}

  private build(): THREE.Group {
    const root = new THREE.Group(), flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    // 꼭대기가 원점인 길이 1의 원뿔
    const cone = new THREE.CylinderGeometry(.04, 1, 1, 20, 1, true).translate(0, -.5, 0);
    const lamp = (geo: THREE.BufferGeometry, beam: number): Lamp => {
      const uniforms = { color: { value: new THREE.Color() }, strength: { value: 0 }, beam: { value: beam } };
      const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: LIGHT, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      mesh.renderOrder = 1 + beam;
      root.add(mesh);
      return { mesh, uniforms };
    };
    for (let i = 0; i < LIGHTS; i++) { this.spots.push(lamp(flat, 0)); this.beams.push(lamp(cone, 1)); }
    this.globe = new THREE.Mesh(new THREE.SphereGeometry(BALL_SIZE, 36, 20), new THREE.ShaderMaterial({ uniforms: this.ball, vertexShader: VERT, fragmentShader: MIRROR }));
    root.add(this.globe);
    root.name = 'disco';
    this.origin.add(root);
    return root;
  }

  /** dancers: 춤추는 마물의 자리(sim 좌표), beat: 춤의 박자(1이면 한 박) */
  update(dt: number, dancers: readonly { wx: number; wy: number }[], beat: number, show: boolean, camera: THREE.Camera): void {
    this.on = Math.max(0, Math.min(1, this.on + (show && dancers.length >= ENOUGH ? dt / .7 : -dt / .5)));
    if (this.root) this.root.visible = this.on > 0;
    if (this.on <= 0) return;
    const root = this.root ??= this.build(), { on, eye, look, down, at, globe } = this;
    root.updateWorldMatrix(true, false);
    root.worldToLocal(camera.getWorldPosition(eye));
    camera.getWorldDirection(look);
    const k = beat % 1, pulse = Math.exp(-4 * k), pop = 1 + .7 * Math.sin(Math.PI * on) * (1 - on);
    globe.position.set(0, BALL_AT + (1 - on) * 9, 0);
    globe.rotation.y = beat * .5;
    globe.scale.setScalar(pop + .06 * pulse);
    this.ball.beat.value = beat;
    for (let i = 0; i < LIGHTS; i++) {
      // 한 개씩 건너 반대로 돌며 안팎을 오간다. 두 박마다 옆 색으로 넘어간다
      const a = i * TAU / LIGHTS + beat * (i % 2 ? -.13 : .16), r = 9.4 + 2.6 * Math.sin(beat * .33 + i * 1.9);
      const size = SPOT * (.92 + .14 * pulse), strength = on * (.62 + .38 * pulse), hue = HUES[(i + Math.floor(beat / 2)) % HUES.length];
      const spot = this.spots[i], beam = this.beams[i];
      at.set(r * Math.sin(a), .09 + i * .004, -r * Math.cos(a));
      spot.mesh.position.copy(at); spot.mesh.scale.set(size, 1, size);
      const far = down.subVectors(at, globe.position).length(), wide = size * .9;
      down.divideScalar(far);
      beam.mesh.position.copy(globe.position); beam.mesh.quaternion.setFromUnitVectors(this.dark, down); beam.mesh.scale.set(wide, far, wide);
      // 렌즈가 빛기둥에 들어가면 화면이 통째로 물든다. 가까운 기둥은 거둔다
      const along = Math.max(0, Math.min(far, at.subVectors(eye, globe.position).dot(down)));
      const gap = at.addScaledVector(down, -along).length() - wide * along / far, clear = THREE.MathUtils.smoothstep(gap, .4, 3);
      // 색은 화면 색 그대로 쓴다
      for (const u of [spot.uniforms, beam.uniforms]) u.color.value.setHex(hue, THREE.LinearSRGBColorSpace);
      spot.uniforms.strength.value = strength; beam.uniforms.strength.value = strength * clear;
    }
    if (!dancers.length) return;
    for (this.due += dt * Math.min(34, 6 + dancers.length * .2) * on; this.due >= 1; this.due--) {
      // 눈앞에서 춤추는 쪽에서 더 자주 떠오른다
      let d = dancers[0];
      for (let t = 0; t < 5; t++) {
        d = dancers[Math.floor(Math.random() * dancers.length)];
        at.set(d.wx - eye.x, 0, -d.wy - eye.z);
        if (at.dot(look) >= 1.5 && at.length() <= 16) break;
      }
      this.effects.note(d.wx, d.wy, HUES[this.next++ % HUES.length], this.next % 3 === 0);
    }
  }
}
