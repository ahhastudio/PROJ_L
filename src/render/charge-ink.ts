import { KI_ORB } from './ki-orb';

// 컷인 인물과 같은 좌표계에서 그린다.
export const CHARGE_INK = /* glsl */ `
${KI_ORB}
const vec3 nib = vec3(.10,.055,.16);
const vec3 paperWhite = vec3(1.,.996,.90);

vec3 strokePaint(vec3 base, float d, vec3 dye, float aa) {
  vec3 c = mix(base,nib,1.-smoothstep(.035-aa,.035+aa,d));
  c = mix(c,dye,1.-smoothstep(-aa,aa,d));
  return mix(c,paperWhite,1.-smoothstep(-.087-aa,-.087+aa,d));
}

// 무기에 모인 기: 뽑기 직전에 네 갈래로 번쩍인다.
vec3 weaponGlint(vec3 base, vec2 delta, vec3 dye, float power, float time) {
  float ready = smoothstep(.6,.79,uCutProgress);
  float radius = (.04+.17*ready*ready)*smoothstep(.1,.9,power)*(1.+.1*sin(time*1.7))*max(1.,power);
  if (radius < .004) return base;
  vec2 p = turn2(-.42+.2*ready)*delta/radius;
  // 가로로 길게 뻗는 칼빛. 가운데만 작은 별로 도톰하다
  float star = pow(abs(p.x)*.62,.4)+pow(abs(p.y)*1.45,.4)-1.;
  float small = pow(abs(p.x+p.y)*1.9,.48)+pow(abs(p.x-p.y)*1.9,.48)-1.;
  float d = min(star,small);
  float aa = clamp(fwidth(d)*.6,.01,.2);
  vec3 c = mix(base,mix(dye,vec3(1.),.25),.75*exp(-3.2*max(0.,d))*(1.-smoothstep(.1,.24,length(delta))));
  c = mix(c,dye,1.-smoothstep(.02-aa,.02+aa,d));
  return mix(c,paperWhite,1.-smoothstep(-.12-aa,-.12+aa,d));
}

// 손에 모인 기와, 그 빛을 받는 손·소매. 빛은 가까운 면에만 닿는다.
vec3 chargeInk(vec3 c, vec2 tc, vec2 tile, vec2 delta, vec3 dye, float power, float palmZ, float seed) {
  if (power < .02 || dot(delta,delta) > .068) return c;
  float t = cutSeconds();
  vec2 px = vec2(.0036,0.)*tile.x;
  vec2 py = vec2(0.,.0036)*tile.y;
  float z = cutDist(tc);
  float left = cutDist(tc-px), right = cutDist(tc+px);
  float down = cutDist(tc-py), up = cutDist(tc+py);
  // 3인의 주인공은 얼굴 바로 아래에서 두 손을 모은다: 포효하는 입까지 빛이 번지지 않게 좁힌다
  float reach = uCutN == 3. ? .12 : .18;
  float lit = power*(1.-smoothstep(.03,reach,length(delta)))*(1.-smoothstep(.1,.24,abs(z-palmZ)));
  if (lit > .0) {
    // 이웃 면과의 깊이 차로 기를 향한 면과 등진 면을 가른다. 손가락 경계에는 먹을 넣는다.
    vec2 slope = clamp(vec2(left-right,down-up)*34.,vec2(-1.),vec2(1.));
    float facing = smoothstep(.1,.4,dot(slope,normalize(delta+vec2(.00001))));
    float edge = smoothstep(.016,.075,max(max(left,right),max(up,down))-z);
    c = mix(c,c*vec3(.8,.72,.84),lit*.55*(1.-facing));
    c = mix(c,mix(dye,paperWhite,.6),lit*.6*facing);
    c = mix(c,nib,lit*.6*edge);
  }
  bool blade = uCutN == 3. && seed == 2.;
  vec2 offset = uCutN == 2. ? vec2(-.032,-.012)*smoothstep(.43,.69,uCutProgress) : vec2(0.);
  float charge = smoothstep(.03,.95,power), radius = mix(.016,.062,charge)*(1.+.025*sin(t*19.+seed))*(1.+1.1*max(0.,power-1.));
  float aa = clamp(.9/(min(uRes.x,uRes.y)*radius),.008,.15);
  // 무기에 모이는 기에는 공이 없다
  vec4 ki = kiOrb((delta-offset)/radius,dye,power,t,seed,blade ? 0. : 1.,aa);
  c = c*(1.-ki.a)+ki.rgb;
  return blade ? weaponGlint(c,delta,dye,power,t*8.55) : c;
}

// 폭발이 찢어져 뒤의 장면이 드러난 정도(1이면 칸을 그리지 않는다)
float cutHole = 0.;

// 발사 순간에는 비대칭 먹선 사이로 종이색이 밀려 나오고, 곧 그 한가운데가 찢어지며 발사 장면이 열린다.
vec3 inkBreak(vec3 base, vec2 q, float release, vec3 dye) {
  // 막 벌어지기 시작한 점은 먹 테두리만 남아 눈동자처럼 보인다
  if (release < .09) return base;
  float a = atan(q.y,q.x+.00001);
  float lane = (a/6.2831853+.5)*47.;
  float tip = max(0.,1.-abs(fract(lane)-.5)*2.);
  float reach = .64+.73*tip*tip*hash(floor(lane))+.13*cos(5.*a);
  float d = length(q) - release*(.26+2.03*release)*reach;
  vec3 c = strokePaint(base,d*3.3,dye,.014);
  c = mix(c,paperWhite,smoothstep(.45,.62,release));
  float open = smoothstep(.58,1.,release);
  float rip = max(0.,1.-abs(fract(lane*.62+.3)-.5)*2.);
  float rim = length(q)-open*(.12+2.5*open)*(.62+.8*rip*rip*hash(floor(lane*.62+.3)+9.)+.1*cos(3.*a+1.));
  if (open > 0.) {
    c = mix(c,dye,1.-smoothstep(.05,.056,rim));
    c = mix(c,nib,1.-smoothstep(.02,.026,rim));
    cutHole = 1.-smoothstep(-.004,.004,rim);
  }
  return c;
}
`;
