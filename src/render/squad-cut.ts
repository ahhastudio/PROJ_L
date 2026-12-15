// 좌상단에서 우하단까지 외침을 이어받고, 열린 신수가 같은 칸에서 앞으로 뛰쳐나온다.
export const GUARDIAN_ENTRY = .58;
export const SQUAD_SHADER = /* glsl */ `
// 각 손에 불꽃이 감기다가 두 손 사이에서 한 점으로 뭉친다.
vec3 palmLight(vec3 bg, vec2 v, vec3 tint, float t, float power) {
  float d = length(v);
  float r = .018 + power*.058;
  float a = atan(v.y,v.x);
  float core = 1.-smoothstep(.42,1.,d/r);
  float rim = 1.-smoothstep(.015,.12,abs(d/r-1.-.08*sin(6.*a-28.*t)));
  float spark = pow(max(0.,cos(7.*a+22.*t+13.*d)),14.) * smoothstep(.68,.98,fract(d*5.+t*6.));
  vec3 shell = tint*tint;
  vec3 shade = vec3(.09,.04,.17) + shell*.21;
  float veil = (1.-smoothstep(1.04,1.68,d/r)) * smoothstep(.08,.58,power);
  vec3 orb = mix(shade, shell, 1.-smoothstep(.88,1.17,d/r));
  orb += rim*.48 + core*core*.95;
  return mix(bg, orb, veil) + power * tint * (.29*exp(-d/r) + spark*exp(-d*4.));
}

bool joinedSquad(float t) {
  return t >= ${GUARDIAN_ENTRY} && all(greaterThan(uCutAppear,vec4(.5)));
}

vec3 squadCut(vec2 uv, float aspect, float t) {
  vec2 cell = floor(uv * 2.);
  float slot = cell.x + 2.*(1.-cell.y);
  int i = int(slot);
  vec2 local = fract(uv*2.)-.5;
  vec2 p = local * vec2(max(aspect,1.),max(1.,1./aspect));
  vec3 col = uCutCol[i];
  vec3 ink = vec3(.055,.029,.104);
  float shout = smoothstep(.08,.19,t-.032*slot);
  float cry = sin(3.14159*smoothstep(.085,.33,t-.032*slot));
  float charge = smoothstep(.4,.8,t);
  float change = smoothstep(.51,.65,t);
  float pop = sin(change*3.14159);
  float activePanel = appearOf(i);
  float beast = activePanel * step(${GUARDIAN_ENTRY}, t);
  float rush = smoothstep(.58,1.22,t);
  vec2 q = p-vec2(0.,-.12);
  float a = atan(q.y,q.x);
  float r = length(q);
  float ray = floor((a/6.283185+.5)*124.);
  float seed = hash(ray+17.*slot);
  float streak = smoothstep(.16,.98,fract(seed*7.+r*.92-t*(2.4+2.*seed)));
  float dots = 1.-smoothstep(.14,.28,length(fract(turn2(.57)*p*55.)-.5));
  vec3 c = ink+col*(.48+.38*step(.56,seed)-.16*dots+streak*(.24+.64*charge));
  c += (col+.43)*(.36+.53*shout)*exp(-1.87*r);
  c += vec3(1.,.92,.66)*step(.86,seed)*streak*smoothstep(.27,.73,r);
  float scale = mix(1.18+.09*shout+.09*cry+.05*charge,1.09+.26*rush,beast);
  vec2 point = p + vec2(.009*sin(157.*t+slot),.012*cos(173.*t+slot))*cry;
  point = mix(point, local, beast);
  float faceY = mix(.54,.5,beast);
  if (!joinedSquad(t)) {
    vec3 portraitColor = portrait(c,point/scale+vec2(.5,faceY),slot,col,1.);
    c = mix(portraitColor, c, beast*smoothstep(.04,.31,uCutOut));
  }
  if (beast < .5) {
    vec4 hands = (uSquadHands[i] - vec4(0.,faceY-.5,0.,faceY-.5)) * scale;
    vec3 glow = uSquadLight[i];
    float power = smoothstep(.07+.018*slot,.32,t);
    float fuse = smoothstep(.26,.52,t);
    vec2 core = (hands.xy + hands.zw) * .5;
    float flame = power * (.68 - .56*fuse);
    c = palmLight(c,point-hands.xy,glow,t,flame);
    c = palmLight(c,point-hands.zw,glow,t,flame);
    c = palmLight(c,point-core,glow,t,fuse*(1.+.14*sin(t*72.)));
    vec2 v = point-core;
    c += glow * fuse * exp(-abs(v.y)*156.-abs(v.x)*5.);
  }
  float edge = min(.5-abs(local.x),.5-abs(local.y));
  float line = min(abs(uv.x-.5)*aspect,abs(uv.y-.5))*max(1.,1./aspect);
  c += (col+.33)*(cry+.54*charge)*exp(-edge*15.);
  c = mix(c,ink,1.-smoothstep(.006,.009,line));
  c += (col+.5)*exp(-line*390.);
  c += vec3(1.,.95,.85)*pop*(.25+.85*activePanel);
  float center = length((uv-.5)*uRes/min(uRes.x,uRes.y));
  c += (col+.43)*smoothstep(.75,1.,t)*exp(-center*6.);
  return min(c,vec3(1.));
}
`;
