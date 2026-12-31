// 마당으로 오는 걸음새. 늑대는 껑충껑충 뛰어오르고, 거미는 멈칫했다가 와락 달려들고, 고블린은 뒤뚱거리다 데굴데굴 구른다.
// 고블린은 목말을 타고 탑으로 오거나 늑대 등에 올라타 오기도 한다. 탄 몸도 저마다 한 마리라 따로 맞고 따로 쓰러진다.
import type { Rng } from './rng';
import type { Monster } from './types';
import type { Guest } from './yard-visitors';

export interface March {
  pitch: number; roll: number; tumble: number; squash: number; run: string | null; runAt: number; kick: number;
  /** 박자, 저마다의 씨앗, 몇 층째인지(높이 m), 내던져진 뒤 지난 시간과 그때 높이, 덤비기 전 움찔 */
  beat: number; seed: number; perch: number; toss: number; tossFrom: number; brace: number; step: number;
  /** 눈앞에서 올라타는 중: 뛰어오르기까지 남은 시간, 오른 정도 0..1, 떠난 자리 */
  wait: number; climb: number; fromX: number; fromY: number;
  /** 누군가를 태우고 있던 마지막 때 */
  loaded: number;
  mount: Guest | null; mountBody: Monster | null;
  /** 바로 앞 순간의 높이와 고개, 그 값을 잰 몸 */
  air: number; nod: number; airOf: Monster | null;
}

export const BRACE_SECONDS = .55;
const TOSS_SECONDS = .6, SHOULDERS = 1, SADDLE = .62, STEP_OFF = 5.5, FAR_START = 110;
const TAU = Math.PI * 2;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export function freshMarch(rng: Rng): March {
  return { pitch: 0, roll: 0, tumble: 0, squash: 0, run: null, runAt: 0, kick: 0, beat: rng.range(0, 8), seed: rng.next(), perch: 0, toss: 9, tossFrom: 0, brace: 0, step: 0,
    wait: 0, climb: 1, fromX: 0, fromY: 0, loaded: -9, mount: null, mountBody: null, air: 0, nod: 0, airOf: null };
}
export function stillMarch(g: March): void { g.pitch = g.roll = g.tumble = g.squash = 0; g.run = null; }

export function board(g: Guest, on: Guest): void { g.mount = on; g.mountBody = on.monster; g.delay = 0; g.perch = -1; }
/** 목말 탑: 멀리서 떠날 때만 짝을 지어, 눈앞에서 순간이동하지 않는다. */
export function stack(band: Guest[]): void {
  if (band.length < 2 || band.some((g) => g.range < FAR_START || g.monster.type !== 'goblin')) return;
  for (let i = 1; i < band.length; i++) board(band[i], band[i - 1]);
  band[0].march *= .72;
}
/** 늑대마다 고블린 하나씩 태운다 */
export function saddle(band: Guest[]): void {
  const goblins = band.filter((g) => g.monster.type === 'goblin' && g.range >= FAR_START);
  band.filter((g) => g.monster.type === 'wolf' && g.range >= FAR_START).forEach((w, i) => { if (goblins[i]) board(goblins[i], w); });
}
const holds = (g: Guest): boolean => !!g.mount && g.mount.monster === g.mountBody && g.mount.monster.alive;

/** 박자를 넘기고 지금 박자 안의 자리 0..1을 돌려준다. 박자가 바뀔 때 발을 디딘다. */
function turn(g: Guest, by: number): number {
  const was = Math.floor(g.beat);
  g.beat += by;
  if (Math.floor(g.beat) !== was) { g.step++; g.kick++; }
  return g.beat - Math.floor(g.beat);
}

/** 이번 걸음의 몸짓을 정하고, 빠르기에 곱할 몫을 돌려준다(한 박자를 통틀면 1 안팎). */
export function gait(g: Guest, d: number, dt: number, time: number, clumsy: number): number {
  const lively = clamp01((d - 1.5) / 5) * g.slow, kind = g.monster.type;
  if (kind === 'knight') return 1;
  if (kind === 'wolf') {
    const every = g.raider ? 3 : 4, u = turn(g, dt / (g.step % every ? .46 : .6)), leap = g.step % every === 0;
    // 발을 디딘 동안 움츠렸다가 뜬다. 고개는 뜰 때 들리고 내려올 때 숙이며, 디딜 때는 늘 바로 선다
    const a = clamp01((u - .15) / .7);
    g.run = 'gallop';
    g.runAt = u;
    g.hop = lively * (leap ? .85 : .2) * 4 * a * (1 - a);
    g.pitch = lively * (leap ? .3 : .12) * Math.sin(TAU * a);
    g.squash = lively * (leap ? .1 : .04) * grounded(u, .15, .85);
    return leap ? 1.15 : .95;
  }
  if (kind === 'spider') {
    const u = turn(g, dt / 1.25);
    g.run = 'scuttle';
    if (u < .3) { g.runAt = 0; g.squash = .2 * Math.sin(Math.PI * u / .3); return lerp(1, .06, lively); }
    const k = (u - .3) / .7;
    g.runAt = k * 4 % 1;
    if (g.step % (g.raider ? 2 : 3) === 0) {
      const a = clamp01(k / .78);
      if (a < 1) { g.run = 'pounce'; g.runAt = a; } else { g.runAt = 0; g.squash = lively * .14 * Math.sin(Math.PI * (k - .78) / .22); }
      g.hop = lively * (g.raider ? 1.35 : 1.15) * 4 * a * (1 - a);
      g.pitch = lively * .28 * Math.sin(TAU * a);
    } else { g.roll = lively * .16 * Math.sin(k * Math.PI * 8); g.hop = lively * .1 * Math.abs(Math.sin(k * Math.PI * 8)); }
    return lerp(1, 1.4, lively);
  }
  if (kind === 'goblin') {
    const u = turn(g, dt / .36);
    g.hop = lively * .2 * 4 * u * (1 - u);
    g.roll = lively * .16 * (g.step % 2 ? 1 : -1) * Math.sin(Math.PI * u);
    // 덜렁대는 녀석은 가끔 걸려 넘어져 공처럼 두 바퀴 굴러온다
    if (g.seed < clumsy * (g.raider ? 1.6 : 1) && time - g.loaded > .5 && d > 6) {
      const t = (g.beat * .36 + g.seed * 40) % 3.2;
      if (t < .95) {
        const k = t / .95;
        g.tumble = TAU * 2 * k;
        g.roll = 0;
        g.pose = 'sit';
        g.hop = .35 * Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k * .5);
        return 1.3;
      }
    }
    return 1;
  }
  const u = turn(g, dt / .45);
  g.hop = lively * .16 * 4 * u * (1 - u);
  return 1;
}

/** 박자의 앞뒤에서 발이 땅에 닿은 동안 눌린 정도 0..1 */
function grounded(u: number, off: number, on: number): number {
  return u < off ? Math.sin(Math.PI * (u / off * .5 + .5)) : u > on ? Math.sin(Math.PI * (u - on) / (1 - on) * .5) : 0;
}
/** 자리가 바뀌거나 다 와서 몸짓이 끊겨도 공중에 툭 튀어 오르거나 떨어지지 않는다: 높이와 고개는 정해진 빠르기로만 바뀐다. */
export function soften(guests: readonly Guest[], dt: number): void {
  const rise = 9 * dt, nod = 5 * dt;
  for (const g of guests) {
    if (g.monster.alive && g.airOf === g.monster && !g.mount && g.toss >= TOSS_SECONDS && g.pose !== 'startle' && g.pose !== 'flee') {
      g.hop = Math.max(g.air - rise, Math.min(g.air + rise, g.hop));
      g.pitch = Math.max(g.nod - nod, Math.min(g.nod + nod, g.pitch));
    }
    g.air = g.hop; g.nod = g.pitch; g.airOf = g.monster;
  }
}

/** 길의 행렬에서는 집이 이만큼(m) 가까워질 때까지 타고 온다 */
const QUEUE_OFF = 30;
function fling(g: Guest): void { g.mount = g.mountBody = null; g.toss = 0; g.tossFrom = g.hop; g.stride = Math.max(g.stride, 8); }

/** 탄 몸을 태운 몸 위로 옮긴다. 다 왔거나 태운 몸이 놀라면 앞으로 훌쩍 내던져지고, 태운 몸이 쓰러지면 한 층 내려앉거나 떨어진다. */
export function carry(guests: readonly Guest[], dt: number, time: number, notice: (g: Guest) => void, settle: (g: Guest) => void): void {
  for (const g of guests) {
    if (!g.monster.alive) { g.mount = null; continue; }
    if (g.mount) {
      g.phase += dt;
      while (g.mount && !holds(g)) {
        const under: Guest = g.mount, same = under.monster === g.mountBody && !!under.mount;
        g.mountBody = same ? under.mountBody : null;
        g.mount = same ? under.mount : null;
      }
      if (!g.mount) { fling(g); continue; }
      let root: Guest = g.mount, level = 1;
      while (root.mount && holds(root) && level < 8) { root = root.mount; level++; }
      root.loaded = time;
      notice(g);
      const scared = (p: string) => p === 'startle' || p === 'flee';
      if (scared(g.pose) || scared(root.pose) || (root.queued ? root.range < QUEUE_OFF : (root.pose === 'wait' && root.delay <= 0)
        || (root.range - root.home < (root.raider ? 1.6 : STEP_OFF) && root.brace <= 0))) { fling(g); continue; }
      const wolf = root.monster.type === 'wolf', seat = wolf ? SADDLE : SHOULDERS * level;
      g.perch = g.perch < 0 ? seat : g.perch + (seat - g.perch) * (1 - Math.exp(-9 * dt));
      // 위로 갈수록 크게 휘청인다
      const sway = wolf ? 0 : Math.sin(time * 3.1 + root.seed * 9) * .065 * level * level, nod = wolf ? 0 : Math.sin(time * 2.3 + root.seed * 5) * .06 * level;
      const u = Math.sin(root.yaw), v = Math.cos(root.yaw), m = g.monster;
      m.wx = root.monster.wx + v * sway - u * nod;
      m.wy = root.monster.wy - u * sway - v * nod;
      g.speed = 0;
      if (g.climb < 1) {
        // 제자리에서 뛰어올라 어깨에 앉는다
        if ((g.wait -= dt) <= 0) g.climb = Math.min(1, g.climb + dt / .45);
        const up = g.climb, c = up * up * (3 - 2 * up);
        m.wx = lerp(g.fromX, m.wx, c);
        m.wy = lerp(g.fromY, m.wy, c);
        settle(g);
        stillMarch(g);
        g.hop = (root.hop + seat) * c + 4.4 * up * (1 - up);
        g.yaw = root.yaw;
        g.pose = 'taunt';
        continue;
      }
      settle(g);
      g.hop = root.hop + g.perch;
      g.yaw = root.yaw;
      g.speed = root.speed;
      g.pitch = root.pitch * .6;
      g.roll = -sway * .35;
      g.tumble = g.squash = 0;
      g.run = null;
      g.pose = wolf ? 'sit' : 'taunt';
      continue;
    }
    if (g.toss >= TOSS_SECONDS) continue;
    const k = Math.min(1, (g.toss += dt) / TOSS_SECONDS);
    g.hop = Math.max(g.hop, g.tossFrom * (1 - k * k) + 3.6 * k * (1 - k));
    g.tumble = TAU * k;
    if (k >= 1) g.kick++;
  }
}
