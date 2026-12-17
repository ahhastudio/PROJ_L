import {describe, it, expect} from 'vitest';
import * as T from 'three';
import { BASE, cutName, parseBoard, put, sample, track, type Board } from '../../src/storyboard/tracks';
import { cutFrames, frameScene } from '../../src/storyboard/framing';

const board = (): Board => ({version:1,tracks:{}});
const id = track('sword-archer',false,'hero-archer');

describe('콘티 키프레임',()=>{
  it('키를 시간순으로 추가하고 같은 시점을 덮어쓴다',()=>{
    const b = board();
    put(b,id,800,BASE);
    put(b,id,200,BASE);
    put(b,id,800,{...BASE,x:20,scale:150});
    expect(b.tracks[id].map(k=>k.at)).toEqual([200,800]);
    expect(sample(b.tracks[id],0).scale).toBe(100);
    expect(sample(b.tracks[id],500)).toMatchObject({scale:125,x:10});
    expect(sample(b.tracks[id],900).scale).toBe(150);
    expect(parseBoard(JSON.stringify(b))).toEqual(b);
  });
  it('앞뒤 순서와 화면별로 구도를 구분한다',()=>{
    const b=board(), out=[new T.Vector4(),new T.Vector4()];
    put(b,id,0,{...BASE,scale:180});
    expect(cutName(['archer','sword'])).not.toEqual(cutName(['sword','archer']));
    for(const tall of [false,true]){
      cutFrames(out,b,['sword','archer'],tall,600,[],false);
      expect(out[0].z).toBe(1);
      expect(out[1].z).toBe(tall?1:1.8);
    }
  });
  it('4인 컷에서 영웅과 신수의 키는 독립적이다',()=>{
    const b=board(), cast=['mage','archer','priest','sword'] as const;
    const out=cast.map(()=>new T.Vector4());
    put(b,track('squad',false,'beast-sword'),800,{...BASE,y:10});
    cutFrames(out,b,cast,false,550,cast,false);
    expect(out[3].y).toBeCloseTo(0);
    cutFrames(out,b,cast,false,820,cast,true);
    expect(out[3].y).toBeCloseTo(-.1);
  });
  it('잘못된 파일과 중복 시점, 허용 범위 밖의 값을 거부한다',()=>{
    for(const k of [{at:NaN},{at:1100},{at:0,scale:0},{at:0,x:200},{at:0,angle:'90'}]){
      expect(()=>parseBoard(JSON.stringify({version:1,tracks:{[id]:[{...BASE,...k}]}}))).toThrow();
    }
    expect(()=>parseBoard(JSON.stringify({version:1,tracks:{[id]:Array(2).fill({...BASE,at:0})}}))).toThrow();
    expect(()=>parseBoard('{"version":1,"tracks":{"__proto__":[]}}')).toThrow();
  });
  it('카메라 이동량이 화면 비율과 무관하며 기본 구도는 그대로다',()=>{
    for(const aspect of [16/9,9/16]){
      const cam=new T.PerspectiveCamera(44,aspect);
      const p=cam.projectionMatrix.clone();
      frameScene(cam,BASE);expect(cam.projectionMatrix.equals(p)).toBe(true);
      frameScene(cam,{x:25,y:-10,scale:150,angle:20});
      const origin=new T.Vector3(0,0,-10).project(cam);
      expect(origin.x).toBeCloseTo(.5);expect(origin.y).toBeCloseTo(.2);
      expect(origin.unproject(cam).z).toBeCloseTo(-10);
    }
  });
});
