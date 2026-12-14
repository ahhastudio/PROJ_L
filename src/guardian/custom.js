// Preview of the five-rank Lazy Hero meshes. The bundled GLB stores pigment,
// unlock rank and limb weights in COLOR_0; it has no skeletal clips.
import * as T from 'three';
const BEASTS = {
  sword: {
    kind: 'tiger',
    body: 0xe9f1ff,
    accent: 0x1c2740,
    glow: 0xffffff,
    // 앞뒤 다리의 원래 길이와 좌우로 엇갈린 발 위치를 기준으로 어깨, 팔꿈치, 발을 나눠 움직인다.
    move: `
      float fore = q.z < 0.0 ? 1.0 : -1.0;
      float side = sign(q.x);
      float stride = uTime * 10.8;
      float phase = stride - .39 * side + (fore < 0.0 ? 2.84 : 0.0);
      // 발은 착지 구간에서 뒤로 밀고, 회수할 때 들어 올린다. 두 관절 길이로 팔꿈치의 굽힘을 구한다.
      float push = cos(phase);
      float lift = max(0., -sin(phase));
      vec2 paw = vec2(-.97 * push, .33 * push * push + .52 * lift);
      vec2 axis = paw + vec2(0., -1.363);
      float span = length(axis);
      vec2 bend = fore * vec2(-axis.y, axis.x) / span;
      vec2 elbow = axis * .5 + bend * sqrt(max(.0, .562 - .25 * span * span));
      vec2 offset = (elbow - vec2(fore * .31, -.698)) * color.g + paw * color.b;
      // 뒷발이 앞으로 모일 때 허리가 휘고 도약하면 펴진다. 발까지 골반과 함께 옮긴다.
      float tuck = .5 - .5*cos(stride-.18);
      float hip = smoothstep(-.52,1.37,q.z);
      q.z += hip*(.105-.28*tuck);
      q.y += (.225*tuck-.085) * (1.-smoothstep(.06,1.51,abs(q.z-.43))) * (1.-color.b);
      q.zy += offset;
      float tail = smoothstep(2.46,3.56,q.z) * smoothstep(1.13,1.72,q.y);
      q.x += sin(q.z * 1.2 - uTime * 5.1) * .25 * tail;
      q.y += cos(q.z * 1.2 - uTime * 5.1) * .12 * tail;
    `,
  },
  archer: {
    kind: 'dragon',
    body: 0x1064cf,
    accent: 0xb8f4ff,
    glow: 0x9fe4ff,
    // 하늘을 헤엄치듯 위아래로 물결친다(옆으로도 조금): 머리는 곧고 꼬리로 갈수록 크게, 물결은 머리에서 꼬리로 흘러간다
    move: 'float w = smoothstep(-4.5, 0.5, q.z) * (0.45 + 0.11 * max(0.0, q.z + 1.0)); float ph = q.z * 0.5 - uTime * 5.5; q.y += sin(ph) * w * 1.25; q.x += sin(ph * 0.7 - 0.8) * w * 0.6;',
  },
  mage: {
    kind: 'phoenix',
    body: 0xff3d12,
    accent: 0xffd23a,
    glow: 0xffe08a,
    // 날갯짓: 내리칠 때 빠르고 올릴 때 느리다. 깃끝은 늦게 따라 휜다. 꼬리깃은 너울진다
    move: 'float ax = max(0.0, abs(q.x) - 0.67) * (1.0 - smoothstep(1.6, 2.8, q.z)); float fl = sin(uTime * 7.0 + 0.6 * sin(uTime * 7.0)); float tip = sin(uTime * 7.0 - 0.18 * ax + 0.6 * sin(uTime * 7.0)); q.y += (fl * 0.43 + 0.1) * ax + tip * 0.05 * ax * ax; float tl = max(0.0, q.z - 1.0); q.x += sin(q.z * 0.9 - uTime * 4.5) * 0.16 * tl; q.y += cos(q.z * 0.9 - uTime * 4.5) * 0.1 * tl;',
  },
  priest: {
    kind: 'tortoise',
    body: 0x24358f,
    accent: 0x2fd6bd,
    glow: 0x9fd0ff,
    // 헤엄치듯 대각선 다리끼리 노를 젓고(앞으로 갈 때 든다), 뱀은 천천히 머리를 흔들며 둘러본다
    move: 'float lg = color.b; float ph = uTime * 6.0 + (q.x * q.z > 0.0 ? 0.0 : 3.1416); q.z += sin(ph) * lg * 0.54; q.y += max(0.0, cos(ph)) * lg * 0.3; float sn = smoothstep(2.63, 3.41, q.y); q.x += sin(uTime * 3.2 - 3.4) * .33 * sn; q.z += cos(uTime * 2.1 - 2.7) * .19 * sn;',
  },
};

// Shorter plumes, a tighter coil, and a compact stride while still a spirit.
// Apply after the joint animation so the feet and tail stay attached.
const GROW = {
  tiger: 'q.z *= .74 + .26 * growth; q.y = mix(1.48,q.y,.85+.15*growth);',
  dragon: 'q.z *= .56 + .44*growth; q.x *= .83+.17*growth;',
  phoenix: 'q.x *= .59+.41*growth; q.z *= .59+.41*growth; q.y *= .8+.2*growth;',
  tortoise: 'q.y -= max(0.,q.y-2.)*.44*(1.-growth); q.z *= .76+.24*growth;',
};

// The exporter packs ten pigments per rank in the red channel.
const VERTEX = (move, kind) => `
#include <common>
attribute vec3 color;
uniform float uTime; uniform float uExpand; uniform float uLevel;
varying float vAccent; varying vec3 vN;
void main() {
  vec3 q = position;
  float mark = floor(color.r * 50. + .5);
  vAccent = mod(mark,10.);
  float growth = (uLevel-1.)*.25;
  ${move}
  ${GROW[kind]}
  float width = vAccent == 5. ? .32 : vAccent == 4. ? .12 : 1.;
  q += normal * uExpand * width;
  float size = .39 + .61*growth;
  q = vec3(0.,${kind === 'tiger' || kind === 'tortoise' ? '1.4' : '0.'},0.)*(1.-size)+q*size;
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  vN = normalMatrix * normal;
  gl_Position = projectionMatrix * mv;
  if (floor(mark/10.) >= uLevel) gl_Position = vec4(2.,2.,2.,1.);
}`;
const FRAGMENT = `
#include <common>
uniform float uLevel; uniform vec3 uEye; uniform vec3 uBody; uniform vec3 uAccent; uniform vec3 uGlow; uniform float uHull;
varying float vAccent; varying vec3 vN;
void main() {
  vec3 n = normalize(vN); vec3 v = vec3(0.,0.,1.);
  float facing = abs(dot(n, v));
  vec3 ink = vec3(.008,.005,.022);
  float pigment = floor(vAccent+.5);
  vec3 c = uBody;
  if (pigment == 1.) c = uAccent;
  if (pigment == 2.) c = ink;
  if (pigment == 3.) c = vec3(1.,.48,.039);
  if (pigment == 4.) c = uEye;
  if (pigment == 5.) c = vec3(1.,.935,.785);
  if (pigment == 6.) c = vec3(.079,.002,.016);
  if (pigment == 7.) c = vec3(.7,.028,.073);
  if (pigment == 8.) c = mix(ink,uBody,.24);
  if (pigment == 9.) c = uGlow;
  float lit = dot(n, normalize(vec3(.28,.82,.48)));
  float spirit = 1.-smoothstep(1.,4.,uLevel);
  vec3 ether = mix(uBody,uGlow,.32);
  float rim = pow(1. - facing, 2.4);
  c *= lit > .34 ? 1. : lit > -.12 ? .8 : .49;
  if (lit < -.12) c *= vec3(.85,.93,1.06);
  if (pigment != 2. && pigment != 6.) {
    c = mix(c,uGlow,.28*rim);
    c += uGlow*.36*smoothstep(.67,.76,rim);
    // A luminous spirit gradually takes on solid ink and local colour.
    c = mix(c,mix(c*.33,ether,.22) + ether*(.08+.86*rim),spirit);
  }
  if (pigment == 4. || pigment == 9.) c = mix(uEye,vec3(1.),.42)+uEye*.29;
  c = mix(c, mix(ink,ether,.53*spirit), uHull);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

const profiles = {
  tiger: [0x28daff, 10.8, 1.78, 4.05],
  phoenix: [0xffc229, 7, 1.05, 8.3],
  dragon: [0xffbc20, 5.5, 0.55, 6.35],
  tortoise: [0x19ffb4, 6, 2.21, 5],
};

export function makeGuardian(asset, kind) {
  const look = Object.values(BEASTS).find((b) => b.kind === kind);
  const [eye, speed, cy, height] = profiles[kind];
  const geo = asset.scene.getObjectByName(kind).geometry;
  geo.computeBoundingBox();
  const size = geo.boundingBox.getSize(new T.Vector3());
  size.y = height;
  const center = geo.boundingBox.getCenter(new T.Vector3());
  const uLevel = { value: 5 },
    uTime = { value: 0 };
  const material = (hull) =>
    new T.ShaderMaterial({
      uniforms: {
        uBody: { value: new T.Color(look.body) },
        uAccent: { value: new T.Color(look.accent) },
        uGlow: { value: new T.Color(look.glow) },
        uEye: { value: new T.Color(eye) },
        uLevel,
        uTime,
        uExpand: { value: hull ? 0.039 : 0 },
        uHull: { value: Number(hull) },
      },
      vertexShader: VERTEX(look.move, kind),
      fragmentShader: FRAGMENT,
      side: hull ? T.BackSide : T.FrontSide,
    });
  const scene = new T.Scene();
  const body = new T.Mesh(geo, material(false));
  const line = new T.Mesh(geo, material(true));
  line.renderOrder = -1;
  body.add(line);
  // External models face +Z. The game models charge toward -Z.
  body.rotation.y = Math.PI;
  body.position.set(0, -cy, center.z);
  scene.add(body);
  return {
    scene,
    size,
    duration: (2 * Math.PI) / speed,
    pose(time, level) {
      uTime.value = time;
      uLevel.value = level;
      const phase = time * speed;
      const lift =
        kind === 'tiger'
          ? 0.075 * (1 - Math.cos(2 * phase))
          : kind === 'phoenix'
            ? -0.35 * Math.sin(phase + 0.6 * Math.sin(phase))
            : kind === 'dragon'
              ? 0.32 * Math.sin(phase)
              : 0.18 * Math.abs(Math.sin(phase));
      body.position.y = lift - cy;
      body.rotation.x =
        kind === 'tiger'
          ? -0.065 * Math.sin(phase + 0.9)
          : kind === 'phoenix'
            ? 0.05 * Math.cos(phase)
            : -0.03 * Math.sin(phase * 2);
    },
  };
}
