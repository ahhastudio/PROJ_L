// 버프 상자: 베개 낙하산을 타고 집 근처로 날아온다. 공중에서 맞히면 큰 버프, 땅에서 열면 작은 버프가
// 파티 전체에 걸린다. 한 번에 하나만 뜨고 열 때까지 사라지지 않는다. 플레이어의 공격만 상자를 연다.
import { CLASS_ORDER, type Boost, type BuffBoxRules, type PartyStats, type Projectile } from './types';

export type BoxHit = 'sky' | 'ground';
interface Vec3 { x: number; y: number; z: number }

/** 상자가 흔들리는 폭(m)과 빠르기(rad/s). 내려앉을 때 잦아든다. */
const SWAY = 5, SWAY_RATE = 1.5;
/** 공중 조준의 너그러움: 상자 둘레 3.4m, 멀어도 이 각도(라디안) 아래로는 줄지 않는다. */
const AIM_RADIUS = 3.4, AIM_MIN = .065;
/** 땅의 상자 반지름과 꼭대기 높이(m). */
const BOX_RADIUS = 1.8, BOX_TOP = 4.5;

export class BuffBox {
  state: 'waiting' | 'flying' | 'landed' = 'waiting';
  wx = 0; wy = 0; h = 0;
  /** 날아온 시간 또는 기다린 시간(초) */
  t = 0;
  private wait: number;
  private toX = 0; private toY = 0; private fromX = 0; private fromY = 0;

  constructor(private readonly rules: BuffBoxRules, private readonly rng: () => number) {
    this.wait = rules.first;
  }

  /**
   * 습격이 아닌 동안 부른다(부르지 않으면 멈춘다). bearing은 지금 보는 방위.
   * inYard가 거짓이면(쏜 기술을 따라가는 중) 다음 상자를 기다리는 시간만 흐른다: 못 보는 사이에 날아오거나 내려앉지 않는다.
   */
  step(dt: number, bearing: number, inYard = true): 'arrive' | 'land' | null {
    if (this.state === 'landed' || (this.state === 'flying' && !inYard)) return null;
    this.t += dt;
    if (this.state === 'waiting') {
      if (this.t < this.wait || !inYard) return null;
      this.arrive(bearing);
      return 'arrive';
    }
    this.place();
    if (this.t < this.rules.flight) return null;
    this.state = 'landed';
    this.t = 0;
    return 'land';
  }

  arrive(bearing: number): void {
    const { land, spreadDeg, from } = this.rules;
    const spread = spreadDeg * Math.PI / 180;
    const at = bearing + (this.rng() * 2 - 1) * spread, r = land[0] + (land[1] - land[0]) * this.rng();
    // 들어오는 길도 보는 쪽 안에 두어, 첫 순간부터 화면 근처에 있게 한다
    const start = bearing + (this.rng() * 2 - 1) * spread * .5;
    this.toX = Math.sin(at) * r; this.toY = Math.cos(at) * r;
    this.fromX = Math.sin(start) * from; this.fromY = Math.cos(start) * from;
    this.state = 'flying';
    this.t = 0;
    this.place();
  }

  /** 맞았다. 어디서 맞았는지 돌려주고 다음 상자를 기다린다. 상자가 없으면 null. */
  open(): BoxHit | null {
    if (this.state === 'waiting') return null;
    const hit = this.state === 'flying' ? 'sky' : 'ground';
    this.state = 'waiting';
    this.wait = this.rules.every;
    this.t = 0;
    return hit;
  }

  reset(): void {
    this.state = 'waiting';
    this.wait = this.rules.first;
    this.t = 0;
  }

  private place(): void {
    const k = Math.min(1, this.t / this.rules.flight);
    const dx = this.toX - this.fromX, dy = this.toY - this.fromY, len = Math.hypot(dx, dy) || 1;
    const side = Math.sin(this.t * SWAY_RATE) * SWAY * Math.min(1, k * 6) * (1 - k);
    this.wx = this.fromX + dx * k + dy / len * side;
    this.wy = this.fromY + dy * k - dx / len * side;
    this.h = this.rules.height * (1 - k);
  }
}

/** 파티 전체의 위력·폭·속도를 곱한다. 축복 뒤에 부르면 축복과도 곱해진다. */
export function boostStats(base: PartyStats, b: Boost): PartyStats {
  const wide = <T extends { power: number; halfWidth: number }>(s: T): T =>
    ({ ...s, power: s.power * b.power, halfWidth: s.halfWidth * b.range });
  const haste = { ...base.haste };
  for (const cls of CLASS_ORDER) if (base.active.includes(cls)) haste[cls] = (haste[cls] ?? 1) * b.speed;
  return {
    ...base, haste,
    sword: wide(base.sword), archer: wide(base.archer), priest: wide(base.priest),
    mage: { ...wide(base.mage), radius: base.mage.radius * b.range },
    chargeTime: base.chargeTime / b.speed,
    ...(base.autoFireDelay !== undefined && { autoFireDelay: base.autoFireDelay / b.speed }),
  };
}

/** 흐르는 버프 시계. */
export class Frenzy {
  left = 0;
  kind: BoxHit | null = null;

  constructor(private readonly rules: BuffBoxRules) {}

  get boost(): Boost | null { return this.kind && this.rules[this.kind]; }

  /** 시간은 처음으로 돌아가고 더 센 쪽이 남는다. */
  start(kind: BoxHit): void {
    if (this.kind !== 'sky') this.kind = kind;
    this.left = this.rules.time;
  }

  /** 이번에 끝났으면 true. */
  step(dt: number): boolean {
    if (!this.kind) return false;
    this.left -= dt;
    if (this.left > 0) return false;
    this.clear();
    return true;
  }

  apply(stats: PartyStats): PartyStats { return this.boost ? boostStats(stats, this.boost) : stats; }

  clear(): void { this.left = 0; this.kind = null; }
}

/** 화면 한가운데(눈 eye에서 dir 쪽)가 상자나 용 위에 있나. dir은 단위 벡터. 세 값은 같은 좌표계면 된다. radius: 대상의 반지름(m). 멀어도 AIM_MIN까지는 맞는다. */
export function underAim(eye: Vec3, dir: Vec3, box: Vec3, radius = AIM_RADIUS): boolean {
  return aimGap(eye, dir, box) <= Math.max(AIM_MIN, Math.atan(radius / Math.hypot(box.x - eye.x, box.y - eye.y, box.z - eye.z)));
}

/** 화면 한가운데에서 at까지 벌어진 각도(라디안). 등 뒤면 Infinity */
export function aimGap(eye: Vec3, dir: Vec3, at: Vec3): number {
  const x = at.x - eye.x, y = at.y - eye.y, z = at.z - eye.z;
  const dist = Math.hypot(x, y, z), along = x * dir.x + y * dir.y + z * dir.z;
  return dist < 1e-6 || along <= 0 ? Infinity : Math.acos(Math.min(1, along / dist));
}

/** 땅의 상자를 스칠 때 쓰는 기술의 실제 반폭(m). 마법사의 불덩이는 터지는 반경까지 닿는다. */
export function shotHalf(p: Pick<Projectile, 'cls' | 'width' | 'union'>, stats: PartyStats): number {
  const known = p.width ?? p.union?.halfWidth;
  if (known !== undefined) return known;
  if (p.cls === 'mage') return Math.max(stats.mage.halfWidth, stats.mage.radius);
  return p.cls === 'union' ? 0 : stats[p.cls].halfWidth;
}

/** 기술이 from에서 지금(p.d)까지 나아가는 사이 땅의 상자(wx, wy)를 스쳤나. half: 기술의 반폭(m). */
export function shotTouches(
  p: Pick<Projectile, 'ox' | 'oy' | 'bearing' | 'x' | 'd' | 'h0' | 'slope'>, from: number, half: number, wx: number, wy: number,
): boolean {
  const s = Math.sin(p.bearing), c = Math.cos(p.bearing), dx = wx - p.ox, dy = wy - p.oy;
  const along = dx * s + dy * c, side = dx * c - dy * s;
  if (along < from - BOX_RADIUS || along > p.d + BOX_RADIUS) return false;
  return Math.abs(side - p.x) <= half + BOX_RADIUS && p.h0 + along * p.slope <= BOX_TOP;
}
