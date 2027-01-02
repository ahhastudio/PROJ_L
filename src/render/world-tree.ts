// 단풍숲 위에 솟은 세계수. 나뭇잎과 목질은 마당 나무와 같은 단면으로 만든다.
import * as T from 'three';
import { Plant } from './canopy';
import { BEE_GIFT, ElfCrowd, RelicGift, TREE_DECK, TREE_SECONDS } from './elves';
import { box, cyl, limb, merge, part } from './models';
import { ball, body, rnd, wonderMesh, type Geo } from './wonder-parts';
import { TreeGrove } from './tree-grove';
import type { WonderState } from './wonders';

const { sin, cos, PI } = Math;
const TAU = PI * 2;
/** 모형 한 칸의 미터 */
export const TREE_SIZE = 2.2;
type Tint = [number, number];
const jade: Tint = [0x124a49, 0x62c759], lime: Tint = [0x267043, 0xbade42], sun: Tint = [0x76a428, 0xffdf48];
const bark: Tint = [0x4c2330, 0xc47a3e], honey = 0xffbd43, umber = 0x562934, timber = 0x9e512c;
const { left, right, middle, front } = TREE_DECK;

function grove(g: T.Group) {
  const tree = new Plant(85), crown = new Plant(214), ground = new Plant(67);
  tree.limb([[0,-12,0,85],[0,15,0,64],[6,55,0,45],[-6,104,0,36],[-10,145,0,39],
    [5,182,-6,31],[16,226,2,26],[7,288,0,19],[-20,346,0,6]], 26, bark);
  ground.tuft(0,-9,0,160,16,136,jade,32,7,7);
  // 뿌리의 굵은 주름이 줄기를 따라 비스듬히 올라간다.
  for (let i = 0; i < 11; i++) {
    const a = TAU * i / 11, x = sin(a), z = cos(a), r = 104 + 45 * tree.rand();
    if (i !== 0) tree.limb([[sin(a-.84)*21,152,cos(a-.84)*24,8],[sin(a-.52)*31,88,cos(a-.52)*33,11],
      [x*48,39,z*47,17],[x*76,15,z*75,16],[x*r,-3,z*r,4]], 9, bark);
    for (let j = 0; j < 4; j++) {
      const b = a + .12*j, d = 90 + 35 * ground.rand(), h = 10 + 14 * ground.rand();
      ground.tuft(d*sin(b), 2, d*cos(b)*.86, h*1.13, h*.74, h, j%2 ? jade : lime, 9, 5);
    }
  }
  // 계단 앞은 열어 두고 뿌리 바깥쪽에 단풍숲이 이어진다.
  for (let i = 0; i < 22; i++) {
    const a = .91 + i * (TAU - 1.82) / 21 + .1 * ground.rand();
    const d = 156 + ground.rand() * 85, x = sin(a) * d, z = cos(a) * d * .78;
    const h = 19 + 32 * ground.rand(), tint: Tint = i % 4 === 1 ? [0xa14323, 0xffb62f] : i % 2 ? lime : jade;
    ground.tuft(x, -2, z, 45, 9, 37, jade, 11, 4);
    ground.tuft(x - 13, 6, z + 7, 17, 10, 14, lime, 9, 4);
    tree.limb([[x, -3, z, 4], [x + 2, h * .67, z, 2]], 7, bark);
    ground.tuft(x, h * .7, z, h * .52, h * .45, h * .56, tint, 10, 6);
    ground.tuft(x + h * .32, h * .59, z + 6, h * .38, h * .3, h * .41, tint, 9, 5);
  }
  ground.finishSilhouette();
  for (let i=0;i<86;i++) {
    const a = i*2.4, r = 121 + ground.rand()*26, x = r*sin(a), z = .86*r*cos(a);
    ground.leaf(x,3,z,PI/2-a,10,.8,lime);
    if (i%3===0) ground.flower(x,7,z,4.2,i%2 ? [0xff765b,0xffedb0] : [0xffaf2b,0xfffbad]);
  }
  const leafEdges: [number,number,number,number,Tint][] = [];
  function cluster(x: number, y: number, z: number, r: number, tint: Tint) {
    crown.tuft(x,y,z,r,.59*r,.92*r,tint,17,8,5);
    for (let i=0;i<7;i++) {
      const a = TAU*i/7 + x, l = (.34 + crown.rand()*.26)*r, h = (.35*crown.rand()-.12)*r;
      const px=x+cos(a)*r*.8, pz=z+sin(a)*r*.77;
      crown.tuft(px,y+h,pz,l,l*.81,l,tint,11,5);
      if (i % 2) crown.tuft(px+.16*r*cos(a),y+h-l*.38,pz+.2*r*sin(a),l*.6,l*.39,l*.6,tint,9,4);
      leafEdges.push([px,y+h,pz,l,tint]);
    }
    crown.tuft(x-.12*r,y+.37*r,z,.65*r,.42*r,.63*r,tint===jade ? lime : sun,14,6);
  }
  for (let i=0;i<8;i++) {
    const a = (i+.5)*TAU/8, x=sin(a), z=cos(a), l=151+36*tree.rand();
    const y = 230+33*tree.rand()+30*cos(a);
    tree.limb([[0,130,0,26],[x*56,174,z*60,21],[x*l*.74,183+18*cos(a),z*l*.74,14],[x*l,y,z*l,6]],12,bark);
    cluster(x*l,y,z*l,71+19*tree.rand(),i%3 ? jade : lime);
  }
  for (let i=0;i<5;i++) {
    const a = .34+i*TAU/5, x = 109*sin(a), z = 103*cos(a);
    tree.limb([[0,180,0,18],[x*.66,250,z*.69,12],[x,317,z,4]],9,bark);
    cluster(x,309 + 17*sin(i*4),z,86,i===3 ? sun : lime);
  }
  cluster(-16,369,0,98,sun);
  crown.finishSilhouette();
  for (const [x,y,z,r,tint] of leafEdges) {
    for (let i=0;i<8;i++) {
      const a = i*2.4, h = .9*crown.rand()-.56, d = r*Math.sqrt(1-h*h)*.96;
      crown.leaf(x+cos(a)*d,y+h*r*.81,z+sin(a)*d,a,9+crown.rand()*9,h+.21,tint);
    }
  }
  for (const s of [-1,1]) {
    const y = s<0 ? left : right;
    tree.limb([[0,31,0,28],[s*69,46,8,18],[s*108,y-40,16,13],[126*s,y-8,23,9]],12,bark);
  }
  g.add(wonderMesh(tree.geometry(),1.22,'wood',true),wonderMesh(crown.geometry(),1.36,'leaves',true),wonderMesh(ground.geometry(),.64,'leaves',true));
}

function village(g: T.Group) {
  const wood: Geo[] = [], trim: Geo[] = [], windows: Geo[][] = [[],[],[],[]];
  const plants = new Plant(48);
  function deck(x: number, y: number, z: number, r: number, d: number) {
    const board = (top:number,bottom:number,h:number,at:number,c:number) =>
      wood.push(part(cyl(top,bottom,h,24),c,{x,y:y+at,z,sz:d/r}));
    board(.92*r,.53*r,14,-11,timber);
    board(.94*r,.94*r,2,-7,honey);
    board(r,r,4,-3,umber);
    board(r,r,2,-1,0xda8949);
    for (let i=0;i<14;i++) {
      const a = TAU*(i+.5)/14, u = x+r*sin(a), v = z+d*cos(a);
      trim.push(part(box(2.6,5,2.6),0xffc45c,{x:u,y:y-3,z:v,ry:a}));
      if (cos(a)<.67) {
        wood.push(part(cyl(1.25,1.75,10),umber,{x:u,y:y+4,z:v}),part(ball(2,1),honey,{x:u,y:y+10,z:v}));
      }
      if (i%2 && cos(a)<.4) {
        plants.tuft(x+(u-x)*.89,y-7,z+(v-z)*.9,11,6,9,jade,9,5);
        for (let j=0;j<4;j++) plants.leaf(u,y-6-j*2,v,a+j*2,6,-1,j%2 ? jade : lime);
      }
    }
  }
  function hall(x:number,y:number,z:number,r:number,phase:number) {
    const h=r*1.43;
    const band = (top:number,bot:number,base:number,height:number,c:number) =>
      trim.push(part(cyl(top*r,bot*r,height*r,16),c,{x,y:y+(base+height*.5)*r,z}));
    band(.91,1,0,1.43,0xffe9b1);
    band(1.02,1.02,.02,.13,timber);
    band(1.08,1,1.22,.18,umber);
    // 처마에서 끝이 말려 올라가는 세 겹의 잎 지붕
    for (let j=0;j<3;j++) {
      const w=1.44-j*.33, base=1.39+j*.48;
      band(w,w-.12,base-.12,.12,0x123d42);
      band(w,w,base,.07,honey);
      band(j===2 ? .05 : w*.46,w,base+.07,j===2 ? .98 : .71,[0x127572,0x20a478,0x69ca68][j]);
    }
    trim.push(part(ball(.15*r,1),honey,{x,y:y+3.48*r,z,sy:1.46}));
    for(let i=0;i<8;i++) {
      const a=i*PI/4, u=sin(a), v=cos(a);
      const pane = (geo:Geo, radius:number, dy:number, c:number, list=trim) =>
        list.push(part(geo,c,{x:x+u*radius*r,y:y+h*dy,z:z+v*radius*r,ry:a}));
      pane(box(.39*r,.6*r,.16*r),.96,.49,umber);
      pane(box(.27*r,.47*r,.1*r),1.03,.49,0x31283a);
      pane(box(.27*r,.47*r,.11*r),1.05,.49,0xffdf6b,windows[(phase+i)%4]);
      pane(box(.42*r,.055*r,.19*r),1.09,.49,timber);
      pane(box(.49*r,.075*r,.19*r),1.03,.27,honey);
    }
  }
  deck(0,front,47,75,57);
  deck(0,middle,0,68,64);
  for(let i=0;i<6;i++) {
    wood.push(part(box(37-i*2,4,9),i%2 ? timber : 0xc47538,{y:front-3-3*i,z:106+i*5}));
  }
  // 양쪽 집과 본채를 잇는 현수교. 판자와 밧줄이 같은 곡선을 따른다.
  for (const s of [-1,1]) {
    const y = s<0 ? left : right;
    deck(126*s,y,24,47,46);
    hall(126*s,y,11,24,s+1);
    for (let i=0;i<=9;i++) {
      const u=i/9, x=s*(55+39*u), h=middle+(y-middle)*u-6*sin(PI*u);
      wood.push(part(box(5.2,2.8,17),i%2 ? timber : 0xd88e51,{x,y:h-1.4,z:31,rz:s*Math.atan((y-middle-6*PI*cos(PI*u))/39)}));
      if(i%3===0) wood.push(part(cyl(1,1.2,12),umber,{x,y:h+4,z:39}));
    }
    for(const z of [23,39]) wood.push(limb([[55*s,middle+9,z],[74*s,(middle+y)/2+3,z],[94*s,y+9,z]],()=>.9,umber,10,5));
    // 줄기 곁에 낮은 별채와 꽃 덤불
    hall(66*s,13,49,13,s+2);
    for (let i=0;i<4;i++) plants.tuft(s*(60+i*6),21-i*2,68+i*2,11,9,12,i%2?lime:jade,10,5);
    for (let i=0;i<6;i++) plants.flower(s*(57+i*5),26-i,78+i*2,3.6,[0xff6f3e,0xffe38a]);
  }
  // 아치형 둥치 문과 잎 모양의 문장
  const arch = (r:number,h:number,z:number,color:number) => {
    const path = new T.Shape().moveTo(-r,0).lineTo(r,0).lineTo(r,h).quadraticCurveTo(r,h+r,0,h+r*1.35)
      .quadraticCurveTo(-r,h+r,-r,h).closePath();
    trim.push(part(new T.ExtrudeGeometry(path,{depth:3,bevelEnabled:false,curveSegments:7}),color,{y:front,z}));
  };
  arch(25,29,54,umber); arch(23,28,56,honey); arch(21,27,58,0x164147); arch(18,25,60,0x228176);
  for(const s of [-1,1]) {
    trim.push(limb([[s*3,front+3,64],[s*8,front+23,64],[0,front+41,64]],u=>1.1+sin(u*PI)*.4,honey,10,5));
    for(let i=0;i<9;i++) plants.leaf(s*(25+i*1.75),71-i*4.9,58-i*.42,s<0 ? PI-.35 : .35,13,.42,i%2?jade:lime);
  }
  trim.push(part(new T.OctahedronGeometry(5),0x62ffdd,{y:front+22,z:65,sy:1.7}));
  for(let i=0;i<18;i++) {
    const a = i*TAU/18+.13, r=185+26*sin(3*a), x=sin(a)*r,z=cos(a)*r;
    if (z > 85 && Math.abs(x) < 162) continue;
    const y=129+rnd(i,8)*53+21*cos(a);
    wood.push(limb([[x*.92,251,z*.92],[x+3,y+35,z+1],[x,y,z]],()=>1.36,0x246043,7,5));
    for(let j=0;j<4;j++) plants.leaf(x,y+5+j*7,z,a+j*2.3,8+j,-.73,j%2?jade:lime);
    trim.push(part(cyl(4,7,4,7),0xbb6324,{x,y,z}));
    windows[i%4].push(part(new T.OctahedronGeometry(6),0xffdb54,{x,y:y-6,z,sy:1.62}));
  }
  g.add(body(wood,.69,undefined,true),body(trim,.47,undefined,true),wonderMesh(plants.geometry(),.43,'leaves',true));
  const light = new T.MeshBasicMaterial({vertexColors:true,fog:false});
  return windows.map(panes=>{
    const mesh = new T.Mesh(merge(panes),light);
    g.add(mesh);
    return mesh;
  });
}

export function worldTree() {
  const group = new T.Group();
  grove(group);
  const lights = village(group), elves = new ElfCrowd();
  for (const mesh of group.children) {
    if (mesh instanceof T.Mesh && mesh.material instanceof T.MeshToonMaterial) mesh.material.defines!.INK_TREE_VILLAGE = 1;
  }
  // 나무 밑의 숲은 미터로 짓는다. 나무 모형이 차지한 땅은 비운다
  const woods = new TreeGrove(group.children.filter((o): o is T.Mesh => o instanceof T.Mesh), TREE_SIZE);
  woods.root.scale.setScalar(1 / TREE_SIZE);
  const gift = new RelicGift('world_tree_bow',[0,53,105],[0,73,109],34);
  const petals = new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({color:0xffdb50,fog:false}),56);
  const p = new T.Object3D();
  petals.frustumCulled = false;
  group.add(elves.root,gift.root,petals,woods.root);
  return {
    group, tick: (t: number, camera: T.Camera) => woods.update(t, camera), prepare: () => elves.prepare(),
    pose(state: WonderState,k:number) {
      const t = k*TREE_SECONDS, show = state==='fallen' && k<1;
      lights.forEach((lamp,i)=>lamp.visible=i===0 || (state==='fallen' && t>i*.22));
      elves.update(show,t);
      gift.update(show ? t-BEE_GIFT+.1 : -1);
      petals.visible = show;
      if (!show) return;
      for(let i=0;i<petals.count;i++) {
        const u = (t*.28 + rnd(i,9))%1;
        const size = (2+rnd(i,8)*3) * sin(PI*u) * T.MathUtils.smoothstep(t,0,.55) * (1-T.MathUtils.smoothstep(k,.8,1));
        p.position.set((i%2?-1:1)*(52+rnd(i,4)*175)+14*sin(t*2+i),234*(1-u),65+rnd(i,1)*76);
        p.rotation.set(t*2+i,i+t*1.4,sin(t*2.2+i));
        p.scale.set(size,size*.48,size*.19);
        p.updateMatrix();
        petals.setMatrixAt(i,p.matrix);
      }
      petals.instanceMatrix.needsUpdate = true;
    },
  };
}
