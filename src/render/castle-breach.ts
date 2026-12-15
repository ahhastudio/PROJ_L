import * as T from 'three';
import { beastPhase } from '../beast-phase';
import type { Stage } from './scene';
import { animateRush, SQUAD_BEAM_WIDTH, SQUAD_ORBIT, type ProjVisual } from './skill-visuals';

export const GATE_HIT = .68, ENTER_HALL = 1.25;
const { smoothstep: ease, lerp } = T.MathUtils;

/** 합체한 광선을 그대로 빌린다. 비행 중의 나선 위상과 색은 바꾸지 않는다. */
export function driveBeam(shot: ProjVisual, dt: number, y: number, z: number, size: number): void {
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
  private readonly rotation: T.Quaternion;
  private readonly fov: number;
  private readonly start: T.Vector3;
  private readonly size: number;
  private readonly radius = { value: 0 };
  private readonly hall: T.Object3D;
  private readonly restore: (() => void)[] = [];
  private readonly chips = new T.InstancedMesh(new T.DodecahedronGeometry(1), new T.MeshBasicMaterial(), 160);
  private readonly chip = new T.Object3D();

  constructor(stage: Stage, gate: T.Object3D, targetY: number, private readonly shot: ProjVisual) {
    const cam = stage.camera;
    this.eye = cam.position.clone();
    this.eye.x += stage.focusX;
    this.eye.z += targetY - stage.focusY;
    this.rotation = cam.quaternion.clone();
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
    gate.updateWorldMatrix(true, true);
    gate.traverse(o => {
      if (!(o instanceof T.Mesh)) return;
      const original: T.Material = o.material, m = original.clone();
      // 무너지는 성문과 구멍이 같이 움직이게 피격 전 석재의 위치를 고정한다.
      const stone = o.matrixWorld.clone();
      stone.elements[12] += stage.focusX;
      o.material = m;
      this.restore.push(() => { o.material = original; m.dispose(); });
      m.customProgramCacheKey = () => 'gate-breach-' + original.customProgramCacheKey();
      m.onBeforeCompile = (s, renderer) => {
        original.onBeforeCompile.call(m, s, renderer);
        s.uniforms.hole = this.radius;
        s.uniforms.stone = { value: stone };
        s.vertexShader = 'uniform mat4 stone; varying vec2 wall;\n' + s.vertexShader.replace('#include <project_vertex>',
          '#include <project_vertex>\nwall=(stone*vec4(transformed,1.)).xy-vec2(0.,26.);');
        s.fragmentShader = 'varying vec2 wall; uniform float hole;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `
          if(hole>0.){
            float a=atan(wall.y,wall.x);
            float edge=length(wall)-hole*(1.+.074*sin(17.*a)+.036*cos(43.*a));
            if(edge<0.) discard;
            outgoingLight=mix(outgoingLight,vec3(1.,.36,.015),1.-smoothstep(0.,4.,edge));
            outgoingLight=mix(outgoingLight,vec3(1.,1.,.8),1.-smoothstep(0.,1.4,edge));
          }
          #include <opaque_fragment>`);
      };
    });
  }

  update(t: number, dt: number, cam: T.PerspectiveCamera, shake: number): void {
    const h = t - GATE_HIT, lift = ease(t, 0, .55), dive = ease(t, GATE_HIT, ENTER_HALL);
    const travel = Math.min(1, t / GATE_HIT);
    const z = 47 + (this.start.z - 47) * (1 - travel) ** 2 - 135 * h * travel;
    driveBeam(this.shot, dt, lerp(this.start.y, 26, lift), z, lerp(this.size, 6.4, lift));
    this.shot.group.position.x = this.start.x * (1 - lift);
    this.shot.group.scale.z *= 1 + .36 * lift;
    const pack = this.shot.beasts;
    if (pack && t < .48) {
      const spin = this.shot.anim[0].rotation.z;
      pack.update(beastPhase(Infinity, 4, true), spin / 6, spin, SQUAD_ORBIT, true);
      pack.group.scale.setScalar(1 - ease(t, .02, .48));
    }
    const tall = Math.max(0, 1 - cam.aspect);
    const shakeY = shake * Math.sin(h * 65) * 2.4 * (1 - ease(Math.abs(h), 0, .23));
    const back = this.eye.z - this.start.z;
    cam.position.set(lerp(this.eye.x, 84 + tall * 14, lift) - (64 + tall * 14) * dive,
      lerp(this.eye.y, 61, lift) - 30 * dive + shakeY,
      z + lerp(back, 129 + 60 * tall, lift) - (81 + 60 * tall) * dive);
    cam.fov = lerp(this.fov, 53 + 46 * tall, lift);
    cam.updateProjectionMatrix();
    cam.lookAt(0, 30, Math.max(-27, z * .62 - 9));
    cam.rotateZ(.06 * (1 - dive));
    cam.quaternion.slerp(this.rotation, 1 - ease(t, 0, .42));

    this.radius.value = 31 * ease(h, -.02, .23);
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
