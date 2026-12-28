// 마당 소품. 밧줄과 천의 끝점을 공유하고, 빛과 외곽선에도 같은 바람을 적용한다.
import * as T from 'three';
import { box, cyl, limb, merge, part, pillow, WOOD, WOOD_LIGHT } from './models';
import { addOutline, toonMaterial } from './toon';

type Clock = { value: number };
const cream = 0xffedbb, teal = 0x278e94, gold = 0xf5ad3b, red = 0xdf4143, bark = 0x6a3541;

function model(parts: T.BufferGeometry[], width: number) {
  const m = new T.Mesh(merge(parts), toonMaterial(0xffffff, {vertexColors:true}));
  addOutline(m, width);
  return m;
}

function breezeDeform(m: T.Mesh, time: Clock, name: string, vertex: string, span: number) {
  const hull = m.getObjectByName('outline') as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
  // 외곽선 원본은 굵기가 같은 모든 소품이 공유한다.
  const shared = hull.material;
  hull.material = shared.clone();
  hull.material.onBeforeCompile = shared.onBeforeCompile;
  m.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  for (const mat of [m.material as T.Material, hull.material, m.customDepthMaterial]) {
    const before = mat.onBeforeCompile, key = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => key + '-' + name;
    mat.onBeforeCompile = (shader, renderer) => {
      before.call(mat, shader, renderer);
      shader.uniforms.uTime = time;
      shader.uniforms.uSpan = { value: span };
      shader.vertexShader = 'uniform float uTime, uSpan;\n' + shader.vertexShader.replace(
        '#include <project_vertex>', '{\n' + vertex + '\n}\n#include <project_vertex>');
    };
  }
}

/** 가지 끝만 흔든다. 나무의 방향이 달라도 바람은 들판 좌표를 따른다. */
export function swayCrown(m: T.Mesh, time: Clock) {
  if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
  const height = m.geometry.boundingBox!.max.y;
  if (height <= 0 || !m.getObjectByName('outline')) return;
  breezeDeform(m,time,'crown',`
    float height = clamp(position.y/uSpan,0.,1.);
    mat3 basis = mat3(modelMatrix);
    float phase = 0.;
    #ifdef USE_INSTANCING
      basis *= mat3(instanceMatrix);
      phase = dot(instanceMatrix[3].xz,vec2(.41,.15));
    #endif
    vec3 wind = normalize(vec3(1.,0.,.4)*basis);
    float along = dot(position,wind) + phase;
    float wave = 2.3*uTime - along*.72 - height*1.24;
    float gust = .014*sin(wave)+.007*sin(1.62*wave+position.z);
    transformed += wind * uSpan * height * height * gust;
  `,height);
}

function post(x: number, height: number, r: number) {
  return [
    part(cyl(r*.84,r,height,8), WOOD, { x, y:height/2 }),
    part(cyl(r*1.06,r*1.06,.055,8), gold, { x, y:height-.08 }),
    part(cyl(r*.75,r, .066,8), WOOD_LIGHT, { x, y:height-.03 }),
    part(cyl(r*1.07,r*1.13,.18,8), bark, { x, y:.09 }),
  ];
}

/** 걸어 둔 옷과 수건은 위쪽 두 집게에서 멀수록 휘날린다. */
export function washday(len: number, time: Clock) {
  const half = len/2, line = (x: number) => 1.8 + .19*(x/half)**2;
  const parts = [limb(Array.from({length:17}, (_,i) => {
    const x = half*(i/8-1);
    return [x,line(x),0];
  }), () => .019, 0xfbd28d, 24, 6)];
  for (const s of [-1,1]) {
    const x = s*half;
    parts.push(...post(x,2.1,.082), part(box(.09,.085,.7), WOOD, {x,y:1.96}));
    for (const y of [1.9,1.944,1.988]) parts.push(part(cyl(.107,.107,.04,9),cream,{x,y}));
  }
  function pin(x: number) {
    parts.push(part(box(.056,.149,.076),0xe79a50,{x,y:line(x)+.023,rz:.12*Math.sin(x*7)}),
      part(box(.062,.03,.082),bark,{x,y:line(x)+.018}));
  }
  // 같은 접힘 곡면 위에 밑단, 허리띠, 무늬를 놓는다.
  function patch(x: number, top: number, w: number, h: number, color: number, thickness=.032) {
    const g = new T.BoxGeometry(w,h,thickness,Math.ceil(w*13),Math.ceil(h*10),1);
    const p = g.getAttribute('position');
    for (let j=0;j<p.count;j++) {
      const u=x+p.getX(j), d=top+h*.5-p.getY(j);
      const crease=Math.sin(u*20+d*1.4);
      p.setXYZ(j,u,line(u)-d+.009*crease*d,p.getZ(j)+d*(.043*crease+.027*Math.sin(u*9)));
    }
    const cloth = part(g,color);
    const coords = cloth.getAttribute('position'), colors = cloth.getAttribute('color');
    for (let i=0; i<coords.count; i++) {
      const x = coords.getX(i), d = line(x)-coords.getY(i);
      const shade = 1 - (.12+.16*Math.sin(20*x+1.4*d)) * T.MathUtils.smoothstep(d,0,.5);
      colors.setXYZ(i,colors.getX(i)*shade,colors.getY(i)*shade,colors.getZ(i)*(.5+shade*.5));
    }
    parts.push(cloth);
  }
  // 줄무늬 목욕 수건
  const towel = -.343*len;
  pin(towel-.28); pin(towel+.28);
  patch(towel,0,.72,1.06,teal);
  for (const y of [.07,.83,.947]) patch(towel,y,.72,.05,cream,.042);
  patch(towel,.895,.72,.033,gold,.046);
  // 검사 잠옷의 반바지와 흰 허리끈
  const pants = -.118*len;
  patch(pants,0,.69,.36,red);
  patch(pants,.024,.69,.082,cream,.05);
  for (const s of [-1,1]) {
    pin(pants+s*.25);
    patch(pants+s*.18,.32,.33,.24,red);
    patch(pants+s*.18,.504,.33,.035,0x9a253e,.044);
    patch(pants+s*.036,.084,.027,.14,cream,.068);
  }
  // 하얀 민소매와 초승달 자수
  const shirt = .102*len;
  for (const s of [-1,1]) {
    pin(shirt+s*.213);
    patch(shirt+s*.213,0,.129,.24,0xfffbeb);
    patch(shirt+s*.213,.065,.129,.03,gold,.047);
  }
  patch(shirt,.19,.71,.71,0xfffbeb);
  patch(shirt,.83,.71,.036,0xffc96c,.045);
  const moon = new T.Shape();
  moon.absarc(0,0,.143,Math.PI*.48,Math.PI*1.97);
  moon.quadraticCurveTo(-.066,.006,0,.143);
  for (const s of [-1,1]) {
    const g = new T.ShapeGeometry(moon,12), p = g.getAttribute('position');
    for (let i=0;i<p.count;i++) {
      const x=shirt+s*p.getX(i), d=.483-p.getY(i);
      p.setXYZ(i,x,line(x)-d,s*.047+d*(.043*Math.sin(x*20+d*1.4)+.027*Math.sin(x*9)));
    }
    parts.push(part(g,0xf6a327));
  }
  for (const s of [-1,1]) {
    const foot=.326*len+s*.196;
    pin(foot);
    patch(foot,0,.212,.515,0xffbe39);
    patch(foot,.044,.212,.079,cream,.052);
    patch(foot-.068,.414,.348,.168,0xffbe39);
    patch(foot-.196,.414,.096,.168,red,.045);
  }
  const m = model(parts,.011);
  m.name = 'laundry';
  breezeDeform(m,time,'laundry',`
    float x = position.x;
    float d = max(0.,1.80+.19*x*x/(uSpan*uSpan)-position.y-.055);
    float gust = .19 + .14*sin(uTime*2.3-x*1.13-d*1.3) + .051*sin(4.*uTime+4.*x-d*3.);
    float arc = gust*smoothstep(0.,.54,d);
    float curl = sin(4.1*uTime-3.*x-4.*d)*smoothstep(.12,.8,d);
    if (abs(x) < uSpan-.13) {
      transformed.z += d*sin(arc)+.054*curl;
      transformed.y += d*(1.-cos(arc))+.016*curl;
      transformed.x += d*(.106*sin(uTime*2.3-x*1.13-d)+.023*curl);
    }
  `, half);
  return m;
}

export function gardenSling(time: Clock) {
  const half = 1.7, top = 1.69;
  const parts: T.BufferGeometry[] = [];
  const curve = (u:number,v:number): [number,number,number] =>
    [1.194*u,.72+.561*u*u+.097*v*v,v*(.55-.148*u*u)];
  for (const s of [-1,1]) {
    const x=s*half;
    parts.push(...post(x,2,.115));
    for (const k of [-1,0,1]) {
      parts.push(part(cyl(.136,.136,.04,9),cream,{x,y:top+.047*k}));
      parts.push(limb([[x,top,0],[1.46*s,top-.23,k*.17],curve(s,k)],()=>.021,0xe9b770,7,5));
    }
    parts.push(limb(Array.from({length:15},(_,i)=>curve(i/7-1,s)),()=>.026,0xffc94b,16,6));
    parts.push(limb([curve(s,-1),curve(s,0),curve(s,1)],()=>.032,WOOD_LIGHT,8,5));
  }
  const bands=[teal,cream,gold,cream,0x4cb1bb,cream,gold,cream,teal];
  bands.forEach((color,i)=>{
    const g=new T.BoxGeometry(2,.031,2,18,1,1), p=g.getAttribute('position');
    for(let j=0;j<p.count;j++){
      const [x,y,z]=curve(p.getX(j),(2*i+1+p.getZ(j))/bands.length-1);
      p.setXYZ(j,x,y+p.getY(j),z);
    }
    parts.push(part(g,color));
  });
  parts.push(pillow(0xffdf8d,-.748,1.079,.004,.306,.133,.357,0,-.51));
  const m=model(parts,.012);
  m.name='garden-sling';
  breezeDeform(m,time,'sling',`
    float angle = .097*sin(uTime*2.07)+.026*sin(uTime*3.36);
    float y = position.y-uSpan, z = position.z;
    angle *= 1.-smoothstep(1.28,1.565,abs(position.x));
    transformed.y += y*(cos(angle)-1.)-z*sin(angle);
    transformed.z += z*(cos(angle)-1.)+y*sin(angle);
  `,top);
  return m;
}

export function readingBench() {
  const parts: T.BufferGeometry[] = [];
  for (const d of [-1,1]) {
    const x = d*.716;
    parts.push(part(box(.103,1,.094),WOOD,{x,y:.5,z:.21}),
      part(box(.108,.48,.112),WOOD,{x,y:.24,z:-.175}),
      part(box(.115,.11,.493),bark,{x,y:.41}));
    for (const y of [.693,.906]) {
      if (d === 1) parts.push(part(box(1.8,.183,.083),y>.8?0xc97a43:0xba6337,{y,z:.142,rx:.09}));
      parts.push(part(cyl(.024,.024,.038,8),gold,{x,y,z:.093,rx:Math.PI/2}));
    }
    parts.push(part(box(1.82,.073,.231),0xe5a252,{y:.494,z:d*.122}));
  }
  // 읽다 덮은 양장본과 찻잔
  const book={x:-.536,z:-.043,ry:.19};
  parts.push(part(box(.354,.072,.248),cream,{...book,y:.58}),
    part(box(.369,.025,.265),teal,{...book,y:.543}),part(box(.369,.025,.265),teal,{...book,y:.622}),
    part(box(.041,.022,.184),red,{x:-.495,y:.568,z:-.19}),
    part(cyl(.106,.086,.175,12),cream,{x:-.14,y:.62,z:-.035}),
    part(cyl(.091,.092,.009,12),0x65342a,{x:-.14,y:.709,z:-.035}),
    part(new T.TorusGeometry(.057,.017,5,12),cream,{x:-.022,y:.636,z:-.035}),
    pillow(0xef6544,.496,.634,-.027,.315,.089,.194));
  const m=model(parts,.013);
  m.name='reading-bench';
  return m;
}
