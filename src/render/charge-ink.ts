// 컷인 인물과 같은 좌표계에서 그린다. 손 뒤의 큰 획과 손 앞으로 넘어오는 가는 획을 구분한다.
export const CHARGE_INK = /* glsl */ `
const vec3 nib = vec3(.10,.055,.16);
const vec3 paperWhite = vec3(1.,.996,.90);

// 활처럼 휜 면을 한 번 끊고 끝을 갈라 붓을 뗀다. 음수는 획 안쪽이다.
float brushHook(vec2 p, float bend, float thick) {
  float x = p.x;
  float y = p.y + bend*x*x;
  float weight = min(.77+x,.93-x);
  float notch = min(.033-abs(y+.043),x-.38);
  return max(abs(y)-thick*weight, max(notch, -weight));
}

vec3 strokePaint(vec3 base, float d, vec3 dye, float aa) {
  vec3 c = mix(base,nib,1.-smoothstep(.035-aa,.035+aa,d));
  c = mix(c,dye,1.-smoothstep(-aa,aa,d));
  return mix(c,paperWhite,1.-smoothstep(-.087-aa,-.087+aa,d));
}

// 가운데 빛은 손에 고정하고, 바깥 붓획만 떨리게 한다.
vec3 chargeOrb(vec3 base, vec2 delta, vec3 dye, float power, float nearHand, float time) {
  float charge = smoothstep(.03,.95,power);
  float radius = mix(.013,.058,charge)*(1.+.024*sin(time));
  vec2 p = delta/radius;
  float r = length(p);
  float aa = clamp(fwidth(r)*.64,.012,.15);
  // 비대칭 색면과 끊어지는 테두리로 둥근 기의 밝은 쪽을 열어 둔다.
  float edge = r-1.;
  float lip = .046+.044*dot(p,vec2(.55,-.8));
  float core = length(p-vec2(-.085,.09))-(.54+.14*charge);
  vec3 color = mix(dye,paperWhite,.13);
  color = mix(color,mix(dye,paperWhite,.54),1.-smoothstep(.18-aa,.18+aa,core));
  color = mix(color,paperWhite,1.-smoothstep(-aa,aa,core));
  color = mix(color,nib,smoothstep(-aa,aa,edge));
  // 가까운 손가락은 가장자리를 덮고, 중심의 빛은 손바닥 위에 남긴다.
  float mask = 1.-smoothstep(lip-aa,lip+aa,edge);
  mask *= 1.-nearHand*smoothstep(.71,.97,r);
  return mix(base,color,mask*smoothstep(.045,.31,power));
}

// 무기에 모인 기: 뽑기 직전에 네 갈래로 번쩍인다.
vec3 weaponGlint(vec3 base, vec2 delta, vec3 dye, float power, float time) {
  float ready = smoothstep(.6,.79,uCutProgress);
  float radius = (.04+.17*ready*ready)*smoothstep(.1,.9,power)*(1.+.1*sin(time*1.7));
  if (radius < .004) return base;
  vec2 p = turn2(-.42+.2*ready)*delta/radius;
  // 가로로 길게 뻗는 칼빛. 가운데만 작은 별로 도톰하다
  float star = pow(abs(p.x)*.62,.4)+pow(abs(p.y)*1.45,.4)-1.;
  float small = pow(abs(p.x+p.y)*1.9,.48)+pow(abs(p.x-p.y)*1.9,.48)-1.;
  float d = min(star,small);
  float aa = clamp(fwidth(d)*.6,.01,.2);
  vec3 c = mix(base,nib,1.-smoothstep(.09-aa,.09+aa,d));
  c = mix(c,dye,1.-smoothstep(-aa,aa,d));
  return mix(c,paperWhite,1.-smoothstep(-.2-aa,-.2+aa,d));
}

// 3D 손의 깊이로 소매·손가락을 가려 준다. 손등과 아래턱에는 명암을 두 단계로 나눠 넣는다.
vec3 chargeInk(vec3 c, vec2 tc, vec2 tile, vec2 delta, vec3 dye, float power, float palmZ, float seed) {
  if (power < .02 || dot(delta,delta) > .058) return c;
  int style = int(uCutClasses[int(seed)]); // CLASS_ORDER
  float beat = floor(uCutClock*28.+seed*5.);
  float sweepTime = uCutClock*19.+seed*2.5;
  float twitch = hash(beat+seed*41.)-.5;
  float unit = (.037+.047*power)*(1.+.08*twitch+.08*sin(sweepTime));
  vec2 q = delta/unit;
  vec2 px = vec2(.0036,0.)*tile.x;
  vec2 py = vec2(0.,.0036)*tile.y;
  float z = cutDist(tc);
  float left = cutDist(tc-px), right = cutDist(tc+px);
  float down = cutDist(tc-py), up = cutDist(tc+py);
  float aa = clamp(1./(min(uRes.x,uRes.y)*unit),.012,.048);
  float nearHand = 1.-smoothstep(palmZ-.025,palmZ+.025,z);
  // 3인의 주인공은 얼굴 바로 아래에서 두 손을 모은다: 포효하는 입까지 손의 명암이 번지지 않게 좁힌다
  float field = uCutN == 3. ? 1.-smoothstep(.07,.12,length(delta)) : 1.-smoothstep(.11,.205,length(delta));
  float edge = smoothstep(.016,.075,max(max(left,right),max(up,down))-z);
  if (z < 8. && field > .0) {
    // 이웃 면과의 깊이 차를 따라 손가락 경계는 먹색, 광원을 향한 면은 밝게.
    vec2 slope = clamp(vec2(left-right,down-up)*34.,vec2(-1.),vec2(1.));
    float facing = dot(slope,normalize(q+vec2(.0001)));
    float coat = smoothstep(.21,.45,facing)*(1.-edge);
    vec3 shadow = c*vec3(.84,.78,.84)+.05*dye;
    vec3 light = mix(c,mix(dye,paperWhite,.57),.58);
    vec3 cel = mix(shadow,light,coat);
    c = mix(c,mix(cel,nib,.72*edge),power*field);
  }
  // 검은 세 갈래의 참격, 활은 한쪽으로 길게 감기는 바람,
  // 지팡이는 불꽃, 성직자는 손을 받치는 완만한 붓획.
  float tilt = style==0 ? -.45 : style==1 ? .36 : style==2 ? .02 : -.13;
  vec2 p = turn2(tilt+.13*twitch+.21*sin(sweepTime))*q;
  vec2 sweep = p*vec2(.61,1.12);
  float phase = sin(beat*1.7);
  float back, front;
  if (style==2) {
    // 손 사이의 불길은 수염 앞으로, 양옆의 불씨는 손 뒤로.
    float x = p.x+.19*sin(3.9*p.y+phase)*p.y;
    float ember = abs(x)-.35+.32*abs(p.y+.13);
    float fork = abs(x-.39-.18*p.y)-.18+.24*abs(p.y-.05);
    front = min(ember,fork);
    back = abs(abs(p.x)-1.2+.21*p.y)-.24+.22*abs(p.y-.36-.25*phase);
  } else if (style==0) {
    back = brushHook(sweep-vec2(.06,.66),1.14,.19);
    front = brushHook(-sweep-vec2(.06,.40+.13*phase),.75,.21);
    front = min(front,brushHook(-sweep*vec2(1.18,1.)-vec2(-.16,.69),.8,.091));
    front = min(front,brushHook(-sweep*vec2(1.72,1.)-vec2(-.37,.89),.76,.05));
  } else if (style==1) {
    back = brushHook(sweep-vec2(.14,.71+.09*phase),1.48,.29);
    back = min(back,brushHook(sweep*vec2(.91,1.)-vec2(-.22,.98),1.43,.10));
    front = brushHook(-sweep-vec2(-.20,.46),1.38,.18);
  } else {
    back = brushHook(sweep*vec2(.78,1.)-vec2(.02,.51),.63,.14);
    front = brushHook(-sweep-vec2(-.03,.47),.49,.25);
    front = min(front,brushHook(-sweep*vec2(1.31,1.)-vec2(.21,.85+.10*phase),.84,.093));
  }
  vec3 behind = strokePaint(c,back,dye,aa);
  c = mix(c,behind,(1.-nearHand)*smoothstep(.02,.38,power));
  // 2인 컷인의 뒷사람은 앞손으로 기를 보낸다. 구체는 발사점에 하나만 둔다.
  if (uCutN == 3. && seed == 2.) c = weaponGlint(c,delta,dye,power,sweepTime);
  else if (uCutN != 2. || seed == 0.) {
    vec2 offset = uCutN == 2. ? vec2(-.032,-.012)*smoothstep(.43,.69,uCutProgress) : vec2(0.);
    c = chargeOrb(c,delta-offset,dye,power,nearHand,sweepTime);
  }
  c = mix(c,strokePaint(c,front,dye,aa),smoothstep(.12,.54,power));
  return c;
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
