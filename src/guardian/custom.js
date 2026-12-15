import { TIGER_GAIT, TORTOISE_GAIT, TIGER_SPEED, TORTOISE_SPEED } from '../render/guardian-gait';
// Preview of the five-rank Lazy Hero meshes. The bundled GLB stores pigment,
// unlock rank and limb weights in COLOR_0; it has no skeletal clips.
import * as T from 'three';
const BEASTS = {
  sword: {
    kind: 'tiger',
    body: 0xe9f1ff,
    accent: 0x1c2740,
    glow: 0xffffff,
    move: TIGER_GAIT,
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
    move: TORTOISE_GAIT,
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
  tiger: [0x28daff, TIGER_SPEED, 1.78, 4.05],
  phoenix: [0xffc229, 7, 1.05, 8.3],
  dragon: [0xffbc20, 5.5, 0.55, 6.35],
  tortoise: [0x19ffb4, TORTOISE_SPEED, 2.21, 5],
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
      if (kind === 'phoenix') {
        body.position.y = -.35 * Math.sin(phase + .6 * Math.sin(phase)) - cy;
        body.rotation.x = .05 * Math.cos(phase);
      } else if (kind === 'dragon') {
        body.position.y = .32 * Math.sin(phase) - cy;
        body.rotation.x = -.03 * Math.sin(phase * 2);
      }
    },
  };
}
