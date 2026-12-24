// 두 성(마왕성, 인간 성)이 함께 쓰는 무너지는 모습: 광선이 뚫고 지나간 성문, 하늘로 솟는 빛기둥, 성을 삼키는 먼지구름.
// 자리는 모두 성 앞 바닥을 원점으로, +z가 집 쪽이다.
import * as T from 'three';
import { clamp01, kick, mix, ramp, rush } from '../../ending-cinema';
import type { Stage } from '../scene';
import { toonMaterial } from '../toon';
import { FRAG_TAIL, fxTime } from '../toon-fx';
import { makeLumps } from '../union-nova';
import { STRIKE_HEIGHT } from './castle-ward';
import { fx, GUARDIAN_DYES, rnd } from './fx';

const ease = T.MathUtils.smoothstep;

/** 광선이 뚫은 성문: 외벽에 구멍이 나고, 돌이 앞으로 쏟아진다. */
export class GateBreach {
  readonly chips = new T.InstancedMesh(new T.DodecahedronGeometry(1), toonMaterial(0xffffff, { emissive: 0x2a1420 }), 260);
  private readonly age = { value: -1 };
  private readonly restore: (() => void)[] = [];
  private readonly o = new T.Object3D();

  /** face: 성문 앞면(m), targetY: 성의 sim y(남쪽 성은 음수이고, 집을 보느라 돌아서 있다) */
  constructor(private readonly stage: Stage, castle: T.Object3D, private readonly targetY: number, private readonly face: number, colors: readonly number[]) {
    this.chips.frustumCulled = false;
    for (let i = 0; i < this.chips.count; i++) this.chips.setColorAt(i, new T.Color(colors[i % colors.length]));
    this.pierce(castle);
  }

  /** 성문의 외벽, 석상과 외곽선을 같은 구멍으로 관통한다. 공유 재질은 건드리지 않는다. */
  private pierce(castle: T.Object3D): void {
    const { stage } = this;
    castle.updateWorldMatrix(true, true);
    castle.traverse(o => {
      if (!(o instanceof T.Mesh)) return;
      const original: T.Material = o.material, m = original.clone();
      // 무너지는 성문과 구멍이 같이 움직이게 피격 전 석재의 위치를 고정한다.
      const stone = o.matrixWorld.clone();
      stone.elements[12] += stage.focusX;
      stone.elements[14] += this.targetY - stage.focusY;
      if (this.targetY < 0) stone.premultiply(new T.Matrix4().makeRotationY(Math.PI));
      o.material = m;
      this.restore.push(() => { o.material = original; m.dispose(); });
      m.customProgramCacheKey = () => `gate-breach-${this.face}-` + original.customProgramCacheKey();
      m.onBeforeCompile = (s, renderer) => {
        original.onBeforeCompile.call(m, s, renderer);
        s.uniforms.hitAge = this.age;
        s.uniforms.stone = { value: stone };
        s.vertexShader = 'uniform mat4 stone; varying vec3 wall;\n' + s.vertexShader.replace('#include <project_vertex>',
          `#include <project_vertex>\nwall=(stone*vec4(transformed,1.)).xyz-vec3(0.,${STRIKE_HEIGHT.toFixed(1)},0.);`);
        s.fragmentShader = 'varying vec3 wall; uniform float hitAge;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `
          if(hitAge>0.){
            // 충격파가 겉돌에서 안쪽으로 번진 뒤에만 해당 깊이의 돌을 깎는다.
            float depth = max(0.,${this.face.toFixed(1)}-wall.z);
            float age = hitAge - depth / 330.;
            float radius = 27.*smoothstep(.02,.15,age) + 12.*smoothstep(.14,.32,age);
            float a = atan(wall.y,wall.x);
            float d = length(wall.xy);
            float rim = 1.+.087*sin(17.*a)+.067*cos(9.*a)+.04*cos(43.*a);
            float edge = d-radius*rim;
            if(edge<0.) discard;
            float heat = (1.-smoothstep(3.,33.,depth))*(1.-smoothstep(1.5,4.,hitAge));
            float wave = 44.*smoothstep(0.,.13,age);
            float cracks = pow(max(0.,cos(11.*a+.47*sin(.84*d+3.*a)+.8*sin(5.*a))),28.);
            cracks *= (1.-smoothstep(wave*.67,wave+1.,d/rim))*smoothstep(0.,.03,age);
            float glow = smoothstep(.01,.1,age)*(1.-smoothstep(0.,4.,edge));
            outgoingLight += vec3(1.6,.42,.045)*heat*(cracks+glow);
            outgoingLight += vec3(.9,.8,.52)*heat*glow*glow;
          }
          #include <opaque_fragment>`);
      };
    });
  }

  /** h: 뚫린 뒤 흐른 초(그 전에는 음수). 성문이 터지며 돌과 불티가 앞으로 쏟아진다. */
  at(h: number): void {
    const o = this.o;
    this.age.value = h;
    this.chips.visible = h > 0 && h < 1;
    if (!this.chips.visible) return;
    for (let i = 0; i < this.chips.count; i++) {
      const a = i * 2.4, k = i * .618 % 1, age = Math.max(0, h - k * .1), r = 5 + 13 * k + age * (62 + k * 120);
      const size = (.5 + 2.3 * rnd(i, 14) ** 3) * ease(age, 0, .04) * (1 - ease(age, .3, .62));
      o.position.set(r * Math.cos(a), STRIKE_HEIGHT + r * Math.sin(a) - 70 * age * age, this.face + 2 + age * (20 + i * 37 % 130));
      o.rotation.set(a, h * 12, a + h * 7); o.scale.set(size, size * .58, size * 1.3);
      o.updateMatrix(); this.chips.setMatrixAt(i, o.matrix);
    }
    this.chips.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.chips.dispose(); this.chips.geometry.dispose(); this.chips.material.dispose();
    this.restore.forEach(f => f());
  }
}

/** 하늘을 뚫는 빛기둥(세로 축만 고정하고 카메라를 본다). scale = 반폭, 높이 */
function pillar(dyes: readonly T.Color[]) {
  return fx(new T.PlaneGeometry(2, 1, 1, 32).translate(0, .5, 0), { uOn: { value: 0 }, uFade: { value: 0 }, uDyes: { value: dyes } }, /* glsl */ `
uniform float uOn, uTime;
void main() {
  vec4 foot = modelViewMatrix*vec4(0.,position.y*uOn,0.,1.);
  vec3 up = normalize(modelViewMatrix[1].xyz), side = normalize(cross(up,-foot.xyz));
  float flare = 1.+1.7*exp(-uv.y*uOn*15.)+.35*uv.y;
  foot.xyz += side*position.x*length(modelMatrix[0].xyz)*flare;
  vP = position; vUv = vec2(uv.x,uv.y*uOn); vN = vec3(0.,0.,1.); vV = vN;
  gl_Position = projectionMatrix*foot;
  #include <logdepthbuf_vertex>
}`, /* glsl */ `
uniform float uOn, uFade; uniform vec3 uDyes[4];
void main() {
  float x = abs(vUv.x*2.-1.), y = vUv.y;
  float n = fbm(vec3(vUv.x*4.,y*11.-uTime*6.,2.)), fine = n3(vec3(vUv.x*13.,y*24.-uTime*13.,5.));
  float w = 1.-x-.4*(n-.32)-uFade*(.75+.5*n)-smoothstep(uOn-.1,uOn,y)*.7;
  if (w < 0.) discard;
  vec3 col = w > .36 ? uHot : w > .17 ? uWarm : uDeep;
  // 기둥을 감고 오르는 네 빛: 앞으로 도는 반 바퀴만 보인다
  for (int i = 0; i < 4; i++) {
    float ph = y*34.-uTime*7.+float(i)*1.5708, off = abs((vUv.x*2.-1.)-sin(ph)*.74);
    float thick = (.075+.05*sin(y*50.-uTime*17.+float(i)))*smoothstep(-.1,.35,cos(ph));
    if (off < thick && w > .1) col = off < thick*.35 ? vec3(1.) : uDyes[i];
  }
  if (w > .3 && fine < .22) col = uWarm;
  // 성에 가려 틈과 성문 구멍으로만 보이는 밑동은 한결같이 희게 빛난다
  if (vP.y < .062 && uFade < .6) col = uHot;
  gl_FragColor = vec4(col,1.);
  ${FRAG_TAIL}`);
}

/** 성 하나를 덮는 구름 덩이들. 자리·크기·나이는 매번 시각으로 다시 채운다. */
class Clouds {
  readonly lumps;
  private readonly o = new T.Object3D();
  constructor(private readonly count: number, lit: number, shade: number, ink: number) {
    this.lumps = makeLumps(count);
    const u = this.lumps.u;
    u.uTime = fxTime as T.IUniform; (this.lumps.mesh.material as T.ShaderMaterial).uniforms.uTime = fxTime;
    (u.uLit.value as T.Color).setHex(lit); (u.uShade.value as T.Color).setHex(shade); (u.uInk.value as T.Color).setHex(ink);
    (u.uBody.value as T.Color[]).forEach(c => c.setHex(0xffd27a)); (u.uDark.value as T.Color[]).forEach(c => c.setHex(0xff9a4a));
  }
  /** put(i)가 [x, y, z, 크기, 나이 0..1, 빛] 을 준다. 크기 0이면 숨긴다. */
  each(put: (i: number) => readonly [number, number, number, number, number, number]): void {
    const { mesh, data } = this.lumps, o = this.o;
    for (let i = 0; i < this.count; i++) {
      const [x, y, z, size, age, glow] = put(i);
      o.position.set(x, y, z); o.scale.set(size, size * .8, size); o.rotation.set(i, i * 2.4 + age * .5, 0); o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix); data.setXYZ(i, rnd(i, 21), age, glow);
    }
    mesh.instanceMatrix.needsUpdate = data.needsUpdate = true;
  }
  dispose(): void { this.lumps.mesh.dispose(); this.lumps.mesh.geometry.dispose(); (this.lumps.mesh.material as T.Material).dispose(); }
}

/** 성에서 솟는 빛기둥이 구름을 밀어내고, 무너지는 성의 발치에서 먼지가 굴러 나온다. */
export class Downfall {
  readonly root = new T.Group();
  private readonly pillar;
  private readonly dust;
  private readonly sky;

  /** dyes: 기둥을 감고 오르는 네 빛, gather: 구름이 장면 도중에 모여드는 초(0이면 처음부터 떠 있다), dust·sky: 먼지와 구름의 밝은 쪽·그늘·선 */
  constructor(dyes: readonly T.Color[] = GUARDIAN_DYES, private readonly gather = 0,
              dust: readonly [number, number, number] = [0xffe3c6, 0xd3a59c, 0xa9797f], sky: readonly [number, number, number] = [0xfff0dc, 0xe7b3b0, 0xc88f9f]) {
    this.dust = new Clouds(300, ...dust); this.sky = new Clouds(150, ...sky);
    this.pillar = pillar(dyes);
    this.pillar.position.set(0, 0, -96);
    this.root.add(this.pillar, this.dust.lumps.mesh, this.sky.lumps.mesh);
  }

  /** s: 빛이 솟은 뒤 흐른 초, down: 무너지기 시작한 뒤 흐른 초, away: 먼지가 바람에 걷힌 정도 */
  at(s: number, down: number, away: number): void {
    this.root.visible = s >= 0;
    if (s < 0) return;
    const full = this.gather ? rush(s, 0, this.gather) : 1;
    const u = this.pillar.material.uniforms;
    this.pillar.visible = s < 2.5; u.uOn.value = rush(s, 0, .55); u.uFade.value = ramp(s, 1.2, 2.5);
    this.pillar.scale.set(46 * (1 + .25 * kick(s, .02, .25)), 1500, 1);
    // 하늘의 구름이 빛기둥에 밀려 둥글게 물러난다
    this.sky.lumps.mesh.visible = true;
    this.sky.each(i => {
      const a = i * 2.39996, ringK = rnd(i, 1), open = rush(s, .18, 3.6), r = mix(60, 250, ringK) + open * (170 + 330 * ringK);
      return [Math.sin(a) * r, 440 + 46 * rnd(i, 2) + 30 * ringK + 60 * open, -150 + Math.cos(a) * r * .8, (26 + 50 * rnd(i, 3)) * (1 - .3 * open) * full, .62 + .17 * open + .05 * rnd(i, 4), .7 * (1 - open) * (1 - ringK)];
    });
    // 무너지는 성의 발치에서 먼지가 굴러 나온다
    this.dust.lumps.mesh.visible = down > 0;
    if (down > 0) this.dust.each(i => {
      const late = 1.9 * rnd(i, 5) ** 1.4, age = down - late, x = (rnd(i, 6) - .5) * 300, front = rnd(i, 7);
      if (age <= 0) return [0, -90, 0, .01, 1, 0];
      const grow = 1 - Math.exp(-age * 1.8), a = (rnd(i, 8) - .5) * 2.6, tall = rnd(i, 9) ** 2;
      const z = mix(-150, 48, front) + (24 + 84 * front) * grow * (1 - .7 * tall), rise = (5 + 118 * tall * (1 - .55 * front)) * grow;
      // 처음엔 뭉게뭉게 부풀고, 새벽바람에 헤진다
      const gone = clamp01(away * 1.7 - .7 * rnd(i, 12));
      return [x + Math.sin(a) * 74 * grow + 90 * gone * gone, rise + 34 * gone * gone, z, (7 + 21 * rnd(i, 10)) * (.25 + .75 * grow) * (1 - gone), .64 + .34 * clamp01(age / (1.9 + 1.1 * rnd(i, 11))) ** 1.6, 0];
    });
  }

  dispose(): void {
    this.pillar.geometry.dispose(); this.pillar.material.dispose();
    this.dust.dispose(); this.sky.dispose();
  }
}
