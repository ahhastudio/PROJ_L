import { TRIO_STRIKES } from '../spectacle';

// 대열을 따라 시선이 정면으로 돈다. 주인공은 뒤에서 무기를 겨눈 채 기다리고, 두 동료가 차례로 기본 공격을 한 방씩 쏘고 비켜난다.
// 마지막 번쩍임이 찢어지면 그 자세 그대로 벤다(발사 장면).
export const TRIO_SHADER = /* glsl */ `
/** 먹선을 두른 색면: d는 가장자리까지의 거리(안쪽이 음수) */
vec3 shotLay(vec3 c, float d, float line, vec3 rim, vec3 body, vec3 core, float mid, float px) {
  c = mix(c,nib,1.-smoothstep(line-px,line+px,d));
  c = mix(c,rim,1.-smoothstep(-px,px,d));
  c = mix(c,body,1.-smoothstep(-px,px,d+mid*.4));
  return mix(c,core,1.-smoothstep(-px,px,d+mid));
}
/** 동료가 쏜 기본 공격 한 방. at: 무기 끝, to: 렌즈를 스치는 자리, k: 날아온 몫, cls: 0 검기 1 화살 2 화염탄 3 빛 */
vec3 trioShot(vec3 c, vec2 p, vec2 at, vec2 to, float k, float cls, vec3 dye, float px) {
  if (k <= 0. || k >= 1.) return c;
  float go = k*k*(1.6-.6*k), big = mix(.05,.62,go);
  vec2 pos = mix(at,to,go), way = normalize(to-at+vec2(.00001)), q = p-pos;
  float along = dot(q,way), across = dot(q,vec2(-way.y,way.x)), t = cutSeconds();
  vec3 pale = mix(dye,paperWhite,.55), deepDye = dye*.62;
  // 지나온 길: 무기 끝에서 렌즈로 갈수록 굵어지는 꼬리
  float run = max(.001,length(pos-at)), s = clamp(1.+along/run,0.,1.);
  float wave = cutNoise(vec2(along*9.-t*30.,across*7.+cls*5.))-.5;
  float tail = abs(across)-big*(cls == 1. ? .1 : cls == 0. ? .3 : .46)*s*(1.+.7*wave);
  tail = max(tail,max(along,-along-run));
  c = shotLay(c,tail,.012,deepDye,dye,pale,big*.2*s,px);
  if (cls < .5) {
    // 검기: 진행 방향으로 볼록한 초승달
    vec2 m = vec2(along,across)/big;
    float d = max(length(m*vec2(1.,.62)+vec2(.55,0.))-1.,.86-length(m*vec2(1.,.66)+vec2(.95,0.)))*big;
    c = shotLay(c,d,.022,dye,pale,paperWhite,.12*big,px);
  } else if (cls < 1.5) {
    // 화살: 미늘 촉과 대, 뒤쪽의 깃
    float x = along/big, y = abs(across)/big;
    float shaft = max(y-.075,max(x-.2,-x-2.6));
    float head = max(y*.88+(x-.75)*.46,-x-.12-y*.55);
    float vane = max(abs(y-.2)-.17,max(x+1.75-y*1.1,-x-2.5+y*1.1));
    c = shotLay(c,vane*big,.018,dye,pale,paperWhite,.1*big,px);
    c = shotLay(c,shaft*big,.018,vec3(.42,.22,.12),vec3(.86,.6,.3),vec3(1.,.87,.6),.05*big,px);
    c = shotLay(c,head*big,.02,dye,pale,paperWhite,.14*big,px);
  } else if (cls < 2.5) {
    // 화염탄: 혀를 날름거리는 불덩이
    float a = atan(across,along), lick = cutNoise(vec2(a*3.+cls,length(q)*6./big-t*22.))-.5;
    float d = length(q)-big*(.72+.34*lick*(1.2-cos(a)));
    c = shotLay(c,d,.024,vec3(.86,.16,.08),vec3(1.,.52,.1),vec3(1.,.95,.62),.34*big,px);
  } else {
    // 빛: 고리를 두른 여덟 갈래 별
    float a = atan(q.y,q.x)+t*3., spike = pow(abs(cos(a*4.)),7.)*.42+pow(abs(cos(a*2.)),16.)*.42;
    c = shotLay(c,abs(length(q)-big*.92)-.035*big,.014,dye,pale,paperWhite,.03*big,px);
    c = shotLay(c,length(q)-big*(.42+spike),.022,dye,pale,paperWhite,.16*big,px);
  }
  return c;
}

vec3 trioCut(vec2 uv, float aspect, float t) {
  vec2 p = (uv - .5) * uRes / min(uRes.x,uRes.y);
  float wide = smoothstep(1.,1.78,aspect);
  float tall = smoothstep(1.,1.94,1./aspect);
  float width = .28+.23*wide-.065*tall;
  float depth = .1+.36*tall;
  float size = .91+.21*wide+.16*tall;
  vec3 beat = vec3(${TRIO_STRIKES.join(',')});
  float first = smoothstep(.09,beat.x,t);
  float next = smoothstep(beat.x+.01,beat.y,t);
  float swapSides = smoothstep(.235,.405,t);
  float lead = smoothstep(beat.y+.01,beat.z,t);
  float finish = smoothstep(beat.z,.946,t);
  // 마지막 차례의 고조: 번쩍일 때까지 얼굴로 점점 빠르게 파고들고 떨림도 함께 커진다
  float build = pow(clamp((t-beat.y-.08)/(.93-beat.y-.08),0.,1.),1.7);
  float beatTick = floor(cutSeconds()*24.);
  vec2 focus = vec2(0.);
  vec2 muzzle[2]; muzzle[0] = vec2(0.); muzzle[1] = vec2(0.);
  float grain = 1./min(uRes.x,uRes.y);
  vec2 eye = vec2(.25*width*(1.-lead),.115+.17*tall);
  vec2 sky = p-eye;
  float r = length(sky);
  float angle = atan(sky.y,sky.x);
  float lane = 153.*(.5+angle/6.2831853);
  float seed = hash(floor(lane));
  float sweep = fract(r*.64 - uCutClock*(2.1+seed*1.9)+seed*18.);
  float dash = (1.-smoothstep(.012,.22,abs(fract(lane)-.5))) * smoothstep(.13,.91,sweep);
  vec3 hot = uBlaze[0], warm = uBlaze[1], deep = uBlaze[2];
  vec3 dye = mix(uCutCol[0],uCutCol[1],smoothstep(.28,.42,t));
  dye = mix(dye,uCutCol[2],smoothstep(.53,.69,t));
  vec3 ink = vec3(.055,.036,.119);
  float dots = 1.-smoothstep(.15,.26,length(fract(turn2(.5)*p*69.)-.5));
  // 발동 장면의 밤과 불꽃은 끝까지 바뀌지 않고, 차례가 온 용사의 색은 집중선과 가장자리에만 번진다.
  vec3 tone = mix(warm,dye,.5);
  vec3 c = cutNight(uv,tone);
  c = mix(c,ink+tone*(.2+.4*seed-.1*dots),.55*smoothstep(.3,1.05,r)*(1.-uHug));
  float swell = .30+.2*first+.1*lead;
  float near = exp2(mix(log2(swell*(1.+.3*wide)),log2(HUG_FLAME/uHugSpan),uHug));
  vec2 root = mix(vec2(eye.x*1.2+mix(-width*.55,.48*width,swapSides)*(1.-lead),-.16),vec2(0.),uHug);
  c = blaze(c,p,root-vec2(0.,1.29*near),near*(1.+.25*(1.-uHug)),5.*near,1.02+.22*finish,0.,hot,warm,deep,ink);
  c = mix(c,mix(hot,dye+.12,step(.7,seed)),dash*step(.4-.34*build,seed)*smoothstep(.2-.06*build,.8-.34*build,r)*(1.-uHug));

  // 세 영웅이 이미 달려오는 한 줄. 뒷사람부터 그려 앞사람이 비켜날 때 다음 얼굴이 드러난다.
  for (int i=2;i>=0;i--) {
    float phase = t-beat[i];
    float side = i==0 ? -1. : 1.;
    vec3 col = uCutCol[i];
    float drive = smoothstep(-.18,.012,phase);
    float pass = i==2 ? 0. : smoothstep(.018,.152,phase);
    if (pass >= 1.) continue;
    vec2 face;
    float scale;
    if (i==0) {
      face = mix(vec2(-width,-depth+.073),vec2(-width*.55,-.024),first);
      scale = size*(.86+.31*drive);
    } else if (i==1) {
      face = mix(vec2(0.,0.),vec2(.48*width,.018),first);
      face.y += .13*tall*first*(1.-next);
      scale = size*(.66+.19*next+.32*drive);
    } else {
      face = mix(vec2(width,depth),vec2(width*.96,depth*1.28),first);
      face = mix(face,vec2(-.42*width,depth),swapSides);
      face.y -= .105*(1.-tall)*sin(3.14159*swapSides);
      // 지팡이는 머리 위로 높이 솟는다. 기가 모이는 끝까지 보이게 한 걸음 물러나 낮춰 잡는다
      float staff = uCutClasses[2] == 2. ? .5 : .35*step(1.5,uCutClasses[2]);
      face = mix(face,vec2(0.,.018+.104*tall-staff*(.2-.13*tall)),lead);
      scale = size*(.55+.19*next+(.16-.2*staff)*lead+.22*drive+.14*finish+(.34-.12*staff)*build);
      face.y -= .06*build;
    }
    // 기를 쏘기 직전과 받는 동안에는 몸이 부들부들 떤다
    float shiver = (i==2 ? .4*drive+1.1*build : smoothstep(-.12,.0,phase)*(1.-pass))*(1.-uHug);
    face += (vec2(hash(beatTick+float(i)*9.1),hash(beatTick*1.7+float(i)*4.3))-.5)*.017*shiver;
    float bank = sin(pass*3.14159);
    face += vec2(side*pass*(.55*max(1.,aspect)+.74),.128*bank-.16*pass);
    scale *= 1.+.23*bank;
    vec4 layoutKey = uFrame[i];
    face += layoutKey.xy*uRes/min(uRes.x,uRes.y);
    scale *= layoutKey.z;
    // 주인공 얼굴이 물러나는 동안 두 동료가 화면 밖에서 그 앞으로 뛰어든다
    if (i == uLead) face *= 1.-uHug;
    else face += vec2(side*(.9+.5*max(1.,aspect)),-.18)*uHug;
    vec2 frame = leadBox(scale,i);
    mat2 spin = turn2(layoutKey.w);
    vec2 offset = p-face;
    float rim = length(offset)/scale;
    c += (.23+drive*.25)*(col+.18)*exp(-5.*rim)*(1.-uHug);
    // 빠져나가는 방향과 반대로 잉크 속도선이 길게 끌린다.
    float row = floor(offset.y*74.);
    float line = 1.-smoothstep(.018,.18,abs(fract(offset.y*74.)-.5));
    c += (col+.34)*bank*line*step(.58,hash(row+float(i)))
       *smoothstep(.05,.35,-offset.x*side)*(1.-smoothstep(.1,.42,abs(offset.y)))
       *(1.-smoothstep(.28,1.14,abs(offset.x)));
    vec2 tile = turn2(side*.32*bank)*offset*spin/frame;
    vec2 palm = uSquadHands[i].xy;
    float depth = uPalmDepth[i].x;
    c = portrait(c,tile+vec2(.5,.5+.05*(i==uLead ? 1.-uHug : 1.)/growOf(i)),float(i),col,1.,palm,depth,col,i==2 ? smoothstep(.8,.86,t) : 0.);

    // 무기 끝에서 번쩍 터진다.
    if (i<2) {
      // 손 좌표에 타일 이동·기울기·콘티 회전을 그리기와 반대 순서로 적용한다.
      vec2 fist = face+scale*turn2(-side*.32*bank)*spin*(palm*growOf(i)-vec2(0.,.05));
      muzzle[i] = fist;
      vec4 ki = kiBurst(p-fist,.34,col,clamp((phase+.012)/.13,0.,1.),float(i)*3.,grain);
      c = c*(1.-ki.a)+ki.rgb;
    } else {
      focus = face+scale*spin*(palm*growOf(i)-vec2(0.,.05));
    }
  }

  // 두 동료의 공격이 차례로 렌즈를 스쳐 지나간다. 화살은 겨눈 쪽으로, 나머지는 화면을 가로질러 반대쪽으로 나간다
  for (int i=0;i<2;i++) {
    float side = i==0 ? -1. : 1.;
    float way = uCutClasses[i] == 1. ? sign(uSquadHands[i].x) : -side;
    c = trioShot(c,p,muzzle[i],vec2(way*(.42+.3*wide),-.2),(t-beat[i])/.13,uCutClasses[i],uCutCol[i],grain);
  }
  vec2 q = p-focus;
  return inkBreak(c,q,finish,uCutCol[2]);
}
`;
