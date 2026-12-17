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
  float weight = opacity * smoothstep(.015, mix(.17, .042, veil), uv.y)
    * smoothstep(0.012, 0.034, min(box.x,box.y));
#ifdef EDIT_BOARD
  if (body.a*weight > .18) picked = 1.+slot;
#endif
  vec3 f = toSRGB(body.rgb / max(0.01,body.a));
  f = mix(f, f*f*(3.0-2.0*f), 0.35);
  // 동료는 원래 직업색 위에 푸른 역광이 번지는 영체로 보인다.
  f = mix(f, f * vec3(.62,.85,1.) + vec3(.025,.092,.135), veil * .78);
  f += tint * (0.08 + veil * 0.09) * (1.0-uv.y);
  // 뒤 용사의 얼굴 안에서는 집중선의 대비를 낮춰 눈과 입을 살린다.
  bg = mix(bg, tint*.62, veil*body.a*opacity*.88);
  bg = mix(bg, tint + 0.45, edge * (1.0-body.a) * weight);
  return mix(bg, f, body.a * weight);
}

`;

export const DUO_SHADER = /* glsl */ `
// 동료가 손을 내미는 동안 두 손끝에서 광구 위아래로 빛이 휘어 들어간다.
float palmLight(vec2 q, vec2 hand, float side) {
  vec2 tip = vec2(-.027, .051*side);
  vec2 path = tip-hand;
  float along = clamp(dot(q-hand,path)/max(.0001,dot(path,path)),0.,1.);
  vec2 arc = mix(hand,tip,along);
  arc.y += side*.045*along*(1.-along);
  float dist = length(q-arc);
  return exp(-38.*dist)*.32 + .48*(1.-smoothstep(.001,.007,dist));
}

// 흰 바탕 위에 폭과 길이가 다른 먹선을 찍는다. 광구 쪽으로 갈수록 가늘어진다.
float duoInk(float angle, float radius, float count, float seed, float press) {
  float lane = angle*count;
  float id = floor(lane);
  float rnd = hash(id+seed);
  float start = (.16+.38*rnd)*(1.-.38*press);
  float tip = smoothstep(start,start+.42,radius);
  float center = .28+.44*hash(id*3.78+seed);
  float width = (.045+.23*hash(id*1.77-seed))*tip;
  float aa = min(.28, .10*count/(max(radius,.1)*min(uRes.x,uRes.y)));
  return tip*(1.-smoothstep(width-aa,width+aa,abs(fract(lane)-center)));
}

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
  float frontSize = 1.22 + .175*wide + .045*tall - .23*enter + .05*press;
  float rearSize = 1.49 + .13*wide + .16*tall + .24*press;
  vec2 front = vec2(.218+.066*wide,-.092-.026*tall);
  front -= vec2(.051-.029*wide,.103+.047*tall)*enter;
  front.x -= (.21+.045*wide)*(1.-enter);
  front += vec2(-.018,.008)*press + vec2(.012,.006)*hit;
  // 팔을 짧게 내민 자세에서는 몸도 함께 조금 더 다가간다.
  front.x -= clamp(uSquadHands[0].x+.13,0.,.045)*press*wide;
  vec2 canvasSize = uRes/min(uRes.x,uRes.y);
  mat2 turn = turn2(uFrame[0].w);
  front += uFrame[0].xy*canvasSize;
  frontSize *= uFrame[0].z;
  vec2 palm = front + turn*uSquadHands[0].xy*frontSize;
  vec2 joint = palm + vec2(-.086,-.032)*press;
  // 뒷사람은 앞사람 어깨 너머로 몸을 기울인다. 실제 손 위치에 맞춰 몸 전체만 이동한다.
  mat2 lean = turn2((.234-.136*tall)*enter);
  vec2 grip = lean*mix(uSquadHands[1].xy, uSquadHands[1].zw, .63);
  vec2 home = vec2(-.134-.024*wide+.104*tall,.169+.091*tall);
  vec2 contact = joint - grip*rearSize - vec2(.061,0.);
  vec2 rear = mix(home,clamp(contact,home-vec2(.019,.024),home+vec2(.026,.018)),press);
  rear -= vec2(.085,.056)*(1.-enter);
  rear += uFrame[1].xy*canvasSize;
  lean = turn2(uFrame[1].w)*lean;
  rearSize *= uFrame[1].z;
  vec2 lower = rear + lean*uSquadHands[1].xy*rearSize;
  vec2 upper = rear + lean*uSquadHands[1].zw*rearSize;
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
  float punch = smoothstep(.34,.64,t)*(1.-smoothstep(.78,.93,t));
  float angle = theta/6.2831853+.5;
  float lines = duoInk(angle,r,213.,17.,press) + .79*duoInk(angle,r,373.,41.,press);
  vec3 paper = mix(ice,vec3(1.),.61+hit*.35);
  vec3 burst = mix(paper,ink,clamp(lines,0.,1.));
  sky = mix(sky,burst,punch*(.65+.34*smoothstep(.13,.45,r)));
  vec3 c = portrait(sky,(p-rear)*lean/rearSize+.5,1.,cold,enter*(.76+.14*press));
  // 양손에만 옅은 빛을 얹어 팔 윤곽을 살린다.
  float touch = exp(-length(p-lower)*26.) + exp(-length(p-upper)*26.);
  float stream = palmLight(q,lower-joint,-1.) + palmLight(q,upper-joint,1.);
  c += enter*(cold+.24)*touch*(.115+.075*press);
  float link = smoothstep(.41,.6,t)*(1.-fire);
  c = mix(c,ink+.08*cold,.46*link*smoothstep(.08,.27,stream));
  c += (ice+.14)*stream*link;
  c = portrait(c,(p-front)*turn/frontSize+.5,0.,a,1.);
  // 테두리에서만 몇 획이 인물 위로 넘어온다. 두 얼굴과 손은 비워 둔다.
  vec2 frame = abs(uv-.5)*2.;
  float rim = smoothstep(.69,.99,max(frame.x,frame.y));
  float outside = smoothstep(.31,.52,length(p-rear-vec2(0.,.20)));
  c = mix(c,ink,.67*rim*punch*min(lines,1.)*outside);
  // 한 점에서 렌즈 쪽으로 밀려오는 빛. 발사 직전 손과 표정이 함께 보이는 박자를 둔다.
  float radius = .018 + .047*load + .011*hit + fire*(.4+.93*fire);
  float wave = r - radius;
  vec3 flame = mix(a,cold,.5+.5*sin(theta*2.+t*13.-r*10.));
  float corona = radius*(1.24+.053*sin(theta*9.+t*39.)+.048*sin(theta*5.-t*62.));
  float lip = 1.-smoothstep(.002,.009,abs(r-corona));
  float gleam = exp(-abs(q.y+.09*q.x)*123.-r*4.)*press;
  // 2색 외곽선이 손과 광구의 경계를 구분하고 발사와 함께 화면 밖으로 퍼진다.
  c += (cold+.23)*exp(-abs(wave)*12.)*.29;
  c = mix(c, .24*ink+.86*flame, .88*(1.-smoothstep(.001,.012,r-corona)));
  c += lip*(.55*ice+.3*flame) + ice*gleam*.31;
  c += ice*hit*.09*stripe*edge + (.32+flame)*fire*stripe*(.24+streak);
  c = mix(c, mix(vec3(1.), ice, .45*smoothstep(-.04,0.,wave)),1.-smoothstep(-.007,.004,wave));
  return min(c,vec3(1.));
}`;
