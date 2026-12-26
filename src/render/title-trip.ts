// 마왕성의 두 눈에서 마당의 해먹까지, 렌즈를 고정하고 한 번에 물러나는 카메라.
import * as THREE from 'three';
import type { ClassId } from '../sim/types';
import type { CameraRig } from './camera';

const { clamp, lerp, smootherstep } = THREE.MathUtils;

// 초, 집에서 북쪽으로 떨어진 거리, 높이, 시선 기울기, 후퇴 속도(m/s).
type Key = readonly [seconds: number, north: number, height: number, pitch: number, speed: number];
export const ARRIVE = 8;
export const TITLE_ARMY_SCALE = 2.7;
const APPROACH = 6.4;
const PATH: readonly Key[] = [
  [0, 9946, 43.5, 0, 0], [1.04, 9850, 33, .015, 205],
  // 성을 벗어나며 한 번 가속하고, 들판 한가운데는 같은 속도로 가로지른다.
  [2.8, 7360, 22, -.13, 2440], [5, 1992, 21, -.13, 2440],
  // 마당을 향해 한 번에 감속한다.
  [APPROACH, 88, 9, -.044, 300], [6.8, 19, 8.1, -.085, 90],
  [7.1, 1, 5.2, -.147, 30], [ARRIVE, -10.7, 5.0, -.233, 0],
];
const RAIL_X = -7.65;
const END = PATH[PATH.length - 1]!;

export const LOUNGE: ReadonlyMap<ClassId, { x: number; y: number; facing: number }> = new Map([
  ['sword', { x: -7.0, y: -2.2, facing: -Math.PI / 2 }],
  ['archer', { x: -11.06, y: 4.45, facing: 2.28 }],
  ['mage', { x: -5.99, y: 7.2, facing: -2.55 }],
  ['priest', { x: -8.91, y: 9.38, facing: -1.62 }],
]);

/** 거리는 지정한 후퇴 속도로, 높이와 기울기는 양쪽 변화율의 조화 평균으로 보간한다. */
function sample(keys: readonly Key[], c: 1 | 2 | 3, t: number): number {
  const n = keys.length, slope = (i: number): number => (keys[i + 1]![c]! - keys[i]![c]!) / (keys[i + 1]![0] - keys[i]![0]);
  const tangent = (i: number): number => {
    if (c === 1) return -keys[i]![4];
    if (i === 0 || i === n - 1) return 0;
    const u = slope(i - 1), v = slope(i);
    return u * v <= 0 ? 0 : 2 * u * v / (u + v);
  };
  let i = 0;
  while (i < n - 2 && t > keys[i + 1]![0]) i++;
  const span = keys[i + 1]![0] - keys[i]![0], u = clamp((t - keys[i]![0]) / span, 0, 1), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * keys[i]![c]! + (u3 - 2 * u2 + u) * span * tangent(i) + (3 * u2 - 2 * u3) * keys[i + 1]![c]! + (u3 - u2) * span * tangent(i + 1);
}

/** 집 원점 기준의 화면 자리(+x 동쪽, -z 북쪽) */
interface View { eye: THREE.Vector3; way: THREE.Vector3; fov: number; }

export class TitleTrip {
  /** 지난 시간(초). ARRIVE부터는 집 앞이다 */
  time: number;
  /** 카메라가 있는 북쪽 거리(m)와 빠르기(m/s), 월드를 그릴 가운데 */
  y = 0;
  speed = 0;
  focusX = 0;
  focusY = 0;
  private readonly now: View = { eye: new THREE.Vector3(), way: new THREE.Vector3(), fov: 38 };
  private leaving?: { t: number; from: View; to: View };
  private readonly eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly rig: CameraRig, home: boolean) {
    this.time = home ? ARRIVE : 0;
  }

  get home(): boolean { return this.time >= ARRIVE; }
  get approachingHome(): boolean { return this.time >= APPROACH; }
  skip(): void { this.time = Math.max(this.time, ARRIVE); }

  /** 몬스터를 키우는 배율: 높은 데서 빠르게 지나도 무리가 또렷하고, 집에 다가오면 제 크기로 돌아온다. */
  get big(): number { return lerp(1, TITLE_ARMY_SCALE, smootherstep(this.y, 60, 420)); }

  /** 영웅 뒤로 이어지는 마당 시점까지 끊지 않고 옮겨 간다. aim: 마당 카메라를 바로 놓는 함수 */
  leave(aim: () => void): void {
    const from = { eye: this.now.eye.clone(), way: this.now.way.clone(), fov: this.now.fov };
    aim();
    const { camera, rig } = this;
    camera.updateMatrixWorld();
    const eye = camera.position.clone();
    eye.x += rig.focusX;
    eye.z -= rig.focusY;
    this.leaving = { t: 0, from, to: { eye, way: camera.getWorldDirection(new THREE.Vector3()), fov: camera.fov } };
    this.apply(from);
  }

  /** 떠나는 길을 얼마나 왔나(0..1) */
  get gone(): number { return this.leaving ? smootherstep(this.leaving.t, 0, 1) : 0; }

  /** 카메라를 옮긴다. heroX, heroY: 영웅이 선 자리. 떠나는 길이 끝났으면 true. */
  update(dt: number, heroX: number, heroY: number): boolean {
    const l = this.leaving;
    if (l) {
      l.t = Math.min(1, l.t + dt / 1.7);
      const k = this.gone;
      this.focusX = heroX;
      this.focusY = heroY;
      this.now.eye.lerpVectors(l.from.eye, l.to.eye, k);
      this.now.way.lerpVectors(l.from.way, l.to.way, k).normalize();
      this.now.fov = lerp(l.from.fov, l.to.fov, k);
      this.apply(this.now);
      return l.t >= 1;
    }
    this.time += dt;
    const { now } = this, t = Math.min(this.time, ARRIVE);
    const tall = smootherstep(1.55 - this.camera.aspect, 0, 1.05);
    const y = this.y = sample(PATH, 1, t);
    const x = (RAIL_X + .65 * tall) * (PATH[0]![1] - y) / (PATH[0]![1] - END[1]);
    const home = smootherstep(t, APPROACH, ARRIVE);
    this.speed = t >= ARRIVE ? 0 : (sample(PATH, 1, Math.max(0, t - .02)) - sample(PATH, 1, Math.min(ARRIVE, t + .02))) / .04;
    now.eye.set(x, sample(PATH, 2, t) + home * tall * 1.1, -y);
    now.way.set(0, sample(PATH, 3, t) - home * tall * .20, -1).normalize();
    now.fov = 39 + tall * 38;
    // 가까운 무리와 소품은 카메라보다 조금 앞을 가운데로 부르고, 집에 오면 파티를 가운데로 둔다
    const far = clamp((y - 60) / 200, 0, 1), near = clamp(y / 60, 0, 1);
    this.focusX = lerp(heroX, x, near);
    this.focusY = lerp(heroY, y + 40 * far, near);
    this.apply(now);
    return false;
  }

  private apply(v: View): void {
    this.eye.copy(v.eye);
    this.eye.x -= this.focusX;
    this.eye.z += this.focusY;
    this.look.copy(this.eye).addScaledVector(v.way, 60);
    this.rig.setShot(this.eye, this.look, this.focusX, this.focusY, v.fov, 0);
  }
}
