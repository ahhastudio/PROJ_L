// 네 칸의 눈빛 → 어깨를 맞댄 대형 → 네 갈래 빛이 한 점에서 터지며 발사된다.
export const FORMATION_START = 0.23;
// 화면의 짧은 변 = 1. 좁은 화면에서는 앞줄을 낮추고 뒷줄을 더 높인다.
export const SQUAD_SHADER = /* glsl */ `
vec3 squadCut(vec2 uv, float aspect, float t) {
  vec2 p = (uv - 0.5) * uRes / min(uRes.x,uRes.y);
  float wide = smoothstep(1.0,1.8,aspect);
  float tall = smoothstep(1.0,2.0,1.0/aspect);
  float lock = smoothstep(0.26,0.55,t);
  float heat = smoothstep(0.49,0.78,t);
  float fire = smoothstep(0.77,0.935,t);
  float impact = sin(3.14159*smoothstep(0.50,0.64,t));
  p *= 0.96 + 0.13*(1.0-lock) - 0.035*impact + 0.07*fire;
  p.y += 0.006*sin(t*142.0)*heat;
  vec2 origin = vec2(0.0,-0.192-0.115*tall);
  vec2 q = p-origin;
  float r = length(q), a = atan(q.y,q.x);
  vec3 gold = vec3(1.0,0.69,0.17);
  vec3 ink = vec3(0.065,0.032,0.125);
  float fan = (a/6.2831853+0.5)*128.0;
  float seed = hash(floor(fan));
  float streak = (1.0-smoothstep(0.03,0.25,abs(fract(fan)-0.5)))
    * smoothstep(0.4,1.0,fract(seed*19.0 + r*0.87 - t*2.6));
  float edge = abs(q.x) - q.y*(0.64+wide*0.18-0.24*tall);
  vec3 inner = mix(uCutCol[0],uCutCol[1],smoothstep(-0.004,0.004,q.x));
  vec3 outer = mix(uCutCol[2],uCutCol[3],step(0.0,q.x));
  vec3 dye = mix(inner,outer,smoothstep(-0.01,0.01,edge));
  float dots = 1.0-smoothstep(0.16,0.28,length(fract(turn2(0.65)*p*73.0)-0.5));
  vec3 c = ink + dye*(0.46+0.36*step(0.61,seed)-0.17*dots+0.65*streak);
  c += (gold+0.15)*exp(-2.35*r)*(0.85+heat);
  c += vec3(0.9,0.77,0.6)*exp(-abs(edge)*68.0);
  // 두 줄이 각자 주먹을 내밀며 중앙으로 파고든다.
  for (int i=0;i<4;i++) {
    float id = float(i);
    float side = mod(id,2.0)*2.0-1.0;
    bool back = i<2;
    float enter = smoothstep(${FORMATION_START}+id*0.018,0.405+id*0.018,t);
    vec2 face = back ? vec2(0.147+0.068*wide+0.033*tall,0.238-0.055*wide+0.26*tall)
                     : vec2(0.341+0.245*wide-0.045*tall,0.014+0.043*wide);
    face.x += (1.0-enter)*0.28 + fire*0.035;
    face.y += 0.09*(1.0-enter)-0.035*lock+0.035*fire;
    face.x *= side;
    float size = (back ? 0.715 : 0.738)+0.375*wide+0.235*tall;
    vec2 actor = turn2(-side*(back ? 0.04 : 0.14))*(p-face)/size;
    c = portrait(c,actor+vec2(0.5,0.595),id,uCutCol[i],1.0);
  }
  // 네 색이 한 점에 닿은 뒤, 충격 고리가 먼저 퍼지고 별빛이 뒤따른다.
  for (int i=0;i<4;i++) {
    float side = mod(float(i),2.0)*2.0-1.0;
    vec2 d = normalize(vec2(side, i<2 ? 2.1 : 0.22));
    float along = dot(q,d);
    float crossD = abs(dot(q,vec2(-d.y,d.x)));
    float trail = smoothstep(0.0,0.14,along)*(1.0-smoothstep(0.18,0.46+wide*0.2,along));
    c += (uCutCol[i]+0.18)*trail*lock*(exp(-crossD*23.0)+exp(-crossD*120.0));
  }
  float focus = smoothstep(0.29,0.54,t);
  float core = (0.026 + 0.052*heat + 0.023*impact) * focus;
  c += (gold+0.22)*focus*exp(-r*14.0);
  c += vec3(1.0,0.97,0.88)*focus*(1.0-smoothstep(core*0.65,core+0.006,r));
  c += (dye+0.25)*focus*exp(-abs(r-core-0.014)*115.0);
  float wave = smoothstep(0.5,0.79,t);
  c += gold*0.85*exp(-abs(r-wave*1.22)*64.0)*(1.0-wave);
  vec2 s = turn2(t*3.5)*q;
  float star = pow(abs(s.x),0.55)+pow(abs(s.y),0.55);
  c += (gold+0.15)*heat*(1.5*exp(-13.0*r)+1.3*(1.0-smoothstep(0.31,0.38,star)));
  c += (gold+0.32)*fire*(0.55*streak+exp(-abs(q.y)*36.0)+1.2*exp(-abs(r-fire*0.88)*35.0));
  float front = fire*fire*1.26;
  float spiral = fract(4.0*(a/6.2831853 + 0.14*r - t*1.6));
  vec3 shell = mix(dye,gold,0.58)+vec3(0.35,0.29,0.18)*step(0.24,spiral);
  float lip = smoothstep(front-0.11,front,r);
  c = mix(c,mix(vec3(1.0,0.99,0.84),shell,lip*fire),fire*(1.0-smoothstep(front,front+0.08,r)));
  return min(vec3(1.0),c);
}`;
