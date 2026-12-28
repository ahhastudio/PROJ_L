// 하늘로 쏘아 올린 공격이 뚫고 지나가는 구름. 땅과 나무가 멀어진 하늘에서도 빠르게 날고 있음을 보여 준다.
// 길의 양 가장자리만 성기게 스쳐 간다. 소실점 근처에는 구름을 그리지 않는다.
import * as THREE from 'three';
import { makeSmoke } from './ending/blaze';
import { rnd } from './ending/fx';
import { skyBound } from './dragon-hit';

const { smoothstep, lerp } = THREE.MathUtils;
/** 흩어진 구름의 간격, 앞으로 미리 띄우는 거리와 지나친 뒤 남겨 두는 거리(m) */
const STEP = 82, AHEAD = 520, BEHIND = 60;
const LOOSE = Math.ceil((AHEAD + BEHIND) / STEP) + 1;
/** 구름 벽의 간격(m)과 한 벽의 덩이 수 */
const WALL_STEP = 620, WALL = 6, WALLS = Math.ceil((AHEAD + BEHIND) / WALL_STEP) + 1;
const COUNT = LOOSE + WALLS * WALL;
/** 공격과 카메라가 지나갈 수 있게 비워 두는 반지름(m) */
export const SKY_LANE = 38;
/** 터진 뒤 구름이 물러나며 걷히는 시간(초) */
const CLEAR_SECONDS = .27;

export interface SkySpot { wx: number; wy: number; h: number; /** 길을 따라온 거리(m) */ d: number; bearing: number; slope: number }
interface Puff { far: number; right: number; up: number; size: number }

/** 길가에 흩어진 n번째 구름: 길 축에서 오른쪽·위로 벗어난 거리와 크기(m) */
export function looseCloud(n: number, d: number, out: Puff): Puff {
  const size = 6 + 10 * rnd(n, 3) ** 2, a = n * 2.39996 + rnd(n, 1), wide = SKY_LANE + size * 1.5 + 74 * rnd(n, 2) ** 1.4;
  out.far = n * STEP - d; out.right = Math.cos(a) * wide; out.up = Math.sin(a) * wide * (Math.sin(a) > 0 ? 1.2 : .85); out.size = size;
  return out;
}

/** n번째 벽의 i번째 덩이. 공격이 다가오면 가운데부터 밀려나 고리가 된다. */
export function wallCloud(n: number, i: number, d: number, out: Puff): Puff {
  const far = n * WALL_STEP + 90 * rnd(n, 5) - d, k = Math.sqrt((i + .5) / WALL), a = i * 2.39996 + n, size = 12 + 9 * rnd(n * 31 + i, 6);
  // 320m 앞에서 열리기 시작해 공격이 닿기 전에 길이 다 비워진다
  const open = 1 - smoothstep(far, 60, 320), wide = lerp(74 * k, SKY_LANE + size * 1.5 + 26 * k, open);
  out.far = far + 14 * (rnd(n * 17 + i, 8) - .5) - 26 * open * (1 - k); out.right = Math.cos(a) * wide; out.up = Math.sin(a) * wide; out.size = size * (1 - .2 * open);
  return out;
}

export class SkyRoad {
  private readonly clouds: THREE.InstancedMesh;
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly puff: Puff = { far: 0, right: 0, up: 0, size: 0 };
  private readonly at: SkySpot = { wx: 0, wy: 0, h: 0, d: 0, bearing: 0, slope: 0 };
  private show = 0;
  /** 공격이 터진 뒤 흐른 시간(초). 아직이면 -1 */
  private gone = -1;

  constructor(origin: THREE.Object3D) {
    this.clouds = skyBound(makeSmoke(COUNT, [0xffffff, 0xf1f8ff, 0xfbfdff, 0xe6f2ff]));
    // 해를 등져도 먹구름이 되지 않게: 그늘진 쪽이 하늘 그림의 구름처럼 옅은 파랑으로 남는다
    (this.clouds.material as THREE.MeshToonMaterial).emissive.setHex(0x86aedd);
    origin.add(this.clouds);
  }

  clear(): void { this.show = 0; this.gone = -1; this.clouds.visible = false; }

  /** at: 하늘을 나는 공격. null이면(터졌거나 없으면) 마지막 자리에서 구름이 사방으로 밀려나며 걷힌다. */
  update(at: SkySpot | null, dt: number): void {
    if (at) {
      Object.assign(this.at, at);
      this.gone = -1;
      this.show = Math.min(1, this.show + dt * 4);
    } else {
      if (!this.show) return;
      this.gone = Math.max(0, this.gone) + dt;
      if (this.gone >= CLEAR_SECONDS) { this.clear(); return; }
    }
    this.clouds.visible = true;
    this.draw();
  }

  private draw(): void {
    const { clouds: c, puff: p, at: { wx, wy, h, d, bearing, slope } } = this;
    const sb = Math.sin(bearing), cb = Math.cos(bearing), first = Math.ceil((d - BEHIND) / STEP), wall = Math.floor((d - BEHIND) / WALL_STEP);
    // 터지면 둘레의 구름이 한순간에 밀려난다
    const t = this.gone, push = t < 0 ? 0 : 1 - Math.exp(-t * 7), left = t < 0 ? 1 : 1 - smoothstep(t, 0, CLEAR_SECONDS);
    c.position.set(wx, h, -wy);
    let visible = 0;
    for (let i = 0; i < COUNT; i++) {
      const j = i - LOOSE, n = j < 0 ? first + i : wall + Math.floor(j / WALL);
      if (j < 0) looseCloud(n, d, p); else wallCloud(n, j % WALL, d, p);
      const { far } = p, blow = 1 + 1.6 * push, high = h + far * slope + p.up;
      const k = p.size * smoothstep(high, 45, 120) * (1 - smoothstep(far, AHEAD * .55, AHEAD - STEP)) * smoothstep(far, -BEHIND, -BEHIND + 12) * this.show * left;
      if (k < .05) continue;
      // 멀리 놓인 구름도 화면 한가운데를 가리지 않도록 이격 거리를 투영 깊이에 비례시킨다.
      const offset = Math.hypot(p.right, p.up);
      const gap = Math.max(1, (.245 * Math.max(far,0) + k * 1.65) / offset);
      const right = p.right * blow * gap, up = p.up * blow * gap, on = far + 60 * push * Math.sign(far);
      this.v.set(sb * on + cb * right, on * slope + up, -(cb * on - sb * right));
      this.q.setFromEuler(this.e.set(0, rnd(n * 7 + (j < 0 ? 0 : j % WALL), 4) * 6.28, 0));
      this.s.set(k * 1.45, k * .8, k * 1.2);
      c.setMatrixAt(visible++, this.m4.compose(this.v, this.q, this.s));
    }
    c.count = visible;
    c.instanceMatrix.needsUpdate = true;
  }
}
