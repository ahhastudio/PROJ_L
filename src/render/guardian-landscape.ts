// 사방신 개방의 산수화. 신수가 바뀔 때 한 번 그린 뒤 카메라와 함께 천천히 당긴다.
// 가운데 560px 안에도 해와 능선이 남아 세로 화면에서 같은 장소로 보인다.
import * as T from 'three';
import { brushRandom } from './art-direction';
import type { ClassId } from '../sim/types';

const DYES = {
  // 하늘, 수평선, 해, 구름, 먼 산, 중경, 앞산, 먹, 빛
  sword: ['#18263f','#f39367','#ffcc7b','#ffc696','#b85750','#653347','#34223a','#141525','#ffe4a9'],
  archer: ['#101d44','#f6c462','#fff5be','#f7e3b1','#94617a','#574369','#292748','#10132a','#ffedb4'],
  mage: ['#21173c','#ff8155','#ffedac','#ffba78','#b43951','#672045','#351934','#140e24','#ffe695'],
  priest: ['#0d183a','#5cdcc3','#e5fbd0','#9ae6d1','#297982','#194655','#14273f','#0c1025','#b5ffe0'],
} as const;

type Brush = CanvasRenderingContext2D;
const turn = Math.PI * 2;
function wash(g: Brush, top: number, bottom: number, ...colors: string[]) {
  const gradient = g.createLinearGradient(0, top, 0, bottom);
  colors.forEach((c,i) => gradient.addColorStop(i / (colors.length-1), c));
  return gradient;
}

function paint(g: Brush, cls: ClassId) {
  const [sky, horizon, sun, haze, far, mid, near, ink, gold] = DYES[cls];
  const rand = brushRandom({ sword: 19, archer: 42, mage: 71, priest: 23 }[cls]);
  const water = cls === 'priest', storm = cls === 'archer';
  const fill = (color: string | CanvasGradient) => { g.fillStyle = color; g.fill(); };
  const pen = (color: string, width: number) => { g.strokeStyle = color; g.lineWidth = width; g.stroke(); };
  const circle = (x: number,y: number,r: number) => { g.beginPath(); g.arc(x,y,r,0,turn); };
  const skyColor = wash(g, 0, 650, sky, storm ? '#645274' : mid, horizon, gold);
  g.fillStyle = skyColor;
  g.fillRect(0,0,2000,1000);
  const light = g.createRadialGradient(1000,392,185,1000,392,780);
  light.addColorStop(0, sun+'ce'); light.addColorStop(.42, horizon+'65'); light.addColorStop(1, sky+'00');
  g.fillStyle = light;
  g.fillRect(0,0,2000,820);
  // 수묵의 가장자리를 비워 둔 해와 짧게 끊어진 금박 고리
  circle(1000,392,277);
  fill(wash(g,115,643,sun,gold,horizon));
  for (const r of [289,301]) {
    g.beginPath();
    for (let i=0;i<8;i++) {
      const a = i*turn/8;
      g.moveTo(1000+r*Math.cos(a+.05),392+r*Math.sin(a+.05));
      g.arc(1000,392,r,a+.05,a+.745);
    }
    pen(gold+'be',r===289 ? 3 : 1.4);
  }
  for (let i=0;i<8;i++) {
    g.save(); g.translate(1000,392); g.rotate(turn*i/8);
    g.beginPath(); g.moveTo(-6,296); g.lineTo(0,278); g.lineTo(6,296); g.lineTo(0,315); fill(gold); g.restore();
  }
  // 길게 갈라지는 구름의 밝은 윗면과 한 줄짜리 꼬리
  function cloud(x: number, y: number, w: number, h: number, color: string) {
    g.save(); g.translate(x,y); g.scale(w,h);
    const shape = new Path2D('M0 0 Q.14 -.16 .27 -.16 Q.35 -.85 .46 -.56 Q.59 -1.47 .71 -.38 Q.83 -.47 .84 -.17 L1 0 L.65 .07 L.8 .19 L.14 .12 L.42 .02 Z');
    g.fillStyle = color; g.fill(shape);
    g.fillRect(.22,.23,.32,.025); g.fillRect(.58,.24,.16,.022);
    g.restore();
  }
  for (let i=0;i<29;i++) {
    const x=rand()*2000, y=94+rand()*441;
    cloud(x,y, (x<1000 ? -1 : 1)*(195+rand()*465),12+rand()*69, haze+(i%3?'39':'70'));
  }
  for (const s of [-1,1]) {
    // 양쪽의 구름 둑. 먹색이 화면 중앙의 배우와 겹치지 않게 한다.
    for (let i=0; i<4; i++) {
      const x = 1000+s*(257+rand()*368), y = 145+rand()*262;
      cloud(x,y,s*810,54+rand()*130,haze+'74');
      cloud(x+s*28,y-8,s*815,57+rand()*127,mid+'ac');
    }
  }
  // 능선 한쪽에만 밝은 면을 남기고 가까운 소나무로 화면 끝을 감싼다.
  function pine(x: number,y: number,h: number,color: string) {
    g.save(); g.translate(x,y); g.scale(h,h); g.rotate(.1*(rand()-.5));
    g.fillStyle=color; g.fillRect(-.019,-.82,.038,.86);
    for (let j=0;j<7;j++) {
      const a = .1+.1*j, w = .052+j*.026;
      g.beginPath(); g.moveTo(0,a-1.1);
      for (const s of [-1,1]) {
        g.lineTo(s*w*.62,a-.96); g.lineTo(s*w*.51,a-.95); g.lineTo(s*w,a-.876);
        g.lineTo(s*w*.42,a-.9); g.lineTo(s*w*.55,a-.87); g.lineTo(0,a-.89); g.lineTo(0,a-1.1);
      }
      g.fill();
    }
    g.restore();
  }
  function peak(x:number,y:number,w:number,base:number,c:string,lit:string) {
    const d = x<1000 ? 1 : -1, h=base-y;
    g.save(); g.translate(x,y); g.scale(d*w,h);
    g.beginPath(); g.moveTo(-1,1); g.lineTo(-.44,.39); g.lineTo(-.39,.18); g.lineTo(-.21,.155);
    g.lineTo(-.12,.04); g.lineTo(0,0); g.lineTo(.15,.19); g.lineTo(.21,.2); g.lineTo(.56,.69);
    g.lineTo(.72,.71); g.lineTo(1,1);
    fill(c);
    g.beginPath(); g.moveTo(0,0); g.lineTo(.15,.19); g.lineTo(.21,.2); g.lineTo(.56,.69); g.lineTo(.72,.71);
    g.lineTo(.82,.84); g.lineTo(.53,.75); g.lineTo(.26,.43); g.lineTo(.24,.59);
    g.lineTo(.09,.31); g.lineTo(.02,.25); g.lineTo(.042,.21); fill(lit);
    g.restore();
  }
  for (let row=0;row<3;row++) {
    const base=570+row*71, color=[far,mid,near][row], lit=[haze,far,mid][row];
    g.fillStyle=color; g.fillRect(0,base-1,2000,900-base);
    for (let i=0;i<22;i++) {
      const x=i*98+rand()*78, depth=Math.min(1,Math.abs(x-1000)/720);
      const y=base-28-(.17+.83*depth)*(80+rand()*300);
      peak(x,y,(water ? 108 : 220)+rand()*180,base,color,lit+'78');
      if (row>0 && depth>.32) for(let j=0;j<6;j++) {
        const offset = rand()*48;
        pine(x+Math.sign(x-1000)*offset, y+10+offset*.85, 18+rand()*49, color);
      }
    }
    g.fillStyle=wash(g,base-96,base, haze+'00', haze+(row===2?'22':'68'));
    g.fillRect(0,base-96,2000,96);
    for (let i=0;i<9;i++) cloud(rand()*2050,base-6-rand()*64,160+rand()*430,11+rand()*16,haze+'52');
  }
  // 절벽 위 누각
  function pagoda(x:number,y:number,h:number) {
    g.save(); g.translate(x,y); g.scale(h,h);
    g.fillStyle=near; g.fillRect(-.068,-.8,.136,.82); g.fillRect(-.006,-1.11,.012,.4);
    for(let j=0;j<4;j++) {
      g.save(); g.translate(0,-.88+j*.207); g.scale(.75+.1*j,1);
      g.fillStyle=near;
      g.fill(new Path2D('M0 -.1 Q.11 .042 .266 .016 L.242 .052 L.08 .092 H-.08 L-.242 .052 L-.266 .016 Q-.11 .042 0 -.1'));
      g.fillRect(-.126,.071,.252,.12); g.fillStyle=gold;
      for(let k=-2;k<=2;k++) g.fillRect(k*.042-.01,.104,.019,.05);
      g.restore();
    }
    g.restore();
  }
  if (cls==='mage' || storm) {
    pagoda(521,598,storm?152:251); pagoda(1559,612,128);
  }
  // 수면과 바위턱
  const base = water ? 593 : 650;
  g.fillStyle=wash(g,base,955,water ? '#3baaa6' : mid, near, ink);
  g.fillRect(0,base,2000,1000-base);
  for (let i=0;i<138;i++) {
    const x=rand()*2000,y=base+rand()*160;
    g.fillStyle=(Math.abs(x-1000) < 186 ? gold : haze)+(water?'55':'27');
    g.fillRect(x,y,5+rand()*92,1+rand()*3);
  }
  for(const s of [-1,1]) {
    for(let i=0;i<29;i++) {
      const d=350+rand()*635, y=744-.35*(d-350)+rand()*23;
      pine(1000+s*d,y,(d-291)*(.19+.61*rand()),ink);
    }
    g.save(); g.translate(1000,0); g.scale(s,1); g.fillStyle=ink;
    g.fill(new Path2D('M190 811 L361 712 L485 695 L734 576 L1000 539 L1000 1000 H190 Z')); g.restore();
  }
  // 글자가 들어갈 아래쪽은 먹색으로 닫는다.
  g.fillStyle=wash(g,647,887,ink+'00',ink+'cc',ink); g.fillRect(0,647,2000,353);
}

// 배경은 깊이를 기록하지 않아 입체 신수에만 윤곽선이 붙는다.
export class GuardianLandscape extends T.Mesh<T.PlaneGeometry,T.ShaderMaterial> {
  private cls?: ClassId;
  private readonly canvas = document.createElement('canvas');
  constructor() {
    super(new T.PlaneGeometry(2,2), new T.ShaderMaterial({
      depthWrite:false, depthTest:false,
      uniforms: {
        art: {value:null}, aspect:{value:1}, time:{value:0}, progress:{value:0}, storm:{value:false}, tint:{value:new T.Color()},
      },
      vertexShader: 'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: /* glsl */ `
        uniform sampler2D art;
        uniform float aspect, time, progress;
        uniform bool storm;
        uniform vec3 tint;
        varying vec2 v;
        void main(){
          vec2 p = (v-.5)*vec2(aspect,1.);
          float intro = smoothstep(.03,.54,time);
          float zoom = 1.07-.042*intro-.028*progress;
          vec2 uv = .5+vec2(p.x*.5*min(1.,2./aspect),p.y)/zoom;
          vec3 c = texture2D(art,uv).rgb;
          vec2 q = p-vec2(0.,.105);
          float r = length(q);
          // 청룡이 나타나는 한 박자에만 하늘이 갈라진다.
          if(storm && time < 1.) {
            float y = (.9-v.y)*3.;
            float side = sign(p.x);
            float trail = abs(p.x)/min(1.,aspect*1.2) - (.62+.062*side-.16*y);
            float bolt = trail + .034*sin(17.*y+side) - .064*smoothstep(.48,.52,y);
            float fork = abs(trail+.33*(y-.6)) + max(0.,.61-y);
            float d = min(abs(bolt),fork+.002);
            float strength = smoothstep(.33,.49,time)*(1.-smoothstep(.51,.9,time));
            c += tint * (1.-smoothstep(.001,.007,d)+.36*exp(-52.*d)) * strength
              * smoothstep(-.03,.21,y)*(1.-smoothstep(.67,1.1,y));
          }
          float pulse = smoothstep(.3,.54,time)*(1.-smoothstep(.54,1.05,time));
          c += tint * (.26*pulse*(1.-smoothstep(.14,.58,r)));
          // 역광을 받은 먼지는 중앙을 비워 둔다.
          vec2 cell = p*vec2(7.,5.) - vec2(.26,.4)*time;
          vec2 id = floor(cell);
          float seed = fract(sin(dot(id,vec2(123.4,33.7)))*4821.37);
          vec2 delta = fract(cell)-.5+.29*sin(vec2(4.,7.)*seed+time*.64);
          float spark = abs(delta.x)+abs(delta.y)*.67;
          c += tint * (1.-smoothstep(.005,.025,spark)) * smoothstep(.12,.38,r)
            * smoothstep(.16,.46,v.y) * (.52+.48*cos(seed*16.+time*2.));
          c *= .4+.6*intro;
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }`,
    }));
    this.frustumCulled=false;
    this.renderOrder=-100;
  }

  paint(cls:ClassId, aspect:number, t:number, progress:number) {
    const u=this.material.uniforms;
    if (cls !== this.cls) {
      if (!this.cls) {
        this.canvas.width=2000; this.canvas.height=1000;
        const tex = new T.CanvasTexture(this.canvas);
        tex.colorSpace = T.SRGBColorSpace;
        u.art.value = tex;
      }
      paint(this.canvas.getContext('2d')!, cls);
      u.art.value.needsUpdate=true;
      u.storm.value=cls==='archer';
      u.tint.value.set(DYES[cls][8]);
      this.cls=cls;
    }
    u.aspect.value=aspect; u.time.value=t; u.progress.value=progress;
  }
}

/** 백호와 현무의 발밑. 카메라가 돌아도 발에 닿은 그림자와 물결은 바닥에 남는다. */
export function makeFooting() {
  const floor = new T.Mesh(new T.PlaneGeometry(11,11), new T.ShaderMaterial({
    transparent:true, depthWrite:false, depthTest:false,
    uniforms: { time:{value:0}, water:{value:false} },
    vertexShader: `
      varying vec2 ground;
      void main(){
        ground=vec2(position.x,-position.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 ground;
      uniform float time;
      uniform bool water;
      float line(float d, float w) {
        float px=max(.001,fwidth(d));
        return 1.-smoothstep(w-px,w+px,abs(d));
      }
      void main(){
        float radius=water?3.95:3.37;
        float r=length(ground);
        float a=atan(ground.y,ground.x);
        float age=clamp((time-.46)*1.37,0.,1.);
        float hit=1.-(1.-age)*(1.-age);
        float fade=smoothstep(.0,.42,time);
        vec2 pad=water?vec2(1.74,2.08):vec2(.72,1.51);
        float paw=length(abs(ground)-pad);
        vec3 color=water?vec3(.013,.125,.149):vec3(.16,.049,.071);
        vec3 edge=water?vec3(.21,1.,.8):vec3(1.,.61,.19);
        float shade=(1.-smoothstep(.02,.69,paw))+.77*(1.-smoothstep(.45,2.39,length(ground*vec2(1.,.65))));
        color=mix(color,vec3(.006,.003,.018),min(1.,shade)*fade);
        float ripple=1.2+3.85*hit;
        float shine=line(r-ripple,.046)*(1.-age);
        if (water) {
          float band=r+.034*sin(a*8.+time*1.9);
          shine+=.54*line(band-radius,.026)+.41*line(band-radius+.2,.022);
          float current=sin(ground.x*6.+ground.y*3.+time*2.);
          shine+=.47*line(paw-.66-.08*current,.029)*smoothstep(-.85,.16,current);
          shine+=.22*line(paw-.87-.061*current,.025)*smoothstep(.05,.77,-current);
        } else {
          shine+=.67*line(r-radius,.023)+.35*line(r-radius+.2,.023);
          shine+=.35*line(r-radius+.1,.08)*step(.91,cos(32.*a));
        }
        color+=edge*shine;
        float alpha=max(.92*(1.-smoothstep(radius-.52,radius+.75,r)),min(1.,shine));
        gl_FragColor=vec4(color,alpha*fade);
        #include <colorspace_fragment>
      }`,
  }));
  floor.rotation.x=-Math.PI/2;
  floor.renderOrder=-3;
  return floor;
}
