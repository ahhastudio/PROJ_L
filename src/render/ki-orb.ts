// 손에 모인 기의 그림: 하얗게 타는 심, 색 테, 번지는 빛, 빨려 드는 빛살, 튀는 번개.
// 얼굴 컷인(charge-ink.ts)과 세계 안의 기(ki-beam.ts)가 같은 그림을 써서, 화면이 바뀌어도 같은 기로 보인다. 색은 sRGB로 다룬다.

/** 빛이 번지는 반지름(공의 반지름 = 1). */
export const ORB_REACH = 3.6;

export const KI_ORB = /* glsl */ `
#define ORB_REACH ${ORB_REACH.toFixed(1)}
float orbHash(vec2 p) { vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float orbSoft(float x, float seed) { float i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(orbHash(vec2(i,seed)),orbHash(vec2(i+1.,seed)),f); }
// 꺾인 선(번개)
float orbZig(float x, float seed) { float i = floor(x); return mix(orbHash(vec2(i,seed)),orbHash(vec2(i+1.,seed)),fract(x)); }
void orbLay(inout vec4 acc, vec3 c, float a) { a = clamp(a,0.,1.); acc = vec4(acc.rgb*(1.-a)+c*a,acc.a*(1.-a)+a); }

/**
 * p: 공의 반지름을 1로 잰 자리, dye: 기의 색, power: 모인 정도 0..1, t: 흐른 초, ball: 공을 그리는 정도(0이면 빛만), px: 화소 하나의 크기(p 단위).
 * 알파를 곱해 둔 색을 돌려준다.
 */
vec4 kiOrb(vec2 p, vec3 dye, float power, float t, float seed, float ball, float px) {
  vec4 acc = vec4(0.);
  float r = length(p);
  if (r > ORB_REACH || power <= 0.) return acc;
  float a = atan(p.y,p.x+.00001)/6.2831853+.5, ring = a*6.2831853;
  float fade = 1.-smoothstep(ORB_REACH*.72,ORB_REACH,r), full = smoothstep(.1,.7,power);
  vec3 pale = mix(dye,vec3(1.),.58), white = vec3(1.,.998,.97);
  float throb = .5+.5*sin(t*21.+seed*2.)*sin(t*8.3+seed);
  // 번지는 빛: 공에 가까울수록 희다
  float beyond = max(0.,r-.92);
  orbLay(acc,mix(dye,pale,exp(-3.4*beyond)),(.72+.16*throb)*exp(-(1.55-.35*throb)*beyond)*fade*full);
  // 공 뒤에서 천천히 도는 긴 빛살. 길이가 제각각 숨 쉰다
  for (int i = 0; i < 9; i++) {
    float f = float(i), h = orbHash(vec2(f,seed+3.));
    float at = (f+.6*h)/9.+t*(.05+.03*h)+seed*.13;
    float off = abs(fract(a-at+.5)-.5)*6.2831853;
    float reach = 1.25+(.5+1.5*h)*(.65+.35*sin(t*(9.+7.*h)+f*2.4))*full, along = clamp((r-.7)/(reach-.7),0.,1.);
    float w = .085*(1.-along)*(.6+.6*h);
    orbLay(acc,mix(white,pale,along),(1.-smoothstep(w-px,w+px,off*r))*(1.-along*along)*step(off,.5)*fade*full*.85);
  }
  // 사방에서 빨려 드는 빛: 멀리서 희미하게 생겨 가늘고 길게 끌리며 공으로 파고든다
  for (int k = 0; k < 2; k++) {
    float n = k == 0 ? 13. : 9., x = a*n+float(k)*.5, id = mod(floor(x),n);
    float h = orbHash(vec2(id+20.*float(k),seed+9.)), h2 = orbHash(vec2(id,seed+31.+float(k)));
    float ph = fract(t*(1.25+.9*h)+h2*5.), head = mix(2.7,.75,pow(ph,1.5)), tail = head+.35+(.5+.9*h2)*sin(3.14159*min(1.,ph*1.15));
    float along = (r-head)/(tail-head);
    float off = abs(fract(x)-(.3+.4*h))/n*6.2831853*r, w = (.028+.026*h)*sqrt(max(0.,1.-along))*smoothstep(0.,.35,along);
    float on = smoothstep(.05,.5,ph)*(1.-smoothstep(.35,1.,along)*.75)*fade*full*step(0.,along)*step(along,1.)*step(.25,h2);
    orbLay(acc,mix(dye,pale,.35),(1.-smoothstep(w,w+.05+px,off))*on*.7);
    orbLay(acc,white,(1.-smoothstep(w-px,w+px,off))*on);
  }
  // 공: 하얀 심 → 옅은 띠 → 색 테. 테두리는 잔잔하게 일렁인다
  float rr = r*(1.+.016*sin(ring*5.+t*17.)+.012*sin(ring*8.-t*24.+seed));
  float soft = max(px,.035);
  vec3 body = mix(white,pale,smoothstep(.62-.05*throb,.8,rr));
  body = mix(body,mix(dye,pale,.12),smoothstep(.86-soft,.86+soft,rr));
  // 한쪽 테는 하얗게 타서 끊긴다
  body = mix(body,white,smoothstep(.55,1.,rr)*smoothstep(.35,.95,dot(p,vec2(-.55,.84))/max(r,.001))*.85);
  orbLay(acc,body,(1.-smoothstep(1.-px,1.+px,rr))*ball*smoothstep(.02,.14,power));
  // 튀는 번개: 짧게 나타났다 사라지며, 새로 그을 때마다 자리가 바뀐다
  for (int i = 0; i < 3; i++) {
    float f = float(i), clock = t*11.+f*.37+seed, cut = floor(clock), h = orbHash(vec2(cut,f+seed)), h2 = orbHash(vec2(cut+7.,f*3.+seed));
    float span = .13+.17*h2, u = fract(a-orbHash(vec2(cut+3.,f+11.)))/span;
    if (h < .3 || u >= 1.) continue;
    float key = cut*3.1+f*17.;
    float path = 1.16+.45*h2+.62*(orbZig(u*5.,key)-.5)+.2*(orbZig(u*14.,key+5.)-.5)+.35*u*(h-.5);
    float next = 1.16+.45*h2+.62*(orbZig(u*5.+.05,key)-.5)+.2*(orbZig(u*14.+.14,key+5.)-.5)+.35*(u+.01)*(h-.5);
    float slope = clamp((next-path)/(.01*span*6.2831853*max(r,.8)),-2.2,2.2), d = abs(r-max(path,1.03))/sqrt(1.+slope*slope);
    float w = .05*sqrt(sin(3.14159*u))*(1.-.6*fract(clock))*full;
    orbLay(acc,dye,(1.-smoothstep(w+.045-px,w+.045+px,d))*step(.004,w));
    orbLay(acc,white,(1.-smoothstep(w-px,w+px,d))*step(.004,w));
  }
  return acc;
}

/** 흘러드는 기의 줄기. x: 닿는 곳에서 바깥으로 잰 거리, y: 줄기의 가운데에서 벗어난 거리, w: 그 자리의 반폭(모두 같은 단위), power: 세기 0..1. */
vec4 kiStream(float x, float y, float w, vec3 dye, float power, float t, float seed, float px) {
  vec4 acc = vec4(0.);
  if (x <= 0. || power <= 0.) return acc;
  vec3 pale = mix(dye,vec3(1.),.58), white = vec3(1.,.998,.97);
  // 끝이 둥글고, 울컥거리는 굵기가 안쪽으로 밀려 든다
  float head = sqrt(clamp(x/(w*2.2),0.,1.)), n = orbSoft(x*5.+t*13.,seed), fine = orbSoft(x*31.+t*34.,seed+4.);
  float half_ = max(.0001,w*head*(.88+.22*n+.05*(fine-.5)));
  float k = abs(y)/half_, soft = px/half_;
  orbLay(acc,mix(dye,pale,exp(-1.6*max(0.,k-1.))),.7*exp(-1.15*max(0.,k-.9))*head*power);
  orbLay(acc,dye,(1.-smoothstep(1.-soft,1.+soft,k))*power);
  orbLay(acc,pale,(1.-smoothstep(.76-soft,.8+soft,k))*power);
  orbLay(acc,white,(1.-smoothstep(.5-soft,.6+soft,k+.2*(fine-.5)))*power);
  // 줄기 안을 내달리는 빛의 결과, 곁을 나란히 스치는 곧은 빛살
  for (int i = 0; i < 3; i++) {
    float f = float(i), h = orbHash(vec2(f,seed+2.)), lane = (f-1.)*.62+.16*(h-.5);
    float dash = fract(x*(2.1+h)+t*(5.+2.*h)+h*7.), run = smoothstep(0.,.1,dash)*(1.-smoothstep(.15,.7,dash));
    orbLay(acc,mix(dye,pale,.4),(1.-smoothstep(.07*run,.07*run+.06+soft,abs(y/half_-lane)))*step(.01,run)*step(k,.96)*power*.8);
    float beside = (f-1.)*(1.5+.6*h), spark = fract(x*(1.3+.6*h)+t*(3.6+h)+h*3.);
    float thin = .1*smoothstep(0.,.08,spark)*(1.-smoothstep(.1,.5,spark));
    if (i != 1) orbLay(acc,white,(1.-smoothstep(thin,thin+.05+soft,abs(y/w-beside)))*step(.01,thin)*head*power);
  }
  return acc;
}

/** 내지른 손에서 터지는 별빛. p: 자리, size: 다 벌어졌을 때의 반지름, k: 진행 0..1. */
vec4 kiBurst(vec2 p, float size, vec3 dye, float k, float seed, float px) {
  vec4 acc = vec4(0.);
  float r = length(p)/size;
  if (k <= 0. || k >= 1. || r > 1.4) return acc;
  vec3 pale = mix(dye,vec3(1.),.58), white = vec3(1.,.998,.97);
  float a = atan(p.y,p.x+.00001)/6.2831853+.5, open = 1.-pow(1.-min(1.,k*2.6),3.), gone = smoothstep(.35,1.,k);
  float reach = 0.;
  for (int i = 0; i < 2; i++) {
    float n = i == 0 ? 17. : 29., x = a*n, id = mod(floor(x),n), h = orbHash(vec2(id,seed+float(i)*5.));
    reach = max(reach,pow(1.-abs(fract(x)-.5)*2.,1.7)*(.25+.75*h)*(i == 0 ? 1. : .7));
  }
  reach = open*(.2+.8*reach);
  float hollow = k > .5 ? mix(.3,1.05,(k-.5)*2.) : 0., on = (1.-gone)*step(hollow*reach,r), soft = px/size;
  orbLay(acc,dye,.6*exp(-3.2*r)*(1.-gone)*open);
  orbLay(acc,dye,(1.-smoothstep(reach-soft,reach+soft,r))*on);
  orbLay(acc,pale,(1.-smoothstep(reach*.8-soft,reach*.8+soft,r))*on);
  orbLay(acc,white,(1.-smoothstep(reach*.6-soft,reach*.6+soft,r))*on);
  return acc;
}
`;
