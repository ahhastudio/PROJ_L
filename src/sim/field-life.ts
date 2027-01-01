// 고양이로 돌아다닐 때 둘레의 들판 몬스터가 사는 모습(순수 계산).
// 평소에는 무리 안에서 몇 마리씩 둘러앉아 떠들고, 자고, 어슬렁거리고, 쫓아다닌다. 고양이가 다가오면 놀라 달아났다가
// 멀찍이서 지켜보고, 가고 나면 제자리로 돌아온다. 옮겨 간 자리는 Population.placed에 적어 공격도 보이는 자리에서 맞는다.
import { PACK, SPREAD, type Population, type WorldPoint } from './population';
import type { VisitorPose } from './yard-visitors';

/** 이 둘레(m)의 몬스터가 움직인다. 이보다 KEEP만큼 더 멀어지면 잊는다 */
export const LIFE_RANGE = 150;
const KEEP = 30;
/** 고양이가 이만큼 움직이면 둘레를 다시 훑는다(m). 새로 든 몬스터가 이보다 멀면 처음부터 제 할 일을 하고 있다 */
const RESCAN = 15, SETTLED = 95;
/** 원래 자리에서 달아나는 한계(m) */
export const STRAY = 40;
const JUMP = .3, LEAD = .6;
/** 공격이 끝난 자리에서 이 안(m)의 마물이 놀라고 화낸다. 발을 구르며 씩씩대는 시간(초) */
const ROUSE = 60, FUME = .5;

type Habit = 'ring' | 'nap' | 'stroll' | 'chase' | 'look';
interface Nature {
  /** 놀라 달아나는 거리(m), 달아나는 빠르기(m/s) */
  fear: number; speed: number;
  /** 등을 보이지 않고 으르렁대며 물러선다 */
  backs?: true;
  /** 하는 일의 비중: 둘러앉기, 낮잠, 어슬렁, 쫓아다니기, 두리번 */
  habits: readonly [number, number, number, number, number];
}
const HABITS: readonly Habit[] = ['ring', 'nap', 'stroll', 'chase', 'look'];
const NATURE: Record<string, Nature> = {
  goblin: { fear: 12, speed: 12, habits: [5, 2, 3, 2, 1] },
  wolf: { fear: 10.5, speed: 10, backs: true, habits: [0, 4, 3, 4, 1] },
  orc: { fear: 11, speed: 10, habits: [5, 3, 3, 0, 1] },
  spider: { fear: 13, speed: 16, habits: [0, 1, 5, 4, 1] },
  skeleton: { fear: 9.5, speed: 11, habits: [4, 2, 4, 1, 1] },
  golem: { fear: 7, speed: 5, habits: [0, 4, 3, 0, 4] },
  demon: { fear: 9.5, speed: 9, backs: true, habits: [4, 1, 4, 0, 3] },
};

export interface Critter {
  readonly id: number;
  readonly type: string;
  /** 지금 선 자리 */
  readonly at: WorldPoint;
  pose: VisitorPose;
  phase: number;
  /** 그리는 방향(집을 볼 때가 atan2(wx, wy)) */
  yaw: number;
  speed: number;
  hop: number;
  alertTime: number;
  mood: 'calm' | 'startle' | 'flee' | 'watch' | 'rage';
  /** 이 상태로 지낸 시간(초). 놀랄 때는 음수에서 시작해 저마다 조금 늦게 뛴다 */
  t: number;
  readonly nature: Nature;
  readonly habit: Habit;
  /** 결계에 막혀 화만 낸다 */
  held?: boolean;
  /** 저마다의 난수 0..1 */
  readonly seed: number;
  /** 무리가 옮겨 온 원래 자리 */
  bx: number;
  by: number;
  /** 원래 자리에서 모임 한가운데까지, 모임에서의 순번과 모인 수 */
  readonly gx: number;
  readonly gy: number;
  readonly order: number;
  readonly party: number;
}

/** 조종하는 고양이. ready: 달려 나가려고 모은 몫(0..1), aim: 겨눈 방위 */
export interface Menace { wx: number; wy: number; ready: number; aim: number }

const TAU = Math.PI * 2;
/** 고양이가 멈춘 뒤 다가오기까지(초), 궁금해하는 거리(m) */
const BOLD = 1.1, CURIOUS = 62;
const hash = (a: number, b: number): number => { let i = Math.imul(a ^ (a >>> 16), 0x7feb352d) ^ Math.imul(b + 0x9e37, 0x846ca68b); i = Math.imul(i ^ (i >>> 15), 0x846ca68b); return ((i ^ (i >>> 16)) >>> 0) / 4294967296; };
/** 무리 한가운데에서 본 자리를 모임 칸(한 변 3칸)으로 나눈다 */
const SIDE = SPREAD * Math.SQRT2, SLOT = SIDE / 3;
const slot = (v: number): number => Math.max(0, Math.min(2, Math.floor((v + SIDE / 2) / SLOT)));

export class FieldLife {
  private readonly critters = new Map<number, Critter>();
  private clock = 0;
  private seenX = Number.NaN;
  private seenY = Number.NaN;
  private seenAt = -1;
  /** 고양이가 직전에 있던 자리와 움직이는 빠르기 */
  private lastX = Number.NaN;
  private lastY = Number.NaN;
  /** 고양이가 가만히 앉아 있은 시간(초). 이만큼 지나면 궁금해진 녀석들이 슬금슬금 다가온다 */
  private still = 0;
  /** 용의 보물 더미에는 고양이만 오른다 */
  onTreasure: (wx: number, wy: number) => boolean = () => false;
  private vx = 0;
  private vy = 0;

  constructor(private readonly population: Population, private readonly cellSize: number) {}

  get size(): number { return this.critters.size; }
  get(id: number): Critter | undefined { return this.critters.get(id); }
  values(): IterableIterator<Critter> { return this.critters.values(); }

  /** 모두 원래 자리로 돌려놓는다(화면이 가려졌을 때만 부른다). */
  clear(): void {
    if (!this.critters.size) return;
    this.critters.clear();
    this.seenX = this.seenY = this.lastX = this.lastY = Number.NaN;
    this.population.settle();
  }

  /** 모아 쏜 공격이 여기까지 왔다: 둘레의 마물이 깜짝 놀라고, 화가 나서 공격이 온 길(bearing)로 집을 향해 달린다. 화난 수를 돌려준다.
   * gate: 아직 막혀 있는 결계의 거리(m). 그 너머의 마물은 화만 내고 넘어오지 못한다. 세지도 않는다 */
  rouse(wx: number, wy: number, bearing: number, gate = Infinity): number {
    this.scan(wx, wy);
    this.stormX = wx; this.stormY = wy; this.storm = bearing;
    let n = 0;
    for (const c of this.critters.values()) {
      const far = Math.hypot(c.at.wx - wx, c.at.wy - wy);
      if (far > ROUSE || !this.population.inField(c.id)) continue;
      c.held = (this.population.birthZone(c.id)?.from ?? 0) >= gate;
      this.enter(c, 'rage', -far / 160 - .15 * c.seed);
      if (!c.held) n++;
    }
    return n;
  }
  private storm = 0;
  private stormX = 0;
  private stormY = 0;

  private rage(c: Critter, dt: number): void {
    if (c.t < 0) return;
    const { at } = c, jump = JUMP + .15 * c.seed, t = c.t - jump;
    if (t < 0) {
      c.pose = 'startle';
      c.alertTime = c.t;
      c.hop = .9 * Math.sin(Math.PI * Math.min(1, c.t / JUMP));
      this.face(c, Math.atan2(this.stormX - at.wx, this.stormY - at.wy), 16, dt);
      return;
    }
    const u = Math.sin(this.storm), v = Math.cos(this.storm), side = at.wx * v - at.wy * u, slant = Math.max(-.9, Math.min(.9, -side / 25));
    const gone = Math.hypot(at.wx - c.bx, at.wy - c.by), home = Math.atan2(-u + v * slant, -v - u * slant);
    if (t < FUME || c.held || gone > STRAY - 1) {
      // 씩씩대며 발을 구른다
      c.pose = 'taunt';
      c.hop = .3 * Math.abs(Math.sin(c.phase * 9));
      this.face(c, home, 9, dt);
      return;
    }
    c.pose = 'walk';
    c.speed = Math.min(1, (t - FUME) / .25) * c.nature.speed * (1.15 + .35 * c.seed);
    const size = Math.hypot(1, slant);
    at.wx += (-u + v * slant) / size * c.speed * dt; at.wy += (-v - u * slant) / size * c.speed * dt;
    c.hop = .12 * Math.abs(Math.sin(c.phase * 14));
    this.face(c, home, 14, dt);
  }

  /** cat이 없으면 무서울 것이 없다: 있던 몬스터가 제 할 일로 돌아간다. */
  step(dt: number, cat?: Menace): void {
    if (!(dt > 0)) return;
    this.clock += dt;
    if (cat) {
      const moved = Math.hypot(cat.wx - this.lastX, cat.wy - this.lastY), k = 1 - Math.exp(-8 * dt);
      // 멀리 옮겨 온 것은 걸음이 아니다
      if (moved < 3 + 40 * dt) { this.vx += ((cat.wx - this.lastX) / dt - this.vx) * k; this.vy += ((cat.wy - this.lastY) / dt - this.vy) * k; }
      else this.vx = this.vy = 0;
      this.still = cat.ready > 0 || this.vx * this.vx + this.vy * this.vy > 1 ? 0 : this.still + dt;
      this.lastX = cat.wx; this.lastY = cat.wy;
      if (!(Math.hypot(cat.wx - this.seenX, cat.wy - this.seenY) < RESCAN) || this.seenAt !== this.population.revision) this.scan(cat.wx, cat.wy);
    } else if (this.critters.size && this.seenAt !== this.population.revision) this.rebase();
    for (const c of this.critters.values()) {
      if (!this.population.inField(c.id)) { this.forget(c); continue; }
      this.live(c, dt, cat);
    }
  }

  private forget(c: Critter): void { this.critters.delete(c.id); this.population.placed.delete(c.id); }

  /** 무리가 옮겨 간 만큼 돌아갈 자리도 옮긴다. */
  private rebase(): void {
    this.seenAt = this.population.revision;
    const p = { id: 0, wx: 0, wy: 0 };
    for (const c of this.critters.values()) { this.population.base(c.id, p); c.bx = p.wx; c.by = p.wy; }
  }

  private scan(x: number, y: number): void {
    this.seenX = x; this.seenY = y;
    this.rebase();
    for (const c of this.critters.values()) if (Math.hypot(c.bx - x, c.by - y) > LIFE_RANGE + KEEP) this.forget(c);
    const cs = this.cellSize, fresh: number[] = [], p = { id: 0, wx: 0, wy: 0 };
    for (let cx = Math.floor((x - LIFE_RANGE) / cs); cx <= Math.floor((x + LIFE_RANGE) / cs); cx++)
      for (let cy = Math.floor((y - LIFE_RANGE) / cs); cy <= Math.floor((y + LIFE_RANGE) / cs); cy++)
        this.population.cellMembers(cx, cy, id => { if (!this.critters.has(id)) fresh.push(id); });
    for (const id of fresh) {
      this.population.base(id, p);
      if (Math.hypot(p.wx - x, p.wy - y) <= LIFE_RANGE) this.meet(id, p.wx, p.wy, Math.hypot(p.wx - x, p.wy - y) > SETTLED);
    }
  }

  /** 같은 무리에서 가까이 선 몇 마리가 한 모임이다. 무리의 난수로만 정해 언제 만나도 같은 모임이다. */
  private meet(id: number, bx: number, by: number, settled: boolean): void {
    const { population } = this, pack = Math.floor(id / PACK), type = population.species(id), nature = NATURE[type] ?? NATURE.goblin;
    const mine = population.offset(id), sx = slot(mine.x), sy = slot(mine.y), group = pack * 9 + sx * 3 + sy;
    let order = 0, party = 0;
    for (let k = pack * PACK; k < (pack + 1) * PACK; k++) {
      const o = population.offset(k);
      if (slot(o.x) !== sx || slot(o.y) !== sy || population.species(k) !== type || !population.inField(k)) continue;
      if (k < id) order++;
      party++;
    }
    let pick = hash(group, type.length) * nature.habits.reduce((a, b) => a + b, 0), h = 0;
    while (h < 4 && (pick -= nature.habits[h]) >= 0) h++;
    const alone = party < 2 && (HABITS[h] === 'ring' || HABITS[h] === 'chase');
    const c: Critter = {
      id, type, at: { id, wx: bx, wy: by }, pose: 'wait', phase: hash(id, 1) * 20, yaw: Math.atan2(bx, by), speed: 0, hop: 0, alertTime: 0,
      mood: 'calm', t: 0, nature, habit: alone ? 'stroll' : HABITS[h], seed: hash(id, 2), bx, by,
      gx: (sx - 1) * SLOT + (hash(group, 3) - .5) * 3 - mine.x, gy: (sy - 1) * SLOT + (hash(group, 4) - .5) * 3 - mine.y, order, party,
    };
    if (settled) { this.errand(c, 0); c.at.wx = this.toX; c.at.wy = this.toY; c.yaw = hash(id, 5) * TAU; }
    this.critters.set(id, c);
    population.placed.set(id, c.at);
  }

  private toX = 0;
  private toY = 0;
  /** 평소에 갈 자리(toX, toY)와 빠르기를 정한다. 다 와서 쉴 때의 자세를 돌려준다. */
  private errand(c: Critter, now: number): { pace: number; pose: VisitorPose; face?: number } {
    this.toX = c.bx; this.toY = c.by;
    const own = now + c.seed * 40;
    if (c.habit === 'ring') {
      const a = c.order / c.party * TAU + c.party, r = .9 + .34 * c.party, turn = Math.floor(own / 6), said = hash(c.id, turn);
      this.toX += c.gx + r * Math.sin(a); this.toY += c.gy + r * Math.cos(a);
      return { pace: 2.4, face: a + Math.PI, pose: said < .42 ? 'sit' : said < .78 ? 'chat' : said < .9 ? 'taunt' : 'wait' };
    }
    if (c.habit === 'chase') {
      // 한참 뱅글뱅글 쫓아다니다 숨을 고른다. 모임이 함께 뛰고 함께 쉰다
      const beat = now + c.party * 3 + Math.abs(c.gx + c.bx) % 7, turn = beat % 15;
      const run = Math.min(turn, 10) + Math.floor(beat / 15) * 10, a = run * 1.15 - c.order * .5;
      this.toX += c.gx + 4.6 * Math.sin(a); this.toY += c.gy + 4.6 * Math.cos(a);
      return { pace: 7, pose: turn > 10 ? c.order ? 'taunt' : 'wait' : 'wait' };
    }
    if (c.habit === 'stroll') {
      const leg = Math.floor(own / 7);
      this.toX += (hash(c.id, leg * 2 + 10) - .5) * 12; this.toY += (hash(c.id, leg * 2 + 11) - .5) * 12;
      return { pace: c.nature.speed > 14 ? 3.4 : 1.5, pose: 'wait' };
    }
    if (c.habit === 'nap') return { pace: 1.6, pose: 'sleep', face: c.seed * TAU };
    return { pace: 1.6, pose: hash(c.id, Math.floor(own / 5)) < .25 ? 'taunt' : 'wait', face: hash(c.id, 90 + Math.floor(own / 4)) * TAU };
  }

  private live(c: Critter, dt: number, cat?: Menace): void {
    c.phase += dt; c.t += dt;
    c.speed = c.hop = 0;
    if (c.mood === 'rage') { this.rage(c, dt); return; }
    const { at, nature } = c;
    let dx = cat ? at.wx - cat.wx : 0, dy = cat ? at.wy - cat.wy : 0;
    const toCat = Math.atan2(-dx, -dy);
    // 걸어오는 고양이는 반걸음 앞까지 무섭다: 앞길에서는 일찍 비킨다
    const { vx, vy } = this, v2 = vx * vx + vy * vy;
    if (cat && v2 > 4) { const u = Math.max(0, Math.min(LEAD, (dx * vx + dy * vy) / v2)); dx -= vx * u; dy -= vy * u; }
    const d = cat ? Math.hypot(dx, dy) : Infinity;
    const courage = cat && c.seed > .3 && d < CURIOUS ? Math.max(0, Math.min(1, (this.still - BOLD - 1.6 * c.seed) / 1.5)) : 0;
    const fear = nature.fear * (.88 + .24 * c.seed) * (1 - .8 * courage), aimed = !!cat && cat.ready > 0 && d < 75 && Math.cos(toCat + Math.PI - cat.aim) > .93;
    if (c.mood === 'calm') {
      // 자는 녀석은 코앞에 와야 깬다
      const asleep = c.pose === 'sleep';
      if (d < fear * (asleep ? .6 : 1)) this.enter(c, 'startle', -.3 * c.seed);
      else if (!asleep && (d < fear + 6 || aimed || courage > 0)) this.enter(c, 'watch');
    } else if (c.mood === 'watch' && d < fear) this.enter(c, c.alertTime ? 'flee' : 'startle', c.alertTime ? 0 : -.2 * c.seed);

    if (c.mood === 'startle') {
      if (c.t < 0) return;
      c.pose = 'startle';
      c.alertTime = c.t;
      c.hop = .75 * Math.sin(Math.PI * Math.min(1, c.t / JUMP));
      this.face(c, toCat, 16, dt);
      if (c.t >= JUMP + .15 * c.seed) this.enter(c, 'flee');
      return;
    }
    if (c.mood === 'flee') { this.flee(c, dt, dx, dy, d, toCat, fear); return; }
    if (c.mood === 'watch') {
      c.pose = 'wait';
      this.face(c, toCat, 7, dt);
      // 겨눈 쪽에서는 무서워 떤다
      if (aimed) { c.hop = .1 * cat!.ready * Math.abs(Math.sin(c.phase * 38)); c.yaw += .12 * cat!.ready * Math.sin(c.phase * 47); c.t = Math.min(c.t, 1); return; }
      if (courage > 0) { this.peek(c, dt, dx, dy, d, toCat, courage); return; }
      // 고양이가 멀어지면 돌아간다. 돌아갈 자리 곁에 아직 있으면 계속 지켜본다
      this.errand(c, this.clock);
      const near = cat ? Math.hypot(this.toX - cat.wx, this.toY - cat.wy) : Infinity;
      if (c.t > 1.2 + 2.5 * c.seed && d > fear + 8 && near > fear + 8) { this.enter(c, 'calm'); c.alertTime = 0; }
      return;
    }
    const todo = this.errand(c, this.clock), mx = this.toX - at.wx, my = this.toY - at.wy, far = Math.hypot(mx, my);
    if (far > .25) {
      // 멀리 달아났던 녀석은 걸음을 재촉한다
      c.speed = Math.min(far > 14 ? Math.max(4.5, todo.pace) : todo.pace, far / dt);
      at.wx += mx / far * c.speed * dt; at.wy += my / far * c.speed * dt;
      c.pose = 'walk';
      this.face(c, Math.atan2(mx, my), 8, dt);
      return;
    }
    c.pose = todo.pose;
    if (todo.pose === 'chat') c.hop = .1 * Math.max(0, Math.sin(this.clock * 5 + c.order * 2.1));
    else if (todo.pose === 'taunt') c.hop = .28 * Math.abs(Math.sin(c.phase * 6));
    if (todo.face !== undefined) this.face(c, todo.face, 5, dt);
  }

  /** 몇 걸음 다가오다 멈칫하고 다시 다가와, 코앞에 둘러서서 갸웃거린다. 고양이가 움직이면 그대로 놀라 달아난다. */
  private peek(c: Critter, dt: number, dx: number, dy: number, d: number, toCat: number, courage: number): void {
    const left = d - 9.5 - 13 * hash(c.id, 71), step = Math.sin(c.phase * 2.1 + c.seed * 40), { at } = c;
    if (left > .4 && step > -.35) {
      const go = Math.min(left, (left > 14 ? 7 : 3.4) * (.7 + .5 * c.seed) * courage * dt), wx = at.wx - dx / d * go, wy = at.wy - dy / d * go;
      if (Math.hypot(wx - c.bx, wy - c.by) < STRAY && !this.onTreasure(wx, wy)) {
        at.wx = wx; at.wy = wy;
        c.speed = go / dt; c.pose = 'walk'; c.hop = .05 * Math.abs(Math.sin(c.phase * 9));
      }
    } else if (left <= .4 && hash(c.id, Math.floor(this.clock / 1.4 + c.seed * 9)) > .72) c.hop = .3 * Math.abs(Math.sin(c.phase * 6));
    this.face(c, toCat, 7, dt);
    // 고양이가 다시 움직이면 처음 본 것처럼 화들짝 놀란다
    c.alertTime = 0;
  }

  private flee(c: Critter, dt: number, dx: number, dy: number, d: number, toCat: number, fear: number): void {
    const { at, nature } = c;
    if (d > fear + 2 + 9 * c.seed) { this.enter(c, 'watch'); c.alertTime = 1; return; }
    // 고양이가 걸어오는 쪽에 있으면 옆으로 비켜 길이 갈라진다
    let ux = dx / Math.max(.01, d), uy = dy / Math.max(.01, d);
    const pace = Math.hypot(this.vx, this.vy);
    if (pace > 2) {
      const hx = this.vx / pace, hy = this.vy / pace, ahead = Math.max(0, ux * hx + uy * hy), across = dx * hy - dy * hx, side = Math.abs(across) > 1 ? Math.sign(across) : c.seed < .5 ? -1 : 1;
      ux += hy * side * 1.5 * ahead; uy -= hx * side * 1.5 * ahead;
    }
    const sway = .5 * Math.sin(c.phase * 2.3 + c.seed * 30), s = Math.sin(sway), k = Math.cos(sway);
    [ux, uy] = [ux * k + uy * s, uy * k - ux * s];
    // 너무 멀리 왔으면 더 나가지 않고 옆으로 돈다
    const ox = at.wx - c.bx, oy = at.wy - c.by, gone = Math.hypot(ox, oy);
    if (gone > STRAY - 4) { const out = (ux * ox + uy * oy) / gone; if (out > 0) { ux -= ox / gone * out; uy -= oy / gone * out; } }
    const size = Math.max(.2, Math.hypot(ux, uy)), growl = !!nature.backs && d > fear * .55;
    // 발밑에 깔릴 뻔하면 냅다 뛴다
    c.speed = nature.speed * (.85 + .3 * c.seed) * (growl ? .8 : d < 7 ? 1.7 : 1);
    at.wx += ux / size * c.speed * dt; at.wy += uy / size * c.speed * dt;
    const nx = at.wx - c.bx, ny = at.wy - c.by, over = Math.hypot(nx, ny);
    if (over > STRAY) { at.wx = c.bx + nx / over * STRAY; at.wy = c.by + ny / over * STRAY; }
    c.pose = growl ? 'walk' : 'flee';
    c.hop = .14 * Math.abs(Math.sin(c.phase * 15));
    this.face(c, growl ? toCat : Math.atan2(ux, uy), 14, dt);
  }

  private enter(c: Critter, mood: Critter['mood'], t = 0): void { c.mood = mood; c.t = t; }
  /** heading 방위를 보게 돌린다. 그리는 방향은 방위의 반대다(집을 보면 atan2(wx, wy)). */
  private face(c: Critter, heading: number, rate: number, dt: number): void {
    const left = heading + Math.PI - c.yaw;
    c.yaw += Math.atan2(Math.sin(left), Math.cos(left)) * (1 - Math.exp(-rate * dt));
  }
}
