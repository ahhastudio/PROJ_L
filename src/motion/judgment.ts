import * as T from 'three';
import classes from '../data/classes.json';
import type { Face } from '../render/face';
import type { Clip } from './clip';
import { mix, type Pose } from './pose';
import { fxTime, makeHolyWave, shapeTexture } from '../render/toon-fx';

const smooth = T.MathUtils.smoothstep;
const prayer: Pose = {
  armL:[1,-.65,.2], foreL:[.4,.1,1], armR:[-.93,-.8,.65], foreR:[.96,.3,.78],
  wy:[.12,1,-.15], wz:[0,0,1], lean:.14, spin:-.1, step:0, up:0, squash:.97,
};
const raised: Pose = { ...prayer, armL:[1,.27,.55], foreL:[.25,.94,.59],
  wy:[.12,1,.04], lean:-.075, spin:-.18, step:-.035, squash:1.035 };
const planted: Pose = { ...prayer, armL:[.86,-1,.32], foreL:[.46,-1,.76],
  armR:[-1,-.3,-.22],foreR:[-.75,-.54,.1], wy:[.19,1,.035], lean:.15, spin:-.062,step:.1,squash:.9 };
const rest: Pose = { ...planted, lean:.015,spin:0,squash:1, step:.04, armL:[1,-.75,.24],foreL:[.6,-.55,1],
  wy:[.07,1,.02], armR:[-1,-.91,-.25],foreR:[-.57,-1,.32] };

export function judgmentPose(c:Clip, seconds:number) {
  const t=seconds-c.strike;
  const span=c.strike-c.lead;
  const lift=Math.min(.32,span*.67);
  const peak=Math.min(.105,span*.4);
  const rise=smooth(t,-lift,-peak);
  const drop=smooth(t,-peak,0);
  const weight=smooth(t,-span,Math.min(-lift,-span+.3))*(1-smooth(t,.34,.62));
  const pose=mix(mix(mix(prayer,raised,rise),planted,drop),rest,smooth(t,.095,.34));
  const face: Face | undefined = t>=-.04 && t<.28 ? 'fierce' : t<-.04 && c.mode!=='tap' && weight>.2 ? 'blink' :
    t>=.28 && t<.63 ? 'sleepy' : undefined;
  return { ...pose, weight, face };
}

// 지팡이의 태양 무늬를 후광과 바닥 문양에 반복한다.
function sun(halo: boolean) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const g=canvas.getContext('2d')!;
  g.translate(256,256);
  g.lineJoin='round';
  function gild(width:number) {
    for(const [i,color] of ['#8c461b','#ffac15','#fffbc4'].entries()) {
      g.strokeStyle=color;
      g.lineWidth=width*[1.42,1,.52][i];
      g.stroke();
    }
  }
  const glow=g.createRadialGradient(0,0,0,0,0,256);
  glow.addColorStop(0,halo?'#ffb83300':'#fff3a6cc');
  glow.addColorStop(.78,'#ffcd4177'); glow.addColorStop(1,'#ffaf0000');
  g.fillStyle=glow;g.fillRect(-256,-256,512,512);
  for(const r of halo?[200]:[62,166,215]) {
    g.beginPath();g.arc(0,0,r,0,Math.PI*2);gild(halo?34:r===215?13:7);
  }
  for(let i=0;i<32;i++){
    g.rotate(Math.PI/16);
    if(i%4===0){
      g.beginPath();g.moveTo(0,halo?154:32);g.lineTo(halo?20:15,190);
      g.lineTo(0,i%8===0?242:225);g.lineTo(halo?-20:-15,190);g.closePath();
      g.fillStyle='#fff9bd';g.fill();gild(7);
    }else if(!halo){
      g.beginPath();g.moveTo(0,i%2?187:120);g.lineTo(0,201);gild(6);
    }
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace; map.anisotropy=4;
  const disc=new T.Mesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({
    map,transparent:true,depthWrite:false,side:T.DoubleSide,
  }));
  disc.rotation.x=-Math.PI/2;
  return disc;
}

export class Judgment {
  private readonly effects=new T.Group();
  private readonly halo=sun(true);
  private readonly circle=sun(false);
  private readonly light=makeHolyWave();
  private readonly sparks=Array.from({length:12},()=>new T.Sprite(new T.SpriteMaterial({
    map:shapeTexture('star'),color:0xffdc5c,depthWrite:false,
  })));
  private readonly head:T.Object3D;

  constructor(private readonly root:T.Object3D) {
    this.head=root.getObjectByName('Head')!;
    this.halo.rotation.x+=.19;
    this.light.wave.rotation.y=Math.PI;
    this.effects.add(this.halo,this.circle,this.light.wave,...this.sparks);
    root.add(this.effects);
  }

  // 타임라인을 거꾸로 움직여도 문양은 타격 순간의 지팡이 끝에 고정된다.
  capture(grip:T.Object3D) {
    const p=this.circle.position.set(0,-.4,0);
    this.root.worldToLocal(grip.localToWorld(p));
    p.y=.014;
  }

  show(c:Clip,seconds:number,enabled:boolean) {
    const t=seconds-c.strike;
    this.effects.visible=enabled;
    if(!enabled)return;
    fxTime.value=seconds;
    const {halo,circle,sparks}=this;
    const {wave,seal}=this.light;
    const charge=seconds-c.lead-classes.common.chargeTime;
    halo.visible=c.mode==='full' && charge>=0 && t<.1;
    if(halo.visible){
      this.root.worldToLocal(this.head.getWorldPosition(halo.position));
      halo.position.y+=.89+.05*Math.sin(charge*16);
      halo.material.opacity=1-smooth(t,-.02,.1);
      halo.scale.setScalar(.5+.47*smooth(charge,0,.08)+.36*smooth(t,-.04,.1));
      halo.rotation.z=charge*1.3;
    }
    const p=circle.position;
    circle.visible=t>=0 && t<.55;
    if(circle.visible){
      circle.scale.setScalar(1.32+1.88*(1-(1-Math.min(1,t/.32))**3));
      circle.rotation.z=t*.88;
      circle.material.opacity=1-smooth(t,.19,.55);
    }
    for(const [i,s] of sparks.entries()){
      const age=t/(.24+.06*(i%5));
      s.visible=age>=0 && age<1;
      if(!s.visible)continue;
      const r=.1+(.8+.32*(i%3))*(1-(1-age)**3);
      s.position.set(p.x+r*Math.sin(i*2.4),.09+age*(1-age)*(2+i%3),p.z+r*Math.cos(i*2.4));
      s.scale.setScalar((.32+.12*(i%2))*(1-age));
    }
    wave.visible=t>=0 && t<.84;
    if(!wave.visible)return;
    const size=.09+.47*smooth(t,.025,.23), width=.16+2.3*smooth(t,.04,.32);
    wave.scale.set(width,size,size);
    seal.scale.x=size/width;
    wave.position.set(p.x*(1-smooth(t,0,.2)),.02,p.z+.1+10.5*t);
  }
}
