import * as T from 'three';
import classes from '../data/classes.json';
import type { Face } from '../render/face';
import type { Actor } from '../render/assets';
import { ATTACK_SECONDS, PREP_SECONDS, STRIKE_AT } from '../render/hero-pose';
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
  return sampleJudgment(seconds-c.strike,c.strike-c.lead,c.mode==='tap');
}

// t=0은 지팡이가 바닥에 닿는 순간. 미리보기와 본편이 같은 관절·표정 곡선을 쓴다.
function sampleJudgment(t:number,span:number,tap:boolean) {
  const lift=Math.min(.32,span*.67);
  const peak=Math.min(.105,span*.4);
  const rise=smooth(t,-lift,-peak);
  const drop=smooth(t,-peak,0);
  const weight=smooth(t,-span,Math.min(-lift,-span+.3))*(1-smooth(t,.34,.62));
  const pose=mix(mix(mix(prayer,raised,rise),planted,drop),rest,smooth(t,.095,.34));
  const face: Face | undefined = t>=-.04 && t<.28 ? 'fierce' : t<-.04 && !tap && weight>.2 ? 'blink' :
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

class JudgmentMarks {
  protected readonly effects=new T.Group();
  protected readonly halo=sun(true);
  protected readonly circle=sun(false);
  private readonly sparks=Array.from({length:12},()=>new T.Sprite(new T.SpriteMaterial({
    map:shapeTexture('star'),color:0xffdc5c,depthWrite:false,
  })));
  constructor(private readonly root:T.Object3D, private readonly head:T.Object3D) {
    this.halo.rotation.x+=.19;
    this.effects.visible=false;
    this.effects.add(this.halo,this.circle,...this.sparks);
    root.add(this.effects);
  }

  // 타임라인을 거꾸로 움직여도 문양은 타격 순간의 지팡이 끝에 고정된다.
  capture(grip:T.Object3D) {
    this.contact(grip,this.circle.position);
  }

  protected contact(grip:T.Object3D,p:T.Vector3) {
    p.set(0,-.4,0);
    this.root.worldToLocal(grip.localToWorld(p));
    p.y=.014;
  }

  protected marks(t:number,charge:number) {
    const {halo,circle,sparks}=this;
    halo.visible=charge>=0 && t<.1;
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
  }
}

// 테스트 페이지에서만 별도의 물결을 그린다. 본편의 투사체와 셰이더 시계는 Effects가 관리한다.
export class Judgment extends JudgmentMarks {
  private readonly light=makeHolyWave();
  constructor(root:T.Object3D) {
    super(root,root.getObjectByName('Head')!);
    this.light.wave.rotation.y=Math.PI;
    this.effects.add(this.light.wave);
  }

  show(c:Clip,seconds:number,enabled:boolean) {
    this.effects.visible=enabled;
    if(!enabled)return;
    const t=seconds-c.strike;
    fxTime.value=seconds;
    this.marks(t,c.mode==='full' ? seconds-c.lead-classes.common.chargeTime : -1);
    const {wave,seal}=this.light;
    const p=this.circle.position;
    wave.visible=t>=0 && t<.84;
    if(!wave.visible)return;
    const size=.09+.47*smooth(t,.025,.23), width=.16+2.3*smooth(t,.04,.32);
    wave.scale.set(width,size,size);
    seal.scale.x=size/width;
    wave.position.set(p.x*(1-smooth(t,0,.2)),.02,p.z+.1+10.5*t);
  }
}

// 발사 예약은 입력 시점, 동료·습격의 발사 알림은 이미 공격이 나간 시점이다.
export class PriestCast extends JudgmentMarks {
  private t=Infinity;
  private held=-1;
  private charge=0;
  private struck=false;

  constructor(origin:T.Object3D,head:T.Object3D,private readonly grip:T.Object3D) {
    super(origin,head);
    // 본편은 뒤에서 보므로 후광을 카메라 쪽으로 기울인다.
    this.halo.rotation.x=-Math.PI/2-.18;
  }

  origin(out:T.Vector3) {
    this.contact(this.grip,out);
  }

  strike(launched:boolean) {
    this.t=launched ? 0 : -STRIKE_AT;
    this.struck=false;
  }

  reset() {
    this.effects.visible=false;
    this.t=Infinity;
    this.charge=0;
    this.held=-1;
  }

  update(actor:Actor,dt:number,ratio:number,windup:number) {
    const casting=this.t<ATTACK_SECONDS;
    // 입력을 놓고 다음 프레임에 발사 박자가 시작될 때까지 한 프레임 자세를 유지한다.
    const charge=ratio || (!casting && !windup ? this.charge : 0);
    if(!casting && !charge && !windup && this.held<0){
      actor.update(dt);
      return;
    }
    if(charge>=1)this.held=this.held<0 ? 0 : this.held+dt;
    else if(casting && this.held>=0)this.held+=dt;
    else this.held=-1;
    // 만충을 계속 누르면 치켜든 채 기다린다. 자동 준비 중에는 후광이 없다.
    const span=classes.common.chargeTime+.15+STRIKE_AT;
    const ready=Math.min(-.105,-span+charge*classes.common.chargeTime+Math.max(0,this.held));
    const prep=windup>0 ? sampleJudgment((windup-1)*PREP_SECONDS.priest,PREP_SECONDS.priest,false)
      : sampleJudgment(ready,span,false);
    let pose=prep;
    if(casting) {
      // 프레임이 길어도 접지 자세는 한 번 보여 준다.
      this.t=this.struck ? this.t+dt : Math.min(0,this.t+dt);
      const tap=this.held<0 && this.charge<.1;
      const peak=Math.min(-.105,-.15-STRIKE_AT+this.held);
      pose=sampleJudgment(Math.max(this.t,peak),tap ? STRIKE_AT : span,tap);
      // 연속 공격이라면 대기 자세를 거치지 않고 다음 기도로 이어 간다.
      if(this.t>.095 && prep.weight>0) {
        const k=smooth(this.t,.095,.34);
        pose={...mix(pose,prep,k),weight:Math.max(pose.weight,prep.weight),face:k>.5 ? prep.face : pose.face};
      }
    }
    const t=this.t;
    if(!casting || t>=0)this.charge=ratio;
    actor.update(dt,pose);
    // 마당 좌표에 한 번만 찍어, 발사 뒤 몸을 돌려도 문양이 발밑을 따라오지 않는다.
    if(casting && !this.struck && t>=0){
      this.capture(this.grip);
      this.circle.position.y=.055;
      this.struck=true;
    }
    this.effects.visible=this.held>=0 || (t>=0 && t<.55);
    if(this.effects.visible)this.marks(casting ? t : ready,this.held);
  }
}
