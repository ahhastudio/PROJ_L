// 유물이 있던 자리에 꽂혀 있는 옛 사진들과, 고양이가 막 입에 문 사진.
import * as THREE from 'three';
import { photoSpot, photoWaiting } from '../sim/relic-photos';
import type { GameData, Progress, RelicDef } from '../sim/types';
import { photoUrl } from '../ui/photo';

/** 사진과 빛기둥이 보이기 시작하는 거리(m), 물고 있는 시간(초) */
const RANGE = 260, BEAM_RANGE = 1300, HOLD = 2.6;
const WIDE = 3.4, TALL = WIDE * 1424 / 944;

const cardShader = {
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  // 들판의 사진은 언제나 실루엣이다
  fragmentShader: `uniform sampler2D art; varying vec2 vUv; void main() {
    vec4 c = texture2D(art, vUv); if (c.a < .5) discard;
    vec2 p = vec2(vUv.x, 1. - vUv.y);
    if (p.x > .053 && p.x < .947 && p.y > .035 && p.y < .924) { vec3 b = texture2D(art, vUv, 3.2).rgb; c.rgb = vec3(dot(b, vec3(.3, .59, .11))) * vec3(.38, .34, .27); }
    gl_FragColor = vec4(gl_FrontFacing ? c.rgb : vec3(.72, .56, .3), 1.);
    #include <colorspace_fragment>
  }`,
};
const beamShader = {
  vertexShader: cardShader.vertexShader,
  fragmentShader: `uniform float power; varying vec2 vUv; void main() {
    float x = 1. - abs(vUv.x * 2. - 1.); gl_FragColor = vec4(vec3(1., .86, .55) * x * x * (1. - vUv.y) * .34 * power, 1.);
  }`,
};

interface Spot { relic: RelicDef; wx: number; wy: number; card?: THREE.Mesh; beam?: THREE.Mesh }

export class FieldPhotos {
  readonly root = new THREE.Group();
  private readonly spots: Spot[];
  private readonly loader = new THREE.TextureLoader();
  private readonly quad = new THREE.PlaneGeometry(WIDE, TALL);
  private readonly ray = new THREE.PlaneGeometry(5, 46);
  private readonly power = { value: 1 };
  private readonly eye = new THREE.Vector3();
  private readonly mouth = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly lean = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.2, 0, .14));
  private readonly up = new THREE.Vector3(0, 1, 0);
  private bite?: Spot;
  private held = 0;
  private time = 0;

  constructor(parent: THREE.Object3D, data: GameData) {
    this.spots = data.relics.map(relic => ({ relic, ...photoSpot(relic, data) }));
    this.root.name = 'relic-photos';
    parent.add(this.root);
  }

  take(r: RelicDef): void { this.bite = this.spots.find(s => s.relic === r); this.held = 0; }

  private card(s: Spot): THREE.Mesh {
    if (s.card) return s.card;
    const art = this.loader.load(photoUrl(s.relic));
    art.colorSpace = THREE.SRGBColorSpace;
    s.card = new THREE.Mesh(this.quad, new THREE.ShaderMaterial({ ...cardShader, uniforms: { art: { value: art } }, side: THREE.DoubleSide }));
    this.root.add(s.card);
    return s.card;
  }
  private beam(s: Spot): THREE.Mesh {
    if (s.beam) return s.beam;
    s.beam = new THREE.Mesh(this.ray, new THREE.ShaderMaterial({ ...beamShader, uniforms: { power: this.power }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    this.root.add(s.beam);
    return s.beam;
  }

  /** head: 조종하는 고양이의 머리. 고양이를 몰지 않으면 없고 사진도 보이지 않는다. fx, fy: 화면의 중심(sim 좌표) */
  update(dt: number, p: Progress, fx: number, fy: number, head: THREE.Object3D | undefined, camera: THREE.Camera): void {
    this.time += dt; this.held += dt;
    this.power.value = .75 + .25 * Math.sin(this.time * 2.4);
    this.root.visible = !!head;
    if (!head) return;
    this.root.updateWorldMatrix(true, false);
    this.root.worldToLocal(camera.getWorldPosition(this.eye));
    for (const s of this.spots) {
      const d = Math.hypot(s.wx - fx, s.wy - fy), bite = s === this.bite && this.held < HOLD, on = d < BEAM_RANGE && photoWaiting(s.relic, p), near = bite || (on && d < RANGE);
      const yaw = Math.atan2(this.eye.x - s.wx, this.eye.z + s.wy);
      if (on) { const b = this.beam(s); b.position.set(s.wx, 23, -s.wy); b.rotation.y = yaw; }
      if (s.beam) s.beam.visible = on;
      if (near) {
        const m = this.card(s);
        if (bite) {
          // 윗변을 앞니로 물고 머리와 함께 흔들린다
          head.updateWorldMatrix(true, false);
          this.root.worldToLocal(head.localToWorld(this.mouth.set(0, -.5, 1.12)));
          head.getWorldQuaternion(this.turn);
          const k = .8 * Math.min(1, Math.max(.01, Math.min(this.held / .15, (HOLD - this.held) / .2)));
          m.scale.setScalar(k); m.quaternion.copy(this.turn);
          m.position.set(0, -(TALL / 2 - .25) * k, 0).applyQuaternion(this.turn).add(this.mouth);
        } else {
          // 땅에 비스듬히 꽂혀 살랑거린다
          m.scale.setScalar(1); m.position.set(s.wx, TALL * .47, -s.wy);
          m.quaternion.setFromAxisAngle(this.up, yaw + .12 * Math.sin(this.time * 1.3)).multiply(this.lean);
        }
      }
      if (s.card) s.card.visible = near;
    }
  }
}
