// 툰 모델과 관절을 셰이더로 움직이는 신수가 같은 잉크와 펜촉을 쓴다.
export const INK_NOISE = /* glsl */ `
float inkHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float inkNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(inkHash(i), inkHash(i + vec3(1,0,0)), f.x), mix(inkHash(i + vec3(0,1,0)), inkHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(inkHash(i + vec3(0,0,1)), inkHash(i + vec3(1,0,1)), f.x), mix(inkHash(i + vec3(0,1,1)), inkHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;

// 펜의 시작과 끝을 가늘게 뺀 한 방향 선. 화면 한 점보다 촘촘해지면 사라진다.
export const PEN = /* glsl */ `
float nib(vec2 p, float weight) {
  float phase = p.x;
  float aa = max(.02,fwidth(phase));
  float run = fract(p.y * .19 + fract(floor(phase) * .618) * 2.7);
  float width = weight * smoothstep(.0,.35,run) * (1. - smoothstep(.45,1.,run));
  return (1. - smoothstep(width-aa*.5, width+aa*.5, abs(fract(phase)-.5)))
    * min(1.,width/aa*2.) * (1. - smoothstep(.22,.52,aa));
}
`;

// 캐릭터는 스키닝 전, 배경은 인스턴스 변환 전의 모델 좌표에 그린다.
// 화면에서 한 픽셀보다 가늘어지는 획은 부드럽게 지워 멀리서의 깜빡임을 막는다.
export const BRUSH = /* glsl */ `
varying vec3 vRest;
float fillShape(float d) {
  float w = max(.0001, .65*fwidth(d));
  return 1. - smoothstep(-w, w, d);
}
float penSlash(vec2 p, vec2 a, vec2 b, float radius) {
  vec2 v = b-a;
  float t = clamp(dot(p-a,v)/dot(v,v),0.,1.);
  return fillShape(length(p-a-t*v) - radius*(1.-t*t));
}
float twinkle(vec2 p, float size) {
  vec2 a = abs(p) / size;
  return fillShape((a.x+a.y*.78+2.7*a.x*a.y)-1.);
}
float thread(float along, float across, float pitch) {
  vec2 s = vec2(fract((along+across*.52)/pitch)-.5, across/pitch);
  float mark = length(vec2(s.x*.39,s.y));
  float width = max(.01, fwidth(across)/pitch);
  return (1. - smoothstep(.107-width,.107+width,mark)) * (1.-smoothstep(.35,1.,width));
}
`;

export const COSTUME = /* glsl */ `
#ifdef INK_CLOTH
  vec2 fabric = vRest.xy;
  float offset = vRest.x+.29*vRest.z;
  float scaleAA = 1.-smoothstep(.008,.033,length(fwidth(vRest)));
  float hem = .599 + .021*sin(offset*12.+1.6) + .012*sin(vRest.z*10.);
  float crease = penSlash(fabric,vec2(-.355,.718),vec2(-.09,.663),.02)
               + penSlash(fabric,vec2(-.32,.731),vec2(-.16,.713),.008)
               + penSlash(fabric,vec2(.334,.77),vec2(.098,.676),.017)
               + penSlash(fabric,vec2(.33,.807),vec2(.207,.762),.006);
  float stitch = thread(atan(vRest.x,vRest.z)*.38,vRest.y-hem,.057);
  float weave = .5+.5*sin(116.*offset+26.*vRest.y);
  outgoingLight *= 1. - scaleAA * (.39*min(1.,crease)+.31*stitch+.041*weave);
  // 잠옷 등의 수놓은 초승달과 별. 모자에 달린 장식과 같은 모양.
  #ifdef INK_PAJAMAS
    vec2 p = fabric - vec2(.0,.882);
    float d = max(length(p)-.132,.121-length(p-vec2(-.061,.059)));
    float facing = smoothstep(.07,.18,-vRest.z) * (1.-smoothstep(.035,.11,length(fwidth(vRest))));
    float star = twinkle(p-vec2(-.072,.054),.045)+twinkle(p-vec2(-.139,.116),.023);
    vec3 gold = vec3(1.,.56,.095)*(1.-.41*shade);
    outgoingLight = mix(outgoingLight, vec3(.122,.071,.105),facing*fillShape(d-.013));
    outgoingLight = mix(outgoingLight,gold,facing*fillShape(d));
    outgoingLight = mix(outgoingLight,vec3(.035,.21,.28),facing*min(1.,star));
  #endif
#endif
#ifdef INK_SHORTS
  float seam = abs(vRest.x)-.34+.13*(vRest.y-.36);
  float band = smoothstep(.21,.26,vRest.y)*(1.-smoothstep(.45,.5,vRest.y));
  float faded = 1.-smoothstep(.009,.029,length(fwidth(vRest)));
  outgoingLight *= 1. - .44*band*fillShape(abs(seam)-.007)*faded;
  outgoingLight += vec3(.58,.43,.28)*thread(vRest.y,seam+.023,.052)*band*faded;
#endif
#ifdef INK_SKIN
  float bounce = (1.-ndv)*(.35+.65*shade);
  outgoingLight += detail * bounce * vec3(.095,.032,.018);
  outgoingLight *= 1. - detail*.075*smoothstep(.9,1.21,vRest.y)*(1.-smoothstep(1.21,1.28,vRest.y));
#endif
#ifdef INK_HIDE
  // 피부는 넓은 색면을 유지하고 빛을 받는 모서리와 턱 아래의 색온도를 갈라 준다.
  float plane = dot(normal,viewMatrix[1].xyz);
  outgoingLight *= mix(vec3(1.),vec3(.81,.72,.86),detail*(1.-smoothstep(-.51,-.44,plane)));
  outgoingLight += diffuseColor.rgb * detail * vec3(.22,.165,.067)*smoothstep(.42,.49,plane);
  outgoingLight += vec3(.096,.04,.013)*detail*fillShape(abs(ndv-.32)-.044)*max(0.,nl);
#endif
#ifdef INK_BONE
  outgoingLight *= mix(vec3(1.),vec3(.92,.76,.56),detail*shade);
  outgoingLight += vec3(.12,.1,.059)*detail*smoothstep(.74,.79,nl);
#endif
#ifdef INK_WING
  float membrane = abs(vRest.x) - .53*vRest.y;
  float fold = abs(fract(membrane*4.1)-.5);
  outgoingLight += vec3(.13,.019,.038)*detail*(.34+.66*shade)*fillShape(fold-.33);
  outgoingLight *= 1.-.36*detail*fillShape(fold-.04);
#endif
#ifdef INK_FUR
  // 짧은 털을 같은 방향으로 뭉쳐 그린다. 갈기와 볼의 음영 경계를 결을 따라 끊는다.
  vec2 comb = vec2(q.x + .46*q.y, q.y - .46*q.x);
  float tufts = nib(comb*22.,.145);
  float tips = nib((comb+vec2(.069,.03))*22.,.115);
  outgoingLight *= 1.-.37*tufts*(.34+.66*shade)*detail;
  outgoingLight += vec3(.148,.161,.18)*tips*detail*smoothstep(-.34,.34,nl);
#endif
#ifdef INK_LOCKS
  vec3 hair = vRest*vec3(1.,1.,1.15);
  float comb = hair.x + hair.z*.55 + .06*sin(hair.y*7.+hair.x*2.);
  float groove = abs(fract(comb*8.+.4*stroke)-.5);
  float shine = dot(normal,normalize(eye+sunDir))+.055*sin(comb*76.);
  float locks = 1.-smoothstep(.006,.025,fwidth(comb));
  outgoingLight *= 1. - .38*locks*fillShape(groove-.042)*smoothstep(.35,.61,stroke);
  #ifdef INK_HERO
    // 머리 덩어리를 가로지르는 반사광. 결마다 끝을 끊어 머리가 돌아가도 형태가 유지된다.
    float crown = dot(normal,normalize(vec3(.28,.87,.39)))+.09*(stroke-.5);
    float ribbon = fillShape(abs(crown-.74)-.064+.035*sin(56.*comb));
    outgoingLight += vec3(.124,.069,.036)*ribbon*detail*(.45+.55*locks);
  #endif
  outgoingLight += vec3(.094,.056,.028)*locks*smoothstep(.92,.95,shine)*(1.-smoothstep(.967,1.,shine));
#endif
`;

export const NIGHTCAP = /* glsl */ `
#if defined(INK_COTTAGE) || defined(INK_HOME)
  vec3 p = vRest;
  vec3 dye = diffuseColor.rgb;
  float distanceFade = 1.-smoothstep(.065,.185,length(fwidth(p)));
  #ifdef INK_COTTAGE
  float cap = step(dye.r+.07,dye.g)*step(4.,p.y);
  float cuff = step(.72,dye.g)*step(3.91,p.y)*step(p.y,5.3);
  float turn = atan(-p.z,p.x+.25);
  float hem = p.y-4.414-.34*cos(turn)+.14*sin(turn);
  float cotton = thread(turn*3.28,hem,.235);
  float filigree = fillShape(abs(p.y-5.29)-.024)+fillShape(abs(p.y-5.69)-.019);
  float stars = twinkle(p.zy-vec2(1.18,6.54),.224)
    + twinkle(p.zy-vec2(.89,6.86),.086)
    + twinkle(p.zy-vec2(-1.25,6.17),.157)
    + twinkle(p.zy-vec2(-.88,7.22),.111)
    + twinkle(p.zy-vec2(.52,6.03),.09);
  float overlap = penSlash(p.zy,vec2(1.99,5.1),vec2(1.29,5.97),.084)
    + penSlash(p.zy,vec2(1.89,5.1),vec2(1.21,5.71),.034);
  outgoingLight *= 1. - distanceFade*(.54*cuff*cotton+.42*cap*min(1.,overlap));
  outgoingLight += cap*distanceFade*vec3(.19,.26,.16)*min(1.,filigree);
  outgoingLight = mix(outgoingLight,vec3(1.,.7,.18)*(.98-.36*shade),cap*distanceFade*min(1.,stars));
  #endif
  // 셔터에만 얇은 판재 경계를 넣고 회벽과 얼굴은 단색으로 남긴다.
  float shutter = step(2.85,p.x)*step(.85,abs(p.z))*step(2.51,p.y)*step(p.y,3.77)*step(.48,dye.r)*step(dye.g,.43);
  outgoingLight *= 1.-.095*shutter*distanceFade*fillShape(abs(fract(p.y*4.)-.5)-.045);
#endif
`;

export const GROVE = /* glsl */ `
#ifdef INK_CANOPY
  // 표면에 붙은 잎 무늬 대신 밝은 면과 그늘진 면을 분리한다.
  float foliage = smoothstep(.014,.072,diffuseColor.g-diffuseColor.r);
  float crownTop = smoothstep(.1,.53,vInkN.y);
  float under = 1. - smoothstep(-.42,.08,vInkN.y);
  outgoingLight *= mix(vec3(1.),vec3(.56,.69,.84),under*foliage);
  outgoingLight += diffuseColor.rgb * foliage * crownTop * vec3(.14,.18,.064);
  // 잎이 겹치는 자리의 그림자를 두 단계로 묶고 가장자리에 햇빛 조각을 남긴다.
  float clump = inkNoise(vRest*vec3(5.,7.8,5.));
  float fleck = inkNoise(vRest*vec3(12.,22.,12.));
  float spots = .58*clump+.42*fleck;
  float local = detail*foliage*(1.-smoothstep(.026,.108,length(fwidth(vRest))));
  vec2 unit = (vRest.xy+vRest.z*vec2(.53,-.32))*vec2(3.8,5.5);
  unit.x += floor(unit.y)*.63;
  float seed = inkHash(vec3(floor(unit),2.));
  vec2 pair = fract(unit)-.5;
  pair.y += .25*(seed-.5) - .51*abs(pair.x);
  float bud = fillShape(length((pair-vec2(.133,-.044))*vec2(1.,1.36))-.108);
  bud += fillShape(length((pair-vec2(-.09,-.064))*vec2(1.,1.42))-.081);
  float gap = smoothstep(.63,.668,spots);
  outgoingLight += (.33*diffuseColor.rgb+vec3(.005,.039,.009))*shade*foliage;
  outgoingLight *= 1.-local*.19*(1.-smoothstep(.369,.42,spots));
  outgoingLight += local*(vec3(.026,.045,.008)*gap + vec3(.132,.157,.024)*bud*smoothstep(.56,.76,seed));
  outgoingLight += diffuseColor.rgb * vec3(.36,.28,.18)*shade*(1.-foliage);
  vec2 grainUV = vec2(vRest.x+.77*vRest.z,vRest.y);
  float grain = grainUV.x*4.7+.21*sin(grainUV.y*3.8+grainUV.x*3.)+.46*stroke;
  float groove = fillShape(abs(fract(grain)-.5)-.053)*smoothstep(.31,.62,stroke);
  float bark = (1.-foliage)*(1.-smoothstep(.11,.27,diffuseColor.b));
  outgoingLight *= 1.-.39*groove*detail*bark*(1.-smoothstep(1.75,2.35,vRest.y));
#elif defined(INK_FOLIAGE)
  // 긴 나뭇결과 밝은 접힌 잎. 주황색 단풍도 높이로 줄기와 구분한다.
  float foliage = max(smoothstep(.015,.081,diffuseColor.g-diffuseColor.r),
    step(1.91,vRest.y)*smoothstep(.28,.55,diffuseColor.r));
  vec2 sheet = vec2(vRest.x+.78*vRest.z,vRest.y-.23*vRest.z);
  float sampleFade = 1.-smoothstep(.036,.13,length(fwidth(sheet)));
  vec3 an = abs(vInkN);
  vec2 plane = an.y>max(an.x,an.z) ? vRest.xz : an.x>an.z ? vRest.zy : vRest.xy;
  vec2 row = plane*vec2(2.7,4.3)+vec2(.36,.45)*stroke;
  row.x += floor(row.y)*.411;
  float variation = inkHash(vec3(floor(row),.32));
  vec2 sprig = fract(row)-.5;
  sprig.x -= (variation-.5)*.27;
  sprig.y -= (variation-.5)*.34;
  sprig.y += sprig.x*(variation>.735 ? .62 : -.48);
  float blade = abs(sprig.x)*.63 + abs(sprig.y)*1.35 + dot(sprig,sprig)*.66;
  float leaf = fillShape(blade-.29)*smoothstep(.49,.67,variation);
  float ridge = fillShape(blade-.36)*smoothstep(.49,.67,variation);
  float bark = sheet.x*4.5 + .21*sin(sheet.y*4.+sheet.x*3.) + .6*stroke;
  float groove = fillShape(abs(fract(bark)-.5)-.057)*smoothstep(.33,.66,stroke);
  float crack = penSlash(sheet,vec2(-.12,.02),vec2(-.017,1.25),.057)
    + penSlash(sheet,vec2(.23,.64),vec2(.08,1.53),.043);
  float grain = mix(groove+.74*crack,ridge*(1.-leaf),foliage);
  outgoingLight *= 1. - .55*min(1.,grain)*sampleFade;
  outgoingLight *= 1. - .16*shade*foliage;
  outgoingLight += vec3(.122,.129,.041)*leaf*foliage*sampleFade*(1.-.85*shade);
  outgoingLight += vec3(.066,.061,.009)*foliage*rim;
#endif
#ifdef INK_STONE
  vec2 face = vec2(vRest.x-.7*vRest.z,vRest.y+.22*vRest.z);
  vec2 fault = fract(face*1.16+.13)-.5;
  float split = penSlash(fault,vec2(.14,.49),vec2(-.03,.078),.023)
    + penSlash(fault,vec2(-.025,.09),vec2(.047,-.048),.018)
    + penSlash(fault,vec2(.044,-.04),vec2(-.17,-.302),.013)
    + penSlash(fault,vec2(.012,.17),vec2(-.21,.058),.011);
  float slate = fract(face.y*5.+face.x*.72+.33*stroke);
  float fade = 1.-smoothstep(.014,.091,length(fwidth(face)));
  outgoingLight *= 1. - fade*(.64*min(1.,split)+.28*fillShape(slate-.062));
  outgoingLight += vec3(.085,.069,.057)*fade*fillShape(.91-slate);
#endif
`;

export const ARMOUR = /* glsl */ `
#ifdef INK_METAL
  float reflection = dot(normal,normalize(eye+sunDir));
  float shine = smoothstep(.84,.872,reflection+.08*(stroke-.5));
  float strip = dot(reflect(-eye,normal),vec3(.33,.94,0.));
  // 금속에 걸린 하늘과 지면의 경계는 천보다 단단하고 좁게 남긴다.
  float horizon = dot(reflect(-eye,normal),viewMatrix[1].xyz);
  outgoingLight += vec3(.075,.117,.17)*detail*smoothstep(.02,.1,horizon);
  outgoingLight += vec3(.39,.29,.16)*detail*fillShape(abs(horizon-.04)-.036);
  #ifdef INK_PLATE
    outgoingLight += vec3(.15,.19,.235)*detail*fillShape(abs(horizon-.42)-.079);
    outgoingLight *= 1.-.26*detail*(1.-smoothstep(-.37,-.33,horizon));
  #endif
  float nick = nib(mat2(.7,-.71,.71,.7)*q*23.,.116)*smoothstep(.53,.72,stroke);
  outgoingLight *= 1.-detail*(.26*(1.-smoothstep(-.28,-.14,strip))+.39*nick);
  outgoingLight += detail*(vec3(.47,.405,.27)*shine + vec3(.33,.35,.38)*fillShape(abs(strip-.16)-.067));
#endif
#ifdef INK_HORN
  #ifndef INK_ROYAL
    // 송곳니와 뿔은 천보다 좁고 매끈한 반사광을 받는다.
    float polish = dot(normal,normalize(eye+sunDir));
    outgoingLight += detail * vec3(.21,.15,.095)*smoothstep(.9,.94,polish);
    outgoingLight += detail * vec3(.065,.082,.114)*fillShape(abs(ndv-.46)-.054);
  #endif
  float ridge = fract((vRest.y+.34*abs(vRest.x))*11.+.41*stroke);
  float fine = 1.-smoothstep(.012,.047,length(fwidth(vRest)));
  outgoingLight *= 1.-.4*fine*fillShape(ridge-.14);
  outgoingLight += vec3(.14,.108,.06)*fine*fillShape(.89-ridge);
  #ifdef INK_ROYAL
    float band = abs(vRest.y-.21*abs(vRest.x)-2.09);
    outgoingLight = mix(outgoingLight,vec3(.17,.071,.036),fillShape(band-.058));
    outgoingLight = mix(outgoingLight,vec3(1.,.53,.06)*(.65+.35*nl),fillShape(band-.041));
  #endif
#endif
`;

export const MASONRY = /* glsl */ `
#ifdef INK_KEEP
  vec3 an = abs(vInkN);
  vec2 plane = an.x>an.z ? vRest.zy : vRest.xy;
  #ifdef INK_WONDER
    plane *= .32;
  #endif
  vec2 course = plane/vec2(6.,2.93);
  course.x += floor(course.y)*.5;
  float tint = inkHash(vec3(floor(course),.25));
  vec2 block = abs(fract(course)-.5);
  float mortar = fillShape(.46-max(block.x,block.y));
  float fade = 1.-smoothstep(.15,.61,length(fwidth(course)));
  float face = (1.-smoothstep(.22,.79,an.y))*fade;
  // 금속 장식, 창, 깃천에는 돌 줄눈을 그리지 않는다.
  float chroma = max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b))-min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b));
  face *= 1.-smoothstep(.27,.43,chroma);
  outgoingLight *= 1.+face*((tint-.5)*.235-.29*mortar);
  float bevel = fillShape(abs(fract(course.y)-.89)-.037);
  outgoingLight += vec3(.056,.043,.04)*face*bevel;
  #ifdef INK_INFERNAL
    float heat = 1.-smoothstep(0.,43.,vRest.y);
    outgoingLight += vec3(.19,.023,.012)*heat*heat*(.62+.38*nl);
    outgoingLight += vec3(.077,.042,.104)*(1.-smoothstep(.13,.39,ndv));
  #endif
#endif
#ifdef INK_GATE_RELIEF
  // 성벽 위로 튀어나온 한 덩이 돌. 넓은 면에만 돌결과 끊어지는 정 자국을 넣는다.
  vec2 slab = vec2(abs(vRest.x), vRest.y);
  float nearStone = (1.-smoothstep(.056,.22,length(fwidth(slab)))) * step(diffuseColor.r,diffuseColor.b);
  vec2 grain = mat2(.91,-.415,.415,.91)*slab;
  float veins = inkNoise(vec3(grain*vec2(.73,3.6),vRest.z*.5));
  float nick = penSlash(slab,vec2(4.8,30.),vec2(4.34,28.38),.105)
    + penSlash(slab,vec2(4.36,28.42),vec2(4.7,28.07),.08)
    + penSlash(slab,vec2(4.7,28.1),vec2(4.28,27.36),.065)
    + penSlash(slab,vec2(5.03,28.91),vec2(4.98,28.53),.04)
    + penSlash(slab,vec2(12.08,18.27),vec2(10.32,18.63),.096);
  float cut = nib(mat2(.86,.51,-.51,.86)*slab*3.1,.105);
  outgoingLight *= 1.+nearStone*(.12*(veins-.5)-.26*cut*smoothstep(.46,.71,veins)-.54*min(1.,nick));
  outgoingLight += vec3(.055,.035,.044)*nearStone*smoothstep(.77,.84,veins);
#endif
#ifdef INK_FOSSIL
  float age = inkNoise(vRest*.18);
  outgoingLight *= 1.-.37*smoothstep(.63,.703,age);
#endif
#ifdef INK_DRAGON
  vec2 tiles = vec2(vRest.x+vRest.z*.56,vRest.y)*vec2(.056,.079);
  tiles.x += .5*floor(tiles.y);
  float scale = length(vec2(fract(tiles.x)-.5,fract(tiles.y)*.61));
  outgoingLight *= 1.-.33*fillShape(abs(scale-.53)-.052);
#endif
#ifdef INK_WYRM
  // 붉은 살갗에만 비늘을 긋는다. 다 채우지 않고 어두운 쪽과 드문드문한 자리에만 두면 손으로 그린 것처럼 보인다.
  vec3 wa = abs(vInkN);
  vec2 wt = (wa.x > max(wa.y*1.1,wa.z*1.3) ? vec2(vRest.z,vRest.y) : wa.y > wa.z ? vec2(vRest.x,vRest.z) : vec2(vRest.x,vRest.y))*vec2(5.6,7.6);
  float wrow = floor(wt.y);
  vec2 wq = vec2(fract(wt.x+.5*mod(wrow,2.))-.5,fract(wt.y));
  float arc = abs(length(wq*vec2(1.,.86)-vec2(0.,.62))-.56)-.045;
  float some = smoothstep(.42,.62,inkNoise(vRest*2.3)+.38*shade);
  float near = 1.-smoothstep(.02,.075,length(fwidth(vRest)));
  float red = smoothstep(.12,.3,diffuseColor.r)*(1.-smoothstep(.2,.5,diffuseColor.g));
  outgoingLight *= 1.-.5*fillShape(arc)*step(wq.y,.62)*some*near*red;
#endif
#ifdef INK_WEB
  // 날개막의 가는 핏줄
  float vein = abs(inkNoise(vRest*vec3(3.1,1.2,3.1))-.5);
  outgoingLight *= 1.-.22*(1.-smoothstep(.012,.03,vein))*(1.-smoothstep(.02,.08,length(fwidth(vRest))));
#endif
#ifdef INK_GREAT_TREE
  vec3 trunk = vRest * vec3(.101,.014,.101);
  trunk.xz += .19*sin(trunk.y*3. + trunk.zx);
  float barkGrain = inkNoise(trunk);
  float closeGrain = 1.-smoothstep(1.6,5.2,length(fwidth(vRest)));
  outgoingLight *= 1. - .31*smoothstep(.62,.72,barkGrain)*closeGrain;
  outgoingLight += diffuseColor.rgb * vec3(.26,.17,.06)*smoothstep(.61,.7,1.-barkGrain);
  {
  // 껍질: 굵은 골과 잔골을 새기고 해 쪽 모서리를 밝힌다. 위를 보는 면과 밑동에는 이끼가 낀다
  float px = length(fwidth(vRest)), barkNear = 1. - smoothstep(.5, 2.4, px), barkMid = 1. - smoothstep(1.6, 5.5, px), wood = smoothstep(.0, .05, diffuseColor.r - diffuseColor.g);
  vec3 bp = vRest * vec3(.27, .05, .27); bp.xz += .35 * sin(bp.y * 2.3 + bp.zx * 1.7);
  float ridge = abs(inkNoise(bp) - .5), lip = abs(inkNoise(bp + vec3(.07, .03, .07)) - .5);
  vec3 tp = vRest * vec3(.95, .17, .95); tp.xz += .4 * sin(tp.y * 2.1 + tp.zx);
  float crack = abs(inkNoise(tp) - .5);
  outgoingLight *= 1. - .56 * (1. - smoothstep(.035, .06, ridge)) * barkMid * wood;
  outgoingLight += diffuseColor.rgb * .55 * smoothstep(.035, .06, ridge) * (1. - smoothstep(.06, .10, lip)) * barkMid * wood * (1. - .7 * shade);
  outgoingLight *= 1. - .34 * (1. - smoothstep(.03, .06, crack)) * barkNear * wood;
  float mossy = smoothstep(.0, .55, vInkN.y) * .25 + .17 * (1. - smoothstep(5., 90., vRest.y)) + .30 * (inkNoise(vRest * vec3(.06, .045, .06)) - .5) * 2. + .10 * (inkNoise(vRest * .5) - .5);
  float mossOn = smoothstep(.24, .27, mossy) * wood;
  vec3 mossC = mix(vec3(.045, .105, .020), vec3(.105, .185, .026), smoothstep(.52, .56, inkNoise(vRest * .34) * .6 + .4 * inkNoise(vRest * 1.1)));
  outgoingLight = mix(outgoingLight, mossC * mix(vec3(1.5, 1.4, 1.1), vec3(.42, .55, .72), shade) * 1.35, mossOn * .92);
  outgoingLight *= 1. - .35 * smoothstep(.20, .24, mossy) * (1. - smoothstep(.24, .27, mossy)) * wood * barkMid;
  }
#endif
#ifdef INK_CROWN
  float dapples = inkNoise(vRest*vec3(.075,.13,.075));
  float crownDetail = 1.-smoothstep(2.,9.,length(fwidth(vRest)));
  outgoingLight *= 1.-.22*smoothstep(.63,.72,dapples)*crownDetail;
  outgoingLight += diffuseColor.rgb*vec3(.28,.24,.09)*smoothstep(.64,.75,1.-dapples)*crownDetail;
  {
  // 겹겹이 포갠 잎: 가장 정면인 축으로 눕혀 보고, 위에 놓인 잎이 아래 잎에 그늘을 드리운다
  vec3 face = abs(vInkN); vec2 lq = (face.y > face.x && face.y > face.z ? vRest.xz : face.x > face.z ? vRest.zy : vRest.xy) / 5.2;
  float lw = length(fwidth(vRest)) / 5.2, leafy = (1. - smoothstep(.14, .5, lw)) * smoothstep(.0, .05, max(diffuseColor.g - diffuseColor.b, diffuseColor.r - diffuseColor.b));
  if (leafy > 0.) {
    vec2 cell = floor(lq); float best = -1., dBest = 1., rib = 1., own = 0., under = 0.;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
      vec2 g = cell + vec2(float(x), float(y)); float h = inkHash(vec3(g, 3.)), k = inkHash(vec3(g, 11.)), a = (h - .5) * 2.6;
      vec2 o = lq - g - .5 - (vec2(h, k) - .5) * .7; o = mat2(vec2(cos(a), -sin(a)), vec2(sin(a), cos(a))) * o; o.y += .12;
      float d = length(vec2(abs(o.x) + .34, o.y * .74)) - .66, z = inkHash(vec3(g, 29.));
      if (d < 0. && z > best) { best = z; dBest = d; rib = abs(o.x); own = k; }
      under = max(under, (1. - smoothstep(0., .16, d)) * z);
    }
    float fine = 1. - smoothstep(.05, .2, lw);
    float tone = best < 0. ? .52 : mix(.80, 1.24, floor(own * 3.) / 2.) * (1. - .32 * smoothstep(-.075, -.03, dBest)) * (1. - .2 * (1. - smoothstep(.014, .034, rib)) * fine);
    if (best >= 0. && under > best + .02) tone *= .84;
    outgoingLight *= mix(1., tone, leafy);
    outgoingLight += diffuseColor.rgb * vec3(.30, .26, .05) * leafy * step(.72, own) * step(0., best) * (1. - shade);
  }
  }
#endif
`;
