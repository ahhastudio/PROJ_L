import { CAMP } from './yard-miner';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CatModel, type CatPose } from './cat-model';
import type { CatSkin } from '../sim/cat-skins';
import type { Progress } from '../sim/types';

let source: Promise<THREE.Group> | undefined;
/** 다른 모델을 읽는 동안 파일부터 요청한다. 실패하면 다음 요청 때 다시 시도한다. */
export function preloadCat(): Promise<THREE.Group> {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './';
  return source ??= new GLTFLoader().loadAsync(base + 'assets/cat.glb').then(gltf => gltf.scene)
    .catch(error => { source = undefined; throw error; });
}

/** 마당과 전시대가 같은 파일을 쓰되, 자세와 털색은 독립적으로 바꾼다. */
export async function loadCat(): Promise<CatModel> {
  return new CatModel(await preloadCat());
}

/** 집만 한 고양이라 울타리(14m) 바로 밖에 산다. 안쪽에서는 카메라를 가린다. */
const SCALE = 2, RADIUS = 34, SPEED = SCALE * 1.68 * 1.65, HURRY = 1.5;
/** 조종할 때: 걷는 빠르기(m/s), 마당과 집에 부딪히지 않는 거리(m). 집에 돌아올 때 걸어 들어오기 시작하는 거리(m) */
const PACE = 16, KEEP_OUT = 21, BACK_FROM = 75;
const START = -.29, ENTRY = 4.4, STOP = 7, ASIDE = .43;
export const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const STILL = { x: 0, y: 0 };
const rest: CatPose[] = ['sit', 'loaf', 'crouch', 'sit', 'curl', 'loaf'];

const CAMP_AT = Math.atan2(CAMP.wx, CAMP.wy), CAMP_FAR = Math.hypot(CAMP.wx, CAMP.wy);
/** 이 방위에서 집고양이가 도는 거리(m): 드워프네 앞에서는 그 바깥으로 돌아간다. */
function orbit(angle: number, camp: boolean): number {
  const off = turnTo(angle, CAMP_AT), over = CAMP.r ** 2 - (CAMP_FAR * Math.sin(off)) ** 2;
  return camp && Math.cos(off) > 0 && over > 0 ? Math.max(RADIUS, CAMP_FAR * Math.cos(off) + Math.sqrt(over)) : RADIUS;
}

/** 유골을 부순 뒤 처음 마당에 돌아오면 북문에서 현관으로 걸어온다. */
export class YardCat {
  private model?: CatModel;
  private skin?: CatSkin;
  private loading = false;
  private retry = 0;
  private arrival = 0;
  private elapsed = 0;
  /** 앉은 방위와 걸어갈 방위, 걸은 걸음 */
  private angle = START;
  private goal = START;
  private stride = 0;
  /** 씰룩이는 시계. 모을수록 빨리 간다 */
  private wag = 0;
  /** 집에서 떨어진 거리, 조종해서 걷는 속도(오른쪽, 앞. m/s), 발을 옮기는 남은 시간 */
  private radius = RADIUS;
  private side = 0;
  private ahead = 0;
  private stepping = 0;
  /** 조종할 때 들어갈 수 없는 자리(sim 좌표) */
  barred?: (wx: number, wy: number) => boolean;
  /** 드워프네가 마당 곁에 산다 */
  camp = false;

  constructor(private readonly origin: THREE.Group) {}

  reset(): void {
    if (this.model) this.model.group.visible = false;
    this.elapsed = this.arrival = this.retry = this.stride = 0;
    this.angle = this.goal = START;
    this.radius = RADIUS;
    this.side = this.ahead = 0;
  }

  dress(skin: CatSkin): void {
    if (this.model && this.skin !== skin) {
      this.model.setSkin(skin);
      this.skin = skin;
    }
  }

  /** 직접 달릴 때 몸을 빌려준다. */
  get body(): CatModel | undefined { return this.model; }
  readonly size = SCALE;
  /** 앉아 있는 자리(sim 좌표) */
  get spot(): { wx: number; wy: number } { return { wx: this.radius * Math.sin(this.angle), wy: this.radius * Math.cos(this.angle) }; }

  /** 달려가 멈춘 자리에 그대로 선다. */
  settle(wx: number, wy: number): void {
    this.angle = this.goal = Math.atan2(wx, wy);
    this.radius = Math.hypot(wx, wy);
    this.side = this.ahead = 0;
  }
  /** 집으로 돌아온다: 멀리 있었으면 집이 보이는 데서부터 걸어 들어온다. */
  comeHome(): void { this.radius = Math.min(this.radius, BACK_FROM); }

  /** 모델을 받아 숨겨 둔다(로딩 때 미리 부른다). 못 받으면 나중에 다시 해 본다. */
  prepare(): Promise<void> {
    this.loading = true;
    return loadCat().then(cat => {
      this.model = cat;
      cat.group.scale.setScalar(SCALE);
      cat.group.visible = false;
      this.origin.add(cat.group);
    }).catch(() => { this.retry = 10; }).finally(() => { this.loading = false; });
  }

  /** aim, x, y: 용사가 겨누는 방위와 선 자리(sim 좌표). ready: 이 고양이를 조종하는 중이면 모은 몫 0..1, 아니면 없음. move: 걷는 쪽(오른쪽, 앞. -1..1) */
  update(p: Progress, yard: boolean, dt: number, aim = 0, x = 0, y = 0, ready?: number, move = STILL): boolean {
    const present = yard && (!!p.cat || p.wondersDone.includes('bones'));
    if (this.model) this.model.group.visible = present;
    if (!present) return false;
    if (!this.model) {
      if (!this.loading && (this.retry -= dt) <= 0) void this.prepare();
      return false;
    }
    this.dress(p.cat?.skin ?? 'ginger');
    const cat = this.model;
    if (!p.cat) {
      this.arrival += dt;
      const u = Math.min(1, this.arrival / ENTRY);
      const x = RADIUS * Math.sin(START), z = -RADIUS * Math.cos(START);
      cat.group.position.set(x, .06, z - (1 - u) * ENTRY * SPEED);
      cat.group.rotation.y = 0;
      cat.pose(u < 1 ? 'walk' : 'sit', this.arrival, u < 1 ? 'play' : 'glad');
      return this.arrival >= ENTRY + 1;
    }
    this.elapsed += dt;
    if (ready !== undefined) { this.led(cat, dt, aim, ready, move); return false; }
    this.side = this.ahead = 0;
    // 겨누는 쪽을 가리지 않게 화면 한쪽에 비켜 앉고, 돌아서면 울타리를 따라 걸어온다
    const off = turnTo(aim, Math.atan2(this.radius * Math.sin(this.angle) - x, this.radius * Math.cos(this.angle) - y));
    if (Math.abs(off) < .3 || Math.abs(off) > .6) {
      const b = aim + (off < 0 ? -ASIDE : ASIDE), s = Math.sin(b), c = Math.cos(b), h = x * s + y * c;
      const far = -h + Math.sqrt(h * h - x * x - y * y + RADIUS * RADIUS);
      this.goal = Math.atan2(x + far * s, y + far * c);
    }
    // 멀리 나가 있었으면 울타리 곁으로 돌아온다
    const left = turnTo(this.angle, this.goal), home = orbit(this.angle, this.camp) - this.radius, walking = Math.abs(left) > .01 || Math.abs(home) > .1;
    const step = Math.sign(left) * Math.min(Math.abs(left), SPEED * HURRY / this.radius * dt), inward = Math.sign(home) * Math.min(Math.abs(home), PACE * dt);
    const heading = this.angle + Math.atan2(step * this.radius, inward);
    this.angle += step;
    this.radius += inward;
    this.stride += Math.hypot(step * this.radius, inward) / (1.68 * SCALE);
    this.place(cat);
    cat.wiggle = 1;
    // 걸을 때는 가는 쪽을, 쉴 때는 집을 본다
    this.face(cat, walking ? Math.PI - heading : -this.angle, 7, dt);
    cat.pose(walking ? 'walk' : rest[Math.floor(this.elapsed / STOP) % rest.length], this.elapsed, undefined, this.stride);
    return false;
  }

  /** 조종하는 중: 영웅처럼 겨눈 쪽을 보고 서서 앞뒤와 옆으로 걷는다. 맵 어디든 가고, 마당은 울타리를 끼고 돈다. */
  private led(cat: CatModel, dt: number, aim: number, ready: number, move: { x: number; y: number }): void {
    const k = ready ? 1 : 1 - Math.exp(-9 * dt), size = Math.max(1, Math.hypot(move.x, move.y));
    this.side += ((ready ? 0 : move.x / size * PACE) - this.side) * k;
    this.ahead += ((ready ? 0 : move.y / size * PACE) - this.ahead) * k;
    const s = Math.sin(aim), c = Math.cos(aim), was = this.spot;
    const dx = (s * this.ahead + c * this.side) * dt, dy = (c * this.ahead - s * this.side) * dt;
    // 막힌 자리는 곁으로 미끄러져 돌아간다
    const blocked = (x: number, y: number): boolean => !!this.barred?.(x, y) || this.camp && Math.hypot(x - CAMP.wx, y - CAMP.wy) < CAMP.r;
    // 이미 막힌 자리에 서 있으면 걸어 나올 수 있게 둔다
    const way = blocked(was.wx, was.wy) ? [dx, dy] : [[dx, dy], [dx, 0], [0, dy]].find(([x, y]) => !blocked(was.wx + x, was.wy + y)) ?? [0, 0];
    const x = was.wx + way[0], y = was.wy + way[1];
    this.angle = this.goal = Math.atan2(x, y);
    this.radius = Math.max(KEEP_OUT, Math.hypot(x, y));
    this.place(cat);
    if (ready) {
      // 나갈 쪽을 노려보며 웅크리고, 모을수록 더 크고 빠르게 씰룩인다
      this.wag += dt * (.8 + .75 * ready);
      cat.wiggle = .65 + .85 * ready;
      this.face(cat, Math.PI - aim, 15, dt);
      cat.pose('crouch', this.wag, 'play');
      return;
    }
    cat.wiggle = 1;
    const now = this.spot, moved = Math.hypot(now.wx - was.wx, now.wy - was.wy), back = this.ahead < -.1 * PACE;
    // 옆으로 걸으면 몸을 그쪽으로 틀고, 제자리에서 돌 때도 발을 옮긴다
    const yaw = Math.PI - aim - (back ? -1 : 1) * .8 * this.side / PACE;
    const walking = moved > .06 * PACE * dt, turning = Math.abs(turnTo(cat.group.rotation.y, yaw)) > .08;
    this.stepping = walking || turning ? .2 : Math.max(0, this.stepping - dt);
    if (this.stepping) this.stride += walking ? (back ? -1 : 1) * Math.min(3.8 * dt, moved / (1.68 * SCALE)) : dt * 1.5;
    this.face(cat, yaw, 12, dt);
    cat.pose(this.stepping ? 'walk' : 'sit', this.elapsed, 'play', this.stride - Math.floor(this.stride));
  }

  private place(cat: CatModel): void { cat.group.position.set(this.radius * Math.sin(this.angle), .06, -this.radius * Math.cos(this.angle)); }
  private face(cat: CatModel, yaw: number, rate: number, dt: number): void {
    cat.group.rotation.y += turnTo(cat.group.rotation.y, yaw) * (1 - Math.exp(-rate * dt));
  }
}
