// 양옆의 두 용사가 먼저 준비하고, 졸던 용사가 가운데로 미끄러져 와서 삼각진을 닫는다.
// portrait, seal, turn2는 2인 컷과 공유한다. 길이 단위는 화면의 짧은 변.
export const TRIO_SHADER = /* glsl */ `
float stroke3(vec2 p, vec2 a, vec2 b) {
  vec2 v = b-a;
  return length(p-a-v*clamp(dot(p-a,v)/max(dot(v,v),0.00001),0.0,1.0));
}

// 잠꼬대와 느낌표는 작게 그려도 읽히게 먹선으로 감싼다.
vec3 comicMark(vec3 c, vec2 q, float show, bool sleepy) {
  vec2 a = vec2(-0.35,-0.45), b = -a;
  float z = min(stroke3(q,a,b),stroke3(vec2(q.x,abs(q.y)),vec2(-0.35,0.45),b));
  float bang = min(stroke3(q,vec2(0.0,0.56),vec2(0.0,-0.12)), length(q-vec2(0.0,-0.46)));
  float d = sleepy ? z-0.1 : bang-0.135;
  c = mix(c,vec3(0.08,0.04,0.14),show*(1.0-smoothstep(0.06,0.12,d)));
  return mix(c,sleepy ? vec3(0.86,0.99,1.0) : vec3(1.0,0.8,0.12),show*(1.0-smoothstep(-0.025,0.025,d)));
}

vec3 trioCut(vec2 uv, float aspect, float t) {
  float wide = smoothstep(1.0,1.76,aspect);
  float tall = smoothstep(1.0,2.0,1.0/aspect);
  float arrive = smoothstep(0.16,0.425,t);
  float bump = sin(3.14159*smoothstep(0.385,0.57,t));
  float join = smoothstep(0.485,0.643,t);
  float launch = smoothstep(0.765,0.93,t);
  vec2 p = (uv-0.5)*uRes/min(uRes.x,uRes.y);
  p += bump*vec2(sin(164.0*t),cos(135.0*t))*0.013;
  p = turn2(0.055*(1.0-join)) * p / (1.0 + 0.01*join + 0.052*launch);
  vec3 gold = vec3(1.0,0.74,0.26);
  vec3 ink = vec3(0.065,0.04,0.14);
  float span = 0.246+0.244*wide;
  float sideY = -0.038+0.057*wide-0.035*tall;
  float apex = -0.022+0.154*tall;
  vec2 late = vec2((1.0-arrive)*max(1.1,aspect*0.8)-0.065*bump,0.2+0.273*tall-0.023*bump);
  vec2 top = vec2(0.0,apex);
  vec2 base = vec2(0.207+0.103*wide,-0.3-0.113*tall);
  vec2 origin = vec2(0.0,(apex+base.y*2.0)/3.0);
  vec2 q = p-origin;
  float r = length(q), a = atan(q.y,q.x);
  float band = (a/6.283185+0.5)*108.0;
  float seed = hash(floor(band));
  float streak = (1.0-smoothstep(0.03,0.34,abs(fract(band)-0.5)))
    *smoothstep(0.25,1.0,fract(seed*8.0+t*(0.8+seed)+r));
  vec3 dye = mix(uCutCol[0],uCutCol[1],smoothstep(-0.16,0.16,p.x));
  dye = mix(dye,uCutCol[2],smoothstep(0.0,0.34,p.y-abs(p.x)*0.6)*arrive);
  vec3 c = ink + vec3(0.04,0.035,0.15)*(1.0-uv.y) + dye*(0.16+0.28*streak+0.3*exp(-4.0*r));
  // 밤하늘의 별과 삼각진 뒤로 회전하는 두 겹의 금빛 눈금
  vec2 grid = (p+vec2(0.0,-t*0.22))*9.0;
  vec2 s = fract(grid)-0.5;
  float sparkle = dot(s,s)+1.9*abs(s.x*s.y);
  c += (gold+0.23)*step(0.65,cutHash(floor(grid)))*(1.0-smoothstep(0.001,0.018,sparkle));
  float dial = 0.47+0.13*wide+0.18*tall;
  float orbit = abs(r-dial);
  float tick = cos(60.0*(a+t*0.38));
  c += gold * (0.4+0.4*join) * (exp(-orbit*185.0) + exp(-abs(orbit-0.042)*260.0)
    + smoothstep(0.92,0.99,tick)*(1.0-smoothstep(0.01,0.03,orbit)));
  // 뒤쪽 용사. 급정거할 때 모자가 기울고, 속도선이 길게 남는다.
  float skid = smoothstep(0.20,0.32,t)*(1.0-smoothstep(0.45,0.57,t));
  vec2 trail = p-late;
  float lane = floor(trail.y*48.0);
  c += (uCutCol[2]+0.34)*skid*smoothstep(0.09,0.29,trail.x)*(1.0-smoothstep(0.02,0.19,abs(trail.y)))
    *smoothstep(0.45,0.95,hash(lane+13.0))*(1.0-smoothstep(0.05,0.22,abs(fract(trail.y*48.0)-0.5)));
  float lateSize = 0.706+0.044*wide+0.37*tall;
  if (t >= 0.16) {
    float fade = smoothstep(-0.43,-0.27,trail.y/lateSize);
    c = portrait(c,trail/lateSize+vec2(0.5,0.60),2.0,uCutCol[2],fade);
  }
  for (int i=0;i<2;i++) {
    float signX = float(i)*2.0-1.0;
    float ready = smoothstep(0.0,0.16,t);
    vec2 face = vec2(signX*(span+0.13*(1.0-ready)+0.025*bump),sideY);
    float size = 0.742+0.349*wide+0.056*tall;
    c += uCutCol[i]*0.27*exp(-5.0*length(p-face));
    c = portrait(c,(p-face)/size+vec2(0.5,0.6),float(i),uCutCol[i],1.0);
  }

  // 빈자리의 졸음 표시가 도착과 함께 느낌표로 바뀐다.
  float sleep = 1.0-smoothstep(0.39,0.45,t);
  vec2 zz = mix(vec2(-0.06,late.y),late-vec2(0.21+0.10*tall,0.01),smoothstep(0.30,0.385,t));
  for(int i=0;i<2;i++) {
    float k = float(i);
    vec2 z = p-zz-vec2(-0.074*k,0.10*k+0.02*sin(14.0*t+k));
    c = comicMark(c,turn2(0.25)*z/(0.081+0.024*k),sleep,true);
  }
  float surprise = smoothstep(0.4,0.445,t)*(1.0-smoothstep(0.555,0.62,t));
  c = comicMark(c,turn2(0.27)*(trail-vec2(0.198+0.080*tall,0.076))/0.159,surprise,false);

  // 양쪽에서 출발한 빛이 꼭짓점에 닿으면 세 색의 문양이 중앙의 큰 별을 깨운다.
  vec2 left = vec2(-base.x,base.y);
  float x = abs(p.x);
  vec2 mirrored = vec2(x,p.y);
  vec2 path = top-base;
  float u = clamp(dot(mirrored-base,path)/dot(path,path),0.0,1.0);
  float height = (p.y-base.y)/(top.y-base.y);
  float bound = min(p.y-base.y,(1.0-height)*base.x-x);
  float inside = smoothstep(-0.008,0.004,bound);
  vec3 thread = mix(mix(uCutCol[0],uCutCol[1],smoothstep(-0.04,0.04,p.x)),uCutCol[2],u);
  c = mix(c,ink+thread*0.13,inside*join*0.84);
  float beam = stroke3(p,left,base);
  float glow = smoothstep(0.04,0.2,t);
  if (join>0.0) {
    beam = min(beam,stroke3(mirrored,base,base+path*join));
    float tip = length(mirrored-base-path*join);
    c += (thread+0.56)*exp(-tip*37.0)*sin(join*3.14159);
  }
  c = mix(c,ink,glow*0.74*(1.0-smoothstep(0.004,0.015,beam)));
  c += (thread+0.14)*glow*0.71*exp(-beam*48.0);
  c = mix(c,thread+0.78,glow*(1.0-smoothstep(0.003,0.007,beam)));
  c += gold*join*(1.0-smoothstep(0.001,0.004,abs(bound-0.022)));
  // 문양 사이로 흐르는 빛 구슬
  vec2 bead = base+path*fract(t*4.0);
  c += join*(gold+0.4)*exp(-56.0*length(mirrored-bead));
  for (int i=0;i<3;i++) {
    vec2 node = i==2 ? top : i==0 ? left : base;
    vec2 d = p-node;
    float activeSeal = i==2 ? smoothstep(0.44,0.56,t) : smoothstep(0.04,0.2,t);
    float radius = (0.056+wide*0.016+0.014*join)*(1.0+0.16*bump);
    float ring = abs(length(d)-radius);
    vec3 col = uCutCol[i];
    float outline = (1.0-smoothstep(0.002,0.007,ring));
    c = mix(c,ink,(0.41+0.53*activeSeal)*(1.0-smoothstep(radius,radius+0.006,length(d))));
    c += col*activeSeal*0.72*exp(-ring*62.0);
    float mark = 1.0-smoothstep(0.0,0.065,seal(d/radius,uCutClasses[i]));
    c = mix(c,col+0.45,activeSeal*max(outline,mark));
    c += (1.0-activeSeal)*0.65*outline*step(0.12,cos(atan(d.y,d.x)*10.0+8.0*t));
  }
  float charge = smoothstep(0.63,0.785,t);
  float core = (0.07+0.036*wide+0.054*tall)*(1.0+launch*3.2);
  vec2 ray = turn2(t*2.1)*q/core;
  float star = pow(abs(ray.x),0.55)+pow(abs(ray.y),0.55);
  float wheel = abs(r-core*0.82);
  c += charge*(gold+0.24)*(0.61*exp(-wheel*185.0)+0.74*exp(-r*14.0)+1.3*(1.0-smoothstep(0.83,1.2,star)));
  c += launch*(gold+0.35)*(exp(-abs(r-launch*0.93)*27.0)+1.5*exp(-abs(q.y)*28.0)+0.42*streak+0.36*launch);
  return min(vec3(1.0),c);
}`;
