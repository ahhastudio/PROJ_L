import * as T from 'three';
import { Stage } from '../render/scene';
import { CameraRig } from '../render/camera';
import { createMotionActor, preloadAssets, type ManifestEntry } from '../render/assets';
import manifest from '../render/asset-manifest.json';
import { SwingTrail } from '../render/swing-trail';
import { CLASS_ORDER, type ClassId } from '../sim/types';
import balance from '../data/balance.json';
import { chargeZoom } from '../game-flow';
import { DrawCostume, swordMotion } from './draw';
import { BowCostume, bowMotion } from './bow';
import { Judgment, judgmentPose } from './judgment';
import type { Clip } from './clip';

// 한 바퀴 돌려 보아도 같은 훈련장. 배경은 한 번만 그려 두고 발밑 그림자는 실시간으로 갱신한다.
function landscape(stage: Stage) {
  const { scene } = stage;
  const canvas = document.createElement('canvas');
  canvas.width=4096; canvas.height=768;
  const ctx=canvas.getContext('2d')!;
  const sky=ctx.createLinearGradient(0,0,0,480);
  sky.addColorStop(0,'#4993aa'); sky.addColorStop(.76,'#b9e0d7'); sky.addColorStop(1,'#ffe7b4');
  ctx.fillStyle=sky; ctx.fillRect(0,0,4096,768);
  const rand=T.MathUtils.seededRandom;
  rand(127);
  for(let i=0;i<52;i++) {
    const x=rand()*4096, y=rand()*305+55;
    ctx.fillStyle='#fffae448';
    ctx.beginPath();ctx.ellipse(x,y,rand()*143+36,rand()*6+1,0,0,2*Math.PI);ctx.fill();
  }
  for(const [k,color] of ['#96bcc0','#6997a1','#496e80'].entries()) {
    ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,768);
    for(let x=0;x<=4096;x+=8){
      const t=x/4096*Math.PI*2;
      const y=374+k*58+(48-k*14)*Math.sin(11*t+k)+16*Math.cos(26*t+k*2)+9*Math.sin(47*t)+rand()*8;
      ctx.lineTo(x,y);
    }
    ctx.lineTo(4096,768);ctx.fill();
  }
  for(let i=0;i<670;i++){
    const x=rand()*4096, h=rand()*87+13, y=554+12*Math.cos(x*.03);
    ctx.fillStyle='#365564';
    for(let j=0;j<3;j++){
      const w=h*(.12+j*.047), top=y-h*(1-.25*j);
      ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x+w,top+h*.6);ctx.lineTo(x-w,top+h*.6);ctx.fill();
    }
  }
  const backdrop=new T.CanvasTexture(canvas);
  backdrop.colorSpace=T.SRGBColorSpace;
  const hills=new T.Mesh(new T.CylinderGeometry(32,32,38,96,1,true),
    new T.MeshBasicMaterial({map:backdrop,side:T.BackSide}));
  hills.position.y=5; scene.add(hills);
  scene.background=new T.Color('#4993aa');

  const floor=document.createElement('canvas'); floor.width=floor.height=1536;
  const c=floor.getContext('2d')!;
  c.translate(768,768);
  const fill=c.createRadialGradient(0,0,70,0,0,770);
  fill.addColorStop(0,'#ebd2a0');fill.addColorStop(.67,'#d3ad7d');fill.addColorStop(1,'#957655');
  c.fillStyle=fill;c.fillRect(-768,-768,1536,1536);
  for(let i=0;i<5400;i++){
    c.fillStyle=i%2?'#fff2bf34':'#80553524';
    c.fillRect(1536*rand()-768,1536*rand()-768,2+20*rand(),.6+3*rand());
  }
  c.strokeStyle='#70432e87';
  for(const r of [390,402,636,669,710,722]){
    c.lineWidth=r===669?10:3;
    c.beginPath();c.arc(0,0,r,0,2*Math.PI);c.stroke();
  }
  for(let i=0;i<64;i++){
    c.rotate(Math.PI/32);
    c.fillStyle=i%4?'#7a453a99':'#fff1c6';
    c.fillRect(-3,643,6,i%4?11:23);
    if(i%8===0) {
      c.beginPath(); c.moveTo(0,430);c.lineTo(33,589);c.lineTo(0,621);c.lineTo(-33,589);c.closePath();c.fill();
      c.fillStyle='#bb8657';c.beginPath();c.moveTo(0,444);c.lineTo(23,586);c.lineTo(0,611);c.fill();
    }
  }
  const tex=new T.CanvasTexture(floor);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
  const deck=new T.Mesh(new T.CircleGeometry(3.7,96), new T.MeshLambertMaterial({map:tex}));
  deck.rotation.x=-Math.PI/2;deck.receiveShadow=true;scene.add(deck);
  const grass=document.createElement('canvas');grass.width=grass.height=1024;
  const field=grass.getContext('2d')!;
  const haze=field.createRadialGradient(512,512,48,512,512,480);
  haze.addColorStop(0,'#3d675c');haze.addColorStop(.28,'#759774');haze.addColorStop(1,'#527a78');
  field.fillStyle=haze;field.fillRect(0,0,1024,1024);
  for(let i=0;i<6400;i++){
    field.fillStyle=i%3?'#28454125':'#fcef9929';
    field.fillRect(1024*rand(),1024*rand(),rand()*11+2,rand()*3+1);
  }
  const ground=new T.CanvasTexture(grass);ground.colorSpace=T.SRGBColorSpace;
  const land=new T.Mesh(new T.CircleGeometry(34,96),new T.MeshBasicMaterial({map:ground}));
  land.rotation.x=-Math.PI/2;land.position.y=-.05;scene.add(land);
  const light=new T.DirectionalLight(0xffedd4,2.15);
  light.position.set(-3,5,3);light.castShadow=true;
  light.shadow.mapSize.set(1024,1024);
  Object.assign(light.shadow.camera,{left:-3,right:3,top:3,bottom:-3,near:.1,far:16});
  light.shadow.normalBias=.018;light.shadow.bias=-.00035;
  const rim=new T.DirectionalLight(0xb6e9ff,1.2);rim.position.set(2,2,-4);
  scene.add(new T.HemisphereLight(0xfff9ee,0xa59698,1.6),light,rim);
}

function model(cls: ClassId, draw: boolean) {
  const actor=createMotionActor(cls);
  const costume=draw && cls==='sword' ? new DrawCostume(actor.object) : null;
  const bow=draw && cls==='archer' ? new BowCostume(actor.object) : null;
  const judgment=draw && cls==='priest' ? new Judgment(actor.object) : null;
  actor.object.rotation.y=Math.PI;
  const tip=costume?.tip ?? actor.object.getObjectByName('weaponTip')!;
  const grip=costume?.grip ?? actor.object.getObjectByName('weaponCore')!;
  const trail=new SwingTrail(draw ? 0x81eaff : manifest[cls].color);
  const samples: {at:number;tip:T.Vector3;grip:T.Vector3}[]=[];
  function pose(c: Clip, t:number, walkOffset: number | null = 0) {
    const {level,windup,attack}=c.sample(t);
    const sword=costume ? swordMotion(c,t,walkOffset) : null;
    const archer=bow ? bowMotion(c,t,walkOffset) : null;
    const priest=judgment ? judgmentPose(c,t) : undefined;
    const walk=sword?.walk ?? archer?.walk ?? c.walk(t,walkOffset,.13);
    // 걷기 구간이 늘어도 기존 공격 클립은 같은 프레임을 쓴다.
    const seconds = Math.max(0,t-c.clipOffset);
    bow?.restore();
    actor.sampleMotion(seconds,level,windup,attack,sword?.pose ?? archer?.pose ?? priest,walk);
    if(sword)costume!.update(t-c.strike,sword.held,sword.carry);
    if(archer)bow!.update(archer);
  }
  function prepare(c: Clip) {
    samples.length=0;
    if(judgment){
      pose(c,c.strike);
      judgment.capture(grip);
      return;
    }
    if(cls==='archer'||!grip||!tip)return;
    const from=draw ? c.strike-.066 : c.start, to=draw ? c.strike+.102 : c.start+.5;
    for(let at=from;at<=to;at+=1/75){
      pose(c,at);
      samples.push({at,tip:tip.getWorldPosition(new T.Vector3()),grip:grip.getWorldPosition(new T.Vector3())});
    }
  }
  function show(c:Clip,t:number,showTrail:boolean,walkOffset:number|null){
    pose(c,t,walkOffset);
    if(judgment)return judgment.show(c,t,showTrail);
    // 되감기와 속도 변경에도 궤적이 동일하게 남는다.
    trail.update(1);
    if(!showTrail)return;
    let last=t;
    for(const p of samples) if(p.at<=t && t-p.at<.2) {
      if(p.at>last)trail.update(p.at-last);
      trail.push(p.tip,p.grip);
      last=p.at;
    }
    trail.update(t-last);
  }
  return {actor,trail,prepare,show};
}

export type View = 'three'|'front'|'side'|'back'|'game'|'free';
export async function studio(canvas:HTMLCanvasElement) {
  const stage=new Stage(canvas);
  const rig=new CameraRig(stage,{...balance.camera,aimHeight:balance.shot.launchHeight});
  landscape(stage);
  await preloadAssets({manifest:Object.fromEntries(CLASS_ORDER.map(cls=>[cls,manifest[cls]])) as Record<string,ManifestEntry>});
  const cache=new Map<string,ReturnType<typeof model>>();
  let current: ReturnType<typeof model> | undefined;
  let view:View='three',yaw=.65,tilt=.14,distance=1;
  const camera=stage.camera;
  function select(c:Clip,draw:boolean) {
    if(current)stage.origin.remove(current.actor.object,current.trail.mesh);
    const key=draw?c.cls+'-preview':c.cls;
    if(!cache.has(key))cache.set(key,model(c.cls,draw));
    current=cache.get(key)!;
    stage.origin.add(current.actor.object,current.trail.mesh);
    current.prepare(c);
  }
  function angle(v:View) {
    view=v; distance=1; tilt=.14;
    yaw=({three:.65,front:0,side:Math.PI/2,back:Math.PI,game:Math.PI,free:yaw})[v];
  }
  function render(c:Clip,t:number,trail:boolean,walkOffset:number|null){
    stage.resize();
    current!.show(c,t,trail,walkOffset);
    if(view==='game'){
      const zoom=c.mode==='full' ? chargeZoom(c.sample(t).level) : 0;
      rig.setYard(0,0,0,zoom);rig.snap();
    } else {
      // 검사 준비 자세에서 왼손과 칼집이 몸 뒤로 가려지지 않는 쪽을 쓴다.
      if(view==='three')yaw=c.cls==='sword'?-.38:c.cls==='archer'?1.84:c.cls==='priest'?.76:.65;
      const h=c.cls==='priest'?1.14:c.cls==='mage'?1.17:1;
      camera.fov=32;camera.updateProjectionMatrix();
      const radius=distance*Math.max(c.cls==='sword'?5.25:c.cls==='archer'?5.8:7.1, (c.cls==='mage'?9.5:7.65)/camera.aspect);
      const flat=radius*Math.cos(tilt);
      camera.position.set(Math.sin(yaw)*flat,h+Math.sin(tilt)*radius,-Math.cos(yaw)*flat);
      camera.lookAt(0,h,0);
    }
    stage.render();
  }
  function orbit(dx:number,dy:number,scale:number) {
    view='free'; yaw-=dx*.009;tilt=T.MathUtils.clamp(tilt+dy*.007,-.04,1.48);
    distance=T.MathUtils.clamp(distance*scale,.54,1.9);
  }
  return {select,angle,render,orbit};
}
