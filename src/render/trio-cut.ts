import { TRIO_STRIKES } from '../spectacle';

// 대열을 따라 시선이 정면으로 돈다. 두 동료가 번갈아 공격하고 비켜나면 주인공이 두 잔광을 끌어모은다.
export const TRIO_SHADER = /* glsl */ `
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
  vec2 focus = vec2(0.,-.218-.018*tall);
  vec2 eye = vec2(.25*width*(1.-lead),.115+.17*tall);
  vec2 sky = p-eye;
  float r = length(sky);
  float angle = atan(sky.y,sky.x);
  float lane = 153.*(.5+angle/6.2831853);
  float seed = hash(floor(lane));
  float sweep = fract(r*.64 - t*(2.1+seed*1.9)+seed*18.);
  float dash = (1.-smoothstep(.012,.22,abs(fract(lane)-.5))) * smoothstep(.13,.91,sweep);
  vec3 dye = mix(uCutCol[0],uCutCol[1],smoothstep(.28,.42,t));
  dye = mix(dye,uCutCol[2],smoothstep(.53,.69,t));
  vec3 ink = vec3(.055,.036,.119);
  float dots = 1.-smoothstep(.15,.26,length(fract(turn2(.5)*p*69.)-.5));
  vec3 c = ink+dye*(.16+.38*seed+.86*dash-.12*dots)*smoothstep(.04,.61,r);
  c += (dye+.21)*.45*exp(-3.3*r);
  c += vec3(.91,.83,.62)*dash*step(.62,seed)*smoothstep(.29,.94,r);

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
      face = mix(face,vec2(0.,.018+.104*tall),lead);
      scale = size*(.55+.19*next+.16*lead+.22*drive+.14*finish);
    }
    float bank = sin(pass*3.14159);
    face += vec2(side*pass*(.55*max(1.,aspect)+.74),.128*bank-.16*pass);
    scale *= 1.+.23*bank;
    vec4 layoutKey = uFrame[i];
    face += layoutKey.xy*uRes/min(uRes.x,uRes.y);
    scale *= layoutKey.z;
    mat2 spin = turn2(layoutKey.w);
    vec2 offset = p-face;
    float rim = length(offset)/scale;
    c += (.23+drive*.25)*(col+.18)*exp(-5.*rim);
    // 빠져나가는 방향과 반대로 잉크 속도선이 길게 끌린다.
    float row = floor(offset.y*74.);
    float line = 1.-smoothstep(.018,.18,abs(fract(offset.y*74.)-.5));
    c += (col+.34)*bank*line*step(.58,hash(row+float(i)))
       *smoothstep(.05,.35,-offset.x*side)*(1.-smoothstep(.1,.42,abs(offset.y)))
       *(1.-smoothstep(.28,1.14,abs(offset.x)));
    vec2 tile = turn2(side*.32*bank)*offset*spin/scale;
    c = portrait(c,tile+vec2(.5,.55),float(i),col,1.);

    // 손에서 터지는 두 번의 교차 타격. 궤적은 화면 양쪽에 남는다.
    if (i<2) {
      vec2 fist = face+scale*spin*vec2(-side*.17,-.175);
      vec2 v = p-fist;
      float time = smoothstep(-.027,.103,phase);
      float power = sin(3.14159*time);
      float ring = abs(length(v)-.06-.57*time);
      vec2 blade = turn2(side*.58)*v;
      float slash = abs(blade.y+.14*blade.x*blade.x);
      c += (col+.57)*power*(.68*exp(-ring*93.)+1.38*exp(-slash*73.)+1.86*exp(-length(v)*19.));
      c += vec3(1.)*power*(1.-smoothstep(.001,.02,slash))*exp(-abs(blade.x)*2.);
    }
  }

  // 앞선 두 색이 마지막 주먹 앞으로 휘어들어 한 덩어리가 된다.
  vec2 last = vec2(0.,.018+.104*tall);
  focus = last + uFrame[2].xy*uRes/min(uRes.x,uRes.y) + turn2(uFrame[2].w)*(focus-last)*uFrame[2].z;
  vec2 q = p-focus;
  for (int i=0;i<2;i++) {
    float side = i==0 ? -1. : 1.;
    float phase = t-beat[i];
    float trail = smoothstep(.02,.105,phase)*(1.-finish);
    float x = side*q.x;
    float tip = (.31+.22*wide)*(1.-lead);
    float h = q.y-.27*x*x+.052*sin(9.*x-14.*t);
    float d = abs(h);
    float ribbon = trail*smoothstep(tip-.075,tip+.06,x)*(1.-smoothstep(1.,1.7,x));
    c += (uCutCol[i]+.12)*ribbon*(.7*exp(-d*18.)+exp(-d*90.));
    c += vec3(.95,.91,.74)*ribbon*(1.-smoothstep(.003,.011,d));
  }

  float burst = smoothstep(.65,beat.z,t);
  float radius = length(q);
  float a = atan(q.y,q.x);
  float star = abs(q.x*q.y);
  float shell = .077*burst+finish*(.95+.42*max(aspect,1./aspect));
  float spokes = .5+.5*cos(3.*a-18.*t);
  vec3 flare = mix(uCutCol[0],uCutCol[1],spokes);
  c += (uCutCol[2]+.42)*burst*(exp(-radius*8.)+exp(-star*610.-radius*3.));
  c += (flare+.37)*burst*exp(-abs(radius-shell)*42.);
  c = mix(c,vec3(1.,.982,.87),burst*(1.-smoothstep(shell*.68,shell+.015,radius)));
  return min(vec3(1.),c);
}
`;
