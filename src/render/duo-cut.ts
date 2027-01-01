import type * as THREE from 'three';
import { DUO_THRUST } from '../spectacle';
import { CHARGE_INK } from './charge-ink';
import { CUT_NIGHT } from './cut-night';

/** 3인의 동료: 휘두르는 무기까지 담으려고 칸을 넓힌 배율 */
export const SIDE_GROW = 1.85;

// 두 실제 배우의 렌더 결과를 한 장에 합성한다. 뒤 용사의 투명도는 몸 전체에 한 번만 적용한다.
// 길이 단위는 화면의 짧은 변, 좌표 원점은 화면 가운데. 시간은 건너뛰기까지 반영한 컷인 진행률.
export const CUT_ART = /* glsl */ `
mat2 turn2(float a) { float c = cos(a), s = sin(a); return mat2(c,s,-s,c); }

// 배우마다 그림이 놓인 자리(그림 안의 왼쪽 아래 xy, 크기 zw)
uniform vec4 uSheet[4];
// 발동의 마지막 화면에 붙어 있는 정도, 주인공 칸 번호와 그 칸의 가로/세로, 물러나는 동안 칸을 넓힌 배율
uniform float uHug, uLeadAspect, uLeadGrow;
uniform int uLead;
${CUT_NIGHT}
// 발동의 마지막 화면이 세로로 담는 폭(m)
uniform float uHugSpan;
// 그 화면에서 등 뒤 불꽃의 반폭(m): 얼굴보다 멀리 있어 실제(.86)보다 좁게 보인다
#define HUG_FLAME .6

${CHARGE_INK}
/** 무기까지 담느라 둘레를 넓힌 칸의 배율 */
float growOf(int i) { return i == uLead || (uCutN == 3. && i == 2) ? uLeadGrow : uCutN == 3. ? ${SIDE_GROW.toFixed(2)} : 1.; }
/** 주인공 칸의 크기: 얼굴이 화면을 채운 데서 본래 크기 size로 물러난다. */
vec2 leadBox(float size, int i) {
  if (i != uLead) return vec2(size)*growOf(i);
  float full = uRes.y/min(uRes.x,uRes.y)*1.1;
  float h = exp2(mix(log2(size),log2(full),uHug))*uLeadGrow;
  return vec2(h*uLeadAspect,h);
}

vec3 portrait(vec3 bg, vec2 uv, float slot, vec3 tint, float opacity, vec2 palm, float depth, vec3 dye, float power) {
  vec2 box = min(uv, 1.0 - uv);
  if (min(box.x, box.y) <= 0.0 || opacity <= 0.0) return bg;
  float veil = uCutN == 2.0 ? slot : 0.0;
  bool lead = int(slot) == uLead;
  float hug = lead ? uHug : 0.0;
  vec4 sheet = uSheet[int(slot)];
  vec2 tile = sheet.zw;
  // 다른 배우의 칸을 샘플링하면 세로 화면에 가느다란 가로선이 생긴다.
  vec2 tc = sheet.xy + clamp(uv,0.012,0.988) * tile;
  vec4 body = texture2D(uCutTex, tc);
  vec2 d = tile * 0.005;
  float edge = max(texture2D(uCutTex,tc+d).a, texture2D(uCutTex,tc-d).a);
  edge = max(edge, max(texture2D(uCutTex,tc+vec2(d.x,-d.y)).a,texture2D(uCutTex,tc+vec2(-d.x,d.y)).a));
  float weight = opacity * smoothstep(.015, mix(mix(.17, .042, veil),.03,hug), uv.y)
    * smoothstep(0.012, 0.034, min(box.x,box.y));
#ifdef EDIT_BOARD
  if (body.a*weight > .18) picked = 1.+slot;
#endif
  vec3 f = toSRGB(body.rgb / max(0.01,body.a));
  f = mix(f, f*f*(3.0-2.0*f), 0.35);
  // 동료는 한 걸음 뒤에서 제 색의 역광을 받는다.
  f = mix(f, f*(.72+.28*tint)+tint*.05, veil*.22);
  // 발동 장면의 어둑한 빛에서 시작해 카메라가 물러나며 밝아진다.
  f *= mix(vec3(1.),vec3(.87,.8,.76),hug);
  f += tint * (0.08 + veil * 0.09) * (1.0-uv.y);
  // 뒤 영웅의 반투명한 부분에는 집중선 대신 단색 역광을 비춘다.
  bg = mix(bg, tint*.62, veil*body.a*smoothstep(0.,.76,opacity));
  bg = mix(bg, mix(tint + 0.45, uBlaze[3], hug), edge * (1.0-body.a) * weight);
  vec3 c = mix(bg, f, body.a * weight);
  return chargeInk(c,tc,tile,(uv-.5-palm)*(lead ? vec2(uLeadAspect,1.) : vec2(1.))*growOf(int(slot)),dye,power*weight,depth,slot);
}

`;

const step01 = (a: number, b: number, v: number): number => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

const jitter = (n: number): number => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
/** 2인이 함께 외치며 고조되는 정도 0..1(컷인 진행 t). 손을 당기기 직전에 가장 크다. */
export const duoBuild = (t: number): number => Math.min(1, Math.max(0, (t - .5) / (DUO_THRUST.pull - .5))) ** 1.5;

/**
 * 2인 컷인에서 앞 영웅의 칸: 가운데(화면 짧은 변 = 1, 화면 가운데가 원점)와 크기. 셰이더와 cut-beam.ts가 같은 값을 쓴다.
 * hand: 칸 속 오른손의 가로 자리, frame: 콘티의 옮김·크기.
 */
export function duoFront(t: number, w: number, h: number, hand: number, hug: number, frame: THREE.Vector4, out: THREE.Vector3): THREE.Vector3 {
  const aspect = w / h, short = Math.min(w, h);
  const tall = step01(1, 1.95, 1 / aspect), wide = step01(1, 1.72, aspect);
  const enter = step01(.13, .43, t), press = step01(.43, .69, t), hit = Math.sin(Math.PI * step01(.68, .81, t));
  const pull = step01(DUO_THRUST.pull, DUO_THRUST.push, t), push = step01(DUO_THRUST.push, DUO_THRUST.out + .012, t);
  let x = .218 + .066 * wide - (.051 - .029 * wide) * enter - (.21 + .045 * wide) * (1 - enter) - .018 * press + .012 * hit;
  let y = -.092 - .026 * tall - (.103 + .047 * tall) * enter + .008 * press + .006 * hit;
  // 팔을 짧게 내민 자세에서는 몸도 함께 조금 더 다가간다.
  x -= Math.min(.045, Math.max(0, hand + .13)) * press * wide;
  // 몸을 낮춰 당겼다가 렌즈로 달려든다
  y += -.03 * pull * (1 - push) + .075 * push;
  // 함성이 끝날 때까지 쉬지 않고 다가가며 떨림도 커진다. 커지는 만큼 들어 올려 손의 기탄이 화면 아래로 밀려나지 않게 한다
  const build = duoBuild(t), tick = Math.floor(t * 62), shiver = .015 * build * (1 - push);
  x += (jitter(tick) - .5) * shiver;
  y += (jitter(tick + 40.7) - .5) * shiver + .06 * build;
  const size = (1.22 + .175 * wide + .045 * tall - .23 * enter + .27 * press + .22 * build - .09 * pull * (1 - push) + .2 * push) * frame.z;
  return out.set((x + frame.x * w / short) * (1 - hug), (y + frame.y * h / short) * (1 - hug), size);
}

export const DUO_SHADER = /* glsl */ `
// 앞 영웅의 칸: 가운데와 크기(duoFront)
uniform vec3 uFront;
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
  float build = pow(clamp((t-.5)/(${DUO_THRUST.pull}-.5),0.,1.),1.5);
  float fire = smoothstep(.845,.9,t);
  float hit = sin(3.14159*smoothstep(.68,.81,t));
  vec3 a = uCutCol[0], b = uCutCol[1];
  vec3 hot = uBlaze[0], warm = uBlaze[1], deep = uBlaze[2];
  vec3 cold = mix(b,vec3(1.),.22);
  vec3 ink = mix(vec3(.04,.02,.08),uBlaze[3],.45);
  float frontSize = uFront.z;
  float rearSize = 1.49 + .13*wide + .16*tall + .24*press + .16*build;
  vec2 front = uFront.xy;
  vec2 canvasSize = uRes/min(uRes.x,uRes.y);
  mat2 turn = turn2(uFrame[0].w);
  vec2 frontBox = leadBox(frontSize,0);
  vec2 palm = front + turn*(uSquadHands[0].xy*frontBox);
  vec2 joint = palm + vec2(-.032,-.012)*press*frontSize;
  // 뒤 영웅은 정면을 유지한 채 실제 손 위치에 맞춰 이동한다. 회전은 콘티 값만 적용한다.
  vec2 grip = mix(uSquadHands[1].xy, uSquadHands[1].zw, .63);
  vec2 home = vec2(-.134-.024*wide+.104*tall,.105+.155*tall-.035*press);
  vec2 contact = joint - grip*rearSize - vec2(.061,0.);
  vec2 rear = mix(home,clamp(contact,home-vec2(.019,.024),home+vec2(.026,.018)),press);
  float tick = floor(cutSeconds()*24.);
  rear += (vec2(hash(tick),hash(tick*1.7+3.))-.5)*.011*build - vec2(.02,.03)*build;
  // 동료는 화면 밖에서 뛰어들어 곁에 선다
  float leap = pow(1.-clamp((t-.17)/.17,0.,1.),3.);
  rear -= vec2(1.15+.5*wide,.12)*leap;
  rear += uFrame[1].xy*canvasSize;
  mat2 lean = turn2(uFrame[1].w);
  rearSize *= uFrame[1].z;
  vec2 q = p-joint;
  float r = length(q);
  float theta = atan(q.y,q.x);
  float ray = (theta/6.2831853+.5)*196.;
  float seed = hash(floor(ray));
  float streak = smoothstep(.13,.96,fract(seed*8.+r*.87+uCutClock*(2.3+seed)));
  float edge = smoothstep(.18,.89,r);
  float stripe = 1.-smoothstep(.012,.19+edge*.25,abs(fract(ray)-.5));
  // 발동 장면의 밤과 불꽃이 그대로 이어지고, 동료의 불꽃이 곁에서 솟아 하나로 번진다.
  vec3 sky = cutNight(uv,warm);
  float surge = 1.+.35*press;
  sky = blaze(sky,p,rear-vec2(0.,1.02*rearSize),.42*rearSize*surge,2.5*rearSize*surge,step(.17,t)*1.12,4.7,hot,warm,deep,ink);
  float near = exp2(mix(log2(.41*frontSize),log2(HUG_FLAME/uHugSpan),uHug));
  sky = blaze(sky,p,front-vec2(0.,1.29*near),near*surge,5.*near*surge,.92+.3*press,0.,hot,warm,deep,ink);
  // 집중선은 모두 인물 뒤에, 화면 가장자리에서만 그린다.
  sky = mix(sky,hot,stripe*edge*(.2+.7*streak)*step(.45,seed)*(1.-uHug)*(.35+.65*load));
  float punch = smoothstep(.34,.64,t);
  float angle = theta/6.2831853+.5;
  float lines = duoInk(angle,r,213.,17.,press) + .79*duoInk(angle,r,373.,41.,press);
  vec3 paper = mix(mix(hot,vec3(1.),.4+hit*.4),warm,smoothstep(.25,1.05,r));
  vec3 burst = mix(paper,ink,clamp(lines,0.,1.));
  sky = mix(sky,burst,punch*(.65+.34*smoothstep(.13,.45,r)));
  vec2 frame = abs(uv-.5)*2.;
  float rim = smoothstep(.69,.99,max(frame.x,frame.y));
  sky = mix(sky,ink,.35*rim*punch*min(lines,1.));
  vec3 flame = mix(a,cold,.5+.5*sin(theta*2.+uCutClock*13.-r*10.));
  sky += hot*hit*.09*stripe*edge + (.32+flame)*fire*stripe*(.24+streak);
  vec3 c = portrait(sky,(p-rear)*lean/rearSize+.5,1.,cold,step(.17,t),
                    grip,min(uPalmDepth[1].x,uPalmDepth[1].y),cold,0.);     // 받쳐 주는 사람의 손에는 기가 없다
  return portrait(c,(p-front)*turn/frontBox+.5,0.,a,1.,uSquadHands[0].xy,
                  uPalmDepth[0].x,a,load*(1.+.5*build+.18*build*sin(cutSeconds()*38.))*(1.-fire));
}`;
