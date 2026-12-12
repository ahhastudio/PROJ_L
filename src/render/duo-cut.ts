// 두 실제 배우의 렌더 결과를 한 장에 합성한다. 뒤 용사의 투명도는 몸 전체에 한 번만 적용한다.
// 길이 단위는 화면의 짧은 변, 좌표 원점은 화면 가운데. 시간은 건너뛰기까지 반영한 컷인 진행률.
export const CUT_ART = /* glsl */ `
mat2 turn2(float a) { float c = cos(a), s = sin(a); return mat2(c,s,-s,c); }

vec3 portrait(vec3 bg, vec2 uv, float slot, vec3 tint, float opacity) {
  vec2 box = min(uv, 1.0 - uv);
  if (min(box.x, box.y) <= 0.0 || opacity <= 0.0) return bg;
  float veil = uCutN == 2.0 ? slot : 0.0;
  vec2 axis = uRes.x >= uRes.y ? vec2(1.0,0.0) : vec2(0.0,1.0);
  vec2 tile = mix(vec2(1.0), vec2(1.0/uCutN), axis);
  // 다른 배우의 칸을 샘플링하면 세로 화면에 가느다란 가로선이 생긴다.
  vec2 tc = (clamp(uv,0.012,0.988) + slot * axis) * tile;
  if (uCutN == 4.0) {
    vec2 grid = uRes.x >= uRes.y ? vec2(3.0,2.0) : vec2(2.0,3.0);
    tile = 1.0/grid;
    tc = (clamp(uv,0.012,0.988) + vec2(mod(slot,grid.x),floor(slot/grid.x))) * tile;
  }
  vec4 body = texture2D(uCutTex, tc);
  vec2 d = tile * 0.005;
  float edge = max(texture2D(uCutTex,tc+d).a, texture2D(uCutTex,tc-d).a);
  edge = max(edge, max(texture2D(uCutTex,tc+vec2(d.x,-d.y)).a,texture2D(uCutTex,tc+vec2(-d.x,d.y)).a));
  float weight = opacity * smoothstep(0.015+0.09*veil, 0.17+0.26*veil, uv.y)
    * smoothstep(0.012, 0.034, min(box.x,box.y));
  vec3 f = toSRGB(body.rgb / max(0.01,body.a));
  f = mix(f, f*f*(3.0-2.0*f), 0.35);
  f += tint * (0.08 + veil * 0.09) * (1.0-uv.y);
  bg = mix(bg, tint + 0.45, edge * (1.0-body.a) * weight);
  return mix(bg, f, body.a * weight);
}

// 직업 문양은 CLASS_ORDER 순으로 칼날, 깃, 별, 십자.
float seal(vec2 q, float id) {
  vec2 a = abs(q);
  if (id < 0.5) return max(a.x + 0.38*a.y - 0.32, a.y - 0.84);
  if (id < 1.5) return max(abs(q.y + a.x - 0.44) - 0.15, a.x - 0.74);
  if (id < 2.5) return pow(a.x,0.62) + pow(a.y,0.62) - 0.92;
  return max(min(a.x,a.y)-0.18, max(a.x,a.y)-0.72);
}

`;

export const DUO_SHADER = /* glsl */ `
vec3 duoCut(vec2 uv, float aspect, float t) {
  vec2 p = (uv - 0.5) * uRes / min(uRes.x,uRes.y);
  float tall = smoothstep(0.93, 1.9, 1.0/aspect);
  float enter = smoothstep(0.17, 0.45, t);
  float link = smoothstep(0.46, 0.77, t);
  float fire = smoothstep(0.75, 0.89, t);
  float strain = sin(3.14159 * smoothstep(0.05,0.48,t));
  vec3 a = uCutCol[0], b = uCutCol[1];
  vec3 gold = vec3(1.0,0.76,0.31);
  float wide = smoothstep(1.0,1.76,aspect);
  float compact = 1.0-max(wide,tall);
  vec2 front = mix(vec2(0.048+0.005*wide,-0.105),vec2(0.04,-0.085),tall);
  front.x -= (0.15-0.105*tall) * (1.0-enter);
  front += vec2(-0.07,-0.04)*strain + vec2(0.033,0.018)*link - vec2(0.025,0.01)*fire;
  front.y += sin(t*145.0)*0.009*strain;
  vec2 rear = mix(vec2(-0.25-0.22*wide,0.135),vec2(-0.095,0.49),tall) - vec2(0.14,0.10)*(1.0-enter);
  vec2 joint = mix(vec2(0.30+0.16*wide,-0.248),vec2(0.22,-0.40),tall);
  vec2 q = p - joint;
  float r = length(q);
  float angle = atan(q.y,q.x);
  float ray = (angle/6.2831853+0.5)*152.0;
  float seed = hash(floor(ray));
  float speed = fract(seed*9.0 + r*0.75 + t*(1.1+seed));
  float lines = (1.0-smoothstep(0.012,0.13,abs(fract(ray)-0.5))) * smoothstep(0.25,0.95,speed);
  vec3 sky = mix(vec3(0.07,0.035,0.16),vec3(0.025,0.1,0.22),uv.y);
  vec3 dye = mix(a,b,smoothstep(-0.45,0.25,p.y-p.x*0.23)*enter);
  vec3 c = sky + dye*(0.34*exp(-r*1.7)+0.42*lines*smoothstep(0.18,0.97,r));
  c += (b+0.24) * enter * 0.46 * exp(-3.8*length(p-rear));
  // 동료 뒤의 궤도와 모여드는 별가루
  vec2 orbit = p - rear;
  float ra = length(orbit), arc = atan(orbit.y,orbit.x) + t;
  float arcDist = abs(ra - 0.38 - 0.12*(1.0-enter));
  c += enter*(b+0.18)*(0.18*exp(-40.0*arcDist)+0.75*(1.0-smoothstep(0.001,0.004,arcDist))*step(-0.45,cos(arc*7.0)));
  vec2 grid = vec2(p.x-t*0.32,p.y-t*0.52)*8.0;
  vec2 glint = fract(grid)-0.5;
  float star = cutHash(floor(grid));
  float spark = abs(glint.x*glint.y)*32.0 + dot(glint,glint)*15.0;
  c += (gold+0.35)*step(0.66,star)*smoothstep(0.18,0.34,ra)*(1.0-smoothstep(0.05,0.33,spark))*abs(sin(star*38.0+t*6.0));

  float veil = enter * (0.66 + 0.16*link);
  c = portrait(c,(p-rear)/(1.24+0.17*tall-0.39*compact)+vec2(0.5,0.60),1.0,b,veil);
  // 동료가 건네는 빛은 앞사람의 어깨 뒤로 보낸다.
  vec2 relay = p - rear;
  float wave = relay.y + 0.18 + relay.x*0.37 - 0.035*sin(relay.x*12.0-t*8.0);
  c += (b+0.45)*enter*exp(-abs(wave)*49.0)*smoothstep(0.01,0.18,relay.x);
  c = portrait(c,(p-front)/(1.54-0.12*tall-0.19*enter-0.38*compact*enter)+vec2(0.5,0.60),0.0,a,1.0);

  // 두 색의 띠가 각자의 문양을 감싸고 한 점에서 포개진다.
  float radius = (0.072 + 0.043*enter + 0.041*link)*(1.0-0.25*compact) + 0.106*fire;
  for (int i=0;i<2;i++) {
    float v = float(i), side = v*2.0-1.0, on = mix(1.0,enter,v);
    vec3 col = mix(a,b,v);
    vec2 z = turn2(-0.12+side*0.06) * q;
    float u = clamp(-z.x,0.0,1.5);
    float ribbon = abs(z.y-side*(0.083*sin(5.7*u-6.0*t)+0.06)*smoothstep(0.0,0.38,u));
    float tail = smoothstep(0.02,0.18,u)*(1.0-smoothstep(0.32,1.35,u));
    tail *= smoothstep(0.105,0.156,front.y-p.y);
    c += on*tail*(col*exp(-20.0*ribbon)*0.70+(col+0.44)*(1.0-smoothstep(0.002,0.016,ribbon)));
    vec2 center = side * vec2(0.039,0.108) * (1.0-link);
    vec2 badge = q-center;
    float ring = abs(length(badge)-radius);
    float glyph = seal(badge/radius,mix(uCutClasses.x,uCutClasses.y,v));
    c += col * on * (0.73*exp(-30.0*ring)+0.4*exp(-9.0*length(badge)));
    c = mix(c,col+0.55,on*max(1.0-smoothstep(0.003,0.007,ring),1.0-smoothstep(0.0,0.04,glyph)));
  }
  vec2 beam = turn2(-0.18) * q;
  float w = abs(beam.y)/(0.004+fire*(0.16+max(beam.x,0.0)*0.21));
  float shaft = fire*smoothstep(-0.12,0.05,beam.x);
  c += shaft*(mix(a,b,step(0.0,beam.y))*exp(-w*0.45) + vec3(1.0)*(1.0-smoothstep(0.55,1.0,w)));
  c += (gold+0.45)*link*(1.5*exp(-r*9.0)+exp(-abs(beam.y)*95.0-r*2.6));
  c += vec3(1.0,0.93,0.74) * (0.33*fire*fire + 0.34*fire*lines);
  return min(vec3(1.0),c);
}`;
