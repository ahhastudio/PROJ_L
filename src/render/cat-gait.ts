// 고양이가 달리고 뛰는 몸짓. 모두 같은 숫자 묶음(Body)으로 나타내므로 어떤 동작에서 어떤 동작으로도 끊기지 않고 이어진다.
// 각도는 라디안이고 모두 땅을 기준으로 잰다. 다리는 음수가 앞, 양수가 뒤다. 길이는 cat-model.ts의 모형 단위다.
import * as THREE from 'three';

const { clamp, lerp, smoothstep } = THREE.MathUtils;

export interface Body {
  /** 서 있을 때보다 몸이 뜬 높이. 발이나 배가 땅에 묻히지 않는 데까지만 내려간다 */
  y: number;
  /** 몸 전체가 앞으로 숙인 각, 등을 둥글게 만 정도, 몸통이 늘어난 길이 */
  pitch: number; arch: number; long: number;
  /** 앞다리와 뒷다리의 각, 무릎을 접은 각, 뻗은 길이, 좌우 발이 어긋난 각, 옆으로 벌린 각 */
  front: number; hind: number; frontFold: number; hindFold: number; reach: number; split: number; splay: number;
  /** 네 발을 땅에 붙인 정도 0..1. 몸이 어떻게 기울고 흔들려도 발은 제자리를 딛는다 */
  plant: number;
  /** 엉덩이를 옆으로 민 거리 */
  wag: number;
  /** 머리의 숙임, 돌림, 갸웃 */
  nod: number; turn: number; cock: number;
  /** 꼬리: 0 뒤로 흘림, 1 세움. 출렁이는 크기 */
  tail: number; whip: number;
  /** 귀를 뒤로 눕힌 정도 */
  ears: number;
}

const REST: Body = { y: 0, pitch: 0, arch: 0, long: 0, front: 0, hind: 0, frontFold: 0, hindFold: 0, reach: 0, split: 0, splay: 0, plant: 0, wag: 0, nod: 0, turn: 0, cock: 0, tail: .5, whip: .15, ears: 0 };
const KEYS = Object.keys(REST) as (keyof Body)[];

export function mix(a: Body, b: Body, k: number): Body {
  const out = { ...a };
  for (const key of KEYS) out[key] = lerp(a[key], b[key], k);
  return out;
}

type Key = [at: number, body: Partial<Body>];
/** 적지 않은 값은 0(REST)이다 */
function track(keys: readonly Key[], at: number): Body {
  let i = 0;
  while (i < keys.length - 2 && at > keys[i + 1][0]) i++;
  const [a, from] = keys[i], [b, to] = keys[i + 1];
  return mix({ ...REST, ...from }, { ...REST, ...to }, smoothstep(at, a, b));
}

/** 전력 질주 한 걸음(0..1). 0에서 앞뒤로 쭉 뻗어 뜨고, .25에 앞발로 짚고, .5에 몸을 말아 뒷발을 당기고, .75에 뒷발로 찬다. */
export function gallop(p: number): Body {
  // 쭉 뻗어 뜬 순간을 조금 더 오래 보여 준다
  const a = 2 * Math.PI * p - .3 * Math.sin(2 * Math.PI * p), c = Math.cos(a), s = Math.sin(a);
  return {
    ...REST,
    y: .46 * Math.max(0, c) ** 1.3 + .16 * Math.max(0, -c) - .1 * s * s,
    pitch: .17 * s, arch: .06 - .42 * c, long: .30 * c,
    front: -.15 - 1.02 * c, hind: .1 + 1.02 * c,
    frontFold: 1.25 * Math.max(0, -s), hindFold: 1.05 * Math.max(0, s), reach: .30 * Math.max(0, c),
    split: .2, nod: .02 - .10 * Math.sin(a - .7), tail: .12 + .12 * s, whip: .42, ears: .75 + .25 * c,
  };
}

const LEAP: Key[] = [
  [0, { y: -.42, pitch: -.20, arch: .42, long: -.18, front: -.55, frontFold: .55, hind: -.5, hindFold: .5, plant: 1, nod: -.10, tail: .5, ears: .2 }],
  [.17, { pitch: -.46, arch: -.30, long: .42, front: -1.35, hind: .95, reach: .42, nod: -.30, tail: -.25, whip: .2, ears: .6 }],
  [.48, { pitch: -.04, arch: -.16, long: .34, front: -1.55, hind: 1.15, reach: .5, splay: .22, nod: -.06, tail: .35, whip: .3, ears: .4 }],
  [.80, { pitch: .36, arch: .22, long: .08, front: -.85, hind: .25, hindFold: .8, reach: .3, splay: .12, nod: .12, tail: .95, whip: .3, ears: .7 }],
  [1, { y: -.2, pitch: .24, arch: .38, long: -.12, front: -.35, frontFold: .2, hind: -.45, hindFold: .7, nod: .16, tail: 1, whip: .3, ears: .3 }],
];
/** 한 번 도약(0..1): 움츠렸다가 뒷발로 차고, 길게 뻗고, 앞발부터 내려온다. 땅에서 뜬 높이는 부르는 쪽이 정한다. */
export const bound = (f: number): Body => track(LEAP, clamp(f, 0, 1));
/** 도약하기 직전에 몸을 움츠린 자세 */
export const gather = (): Body => bound(0);

const FLOP: Key[] = [
  [0, { y: -.2, pitch: .30, front: -1.2, hind: .5, splay: .2, nod: .2, tail: 1, whip: .3 }],
  [.16, { y: -.46, pitch: .02, long: .30, front: -1.48, hind: 1.45, splay: .55, reach: .1, nod: .20, tail: .5, whip: .5, ears: 1 }],
  [.34, { y: -.34, pitch: -.03, long: .22, front: -1.45, hind: 1.38, splay: .5, reach: .1, nod: -.05, tail: .7, whip: .4, ears: .6 }],
  [.70, { y: -.45, pitch: .03, long: .20, front: -1.48, hind: 1.42, splay: .55, reach: .1, nod: .03, tail: .5, whip: .3, ears: .3 }],
  [1, { y: -.25, pitch: .16, arch: .32, front: -.7, frontFold: .7, hind: -.55, hindFold: .55, plant: 1, splay: .1, nod: -.04, tail: .7, whip: .3 }],
];
/** 놓치고 배로 미끄러졌다가(0..1) 엉덩이부터 일어난다 */
export const flop = (u: number): Body => track(FLOP, clamp(u, 0, 1));

/** 앞은 낮추고 엉덩이는 들고 씰룩인다 */
export function stalk(t: number, wiggle = 1): Body {
  const w = Math.sin(t * 13) * wiggle;
  return { ...REST, y: -.30, pitch: .20, arch: -.10, long: .06, front: -.80, frontFold: .80, hind: -.22, hindFold: .22, plant: 1, wag: .15 * w, nod: -.05, cock: -.03 * w, tail: 1.1, whip: .3, ears: .15 };
}

/** 덮친 앞발 밑을 이쪽저쪽 들여다본다 */
export function peek(t: number): Body {
  const side = Math.sin(t * 11);
  return { ...stalk(t, .4), nod: .30, turn: .30 * side, cock: .14 * side };
}

/** 동작이 바뀌면 바로 앞의 몸짓에서 새 몸짓으로 짧게 이어 준다 */
export class Flow {
  private kind = '';
  private since = 0;
  private last?: Body;
  private held?: Body;

  /** 다른 모형(앉기 등)을 보였다. 다음 동작은 바로 시작한다 */
  cut(): void { this.kind = ''; this.last = this.held = undefined; }

  to(kind: string, body: Body, dt: number, blend = .11): Body {
    if (kind !== this.kind) { this.kind = kind; this.held = this.last; this.since = 0; }
    this.since += dt;
    const k = smoothstep(this.since, 0, blend);
    return this.last = this.held && k < 1 ? mix(this.held, body, k) : body;
  }
}
