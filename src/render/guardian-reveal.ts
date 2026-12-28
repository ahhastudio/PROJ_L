// 개방 장면 전용. 모델의 원래 자세에서 한 동작을 마치고 살아 있는 자세로 남는다.
// 모든 움직임은 절대 시간 기준이다. 콘티에서 시간을 거꾸로 돌려도 같은 그림이 나온다.
import * as T from 'three';
import type { ClassId } from '../sim/types';
import { CLASS_ORDER } from '../sim/types';
import { guardianPivot, guardianSize } from '../guardian-size';
import { awakenCamera, SOLO_SECONDS } from '../beast-phase';
import { BEASTS, guardianModel } from './guardian-art';
import { bakedProp } from './prop-assets';
import { GuardianLandscape, makeFooting } from './guardian-landscape';
import { frameScene } from '../storyboard/framing';
import { sample, track, type Board } from '../storyboard/tracks';

const { smoothstep, lerp } = T.MathUtils;
export const AWAKEN_SECONDS = 3.6;

export class GuardianReveal extends T.Scene {
  private readonly landscape = new GuardianLandscape();
  private readonly floor = makeFooting();
  private readonly actors = new Map<ClassId, ReturnType<typeof guardianModel>>();

  constructor() {
    super();
    this.add(this.landscape, this.floor);
    for (const cls of CLASS_ORDER) {
      const geo = bakedProp(BEASTS[cls].kind);
      if (!geo) continue;
      const actor = guardianModel(cls, geo, true);
      actor.body.visible = false;
      this.actors.set(cls, actor);
      this.add(actor.body);
    }
  }

  show(cam: T.PerspectiveCamera, cls: ClassId, t: number, duration: number, level: number, board: Board) {
    const u = Math.min(1, t / duration), arrival = smoothstep(t, .05, .54);
    const air = cls === 'archer' || cls === 'mage', young = level <= 3;
    const landing = smoothstep(t, .42, .54) * (1 - smoothstep(t, .54, .86));
    const { size, length } = guardianSize(cls, level);
    // 카메라는 한 방향으로만 천천히 접근한다. 세로 화면은 날개와 꼬리를 위한 좌우 여백을 둔다.
    const shot = awakenCamera(u * SOLO_SECONDS, cls);
    const aspect = cam.aspect;
    const angle = young ? .48 - .27 * u : Math.atan2(shot.right, shot.ahead);
    const radius = young ? (level === 1 ? 1.74 : level === 2 ? 2.03 : 2.15) * (1.08 - .08*u)
      : Math.hypot(shot.right, shot.ahead) * size;
    const span = young ? (level === 3 && cls === 'mage' ? 1.21 : .89)
      : { sword: 1.05, archer: 1.26, mage: 1.55, priest: 1.01 }[cls];
    const distance = radius * Math.max(1, span / aspect) / Math.tan(15 * Math.PI / 180);
    const center = young ? guardianPivot(cls) + size * (level === 2 ? .76 : level === 1 ? .24 : .18)
      : guardianPivot(cls) * (1-size) + shot.lookY * size;
    const ahead = young ? (level === 3 ? .27 : 0) : shot.look * size;
    cam.fov = 30;
    cam.updateProjectionMatrix();
    cam.position.set(Math.sin(angle)*distance, center + distance*(young ? .12 : shot.up), -ahead-Math.cos(angle)*distance);
    cam.lookAt(0, center, -ahead);
    // 세로 화면은 가로 폭에 맞추면서 작아진 발판을 수평선까지 내린다.
    const portrait = 1 - smoothstep(aspect, .56, 1.12);
    cam.projectionMatrix.elements[9] = -.21 + portrait * (young || air ? .06 : .17);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.updateMatrixWorld();
    if (level === 5) frameScene(cam, sample(board.tracks[track('awaken', aspect < 1, cls)], 1000*u));

    this.landscape.paint(cls, aspect, t, u);
    this.floor.visible = !young && !air;
    if (this.floor.visible) {
      this.floor.scale.set(size,length,1);
      this.floor.position.y = guardianPivot(cls)*(1-size) + (cls === 'sword' ? .013 : -.017);
      this.floor.material.uniforms.time.value = t;
      this.floor.material.uniforms.water.value = cls === 'priest';
    }
    for (const [id, actor] of this.actors) actor.body.visible = cls === id;
    const actor = this.actors.get(cls);
    if (!actor) return;
    if (actor.uniforms[0].uLevel.value !== level) actor.setLevel(level);
    for (const uniform of actor.uniforms) uniform.uTime.value = t;
    const body = actor.body;
    // 백호는 뛰어내리고 현무는 몸의 무게를 싣는다. 공중 신수는 시선 높이를 유지한다.
    const enter = 1 - arrival;
    const hover = young ? .055*Math.sin(3.3*t) : cls === 'mage' ? .1*Math.sin(2.65*t) : 0;
    const lift = young ? -.34 : { sword: .97, archer: .44, mage: -.72, priest: .38 }[cls];
    body.position.set(0, size * (lift * enter + hover), size * enter * (air ? 2.3 : 1.35));
    body.scale.setScalar(lerp(young ? .62 : .82, 1, arrival));
    body.rotation.set(0, 0, young ? -.12*enter : 0);
    if (!young && !air) body.scale.y *= 1 - (cls === 'sword' ? .105 : .055)*landing;
  }
}
