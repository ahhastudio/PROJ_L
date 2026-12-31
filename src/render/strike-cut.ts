// 넷이 함께 쏘는 컷인: 힘을 모은 장면에서 바로 끊어, 네 영웅이 한꺼번에 제 무기로 공격하고, 그 공격에 제 칸이 깨지며,
// 틈에서 샌 빛이 가운데로 모였다가 네 칸이 한꺼번에 터진다. 터지고 나면 신수가 연 파티는 깨진 틈에서 튀어나오는 신수가,
// 아니면 비행이 그 뒤에서 드러난다. 다 그린 화면 맨 위에 덮는다. 때는 FOUR_STRIKE(spectacle.ts)가 정한다.
import * as THREE from 'three';
import { FOUR_STRIKE } from '../spectacle';
import { fourFinisher } from '../union-cinema';
import { CLASS_ORDER, type ClassId } from '../sim/types';
import { FACE_SIZE_DEFAULT, FACE_SOCKET, WEAPON_TIP, createMotionActor } from './assets';
import { strikeGust } from './hero-wind';
import { STRIKE_AT } from './hero-pose';
import { PART, WEAPON_CORE } from './hero-weapons';
import { clip, type Clip } from '../motion/clip';
import { releaseSeconds } from '../motion/field';
import { DrawCostume, swordMotion } from '../motion/draw';
import { BowCostume, bowMotion } from '../motion/bow';
import { judgmentPose } from '../motion/judgment';

/** 칸이 열리기 시작해 다 날아갈 때까지(초) */
const OPEN = .75;
// 4분할 여백과 카메라 회전각, 빛줄기 굵기, 좌우 반전 없이 무기가 안쪽을 향하는 칸(-1 왼쪽, 1 오른쪽)
const LOOK: Record<ClassId, { padding: number; yaw: number; wide: number; side: 1 | -1 }> = {
  sword: { padding: 1.59, yaw: -.035, wide: .044, side: 1 },
  archer: { padding: 1.31, yaw: -.93, wide: .028, side: -1 },
  mage: { padding: 1.07, yaw: .095, wide: .038, side: 1 },
  priest: { padding: .92, yaw: .19, wide: .034, side: -1 },
};
// 시작할 때 앞머리·고글·모자·헤어롤을 남기고 그 자리에서 눈매로 당긴다.
const BROW: Record<ClassId, { span: number; lift: number; bank: number }> = {
  sword: { span: 1.28, lift: .155, bank: .105 },
  archer: { span: 1.24, lift: .16, bank: -.062 },
  mage: { span: 1.37, lift: .173, bank: -.095 },
  priest: { span: 1.42, lift: .163, bank: .085 },
};
// 손잡이가 팔이나 몸통에 가려지지 않는 방향에서 시작한다.
const GRIP: Record<ClassId, { yaw: number; bank: number; rise: number }> = {
  sword: { yaw: .42, bank: -.48, rise: .16 },
  archer: { yaw: -.95, bank: .13, rise: .06 },
  mage: { yaw: -.52, bank: -.35, rise: -.1 },
  priest: { yaw: .61, bank: .33, rise: .02 },
};

export function strikeFocus(clock: number, calm: boolean) {
  const { gaze, grip, tight, pull, hit } = FOUR_STRIKE;
  return {
    push: THREE.MathUtils.smoothstep(clock, 0, gaze),
    pan: calm ? 1 : THREE.MathUtils.smoothstep(clock, grip - .07, grip + .07),
    eyes: !calm && clock < grip,
    focus: !calm && clock >= gaze && clock < grip,
    tighten: THREE.MathUtils.smoothstep(clock, grip, tight),
    hand: calm || clock < grip ? 0 : 1 - THREE.MathUtils.smoothstep(clock, pull, hit - .035),
  };
}

// 타격과 파편이 튀는 순간에만 화면 전체를 밀었다 되돌린다. 뒤 장면을 기다리는 동안에는 감쇠한다.
export function strikeRecoil(out: THREE.Vector4, clock: number, opening: number, calm: boolean) {
  const burst = clock - FOUR_STRIKE.burst;
  const t = burst < 0 ? clock - FOUR_STRIKE.crack : opening < 0 ? burst : opening;
  if (calm || t < 0 || t >= .24) return out.set(0, 0, 0, 0);
  const strength = burst < 0 ? .68 : opening < 0 ? .52 : 1;
  const weight = strength * Math.exp(-t * 13) * (1 - THREE.MathUtils.smoothstep(t, .15, .24));
  return out.set(.027 * Math.cos(105 * t), .019 * Math.sin(132 * t - .9),
    .018 * Math.cos(83 * t), .054).multiplyScalar(weight);
}

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D slot0;
uniform sampler2D slot1;
uniform sampler2D slot2;
uniform sampler2D slot3;
uniform vec2 res;
uniform float at;
uniform float pan;
uniform vec2 motion[4];
// 터진 뒤 흐른 초와, 칸이 열리기 시작한 뒤 흐른 초(아직이면 음수)
uniform float burst_age;
uniform float open_age;
uniform float gathered;
uniform float burst_at;
uniform float gain;
uniform vec4 recoil;
uniform vec3 dye[4];
// 칸마다 무기 끝(xy), 공격하는 때, 줄기의 굵기
uniform vec4 tip[4];
uniform vec2 sparkAt[4];
uniform vec2 joint;
// 1이면 그림을 좌우로 뒤집는다: 무기가 늘 가운데 쪽으로 나간다
uniform vec4 mirror;
// 칸마다 누구인가: 검 0, 활 1, 지팡이 2, 성직자 3
uniform vec4 who_at;
int kind(int i) { return int(who_at[i] + .5); }
const vec3 INK = vec3(.055, .029, .104);
const vec3 HOT = vec3(1., .996, .93);

float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
vec2 unit() { float a = res.x / res.y; return vec2(max(a, 1.), max(1., 1. / a)); }
vec2 side(int i) { return vec2((i & 1) == 1 ? 1. : -1., i < 2 ? 1. : -1.); }
vec4 body(int i, vec2 uv) {
  if (uv.x < .004 || uv.y < .004 || uv.x > .996 || uv.y > .996) return vec4(0.);
  if (mirror[i] > .5) uv.x = 1. - uv.x;
  return i == 0 ? textureLod(slot0, uv, 0.) : i == 1 ? textureLod(slot1, uv, 0.) : i == 2 ? textureLod(slot2, uv, 0.) : textureLod(slot3, uv, 0.);
}
// 칸 그림의 크기: picture()와 같다
vec2 picture() { vec2 u = unit(); float h = max(.62 * u.y, .344 * u.x); return vec2(h * 1.6, h); }
int slot_of(vec2 p) {
  vec2 v = vec2(cos(joint.x), sin(joint.x)), h = vec2(-sin(joint.y), cos(joint.y));
  return (dot(p, v) > 0. ? 1 : 0) + (dot(p, h) > 0. ? 0 : 2);
}
float seam(vec2 p) {
  vec2 v = vec2(cos(joint.x), sin(joint.x)), h = vec2(-sin(joint.y), cos(joint.y));
  return min(abs(dot(p, v)), abs(dot(p, h)));
}

vec3 panel(int i, vec2 p) {
  vec2 mid = side(i) * unit() * .25, q = p - mid, aim = normalize(-tip[i].xy);
  float since = at - tip[i].z, hit = since < 0. ? 0. : exp(-since / .13), lit = smoothstep(-.02, .03, since);
  // 검은 팔을 뻗은 자리에 남긴다. 나머지 칸은 타격 때 가까워졌다 돌아온다.
  q /= 1.02 + (kind(i) == 0 ? 0. : .055 * hit);
  vec3 c = mix(INK, dye[i], .3 + .42 * lit);
  // 공격이 나가는 쪽으로 흐르는 속도선
  vec2 along = vec2(dot(q, aim), dot(q, vec2(-aim.y, aim.x)));
  float lane = along.y * 46., id = floor(lane), k = hash(id + float(i) * 31.);
  float run = fract(along.x * 1.1 - at * (3.2 + 4. * k) + k * 7.), thin = 1. - smoothstep(.12, .42, abs(fract(lane) - .5));
  c = mix(c, mix(dye[i], HOT, .55), step(.5, k) * thin * smoothstep(.35, .95, run) * (.22 + .6 * lit));
  c = mix(c, INK, step(.78, hash(id * 1.7 + float(i))) * thin * smoothstep(.2, .9, run) * .75);
  vec2 muzzle = tip[i].xy - mid;
  // 무기 끝에서 퍼지는 빛
  float d = length(q - muzzle), a = atan(q.y - muzzle.y, q.x - muzzle.x), ray = floor((a / 6.2831853 + .5) * 40.);
  c += (dye[i] + .3) * lit * exp(-d * 5.) * .7;
  c = mix(c, HOT, lit * step(.62, hash(ray + 3.)) * smoothstep(.62, .1, d) * (.2 + .7 * hit));
  vec2 uv = q / picture() + .5, e = vec2(.0045, 0.);
  vec4 b = body(i, uv);
  float edge = max(max(body(i, uv + e).a, body(i, uv - e).a), max(body(i, uv + vec2(0., .0072)).a, body(i, uv - vec2(0., .0072)).a));
  c = mix(c, mix(INK, HOT, hit), edge * (1. - b.a));
  vec3 f = pow(b.rgb / max(.01, b.a), vec3(1. / 2.2));
  f = mix(f, f * f * (3. - 2. * f), .3) * mix(vec3(.91, .85, .99), vec3(1.06), lit);
  f += dye[i] * lit * .34 * exp(-d * 3.2);
  c = mix(c, f, b.a);
  // 줌아웃 때만 손을 중심으로 바깥에 짧게 집중선을 남긴다.
  if (at > ${FOUR_STRIKE.pull} && since < 0. && gain > .5) {
    float zoom = smoothstep(${FOUR_STRIKE.pull}, ${FOUR_STRIKE.pull + .04}, at) * (1. - smoothstep(-.095, 0., since));
    vec2 dir = q / unit();
    float angle = atan(dir.y, dir.x) * 21., seed = hash(floor(angle) + float(i));
    float radius = smoothstep(.08 + seed * .13, .32, length(dir));
    float line = 1. - smoothstep(.015, .02 + .13 * radius, abs(fract(angle) - .5));
    c = mix(c, mix(dye[i], HOT, .82), zoom * line * radius * .85);
  }
  c = mix(c, HOT, .38 * gain * (since < 0. ? 0. : exp(-since / .035)));
  return c;
}

// 네 빛줄기: 무기 끝에서 휘어 들어와 가운데에 감긴다
// 공격이 칸을 깨뜨린 자리: 무기 끝에서 가운데 쪽으로 조금 나아간 곳
vec2 wound(int i) { return tip[i].xy * vec2(.86, .9); }
vec4 streams(vec2 p) {
  vec4 acc = vec4(0.);
  for (int i = 0; i < 4; i++) {
    float since = at - ${FOUR_STRIKE.crack} - .018 - .011 * float(i);
    if (since <= 0.) continue;
    float head = clamp(since / .135, 0., 1.); head = head * head * (3. - 2. * head);
    float tail = smoothstep(gathered - .012, gathered + .075, at);
    if (tail >= .999) continue;
    vec2 a = wound(i), b = a * .5 + vec2(-a.y, a.x) * .5, was = a; float best = 9., where = 0.;
    for (int n = 1; n <= 18; n++) {
      float s = float(n) / 18.; vec2 now = a * (1. - s) * (1. - s) + b * 2. * s * (1. - s), w = now - was;
      float k = clamp(dot(p - was, w) / max(dot(w, w), 1e-6), 0., 1.), d = length(p - was - w * k);
      if (d < best) { best = d; where = (s * 18. - 1. + k) / 18.; }
      was = now;
    }
    if (where > head + .004 || where < tail) continue;
    float wide = tip[i].w * (.55 + .75 * sin(min(1., where * 1.15) * 3.14159)) * (1. + .55 * exp(-since / .1)) * smoothstep(0., .09, head - where + .02) * smoothstep(0., .12, where - tail + .05);
    wide *= 1. + .1 * sin(where * 11. - at * 38. + float(i) * 2.);
    float ink = 1. - smoothstep(wide + .0085, wide + .0105, best), fill = 1. - smoothstep(wide - .0015, wide, best);
    float streak = step(.5, hash(floor(best / max(wide, .001) * 5.) + float(i) * 9.)) * smoothstep(.45, .8, fract(where * 2.6 - at * 5. + hash(floor(best * 160.))));
    vec3 c = mix(INK, dye[i] * 1.08, fill);
    c = mix(c, mix(dye[i], HOT, .5), fill * streak);
    c = mix(c, HOT, 1. - smoothstep(wide * .3, wide * .42, best));
    acc = vec4(c * ink + acc.rgb * (1. - ink), ink + acc.a * (1. - ink));
  }
  return acc;
}

// sin 해시는 상수로 접힐 때와 실행할 때 값이 달라 조각의 자리가 어긋난다. 정수로 섞는다
float mixed(int n) { uint x = uint(n) * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; x = (x >> 22u) ^ x; return float(x & 65535u) / 65536.; }
const int SHARDS = 14;
const vec2 CUT = vec2(.906, -.423);
// 칸 i의 n번째 조각의 씨앗(깨진 자리에서). 금의 모양이 여기서 정해진다
vec2 site(int i, int n) {
  int who = kind(i); float k = mixed(n + 11 + 40 * who), j = mixed(n + 47 + 40 * who), id = float(n);
  if (who == 0) {
    // 검: 비스듬한 네 줄로 길게 베여 띠로 찢어진다
    if (n > 4) return vec2(50. + id, 50.);
    return CUT * (k - .5) * .1 + vec2(-CUT.y, CUT.x) * ((id - 2.) * .115 + (j - .5) * .03);
  }
  // 활: 뚫린 구멍에서 길게 뻗는 금. 지팡이: 겹겹이 터진다. 성직자: 고른 빛살
  int inner = who == 1 ? 3 : who == 2 ? 5 : 0; bool near = n < inner;
  float count = float(near ? inner : SHARDS - inner), a = ((near ? id : id - float(inner)) + (who == 3 ? .12 : .55) * (k - .5)) / count * 6.2831853 + float(who);
  float r = near ? (who == 1 ? .035 : .09) + .03 * j : who == 1 ? .24 + .1 * j : who == 2 ? .25 + .12 * j : .3;
  return vec2(cos(a), sin(a)) * r;
}
int nearest(int i, vec2 p) { int who = 0; float best = 99.; for (int n = 0; n < SHARDS; n++) { vec2 v = p - site(i, n); float d = dot(v, v); if (d < best) { best = d; who = n; } } return who; }
// 조각의 가장자리까지의 거리
float border(int i, vec2 p, int who) {
  vec2 s = site(i, who); float best = 9.;
  for (int n = 0; n < SHARDS; n++) if (n != who) { vec2 o = site(i, n), v = o - s; best = min(best, dot((o + s) * .5 - p, normalize(v))); }
  return best;
}

// 꽂힌 자리에서 하얗게 터지는 별 모양 자국
vec4 star(vec2 p, float s, float size, float salt, vec3 tint) {
  if (s <= 0.) return vec4(0.);
  float pulse = exp(-s / .07), d = length(p), a = atan(p.y, p.x);
  float n = (a / 6.2831853 + .5) * 14., spike = pow(1. - abs(fract(n) - .5) * 2., 1.5) * (.35 + .65 * hash(floor(n) + salt));
  float r = size * .16 + size * (.4 + 1.5 * spike) * pulse, ink = 1. - smoothstep(r + .006, r + .009, d);
  vec3 c = mix(INK, HOT, 1. - smoothstep(r - .002, r, d));
  float glow = exp(-max(0., d - r) / (.05 + .06 * pulse)) * (.25 + .45 * pulse);
  return vec4(c * ink + mix(HOT, tint, .4) * glow * (1. - ink), max(ink, glow * .7));
}
vec3 frame(vec3 c, vec2 p) {
  float s = seam(p);
  c = mix(c, HOT, 1. - smoothstep(.0085, .0105, s)); return mix(c, INK, 1. - smoothstep(.0055, .0075, s));
}
// 조각 하나가 어긋나고 기울어 보이는 만큼
vec2 slipped(int i, int n, float since) {
  float fresh = exp(-max(0., since) / .07);
  // 칼과 손잡이가 금 양쪽에서 반대로 밀리지 않게 빛으로만 가른다.
  if (kind(i) == 0) return vec2(0.);
  return (vec2(mixed(n + 205), mixed(n + 371)) - .5) * (.028 + .05 * fresh);
}
// 제 공격에 깨진 칸: 조각마다 그림이 어긋나고, 틈으로 뒤의 빛이 샌다
vec3 broken(vec2 p) {
  int i = slot_of(p); float since = at - ${FOUR_STRIKE.crack}, hush = smoothstep(gathered - .056, gathered + .03, at), swell = smoothstep(gathered, burst_at, at);
  vec2 w0 = wound(i), v = p - w0;
  if (since <= 0.) return frame(panel(i, p), p);
  int who = kind(i);
  vec2 bent = who == 1 || who == 2 ? v + .006 * (abs(fract(v.yx * 9. + .3) - .5) - .25) * 4. : v;
  int n = nearest(i, bent); float k = mixed(n + 205 + 40 * who), e = border(i, bent, n);
  // 검은 벤 쪽으로, 나머지는 맞은 자리에서 바깥으로 번진다
  float reach = (1. - exp(-since / .026)) * 1.25, far = who == 0 ? (dot(v, CUT) + .5) * .8 : length(v);
  float near = 1. - smoothstep(reach - .12, reach, far), fresh = exp(-since / .058);
  vec3 c = panel(i, p + slipped(i, n, since) * near);
  c = c * (1. + near * (k - .5) * .5) + near * .1 * step(.75, k);
  c = mix(c, mix(INK, dye[i], .1) + dot(c, vec3(.3, .5, .2)) * .13 * mix(vec3(1.), dye[i], .5), .9 * hush);
  float w = max(0., near * (.0042 + .009 * fresh + .013 * swell) * (who == 0 ? 2.6 - 3.2 * abs(dot(v, CUT) - .04) : who == 3 ? .5 + 1.6 * length(v) : 1.35 - 1.3 * min(.8, length(v))) * (.75 + .5 * mixed(n + 531)));
  vec3 leak = mix(HOT, dye[i] + .15, smoothstep(.05, .5, length(v)) * .6);
  c = mix(c, INK, near * (1. - smoothstep(w + .003, w + .0055, e)));
  c = mix(c, leak, near * (1. - smoothstep(w - .001, w + .0005, e)));
  c += leak * near * exp(-e / (.012 + .03 * swell)) * (.16 + .5 * swell);
  c = frame(c, p);
  vec4 hit = star(v, since, who == 0 ? .05 : who == 2 ? .12 : .08, float(who) * 9., dye[i]);
  return c * (1. - hit.a) + hit.rgb;
}

// 눈부터 손까지 한 카메라로 찍는다. 세로 화면은 이동 중 네 줄의 경계를 회전해 2×2로 편다.
vec3 panPanels(vec2 p) {
  vec2 u = unit();
  bool stack = u.y > u.x;
  float layoutMix = smoothstep(.12, .88, pan);
  float across = dot(p, vec2(cos(joint.x), sin(joint.x)));
  float level = dot(p, vec2(-sin(joint.y), cos(joint.y)));
  if (stack) {
    float row = p.y + .038 * p.x;
    level = mix(row, level, layoutMix);
    across = mix((level > 0. ? .25 : -.25) * u.y - row, across, layoutMix);
  }
  int i = (across > 0. ? 1 : 0) + (level > 0. ? 0 : 2);
  vec2 mid = side(i) * u * .25;
  vec2 center = stack ? mix(vec2(0., (1.5 - float(i)) * u.y * .25), mid, layoutMix) : mid;
  float width = stack ? u.x : u.x * .5;
  vec2 start = max(width, (stack ? .56 : .73) * u.y) * vec2(1.6, 1.) / 1.30;
  vec2 uv = (p - center) / mix(start, picture() * 1.02, pan) + .5;
  vec4 sampleEye = body(i, uv);
  if (pan > 0.) {
    // 중심점이 빨리 움직이는 동안만 숏마다 실제로 움직이는 방향을 따라 잔상을 낸다.
    vec2 stepUV = motion[i] * (pan * (1. - pan) * .036);
    float jitter = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711, .005837)))) - .5;
    for (int j = 1; j <= 6; ++j) {
      vec2 delta = (float(j) + jitter) * stepUV;
      sampleEye += body(i, uv + delta) + body(i, uv - delta);
    }
    sampleEye /= 13.;
  }
  vec3 face = pow(sampleEye.rgb / max(.01, sampleEye.a), vec3(1. / 2.2));
  vec3 c = mix(mix(INK, dye[i], .48 - .18 * pan), face, sampleEye.a);
  float band = abs(uv.y - .53 + .025 * (uv.x - .5));
  c = mix(c, INK, (1. - pan) * (.24 * smoothstep(.19, .35, band) + .76 * smoothstep(.355, .365, band)));
  float s = min(abs(level), abs(across));
  c = mix(mix(c, HOT, 1. - smoothstep(.009, .012, s)), INK, 1. - smoothstep(.005, .008, s));
  if (pan > .8) c = mix(c, frame(panel(i, p), p), smoothstep(.8, 1., pan));
  return c;
}

// 3D 손잡이의 금장, 화살 오늬, 검날 바로 위에 모이는 빛.
vec3 chargeGrip(vec3 c, vec2 p) {
  float t = (at - ${FOUR_STRIKE.grip}) / ${FOUR_STRIKE.pull - FOUR_STRIKE.grip};
  if (gain < .5 || t <= 0. || t >= 1.32) return c;
  int i = slot_of(p), who = kind(i);
  vec2 q = p - sparkAt[i];
  float d = length(q), power = smoothstep(.06, .84, t) * (1. - smoothstep(.9, 1.28, t));
  float beat = t + (who == 0 ? .07 : who == 3 ? -.06 : 0.);
  float flash = smoothstep(.58, .83, beat) * (1. - smoothstep(.84, 1.13, beat));
  vec3 light = mix(dye[i], HOT, .36);
  if (who >= 2) {
    float turn = who == 2 ? 1. : -1.;
    for (int n = 0; n < 9; n++) {
      float seed = hash(float(n) + float(i) * 9.);
      float a = seed * 6.283 + turn * t * 1.35;
      float r = (.11 + .19 * seed) * (1. - smoothstep(.03, 1., t));
      vec2 axis = vec2(cos(a), sin(a));
      vec2 s = vec2(dot(q, axis) - r, dot(q, vec2(-axis.y, axis.x)));
      float spark = 1. - smoothstep(.003, .008, length(s * vec2(.29, 1.)));
      c = mix(c, HOT, spark * smoothstep(0., .32, t) * (1. - smoothstep(.75, 1., t)));
    }
    c += light * power * (.48 * exp(-d * 16.) + .18 * exp(-d * 5.));
  } else if (who == 0) light = vec3(.48, .88, 1.);
  float angle = who == 0 ? -.36 : who == 1 ? .24 : -.17;
  vec2 across = vec2(cos(angle), sin(angle));
  vec2 ray = abs(vec2(dot(q, across), dot(q, vec2(-across.y, across.x))));
  float blade = min(ray.x * .047 + ray.y, ray.x + ray.y * .13);
  float size = (who == 1 ? .006 : .010) * flash;
  c += light * .78 * exp(-d * 25.) * flash;
  return mix(c, HOT, (1. - smoothstep(size * .44, size + .001, blade)) * flash);
}

void main() {
  vec2 p = (vUv - .5) * unit();
  if (pan < 1.) {
    gl_FragColor = vec4(mix(panPanels(p), HOT, gain * exp(-at / .03) * .9), 1.);
    return;
  }
  // 네 칸, 금, 빛줄기, 날리는 파편에 같은 이동·회전·확대를 준다.
  p = (p + recoil.xy + vec2(-p.y, p.x) * recoil.z) / (1. + recoil.w);
  if (burst_age < 0.) {
    float met = at - gathered + .052;
    vec3 c = chargeGrip(broken(p), p);
    vec4 s = streams(p); c = c * (1. - s.a) + s.rgb;
    vec4 k = star(p, met, .15 + .1 * smoothstep(gathered, burst_at, at), 3., HOT); c = c * (1. - k.a) + k.rgb;
    c = mix(c, HOT, gain * exp(-at / .03) * .9);
    gl_FragColor = vec4(min(c, vec3(1.)), 1.);
  } else {
    vec4 acc = vec4(0.);
    float o = max(0., open_age), white = exp(-max(0., burst_age - .02) / .07) * mix(.4, .9, gain);
    float travel = o + .052 * gain * (1. - exp(-o / .055));
    // 칸마다 깨진 자리의 조각부터 튕겨 나온다. 뒤의 것이 밀고 나오는 만큼 커지며 돈다
    for (int i = 0; i < 4; i++) {
      vec2 w0 = wound(i); int who = kind(i);
      for (int n = SHARDS - 1; n >= 0; n--) {
        vec2 s = site(i, n), way = normalize(s + w0 * .35); float k = mixed(n + 205 + 40 * who), wait = length(s) * .16, go = max(0., travel - wait), push = min(burst_age, .15) * .16;
        if (who == 0) way = normalize(way + CUT * (n % 2 == 0 ? 1. : -1.) * .8);
        float far = push + go * (.7 + 1. * k) + go * go * 4.5, grow = 1. + push * .3 + go * (.8 + 2.4 * k), spin = (k - .5) * 9. * go;
        vec2 v = (p - w0 - s - way * far) / grow; float cs = cos(spin), sn = sin(spin);
        v = vec2(cs * v.x - sn * v.y, sn * v.x + cs * v.y);
        // 깊이로도 기운다
        v.x /= max(.25, cos(go * (2. + 5. * mixed(n + 691))));
        vec2 u = v + s, q = u + w0;
        if (abs(v.x) > .7 || abs(v.y) > .7 || slot_of(q) != i || nearest(i, u) != n) continue;
        vec2 lim = unit() * .5 + .03; if (abs(q.x) > lim.x || abs(q.y) > lim.y) continue;
        float e = min(border(i, u, n), seam(q)), glint = .5 + .5 * sin(spin * 2. + k * 9. + dot(v, vec2(3., 5.)));
        // 합쳐진 뒤 검 그림이 파편을 타고 거꾸로 돌아오지 않게 검 칸은 빛 조각으로 날린다.
        vec3 shard = who == 0 ? mix(INK, dye[i], .36 + .5 * k) : panel(i, q + slipped(i, n, 1.));
        vec3 c = shard * (.55 + .6 * glint) + .3 * smoothstep(.85, 1., glint);
        c = mix(c, mix(dye[i], HOT, .8), white);
        c = mix(c, HOT, 1. - smoothstep(.009, .011, e)); c = mix(c, INK, 1. - smoothstep(.0045, .0065, e));
        acc = vec4(c, 1.);
      }
    }
    // 조각 사이로 새는 빛. 뒤가 열리면 바로 걷힌다
    float a = atan(p.y, p.x), n = a / 6.2831853 * 26., spike = pow(1. - abs(fract(n) - .5) * 2., 2.) * (.3 + .7 * hash(floor(n)));
    float reach = burst_age / .06 * (.12 + .5 * spike), hold = open_age < 0. ? 1. : exp(-o / .035);
    vec3 behind = mix(HOT, dye[int(mod(floor(n), 4.))], smoothstep(.2, .8, length(p)) * .45);
    acc = vec4(acc.rgb + behind * hold * (1. - acc.a), acc.a + hold * (1. - acc.a));
    float blaze = (1. - smoothstep(reach - .02, reach, length(p))) * hold * mix(.6, 1., gain);
    acc = vec4(behind * blaze + acc.rgb * (1. - blaze), blaze + acc.a * (1. - blaze));
    gl_FragColor = vec4(min(acc.rgb, vec3(acc.a)), acc.a);
  }
}
`;

interface Booth {
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  actor: ReturnType<typeof createMotionActor>;
  tip?: THREE.Object3D;
  eyes?: THREE.Object3D;
  grip?: THREE.Object3D;
  clip: Clip;
  sword?: DrawCostume;
  bow?: BowCostume;
}

// 손 컷 안에서만 원래 클립의 준비 동작을 당겨 쓴다. 발도는 한 번 시작하면 되감지 않는다.
export function weaponTime(c: Clip, clock: number, base: number) {
  const draw = THREE.MathUtils.smoothstep(clock, FOUR_STRIKE.grip, FOUR_STRIKE.pull - .04);
  if (c.cls === 'sword') return Math.max(base, c.strike - .133 + .034 * draw);
  if (c.cls === 'archer') return base - 1.25 * (1 - draw);
  return base;
}

// 본편에서 3인 주인공이 완충 후 놓는 동작을 같은 시각에 샘플링한다.
function finisher(b: Booth, clock: number, attack: number | null, close: boolean, travel: number) {
  const c = b.clip, t = (attack ?? 0) - STRIKE_AT;
  const base = releaseSeconds(c, c.start, t);
  const seconds = close ? weaponTime(c, clock, base) : base;
  const sword = b.sword && swordMotion(c, seconds, null);
  const bow = b.bow && bowMotion(c, seconds, null);
  const priest = c.cls === 'priest' ? judgmentPose(c, c.strike + Math.max(-.105, t)) : undefined;
  const pose = sword?.pose ?? bow?.pose ?? priest;
  // 가려 두었던 무기가 갑자기 나타나지 않도록 눈을 잡는 동안에도 같은 자세에서 시작한다.
  // 활은 얼굴 옆으로 비켜 두었다가 시선을 따라 내려오며 겨눈다.
  if (bow && travel < 1) {
    const a = 1 - THREE.MathUtils.smoothstep(travel, 0, .7);
    const [x, y, z] = bow.pose.foreL;
    bow.pose.foreL = [x, y - .9 * a, z - .55 * a];
    const [dx, dy, dz] = bow.pose.wy;
    bow.pose.wy = [dx + .65 * a, dy, dz - .62 * a];
  }
  b.actor.sampleMotion(clock, 1, 0, attack, pose);
  if (sword) {
    const glimpse = close ? THREE.MathUtils.smoothstep(clock, FOUR_STRIKE.grip + .035, FOUR_STRIKE.pull - .055) : 0;
    b.sword!.update(base - c.strike, sword.held, sword.carry, glimpse);
  }
  if (bow) b.bow!.update(bow);
}

export class StrikeCut {
  private booths?: Record<ClassId, Booth>;
  private readonly targets: THREE.WebGLRenderTarget[] = [];
  private readonly cam = new THREE.PerspectiveCamera(34, 1.6, .05, 60);
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      slot0: { value: null }, slot1: { value: null }, slot2: { value: null }, slot3: { value: null },
      res: { value: new THREE.Vector2(1280, 720) }, at: { value: 0 }, pan: { value: 0 }, burst_age: { value: -1 }, open_age: { value: -1 },
      motion: { value: CLASS_ORDER.map(() => new THREE.Vector2()) },
      sparkAt: { value: CLASS_ORDER.map(() => new THREE.Vector2()) },
      recoil: { value: new THREE.Vector4() },
      gathered: { value: FOUR_STRIKE.gathered }, burst_at: { value: FOUR_STRIKE.burst }, gain: { value: 1 },
      dye: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) }, tip: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
      joint: { value: new THREE.Vector2(.075, -.045) }, mirror: { value: new THREE.Vector4() }, who_at: { value: new THREE.Vector4(0, 1, 2, 3) },
    },
  }));
  private readonly scene = new THREE.Scene();
  private readonly eye = new THREE.Camera();
  private readonly size = new THREE.Vector2();
  private readonly v = new THREE.Vector3();
  private readonly eyeAt = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private readonly gripAt = new THREE.Vector3();
  private readonly clearColor = new THREE.Color();
  private cast: ClassId[] = [];
  private colors: Record<ClassId, string>;
  private t = -1;
  private open = -1;
  private on = false;
  private posed = false;
  private calm = false;

  constructor(colors: Record<ClassId, string>) {
    this.colors = colors;
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** 화면을 모두 덮고 있어 뒤를 그리지 않아도 된다 */
  get covers(): boolean { return this.on && this.t >= 0 && this.t < FOUR_STRIKE.burst && this.posed; }
  get launching(): boolean { return this.showing && !this.calm; }
  get showing(): boolean { return this.on && this.t >= 0 && this.posed; }

  /** 네 영웅의 무대를 세운다. 모델이 준비되지 않았으면 false */
  private build(): boolean {
    if (this.booths) return true;
    try {
      this.booths = Object.fromEntries(CLASS_ORDER.map((cls) => {
        const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(0xffffff, 2.6), actor = createMotionActor(cls);
        scene.add(new THREE.HemisphereLight(0xfff9ee, 0xa59698, 1.5), sun, sun.target, actor.object);
        const sword = cls === 'sword' ? new DrawCostume(actor.object) : undefined;
        if (sword) actor.sheath = sword.dock;
        const bow = cls === 'archer' ? new BowCostume(actor.object) : undefined;
        const grip = actor.object.getObjectByName(cls === 'archer' ? PART.arrow : WEAPON_CORE);
        return [cls, { scene, sun, actor, sword, bow, grip, clip: clip(cls, 'full'),
          tip: actor.object.getObjectByName(WEAPON_TIP), eyes: actor.object.getObjectByName(FACE_SOCKET) }];
      })) as Record<ClassId, Booth>;
    } catch { return false; }
    const u = this.quad.material.uniforms;
    for (let i = 0; i < 4; i++) {
      this.targets.push(new THREE.WebGLRenderTarget(1280, 800, { samples: 4, type: THREE.HalfFloatType, stencilBuffer: true }));
      u['slot' + i].value = this.targets[i].texture;
    }
    return true;
  }

  /** 첫 합동기에서 멈칫하지 않게 셰이더를 미리 만든다. draw면 한 번 그려 형상까지 올린다. */
  prepare(gl: THREE.WebGLRenderer, draw = false): void {
    if (!this.build()) return;
    const before = gl.getRenderTarget();
    try {
      gl.setRenderTarget(this.targets[0]);
      for (const cls of CLASS_ORDER) { const b = this.booths![cls]; if (draw) gl.render(b.scene, this.cam); else gl.compile(b.scene, this.cam); }
      gl.setRenderTarget(before);
      gl.compile(this.scene, this.eye);
    } finally { gl.setRenderTarget(before); }
  }

  /** 칸 순서(왼쪽 위, 오른쪽 위, 왼쪽 아래, 오른쪽 아래)대로 무대를 준비한다. */
  begin(cast: readonly ClassId[]): boolean {
    this.clear();
    if (cast.length !== 4 || !this.build()) return false;
    this.cast = [...cast];
    this.on = true;
    const u = this.quad.material.uniforms, c = new THREE.Color();
    cast.forEach((cls, i) => {
      c.setStyle(this.colors[cls], THREE.LinearSRGBColorSpace);
      u.dye.value[i].set(c.r, c.g, c.b);
      u.who_at.value.setComponent(i, CLASS_ORDER.indexOf(cls));
    });
    return true;
  }

  clear(): void { this.on = this.posed = false; this.t = this.open = -1; }

  /**
   * age: 함께 쏘기 시작한 뒤 흐른 초(아직이거나 컷인이 끝났으면 음수), active: 컷인이 도는가,
   * ready: 뒤의 장면(신수나 비행)이 이어받을 수 있나, calm: 번쩍임을 줄인다.
   */
  update(dt: number, age: number, active: boolean, ready: boolean, calm: boolean, shake = 1): void {
    if (!this.on) return;
    if (active) this.t = age;
    else if (this.t >= 0) this.t = Math.max(FOUR_STRIKE.burst, this.t + dt);      // 건너뛰면 곧바로 깨진다
    else { this.clear(); return; }
    if (this.t < 0) return;
    const burst = this.t - FOUR_STRIKE.burst, u = this.quad.material.uniforms;
    if (burst >= 0 && ready) this.open = this.open < 0 ? 0 : this.open + dt;
    if (this.open > OPEN) { this.clear(); return; }
    u.at.value = Math.min(this.t, FOUR_STRIKE.burst);
    u.burst_age.value = burst < 0 ? -1 : burst;
    u.open_age.value = this.open;
    strikeRecoil(u.recoil.value, this.t, this.open, calm).multiplyScalar(shake);
    this.calm = calm;
    u.gain.value = calm ? .3 : 1;
  }

  draw(gl: THREE.WebGLRenderer): void {
    if (!this.on || this.t < 0) return;
    gl.getDrawingBufferSize(this.size);
    this.quad.material.uniforms.res.value.copy(this.size);
    const auto = gl.autoClear, shadows = gl.shadowMap.autoUpdate, alpha = gl.getClearAlpha(), before = gl.getRenderTarget();
    gl.getClearColor(this.clearColor);
    gl.shadowMap.autoUpdate = false;
    try {
      if (this.t < FOUR_STRIKE.burst || !this.posed) {
        gl.autoClear = true;
        gl.setClearColor(0, 0);
        this.pose(gl);
      }
      gl.setRenderTarget(before);
      gl.autoClear = false;
      gl.render(this.scene, this.eye);
    } finally {
      gl.setRenderTarget(before);
      gl.setClearColor(this.clearColor, alpha);
      gl.autoClear = auto;
      gl.shadowMap.autoUpdate = shadows;
    }
  }

  private pose(gl: THREE.WebGLRenderer): void {
    const aspect = this.size.x / Math.max(1, this.size.y), ux = Math.max(aspect, 1), uy = Math.max(1, 1 / aspect), tall = Math.max(.62 * uy, .344 * ux);
    const u = this.quad.material.uniforms, since = Math.min(this.t, FOUR_STRIKE.burst) - FOUR_STRIKE.hit, clock = Math.max(0, this.t);
    const { pan, focus, push, tighten, hand } = strikeFocus(clock, this.calm);
    const travel = u.pan.value = pan < 1 && this.cast.every(cls => this.booths![cls].eyes && this.booths![cls].grip) ? pan : 1;
    this.cast.forEach((cls, i) => {
      const b = this.booths![cls], look = LOOK[cls], side = i % 2 ? 1 : -1, up = i < 2 ? 1 : -1, flip = look.side !== side;
      u.mirror.value.setComponent(i, flip ? 1 : 0);
      const { attack, face, shot } = fourFinisher(cls, clock);
      b.bow?.restore();
      b.actor.setExpression?.(null);
      finisher(b, clock, attack, travel < 1 || hand > 0, travel);
      b.actor.setExpression?.(focus ? 'focus' : face, clock + i * .031);
      b.actor.setWind?.(strikeGust(since), clock + CLASS_ORDER.indexOf(cls) * .37, new THREE.Color(this.colors[cls]).getHex());
      b.sun.position.set(side * 30, 45, 40);
      const cam = this.cam;
      const close = GRIP[cls], lerp = THREE.MathUtils.lerp;
      const gripSpan = ((cls === 'sword' ? .79 : cls === 'archer' ? .67 : .65) - .10 * tighten) * Math.max(1, .85 / aspect);
      const bank = close.bank + side * .14 * (1 - tighten);
      if (b.grip && (travel < 1 || hand > 0)) {
        // 날밑과 칼집 사이가 보이도록 검은 손보다 조금 앞을 겨눈다.
        b.grip.localToWorld(this.gripAt.set(0, cls === 'sword' ? .07 + .045 * tighten : .025, cls === 'archer' ? -.09 + .17 * tighten : 0));
      }
      if (b.eyes && travel < 1) {
        // 눈썹과 두 눈을 잡은 구도에서 손 쪽으로 초점을 옮긴다.
        b.eyes.getWorldPosition(this.eyeAt);
        const head = b.eyes.userData.faceSize ?? FACE_SIZE_DEFAULT;
        const brow = BROW[cls];
        const span = head * (brow.span - .32 * push), distance = 2.6 - .52 * push;
        b.eyes.getWorldDirection(this.offset);
        cam.position.copy(this.eyeAt).addScaledVector(this.offset, distance);
        cam.lookAt(this.eyeAt);
        cam.rotateZ(brow.bank);
        cam.translateY((brow.lift - .045 * push) * (aspect < 1 ? .78 : 1));
        this.eyeAt.copy(cam.position).addScaledVector(this.offset, -distance);
        // 눈과 손의 실제 위치를 따라 초점을 내린다. 두 방향 사이에서 거리를 유지해 얼굴에 파고들지 않는다.
        this.v.set(1.35 * Math.sin(close.yaw), close.rise, 1.35 * Math.cos(close.yaw));
        const radius = lerp(distance, this.v.length(), travel);
        this.offset.lerp(this.v.normalize(), travel).setLength(radius);
        this.v.lerpVectors(this.eyeAt, this.gripAt, travel);
        cam.position.copy(this.v).add(this.offset);
        cam.lookAt(this.v);
        cam.rotateZ(lerp(brow.bank, bank, travel));
        cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(lerp(span / distance, gripSpan / 1.35, travel) * .5));
      } else {
        // 칸의 배우가 +Z를 향하므로 3인 카메라의 오른쪽은 -X다.
        const k = b.grip ? hand : 0;
        const lift = cls === 'priest' ? .075 * THREE.MathUtils.smoothstep(since, -.09, .09) : 0;
        this.v.set(-shot.lookRight, shot.lookUp + lift, shot.lookAhead);
        const turnWith = cls === 'priest' ? .34 * THREE.MathUtils.smoothstep(since, -.09, .10) : 0;
        const az = lerp(Math.atan2(-shot.right, shot.ahead) + look.yaw + turnWith, close.yaw, k);
        const dist = lerp(Math.hypot(shot.right, shot.ahead) * look.padding * THREE.MathUtils.clamp(.92 / aspect, 1, 1.65), 1.35, k);
        cam.fov = lerp(shot.fov, THREE.MathUtils.radToDeg(2 * Math.atan(gripSpan / 2.7)), k);
        cam.position.set(Math.sin(az) * dist, lerp(shot.up + lift + (cls === 'sword' ? .28 : 0), close.rise, k), Math.cos(az) * dist);
        if (k) {
          this.v.lerp(this.gripAt, k);
          cam.position.addScaledVector(this.gripAt, k);
        }
        cam.lookAt(this.v);
        cam.rotateZ(lerp(shot.roll, bank, k));
      }
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      if (travel > 0 && travel < 1) {
        this.v.subVectors(this.gripAt, this.eyeAt).transformDirection(cam.matrixWorldInverse);
        u.motion.value[i].set((flip ? -1 : 1) * this.v.x / cam.aspect, this.v.y);
      }
      if (b.grip && hand > 0) {
        const edge = cls === 'sword' ? .244 : cls === 'mage' ? .16 : cls === 'priest' ? .12 : 0;
        b.grip.localToWorld(this.v.set(0, edge, cls === 'archer' ? .09 : 0)).project(cam);
        const scale = tall * 1.02 * .5; // panel()의 그림 확대와 클립 좌표를 반영한다.
        u.sparkAt.value[i].set(side * ux * .25 + (flip ? -1 : 1) * this.v.x * scale * cam.aspect, up * uy * .25 + this.v.y * scale);
      }
      if (b.tip) b.tip.getWorldPosition(this.v); else this.v.set(0, 1.1, .7);
      this.v.applyMatrix4(cam.matrixWorldInverse);
      const k = cam.projectionMatrix.elements[5] / (2 * Math.max(.2, -this.v.z)), sx = this.v.x * k, sy = this.v.y * k;      // 그림 높이 = 1
      // 휘두른 무기 끝이 칸을 벗어나도 줄기는 제 칸 안, 가운데에서 조금 떨어진 곳에서 나온다
      const x = side * (side * ux * .25 + (flip ? -sx : sx) * tall), y = up * (up * uy * .25 + sy * tall);
      const clamp = THREE.MathUtils.clamp;
      u.tip.value[i].set(side * clamp(x, .17 * ux, .4 * ux), up * clamp(y, .09 * uy, .4 * uy), FOUR_STRIKE.hit, look.wide);
      gl.setRenderTarget(this.targets[i]);
      gl.render(b.scene, cam);
    });
    this.posed = true;
  }
}
