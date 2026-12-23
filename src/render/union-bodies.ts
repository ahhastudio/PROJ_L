// 둘·셋 합동기 열 가지의 몸(넷은 사방신이 꼬인 나선 그대로다): 회오리, 화염 차륜, 날개 성검, 유성우, 별빛 화살, 졸린 해, 폭탄, 자명종, 등불, 별.
// 원점은 기술 자리(땅 위 BODY_HEIGHT m)이고 앞은 -z. 카메라는 뒤(+z)에서 본다.
import * as THREE from 'three';
import { addOutline, glowTexture, toonMaterial } from './toon';
import { FIRE, HOLY, makeBeam, makeFlame, makeSlash } from './toon-fx';

/** 기술 자리의 땅에서의 높이(m). */
export const BODY_HEIGHT = 2.2;
/** 폭탄이 통통 튀는 높이(m). */
const HOP = 1.65;
/** 몸의 맨 아래와 땅 사이의 틈(m). */
const GROUND_GAP = .3;
/**
 * 중심에서 맨 아래까지의 거리(m, 외곽선까지)와, 옆으로 기울 때 기운 만큼 더 내려가는 몫(m). 움직이는 내내 가장 낮은 점을 잰 값이라 매 프레임 높이가 출렁이지 않는다.
 * 몸을 고쳤으면 다시 잰다(union-bodies.test.ts가 지킨다).
 */
const REACH: Record<string, readonly [under: number, side: number]> = {
  sword_archer: [2.33, 1.3], sword_mage: [2.25, 1.35], sword_priest: [1.52, 5.8],
  archer_mage: [.53, 5.7], archer_priest: [2.31, 1.25], mage_priest: [2.44, 2.1],
  sword_archer_mage: [1.91, .9], sword_archer_priest: [2.05, 1.35], sword_mage_priest: [2.38, 0],
  archer_mage_priest: [2.69, 2],
};

/** 몸 전체를 줄이는 몫. 해와 궤도는 그대로 두면 다른 조합의 두 배가 넘어 화면을 가린다. */
const TRIM: Record<string, number> = { mage_priest: .5 };

export interface UnionBody {
  group: THREE.Group;
  /** 이 크기와 기울기(라디안)에서 몸의 맨 아래가 땅에 묻히지 않는 중심 높이(m). */
  minHeight(scale: number, lean?: number): number;
  /** t: 시각(초), d: 날아간 거리(m), twist: 신수와 합쳐지는 진행률. */
  update(t: number, d: number, twist?: number): void;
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

/** 뒤에서 보아도 형태가 남는 두께 있는 만화풍 장식. */
function plate(path: THREE.Shape, depth = .14): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(path, {
    depth, curveSegments: 8, bevelThickness: .035, bevelSize: .035, bevelSegments: 1,
  }).translate(0, 0, -depth / 2);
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
  // 불꽃 검기: 여섯 갈고리 날이 불붙은 차륜을 돌린다.
  sword_mage(g) {
    const wheel = new THREE.Group();
    const blade = new THREE.Shape();
    blade.moveTo(.95, -.52).quadraticCurveTo(2.1, -1.1, 3.55, .94)
      .quadraticCurveTo(2.22, .18, 1.75, .73).lineTo(2.1, 1.03).lineTo(.92, .57).closePath();
    const edge = plate(blade, .34);
    const fire = new THREE.Shape();
    fire.moveTo(1.22, -.38).quadraticCurveTo(2.2, -.75, 3.14, .56)
      .quadraticCurveTo(2.32, -.06, 1.28, .36).closePath();
    const inset = plate(fire, .06);
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      solid(wheel, edge, 0xff411c, [0, 0, 0], 0x9d1600).rotation.z = a;
      solid(wheel, inset, 0xffcb23, [0, 0, .24], 0xc75903).rotation.z = a;
    }
    solid(wheel, new THREE.TorusGeometry(1.28, .25, 8, 36), 0x432035);
    solid(wheel, new THREE.TorusGeometry(1.23, .095, 6, 36), 0xffcf41, [0, 0, .25], 0xe06700);
    solid(wheel, new THREE.SphereGeometry(1.06, 16, 12), 0xff5b0f, [0, 0, 0], 0xe04200);
    const core = solid(g, starGeometry(.84, .12), 0xfffb94, [0, 0, 1.08], 0xb68d1f);
    g.add(wheel);
    halo(g, 0xff551c, 9, .5);
    return (t) => {
      wheel.rotation.z = -t * 3.25;
      wheel.rotation.y = .25 * Math.sin(t * 3);
      wheel.rotation.x = -.26 + .15 * Math.cos(t * 3);
      core.scale.setScalar(.96 + .085 * Math.sin(t * 9));
    };
  },
  // 아침 햇살 베기: 수평으로 갈라지는 빛 위로 한 쌍의 날개와 성검이 펼쳐진다.
  sword_priest(g) {
    const slash = makeSlash(HOLY, true);
    slash.scale.set(6.8, 1.7, 1.85);
    slash.position.y = -.55;
    g.add(slash);
    const sword = new THREE.Group();
    const blade = new THREE.Shape();
    blade.moveTo(0, 5.4).lineTo(.53, 3.86).lineTo(.35, .82).lineTo(-.35, .82).lineTo(-.53, 3.86).closePath();
    solid(sword, plate(blade, .36), 0xfffcd2, [0, 0, 0], 0x93843b);
    solid(sword, new THREE.OctahedronGeometry(1).scale(.13, 1.85, .08), 0x74e4ff, [0, 2.75, .24], 0x00709e);
    solid(sword, new THREE.CylinderGeometry(.21, .18, 1.82, 8), 0x532838);
    solid(sword, new THREE.OctahedronGeometry(1).scale(2.1, .41, .48), 0xffc73e, [0, .88, .1], 0x9b5103);
    solid(sword, new THREE.OctahedronGeometry(.58), 0x45cbff, [0, .88, .52], 0x057ac0);
    solid(sword, new THREE.TorusGeometry(1.93, .105, 6, 48), 0xffe676, [0, 2, -.45], 0xbc6903);
    const feather = new THREE.Shape();
    feather.moveTo(.56, .8).quadraticCurveTo(2.9, 2.05, 6.38, 4.42)
      .quadraticCurveTo(4.04, .22, .56, .8);
    const plume = plate(feather);
    const wings = [-1, 1].map(side => {
      const wing = new THREE.Group();
      wing.scale.x = side;
      for (let i = 0; i < 4; i++) {
        const m = solid(wing, plume, i === 3 ? 0xffce54 : 0xfffee4, [0, 0, -.24 - i * .18], 0x897643);
        m.scale.setScalar(1 - .11 * i);
        m.rotation.z = -.196 * i;
      }
      g.add(wing);
      return wing;
    });
    g.add(sword);
    halo(sword, 0xffd94e, 7, .33).position.y = 1;
    return (t) => {
      sword.position.y = .16 * Math.sin(t * 3.7);
      wings.forEach((wing, i) => {
        wing.rotation.z = (i ? 1 : -1) * (.16 * Math.sin(t * 4.2) - .1);
        wing.rotation.y = (i ? 1 : -1) * (.24 * Math.cos(t * 4.2) - .15);
      });
    };
  },
  // 불똥 화살비: 선두를 중심으로 아홉 발이 진행 축과 평행하게 날고 불꼬리만 맥동한다.
  archer_mage(g) {
    const head = new THREE.OctahedronGeometry(1).scale(.42, .42, 1.3);
    const arrows = Array.from({ length: 9 }, (_, i) => {
      const lane = i - 4, rank = Math.abs(lane);
      const a = new THREE.Group();
      a.position.set(lane * 1.48, rank % 2 ? 1.42 : .22, -3.9 + rank * 1.23);
      a.scale.setScalar(rank ? 1.04 : 1.59);
      solid(a, head, 0xffdc5a, [0, 0, -.48], 0xb94000);
      const tail = makeBeam(FIRE, 9);
      tail.scale.set(.34, .34, .8);
      a.add(tail);
      halo(a, 0xff4d13, 2.1);
      g.add(a);
      return { tail, rank };
    });
    return (t) => arrows.forEach(({ tail, rank }) => {
      tail.scale.z = .85 + .16 * Math.sin(t * 13 - rank * 1.3);
    });
  },
  // 빛줄기 화살: 별 모양 조준진을 관통하는 한 발. 마름모 깃이 빛의 축을 따라 흐른다.
  archer_priest(g) {
    const beam = makeBeam({ ...HOLY, warm: 0x65eeff, deep: 0x197bd2 }, 24);
    beam.scale.set(.5, .5, 1);
    g.add(beam);
    const seal = new THREE.Group();
    solid(seal, new THREE.TorusGeometry(2.2, .095, 6, 48), 0xffd458, [0, 0, 0], 0x8a5a00);
    solid(seal, new THREE.TorusGeometry(1.74, .055, 6, 40), 0x5adfff, [0, 0, 0], 0x228bd3);
    const crystal = new THREE.OctahedronGeometry(1).scale(.32, 1.36, .29);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const m = solid(seal, crystal, i % 2 ? 0xffcb42 : 0xbff6ff, [2.12 * Math.cos(a), 2.12 * Math.sin(a), 0], 0x596238);
      m.rotation.z = a - Math.PI / 2;
      if (i % 2) m.scale.setScalar(.47);
    }
    g.add(seal);
    const fletching = Array.from({ length: 3 }, () => {
      return solid(g, new THREE.TorusGeometry(1, .085, 5, 4), 0xffe873, [0, 0, 0], 0x965401);
    });
    halo(g, 0xb3faff, 6, .5);
    return (t) => {
      seal.rotation.z = t * .72;
      fletching.forEach((m, i) => {
        const k = (t * 1.25 + i / fletching.length) % 1;
        m.position.z = k * 8;
        m.scale.setScalar(1.42 * (1 - k));
      });
    };
  },
  // 해돋이 불덩이: 쓰러뜨릴수록 커지는 졸린 해
  mage_priest(g) {
    const ball = new THREE.Group();
    solid(ball, new THREE.SphereGeometry(1.7, 28, 20), 0xffa52a, [0, 0, 0], 0x8a3000);
    sleepyFace(ball, 1.68, 1.6);
    for (const x of [-0.95, 0.95]) { const c = new THREE.Mesh(new THREE.CircleGeometry(0.24, 16), new THREE.MeshBasicMaterial({ color: 0xff6a5a, fog: false })); c.position.set(x, -0.32, 1.5); c.rotation.y = x * 0.5; ball.add(c); }
    const rays = sunRays(1.7, 16, 0xffd83a), glow = halo(g, 0xffa040, 9, 0.5);
    // 잠든 해의 둘레로 초승달과 별이 앞뒤를 오간다.
    const orbit = new THREE.Group();
    orbit.rotation.set(.34, 0, .16, 'ZXY');
    const crescent = new THREE.Shape();
    crescent.moveTo(.4, .86).bezierCurveTo(-1.38, .8, -1.38, -.8, .4, -.86)
      .bezierCurveTo(-.43, -.48, -.43, .48, .4, .86);
    const moon = solid(orbit, plate(crescent, .28), 0x85d4ff, [0, 0, 0], 0x2665ac);
    const star = solid(orbit, starGeometry(.48, .15), 0xfffdc2, [0, 0, 0], 0x9d6d13);
    const path = new THREE.Mesh(new THREE.TorusGeometry(3.9, .045, 5, 64),
      new THREE.MeshBasicMaterial({ color: 0xfff4cc, fog: false }));
    path.rotation.x = Math.PI / 2;
    orbit.add(path);
    g.add(ball, rays, orbit);
    return (t) => {
      rays.rotation.z = -t * 1.1;
      rays.scale.setScalar(1 + Math.sin(t * 6) * .06);
      ball.rotation.z = Math.sin(t * 3) * .2;
      glow.scale.setScalar(9 + Math.sin(t * 8));
      const a = t * 1.85;
      moon.position.set(3.9 * Math.cos(a), 0, 3.9 * Math.sin(a));
      moon.rotation.z = -.45 + .22 * Math.sin(a);
      star.position.copy(moon.position).negate();
      star.rotation.z = -a * 2;
    };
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
    // 고속 추적 중에도 도화선이 보이도록 한 박자에 한 번만 낮게 튄다.
    return (t, _d, twist = 1) => {
      const u = (t * 1.08) % 1, up = 4 * u * (1 - u);
      const k = .085 * (1 - THREE.MathUtils.smoothstep(up, 0, .42));
      bomb.position.y = up * HOP * THREE.MathUtils.smoothstep(twist, .55, 1);
      bomb.scale.set(1 + k, 1 - k, 1 + k);
      bomb.rotation.x = -.16 * up;
      bomb.rotation.z = .12 * Math.sin(t * 3.4);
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
  const animate = build(group);
  const wide = id === 'sword_priest' || id === 'archer_mage';
  const [under, side] = REACH[id], trim = TRIM[id] ?? 1;
  const body: UnionBody = {
    group,
    update(t, d, twist = 1) {
      // 중심에 맺힌 빛에서 몸체가 솟고, 날과 꼬리가 한 박자 늦게 펴진다.
      const core = THREE.MathUtils.smoothstep(twist, 0, .74);
      const spread = .12 * core + .88 * THREE.MathUtils.smoothstep(twist, .08, .92);
      const snap = Math.sin(Math.PI * THREE.MathUtils.smoothstep(twist, .34, 1));
      const size = core + .13 * snap;
      if (id === 'sword_mage') group.position.y = 1.54 * size;
      if (id === 'archer_priest') group.position.y = 1.25 * size;
      if (id === 'mage_priest') group.position.y = .85 * trim * size;
      group.scale.set(
        wide ? spread + .12 * snap : size,
        id === 'sword_archer' ? spread + .16 * snap : core + .06 * snap,
        id === 'archer_priest' || id === 'archer_mage_priest' ? spread : size,
      ).multiplyScalar(trim);
      if (id === 'sword_archer') group.rotation.y = (spread - 1) * Math.PI;
      else group.rotation.z = (spread - 1) * (wide ? .32 : .7);
      animate(t, d, twist);
    },
    minHeight: (scale, lean = 0) => scale * (under * group.scale.y + side * group.scale.x * Math.abs(Math.sin(lean + group.rotation.z))) + GROUND_GAP,
  };
  return body;
}
