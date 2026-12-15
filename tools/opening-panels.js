// Four stills for the new-game comic. Use the actual bedroom, quilt, party rig and cottage.
import * as T from 'three';
import { V, pos, W, H, renderer, atlas, ctx, align, aim, block, shadow, path, glow } from './comic-stage';
import { createActor, preloadAssets } from '../src/render/assets';
import { bakedProp, preloadProps } from '../src/render/prop-assets';
import { house } from '../src/render/models';
import { Bed } from '../src/render/bed';
import { bedroom } from '../src/render/bedroom';
import { toonMaterial, addOutline } from '../src/render/toon';
import { FACES } from '../src/render/face';

function actor(scene,kind,x,y,z,turn,action='idle',time=.34) {
  const a=createActor(kind);
  const root=a.object, b=name=>root.getObjectByName(name);
  if(!b('glbModel')) throw new Error('Missing '+kind);
  root.position.set(x,y,z);
  root.rotation.y=turn;
  scene.add(root);
  a.setBed?.(action==='sleep');
  a.play(action==='sleep'?'idle':action);
  if(action==='walk') a.setWalkSpeed?.(2.6);
  a.update(time);
  root.updateMatrixWorld(true);
  return b;
}

function blade(b,dir,roll=0) {
  const core=b('weaponCore');
  const y=dir.normalize(), x=V(0,0,1).projectOnPlane(y).normalize();
  const basis=new T.Matrix4().makeBasis(x,y,V().crossVectors(x,y));
  core.quaternion.copy(core.parent.getWorldQuaternion(new T.Quaternion()).invert()
    .multiply(new T.Quaternion().setFromRotationMatrix(basis)));
  core.rotateY(roll);
  core.position.copy(core.parent.worldToLocal(pos(b('hand_r'))));
}

// A royal decree, stamped in wax. Position the rolls from the messenger's grip.
function decree(scene,b) {
  aim(b,'upperarm_r','lowerarm_r',V(-.68,-.48,.76));
  aim(b,'lowerarm_r','wrist_r',V(-.74,.65,.72));
  aim(b,'upperarm_l','lowerarm_l',V(.88,-.44,.5));
  aim(b,'lowerarm_l','wrist_l',V(.65,1,.53));
  const g=new T.Group();
  scene.add(g);
  g.position.copy(pos(b('hand_r'))).add(V(-.33,-.45,.09));
  g.rotation.set(.08,-.13,.15);
  function ornament(geometry,color,x,y,z,edge=.008) {
    const mesh=new T.Mesh(geometry,toonMaterial(color));
    mesh.position.set(x,y,z);
    if(edge) addOutline(mesh,edge);
    g.add(mesh);
    return mesh;
  }
  block(g,0,0,0,.75,.85,.034,0xffedb3,.012);
  for(const sign of [-1,1]) {
    ornament(new T.CylinderGeometry(.065,.065,.92,12),0xf6c171,0,sign*.41,.02).rotation.z=1.571;
    for(const side of [-1,1]) ornament(new T.SphereGeometry(.083,12,8),0xf6a528,side*.47,sign*.41,.02);
    block(g,sign*.32,0,.022,.019,.74,.01,0xba7144,0);
    block(g,sign*.05,-.31,.055,.084,.35,.02,0xba1c35,.005).rotation.z=sign*.23;
  }
  for(let n=0;n<3;n++) block(g,0,.26-n*.079,.025,n===2?.27:.46,.025,.012,0x88512e,0);
  ornament(new T.CylinderGeometry(.175,.17,.048,16),0xcb2136,0,-.12,.085).rotation.x=1.57;
  const crown=new T.Shape();
  crown.moveTo(-.082,-.056);
  for(const [x,y] of [[-.106,.056],[-.042,.012],[0,.088],[.042,.012],[.106,.056],[.082,-.056]]) crown.lineTo(x,y);
  ornament(new T.ShapeGeometry(crown),0xffdc36,0,-.12,.115,0);
}

function dispatch(b) {
  const canvas=document.createElement('canvas');
  canvas.width=1024; canvas.height=768;
  const g=canvas.getContext('2d');
  g.scale(2,2);
  g.lineCap='round'; g.strokeStyle='#2a1726';
  for(const s of [-1,1]) {
    g.save(); g.translate(256,0); g.scale(s,1);
    g.beginPath(); g.ellipse(105,155,45,53,0,0,Math.PI*2);
    g.fillStyle='#fffce6'; g.fill(); g.lineWidth=11; g.stroke();
    g.fillStyle='#25182b'; g.beginPath(); g.ellipse(105-14*s,153,20,32,0,0,Math.PI*2); g.fill();
    g.lineWidth=22; g.stroke(new Path2D('M44 99Q110 58 162 69'));
    g.restore();
  }
  g.beginPath(); g.ellipse(256,286,36,39,0,0,Math.PI*2);
  g.fillStyle='#762234'; g.fill(); g.lineWidth=10; g.stroke();
  g.fillStyle='#f58981'; g.beginPath(); g.ellipse(256,303,24,12,0,0,Math.PI*2); g.fill();
  const face=new T.CanvasTexture(canvas);
  face.repeat.x=FACES.length; face.flipY=false; face.colorSpace=T.SRGBColorSpace;
  b('LazyFace').material.map=face;
}

function accents(i) {
  const shade=ctx.createRadialGradient(W*.48,H*.48,H*.18,W*.48,H*.48,W*.65);
  shade.addColorStop(0,'#602a0b00');
  shade.addColorStop(1,'#310e21a6');
  ctx.fillStyle=shade;
  ctx.fillRect(0,0,W,H);
  if(i===3) {
    glow(W,H*.1,542,'#fff09990');
    for(const [x,y,s] of [[870,130,1],[962,229,.6],[1034,165,.4]]) {
      ctx.save();
      ctx.translate(x,y); ctx.scale(s,s);
      path('M0 -55 Q5 -5 37 0 Q5 6 0 52 Q-6 6 -37 0 Q-6 -6 0 -55Z','#fffcce',6,'#ed9c32');
      ctx.restore();
    }
  }
  if(i===1) {
    path('M279 119 L417 156 L410 190 L266 173Z M340 45 L449 121 L433 146 L304 85Z M275 231 L404 209 L414 235 L285 279Z','#ffdb34',10);
  }
  if(i===0) {
    glow(W,0,664,'#ffef9d95');
    for(const [x,y,r,k] of [[333,312,-.18,.49],[283,223,.13,.71],[181,131,-.12,.92]]) {
      ctx.save();
      ctx.translate(x,y); ctx.rotate(r); ctx.scale(k,k);
      path('M-52 -50 H56 V-27 L-6 26 H52 V54 H-59 V30 L5 -22 H-52Z','#fff8be',15,'#352444');
      ctx.restore();
    }
  }
}

function panel(i) {
  const camera=new T.PerspectiveCamera(38,W/H,.035,80);
  function shot(x,y,z,tx,ty,tz,tilt=0) {
    camera.position.set(x,y,z);
    camera.lookAt(tx,ty,tz);
    camera.rotateZ(tilt);
  }
  const room=i<3 ? bedroom() : null;
  const scene=room?.scene ?? new T.Scene();
  if(room) {
    room.drift(i===2 ? 1.3 : .38);
    room.shadow.visible=false;
    const bed=new Bed();
    bed.update(1.2);
    bed.group.visible=true;
    bed.group.position.set(-1.85,.5,0);
    scene.add(bed.group);
  }
  if(i===0) {
    actor(scene,'sword',-1.85,.5,0,0,'sleep');
    shot(-.44,3.06,1.13,-1.85,.98,-.28,.08);
  } else if(i===1) {
    room.door.rotation.y=1.62;
    const b=actor(scene,'knight',2.13,0,-1.13,-.48);
    if(b('heldWeapon')) b('heldWeapon').visible=false;
    dispatch(b);
    decree(scene,b);
    shadow(scene,2.13,-1.13,.58,.36);
    shot(.89,1.14,3.19,1.64,1.37,-1.17,-.055);
  } else if(i===2) {
    const b=actor(scene,'sword',-.11,0,-.99,1.26);
    b('LazyFace').material.map.offset.x=FACES.indexOf('yawn')/FACES.length;
    align(b('Head'),new T.Quaternion().setFromAxisAngle(V(0,1,0),-1.05));
    aim(b,'upperarm_r','lowerarm_r',V(1,.07,.39));
    aim(b,'lowerarm_r','wrist_r',V(1,.32,.24));
    blade(b,V(.14,-1,-.37),.62);
    // Set the tip just above the floor rather than clipping it through the boards.
    const grip=pos(b('weaponCore')), tip=pos(b('weaponTip'));
    b('weaponCore').scale.multiplyScalar((grip.y-.07)/(grip.y-tip.y));
    shadow(scene,-.11,-.99,.45,.28);
    shot(-1.48,1.43,1.94,.28,.94,-.85,.045);
  } else {
    scene.background=new T.Color(0x97dbff);
    const sun=new T.DirectionalLight(0xfff2d7,2.22);
    sun.position.set(-4,7,4);
    scene.add(sun,new T.HemisphereLight(0xfff4fa,0xffcaba,1.6));
    block(scene,0,-.12,0,42,.24,32,0xa3cd53,0);
    const cottage=house();
    cottage.rotation.y=-Math.PI/2;
    cottage.position.set(-1.36,0,-3.7);
    scene.add(cottage);
    for (const [x,z,s] of [[-3.5,0,.83],[2.1,-.44,.8],[-2.7,.4,.44],[1.36,-.06,.4]]) {
      const geo=bakedProp(s>.5?'bush':'flowers');
      if(!geo) continue;
      const plant=new T.Mesh(geo,toonMaterial(0xffffff,{vertexColors:true}));
      plant.position.set(x,0,z);
      plant.scale.setScalar(s);
      scene.add(plant);
    }
    const b=actor(scene,'sword',.05,0,.88,.78,'walk',.39);
    b('LazyFace').material.map.offset.x=0;
    aim(b,'upperarm_r','lowerarm_r',V(-1,-.61,.29));
    aim(b,'lowerarm_r','wrist_r',V(-.84,.49,.65));
    blade(b,V(-1,.77,-.32),.3);
    shadow(scene,.05,.88,.44,.33);
    shot(.94,1.06,4.24,-.28,.98,.43,-.05);
  }
  renderer.render(scene,camera);
  ctx.save();
  ctx.translate((i%2)*W,(i>>1)*H);
  ctx.beginPath();
  ctx.rect(0,0,W,H);
  ctx.clip();
  ctx.drawImage(renderer.domElement,0,0);
  accents(i);
  ctx.restore();
}

window.bake=async()=>{
  await Promise.all([preloadAssets().then(a=>a.background),preloadProps()]);
  if(!bakedProp('house')) throw new Error('Missing cottage');
  for(let i=0;i<4;i++) panel(i);
  return atlas.toDataURL('image/webp',.94);
};
