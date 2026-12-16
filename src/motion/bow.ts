import * as T from 'three';
import { PART } from '../render/hero-weapons';
import type { Clip } from './clip';
import { mix, type Pose } from './pose';

const rest: Pose = {
  armL:[.92,-1,-.23], foreL:[.63,-1,.38], armR:[-1.12,-1,0], foreR:[-.66,-1,.4],
  wy:[-.26,.35,1], wz:[.16,-1,.32], lean:.02, spin:0, step:0, up:0, squash:1,
};
const lift: Pose = {
  ...rest, armL:[.62,-.36,.74], foreL:[-.42,.15,1], armR:[-.46,-.37,1], foreR:[.79,.53,1],
  wy:[.1,1,.26], wz:[1,.01,.03], spin:-1.29, lean:.045,
};
const aim: Pose = {
  ...lift, armL:[1,-.15,.55], foreL:[1,-.02,.5], armR:[-1,.27,.52], foreR:[.33,.12,1],
  wy:[.22,1,.48], wz:[1,0,-.16], spin:-Math.PI/2-.224, lean:0, step:-.04, squash:.97,
};
const recoil: Pose = {
  ...aim, armR:[-1,.27,.55], foreR:[-.36,.24,1], lean:-.07, step:-.12, squash:1.025,
};

export function bowMotion(c: Clip, seconds: number, walkOffset: number | null, stride?: ReturnType<Clip['walk']>) {
  const t = seconds - c.strike;
  const span = c.strike - c.lead;
  const liftTime = Math.min(.34,span*.44);
  const walk = stride ?? c.walk(seconds,walkOffset,Math.min(.16,liftTime));
  // 대기 중에는 활을 옆으로 눕히고, 걸을 때는 손과 활 끝이 보폭을 따라 흔들린다.
  const { swing, weight } = walk;
  const carry: Pose = { ...rest,
    armL:[.92,-1,-.23-.23*swing], foreL:[.63,-1,.38-.26*swing],
    armR:[-1.12,-1,.54*swing], foreR:[-.66,-1,.4+.52*swing],
    wy:[-.26-.04*weight,.35-.17*weight-.095*swing,1],
  };
  const raise = T.MathUtils.smoothstep(seconds,c.lead,c.lead+liftTime);
  const pull = T.MathUtils.smoothstep(seconds,c.lead+liftTime,c.strike-Math.min(.15,.1*span));
  const release = T.MathUtils.smoothstep(t,0,.055);
  const lower = T.MathUtils.smoothstep(t,.14,.59);
  const p = mix(mix(carry,lift,raise),aim,pull);
  const pose = mix(mix(p,recoil,T.MathUtils.smoothstep(t,0,.11)),carry,lower);
  pose.wy = [pose.wy[0]+.52*Math.sin(Math.PI*raise)+.52*Math.sin(Math.PI*lower),pose.wy[1],pose.wy[2]];
  const contact = T.MathUtils.smoothstep(raise,.78,.99) * (1-release);
  return { pose, walk, contact, head:raise*(1-lower), arrow:raise>=.99 && t<=0 };
}

// 활 손잡이와 시위 끝은 왼손 좌표계에 있다. 양쪽 시위와 화살이 만나는 점은 오른손에서 얻는다.
export class BowCostume {
  private readonly core: T.Object3D;
  private readonly hand: T.Object3D;
  private readonly head: T.Object3D;
  private readonly strings: T.Object3D[];
  private readonly arrow: T.Object3D;
  private readonly nock = new T.Vector3();
  private readonly delta = new T.Vector3();
  private readonly y = new T.Vector3(0,1,0);
  private readonly z = new T.Vector3(0,0,1);
  private readonly rest = new T.Vector3();
  private readonly guide: T.Vector3;
  private readonly rotation = new T.Quaternion();

  constructor(actor:T.Object3D) {
    this.core = actor.getObjectByName('weaponCore')!;
    const holder = actor.getObjectByName('heldWeapon')!;
    holder.position.y = .08;
    holder.scale.multiplyScalar(.88);
    this.hand = actor.getObjectByName('hand_r')!;
    this.head = actor.getObjectByName('Head')!;
    this.strings = [PART.string0,PART.string1].map(name=>this.core.getObjectByName(name)!);
    this.rest.z = this.strings[0].position.z;
    this.arrow = this.core.getObjectByName(PART.arrow)!;
    this.arrow.scale.z = 1.34;
    this.guide = this.core.getObjectByName('archerGrip')!.position.clone();
    this.guide.y += .105;
    this.guide.x += .055;
  }

  private baseHead?: T.Quaternion;
  restore() {
    if (this.baseHead) this.head.quaternion.copy(this.baseHead);
  }

  update(f:ReturnType<typeof bowMotion>) {
    const point = this.nock.set(0,.08,0).applyMatrix4(this.hand.matrixWorld);
    this.core.worldToLocal(point).lerp(this.rest,1-f.contact);
    for (const line of this.strings) {
      this.delta.subVectors(point,line.position).multiplyScalar(-Math.sign(line.position.y));
      line.scale.y = this.delta.length();
      line.quaternion.setFromUnitVectors(this.y,this.delta.normalize());
    }
    this.arrow.visible = f.arrow;
    this.arrow.position.copy(point);
    this.arrow.quaternion.setFromUnitVectors(this.z,this.delta.subVectors(this.guide,point).normalize());
    this.baseHead ??= new T.Quaternion();
    this.baseHead.copy(this.head.quaternion);
    this.rotation.setFromAxisAngle(this.y,.96*f.head);
    this.head.quaternion.premultiply(this.rotation);
    this.head.updateWorldMatrix(false,true);
    this.core.updateWorldMatrix(false,true);
  }
}
