// 발도 시안. 실제 발사 프레임을 0으로 삼아 세 재생 모드에서 같은 궤적을 쓴다.
import * as T from 'three';
import type { PoseSample } from '../render/assets';
import { toonMaterial, addOutline } from '../render/toon';
import { ATTACK_SECONDS, STRIKE_AT } from '../render/hero-pose';
import { LEAD, type Clip } from './clip';

type V = PoseSample['armR'];
type Pose = Required<PoseSample>;
const rest: Pose = {
  armR: [-.5,-1,-.18], foreR:[.18,-.93,.41], armL:[.55,-1,-.15], foreL:[.05,-.7,.7],
  wy:[.55,-.21,-.81], wz:[0,1,0], lean:.03, spin:0, up:0, step:0, squash:1,
};
const ready: Pose = { ...rest, armR:[.14,-.87,.84], foreR:[.94,-.23,.26],
  armL:[.8,-1,-.36], foreL:[-.48,-.7,.75], spin:.54, lean:.15, squash:.91 };
const beats: [number, Pose][] = [
  [-.09, {...ready,spin:.68,lean:.19,squash:.85,step:-.025}],
  [-.044, {...ready,armR:[-.42,-.84,.65],foreR:[.25,.02,1],wy:[.99,-.05,-.08],spin:.46,squash:.9}],
  [0, {...ready,armR:[-.32,-.14,1],foreR:[.28,.09,1],armL:[.63,-.45,-.76],foreL:[.55,-.25,-1],
       wy:[.12,.015,1],lean:.055,spin:-.1,step:.175,squash:1.04}],
  [.062, {...ready,armR:[-.58,-.12,.85],foreR:[-.36,.08,.95],armL:[.36,-.6,-.84],foreL:[.12,-.35,-.9],
       wy:[-.86,.05,.54],lean:.13,spin:-.83,step:.245,squash:.98}],
  [.18, {...ready,armR:[-.62,-.29,.72],foreR:[-.3,.16,.96],armL:[.6,-.95,-.58],foreL:[.42,-.86,-.4],
       wy:[-.84,-.08,.56],lean:.14,spin:-.77,step:.205,squash:.965}],
  [.33, {...ready,armR:[-.58,-.77,.66],foreR:[.45,-.08,.97],wy:[.2,.07,1],spin:-.26,step:.085,lean:.09,squash:1}],
  [.425, {...ready,armR:[-.34,-.85,.58],foreR:[.57,-.05,.76],wy:[.98,-.1,-.08],spin:.19,step:.04,squash:.98}],
  [.49, {...ready,spin:.24,step:.025,lean:.06,squash:.98}],
  [ATTACK_SECONDS - STRIKE_AT,rest],
];
const mix = (a: Pose, b: Pose, k: number): Pose => {
  const n = (x: number,y: number) => x+(y-x)*k;
  const v = (x: V,y: V): V => [n(x[0],y[0]),n(x[1],y[1]),n(x[2],y[2])];
  return { armR:v(a.armR,b.armR), foreR:v(a.foreR,b.foreR), armL:v(a.armL,b.armL), foreL:v(a.foreL,b.foreL),
    wy:v(a.wy,b.wy),wz:v(a.wz,b.wz), lean:n(a.lean,b.lean),spin:n(a.spin,b.spin),
    up:n(a.up,b.up),step:n(a.step,b.step),squash:n(a.squash,b.squash) };
};
export function drawPose(c: Clip, seconds: number): Pose {
  const t = seconds - c.strike;
  const from = LEAD - c.strike;
  const end = c.mode === 'tap' ? -.095 : c.mode === 'auto' ? -.18 : -.41;
  if (t <= end) return mix(rest,ready,T.MathUtils.smoothstep(t,from,end));
  let prev = end, a = ready;
  for (const [at, b] of beats) {
    if (t <= at) {
      const u = (t-prev)/(at-prev);
      // 발사 직전·직후에는 보간 속도를 유지한다.
      const k = prev >= -.09 && at <= .062 ? u : u*u*(3-2*u);
      return mix(a,b,k);
    }
    prev = at; a = b;
  }
  return rest;
}

// 원본 배우는 그대로 두고, 시안 안에서만 허리 소품과 손의 두 소켓 사이를 보간한다.
export class DrawCostume {
  private readonly dock = new T.Group();
  private readonly copy: T.Object3D;
  private readonly core: T.Object3D;
  private readonly pos = new T.Vector3();
  private readonly rot = new T.Quaternion();
  private readonly part = new T.Matrix4();
  private readonly scale = new T.Vector3();
  constructor(actor: T.Object3D) {
    const body = actor.getObjectByName('glbModel')!.parent!;
    this.core = actor.getObjectByName('weaponCore')!;
    this.copy = this.core.clone();
    this.core.visible = false;
    body.add(this.dock);
    this.dock.add(this.copy);
    this.dock.position.set(.125,.65,.225);
    const y = new T.Vector3(...rest.wy).normalize(), x = y.clone().cross(new T.Vector3(0,1,0)).normalize();
    this.dock.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,x.clone().cross(y)));
    const band = (at:number,h:number,w:number,color:number) => {
      const m = new T.Mesh(new T.CylinderGeometry(w*.96,w,h,8),toonMaterial(color));
      m.position.y = at;
      m.scale.set(.44, 1, .78);
      addOutline(m,.012);
      this.dock.add(m);
    };
    band(.83,1.15,.205,0x25344d);
    band(.29,.11,.217,0xffc354);
    band(.47,.045,.214,0xb97639);
    band(1.28,.045,.21,0xe59936);
    band(1.4,.12,.209,0xffc354);
  }

  update(relative: number) {
    this.dock.updateWorldMatrix(true,false);
    this.part.copy(this.dock.matrixWorld).invert().multiply(this.core.matrixWorld).decompose(this.pos,this.rot,this.scale);
    const hand = T.MathUtils.smoothstep(relative,-.095,-.048) * (1-T.MathUtils.smoothstep(relative,.42,.49));
    this.copy.position.copy(this.pos).multiplyScalar(hand);
    this.copy.quaternion.identity().slerp(this.rot,hand);
    this.copy.scale.copy(this.scale);
    this.copy.scale.z *= .65 + .35 * hand;
    this.copy.updateWorldMatrix(true,true);
  }
  get tip() { return this.copy.getObjectByName('weaponTip')!; }
  get grip() { return this.copy; }
}
