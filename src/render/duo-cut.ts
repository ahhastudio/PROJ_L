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
    vec2 grid = vec2(2.0);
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
  // 동료는 원래 직업색 위에 푸른 역광이 번지는 영체로 보인다.
  f = mix(f, f * vec3(.62,.85,1.) + vec3(.025,.092,.135), veil * .78);
  f += tint * (0.08 + veil * 0.09) * (1.0-uv.y);
  bg = mix(bg, tint + 0.45, edge * (1.0-body.a) * weight);
  return mix(bg, f, body.a * weight);
}

`;

export const DUO_SHADER = /* glsl */ `
vec3 duoCut(vec2 uv, float aspect, float t) {
  vec2 p = (uv-.5)*uRes/min(uRes.x,uRes.y);
  float tall = smoothstep(1.,1.95,1./aspect);
  float wide = smoothstep(1.,1.72,aspect);
  float enter = smoothstep(.13,.43,t);
  float press = smoothstep(.43,.69,t);
  float load = smoothstep(.05,.67,t);
  float fire = smoothstep(.755,.975,t);
  float hit = sin(3.14159*smoothstep(.68,.81,t));
  vec3 a = uCutCol[0], b = uCutCol[1];
  vec3 cold = mix(vec3(.17,.62,1.),b,.33);
  vec3 ice = vec3(.68,.92,1.);
  vec3 ink = vec3(.04,.035,.11);
  float frontSize = 1.26 + .12*wide + .08*tall - .21*enter + .09*press;
  float rearSize = frontSize * (1.3 + .1*enter - .08*tall);
  vec2 front = vec2(.175+.135*wide, -.145-.19*tall);
  front.x -= (.26+.055*wide)*(1.-enter);
  front += vec2(-.038,.013)*press + vec2(.023,.01)*hit;
  vec2 rear = vec2(-.154-.139*wide,.036+.208*tall) - vec2(.085,.12)*(1.-enter);
  // 두 영웅의 손을 따라 광점이 움직이고 동료의 힘이 앞의 손으로 쏠린다.
  vec2 palm = front + uDuoHands.xy*frontSize;
  vec2 joint = palm + vec2(-.058,-.052)*press;
  vec2 source = rear + uDuoHands.zw*rearSize;
  vec2 q = p-joint;
  float r = length(q);
  float theta = atan(q.y,q.x);
  float ray = (theta/6.2831853+.5)*196.;
  float seed = hash(floor(ray));
  float streak = smoothstep(.13,.96,fract(seed*8.+r*.87+t*(2.3+seed)));
  float edge = smoothstep(.18,.89,r);
  float stripe = 1.-smoothstep(.012,.19+edge*.25,abs(fract(ray)-.5));
  vec3 sky = mix(ink,vec3(.08,.16,.33),uv.y);
  sky += (cold+.27)*(.35+.65*load)*exp(-1.7*r);
  sky += (cold+.2)*enter*.55*exp(-2.9*length(p-rear));
  sky += (ice+.15)*stripe*edge*(.23+.78*streak)*step(.29,seed);
  sky = mix(sky,ink,stripe*step(seed,.28)*edge);
  // 어깨 뒤에서 몸 전체에 한 번만 반투명을 적용한다.
  sky = mix(sky,ink+.37*cold,.78*enter*(1.-smoothstep(.14,.62,length(p-rear))));
  vec3 c = portrait(sky,(p-rear)/rearSize+.5,1.,cold,enter*(.64+.2*press));
  vec2 v = joint-source;
  float k = clamp(dot(p-source,v)/max(.0001,dot(v,v)),0.,1.);
  float relay = length(p-source-v*k);
  c += enter*(cold+.24)*(.63*exp(-length(p-source)*9.)+exp(-relay*29.)*(.45+.3*sin(16.*k-33.*t)));
  c = portrait(c,(p-front)/frontSize+.5,0.,a,1.);
  // 한 점에서 렌즈 쪽으로 밀려오는 빛. 발사 직전 손과 표정이 함께 보이는 박자를 둔다.
  float radius = .018 + .053*load + .012*hit + fire*(.4+.93*fire);
  float wave = r - radius;
  vec3 flame = mix(a,cold,.5+.5*sin(theta*2.+t*13.-r*10.));
  float corona = radius*(1.24+.053*sin(theta*9.+t*39.)+.048*sin(theta*5.-t*62.));
  float lip = 1.-smoothstep(.002,.009,abs(r-corona));
  float gleam = exp(-abs(q.y+.09*q.x)*123.-r*4.)*press;
  // 2색 외곽선이 손과 광구의 경계를 구분하고 발사와 함께 화면 밖으로 퍼진다.
  c += (cold+.23)*exp(-abs(wave)*12.)*.29;
  c = mix(c, .24*ink+.86*flame, .88*(1.-smoothstep(.001,.012,r-corona)));
  c += lip*(.55*ice+.3*flame) + ice*gleam*.63;
  c += ice*hit*.09*stripe*edge + (.32+flame)*fire*stripe*(.24+streak);
  c = mix(c, mix(vec3(1.), ice, .45*smoothstep(-.04,0.,wave)),1.-smoothstep(-.007,.004,wave));
  return min(c,vec3(1.));
}`;
