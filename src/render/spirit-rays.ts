// 네 신수의 색 광선: 저마다 제 신수의 꼬리에서 나와 에너지파를 감고 돌며 뒤로 휘날린다. 앞은 -z, 원점은 광선의 머리.
// 굵은 줄기 넷(신수마다 하나)과, 그보다 빨리 돌며 뒤로 스쳐 가는 짧은 획들을 한 메시로 그린다.
import * as THREE from 'three';
import type { ClassId } from '../sim/types';
import { FRAG_HEAD, FRAG_TAIL, VERT_HEAD, uniforms } from './toon-fx';

/** 금빛 광선 위에서 넷이 또렷이 갈리는 색: 백호 흰빛, 청룡 파랑, 주작 주홍, 현무 청록. */
const DYE: Record<ClassId, readonly [body: number, deep: number]> = {
  sword: [0xf2f6ff, 0x8f9fd8], archer: [0x2f8cff, 0x1238c8], mage: [0xff4d1c, 0xb3102e], priest: [0x1fd8b4, 0x0b6f86],
};
/** 직업의 신수 색(밝은 색, 짙은 색). */
export const spiritTone = (cls: ClassId): readonly [body: number, deep: number] => DYE[cls];
/** 직업의 신수 색. */
export const spiritDye = (cls: ClassId): number => DYE[cls][0];
const SEGMENTS = 110, STROKES = 14, STROKE_SEGMENTS = 14;
/** 광선이 뒤로 한 바퀴 감기는 길이의 역수(라디안/m): 회오리일 때와 광선을 감쌀 때. */
const LOOSE_TWIST = .2, TIGHT_TWIST = .31;

function geometry(): THREE.BufferGeometry {
  const at: number[] = [], lane: number[] = [], index: number[] = [];
  const ribbon = (segments: number, ray: number, kind: number, seed: number): void => {
    const base = at.length / 3;
    for (let i = 0; i <= segments; i++) for (const edge of [-1, 1]) {
      at.push(i / segments, edge, 0);
      lane.push(ray, kind, seed);
      if (i < segments && edge < 0) { const v = base + i * 2; index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); }
    }
  };
  for (let ray = 0; ray < 4; ray++) ribbon(SEGMENTS, ray, 0, ray * .27);
  for (let i = 0; i < STROKES; i++) ribbon(STROKE_SEGMENTS, i % 4, 1, (i * .618034) % 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('lane', new THREE.Float32BufferAttribute(lane, 3));
  g.setIndex(index);
  return g;
}

const VERTEX = /* glsl */ `${VERT_HEAD}
attribute vec3 lane;
uniform float uTime, uForm, uGrow, uCore, uLong, uGone, uSlim, uCurl, uFloor;
uniform vec4 uHead[4];
uniform vec3 uBody[4], uShade[4];
varying vec3 vRay, vDye, vDark;
varying float vKind;
/** 화면에서 보이는 에너지파의 반지름(makeBeam과 같은 법칙) */
float beamRadius(float z) {
  float depth = -(modelViewMatrix[3].z + modelViewMatrix[2].z * z);
  float lens = max(projectionMatrix[0][0], projectionMatrix[1][1]);
  return min(1.42 * uCore, .20 * max(0., depth) / (lens * max(.0001, length(modelViewMatrix[0].xyz))));
}
vec3 path(float t, vec4 head, out float body) {
  float back = t * uLong, z = head.z + back;
  body = beamRadius(z);
  float twist = mix(uCurl, ${TIGHT_TWIST}, uForm), a, r;
  if (lane.y < .5) {
    // 머리에서 터진 맥박이 줄기를 부풀리며 뒤로 달려간다
    float beat = fract(uTime * 1.75) * 1.5, bulge = exp(-pow((t - beat) / (.05 + .05 * beat), 2.));
    float hug = body * (1.24 + .85 * bulge + .16 * sin(back * .6 - uTime * 15. + lane.x * 1.9));
    float loose = head.y * (1. - .55 * t);
    r = mix(loose, mix(head.y, hug, smoothstep(0., .13, t)), uForm);
    a = head.x - back * twist;
  } else {
    r = body * (1.7 + .95 * fract(lane.z * 7.3) + .35 * sin(uTime * 9. + lane.z * 40.));
    a = lane.z * 6.2832 * 3. + uTime * 12. - back * twist * 1.35;
  }
  return vec3(cos(a) * r, sin(a) * r, z);
}
void main() {
  int ray = int(lane.x + .5);
  vec4 head = uHead[ray];
  float u = position.x, body, next, t, w;
  if (lane.y < .5) {
    t = pow(u, 1.4) * uGrow;
    // 붓으로 그은 듯 굵기가 흐르고, 맥박이 지나가는 자리에서 굵어진다
    float brush = .62 + .38 * sin(t * uLong * .55 - uTime * 19. + lane.x * 2.3);
    w = mix(.3, .27, uForm) * uSlim * brush * smoothstep(0., .13, u) * (1. - smoothstep(.45, 1., u)) + .006;
  } else {
    // 짧은 획: 앞에서 나타나 뒤로 스쳐 간다
    float run = fract(uTime * (1.15 + .7 * fract(lane.z * 3.7)) + lane.z);
    t = run * 1.05 + (u - .5) * (.1 + .12 * run);
    w = .085 * pow(sin(3.14159 * u), .7) * uForm;
  }
  vec3 here = path(t, head, body), there = path(t + .003, head, next);
  // 아래로 감길 때는 땅속으로 들어가지 않고 땅을 스치며 미끄러진다
  float ground = uFloor + w * mix(1., body, uForm);
  here.y = max(here.y, ground); there.y = max(there.y, ground);
  vec4 mv = modelViewMatrix * vec4(here, 1.);
  vec3 along = (modelViewMatrix * vec4(there, 1.)).xyz - mv.xyz;
  // 가늘게 두른 자락은 카메라 앞을 스칠 때도 굵은 띠로 보이지 않는다
  if (uSlim < 1.) w = min(w, .02 * -mv.z / length(modelViewMatrix[0].xyz));
  vec3 across = cross(along, mv.xyz);
  across /= max(.0001, length(across));
  float size = mix(1., body, uForm) * length(modelViewMatrix[0].xyz);
  mv.xyz += across * (position.y * w * size * head.w * (1. - uGone) * step(0., t));
  vRay = vec3(u, position.y, t * uLong); vKind = lane.y;
  vDye = uBody[ray]; vDark = uShade[ray];
  vP = here; vUv = uv; vN = vec3(0., 0., 1.); vV = vN;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;

const FRAGMENT = /* glsl */ `${FRAG_HEAD}
varying vec3 vRay, vDye, vDark;
varying float vKind;
void main() {
  float u = vRay.x, e = abs(vRay.y);
  float grain = n3(vec3(vRay.z * 1.1 - uTime * 21., vRay.y * 1.6, vDye.r * 9. + vKind * 5.));
  // 끝은 붓이 마르듯 갈라진다
  if (vKind < .5 && grain < (u - .5) * 1.9) discard;
  if (e > .9 + .25 * (grain - .3)) discard;
  float core = .16 + .34 * (grain - .4);
  vec3 c = e < core ? mix(vDye, vec3(1.), .85) : e < .72 ? vDye : vDark;
  // 줄기를 타고 뒤로 달리는 밝은 마디
  float bead = abs(fract(vRay.z * .09 - uTime * 2.6) - .5);
  if (vKind < .5 && bead * 7. + e * 1.35 < .85) c = vec3(1.);
  if (e > .84 + .1 * (grain - .5)) c = uInk;
  gl_FragColor = vec4(c, 1.);
  ${FRAG_TAIL}`;

export class SpiritRays {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly heads = Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0));

  constructor(order: readonly ClassId[]) {
    this.mesh = new THREE.Mesh(geometry(), new THREE.ShaderMaterial({
      uniforms: uniforms({ hot: 0xffffff, warm: 0xffffff, deep: 0xffffff, ink: 0x1a1030 }, {
        uForm: { value: 0 }, uGrow: { value: 0 }, uCore: { value: 1 }, uLong: { value: 1 }, uGone: { value: 0 }, uSlim: { value: 1 }, uCurl: { value: LOOSE_TWIST }, uFloor: { value: -1e4 },
        uHead: { value: this.heads },
        uBody: { value: order.map((c) => new THREE.Color(DYE[c][0])) }, uShade: { value: order.map((c) => new THREE.Color(DYE[c][1])) },
      }),
      vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide,
    }));
    this.mesh.material.forceSinglePass = true;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** 에너지파 없이 신수마다 도는 원을 따라 안으로 감기는 짧은 자락만 남긴다(2·3인). long: 뒤로 물러나는 길이(m). 몸 뒤로 늘어지지 않게 짧고 많이 감는다. */
  trail(grow: number, long: number): void {
    const u = this.mesh.material.uniforms;
    this.set(0, grow, 1, long);
    u.uLong.value = long; u.uSlim.value = .7; u.uCurl.value = 1.9 / long;
  }

  /** 축에서 땅까지의 높이(줄기의 좌표, 아래가 음수). */
  ground(y: number): void { this.mesh.material.uniforms.uFloor.value = y; }

  /** i번째(직업 순서) 줄기의 머리: 축에서 본 자리(m)와 켜진 정도 0..1. */
  head(i: number, x: number, y: number, z: number, on: number): void {
    this.heads[i].set(Math.atan2(y, x), Math.hypot(x, y), z, on);
  }
  /** i번째 줄기의 굵기만 on배로 줄인다(자리는 head 그대로). */
  thin(i: number, on: number): void { this.heads[i].w *= on; }

  /** form: 에너지파를 감싼 정도(0이면 신수 꼬리에서 풀려나는 회오리), grow: 줄기가 뻗은 정도, core: 광선 단면의 배율, long: 광선의 길이(m), gone: 거둔 정도. */
  set(form: number, grow: number, core: number, long: number, gone = 0): void {
    const u = this.mesh.material.uniforms;
    this.mesh.visible = grow > .01 && gone < 1;
    u.uForm.value = form; u.uSlim.value = 1; u.uCurl.value = LOOSE_TWIST; u.uGrow.value = grow; u.uCore.value = core; u.uGone.value = gone;
    u.uLong.value = THREE.MathUtils.lerp(16, long, form);
  }
}
