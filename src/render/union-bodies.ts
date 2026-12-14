// 둘·셋 합동기 열 가지의 몸(넷은 사방신이 꼬인 나선 그대로다): 회오리, 불꽃 칼날, 해를 업은 칼날, 불화살 떼, 긴 빛줄기, 졸린 해, 폭탄, 자명종, 등불, 별.
// 원점은 기술 자리(땅 위 BODY_HEIGHT m)이고 앞은 -z. 카메라는 뒤(+z)에서 본다.
import * as THREE from 'three';
import { addOutline, glowTexture, toonMaterial } from './toon';
import { FIRE, HOLY, makeBeam, makeFlame, makeSlash } from './toon-fx';

/** 기술 자리의 땅에서의 높이(m). */
export const BODY_HEIGHT = 2.2;
/** 폭탄이 통통 튀는 높이(m). */
const HOP = 7;

export interface UnionBody {
  group: THREE.Group;
  /** 기울어져도 받침과 외곽선이 땅에 닿지 않는 중심 높이(m). */
  minHeight?: (scale: number) => number;
  /** t: 시각(초), d: 날아간 거리(m). */
  update(t: number, d: number): void;
}

const INK = 0x2b1a20;

function solid(parent: THREE.Object3D, geo: THREE.BufferGeometry, color: number, at: readonly [number, number, number] = [0, 0, 0], emissive = 0x000000): THREE.Mesh {
  const m = new THREE.Mesh(geo, toonMaterial(color, { emissive }));
  m.position.set(...at);
  addOutline(m, 0.07);
  parent.add(m);
  return m;
}

function halo(parent: THREE.Object3D, color: number, size: number, opacity = 0.5): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, blending: THREE.AdditiveBlending, opacity, depthWrite: false, fog: false }));
  s.scale.setScalar(size);
  parent.add(s);
  return s;
}

/** 눈 감고 조는 얼굴(+z를 본다). */
function sleepyFace(parent: THREE.Object3D, z: number, k: number): void {
  for (const x of [-0.42, 0.42]) {
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 6, 14, Math.PI), new THREE.MeshBasicMaterial({ color: INK, fog: false }));
    eye.rotation.z = Math.PI;
    eye.position.set(x * k, 0.12 * k, z);
    eye.scale.setScalar(k);
    parent.add(eye);
  }
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.13, 14), new THREE.MeshBasicMaterial({ color: INK, fog: false }));
  mouth.position.set(0, -0.3 * k, z + 0.02);
  mouth.scale.setScalar(k);
  parent.add(mouth);
}

/** 빙 둘러 뻗는 햇살. */
function sunRays(r: number, n: number, color: number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, long = i % 2 ? 0.7 : 1.1;
    const ray = solid(g, new THREE.ConeGeometry(0.28 * r, long * r * 0.7, 4), color, [Math.cos(a) * r * 1.4, Math.sin(a) * r * 1.4, 0], color);
    ray.rotation.z = a - Math.PI / 2;
  }
  return g;
}

function starGeometry(r: number, depth: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2, k = i % 2 ? r * 0.5 : r;
    if (i) s.lineTo(Math.cos(a) * k, Math.sin(a) * k); else s.moveTo(Math.cos(a) * k, Math.sin(a) * k);
  }
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: r * 0.12, bevelThickness: depth * 0.4, bevelSegments: 2 }).translate(0, 0, -depth / 2);
}

/** 종이처럼 얇은 바람 띠. 나선 위쪽은 넓어지고 한 획의 양 끝은 점으로 모인다. */
function windRibbon(layer: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(1, 1, 48, 1);
  const pos = geo.getAttribute('position'), uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const t = uv.getX(i), side = uv.getY(i) - 0.5;
    const a = t * (4.8 + layer % 3 * 0.56);
    const y = -1.98 + layer * 0.76 + 1.49 * t + 0.12 * Math.sin(a + layer);
    const w = (0.78 + layer * 0.083) * Math.sin(t * Math.PI) ** 0.73;
    const r = 0.69 + (y + 2) * 0.58 + side * w * 0.66 + 0.12 * Math.sin(a * 2);
    pos.setXYZ(i, r * Math.cos(a), y + side * w, -r * Math.sin(a));
  }
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uShade: { value: new THREE.Color(layer % 2 ? 0x89ebbc : 0x45cbb6) } },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      void main(){
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec2 vUv;
      uniform vec3 uShade;
      void main(){
        float t = vUv.x, v = vUv.y;
        float scratch = sin(t * 37.0 + 2.2 * sin(t * 10.0));
        float rim = min(v, 1.0 - v) + 0.015 * scratch;
        if (abs(v - 0.73 - 0.05 * scratch) < 0.038 && t > 0.62) discard;
        vec3 ink = vec3(0.012, 0.026, 0.055);
        vec3 paper = vec3(0.9, 1.0, 0.96);
        vec3 c = v > 0.46 + 0.1 * scratch ? paper : v > 0.23 ? uShade : uShade * 0.47;
        if (v < 0.32 && fract(t * 70.0 - 1.7 * v) < 0.16) c = ink;
        if (rim < 0.057 || (v < 0.4 && abs(v - 0.33 + scratch * 0.017) < 0.022 && t < 0.53)) c = ink;
        gl_FragColor = vec4(c, 1.0);
        #include <logdepthbuf_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(geo, material);
}

const BUILD: Record<string, (g: THREE.Group) => UnionBody['update']> = {
  // 바람 가르기: 나뭇잎을 감아 올리는 회오리
  sword_archer(g) {
    const ribbons = Array.from({ length: 8 }, (_, i) => windRibbon(i));
    g.add(...ribbons);
    const leaves = Array.from({ length: 14 }, (_, i) => solid(g,
      new THREE.OctahedronGeometry(1).scale(0.46, 0.06, 0.24),
      [0x5fbf3a, 0xf0a030, 0xd8e860][i % 3]));
    return (t) => {
      ribbons.forEach((m, i) => {
        m.rotation.y = i * 2.4 + t * (9.2 - i * 0.35);
        m.position.x = Math.sin(t * 5 + i * 0.46) * 0.08 * i;
        m.rotation.z = Math.sin(t * 4 + i) * 0.052;
      });
      leaves.forEach((m, i) => {
        const k = (t * 0.7 + i / leaves.length) % 1, a = -t * 8 + i * 2.4, r = 1.15 + k * 4.75;
        m.position.set(Math.cos(a) * r, -1.8 + k * 7, Math.sin(a) * r);
        m.rotation.set(t * 6 + i, t * 4, i);
      });
    };
  },
  // 불꽃 검기: 활활 타는 칼날
  sword_mage(g) {
    const blade = makeSlash(FIRE);
    blade.scale.set(5, 2.6, 2);
    blade.position.y = 0.2;
    g.add(blade);
    const flames = [-4, -2, 0, 2, 4].map((x) => {
      const f = makeFlame(FIRE);
      f.position.set(x, 0.45, 0.6 + x * x * 0.07);
      g.add(f);
      return f;
    });
    return (t) => {
      blade.scale.y = 2.5 + Math.sin(t * 7) * 0.18;
      flames.forEach((f, i) => f.scale.setScalar(0.8 + Math.sin(t * 11 + i * 2) * 0.12));
    };
  },
  // 아침 햇살 베기: 아침 해를 업은 금빛 칼날
  sword_priest(g) {
    const blade = makeSlash(HOLY);
    blade.scale.set(7.5, 2.4, 2.4);
    blade.position.y = 0.15;
    g.add(blade);
    const sun = new THREE.Group();
    sun.position.set(0, 3.2, 1.5);
    solid(sun, new THREE.SphereGeometry(1.5, 24, 16), 0xffd24a, [0, 0, 0], 0x8a5a00);
    sleepyFace(sun, 1.5, 1.5);
    const rays = sunRays(1.5, 14, 0xffb52e);
    sun.add(rays);
    g.add(sun);
    halo(sun, 0xffe080, 8, 0.45);
    return (t) => { rays.rotation.z = t * 1.2; sun.position.y = 3.2 + Math.sin(t * 4) * 0.2; };
  },
  // 불똥 화살비: 불붙은 화살 떼
  archer_mage(g) {
    const arrows = [[0, 0.6, -1.6], [-1.7, 0.1, 0], [1.7, 0.1, 0], [-3.2, 0.9, 1.4], [3.2, 0.9, 1.4], [0, 2, 0.6]].map(([x, y, z]) => {
      const a = new THREE.Group();
      a.position.set(x * 1.25, y, z);
      a.scale.setScalar(1.5);
      solid(a, new THREE.CylinderGeometry(0.1, 0.1, 2.4, 8).rotateX(Math.PI / 2), 0xc98a45);
      solid(a, new THREE.ConeGeometry(0.34, 0.9, 8).rotateX(-Math.PI / 2), 0xfff04a, [0, 0, -1.5], 0x6a4a00);
      solid(a, new THREE.BoxGeometry(0.1, 0.7, 0.6), 0xff5a2a, [0, 0, 1.1]);
      solid(a, new THREE.BoxGeometry(0.7, 0.1, 0.6), 0xff5a2a, [0, 0, 1.1]);
      const f = makeFlame(FIRE);
      f.scale.setScalar(0.6);
      f.position.z = -1.3;
      a.add(f);
      g.add(a);
      return a;
    });
    return (t) => arrows.forEach((a, i) => { a.position.y += (Math.sin(t * 6 + i * 1.7) * 0.02); a.rotation.z = Math.sin(t * 5 + i) * 0.5; });
  },
  // 빛줄기 화살: 끝없이 긴 한 줄기 빛
  archer_priest(g) {
    const beam = makeBeam(HOLY, 46);
    beam.scale.set(1.15, 1.15, 1);
    g.add(beam);
    const rings = Array.from({ length: 7 }, () => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.13, 8, 32), new THREE.MeshBasicMaterial({ color: 0xfff0a0, fog: false }));
      g.add(m);
      return m;
    });
    halo(g, 0xffe890, 6, 0.6);
    return (t) => {
      beam.scale.x = beam.scale.y = 1.15 + Math.sin(t * 40) * 0.08;
      rings.forEach((m, i) => { const k = (t * 1.6 + i / rings.length) % 1; m.position.z = k * 22 - 1; m.scale.setScalar(1.5 - k * 0.9); });
    };
  },
  // 해돋이 불덩이: 쓰러뜨릴수록 커지는 졸린 해
  mage_priest(g) {
    const ball = new THREE.Group();
    solid(ball, new THREE.SphereGeometry(1.7, 28, 20), 0xffa52a, [0, 0, 0], 0x8a3000);
    sleepyFace(ball, 1.68, 1.6);
    for (const x of [-0.95, 0.95]) { const c = new THREE.Mesh(new THREE.CircleGeometry(0.24, 16), new THREE.MeshBasicMaterial({ color: 0xff6a5a, fog: false })); c.position.set(x, -0.32, 1.5); c.rotation.y = x * 0.5; ball.add(c); }
    const rays = sunRays(1.7, 16, 0xffd83a), glow = halo(g, 0xffa040, 9, 0.5);
    g.add(ball, rays);
    return (t) => { rays.rotation.z = -t * 1.6; rays.scale.setScalar(1 + Math.sin(t * 9) * 0.06); ball.rotation.z = Math.sin(t * 3) * 0.2; glow.scale.setScalar(9 + Math.sin(t * 8)); };
  },
  // 셋이서 한 방: 통통 튀는 커다란 폭탄
  sword_archer_mage(g) {
    const bomb = new THREE.Group();
    solid(bomb, new THREE.SphereGeometry(2, 28, 20), 0x3a3644);
    solid(bomb, new THREE.CylinderGeometry(0.6, 0.6, 0.5, 16), 0x5a5466, [0, 2, 0]);
    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
    // 곡면에 붙은 길쭉한 반사광과 옆의 짧은 흠집.
    shine.position.set(-0.83, 0.98, 1.54);
    shine.lookAt(shine.position.clone().multiplyScalar(2));
    shine.rotateZ(-0.52);
    shine.scale.set(0.96, 0.42, 0.18);
    const fleck = shine.clone();
    fleck.position.set(-1.27, 0.66, 1.4);
    fleck.scale.multiplyScalar(0.45);
    bomb.add(fleck);
    bomb.add(shine);
    solid(bomb, new THREE.TorusGeometry(0.7, 0.12, 8, 16, Math.PI * 0.7), 0xd8b070, [0.7, 2.2, 0]);
    const spark = makeFlame(FIRE);
    spark.position.set(1.2, 2.8, 0);
    bomb.add(spark);
    g.add(bomb);
    return (t, d) => {
      const u = (d % 45) / 45, up = 4 * u * (1 - u), k = 1 + Math.min(0.28, Math.max(0, 0.12 - Math.min(u, 1 - u)) * 3);
      bomb.position.y = up * HOP;
      bomb.scale.set(k, 2 - k, k);
      bomb.rotation.x = -u * Math.PI * 2;
      spark.scale.setScalar(0.45 + Math.sin(t * 30) * 0.1);
    };
  },
  // 셋이서 낮잠 깨기: 시끄럽게 울어 대는 자명종
  sword_archer_priest(g) {
    const c = new THREE.Group();
    solid(c, new THREE.CylinderGeometry(2, 2, 1.1, 32).rotateX(Math.PI / 2), 0xe8483a);
    const dial = new THREE.Mesh(new THREE.CircleGeometry(1.65, 32), new THREE.MeshBasicMaterial({ color: 0xfff8e8, fog: false }));
    dial.position.z = 0.57;
    c.add(dial);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, m = new THREE.Mesh(new THREE.CircleGeometry(i % 3 ? 0.07 : 0.14, 10), new THREE.MeshBasicMaterial({ color: INK, fog: false })); m.position.set(Math.cos(a) * 1.35, Math.sin(a) * 1.35, 0.6); c.add(m); }
    const hands = [0.75, 1.15].map((len) => { const h = new THREE.Mesh(new THREE.BoxGeometry(0.16, len, 0.06).translate(0, len / 2, 0), new THREE.MeshBasicMaterial({ color: INK, fog: false })); h.position.z = 0.63; c.add(h); return h; });
    for (const x of [-1, 1]) {
      const bell = solid(c, new THREE.SphereGeometry(0.85, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), 0xffcc3a, [x * 1.35, 1.75, 0], 0x5a3a00);
      bell.rotation.z = -x * 0.55;
      const foot = solid(c, new THREE.CylinderGeometry(0.18, 0.28, 0.9, 10), 0x4a3a44, [x * 1.2, -1.9, 0]);
      foot.rotation.z = x * 0.5;
    }
    const hammer = solid(c, new THREE.CylinderGeometry(0.12, 0.12, 1.2, 8).translate(0, 0.6, 0), 0x4a3a44, [0, 1.8, 0]);
    solid(hammer, new THREE.SphereGeometry(0.34, 12, 10), 0x4a3a44, [0, 1.25, 0]);
    c.position.y = 0.6;
    g.add(c);
    return (t) => {
      c.rotation.z = Math.sin(t * 42) * 0.14;
      c.position.x = Math.sin(t * 55) * 0.12;
      hammer.rotation.z = Math.sin(t * 46) * 0.7;
      hands[0].rotation.z = -t * 0.8; hands[1].rotation.z = -t * 6;
    };
  },
  // 셋이서 불 밝히기: 번개를 튀기는 등불
  sword_mage_priest(g) {
    const l = new THREE.Group(), bars = new THREE.Group();
    solid(l, new THREE.CylinderGeometry(1.2, 1.5, 0.5, 8), 0x7a4a2a, [0, -1.5, 0]);
    solid(l, new THREE.ConeGeometry(1.7, 1.3, 8), 0x7a4a2a, [0, 2.1, 0]);
    solid(l, new THREE.TorusGeometry(0.5, 0.12, 8, 20), 0x4a3a30, [0, 3.1, 0]);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; solid(bars, new THREE.CylinderGeometry(0.1, 0.1, 2.8, 8), 0x4a3a30, [Math.cos(a) * 1.15, 0.1, Math.sin(a) * 1.15]); }
    const f = makeFlame(HOLY);
    f.position.y = -0.2;
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfffbe0, fog: false }));
    l.add(bars, f, core);
    const glow = halo(l, 0xfff0a0, 10, 0.6);
    g.add(l);
    return (t) => {
      l.rotation.z = Math.sin(t * 4) * 0.22;
      bars.rotation.y = t * 1.5;
      f.scale.setScalar(0.75 + Math.sin(t * 17) * 0.1);
      glow.scale.setScalar(9 + Math.sin(t * 23) * 2);
    };
  },
  // 셋이서 별똥별: 무지개 꼬리를 끄는 큰 별
  archer_mage_priest(g) {
    const star = solid(g, starGeometry(2.3, 0.6), 0xffe04a, [0, 0.6, 0], 0x7a5200);
    const small = [0, 1, 2].map((i) => solid(g, starGeometry(0.7, 0.25), [0xff8ab0, 0x8adcff, 0xb8f080][i], [0, 0, 0], 0x222222));
    [0xff6a6a, 0xffb84a, 0xfff07a, 0x7ee08a, 0x6ac0ff].forEach((c, i) => {
      const r = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 15).rotateX(-Math.PI / 2).translate((i - 2) * 0.55, 0.3, 8.2), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, fog: false, transparent: true, opacity: 0.85, depthWrite: false }));
      g.add(r);
    });
    halo(g, 0xfff0a0, 8, 0.5);
    return (t) => {
      star.rotation.z = -t * 5;
      small.forEach((m, i) => { const a = t * 4 + i * 2.1; m.position.set(Math.cos(a) * 3.6, 0.6 + Math.sin(a) * 2.4, 1); m.rotation.z = t * 6; });
    };
  },
};

/** 그 조합의 몸. 따로 없으면(넷) null: 나선으로 난다. */
export function makeUnionBody(id: string): UnionBody | null {
  const build = BUILD[id];
  if (!build) return null;
  const group = new THREE.Group();
  const body: UnionBody = { group, update: build(group) };
  if (id === 'sword_mage_priest') {
    // 흔들리거나 기울어도 받침 끝까지의 거리는 일정하다. 매 프레임 높이가 출렁이지 않게 한다.
    const radius = Math.hypot(1.75, 1.5) + 0.07;
    body.minHeight = scale => radius * scale + 0.3;
  }
  return body;
}
