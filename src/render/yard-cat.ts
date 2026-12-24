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
const SCALE = 1.8, RADIUS = 34, SPEED = SCALE * 1.68 * 1.65, HURRY = 1.5;
/** 다음에 달릴 고양이는 조준점을 비우고 그 곁에 앉는다 */
const READY_ASIDE = .21;
const START = -.29, ENTRY = 4.4, STOP = 7, ASIDE = .43;
export const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const rest: CatPose[] = ['sit', 'loaf', 'crouch', 'sit', 'curl', 'loaf'];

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

  constructor(private readonly origin: THREE.Group) {}

  reset(): void {
    if (this.model) this.model.group.visible = false;
    this.elapsed = this.arrival = this.retry = this.stride = 0;
    this.angle = this.goal = START;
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
  get spot(): { wx: number; wy: number } { return { wx: RADIUS * Math.sin(this.angle), wy: RADIUS * Math.cos(this.angle) }; }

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

  /** aim, x, y: 용사가 겨누는 방위와 선 자리(sim 좌표). ready: 다음에 이 고양이가 달린다면 모은 몫 0..1, 아니면 없음 */
  update(p: Progress, yard: boolean, dt: number, aim = 0, x = 0, y = 0, ready?: number): boolean {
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
    // 겨누는 쪽을 가리지 않게 화면 한쪽에 비켜 앉고, 돌아서면 울타리를 따라 걸어온다
    const off = turnTo(aim, Math.atan2(RADIUS * Math.sin(this.angle) - x, RADIUS * Math.cos(this.angle) - y));
    const picked = ready !== undefined, near = picked ? .13 : .3, wide = picked ? .3 : .6, aside = picked ? READY_ASIDE : ASIDE;
    if (ready) this.goal = this.angle;
    else if (Math.abs(off) < near || Math.abs(off) > wide) {
      const b = aim + (off < 0 ? -aside : aside), s = Math.sin(b), c = Math.cos(b), h = x * s + y * c;
      const far = -h + Math.sqrt(h * h - x * x - y * y + RADIUS * RADIUS);
      this.goal = Math.atan2(x + far * s, y + far * c);
    }
    const left = turnTo(this.angle, this.goal), step = Math.min(Math.abs(left), SPEED * HURRY * (picked ? 2 : 1) / RADIUS * dt);
    const walking = Math.abs(left) > .01;
    this.angle += Math.sign(left) * step;
    this.stride += step * RADIUS / (1.68 * SCALE);
    cat.group.position.set(RADIUS * Math.sin(this.angle), .06, -RADIUS * Math.cos(this.angle));
    if (ready) {
      // 나갈 쪽을 노려보며 웅크리고, 모을수록 더 크고 빠르게 씰룩인다
      this.wag += dt * (.8 + .75 * ready);
      cat.wiggle = .65 + .85 * ready;
      cat.group.rotation.y += turnTo(cat.group.rotation.y, Math.PI - aim) * (1 - Math.exp(-15 * dt));
      cat.pose('crouch', this.wag, 'play');
      return false;
    }
    cat.wiggle = 1;
    // 걸을 때는 가는 쪽을, 쉴 때는 집을 본다
    const yaw = walking ? Math.sign(left) * Math.PI / 2 - this.angle : -this.angle;
    cat.group.rotation.y += turnTo(cat.group.rotation.y, yaw) * (1 - Math.exp(-7 * dt));
    cat.pose(walking ? 'walk' : picked ? 'sit' : rest[Math.floor(this.elapsed / STOP) % rest.length], this.elapsed, picked ? 'play' : undefined, this.stride);
    return false;
  }
}
