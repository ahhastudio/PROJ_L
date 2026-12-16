import type { PoseSample } from '../render/assets';

type V = PoseSample['armR'];
export type Pose = Required<PoseSample>;
export const mix = (a: Pose, b: Pose, k: number): Pose => {
  const n = (x: number,y: number) => x+(y-x)*k;
  const v = (x: V,y: V): V => [n(x[0],y[0]),n(x[1],y[1]),n(x[2],y[2])];
  return { armR:v(a.armR,b.armR), foreR:v(a.foreR,b.foreR), armL:v(a.armL,b.armL), foreL:v(a.foreL,b.foreL),
    wy:v(a.wy,b.wy),wz:v(a.wz,b.wz), lean:n(a.lean,b.lean),spin:n(a.spin,b.spin),
    up:n(a.up,b.up),step:n(a.step,b.step),squash:n(a.squash,b.squash) };
};
