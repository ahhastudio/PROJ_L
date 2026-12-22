import * as T from 'three';
import type { Stage } from './scene';
import { animateRush, driveRays, setRushTrail, SQUAD_BEAM_WIDTH, type ProjVisual } from './skill-visuals';

export const ENTER_HALL = .66, LORD_HIT = 1.25;
const { smoothstep: ease, lerp } = T.MathUtils;

// demonFacade의 닫힌 아치 앞면과 광선의 중심에서 송곳 끝까지의 거리.
const GATE_FACE = 25, TIP_LENGTH = 27;
const BEAM_HEIGHT = 12, BEAM_WIDTH = 6.4, BEAM_LENGTH = BEAM_WIDTH * 1.36;
const CONTACT = GATE_FACE + TIP_LENGTH;
const gateDistance = (tall: number) => 191 + 65 * tall;
export const STRIKE_Y = 11.8;
// 첫 충격에서 잠깐 버틴 뒤 왕좌 너머로 관통한다. 흰 화면이 될 때까지 끝단은 카메라 뒤에 둔다.
const beamZ = (h: number) => 30 - 64 * Math.min(h, 0) - 86 * Math.max(0, h - .12);
const gateFov = (tall: number) => Math.min(90, 53 + 60 * tall);
const eye = new T.Vector3(), center = new T.Vector3();

/** 추적 카메라와 광선을 함께 성문 구도에 맞추고 광선 끝에서 성 중심까지의 거리를 반환한다. */
export function frameGateApproach(stage: Stage, shot: ProjVisual, target: number): number {
  const { position, scale } = shot.group;
  const distance = Math.max(CONTACT, target + position.z);
  const k = 1 - ease(distance, CONTACT, 1700);
  if (k > 0) {
    position.set(position.x * (1 - k), lerp(position.y, 26, k), distance - target);
    const size = lerp(scale.x, BEAM_WIDTH, k);
    scale.set(size, size, lerp(scale.z, BEAM_LENGTH, k));
    if (shot.beasts) shot.beasts.group.scale.multiplyScalar(1 - k);
    const cam = stage.camera, tall = Math.max(0, 1 - cam.aspect);
    eye.set(0, 0, gateDistance(tall)).applyQuaternion(cam.quaternion);
    eye.z -= CONTACT;
    cam.position.lerp(eye.add(shot.group.getWorldPosition(center)), k);
    cam.fov = lerp(cam.fov, gateFov(tall), k);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
  return distance - TIP_LENGTH;
}

// 좁은 화면은 입구에서 광선과 마왕을 함께 잡을 거리만큼 물러났다가 피격 전에 따라붙는다.
const hallPull = (tall: number, hall: number) => 1 + tall * lerp(1.09, .57, ease(hall, 0, LORD_HIT));

function strikeDistance(tall: number, t: number): number {
  return (17 + 163 * Math.max(0, 1 - t / 3.25) ** 2) * hallPull(tall, t);
}

/** 피격 시점에 카메라를 고정한다. 이후에는 원근과 시선이 바뀌지 않도록 렌즈만 당긴다. */
export function frameStrike(cam: T.PerspectiveCamera, rotation: T.Quaternion, hall: number): void {
  const tall = Math.max(0, 1 - cam.aspect);
  // 입구에서 광선까지의 카메라 깊이를 성문 피격 때와 똑같이 맞춘다.
  // 회전한 카메라의 로컬 +Z가 광선 축과 이루는 각도를 반영한다.
  const axis = cam.position.set(0, 0, 1).applyQuaternion(rotation);
  const entry = gateDistance(tall) + (beamZ(-LORD_HIT) + 2.8 - CONTACT) * axis.z - (15.3 - BEAM_HEIGHT) * axis.y;
  const approach = Math.max(0, 1 - Math.max(0, hall) / LORD_HIT);
  const distance = strikeDistance(tall, T.MathUtils.clamp(hall, 0, LORD_HIT))
    + (entry - strikeDistance(tall, 0)) * approach ** 2;
  const magnification = hall <= LORD_HIT ? 1 : distance / strikeDistance(tall, hall);
  cam.quaternion.copy(rotation);
  cam.position.set(0, 15.3, -2.8);
  cam.translateZ(distance);
  const fov = gateFov(tall);
  cam.fov = 2 * T.MathUtils.RAD2DEG * Math.atan(Math.tan(fov * T.MathUtils.DEG2RAD / 2) / magnification);
  cam.updateProjectionMatrix();
}

export function strikeLord(shot: ProjVisual, dt: number, h: number): void {
  const speed = h < 0 ? 1 : ease(h, .08, .18);
  driveBeam(shot, dt * speed, lerp(BEAM_HEIGHT, STRIKE_Y, ease(h, -.35, .1)), beamZ(h));
  if (shot.beamImpactAge) shot.beamImpactAge.value = Math.max(0, h);
  // 피격 뒤에는 입체 광선이 화면을 채운다. 평면 잔광이 얼굴을 가리지 않게 거둔다.
  if (shot.streak) {
    shot.streak.visible = h < .55;
    shot.streak.scale.x *= 1 - ease(h, .08, .55);
  }
}

/** 합체한 광선을 그대로 빌린다. 비행 중의 나선 위상과 색은 바꾸지 않는다. */
function driveBeam(shot: ProjVisual, dt: number, y: number, z: number): void {
  shot.group.visible = true;
  shot.group.position.set(0, y, z);
  shot.group.scale.set(BEAM_WIDTH, BEAM_WIDTH, BEAM_LENGTH);
  setRushTrail(shot, 1);
  if (shot.beasts) shot.beasts.group.visible = false;
  shot.anim[0].visible = shot.anim[2].visible = true;
  shot.anim[0].rotation.z += dt * 6;
  animateRush(shot, shot.anim[0].rotation.z / 6, 1, SQUAD_BEAM_WIDTH, true);
  driveRays(shot, 1, 1);
}

/** 비행 마지막 프레임의 카메라와 광선을 성문 기준 좌표로 옮겨 이어 찍는다. */
export class CastleBreach {
  private readonly offset = new T.Vector3();
  private readonly hitAge = { value: -1 };
  private readonly hall: T.Object3D;
  private readonly crossing = new T.Group();
  private readonly restore: (() => void)[] = [];
  private readonly chips = new T.InstancedMesh(new T.DodecahedronGeometry(1), new T.MeshBasicMaterial(), 160);
  private readonly chip = new T.Object3D();

  constructor(stage: Stage, castle: T.Object3D, targetY: number, private readonly shot: ProjVisual, private readonly rotation: T.Quaternion) {
    this.hall = shot.group.parent!;
    this.crossing.add(shot.group);
    stage.scene.add(this.crossing, this.chips);
    const wake = shot.streak, tail = shot.beamTail;
    if (wake) {
      const originalScale = wake.scale.clone(), visible = wake.visible;
      this.restore.push(() => { wake.scale.copy(originalScale); wake.visible = visible; });
    }
    const head = [shot.anim[0], shot.anim[1], shot.anim[3]];
    for (const part of head) if (part) {
      const visible = part.visible;
      this.restore.push(() => { part.visible = visible; });
    }
    const impactAge = shot.beamImpactAge;
    if (impactAge) this.restore.push(() => { impactAge.value = 0; });
    if (tail) this.restore.push(() => { tail.value = 1; });
    this.chips.frustumCulled = false;
    const colors = [0x321c3b, 0xf48733, 0x643555, 0xffe789, 0x201527];
    for (let i = 0; i < this.chips.count; i++) this.chips.setColorAt(i, new T.Color(colors[i % colors.length]));
    // 성문의 외벽, 석상과 외곽선을 같은 구멍으로 관통한다. 공유 재질은 건드리지 않는다.
    castle.updateWorldMatrix(true, true);
    castle.traverse(o => {
      if (!(o instanceof T.Mesh)) return;
      const original: T.Material = o.material, m = original.clone();
      // 무너지는 성문과 구멍이 같이 움직이게 피격 전 석재의 위치를 고정한다.
      const stone = o.matrixWorld.clone();
      stone.elements[12] += stage.focusX;
      stone.elements[14] += targetY - stage.focusY;
      o.material = m;
      this.restore.push(() => { o.material = original; m.dispose(); });
      m.customProgramCacheKey = () => 'gate-breach-' + original.customProgramCacheKey();
      m.onBeforeCompile = (s, renderer) => {
        original.onBeforeCompile.call(m, s, renderer);
        s.uniforms.hitAge = this.hitAge;
        s.uniforms.stone = { value: stone };
        s.vertexShader = 'uniform mat4 stone; varying vec3 wall;\n' + s.vertexShader.replace('#include <project_vertex>',
          '#include <project_vertex>\nwall=(stone*vec4(transformed,1.)).xyz-vec3(0.,26.,0.);');
        s.fragmentShader = 'varying vec3 wall; uniform float hitAge;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `
          if(hitAge>0.){
            // 충격파가 겉돌에서 안쪽으로 번진 뒤에만 해당 깊이의 돌을 깎는다.
            float depth = max(0.,${GATE_FACE.toFixed(1)}-wall.z);
            float age = hitAge - depth / 265.;
            float radius = 29.*smoothstep(.15,.42,age) + 22.*smoothstep(.38,.53,age);
            float a = atan(wall.y,wall.x);
            float d = length(wall.xy);
            float rim = 1.+.087*sin(17.*a)+.067*cos(9.*a)+.04*cos(43.*a);
            float edge = d-radius*rim;
            if(edge<0.) discard;
            float heat = 1.-smoothstep(3.,33.,depth);
            float wave = 39.*smoothstep(0.,.21,age);
            float cracks = pow(max(0.,cos(11.*a+.47*sin(.84*d+3.*a)+.8*sin(5.*a))),28.);
            cracks *= (1.-smoothstep(wave*.67,wave+1.,d/rim))*smoothstep(0.,.04,age);
            float glow = smoothstep(.02,.17,age)*(1.-smoothstep(0.,4.,edge));
            outgoingLight += vec3(1.6,.42,.045)*heat*(cracks+glow);
            outgoingLight += vec3(.9,.8,.52)*heat*glow*glow;
          }
          #include <opaque_fragment>`);
      };
    });
  }

  update(h: number, dt: number, cam: T.PerspectiveCamera, shake: number): void {
    // 도착한 프레임부터 잠시 성문이 버틴다. 균열이 열리면 광선과 카메라가 함께 가속한다.
    const release = ease(h, .13, .24);
    const dive = ease(h, .19, ENTER_HALL - .04);
    const p = T.MathUtils.clamp((h - .15) / (ENTER_HALL - .15), 0, 1);
    const z = CONTACT - 1.5 * ease(h, 0, .16) - (CONTACT + 33 - 1.5) * p * p * (2 - p);
    const tall = Math.max(0, 1 - cam.aspect), unit = lerp(1, .13, dive);
    this.crossing.position.set(0, 26, z);
    this.crossing.scale.setScalar(unit);
    driveBeam(this.shot, dt * lerp(.13, 1, release), 0, 0);
    frameStrike(cam, this.rotation, 0);
    const offset = this.offset.copy(cam.position);
    offset.y -= BEAM_HEIGHT;
    offset.z -= beamZ(-LORD_HIT);
    cam.position.set(0, 0, gateDistance(tall)).applyQuaternion(this.rotation);
    cam.position.z -= CONTACT;
    cam.position.lerp(offset, dive).multiplyScalar(unit);
    cam.position.add(this.crossing.position);
    cam.position.y += shake * Math.sin(h * 65) * 2.4 * (1 - ease(h, 0, .23));

    this.hitAge.value = h;
    this.chips.visible = h > 0;
    if (h <= 0) return;
    const chip = this.chip;
    for (let i = 0; i < this.chips.count; i++) {
      const a = i * 2.4, k = i * .618 % 1, age = Math.max(0, h - .055 - k * .17);
      const r = 4 + 11 * k + age * (62 + k * 87);
      chip.position.set(r * Math.cos(a), 26 + r * Math.sin(a) - 85 * age * age, GATE_FACE + age * (i * 37 % 108));
      const size = (1.1 + 3.4 * k) * ease(age, 0, .04) * (1 - ease(age, .23, .5));
      chip.scale.set(size, size * .58, size * 1.3).multiplyScalar(ease(chip.position.distanceTo(cam.position), 5, 16));
      chip.rotation.set(a, h * 12, a + h * 7);
      chip.updateMatrix();
      this.chips.setMatrixAt(i, chip.matrix);
    }
    this.chips.instanceMatrix.needsUpdate = true;
  }

  enterHall(): void {
    if (!this.chips.parent) return;
    this.hall.add(this.shot.group);
    this.crossing.removeFromParent();
    this.chips.removeFromParent();
    this.chips.dispose(); this.chips.geometry.dispose(); this.chips.material.dispose();
  }

  dispose(): void {
    this.enterHall();
    this.restore.forEach(f => f());
  }
}
