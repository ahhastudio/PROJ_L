import * as T from 'three';
import { createActor, preloadAssets } from '../src/render/assets';
import { bakedProp, preloadProps } from '../src/render/prop-assets';
import { house, garden } from '../src/render/models';
import { toonMaterial, addOutline } from '../src/render/toon';
import { brushRandom } from '../src/render/art-direction';

const V = (x,y,z) => new T.Vector3(x,y,z);
const pos = o => o.getWorldPosition(V());
const W = 1152, H = 768;
const renderer = new T.WebGLRenderer({antialias:true, stencil:true, preserveDrawingBuffer:true});
renderer.setSize(W,H);
const atlas = document.createElement('canvas');
atlas.width = 2*W;
atlas.height = 2*H;
const ctx = atlas.getContext('2d');

// Rotate existing joints in world space, retaining the skinned hand and its grip.
function align(joint, rotation) {
  const q = joint.getWorldQuaternion(new T.Quaternion());
  joint.quaternion.copy(joint.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(rotation).multiply(q));
  joint.updateWorldMatrix(false,true);
}
function aim(b, from, to, dir) {
  const current = pos(b(to)).sub(pos(b(from))).normalize();
  align(b(from), new T.Quaternion().setFromUnitVectors(current,dir.normalize()));
}

function expression(i) {
  const canvas = document.createElement('canvas');
  canvas.width=1024; canvas.height=768;
  const p=canvas.getContext('2d');
  p.scale(2,2);
  p.translate(256,0);
  const ink='#240e25';
  p.lineJoin=p.lineCap='round';
  function draw(path,fill,weight=0,stroke=ink) {
    if (fill) { p.fillStyle=fill; p.fill(path); }
    if (weight) { p.lineWidth=weight; p.strokeStyle=stroke; p.stroke(path); }
  }
  function oval(x,y,w,h,...args) {
    const path=new Path2D();
    path.ellipse(x,y,w,h,0,0,2*Math.PI);
    draw(path,...args);
  }
  for(const side of [-1,1]) {
    p.save(); p.scale(side,1);
    oval(165,211,34,14,i===0?'#de57467e':'#da29477d');
    if(i===0) {
      draw(new Path2D('M40 52 Q82 91 170 85'),null,23);
      oval(107,148,61,53,'#fff6cf',11);
      oval(107+side*16,141,14,23,ink);
      oval(111+side*16,133,6,7,'white');
    } else if(i===1) {
      draw(new Path2D(side===1?'M42 71 Q107 16 177 70':'M40 117 Q100 92 170 82'),null,28);
      const y=side===1?113:148;
      draw(new Path2D('M43 '+y+' L166 '+(y-8)+' Q153 213 100 210 Q48 206 43 '+y+'Z'),'#ffd24e',13);
      oval(106-side*21,y+19,11,20,ink);
    } else {
      draw(new Path2D('M28 137 Q110 117 190 43'),null,36);
      draw(new Path2D('M38 162 L180 101 Q164 221 95 206 Q57 200 38 162Z'),'#ffed68',14);
      oval(101,168,10,26,'#a50017');
      draw(new Path2D('M139 218 L172 197 M161 226 L184 211'),null,5);
    }
    p.restore();
  }
  const mouth = new Path2D([
    'M-66 291 C-57 228 72 220 76 293 C82 352 39 337 0 337 C-50 342 -79 337 -66 291Z',
    'M-87 285 Q15 291 90 255 Q59 327 -20 311 Q-54 303 -87 285Z','',
    'M-106 290 C-78 211 70 207 102 287 Q132 372 48 351 Q0 343 -65 356 Q-139 366 -106 290Z'
  ][i]);
  draw(mouth,'#5e1027',15);
  p.clip(mouth);
  oval(0,356,83,47,'#ff6a73');
  draw(new Path2D(i===1?'M-80 299 Q28 303 90 267':'M-105 281 Q0 210 105 283'),null,30,'#fff3d4');
  const tex=new T.CanvasTexture(canvas);
  tex.repeat.x=6; tex.flipY=false; tex.colorSpace=T.SRGBColorSpace;
  return tex;
}

function block(scene,x,y,z,w,h,d,color,outline=.015) {
  const mesh = new T.Mesh(new T.BoxGeometry(w,h,d), toonMaterial(color));
  mesh.position.set(x,y,z);
  if(outline) addOutline(mesh,outline);
  scene.add(mesh);
  return mesh;
}

function shadow(scene,x,z,w,d) {
  const disk = new T.Mesh(new T.CircleGeometry(1,40),
    new T.MeshBasicMaterial({color:0x261233,opacity:.39,transparent:true}));
  disk.scale.set(w,d,1);
  disk.rotation.x=-Math.PI/2;
  disk.position.set(x,.012,z);
  scene.add(disk);
}

function hall(scene,i) {
  const violet=0x443052, gold=0xe59034;
  block(scene,0,-.12,0,34,.22,18,0x302040);
  block(scene,0,-.02,0,2.2,.04,16,0xa4224a);
  shadow(scene,-.14,0,.71,.33);
  for(const sign of [-1,1]) {
    block(scene,sign*.97,.003,0,.05,.01,16,gold,0);
    for(const x of [1.95,4.6]) {
      block(scene,sign*x,2,-3,.64,7,.57,violet);
      for(const [y,w,h] of [[.29,.95,.58],[.63,1,.09],[.78,.73,.09],[3.2,.74,.09],[3.38,.83,.12]]) {
        block(scene,sign*x,y,-3,w,h,w,y===.29?violet:gold);
      }
      block(scene,sign*x,1.64,-2.67,.23,.23,.07,gold).rotation.z=Math.PI/4;
    }
  }
  const wall=block(scene,0,2,-4.2,30,8,.2,0x40245a);
  wall.material.emissive.setHex(0x160737);
  for(const x of [-3.3,-1.05,1.05,3.3]) {
    const glass=block(scene,x,2.7,-3.96,1.21,4,.1,0xff6056);
    glass.material.emissive.setHex(0xff6651);
    for(let n=-2;n<=2;n++) for(const side of [-1,1]) {
      block(scene,x,2.69+n*.88,-3.83,1.51,.039,.07,0x571637,.008).rotation.z=side*.65;
    }
    for(const j of [-1,0,1]) block(scene,x+j*.61,2.7,-3.75,.09,4,.14,0x461b41);
  }
  if (i===0) {
    // The messenger faces the throne. The entry doors are behind him.
    block(scene,0,2,-3.5,3.34,4,.18,0x2d244a);
    for(const side of [-1,1]) {
      block(scene,side*.83,2,-3.3,1.55,4,.14,0x362745);
      for(const y of [.32,2.77]) block(scene,side*.89,y,-3.16,1.67,.14,.08,0x945043);
      block(scene,side*.28,1.6,-3.12,.25,.25,.1,gold).rotation.z=.785;
    }
    return;
  }
  // High-backed throne, with a gold border and a diamond-patterned cushion.
  const z=-.93;
  for(const [w,h,c,d] of [[2.67,3.55,0x37213f,0],[2.42,3.44,gold,.1],[2.21,3.34,0x831641,.19]]) {
    block(scene,0,h/2,z+d,w,h,.15,c);
  }
  for(let row=0;row<6;row++) for(let k=-1;k<=1;k++) {
    block(scene,k*.62+(row%2?.3:0),.69+row*.46,z+.29,.079,.079,.05,gold,.007).rotation.z=.785;
  }
  for(const sign of [-1,1]) {
    block(scene,sign*1.25,1.97,z+.1,.18,3.21,.27,gold);
    block(scene,sign*1.25,3.69,z+.1,.29,.29,.29,0xcf2648).rotation.z=.785;
    block(scene,sign*1.19,.38,z+.98,.37,.75,1.98,violet);
    block(scene,sign*1.19,.8,z+.98,.45,.14,2,gold);
  }
}

function yard(scene) {
  const rand=brushRandom(1204);
  scene.fog=new T.Fog(0xb1edff,6.3,17);
  block(scene,0,-.11,0,45,.22,42,0xa2cd55,0);
  shadow(scene,-.68,0,.65,.34);
  const bed=garden();
  bed.scale.setScalar(.35);
  bed.position.set(1.42,0,-2.34);
  scene.add(bed);
  const prop=(key,x,z,s)=>{
    const geo=bakedProp(key);
    if(!geo) return;
    const m=new T.Mesh(geo,toonMaterial(0xffffff,{vertexColors:true}));
    m.position.set(x,0,z);
    m.scale.setScalar(s);
    m.rotation.y=rand()*6.28;
    if(s>.45) addOutline(m,.031);
    scene.add(m);
  };
  for(let n=0;n<14;n++) {
    prop(n%3?'roundTree':'pine',2+rand()*10,-6-rand()*5,.50+rand()*.34);
  }
  for(let n=0;n<7;n++) {
    const cloud = new T.Mesh(new T.SphereGeometry(1,10,7),new T.MeshBasicMaterial({color:0xffffff}));
    cloud.position.set(-3+n*.98,3.5+rand()*.45,-7.4);
    cloud.scale.set(1.45,.4+rand()*.49,.86);
    scene.add(cloud);
  }
  for(let n=0;n<33;n++) {
    const x=rand()*6-3, z=rand()*4-3;
    if(Math.abs(x+.7)>.67) prop(n%3?'grass':'flowers',x,z,.3+rand()*.25);
  }
  for(let n=0;n<23;n++) {
    const x=.25+.34*n;
    block(scene,x,.35,-4,.22,.71+rand()*.09,.12,0xd18544,.013);
  }
  for(const y of [.19,.5]) block(scene,4,y,-3.9,7.65,.093,.088,0xf6b665);
}

function path(d,color,w=0,ink='#221429') {
  const shape=new Path2D(d);
  ctx.lineJoin='round';
  if(w) {ctx.lineWidth=w; ctx.strokeStyle=ink; ctx.stroke(shape);}
  ctx.fillStyle=color;
  ctx.fill(shape);
}

function glow(x,y,size,color) {
  const g=ctx.createRadialGradient(x,y,0,x,y,size);
  g.addColorStop(0,color); g.addColorStop(1,color.slice(0,7)+'00');
  ctx.fillStyle=g;
  ctx.fillRect(x-size,y-size,size*2,size*2);
}

function flare(x,y) {
  const rand=brushRandom(813);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(-.21);
  glow(0,0,178,'#ffd43ad0');
  path('M-44 0 Q80 -26 390 -93 L332 -45 L521 -71 L531 78 L261 47 L329 83 Q134 28 -44 0Z','#ff9521',12,'#7d2c24');
  path('M-50 2 L414 -54 L551 54 L223 26 L262 55Z','#ffe34b');
  path('M-61 1 L429 -22 L496 34Z','#ffffe4');
  path('M0 -113 L16 -19 L89 2 L16 18 L0 107 L-11 18 L-94 1 L-13 -14Z','#fffedf',10,'#ffca21');
  for(let j=0;j<22;j++) {
    ctx.save();
    ctx.translate(rand()*390-80,(rand()>.5?1:-1)*(45+rand()*113));
    ctx.scale(.35+rand(),.4+rand());
    path('M-38 0 L0 -5 L30 0 L0 6Z','#fff8a4',3,'#ff9920');
    ctx.restore();
  }
  ctx.restore();
}

function accents(i) {
  const rand=brushRandom(457);
  const shade=ctx.createRadialGradient(W*.5,H*.45,H*.2,W*.5,H*.45,W*.62);
  shade.addColorStop(0,'#15062600');
  shade.addColorStop(1,i===2?'#1506264b':'#140320b5');
  ctx.fillStyle=shade;
  ctx.fillRect(0,0,W,H);
  if(i===0) {
    ctx.save();
    ctx.translate(372,162);
    ctx.rotate(.22);
    path('M0 -43 Q-43 7 -22 26 Q0 47 21 26 Q40 6 0 -43Z','#60c7ff',9);
    path('M-9 -5 Q-19 17 -4 19 Q4 18 -9 -5Z','white');
    ctx.restore();
    path('M780 156 L822 48 L869 73 L795 169Z M816 193 L913 143 L929 183 L823 209Z','#ffe458',10);
  }
  if(i===1) {
    glow(167,342,330,'#ff83502a');
    path('M707 93 L713 129 L746 137 L715 143 L707 177 L699 142 L667 137 L700 128Z','#ffffbc');
  }
  if(i===3) {
    for(let j=0;j<144;j++) {
      const a=j/144*Math.PI*2+rand()*.025;
      const dx=Math.cos(a), dy=Math.sin(a);
      const r=Math.min(580/Math.abs(dx),390/Math.abs(dy))*(.52+rand()*.46);
      ctx.save();
      ctx.translate(570,391);
      ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(r,0); ctx.lineTo(800,-rand()*24); ctx.lineTo(800,rand()*17);
      ctx.fillStyle=['#2d0a20','#ffd153','#8c1919','#fff3a6'][j%4];
      ctx.fill();
      ctx.restore();
    }
    glow(1100,740,490,'#ff4a14c9');
    glow(60,745,366,'#ff5618bf');
    for(let j=0;j<26;j++) {
      ctx.save();
      ctx.translate((j%2?W:0)+(j%2?-1:1)*rand()*295,H-rand()*445);
      ctx.rotate(.5);
      ctx.scale(rand()+.3,rand()+.3);
      path('M0 -31 L9 4 L0 27 L-9 1Z','#ffed53',6,'#ff5722');
      ctx.restore();
    }
  }
}

function panel(i) {
  let tip;
  const scene = new T.Scene();
  scene.background = new T.Color(i===2 ? 0x7fdbff : 0x38174c);
  const camera = new T.PerspectiveCamera(32,W/H,.04,80);
  const light = new T.DirectionalLight(0xfff1d2,2.35);
  light.position.set(-4,7,3);
  scene.add(light,new T.HemisphereLight(0xfff4fa,0xffcaba,1.54));
  function actor(kind,scale,x,z,turn) {
    const a = createActor(kind);
    const root = a.object;
    root.scale.setScalar(scale);
    root.rotation.y = turn;
    root.position.set(x,0,z);
    scene.add(root);
    a.play('idle');
    a.update(.28);
    root.updateMatrixWorld(true);
    const bone = n => root.getObjectByName(n);
    if(!bone('glbModel')) throw new Error(kind+' failed to load');
    if(kind!=='sword' && bone('heldWeapon')) bone('heldWeapon').visible=false;
    const face = bone('LazyFace').material;
    if(kind==='sword') face.map.offset.x = 0;
    else face.map = expression(i);
    return bone;
  }
  function shot(x,y,z,ty) {
    camera.position.set(x,y,z);
    camera.lookAt(0,ty,0);
  }
  if(i<2) hall(scene,i);
  if(i===3) {
    scene.background=new T.Color(0xdc3625);
    const fire=new T.DirectionalLight(0xff5922,2.6);
    fire.position.set(2,1,-3);
    scene.add(fire);
  }
  if(i===2) {
    yard(scene);
    const home=house();
    home.rotation.y=-.54;
    home.scale.setScalar(.46);
    home.position.set(-3.62,0,-4.2);
    scene.add(home);
    const b=actor('sword',1.38,-.80,0,1.20);
    align(b('Head'),new T.Quaternion().setFromAxisAngle(V(0,1,0),-.38));
    aim(b,'upperarm_r','lowerarm_r',V(.9,-.88,.35));
    aim(b,'lowerarm_r','wrist_r',V(1,-.15,.1));
    // Use the same hand and sword as combat. Turn the blade so the guard clears the chin.
    const core=b('weaponCore');
    const y=V(1,.29,-.19).normalize(), x=V(0,0,1).projectOnPlane(y).normalize();
    const basis=new T.Matrix4().makeBasis(x,y,V().crossVectors(x,y));
    core.quaternion.copy(core.parent.getWorldQuaternion(new T.Quaternion()).invert()
      .multiply(new T.Quaternion().setFromRotationMatrix(basis)));
    core.rotateY(-.91);
    core.scale.multiplyScalar(.88);
    core.position.copy(core.parent.worldToLocal(pos(b('hand_r'))));
    shot(0,1.32,5.58,1.19);
    tip=pos(b('weaponTip'));
  } else if(i===0) {
    const b=actor('goblin',1.6,-.1,0,.58);
    aim(b,'upperarm_l','lowerarm_l',V(.92,-.7,.8));
    aim(b,'lowerarm_l','wrist_l',V(.95,.3,.5));
    aim(b,'upperarm_r','lowerarm_r',V(-.84,-.65,.58));
    aim(b,'lowerarm_r','wrist_r',V(-.9,-.14,.24));
    shot(0,1.83,3.83,1.28);
    camera.rotateZ(-.09);
  } else {
    const b=actor('demonLord',.34,i===1?.26:0,0,i===1?-.29:.05);
    if(i===1) {
      aim(b,'upperarm_l','lowerarm_l',V(.54,-.58,.5));
      aim(b,'lowerarm_l','wrist_l',V(-.75,.67,1));
      shot(0,1.14,4.94,1.79);
    } else {
      aim(b,'upperarm_r','lowerarm_r',V(-1.2,.19,.3));
      aim(b,'lowerarm_r','wrist_r',V(-.6,.94,.3));
      aim(b,'upperarm_l','lowerarm_l',V(.7,.25,1));
      aim(b,'lowerarm_l','wrist_l',V(.82,.53,.68));
      shot(0,1.07,2.64,1.61);
      camera.rotateZ(-.115);
    }
  }
  renderer.render(scene,camera);
  ctx.save();
  ctx.translate((i%2)*W,(i>>1)*H);
  ctx.beginPath();
  ctx.rect(0,0,W,H);
  ctx.clip();
  ctx.drawImage(renderer.domElement,0,0);
  if (tip) {
    tip.project(camera);
    flare((1+tip.x)*W/2,(1-tip.y)*H/2);
  }
  accents(i);
  ctx.restore();
}

window.bake = async () => {
  await Promise.all([preloadAssets().then(a=>a.background),preloadProps()]);
  if(!bakedProp('house')) throw new Error('Missing cottage');
  for(let i=0;i<4;i++) panel(i);
  return atlas.toDataURL('image/webp',.94);
};
