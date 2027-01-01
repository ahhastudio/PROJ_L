import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CatModel, type CatEyes, type CatPose } from './cat-model';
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
export const CAT_SIZE = 2.6;
const SCALE = CAT_SIZE, RADIUS = 34, SPEED = 7.2;
/** 몸을 돌리는 빠르기(라디안/초) */
const TURN = 6;
/** 조종할 때: 어슬렁 걷는 빠르기와 계속 걸으면 붙는 총총걸음 빠르기(m/s), 마당과 집에 부딪히지 않는 거리(m). 집에 돌아올 때 걸어 들어오기 시작하는 거리(m) */
const AMBLE = 9, PACE = 16, KEEP_OUT = 21, BACK_FROM = 75;
const START = -.29, ENTRY = 4.4, STOP = 7, ASIDE = .43;
export const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
/** 멈춰 서서 두리번거리다 앉기까지(초): 조종할 때, 혼자 걸어온 뒤 */
const STAND = 2.2, PAUSE = .5;
/** 조종하는 고양이가 가만히 있은 지 이만큼 지나면 졸기 시작한다(초) */
const DROWSY = 5.5;
/** 저절로 뛰어 넘는 턱의 높이와 살피는 거리, 뛰는 거리(m) */
const LEDGE = 4, FEEL = 7, BOUND = 20;
const STILL = { x: 0, y: 0 };
const UP = new THREE.Vector3(0, 1, 0), lean = new THREE.Vector3();
const rest: CatPose[] = ['sit', 'loaf', 'crouch', 'sit', 'curl', 'loaf'];

export interface Tree { wx: number; wy: number; radius: number }
/** 나무에서 띄우는 거리(m, 몸의 반지름), 걸리면 옆으로 밀려나는 빠르기(m/s) */
const CLEAR = 4.2, PUSH = 24;
/** 집을 한 바퀴 도는 길: 방위 TURNS칸마다 집에서의 거리(m) */
const TURNS = 180, NEAR = 22, FAR = 62;
/** 길을 정할 때 살펴야 하는 나무까지의 거리(m) */
export const CAT_TREES = FAR + 8;

/**
 * 나무를 끼고 집을 한 바퀴 도는 길. 되도록 RADIUS에 붙고, 한 칸에 1m씩만 안팎으로 옮긴다.
 * 다 막힌 방위가 있어도 가장 덜 겹치는 데로 지나간다.
 */
export function catPath(trees: readonly Tree[]): number[] {
  const rows = FAR - NEAR + 1, toll: number[][] = [];
  for (let i = 0; i < TURNS; i++) {
    const a = i * Math.PI * 2 / TURNS, s = Math.sin(a), c = Math.cos(a);
    toll.push(Array.from({ length: rows }, (_, r) => {
      const d = NEAR + r;
      let cost = .02 * (d - RADIUS) ** 2;
      for (const t of trees) { const over = t.radius + CLEAR - Math.hypot(d * s - t.wx, d * c - t.wy); if (over > 0) cost += 300 + 100 * over; }
      return cost;
    }));
  }
  const first = toll[0].indexOf(Math.min(...toll[0])), from: number[][] = [];
  let cost = toll[0].map((_, r) => r === first ? 0 : Infinity);
  for (let i = 1; i <= TURNS; i++) {
    const back: number[] = [];
    cost = cost.map((_, r) => {
      let best = Infinity;
      for (const d of [-1, 0, 1]) { const c = (cost[r + d] ?? Infinity) + .3 * Math.abs(d); if (c < best) { best = c; back[r] = r + d; } }
      return best + toll[i % TURNS][r];
    });
    from.push(back);
  }
  // 한 바퀴를 돌아 떠난 자리로 이어진다
  const path: number[] = [];
  for (let i = TURNS, r = first; i > 0; r = from[i - 1][r], i--) path[i % TURNS] = NEAR + r;
  return path;
}

export type Ground = (wx: number, wy: number) => number;
/** 울퉁불퉁한 데에 몸을 붙이는 법: 높이, 동쪽·북쪽으로 기운 정도, 그 면 위로 튀어나온 것의 높이 */
export function stance(ground: Ground | undefined, wx: number, wy: number): { height: number; east: number; north: number; rough: number } {
  const d = 3.2, steep = .42, mid = ground?.(wx, wy) ?? 0;
  const [e, w, n, s] = ground ? [ground(wx + d, wy), ground(wx - d, wy), ground(wx, wy + d), ground(wx, wy - d)] : [0, 0, 0, 0];
  if (!mid && !e && !w && !n && !s) return { height: 0, east: 0, north: 0, rough: 0 };
  const east = THREE.MathUtils.clamp((e - w) / (2 * d), -steep, steep), north = THREE.MathUtils.clamp((n - s) / (2 * d), -steep, steep);
  const rough = Math.max(0, e - mid - east * d, w - mid + east * d, n - mid - north * d, s - mid + north * d);
  return { height: mid + Math.min(rough, 2.5), east, north, rough };
}

/** 몸 밑에 깔리는 부드러운 그늘(반지름 1) */
function contactShade(): THREE.Mesh {
  const g = new THREE.RingGeometry(.01, 1, 40, 10).rotateX(-Math.PI / 2), p = g.getAttribute('position'), c = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) c[i * 4 + 3] = .5 * (1 - THREE.MathUtils.smoothstep(Math.hypot(p.getX(i), p.getZ(i)), .5, 1));
  g.setAttribute('color', new THREE.BufferAttribute(c, 4));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false }));
  m.renderOrder = -1;
  m.visible = false;
  m.name = 'cat-contact';
  return m;
}

interface Leap { from: { wx: number; wy: number }; to: { wx: number; wy: number }; low: number; high: number; seconds: number; t: number }

/** 유골을 부순 뒤 처음 마당에 돌아오면 북문에서 현관으로 걸어온다. */
export class YardCat {
  private model?: CatModel;
  private skin?: CatSkin;
  private loading = false;
  private retry = 0;
  private arrival = 0;
  private elapsed = 0;
  /** 앉은 방위와 걸어갈 방위 */
  private angle = START;
  private goal = START;
  /** 씰룩이는 시계. 모을수록 빨리 간다 */
  private wag = 0;
  /** 집에서 떨어진 거리, 조종해서 걷는 속도(오른쪽, 앞. m/s), 멈춰 선 지 지난 시간(초) */
  private radius = RADIUS;
  private side = 0;
  private ahead = 0;
  private standing = 9;
  /** 쉬지 않고 걸은 시간(초), 혼자 걷는 빠르기(m/s) */
  private going = 0;
  private speed = 0;
  /** 직전 프레임의 자리와 몸 방향. 발은 몸이 실제로 움직인 만큼만 디딘다 */
  private readonly last = new THREE.Vector3();
  private facing = 0;
  /** 조종할 때 보는 방위. 막 골랐으면 없다. 돌고 있는 쪽 */
  private heading?: number;
  private whirl = 1;
  private readonly contact = contactShade();
  private slopeE = 0;
  private slopeN = 0;
  private leap?: Leap;
  /** 밟고 선 높이(m) */
  height = 0;
  /** 조종하는 고양이가 잠들었다 */
  napping = false;
  /** 땅의 높이(m) */
  ground?: Ground;
  /** 턱에서 뛰거나 내려섰다. 참이면 내려선 것 */
  onBound?: (down: boolean) => void;
  private foot(): number { const s = this.spot; return stance(this.ground, s.wx, s.wy).height; }
  /** 조종할 때 들어갈 수 없는 자리(sim 좌표) */
  barred?: (wx: number, wy: number) => boolean;
  /** 집 둘레의 나무(sim 좌표). 바꾸면 도는 길도 새로 잡는다 */
  set trees(trees: readonly Tree[]) { this.around = trees; this.path = undefined; }
  private around: readonly Tree[] = [];
  private path?: number[];

  /** 이 방위에서 집고양이가 도는 거리(m) */
  private orbit(angle: number): number {
    const path = this.path ??= catPath(this.around), at = angle / (Math.PI * 2) * TURNS, i = Math.floor(at);
    const step = (n: number): number => path[(n % TURNS + TURNS) % TURNS];
    return THREE.MathUtils.lerp(step(i), step(i + 1), at - i);
  }

  /** (x, y)로 (dx, dy)만큼 왔다. 나무에 걸쳤으면 가던 쪽 옆으로 비껴 밀려난 자리를 돌려준다. */
  private skirt(x: number, y: number, dx: number, dy: number, dt: number): [number, number] {
    if (!(dt > 0)) return [x, y];
    const step = Math.hypot(dx, dy);
    for (const t of this.around) {
      let ox = x - t.wx, oy = y - t.wy;
      const away = Math.hypot(ox, oy), over = t.radius + CLEAR - away;
      if (over <= 0) continue;
      if (away > .01) { ox /= away; oy /= away; } else { ox = 1; oy = 0; }
      const push = Math.min(over, PUSH * dt), into = -(dx * ox + dy * oy);
      x += ox * push; y += oy * push;
      // 똑바로 들이받아도 멈추지 않고 한쪽으로 돌아간다
      if (into <= 0) continue;
      const side = dy * ox - dx * oy >= 0 ? 1 : -1, slip = step > 0 ? into * into / step : 0;
      x -= oy * side * slip; y += ox * side * slip;
    }
    return [x, y];
  }

  constructor(private readonly origin: THREE.Group) {}

  reset(): void {
    if (this.model) this.model.group.visible = false;
    this.elapsed = this.arrival = this.retry = this.speed = 0;
    this.standing = 9;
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
  /** 몸을 빌려 간 동안에는 그늘을 거둔다 */
  lift(): void { this.contact.visible = false; }
  readonly size = SCALE;
  /** 앉아 있는 자리(sim 좌표) */
  get spot(): { wx: number; wy: number } { return { wx: this.radius * Math.sin(this.angle), wy: this.radius * Math.cos(this.angle) }; }

  /** 달려가 멈춘 자리에 그대로 선다. */
  settle(wx: number, wy: number): void {
    this.angle = this.goal = Math.atan2(wx, wy);
    this.radius = Math.hypot(wx, wy);
    this.side = this.ahead = 0;
    this.standing = 3; this.napping = false; this.leap = undefined;
    this.height = this.foot();
    this.model?.ease();
  }
  /** 첫 화면에서 몸을 말고 잔다. 마당이 시작되면 그 자리에서 이어진다. */
  lounge(p: Progress, wx: number, wy: number, facing: number, dt: number): void {
    const cat = this.model;
    if (!p.cat) { if (cat) cat.group.visible = false; return; }
    if (!cat) { if (!this.loading && (this.retry -= dt) <= 0) void this.prepare(); return; }
    this.dress(p.cat.skin);
    this.angle = this.goal = Math.atan2(wx, wy);
    this.radius = Math.hypot(wx, wy);
    this.elapsed += dt;
    cat.group.visible = true;
    cat.wiggle = 1;
    this.place(cat);
    cat.group.rotation.y = Math.PI - facing;
    cat.pose('curl', this.elapsed);
    this.track(cat);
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
      cat.group.rotation.order = 'YXZ';
      cat.group.add(this.contact);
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
      this.stroll(cat, dt, u < 1, this.arrival, 'sit', 'glad');
      return this.arrival >= ENTRY + 1;
    }
    this.elapsed += dt;
    if (!this.leap) this.height += (this.foot() - this.height) * (1 - Math.exp(-9 * dt));
    if (ready === undefined) { this.napping = false; this.leap = undefined; }
    if (ready !== undefined) { this.led(cat, dt, aim, ready, move); return false; }
    this.side = this.ahead = 0;
    this.heading = undefined;
    // 겨누는 쪽을 가리지 않게 화면 한쪽에 비켜 앉고, 돌아서면 울타리를 따라 걸어온다
    const off = turnTo(aim, Math.atan2(this.radius * Math.sin(this.angle) - x, this.radius * Math.cos(this.angle) - y));
    if (Math.abs(off) < .3 || Math.abs(off) > .6) {
      const b = aim + (off < 0 ? -ASIDE : ASIDE), s = Math.sin(b), c = Math.cos(b), h = x * s + y * c;
      const far = -h + Math.sqrt(h * h - x * x - y * y + RADIUS * RADIUS);
      this.goal = Math.atan2(x + far * s, y + far * c);
    }
    // 멀리 나가 있었으면 울타리 곁으로 돌아온다
    const left = turnTo(this.angle, this.goal), home = this.orbit(this.angle) - this.radius, walking = Math.abs(left) > .01 || Math.abs(home) > .1;
    // 천천히 떠나고, 다 와서는 걸음을 늦춘다
    const room = Math.abs(left) * this.radius, fast = walking ? Math.min(SPEED + Math.max(0, room - 30) * .1, 1.1 + 1.5 * room) : 0;
    this.speed += (fast - this.speed) * (1 - Math.exp(-3.5 * dt));
    const step = Math.sign(left) * Math.min(Math.abs(left), this.speed / this.radius * dt), inward = Math.sign(home) * Math.min(Math.abs(home), PACE * dt);
    const heading = this.angle + Math.atan2(step * this.radius, inward);
    const was = this.spot;
    this.angle += step;
    this.radius += inward;
    // 도는 길은 이미 나무를 비켜 간다. 멀리서 돌아오는 동안에만 만나는 나무를 끼고 돈다
    if (Math.abs(home) > 2.5) {
      const now = this.spot, [px, py] = this.skirt(now.wx, now.wy, now.wx - was.wx, now.wy - was.wy, dt);
      this.angle = Math.atan2(px, py);
      this.radius = Math.max(KEEP_OUT, Math.hypot(px, py));
    }
    this.place(cat);
    cat.wiggle = 1;
    // 걸을 때는 가는 쪽을, 쉴 때는 집을 본다
    this.face(cat, walking ? Math.PI - heading : -this.angle, 7, dt);
    this.stroll(cat, dt, walking, this.elapsed, rest[Math.floor(this.elapsed / STOP) % rest.length], undefined, PAUSE);
    return false;
  }

  /** 조종하는 중: 누른 쪽으로 몸을 돌려 걷는다. 뒤로 가면 돌아서서 카메라 쪽으로 걸어온다. 맵 어디든 가고, 마당은 울타리를 끼고 돈다. */
  private led(cat: CatModel, dt: number, aim: number, ready: number, move: { x: number; y: number }): void {
    const k = ready ? 1 : 1 - Math.exp(-6 * dt), size = Math.max(1, Math.hypot(move.x, move.y)), pushed = !ready && !!(move.x || move.y);
    // 고르거나 쏠 준비를 하면 겨눈 쪽을, 걸으면 가는 쪽을 본다. 멈추면 보던 쪽을 그대로 본다
    if (this.heading === undefined) this.standing = Math.min(this.standing, 3);
    if (ready || this.heading === undefined) this.heading = aim;
    else if (pushed) this.heading = aim + Math.atan2(move.x, move.y);
    const yaw = Math.PI - this.heading;
    // 처음에는 어슬렁거리고, 계속 걸으면 총총 빨라진다. 돌아서는 동안에는 걸음을 늦춘다
    this.going = pushed ? this.going + dt : 0;
    const pace = THREE.MathUtils.lerp(AMBLE, PACE, THREE.MathUtils.smoothstep(this.going, 1.1, 2.3)) * Math.max(.15, Math.cos(turnTo(cat.group.rotation.y, yaw)));
    this.side += ((pushed ? move.x / size * pace : 0) - this.side) * k;
    this.ahead += ((pushed ? move.y / size * pace : 0) - this.ahead) * k;
    if (this.bound(cat, dt, pushed)) return;
    const s = Math.sin(aim), c = Math.cos(aim), was = this.spot;
    const dx = (s * this.ahead + c * this.side) * dt, dy = (c * this.ahead - s * this.side) * dt;
    // 막힌 자리는 곁으로 미끄러져 돌아간다
    const blocked = (x: number, y: number): boolean => !!this.barred?.(x, y);
    // 이미 막힌 자리에 서 있으면 걸어 나올 수 있게 둔다
    const way = blocked(was.wx, was.wy) ? [dx, dy] : [[dx, dy], [dx, 0], [0, dy]].find(([x, y]) => !blocked(was.wx + x, was.wy + y)) ?? [0, 0];
    let x = was.wx + way[0], y = was.wy + way[1];
    const slid = this.skirt(x, y, way[0], way[1], dt);
    if (!blocked(...slid) || blocked(x, y)) [x, y] = slid;
    this.angle = this.goal = Math.atan2(x, y);
    this.radius = Math.max(KEEP_OUT, Math.hypot(x, y));
    this.place(cat);
    if (ready) {
      // 나갈 쪽을 노려보며 웅크리고, 모을수록 더 크고 빠르게 씰룩인다
      this.wag += dt * (.55 + 2.3 * ready ** 1.6);
      cat.wiggle = .65 + .85 * ready;
      this.face(cat, yaw, 15, dt);
      this.standing = 3; this.napping = false;
      if (cat.shift(dt, 'crouch', .06)) cat.pose('crouch', this.wag, 'play');
      this.track(cat);
      return;
    }
    cat.wiggle = 1;
    const now = this.spot, moved = Math.hypot(now.wx - was.wx, now.wy - was.wy);
    this.turn(cat, yaw, dt);
    // 제자리에서 돌 때도 발을 옮긴다
    const walking = moved > .06 * AMBLE * dt || Math.abs(turnTo(cat.group.rotation.y, yaw)) > .08;
    // 한참 가만히 있으면 식빵을 굽다가 몸을 말고 잠든다
    const idle = this.standing, curled = idle > DROWSY + 2.6, drowsy = idle > DROWSY;
    this.napping = !walking && idle > DROWSY + 3;
    this.stroll(cat, dt, walking, this.elapsed, curled ? 'curl' : drowsy ? 'loaf' : 'sit', curled ? 'shut' : drowsy ? 'lazy' : 'play', STAND);
  }

  /** 턱을 만나면 저절로 폴짝 뛰어 오르내린다. 뛰는 동안 참 */
  private bound(cat: CatModel, dt: number, pushed: boolean): boolean {
    const ground = this.ground;
    if (!this.leap) {
      if (!pushed || !ground) return false;
      const way = this.heading!, sx = Math.sin(way), sy = Math.cos(way), at = this.spot;
      // 몸이 거의 그쪽을 보아야 뛴다
      if (Math.abs(turnTo(cat.group.rotation.y, Math.PI - way)) > .5) return false;
      if (Math.abs(ground(at.wx + sx * FEEL, at.wy + sy * FEEL) - this.height) < LEDGE) return false;
      // 되도록 고른 자리의 한가운데에 내려선다
      let best: { far: number; high: number; cost: number } | undefined;
      for (let far = BOUND + 4; far >= FEEL; far -= 1.5) {
        const x = at.wx + sx * far, y = at.wy + sy * far;
        if (this.barred?.(x, y)) continue;
        const on = stance(ground, x, y);
        let cost = Math.min(on.rough, 6) + .12 * Math.abs(far - 16);
        for (const i of [-5, 5]) cost += .5 * Math.min(6, stance(ground, x + sx * i, y + sy * i).rough);
        if (!best || cost < best.cost) best = { far, high: on.height, cost };
      }
      if (!best) return false;
      this.leap = { from: at, to: { wx: at.wx + sx * best.far, wy: at.wy + sy * best.far }, low: this.height, high: best.high, seconds: .42 + .012 * Math.abs(best.high - this.height), t: 0 };
      this.onBound?.(false);
      cat.ease();
    }
    const l = this.leap, k = Math.min(1, (l.t += dt) / l.seconds), rise = Math.sin(k * Math.PI) * (3.5 + .22 * Math.abs(l.high - l.low));
    const wx = l.from.wx + (l.to.wx - l.from.wx) * k, wy = l.from.wy + (l.to.wy - l.from.wy) * k;
    this.angle = this.goal = Math.atan2(wx, wy);
    this.radius = Math.max(KEEP_OUT, Math.hypot(wx, wy));
    // 오를 때는 먼저 솟고, 내릴 때는 늦게 떨어진다
    this.height = l.low + (l.high - l.low) * (l.high > l.low ? 1 - (1 - k) ** 2 : k * k);
    this.place(cat);
    cat.group.position.y += rise;
    cat.group.rotation.set(k < 1 ? -.34 * Math.cos(Math.PI * k) : 0, cat.group.rotation.y, 0);
    cat.wiggle = 1; this.standing = 0; this.napping = false;
    cat.pose(k < .1 || k > .9 ? 'crouch' : 'leap', this.elapsed, 'play');
    this.track(cat);
    if (k >= 1) { this.leap = undefined; this.onBound?.(true); }
    return true;
  }

  /** 걷는 중이면 몸이 움직인 만큼 발을 디디고, 멈추면 발을 모아 잠깐 서 있다가 rest로 쉰다. */
  private stroll(cat: CatModel, dt: number, walking: boolean, t: number, rest: CatPose, eyes?: CatEyes, stand = 0): void {
    this.standing = walking ? 0 : this.standing + dt;
    if (this.standing > stand && !(cat.current === 'walk' && cat.gait.moving)) {
      if (cat.shift(dt, rest)) { cat.pose(rest, t, eyes); this.track(cat); return; }
    } else if (!cat.shift(dt, 'walk', .07)) { cat.pose(cat.current, t); this.track(cat); return; }
    const at = cat.group.position, turn = cat.group.rotation.y, dx = at.x - this.last.x, dz = at.z - this.last.z, far = Math.hypot(dx, dz);
    // 멀리 옮겨 놓은 것은 걸음이 아니다
    const jumped = dt <= 0 || far > 3 + 40 * dt, k = jumped ? 0 : 1 / (dt * SCALE), s = Math.sin(turn), c = Math.cos(turn);
    cat.walk(dt, { side: (dx * c - dz * s) * k, ahead: (dx * s + dz * c) * k, spin: jumped ? 0 : turnTo(this.facing, turn) / dt }, t);
    this.track(cat);
  }
  private track(cat: CatModel): void {
    this.last.copy(cat.group.position);
    this.facing = cat.group.rotation.y;
    if (this.leap) this.contact.visible = false; else this.lie(cat);
  }
  /** 바닥의 기울기대로 몸을 눕히고 그늘을 깐다. 그늘은 해를 등진 쪽으로 조금 밀린다 */
  private lie(cat: CatModel): void {
    const at = this.spot, on = stance(this.ground, at.wx, at.wy), yaw = cat.group.rotation.y;
    this.slopeE += (on.east - this.slopeE) * .16; this.slopeN += (on.north - this.slopeN) * .16;
    const up = lean.set(-this.slopeE, 1, this.slopeN).normalize().applyAxisAngle(UP, -yaw);
    cat.group.rotation.set(Math.atan2(up.z, up.y), yaw, Math.asin(-up.x));
    const { contact } = this, wide = cat.current === 'curl' || cat.current === 'loaf', walk = cat.current === 'walk';
    contact.visible = true;
    contact.position.set(-.3, .05, -.1).applyAxisAngle(UP, -yaw);
    contact.scale.set(wide ? 2.9 : walk ? 1.9 : 2.4, 1, wide || walk ? 2.6 : 2.4);
  }

  private place(cat: CatModel): void { cat.group.position.set(this.radius * Math.sin(this.angle), .06 + this.height, -this.radius * Math.cos(this.angle)); }
  /** 무거운 몸을 돌린다. 똑바로 뒤돌 때 마우스가 떨려도 돌던 쪽으로 계속 돈다 */
  private turn(cat: CatModel, yaw: number, dt: number): void {
    let left = turnTo(cat.group.rotation.y, yaw);
    if (Math.abs(left) > 2.7 && left * this.whirl < 0) left += 2 * Math.PI * this.whirl;
    if (Math.abs(left) > .05) this.whirl = Math.sign(left);
    cat.group.rotation.y += Math.sign(left) * Math.min(Math.abs(left) * (1 - Math.exp(-8 * dt)), TURN * dt);
  }
  private face(cat: CatModel, yaw: number, rate: number, dt: number): void {
    cat.group.rotation.y += turnTo(cat.group.rotation.y, yaw) * (1 - Math.exp(-rate * dt));
  }
}
