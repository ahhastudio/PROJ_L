import * as T from 'three';
import type { ClassId } from '../sim/types';
import { sample, track, cutName, subject, type Board, type Pose } from './tracks';

export function cutFrames(out: T.Vector4[], board: Board, cast: readonly ClassId[], tall: boolean,
                          at: number, panels: readonly (ClassId | undefined)[], beasts: boolean) {
  const name = cutName(cast);
  cast.forEach((cls, i) => {
    const id = track(name,tall,subject(cls,beasts && !!panels[i]));
    const p = sample(board.tracks[id],at);
    out[i].set(p.x/100, -p.y/100, p.scale/100, -p.angle*Math.PI/180);
  });
}

// 화면의 가로·세로 백분율을 투영 행렬에 적용한다. 월드의 공격 축과 피격 판정은 유지된다.
const edit = new T.Matrix4();
export function framePanel(cam: T.PerspectiveCamera, p: T.Vector4) {
  if (p.x===0 && p.y===0 && p.z===1 && p.w===0) return;
  const c = Math.cos(p.w)*p.z, s = Math.sin(p.w)*p.z;
  edit.set(c,-s/cam.aspect,0,p.x*2, s*cam.aspect,c,0,p.y*2, 0,0,1,0, 0,0,0,1);
  cam.projectionMatrix.premultiply(edit);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
}
const frame = new T.Vector4();
export function frameScene(cam: T.PerspectiveCamera, p: Pose) {
  framePanel(cam,frame.set(p.x/100,-p.y/100,p.scale/100,-p.angle*Math.PI/180));
}
