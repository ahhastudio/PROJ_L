// 마당의 상체 동작. 발은 걷기 클립이 놓은 자리에 두고 척추부터 움직인다.
import * as T from 'three';
import type { ClassId } from '../sim/types';
import { yawnPhase } from '../render/face';

const { smoothstep, clamp, damp } = T.MathUtils;
const TAU = Math.PI * 2;
const manner = {
  sword:  { period: 3.35, slouch: .044, glance: -.23, tilt: .046 },
  archer: { period: 2.86, slouch: .012, glance:  .31, tilt: -.043 },
  mage:   { period: 3.87, slouch: .031, glance: -.18, tilt: -.071 },
  priest: { period: 3.52, slouch: .018, glance:  .22, tilt: .055 },
};

class Joint {
  private readonly rest = new T.Quaternion();
  constructor(private readonly bone?: T.Object3D) {}
  offset(pitch: number, turn: number, roll: number): void {
    if (!this.bone) return;
    this.rest.copy(this.bone.quaternion);
    this.bone.rotateY(turn).rotateX(pitch).rotateZ(roll);
  }
  restore(): void { this.bone?.quaternion.copy(this.rest); }
}

export class YardMotion {
  private readonly waist: Joint;
  private readonly chest: Joint;
  private readonly head: Joint;
  private applied = false;
  private angle?: number;
  private turn = 0;
  private pace = 0;
  private momentum = 0;
  private gain = 0;

  constructor(private readonly cls: ClassId, root: T.Object3D) {
    this.waist = new Joint(root.getObjectByName('spine_01'));
    this.chest = new Joint(root.getObjectByName('spine_03'));
    this.head = new Joint(root.getObjectByName('Head'));
  }

  // 믹서가 건드리지 않는 뼈도 매 프레임 같은 기준에서 시작한다.
  restore(): void {
    if (!this.applied) return;
    this.waist.restore();
    this.chest.restore();
    this.head.restore();
    this.applied = false;
  }

  update(dt: number, clock: number, yaw: number, speed: number, phase: number, stride: number): void {
    this.restore();
    if (speed < 0) {
      this.angle = undefined;
      this.turn = this.pace = this.momentum = this.gain = 0;
      return;
    }
    const delta = yaw - (this.angle ?? yaw);
    this.angle = yaw;
    if (dt > 0) {
      const rate = Math.atan2(Math.sin(delta), Math.cos(delta)) / dt;
      this.turn = damp(this.turn, clamp(rate/7, -1, 1), 14, dt);
      this.pace = damp(this.pace, smoothstep(speed, .1, 3.7), 16, dt);
      this.momentum = damp(this.momentum, this.pace, 6, dt);
      this.gain = damp(this.gain, 1, 9, dt);
    }

    const style = manner[this.cls];
    const still = (1 - stride) * (1 - this.pace);
    const breath = TAU * clock / style.period;
    const time = clock % 9.7;
    const glance = style.glance * (smoothstep(time, 1.8, 2.35) - smoothstep(time, 3.1, 3.95));
    // 하품할 때 잠깐 숙인 뒤 들이쉬고, 어깨가 먼저 내려간 뒤 고개가 따라온다.
    const y = yawnPhase(clock);
    const inhale = (smoothstep(y,.07,.48) - smoothstep(y,.57,.91))*still;
    const nod = Math.sin(Math.PI*smoothstep(y,.69,1))*still;
    const look = glance*still*(1-inhale);
    const lift = Math.sin(breath)*still;
    const weight = Math.sin(breath*.47)*still;
    // 걷기 클립에서 왼발과 오른발의 접지는 각각 .21, .74 부근이다.
    const step = TAU*(phase-.21);
    const load = Math.cos(step-.45)*stride;
    const spring = Math.cos(2*step-.65)*stride;
    const brake = Math.max(0, this.momentum-this.pace);
    const lean = .115*this.pace + .19*brake + .024*spring;
    const g = this.gain;
    this.waist.offset(g*(lean + style.slouch*still - .042*lift - .085*inhale),
      g*(.095*load + .24*look), g*(.045*weight - .063*load - .078*this.turn));
    this.chest.offset(g*(-.026*lift - .066*inhale + .049*nod),
      g*(.046*load + .063*this.turn), g*(-.016*weight + .022*load));
    this.head.offset(g*(.042*Math.sin(breath-.46)*still - .65*lean - .18*inhale + .109*nod),
      g*(look + .26*this.turn - .104*load), g*(style.tilt*weight + .03*load + .064*inhale));
    this.applied = true;
  }
}
