// 카메라의 길: 시각마다 놓은 열쇠 사이를 속도가 끊기지 않게 잇는다.
import * as T from 'three';
import { lens } from '../../ending-cinema';

/** 시각, 카메라 자리 셋, 바라보는 자리 셋, 화각 */
export type Key = readonly [at: number, x: number, y: number, z: number, lx: number, ly: number, lz: number, fov: number];

/** 시간 간격이 고르지 않아도 매끈한 곡선(에르미트). 양 끝에서는 멎는다. out은 열쇠의 값 일곱. */
export function along(keys: readonly Key[], t: number, out: number[]): number[] {
  const last = keys.length - 1;
  let i = 0;
  while (i < last - 1 && t >= keys[i + 1][0]) i++;
  const a = keys[i], b = keys[Math.min(last, i + 1)], span = b[0] - a[0];
  const u = span > 0 ? Math.min(1, Math.max(0, (t - a[0]) / span)) : 0, u2 = u * u, u3 = u2 * u;
  const before = keys[Math.max(0, i - 1)], after = keys[Math.min(last, i + 2)];
  for (let c = 1; c < 8; c++) {
    const ta = i > 0 ? (b[c] - before[c]) / (b[0] - before[0]) * span : 0, tb = i + 2 <= last ? (after[c] - a[c]) / (after[0] - a[0]) * span : 0;
    out[c - 1] = (2 * u3 - 3 * u2 + 1) * a[c] + (u3 - 2 * u2 + u) * ta + (3 * u2 - 2 * u3) * b[c] + (u3 - u2) * tb;
  }
  return out;
}

const v: number[] = [], look = new T.Vector3();
/** 열쇠를 따라 카메라를 놓는다. pull: 세로로 긴 화면에서 물러날 여지(1이면 화각만 벌린다) */
export function fly(cam: T.PerspectiveCamera, keys: readonly Key[], t: number, jolt: readonly [number, number] = [0, 0]): void {
  along(keys, t, v);
  cam.position.set(v[0], v[1], v[2]);
  cam.up.set(0, 1, 0);
  cam.lookAt(look.set(v[3], v[4], v[5]));
  cam.translateX(jolt[0]); cam.translateY(jolt[1]);
  setLens(cam, v[6]);
}
export function setLens(cam: T.PerspectiveCamera, fov: number): void {
  cam.fov = lens(fov, cam.aspect);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
}
