// 발도 시안. 실제 발사 프레임을 0으로 삼아 세 재생 모드에서 같은 궤적을 쓴다.
import * as T from 'three';
import { mix, type Pose } from './pose';
import { toonMaterial, addOutline } from '../render/toon';
import { ATTACK_SECONDS, STRIKE_AT } from '../render/hero-pose';
import type { Clip } from './clip';


// 상체 앞에 오른쪽 팔꿈치를 내고 왼손은 칼집에 남긴다. 손을 맞추려고 배를 가로지르지 않는다.
const rest: Pose = {
  armR: [-.59,-.49,1], foreR:[.71,-.13,1], armL:[1,-.36,.2], foreL:[.53,-1,.83],
  wy:[.85,-.2,-.49], wz:[0,1,0], lean:.03, spin:.1, up:0, step:0, squash:1,
};
const ready: Pose = { ...rest, armR:[-.54,-.46,1], foreR:[.68,-.15,1],
  armL:[1,-.33,.01], foreL:[.6,-1,.73], spin:.38, lean:.11, squash:.94 };
const beats: [number, Pose][] = [
  [-.1, {...ready,spin:.5,lean:.14,squash:.91,step:-.025}],
  [-.053, {...ready,armR:[-.76,-.16,1],foreR:[.15,.06,1],wy:[1,-.04,.22],spin:.38,squash:.95}],
  [0, {...ready,armR:[-.32,-.14,1],foreR:[.28,.09,1],wy:[.12,.015,1],
       lean:.035,spin:-.1,step:.175,squash:1.02}],
  [.062, {...ready,armR:[-.78,-.12,.85],foreR:[-.58,.08,.95],wy:[-.86,.05,.54],
       lean:.065,spin:-.76,step:.245,squash:.99}],
  [.18, {...ready,armR:[-.82,-.29,.72],foreR:[-.52,.16,.96],wy:[-.84,-.08,.56],
       lean:.08,spin:-.72,step:.205,squash:.98}],
  [.33, {...ready,armR:[-.62,-.35,1],foreR:[.14,.06,1],wy:[.2,.07,1],spin:-.26,step:.085,lean:.07,squash:1}],
  [.425, {...ready,armR:[-.64,-.23,1],foreR:[.34,-.05,1],wy:[1,-.04,.22],spin:.19,step:.04,squash:.98}],
  [.49, {...ready,spin:.24,step:.025,lean:.06,squash:.98}],
  [ATTACK_SECONDS - STRIKE_AT,rest],
];
function sample(c: Clip, seconds: number): Pose {
  const t = seconds - c.strike;
  const from = c.lead - c.strike;
  const end = c.mode === 'tap' ? -.11 : c.mode === 'auto' ? -.18 : -.41;
  if (t <= end) return mix(rest,ready,T.MathUtils.smoothstep(t,from,end));
  let prev = end, a = ready;
  for (const [at, b] of beats) {
    if (t <= at) {
      const u = (t-prev)/(at-prev);
      // 발사 직전·직후에는 보간 속도를 유지한다.
      const k = prev >= -.1 && at <= .062 ? u : u*u*(3-2*u);
      return mix(a,b,k);
    }
    prev = at; a = b;
  }
  return rest;
}

function drawn(t: number) {
  return T.MathUtils.smoothstep(t,-.1,-.053) * (1 - T.MathUtils.smoothstep(t,.425,.49));
}

export function swordMotion(c: Clip, seconds: number, walkOffset: number | null, stride?: ReturnType<Clip['walk']>) {
  const t = seconds - c.strike;
  const elapsed = seconds - c.lead;
  // 노차지도 같은 발사 프레임을 지키도록 손을 올리는 시간만 줄인다.
  const reachTime = Math.min(.24, c.strike - c.lead - .105);
  const reach = T.MathUtils.smoothstep(elapsed,0,reachTime) * (1-T.MathUtils.smoothstep(t,.55,.84));
  const walk = stride ?? c.walk(seconds,walkOffset,Math.min(reachTime,.16));
  const swing = walk.swing;
  const loose: Pose = { ...rest, spin:0, armL:[1,-.55,-.33], foreL:[1.08,-1,.16],
    wy:[.25,-.28,-.93], armR:[-1.16,-1,.52*swing-.16], foreR:[-.67,-1,.54*swing+.34] };
  const reachPose: Pose = { ...rest, armR:[-.95,-.62,.97], foreR:[.17,-.21,1] };
  const p = reach < .5 ? mix(loose,reachPose,2*reach) : mix(reachPose,sample(c,seconds),2*reach-1);
  const k = drawn(seconds - c.strike);
  // 모델의 +Y는 검끝, +Z는 날. 수평 회전 중 날이 원호의 접선을 향하도록 돌린다.
  const [x,,z] = p.wy;
  const roll = k * Math.PI / 2;
  const side = Math.sin(roll) / Math.hypot(x,z);
  p.wz = [-z * side, Math.cos(roll), x * side];
  return { pose:p, walk, carry:1-T.MathUtils.smoothstep(reach,0,.83), held:T.MathUtils.smoothstep(reach,.78,1) };
}

// 같은 검을 걷는 동안은 칼집에, 손이 닿으면 오른손에 고정한다.
export class DrawCostume {
  readonly dock = new T.Group();
  private readonly left: T.Object3D;
  readonly grip: T.Object3D;
  readonly tip: T.Object3D;
  private readonly blade: T.Object3D;
  private readonly neutral = new T.Quaternion();
  private readonly inverse = new T.Matrix4();
  private readonly axis = new T.Vector3();
  private readonly home = new T.Vector3();
  private readonly forward = new T.Vector3(-.025,.651,.435);
  private readonly local = new T.Vector3();
  private readonly cross = new T.Vector3();
  private readonly up = new T.Vector3(0,1,0);
  private readonly basis = new T.Matrix4();

  constructor(actor: T.Object3D) {
    this.left = actor.getObjectByName('hand_l')!;
    this.grip = actor.getObjectByName('weaponCore')!;
    this.tip = this.grip.getObjectByName('weaponTip')!;
    this.blade = this.grip.getObjectByName('swordBlade')!;
    actor.getObjectByName('heldWeapon')!.position.y = .08;
    actor.getObjectByName('glbModel')!.parent!.add(this.dock);
    const band = (at:number,h:number,w:number,color:number) => {
      const m = new T.Mesh(new T.CylinderGeometry(w*.84,w,h,8),toonMaterial(color));
      m.position.y = at;
      m.scale.set(.36,1,.62);
      addOutline(m,.012);
      this.dock.add(m);
    };
    band(.54,1.1,.15,0x25344d);
    band(.032,.085,.157,0xffc354);
    band(-.012,.012,.126,0x101829);
    band(.17,.035,.154,0xb97639);
    band(.95,.04,.137,0xe59936);
    band(1.07,.11,.135,0xffc354);
  }

  update(relative: number, held: number, carry: number, glimpse = 0) {
    const k = drawn(relative);
    // 몸의 회전·기울기·눌림을 빼고 두 손 사이의 방향을 구한다.
    this.inverse.copy(this.dock.parent!.matrixWorld).invert();
    const parent = this.grip.parent!;
    const right = this.local.setFromMatrixPosition(parent.matrixWorld).applyMatrix4(this.inverse);
    const socket = this.dock.position.set(0,.08,0).applyMatrix4(this.left.matrixWorld).applyMatrix4(this.inverse);
    socket.x -= .04 - .02*carry;
    socket.y -= .034;
    socket.z -= .052;
    // 이동할 때는 왼손을 기준으로 칼집을 허리 옆에서 뒤로 보낸다.
    // 공격 준비 중 왼손이 손잡이를 앞으로 내밀고, 오른손이 닿을 때 잡는다.
    this.home.set(-.098,.112,.365).add(socket).lerp(this.forward,1-carry).lerp(right,held);
    this.grip.position.copy(this.home).applyMatrix4(this.dock.parent!.matrixWorld)
      .applyMatrix4(this.basis.copy(parent.matrixWorld).invert());
    const axis = this.axis.subVectors(socket,this.home);
    const depth = axis.length();
    axis.normalize().lerp(this.local.set(.83,-.36,-.43),k).normalize();
    const across = this.cross.crossVectors(axis,this.up).normalize();
    this.basis.makeBasis(across,axis,this.local.crossVectors(across,axis));
    this.dock.quaternion.setFromRotationMatrix(this.basis);
    // 손 클로즈업에서는 날이 조금 드러나도 칼집과 검의 축은 일치한다.
    socket.addScaledVector(axis,-T.MathUtils.lerp(depth-.235-.14*glimpse,.09,k));

    // 칼집에 있을 때만 양손의 실제 각도로 맞춘다. 되감아도 이전 회전이 누적되지 않는다.
    this.grip.quaternion.identity();
    if (k < 1) {
      this.inverse.invert().premultiply(this.basis.copy(parent.matrixWorld).invert());
      const target = axis.transformDirection(this.inverse);
      this.grip.quaternion.setFromUnitVectors(this.local.set(0,1,0),target);
      this.grip.quaternion.slerp(this.neutral,k);
    }
    // 칼집에서 드러난 부분만 그린다. 손잡이와 칼자루의 위치는 그대로 유지한다.
    const exposed = T.MathUtils.lerp(.16*glimpse,1,T.MathUtils.smoothstep(k,.48,1));
    this.blade.visible = exposed > 0;
    this.blade.scale.y = Math.max(.001,exposed);
    this.blade.position.y = .165*(1-exposed);
    this.grip.scale.z = .69 + .56*k;
    this.grip.updateWorldMatrix(false,true);
  }
}
