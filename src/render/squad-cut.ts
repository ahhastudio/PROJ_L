import { SQUAD_CUT } from '../spectacle';

export const GUARDIAN_ENTRY = SQUAD_CUT.guardian;
export const GUARDIAN_PUNCH = GUARDIAN_ENTRY + .136;
export const SQUAD_SHADER = /* glsl */ `
float squadFlash(float t) {
  return smoothstep(${GUARDIAN_ENTRY}-.026,${GUARDIAN_ENTRY},t) * (1.-smoothstep(${GUARDIAN_ENTRY},${GUARDIAN_ENTRY}+.031,t));
}

bool joinedSquad(float t) {
  return t >= ${GUARDIAN_ENTRY} && all(greaterThan(uCutAppear,vec4(.5)));
}

vec3 guardianRays(vec2 p, float slot, vec3 col, float t, float charge, float shout, float breath, float rush, float launch) {
  int i = int(slot);
  vec3 ink = vec3(.055,.029,.104);
  vec2 q = p-vec2(0.,mix(-.12,.04,shout));
  float a = atan(q.y,q.x);
  float r = length(q);
  float ray = floor((a/6.283185+.5)*124.);
  float seed = hash(ray+17.*slot);
  float streak = smoothstep(.16,.98,fract(seed*7.+r*.92-t*(2.4+2.*seed)));
  float dots = 1.-smoothstep(.14,.28,length(fract(turn2(.57)*p*55.)-.5));
  vec3 c = ink+col*(.48+.38*step(.56,seed)-.16*dots+streak*(.24+.64*charge));
  c += (col+.43)*(.36+.53*shout)*exp(-1.87*r);
  c += vec3(1.,.92,.66)*step(.86,seed)*streak*smoothstep(.27,.73,r);
  c *= 1.-.49*breath;
  // 신수가 앞으로 치고 나올 때 각 칸의 중심에서 잉크 파편과 공기 고리가 퍼진다.
  if (launch > 0.) {
    float radius = .10 + .84*rush;
    float band = abs(r - radius - .024*sin(a*9.+slot));
    float burst = smoothstep(.09,.3,rush) * (1.-smoothstep(.74,1.,rush));
    float bolt = smoothstep(.12+.28*seed,.51+.33*seed,r) * step(.62,seed);
    float travel = fract(seed*3.+r*.82-rush*1.53);
    c = mix(c,ink,.72*bolt*launch*(1.-travel));
    c += (uSquadLight[i]+.48)*launch*bolt*smoothstep(.48,.96,travel);
    c = mix(c,vec3(1.,.99,.89),burst*(1.-smoothstep(.012,.038,band)) * step(.28,seed));
  }
  return c;
}

// 비스듬히 열린 칸의 테두리보다 신수를 앞에 그려 발톱과 날개가 밖으로 뻗게 한다.
vec4 soloCut(vec4 acc, vec2 uv, float aspect, float t) {
  float rush = smoothstep(0.,.65,t);
  float enter = smoothstep(0.,.18,t);
  float leave = smoothstep(.72,1.,t);
  vec2 local = uv - vec2(.5,.63-.08*rush);
  vec2 p = local * vec2(max(aspect,1.),max(1.,1./aspect));
  float slash = local.y - .12*local.x;
  float edge = (.16+.074*rush)*enter*(1.-leave)-abs(slash);
  vec3 col = uCutCol[0];
  vec3 c = guardianRays(p,0.,col,${GUARDIAN_ENTRY}+.21*t,1.,1.,0.,rush,1.-leave);
  c = mix(vec3(.055,.029,.104),c,smoothstep(.005,.011,edge));
  c += (uSquadLight[0]+.48)*exp(-abs(edge-.016)*270.);
  acc = over(acc,min(c,vec3(1.)),smoothstep(-.003,.003,edge)*enter*(1.-leave));
  // 좁은 화면에서는 날개가 렌더 타깃 끝에 닿아도 화면 안쪽에 잘린 단면이 생기지 않는다.
  float scale = mix(1.04,.78+.17*rush,smoothstep(.7,1.2,aspect));
  vec2 size = vec2(aspect,1.);
  vec2 tc = ((local-uFrame[0].xy)*size)*turn2(uFrame[0].w)/size/((scale+.44*leave)*uFrame[0].z)+.5;
  vec4 actor = texture2D(uCutTex,clamp(tc,0.,1.));
  float mask = 1.-smoothstep(.485,.5,max(abs(tc.x-.5),abs(tc.y-.5)));
  vec3 body = toSRGB(actor.rgb/max(.01,actor.a));
  body = mix(body,uSquadLight[0]+.4,.6*leave);
  return over(acc,body,actor.a*mask*enter*(1.-leave));
}

vec3 squadCut(vec2 uv, float aspect, float t) {
  vec2 cell = floor(uv * 2.);
  float slot = cell.x + 2.*(1.-cell.y);
  int i = int(slot);
  vec2 local = fract(uv*2.)-.5;
  vec2 p = local * vec2(max(aspect,1.),max(1.,1./aspect));
  vec3 col = uCutCol[i];
  vec3 ink = vec3(.055,.029,.104);
  float breath = smoothstep(.21,.34,t) * (1.-smoothstep(.37,${SQUAD_CUT.eyes},t));
  float shout = smoothstep(${SQUAD_CUT.eyes},${SQUAD_CUT.cry},t);
  float cry = shout * (1.-smoothstep(.50,.60,t));
  float charge = smoothstep(.14,.38,t);
  float activePanel = appearOf(i);
  float beast = activePanel * step(${GUARDIAN_ENTRY}, t);
  float rush = smoothstep(${GUARDIAN_ENTRY},${GUARDIAN_PUNCH},t);
  float launch = beast*(1.-smoothstep(${GUARDIAN_PUNCH},.98,t));
  vec2 q = p-vec2(0.,mix(-.12,.04,shout));
  float a = atan(q.y,q.x);
  float r = length(q);
  // 발동 장면의 밤과 불꽃으로 시작해, 함성과 함께 네 칸이 저마다의 색으로 터진다.
  float hug = i == uLead ? uHug : 0.;
  vec3 flare = mix(mix(col,uSquadLight[i],.25),uBlaze[1],hug);
  vec3 c = cutNight(local+.5,flare);
  float near = exp2(mix(log2(.6),log2(HUG_FLAME/uHugSpan),hug));
  c = blaze(c,p,vec2(0.,-1.29*near),near*(1.+.12*charge),5.*near,.92+.2*charge,slot*3.1,mix(mix(col,vec3(1.,.98,.9),.74),uBlaze[0],hug),
            flare,mix(col*.52,uBlaze[2],hug),mix(ink,uBlaze[3],hug));
  c *= 1.-.16*breath;
  c = mix(c,guardianRays(p,slot,col,uCutClock,charge,shout,breath,rush,launch),max(shout,beast));
  float ray = floor((a/6.283185+.5)*124.);
  float seed = hash(ray+17.*slot);
  // 가로는 얼굴에 더 바짝 붙고, 세로는 양쪽 볼까지 프레임 안에 둔다.
  float zoom = smoothstep(.98,1.6,aspect)*.41 + .055;
  float scale = mix(1.18+.07*charge+zoom*shout+.04*cry,1.09+.19*rush,beast);
  vec2 frame = i == uLead ? leadBox(scale,i) : vec2(scale);
  vec2 point = p + vec2(.005*sin(157.*uCutClock+slot),.007*cos(173.*uCutClock+slot))*cry;
  point = mix(point, local, beast);
  if (!joinedSquad(t)) {
    vec2 size = vec2(max(aspect,1.),max(1.,1./aspect));
    vec2 unit = mix(vec2(1.),size,beast);
    point = ((point*unit-uFrame[i].xy*size)*turn2(uFrame[i].w))/unit/uFrame[i].z;
  }
  float faceY = .5+.04*(1.-max(shout,beast))*(i == uLead ? (1.-hug)/uLeadGrow : 1.);
  if (!joinedSquad(t)) {
    vec2 core = .5*(uSquadHands[i].xy+uSquadHands[i].zw);
    float power = smoothstep(.04+.012*slot,.29,t)*(1.-shout)*(1.-beast);
    vec3 dye = mix(uSquadLight[i],col,.23);
    vec3 portraitColor = portrait(c,point/frame+vec2(.5,faceY),slot,col,1.,core,
                                  min(uPalmDepth[i].x,uPalmDepth[i].y),dye,power);
    c = mix(portraitColor, c, beast*smoothstep(.04,.31,uCutOut));
  }
  // 함성 순간의 잉크 집중선. 눈·입이 있는 중앙은 비운다.
  float impact = shout*(1.-smoothstep(.61,${GUARDIAN_ENTRY},t));
  float lineStart = .36 + .18*seed + .05*sin(uCutClock*49.+ray);
  float inkRay = smoothstep(lineStart,lineStart+.2,r)*step(.68,seed);
  c = mix(c,ink,.82*impact*inkRay);
  c += impact*(.8+.2*col)*step(.84,seed)*smoothstep(lineStart+.08,lineStart+.32,r);
  float edge = min(.5-abs(local.x),.5-abs(local.y));
  float line = min(abs(uv.x-.5)*aspect,abs(uv.y-.5))*max(1.,1./aspect);
  c += (col+.33)*(cry+.54*charge)*exp(-edge*15.)*(1.-hug);
  // 주인공 얼굴이 화면을 채우는 동안에는 칸의 금이 보이지 않는다
  float seam = 1.-smoothstep(.55,.95,uHug);
  c = mix(c,ink,seam*(1.-smoothstep(.006,.009,line)));
  c += seam*(col+.5)*exp(-line*390.);
  if (!joinedSquad(t)) c = mix(c,mix(uSquadLight[i],vec3(1.),.82),squadFlash(t)*(.16+.84*activePanel));
  float center = length((uv-.5)*uRes/min(uRes.x,uRes.y));
  c += (col+.43)*smoothstep(.75,1.,t)*exp(-center*6.);
  return min(c,vec3(1.));
}
`;
