import { Vector4 } from 'three';
import { SQUAD_CUT, cutActTime } from '../spectacle';

export const GUARDIAN_ENTRY = SQUAD_CUT.guardian;
export const GUARDIAN_PUNCH = GUARDIAN_ENTRY + .136;

/** 4인 컷인의 길이(초). 시간표(spectacle.ts)의 마지막 초와 같다. */
export const SQUAD_SECONDS = 2.75;
/** 동작 진행 → 컷인이 시작된 뒤 흐른 실제 초 */
export const squadSeconds = (act: number): number => cutActTime(4, act) * SQUAD_SECONDS;
const LOCK = squadSeconds(SQUAD_CUT.eyes), CRY = squadSeconds(SQUAD_CUT.cry);

/**
 * 네 칸의 박자(실제 초). 어느 순간에도 멈춘 칸이 없게 박자가 꼬리를 문다.
 * land: 동료의 칸이 하나씩 내리꽂힌다. surge: 한 바퀴 돌며 저마다 기를 키운다. lock: 넷이 함께 노려본다.
 * roar: 주인공부터 차례로 포효한다. pound: 넷이 함께, 점점 잦게 렌즈로 들이민다. burst: 신수가 칸을 찢고 나온다.
 * ram: 터진 뒤 신수가 차례로 렌즈를 들이받는다. charge: 넷이 함께 한 번 더(터진 뒤 흐른 초).
 */
export const SQUAD_BEATS = {
  land: [.26, .39, .52],
  surge: [.6, .7, .8, .9],
  lock: LOCK,
  roar: [CRY, CRY + .06, CRY + .12, CRY + .18],
  pound: [1.5, 1.64, 1.76],
  burst: squadSeconds(GUARDIAN_ENTRY),
  ram: [.25, .35, .45, .55], charge: .68,
} as const;
/** 칸이 화면 밖에서 날아드는 시간(초)과 거리(화면 = 1) */
const FLIGHT = .17, TRAVEL = .64;

/** 네 칸의 배치. 셰이더와 얼굴 카메라가 같은 값을 쓴다. */
export interface SquadLayout {
  /** 칸마다 그림의 가운데 xy(화면 = 1), 배율(본래 칸 = 2), 기울기 */
  cell: Vector4[];
  /** 칸마다 제자리까지 남은 거리 xy, 부딪힌 번쩍임, 날아드는 빠르기 */
  gate: Vector4[];
  /** 칸마다 얼굴로 다가선 정도(1을 넘겼다 돌아온다), 기의 크기, 기의 맥동(신수가 나온 뒤에는 들이받는 힘), 숨죽인 어둠 */
  beat: Vector4[];
  /** 칸금이 만나는 점 xy, 세로 금과 가로 금의 기울기 */
  joint: Vector4;
  /** 렌즈로 밀고 드는 정도, 칸금이 달아오른 정도, 집중선이 흐른 양, 신수가 터져 나온 뒤 흐른 초 */
  drive: Vector4;
}
const four = (): Vector4[] => Array.from({ length: 4 }, () => new Vector4());
export const squadLayout = (): SquadLayout => ({ cell: four(), gate: four(), beat: four(), joint: new Vector4(.5, .5, 0, 0), drive: new Vector4() });

const ramp = (x: number, a: number, b: number): number => Math.min(1, Math.max(0, (x - a) / (b - a)));
const ease = (x: number, a: number, b: number): number => { const k = ramp(x, a, b); return k * k * (3 - 2 * k); };
/** 타격: 0에서 튀어 올라 fade초에 걸쳐 스러진다. */
const hit = (age: number, rise: number, fade: number): number => age <= 0 ? 0 : Math.min(1, age / rise) * Math.exp(-age / fade);
/** 부딪힌 칸이 지나쳤다가 되돌아온다. */
const spring = (age: number): number => age <= 0 ? 0 : Math.sin(age * 40) * Math.exp(-age / .075);
/** 주인공에게서 한 바퀴 도는 차례(칸 번호 ^ 주인공 번호 → 차례) */
const ROUND = [0, 1, 3, 2] as const;
export const squadTurn = (slot: number, lead: number): number => ROUND[slot ^ Math.max(0, lead)];

/** 동작 진행 t의 배치. lead: 주인공의 칸(-1이면 없음), hug: 발동의 마지막 화면에 붙어 있는 정도, joined: 네 신수가 모두 깨어 있다. */
export function layoutSquad(t: number, lead: number, hug: number, aspect: number, joined: boolean, out: SquadLayout): SquadLayout {
  const s = squadSeconds(t), base = Math.max(0, lead), { land, surge, roar, pound, burst, ram, charge } = SQUAD_BEATS;
  const dx = (i: number): number => i & 1 ? 1 : -1, dy = (i: number): number => i < 2 ? 1 : -1;
  const age = s - burst, push = ramp(s, roar[1], burst) ** 1.2 * (age > 0 && joined ? Math.exp(-age / .12) : 1);
  // 신수가 다 깨지 않았으면 남은 영웅이 신수의 박자에 맞춰 계속 들이민다
  const kick = age < 0 ? pound.reduce((sum, at) => sum + hit(s - at, .02, .07), 0) : joined ? 0 : [0, .22, ...ram.slice(2), charge].reduce((sum, at) => sum + hit(age - at, .02, .09), 0);
  let x = .5, y = .5, up = .045 * ease(s, .2, .5) + .016 * Math.sin(s * 5.3), across = -.032 * ease(s, .3, .55) + .012 * Math.sin(s * 4.1 + 1);

  // 칸이 꽂힐 때마다 칸금이 밀렸다가 튕겨 돌아온다. 날아드는 동안 그 칸의 금은 더 기울어 있다.
  // 옆 칸, 위아래 칸, 맞은편 칸의 차례. 세로 화면에서는 아직 큰 주인공의 얼굴을 덮지 않게 위아래 칸이 먼저 온다
  land.forEach((at, n) => {
    const r = aspect < 1 && n < 2 ? 1 - n : n, i = base ^ (r + 1), k = spring(s - at), fly = ramp(s, at - FLIGHT, at) * (s < at ? 1 : 0), far = s < at ? 1 - fly : 0;
    const h = r !== 1 ? -dx(i) : 0, v = r !== 0 ? -dy(i) : 0;
    x += h * .05 * k; y += v * .06 * k;
    if (r === 0) up += .24 * far - .07 * k;
    if (r === 1) across += -.2 * far + .06 * k;
    if (r === 2) { up -= .06 * k; across += .05 * k; }
    out.gate[i].set(h ? -h * TRAVEL * (.6 * far + .4 * far * far) : 0, v ? -v * TRAVEL * (.6 * far + .4 * far * far) : 0,
      Math.max(0, .9 * Math.exp(-Math.max(0, s - at) / .075)) * (s < at ? 0 : 1), s < at ? ramp(s, at - FLIGHT, at - .5 * FLIGHT) : Math.exp(-(s - at) / .03));
  });
  out.gate[base].set(0, 0, 0, 0);

  // 기를 모으는 동안 칸금이 한 바퀴 돌며 차례인 영웅의 칸을 키운다
  const round = surge.reduce((sum, at) => sum + ease(s, at - .06, at + .03), -1);
  const from = Math.atan2(-dy(base), -dx(base)), turn = dx(base) === dy(base) ? 1 : -1;
  const wide = .085 * ease(s, .54, .62) * (1 - ease(s, .96, LOCK + .01));
  x += wide * Math.cos(from + turn * Math.max(0, round) * Math.PI / 2);
  y += wide * Math.sin(from + turn * Math.max(0, round) * Math.PI / 2);

  for (let i = 0; i < 4; i++) {
    const c = squadTurn(i, lead), ki = s - surge[c], cry = s - roar[c], side = dx(i) * dy(i);
    // 포효한 칸이 이웃을 밀어낸다
    const blow = hit(cry, .02, .1);
    x -= dx(i) * .055 * blow; y -= dy(i) * .055 * blow;
    up += side * .05 * blow; across -= side * .035 * blow;
    out.beat[i].set(
      .5 * ease(s, LOCK - .075, LOCK) + .16 * hit(s - LOCK, .015, .09) + (cry > 0 ? .28 + .62 * hit(cry, .03, .1) : 0) + .22 * kick,
      .3 * ramp(s, .2, 1) + .5 * ease(ki, 0, .07) + .2 * ramp(s, 1, 1.1),
      hit(ki, .02, .12) + .16 * ease(s, .35, .6) * (.5 + .5 * Math.sin(s * 27 + i * 1.9)),
      ease(s, LOCK + .02, LOCK + .09) * (cry < 0 ? 1 : 0),
    );
    if (cry > 0) out.gate[i].z = Math.max(out.gate[i].z, Math.exp(-cry / .07));
    out.cell[i].w = side * (.03 * ease(s, .3, .6) + .02 * Math.sin(s * 6 + i * 1.7) * ease(s, .4, .7) + .07 * hit(ki, .03, .1)
      - .05 * ease(s, LOCK - .06, LOCK) + .2 * blow - .07 * kick + push * (.13 + .05 * Math.sin(s * 19 + i * 1.3))) + (i === base ? 0 : dx(i) * .5 * Math.hypot(out.gate[i].x, out.gate[i].y));
  }
  // 터지기 직전까지 떨림이 커지다가, 터진 뒤에는 금이 통째로 돌아간다
  const tremble = .002 * ease(s, roar[0], roar[3]) * (age < 0 ? 1 : 0) + .009 * push + .008 * kick;
  x += tremble * Math.sin(s * 97); y += tremble * Math.sin(s * 83 + 2);
  const spin = joined && age > 0 ? .3 * (1 - Math.exp(-age / .5)) : 0;
  if (age > 0) {
    const rest = joined ? 1 : Math.exp(-age / .1);
    up *= rest; across *= rest;
    x = .5 + (x - .5) * rest; y = .5 + (y - .5) * rest;
  }
  if (joined && age > 0) for (let i = 0; i < 4; i++) {
    const blow = out.beat[i].z = hit(age - ram[squadTurn(i, lead)], .035, .1) + hit(age - charge, .04, .12), side = dx(i) * dy(i);
    x -= dx(i) * .05 * blow; y -= dy(i) * .06 * blow; up += side * .05 * blow; across -= side * .04 * blow;
  }
  up += spin; across += spin;
  out.joint.set(x, y, up, across);

  const sx = Math.max(1, aspect), sy = Math.max(1, 1 / aspect), cos = Math.cos(.2 * spin), sin = Math.sin(.2 * spin);
  for (let i = 0; i < 4; i++) {
    const cx = i & 1, cy = i < 2 ? 1 : 0, h = i === lead ? hug : 0, gate = out.gate[i], cell = out.cell[i];
    const grow = 2 * Math.sqrt(Math.abs(cx - x) * Math.abs(cy - y));
    const px = ((x + cx * (1 - h)) / (2 - h) - .5) * sx, py = ((y + cy * (1 - h)) / (2 - h) - .5) * sy;
    cell.set(.5 + (px * cos - py * sin) / sx + gate.x, .5 + (px * sin + py * cos) / sy + gate.y, (2 - h) / grow, cell.w * (1 - h));
  }
  const run = s - CRY + .03;
  out.drive.set(push, ease(s, roar[3], burst) ** 2 * (age < 0 ? 1 : Math.exp(-age / .08)), .45 * s + (run <= 0 ? 0 : run < .75 ? .8 * run * run : .45 + 1.2 * (run - .75)), age);
  return out;
}

export const SQUAD_SHADER = /* glsl */ `
uniform vec4 uCell[4], uGate[4], uBeat[4], uJoint, uDrive;
const vec3 squadInk = vec3(.055,.029,.104);

bool joinedSquad(float t) {
  return t >= ${GUARDIAN_ENTRY} && all(greaterThan(uCutAppear,vec4(.5)));
}

vec3 guardianRays(vec2 p, float slot, vec3 col, float t, float charge, float shout, float breath, float rush, float launch) {
  int i = int(slot);
  vec3 ink = squadInk;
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
    float burst = smoothstep(.09,.3,rush) * (1.-smoothstep(.74,1.,rush)) * step(uCutN,1.5);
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

// 이 자리를 덮는 칸. 주인공의 칸이 바닥에 깔리고 나중에 꽂힌 칸일수록 위에 놓인다. 칸금까지의 거리는 squadLine(짧은 변 = 1).
float squadLine;
int squadSlot(vec2 uv, vec2 unit) {
  int base = max(uLead,0);
  vec2 v = vec2(cos(uJoint.z),sin(uJoint.z)), h = vec2(-sin(uJoint.w),cos(uJoint.w));
  squadLine = 9.;
  for (int r = 3; r > 0; r--) {
    int i = base^r;
    vec2 q = (uv-uJoint.xy-uGate[i].xy)*unit;
    float m = min(dot(q,v)*((i&1) == 1 ? 1. : -1.),dot(q,h)*(i < 2 ? 1. : -1.));
    squadLine = min(squadLine,abs(m));
    if (m > 0.) return i;
  }
  return base;
}

// 가운데서 터져 나오는 들쭉날쭉한 빛. 터진 뒤에는 한가운데부터 열려 뒤의 집중선이 드러난다.
vec3 squadBurst(vec3 base, vec2 p, float age, vec3 dye, float seed) {
  float swell = clamp((age+.085)/.085,0.,1.);
  if (swell <= 0. || age > .2) return base;
  float a = atan(p.y,p.x+.00001), lane = (a/6.2831853+.5)*19.;
  float tip = max(0.,1.-abs(fract(lane)-.5)*2.), spike = tip*tip*(.35+.65*hash(floor(lane)+seed*13.));
  // 터지기 전에는 벌린 입에서 빛살이 새어 나오고, 터지는 순간 칸을 덮는다
  if (age < 0.) {
    float leak = length(p)/(.12+1.3*swell*(.5+.8*spike));
    return mix(base,mix(vec3(1.,.996,.93),dye,smoothstep(.2,.9,leak)),(1.-smoothstep(.35,1.,leak))*min(1.,swell*2.4));
  }
  vec3 c = mix(dye,vec3(1.,.996,.93),1.-smoothstep(-.09,-.07,length(p)-.4-1.3*spike));
  float open = clamp(age/.17,0.,1.);
  float hole = length(p)-open*(.3+1.1*open)*(.8+.9*spike);
  c = mix(c,dye,(1.-smoothstep(.04,.05,hole))*step(.001,open));
  return mix(c,base,(1.-smoothstep(-.006,.006,hole))*step(.001,open));
}

// 부서진 칸금: 조각마다 옆으로 튀며 돌고 짧아진다.
float frameShard(float along, float across, float age, float seed) {
  float n = along*6.+seed, id = floor(n), k = hash(id*3.7+seed), j = hash(id*5.1+seed+9.);
  vec2 d = vec2((fract(n)-.5)/6.,across-(k < .5 ? -1. : 1.)*(.3+2.2*j)*age*(1.-.6*age));
  d = turn2((k-.5)*13.*age+.5*(j-.5)*min(1.,age*20.))*d;
  // 한쪽이 두꺼운 쐐기
  float left = 1.-smoothstep(.16,.42,age), reach = clamp((d.x+.075*left)/(.15*left+.0001),0.,1.);
  return max(abs(d.x)-.075*left,abs(d.y)-(.004+.03*j*min(1.,age*11.))*left*reach*step(.2,k));
}

vec3 squadCut(vec2 uv, float aspect, float t) {
  vec2 unit = vec2(max(aspect,1.),max(1.,1./aspect));
  int i = squadSlot(uv,unit);
  float slot = float(i), line = squadLine, push = uDrive.x, age = uDrive.w;
  vec4 cell = uCell[i], gate = uGate[i], beat = uBeat[i];
  vec2 local = (uv-cell.xy)*cell.z;
  vec2 p = turn2(cell.w)*(local*unit);
  vec3 col = uCutCol[i], light = uSquadLight[i];
  vec3 ink = squadInk;
  float close = min(1.,beat.x);
  float shout = smoothstep(.67,.77,beat.x);
  float hold = smoothstep(.1,.5,beat.x)*(1.-shout);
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
  vec3 flare = mix(mix(col,light,.25),uBlaze[1],hug);
  vec3 c = cutNight(local+.5,flare);
  // 동료의 칸이 덮기 전까지는 주인공의 불꽃이 빈 자리를 채운다
  float bare = i == max(uLead,0) ? 1.-smoothstep(.38,.56,cutSeconds()) : 0.;
  float near = exp2(mix(log2(.6*(1.+.16*beat.y+.1*beat.z+1.5*bare)),log2(HUG_FLAME/uHugSpan),hug));
  c = blaze(c,p,vec2(0.,-1.29*near),near*(1.+.12*charge),5.*near,.92+.2*charge+.25*beat.z,slot*3.1,mix(mix(col,vec3(1.,.98,.9),.74),uBlaze[0],hug),
            flare,mix(col*.52,uBlaze[2],hug),mix(ink,uBlaze[3],hug));
  float ray = floor((a/6.283185+.5)*124.);
  float seed = hash(ray+17.*slot);
  // 기를 키우는 박자마다 몸 뒤로 빛살이 번진다
  c += (light+.35)*beat.z*(1.-close)*step(.6,seed)*smoothstep(.16+.2*seed,.5,r)*.5;
  c = mix(c,squadInk*1.2+col*.07+(light+.2)*.3*exp(-r*3.6),.88*hold);
  c = mix(c,guardianRays(p,slot,col,uDrive.z,charge,shout,0.,rush,launch),max(shout,beast));
  c = mix(c,mix(light,vec3(1.),.55),min(1.,.7*beast*beat.z)*step(.45,seed)*smoothstep(.1,.45,r));
  if (beast > .5) c = squadBurst(c,p,age,mix(light,col,.45),slot);
  // 함성이 공기를 밀어내는 고리. 갈수록 잦아진다
  float wave = fract(r*1.5-uDrive.z*2.1);
  c += (light+.5)*shout*(1.-beast)*(.3+.5*push)*smoothstep(.8,.97,wave)*(1.-smoothstep(.97,1.,wave))*smoothstep(.2,.5,r)*step(.3,seed);
  // 부딪힌 칸에서는 몸 뒤로 고리가 퍼진다
  float blow = gate.z*(1.-beast);
  c = mix(c,vec3(1.),blow*(1.-smoothstep(.02,.05,abs(r-1.25*(1.-gate.z))))*step(.25,seed));
  float flick = hash(ray+floor(uDrive.z*34.)*7.3+slot);
  c = mix(c,ink,.85*shout*(1.-beast)*smoothstep(0.,.22,r-mix(.36,.2,push)-.2*flick)*step(.72-.2*push,seed));
  // 가로는 얼굴에 더 바짝 붙고, 세로는 양쪽 볼까지 프레임 안에 둔다.
  float zoom = smoothstep(.98,1.6,aspect)*.41 + .055;
  float scale = mix(1.18+.07*beat.y+.1*beat.z*(1.-close)+zoom*beat.x+.04*shout,1.09+.19*rush,beast);
  vec2 frame = i == uLead ? leadBox(scale,i) : vec2(scale);
  // 포효하는 얼굴은 떨리며 위아래로 늘어난다
  float roar = shout*(1.-beast);
  vec2 point = p + vec2(sin(uDrive.z*157.+slot),cos(uDrive.z*173.+slot))*(.004+.007*push)*roar;
  point.y *= 1.-roar*(.012+.02*push)*(1.+sin(uDrive.z*61.+slot*2.));
  point = mix(point, local, beast);
  if (!joinedSquad(t)) {
    vec2 size = unit;
    vec2 fit = mix(vec2(1.),size,beast);
    point = ((point*fit-uFrame[i].xy*size)*turn2(uFrame[i].w))/fit/uFrame[i].z;
  }
  float faceY = .5+.04*(1.-max(close,beast))*(i == uLead ? (1.-hug)/uLeadGrow : 1.);
  if (!joinedSquad(t)) {
    vec2 core = .5*(uSquadHands[i].xy+uSquadHands[i].zw);
    // 숨을 죽이는 순간 기는 몸 안으로 빨려 든다(벌린 입 앞에 번개가 걸치지 않는다)
    float power = smoothstep(.04+.012*slot,.24,t)*(1.-smoothstep(.402,.43,t));
    vec3 dye = mix(light,col,.23);
    vec2 at = point/frame+vec2(.5,faceY);
    vec3 portraitColor = portrait(c,at,slot,col,1.,core,
                                  min(uPalmDepth[i].x,uPalmDepth[i].y),dye,power);
    if (power > .02) {
      // 박자마다 공이 부풀고, 그 빛이 가슴과 턱까지 치받는다
      vec2 orb = (at-.5-core)*(i == uLead ? vec2(uLeadAspect,1.) : vec2(1.))*growOf(i);
      float d = length(orb), beatLight = power*(.25*beat.y+.9*beat.z);
      portraitColor = mix(portraitColor,portraitColor*(.7+.5*dye)+dye*.42,min(1.,beatLight*exp(-d*5.5)));
      float radius = .05*(.75+.75*beat.y+.65*beat.z)*(.25+.75*power)*(1.+.05*sin(cutSeconds()*41.+slot));
      vec4 ki = kiOrb(orb/radius,dye,power,cutSeconds(),slot+3.,1.,clamp(.9/(min(uRes.x,uRes.y)*radius),.008,.15));
      portraitColor = portraitColor*(1.-ki.a)+ki.rgb;
    }
    // 포효 직전 숨을 죽인 칸은 어둠에 잠기고 윤곽만 남는다
    portraitColor = mix(portraitColor,portraitColor*mix(vec3(.3,.2,.5),col,.14)*(.55+.3*dot(portraitColor,vec3(.33))),.86*beat.w);
    c = mix(portraitColor, c, beast*smoothstep(.04,.31,uCutOut));
  }
  // 함성 순간의 잉크 집중선. 볼에 수염처럼 얹히지 않게 칸의 귀퉁이에서만 얼굴 앞을 지난다.
  float lineStart = .6 + .2*flick;
  c = mix(c,ink,.82*roar*smoothstep(lineStart,lineStart+.2,r)*step(.7-.12*push,seed));
  c += roar*(.8+.2*col)*step(.84-.1*push,hash(ray*1.7+slot))*smoothstep(lineStart+.02,lineStart+.26,r);
  // 날아드는 칸은 움직이는 쪽으로 긁힌다
  if (gate.w > .01) {
    vec2 dir = normalize(vec2((i&1) == 1 ? 1. : -1.,i < 2 ? 1. : -1.)*vec2(abs(gate.x)+.0001,abs(gate.y)+.0001));
    float n = dot(p,vec2(-dir.y,dir.x))*34., id = floor(n), k = hash(id+slot*9.);
    float dash = fract(dot(p,dir)*.8+k*5.+cutSeconds()*(5.+4.*k));
    c = mix(c,mix(light,vec3(1.),.7),gate.w*step(.45,k)*step(abs(fract(n)-.5),.12+.3*k)*smoothstep(.1,.9,dash)*.85);
  }
  // 부딪힌 칸은 하얗게 번쩍인다
  c = mix(c,mix(light,vec3(1.),.8),blow*blow*.62);
  if (age < 0. && activePanel > .5) c = squadBurst(c,p-vec2(0.,-.16),age,mix(light,vec3(1.),.25),slot);
  if (age > -.1 && activePanel < .5) c = mix(c,vec3(1.),.16*(1.-min(1.,abs(age)/.08)));
  // 칸금: 꽂히는 순간에는 흰 테가 두껍게 타오르고, 터지기 직전에는 금을 따라 빛이 갈라져 나온다
  float whole = joinedSquad(t) ? 1.-smoothstep(0.,.02,age) : 1.;
  c += (col+.33)*(.5*shout*(1.-beast)+.3*charge)*exp(-line*15.)*(1.-hug)*whole;
  float jag = cutNoise(uv*unit*21.+floor(cutSeconds()*24.)*3.7);
  c += (light+.4)*uDrive.y*exp(-line*(34.-20.*uDrive.y))*.9;
  c = mix(c,vec3(1.,.996,.93),smoothstep(.05,.3,uDrive.y)*(1.-smoothstep(-.004,.004,line-.075*uDrive.y*jag*jag-.006)));
  c = mix(c,vec3(1.),whole*blow*(1.-smoothstep(.010+.030*gate.z,.014+.034*gate.z,line)));
  c = mix(c,ink,whole*(1.-uDrive.y)*(1.-smoothstep(.006,.009,line)));
  c += whole*(col+.5)*exp(-line*390.);
  if (joinedSquad(t) && age < .5) {
    vec2 j = (uv-uJoint.xy)*unit;
    vec2 v = vec2(cos(uJoint.z),sin(uJoint.z)), h = vec2(-sin(uJoint.w),cos(uJoint.w));
    float shard = min(frameShard(dot(j,vec2(-v.y,v.x)),dot(j,v),age,2.),frameShard(dot(j,vec2(h.y,-h.x)),dot(j,h),age,31.));
    c = mix(c,vec3(1.,.996,.93),1.-smoothstep(.005,.007,shard));
    c = mix(c,ink,1.-smoothstep(-.001,.001,shard));
  }
  float center = length((uv-.5)*uRes/min(uRes.x,uRes.y));
  c += (col+.43)*smoothstep(.75,1.,t)*exp(-center*6.);
  return min(c,vec3(1.));
}

// 네 신수가 칸을 찢고 나온다: 칸은 바탕으로 깔리고 몸은 칸금을 넘어 화면 전체에 놓인다.
vec4 squadBreak(vec4 acc, vec2 uv, float aspect) {
  acc = over(acc,squadCut(uv,aspect,uCutProgress),1.-smoothstep(.03,.88,uCutOut));
  vec4 actor = texture2D(uCutTex,uv);
  float hot = 1.-smoothstep(.02,.15,uDrive.w);
  vec3 body = toSRGB(actor.rgb/max(.01,actor.a));
  if (hot > 0.) {
    // 터진 빛을 등진 첫 순간에는 윤곽이 먼저 덮쳐 온다
    int i = squadSlot(uv,vec2(max(aspect,1.),max(1.,1./aspect)));
    vec2 d = vec2(.006/max(aspect,1.),.006);
    float rim = min(min(texture2D(uCutTex,uv+d).a,texture2D(uCutTex,uv-d).a),min(texture2D(uCutTex,uv+vec2(d.x,-d.y)).a,texture2D(uCutTex,uv+vec2(-d.x,d.y)).a));
    body = mix(body,mix(body*.35+squadInk*.8,mix(uSquadLight[i],vec3(1.),.5),1.-rim),hot);
  }
  return over(acc,body,actor.a);
}
`;
