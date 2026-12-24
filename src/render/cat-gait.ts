// 뚱냥이의 걸음. 몸을 직접 흔들지 않고 발부터 정한다: 디딘 발은 땅에 붙어 있고, 몸이 그 위로 넘어가면 다른 발이 떠서 앞으로 간다.
// 순서는 진짜 고양이처럼 뒷발, 같은 쪽 앞발, 반대쪽 뒷발, 반대쪽 앞발의 네 박자다. 빨라지면 대각선 두 발이 함께 나가는 총총걸음이 된다.
// 골반과 가슴은 디딘 쪽으로 실리고, 배와 방울은 용수철에 매달려 한 박자 늦게 따라온다. 모형 단위, 앞은 +z, 왼쪽은 +x.

/** 움직임(모형 단위/초): 왼쪽, 앞, 왼쪽으로 도는 빠르기(라디안/초) */
export interface Motion { side: number; ahead: number; spin: number }
export interface Foot {
  /** 땅에 닿는 발볼의 자리 */
  x: number; y: number; z: number;
  /** 발목이 꺾인 각. +면 발끝이 아래로 */
  pitch: number;
  /** 발에 실린 무게 0..1 */
  load: number;
}
/** 몸 한 덩이의 어긋남. 옮긴 거리와 기운 각 */
export interface Sway { x: number; y: number; z: number; yaw: number; roll: number; pitch: number }

/** 쉬는 발볼의 자리. 뒤 왼쪽, 앞 왼쪽, 뒤 오른쪽, 앞 오른쪽(걷는 순서) */
export const FEET = [{ x: .654, z: -.85 }, { x: .584, z: 1.14 }, { x: -.654, z: -.85 }, { x: -.584, z: 1.14 }] as const;
const TAU = 2 * Math.PI;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (v: number, a = 0, b = 1) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const frac = (v: number) => v - Math.floor(v);
/** 끝에서 뚝 멈추지 않고 부드럽게 막힌다 */
const soft = (v: number, most: number) => most * Math.tanh(v / most);
/** 0에서 떠서 peak에서 1, 1에서 다시 0. 양 끝이 부드럽다 */
const hump = (v: number, peak: number) => v < peak ? ease(v, 0, peak) : 1 - ease(v, peak, 1);

class Spring {
  v = 0;
  constructor(public x: number, private readonly hz: number, private readonly damp: number) {}
  step(to: number, dt: number): number {
    const w = TAU * this.hz;
    for (let n = Math.ceil(dt / .009), h = dt / n; n > 0; n--) { this.v += (w * w * (to - this.x) - 2 * this.damp * w * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
}

export class CatGait {
  /** 걸음의 몫. 1이면 네 발이 한 번씩 디뎠다 */
  phase = .8;
  /** 걷는 정도 0(섬)..1 */
  go = 0;
  /** 총총걸음의 정도 0..1 */
  run = 0;
  /** 1초에 몇 걸음 */
  pace = 1.5;
  readonly feet: Foot[] = FEET.map(f => ({ x: f.x, y: 0, z: f.z, pitch: 0, load: 1 }));
  readonly hips: Sway = { x: 0, y: 0, z: 0, yaw: 0, roll: 0, pitch: 0 };
  readonly chest: Sway = { x: 0, y: 0, z: 0, yaw: 0, roll: 0, pitch: 0 };
  readonly belly = { x: 0, y: 0, z: 0 };
  readonly head = { x: 0, y: 0, yaw: 0, pitch: 0, roll: 0 };
  readonly bell = { x: 0, y: 0 };
  /** 도는 쪽으로 몸이 휘는 정도, 꼬리가 뒤처지는 정도 */
  bend = 0;
  private readonly from = FEET.map(f => ({ x: f.x as number, z: f.z as number }));
  private readonly up = [false, false, false, false];
  private readonly move: Motion = { side: 0, ahead: 0, spin: 0 };
  private readonly sag = { x: new Spring(0, 2.1, .27), y: new Spring(0, 2.9, .17), z: new Spring(0, 2.0, .3) };
  private readonly ring = { x: new Spring(0, 2.6, .10), y: new Spring(0, 4.2, .16) };
  private readonly turn = new Spring(0, 1.3, .8);
  private readonly push = new Spring(0, 1.9, .55);
  private time = 0;

  /** 발을 디딜 틈이 남았는가. 멈춘 뒤에도 마지막 발을 모으는 동안은 참이다 */
  get moving(): boolean { return this.go > .02 || this.up.some(Boolean); }
  /** 걷는 동안 발이 땅에 붙어 있는 몫 */
  private get duty(): number { return mix(.655, .52, this.run); }
  /** 뒷발에 이어 같은 쪽 앞발이 닿기까지 */
  private get lag(): number { return mix(.215, .5, this.run); }
  private late(i: number): number { return (i > 1 ? .5 : 0) + (i % 2 ? this.lag : 0); }
  /** 이 발이 있는 자리에서 땅이 뒤로 흐르는 빠르기 */
  private flow(i: number): { x: number; z: number } { const { side, ahead, spin } = this.move, f = FEET[i]; return { x: side + spin * f.z, z: ahead - spin * f.x }; }

  update(dt: number, to: Motion): void {
    if (dt <= 0) return;
    dt = Math.min(dt, .1);
    const m = this.move, was = m.ahead, k = 1 - Math.exp(-14 * dt);
    this.time += dt;
    m.side = to.side; m.ahead = to.ahead; m.spin += (to.spin - m.spin) * k;
    const speed = Math.max(Math.hypot(m.side, m.ahead), Math.abs(m.spin) * .95), walk = speed > .12;
    this.run += (ease(speed, 5.2, 7.6) - this.run) * (1 - Math.exp(-4 * dt));
    this.go += ((walk ? ease(speed, 0, 1.6) : 0) - this.go) * (1 - Math.exp(-(walk ? 9 : 5) * dt));
    // 빠를수록 걸음도 넓어진다. 뚱냥이라 보폭은 좁고 발은 잰 편이다
    const want = walk ? clamp(speed / (1.34 + .19 * speed), 1.05, 3.2) : 1.7;
    this.pace += (want - this.pace) * (1 - Math.exp(-6 * dt));
    const { duty } = this;
    // 다 멈췄고 발도 제자리면 그대로 선다
    if (walk || this.up.some(Boolean) || this.feet.some((f, i) => Math.hypot(f.x - this.home(i), f.z - FEET[i].z) > .07)) this.phase += this.pace * dt;
    for (let i = 0; i < 4; i++) {
      const f = this.feet[i], u = frac(this.phase - this.late(i)), v = (u - duty) / (1 - duty), flow = this.flow(i), fore = i % 2 === 1;
      const x0 = this.home(i), z0 = FEET[i].z, far = Math.hypot(f.x - x0, f.z - z0);
      if (v > 0 && !this.up[i] && (walk || far > .07)) { this.up[i] = v < .6; this.from[i].x = f.x; this.from[i].z = f.z; }
      if (v <= 0) this.up[i] = false;
      if (!this.up[i]) {
        // 디딘 발: 몸이 간 만큼 그대로 뒤로 남는다
        const { x, z } = f, a = m.spin * dt;
        f.x = x - m.side * dt - z * a; f.z = z - m.ahead * dt + x * a;
        // 발뒤꿈치가 먼저 떨어지고 발끝으로 민다
        const peel = walk ? ease(u, duty * .74, duty) * this.go : 0;
        f.y = 0; f.pitch = peel * (fore ? .42 : .55); f.load = ease(u, -.02, .12) * (1 - ease(u, duty * .86, duty + .02)) * this.go + 1 - this.go;
        continue;
      }
      const half = duty / this.pace / 2, tx = x0 + clamp(flow.x * half, -.62, .62), tz = z0 + clamp(flow.z * half, -.82, .82);
      // 뜬 발: 얼른 들어 올려 앞으로 접어 나르고, 끝에서는 발끝부터 살며시 내려놓는다
      const go = mix(ease(v), Math.sin(v * Math.PI / 2), .22), reach = clamp(Math.hypot(tx - this.from[i].x, tz - this.from[i].z) / .8, .3, 1);
      const out = Math.sin(Math.PI * v) * (fore ? .06 : .13);              // 통통한 배를 비켜 바깥으로 돌려 나간다
      f.x = mix(this.from[i].x, tx, go) + Math.sign(FEET[i].x) * out * reach;
      f.z = mix(this.from[i].z, tz, go);
      f.y = hump(v, .40) * (fore ? .27 : .17) * (1 + .25 * this.run) * reach;
      const back = flow.z < -.2 ? .35 : 1;
      f.pitch = back * reach * (mix(fore ? .42 : .55, 0, ease(v, 0, .2)) + (fore ? .95 : .62) * hump(clamp(v / .78), .36) - .30 * hump(clamp((v - .62) / .38), .5));
      f.load = 0;
    }
    this.body(dt, (m.ahead - was) / dt);
  }

  /** 걸을 때는 두 발자국이 가운데로 모인다 */
  private home(i: number): number { return FEET[i].x * (1 - .20 * this.go * (1 - .4 * this.run)); }

  private body(dt: number, thrust: number): void {
    const { hips, chest, head, belly, bell, go, run } = this, q = go * mix(1, .62, run);
    const wave = (at: number) => Math.sin(TAU * (this.phase - at)), mid = this.duty / 2;
    const breath = Math.sin(this.time * 2.4) * .012;
    // 디딘 뒷발 쪽으로 엉덩이가 실리고 그쪽 골반이 솟는다. 반대쪽은 처진다
    const h = wave(mid - .25), hy = Math.cos(TAU * this.phase);
    hips.x = .185 * q * h; hips.roll = .135 * q * h; hips.yaw = -.135 * q * hy;
    const c = wave(mid - .25 + this.lag), cy = Math.cos(TAU * (this.phase - this.lag));
    chest.x = .095 * q * c; chest.roll = .060 * q * c; chest.yaw = -.070 * q * cy;
    // 한 걸음에 두 번: 발이 닿으면 살집이 털썩 내려앉고, 디딘 발 위를 넘으며 천천히 오른다
    const thud = (at: number) => { const u = frac(2 * (this.phase - at)); return u < .3 ? 1 - 2 * ease(u, 0, .3) : -1 + 2 * ease(u, .3, 1); };
    const drop = go * mix(.040, .075, run);
    hips.y = drop * thud(-.02) - .035 * go + breath; chest.y = drop * .85 * thud(this.lag - .02) - .025 * go + breath;
    // 떠나고 멈출 때 몸이 앞뒤로 쏠린다
    const lean = this.push.step(clamp(thrust * .012, -.12, .12), dt);
    hips.z = -.02 * go * thud(.1); chest.z = .02 * go * thud(this.lag + .1);
    hips.pitch = chest.pitch = -lean * .5; hips.y -= Math.max(0, lean) * .5; chest.y += Math.min(0, lean) * .5;
    // 도는 쪽으로 머리부터 휘고 엉덩이는 늦게 따라온다
    this.bend = this.turn.step(clamp(this.move.spin * .16, -.34, .34), dt);
    chest.yaw += this.bend * .55; hips.yaw -= this.bend * .5;
    // 매달린 살: 몸이 흔들린 뒤에 따라오고, 몸이 돌아와도 조금 더 간다
    const ax = (hips.x + chest.x) / 2 + (hips.roll + chest.roll) * .18, ay = (hips.y + chest.y) / 2;
    belly.x = soft(this.sag.x.step(ax, dt) - ax, .24);
    belly.y = soft(this.sag.y.step(ay, dt) - ay, .12);
    belly.z = soft(this.sag.z.step(-clamp(thrust * .010, -.15, .15), dt), .16);
    bell.x = soft((this.ring.x.step(chest.x, dt) - chest.x) * 1.8, .34);
    bell.y = soft((this.ring.y.step(chest.y, dt) - chest.y) * 1.4, .12);
    // 머리는 몸이 흔들려도 거의 그대로 떠 간다. 고양이는 눈을 흔들지 않는다
    head.x = chest.x * .42; head.y = chest.y * .85; head.yaw = this.bend * .95 - chest.yaw * .12;
    head.roll = -chest.roll * .30 - this.bend * .16; head.pitch = .032 * go * thud(this.lag + .14) + lean * .35;
  }

  /** 정해진 걸음의 모습을 바로 만든다(장면 확인과 오래 멈췄다 다시 보일 때) */
  settle(phase: number, to: Motion): void {
    this.phase = phase - 3; this.up.fill(false);
    this.feet.forEach((f, i) => { f.x = this.home(i); f.z = FEET[i].z; });
    const pace = clamp(Math.hypot(to.side, to.ahead) / (1.34 + .19 * Math.hypot(to.side, to.ahead)), 1.05, 3.2);
    this.pace = pace;
    for (let left = 3 / pace; left > 1e-6; left -= 1 / 60) this.update(Math.min(left, 1 / 60), to);
  }
}
