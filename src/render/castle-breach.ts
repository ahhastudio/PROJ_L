import * as T from 'three';
import { beastPhase } from '../beast-phase';
import type { Stage } from './scene';
import { animateRush, SQUAD_BEAM_WIDTH, SQUAD_ORBIT, type ProjVisual } from './skill-visuals';

export const GATE_HIT = .68, ENTER_HALL = 1.25, LORD_HIT = 1.25;
const { smoothstep: ease, lerp } = T.MathUtils;

const BEAM_HEIGHT = 12, BEAM_WIDTH = 3.5, BEAM_LENGTH = 7.35;
const beamZ = (h: number) => 30 - 64 * h - 159 * ease(h, .03, .62);

// 좁은 화면은 입구에서 광선과 마왕을 함께 잡을 거리만큼 물러났다가 피격 전에 따라붙는다.
const hallPull = (tall: number, hall: number) => 1 + tall * lerp(1.09, .57, ease(hall, 0, LORD_HIT));

/** 마지막 비행 프레임의 시선을 유지한 채 마왕의 얼굴을 향해 직선으로만 전진한다. */
export function frameStrike(cam: T.PerspectiveCamera, rotation: T.Quaternion, hall: number, fromFov = cam.fov, zoom = 1): void {
  const tall = Math.max(0, 1 - cam.aspect);
  const left = Math.max(0, 1 - hall / 3.25);
  const distance = (17 + 163 * left * left) * hallPull(tall, hall);
  cam.quaternion.copy(rotation);
  cam.position.set(0, 15.3, -2.8);
  cam.translateZ(distance);
  cam.fov = lerp(fromFov, Math.min(90, 53 + 60 * tall), zoom);
  cam.updateProjectionMatrix();
}

export function strikeLord(shot: ProjVisual, dt: number, h: number): void {
  const flare = ease(h, -.21, .06);
  driveBeam(shot, dt, BEAM_HEIGHT, beamZ(h), BEAM_WIDTH + 3.25 * flare);
  shot.group.scale.z = BEAM_LENGTH + 1.8 * flare;
  shot.group.scale.multiplyScalar(1 - ease(h, .13, .29));
  shot.group.visible = h < .29;
}

/** 합체한 광선을 그대로 빌린다. 비행 중의 나선 위상과 색은 바꾸지 않는다. */
function driveBeam(shot: ProjVisual, dt: number, y: number, z: number, size: number): void {
  shot.group.visible = true;
  shot.group.position.set(0, y, z);
  shot.group.scale.setScalar(size);
  if (shot.streak) shot.streak.visible = false;
  if (shot.beasts) shot.beasts.group.visible = false;
  shot.anim[0].visible = shot.anim[2].visible = true;
  shot.anim[0].rotation.z += dt * 6;
  animateRush(shot, shot.anim[0].rotation.z / 6, 1, SQUAD_BEAM_WIDTH);
}

/** 비행 마지막 프레임의 카메라와 광선을 성문 기준 좌표로 옮겨 이어 찍는다. */
export class CastleBreach {
  private readonly eye: T.Vector3;
  private readonly offset = new T.Vector3();
  private readonly fov: number;
  private readonly start: T.Vector3;
  private readonly size: number;
  private readonly radius = { value: 0 };
  private readonly hall: T.Object3D;
  private readonly restore: (() => void)[] = [];
  private readonly chips = new T.InstancedMesh(new T.DodecahedronGeometry(1), new T.MeshBasicMaterial(), 160);
  private readonly chip = new T.Object3D();

  constructor(stage: Stage, castle: T.Object3D, targetY: number, private readonly shot: ProjVisual, private readonly rotation: T.Quaternion) {
    const cam = stage.camera;
    this.eye = cam.position.clone();
    this.eye.x += stage.focusX;
    this.eye.z += targetY - stage.focusY;
    this.fov = cam.fov;
    this.start = shot.group.position.clone();
    this.start.z += targetY;
    this.size = shot.group.scale.x;
    this.hall = shot.group.parent!;
    stage.scene.add(shot.group, this.chips);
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
        s.uniforms.hole = this.radius;
        s.uniforms.stone = { value: stone };
        s.vertexShader = 'uniform mat4 stone; varying vec3 wall;\n' + s.vertexShader.replace('#include <project_vertex>',
          '#include <project_vertex>\nwall=(stone*vec4(transformed,1.)).xyz-vec3(0.,26.,0.);');
        s.fragmentShader = 'varying vec3 wall; uniform float hole;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `
          if(hole>0.){
            float a=atan(wall.y,wall.x);
            float edge=length(wall.xy)-hole*(1.+.087*sin(17.*a)+.045*cos(43.*a));
            if(edge<0.) discard;
            float heat=1.-.86*smoothstep(10.,90.,-wall.z);
            outgoingLight=mix(outgoingLight,vec3(1.,.36,.015),heat*(1.-smoothstep(0.,6.,edge)));
            outgoingLight=mix(outgoingLight,vec3(1.,1.,.8),heat*(1.-smoothstep(0.,2.,edge)));
          }
          #include <opaque_fragment>`);
      };
    });
  }

  update(t: number, dt: number, cam: T.PerspectiveCamera, shake: number): void {
    const h = t - GATE_HIT, lift = ease(t, 0, .55), hall = t - ENTER_HALL;
    const dive = ease(t, GATE_HIT, ENTER_HALL - .14);
    const travel = Math.min(1, t / GATE_HIT);
    const z = 47 + (this.start.z - 47) * (1 - travel) ** 2 - 135 * h * travel;
    // 성문과 왕좌는 단위가 다르다. 문을 통과할 때 광선과 카메라 사이 벡터도
    // 광선과 같은 비율로 바꿔, 장면 경계 양쪽에서 화면상의 위치와 크기가 일치하게 한다.
    const tall = Math.max(0, 1 - cam.aspect);
    const scale = .23 / hallPull(tall, hall);
    const size = lerp(this.size, 6.4, lift);
    driveBeam(this.shot, dt, lerp(this.start.y, 26, lift), z, lerp(size, BEAM_WIDTH * scale, dive));
    this.shot.group.position.x = this.start.x * (1 - lift);
    this.shot.group.scale.z = lerp(size * (1 + .36 * lift), BEAM_LENGTH * scale, dive);
    const pack = this.shot.beasts;
    if (pack && t < .48) {
      const spin = this.shot.anim[0].rotation.z;
      pack.update(beastPhase(Infinity, 4, true), spin / 6, spin, SQUAD_ORBIT, true);
      pack.group.scale.setScalar(1 - ease(t, .02, .48));
    }
    frameStrike(cam, this.rotation, hall, this.fov, lift);
    const offset = this.offset.copy(cam.position);
    offset.y -= BEAM_HEIGHT;
    offset.z -= beamZ(hall - LORD_HIT);
    offset.multiplyScalar(scale);
    cam.position.set(0, 0, 191 + 65 * tall).applyQuaternion(this.rotation);
    cam.position.z -= 47;
    cam.position.lerp(offset, dive);
    offset.subVectors(this.eye, this.start);
    cam.position.lerp(offset, 1 - lift).add(this.shot.group.position);
    cam.position.y += shake * Math.sin(h * 65) * 2.4 * (1 - ease(Math.abs(h), 0, .23));

    this.radius.value = 35 * ease(h, -.02, .23);
    this.chips.visible = h > 0;
    if (h <= 0) return;
    const chip = this.chip;
    for (let i = 0; i < this.chips.count; i++) {
      const a = i * 2.4, k = i * .618 % 1, age = Math.max(0, h - k * .09);
      const r = 12 + age * (90 + k * 122);
      chip.position.set(r * Math.cos(a), 26 + r * Math.sin(a) - 85 * age * age, 26 + age * (i * 37 % 125));
      const size = (1.4 + 2.4 * k) * (1 - ease(h, .29, .56));
      chip.scale.set(size, size * .58, size * 1.3);
      chip.rotation.set(a, h * 12, a + h * 7);
      chip.updateMatrix();
      this.chips.setMatrixAt(i, chip.matrix);
    }
    this.chips.instanceMatrix.needsUpdate = true;
  }

  enterHall(): void {
    if (!this.chips.parent) return;
    this.hall.add(this.shot.group);
    this.chips.removeFromParent();
    this.chips.dispose(); this.chips.geometry.dispose(); this.chips.material.dispose();
  }

  dispose(): void {
    this.enterHall();
    this.restore.forEach(f => f());
  }
}
