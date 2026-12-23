// 들판에서 본 마왕성: 비행하던 카메라가 그대로 이어져 결계에 부딪히고, 성문을 뚫고 들어간다.
// 마지막에는 성에서 빛기둥이 솟아 붉은 하늘을 열고, 성이 먼지구름 속으로 무너진다.
import * as T from 'three';
import { beamSize, beamTip, CHASE, chaseOffset, clamp01, ENDING, GATE_FACE, kick, mix, ramp, rush, sealStrike, STRIKE_OUT, tremor, WARD_FACE } from '../../ending-cinema';
import { CLASS_ORDER } from '../../sim/types';
import type { Stage } from '../scene';
import type { ProjVisual } from '../skill-visuals';
import type { World } from '../world';
import { toonMaterial } from '../toon';
import { FRAG_TAIL, fxTime } from '../toon-fx';
import { makeLumps } from '../union-nova';
import { BEAM_SCALE, BorrowedBeam, TIP_LENGTH } from './beam';
import { CastleWard, SEALS_AT, STRIKE_HEIGHT } from './castle-ward';
import { fx, GUARDIAN_DYES, rnd } from './fx';
import { fly, setLens, type Key } from './path';

const { smoothstep: ease, lerp } = T.MathUtils;
const CONTACT = GATE_FACE + TIP_LENGTH, BEAM_LENGTH = BEAM_SCALE * 1.36;
/** 신수마다 봉인을 노려보며 버텨 서는 자리(봉인에서 오른쪽·위·앞으로 떨어진 m)와 커지는 배율: 번갈아 다른 쪽에서 덮쳐든다. REACH: 몸 가운데에서 코끝까지(m) */
const PERCH = [[-13, -6, 15, 2.8], [46, -16, 20, 2.5], [-42, -7, 14, 2], [-32, -2, 12, 2]] as const, REACH = 16;
const eye = new T.Vector3(), center = new T.Vector3(), before = new T.Vector3();

/**
 * 광선을 결계에 부딪히는 크기로 키우고, 화면에 보이는 광선 끝에서 성 중심까지의 거리를 돌려준다.
 * 추적 카메라는 각도도 화각도 바꾸지 않고 광선이 커진 만큼만 물러난다: 화면 속 광선은 그대로인데 성이 다가온다.
 */
export function frameGateApproach(stage: Stage, shot: ProjVisual, target: number): number {
  const { position, scale } = shot.group;
  const distance = Math.max(CONTACT, target + position.z);
  const k = 1 - ease(distance, CONTACT, 1700), ahead = (WARD_FACE - GATE_FACE) * k;
  if (k > 0) {
    shot.group.getWorldPosition(before);
    const grown = lerp(scale.x, BEAM_SCALE, k) / scale.x;
    position.set(position.x * (1 - k), lerp(position.y, STRIKE_HEIGHT, k), distance - target + ahead);
    const size = lerp(scale.x, BEAM_SCALE, k);
    scale.set(size, size, lerp(scale.z, BEAM_LENGTH, k));
    shot.rays?.ground((.12 - position.y) / size);
    const cam = stage.camera;
    eye.copy(cam.position).sub(before).multiplyScalar(grown);
    cam.position.copy(shot.group.getWorldPosition(center)).add(eye);
    cam.updateMatrixWorld();
  }
  return distance - TIP_LENGTH + ahead;
}

/** 하늘을 뚫는 빛기둥(세로 축만 고정하고 카메라를 본다). scale = 반폭, 높이 */
function pillar() {
  return fx(new T.PlaneGeometry(2, 1, 1, 32).translate(0, .5, 0), { uOn: { value: 0 }, uFade: { value: 0 }, uDyes: { value: GUARDIAN_DYES } }, /* glsl */ `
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

export class CastleScene {
  private readonly root = new T.Group();
  private readonly ward = new CastleWard();
  private readonly beam: BorrowedBeam;
  private readonly pillar = pillar();
  private readonly dust = new Clouds(300, 0xffe3c6, 0xd3a59c, 0xa9797f);
  private readonly sky = new Clouds(150, 0xfff0dc, 0xe7b3b0, 0xc88f9f);
  private readonly hitAge = { value: -1 };
  private readonly chips = new T.InstancedMesh(new T.DodecahedronGeometry(1), toonMaterial(0xffffff, { emissive: 0x2a1420 }), 260);
  private readonly restore: (() => void)[] = [];
  private readonly from = { at: new T.Vector3(), turn: new T.Quaternion(), fov: 53, tip: beamTip(0) };
  private readonly o = new T.Object3D();
  private readonly look = new T.Quaternion();
  private readonly m = new T.Matrix4();
  private readonly v = new T.Vector3();

  constructor(private readonly stage: Stage, private readonly world: World, private readonly targetY: number, shot: ProjVisual, private readonly shake: number) {
    const cam = stage.camera;
    this.beam = new BorrowedBeam(shot);
    // 화면 원점이 광선을 따라오던 자리에서 성 앞으로 옮겨 간다
    this.from.at.copy(cam.position).add(this.v.set(stage.focusX, 0, targetY - stage.focusY)); this.from.turn.copy(cam.quaternion); this.from.fov = cam.fov;
    this.chips.frustumCulled = false;
    const colors = [0x5a3a6b, 0x6f4a7c, 0x4a2d5a, 0xffb04a, 0x7a5486, 0x563767, 0x432850];
    for (let i = 0; i < this.chips.count; i++) this.chips.setColorAt(i, new T.Color(colors[i % colors.length]));
    this.pillar.position.set(0, 0, -96);
    this.root.add(this.ward.root, this.chips, this.pillar, this.dust.lumps.mesh, this.sky.lumps.mesh);
    stage.scene.add(this.root);
    this.pierce(world.demonCastle);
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
      o.material = m;
      this.restore.push(() => { o.material = original; m.dispose(); });
      m.customProgramCacheKey = () => 'gate-breach-' + original.customProgramCacheKey();
      m.onBeforeCompile = (s, renderer) => {
        original.onBeforeCompile.call(m, s, renderer);
        s.uniforms.hitAge = this.hitAge;
        s.uniforms.stone = { value: stone };
        s.vertexShader = 'uniform mat4 stone; varying vec3 wall;\n' + s.vertexShader.replace('#include <project_vertex>',
          `#include <project_vertex>\nwall=(stone*vec4(transformed,1.)).xyz-vec3(0.,${STRIKE_HEIGHT.toFixed(1)},0.);`);
        s.fragmentShader = 'varying vec3 wall; uniform float hitAge;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `
          if(hitAge>0.){
            // 충격파가 겉돌에서 안쪽으로 번진 뒤에만 해당 깊이의 돌을 깎는다.
            float depth = max(0.,${GATE_FACE.toFixed(1)}-wall.z);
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

  at(t: number, cam: T.PerspectiveCamera): void {
    if (t >= ENDING.sky) this.fall(t, cam); else this.assault(t, cam);
    cam.updateMatrixWorld();
  }

  private assault(t: number, cam: T.PerspectiveCamera): void {
    const E = ENDING, tip = beamTip(t), burst = t - E.shatter;
    const [ox, oy, oz] = chaseOffset(t), size = beamSize(t);
    this.ward.root.visible = true; this.ward.at(t);
    this.pillar.visible = this.dust.lumps.mesh.visible = this.sky.lumps.mesh.visible = false;
    const height = STRIKE_HEIGHT, held = t < E.shatter;
    // 네 신수도 끝까지 함께 밀어붙이다가, 봉인이 떠오르면 한 마리씩 뛰쳐나가 제 봉인을 들이받는다
    this.beam.place(this.root, 0, height, tip, size, t, held ? .3 * ramp(t, 0, .1) + .2 * kick(t, 0, .15) : 0, {
      floor: mix(height, 15, ramp(t, E.gate, E.hall)),
      strike: (cls, at, dir) => {
        const i = CLASS_ORDER.indexOf(cls), { away, dash } = sealStrike(i, t), [x, y, z] = SEALS_AT[i], from = PERCH[i];
        dir.set(-from[0], -from[1], -from[2]).normalize();
        // 버텨 선 자리에서 봉인까지. 코끝이 봉인에 닿는 순간이 dash 1이다
        at.set(x, y, WARD_FACE + 2 + z - this.beam.shot.group.position.z).addScaledVector(dir, -REACH);
        at.x += from[0] * (1 - dash); at.y += from[1] * (1 - dash); at.z += from[2] * (1 - dash);
        return [away, Math.max(0, t - E.seals[i] + STRIKE_OUT), from[3]];
      },
    });
    this.hitAge.value = t - E.gate;
    this.fragments(t);

    // 나서는 신수와 제 봉인 쪽으로 화면이 따라간다(각도는 그대로, 바라보는 자리만)
    let panX = 0, panY = 0;
    E.seals.forEach((at, i) => { const k = .2 * ramp(t, at - STRIKE_OUT, at - .08) * (1 - ramp(t, at + .1, at + STRIKE_OUT)); panX += k * SEALS_AT[i][0]; panY += k * SEALS_AT[i][1]; });
    // 도착한 순간의 구도에서 출발해 곧장 파고들고, 봉인이 깨질 때마다 한 걸음씩 다가선다
    const join = rush(t, 0, .6), tall = Math.max(0, 1 - cam.aspect), out = 1 + .3 * tall;
    this.v.set(ox * out, height + oy * out, tip + oz * out);
    const start = this.from.at.clone(); start.z += (tip - this.from.tip) * .5;
    cam.position.copy(start).lerp(this.v, join);
    this.o.position.copy(cam.position);
    const dive = ramp(t, E.shatter, E.hall);
    this.m.lookAt(cam.position, center.set((tall ? 0 : 2.6 * (1 - dive)) * size + panX, height + (CHASE.look[0] + 2.4 * (1 - dive)) * size + panY, tip + CHASE.look[1] * size), T.Object3D.DEFAULT_UP);
    this.look.setFromRotationMatrix(this.m);
    cam.quaternion.copy(this.from.turn).slerp(this.look, join);
    const quake = this.shake * (.5 + 5.5 * kick(t, 0, .13) + E.seals.reduce((sum, at, i) => sum + (2 + .6 * i) * kick(t, at, .11), 0) + 5 * kick(t, E.shatter, .16) + 4 * kick(t, E.gate, .13) + 1.3 * ramp(t, E.seals[3], E.shatter) * (burst < 0 ? 1 : 0));
    cam.translateX(quake * tremor(t, 11) * .8); cam.translateY(quake * tremor(t, 17) * .8);
    setLens(cam, mix(this.from.fov / Math.max(1, 1.3 / Math.max(.3, cam.aspect)), CHASE.fov, join) + 6 * kick(t, 0, .2, .05) + 7 * kick(t, E.shatter, .2, .06) + 4 * E.seals.reduce((sum, at) => sum + kick(t, at, .1), 0));
  }

  /** 성문이 터지며 앞으로 쏟아지는 돌과 불티. */
  private fragments(t: number): void {
    const h = t - ENDING.gate, o = this.o;
    this.chips.visible = h > 0 && h < 1;
    if (!this.chips.visible) return;
    for (let i = 0; i < this.chips.count; i++) {
      const a = i * 2.4, k = i * .618 % 1, age = Math.max(0, h - k * .1), r = 5 + 13 * k + age * (62 + k * 120);
      const size = (.5 + 2.3 * rnd(i, 14) ** 3) * ease(age, 0, .04) * (1 - ease(age, .3, .62));
      o.position.set(r * Math.cos(a), STRIKE_HEIGHT + r * Math.sin(a) - 70 * age * age, GATE_FACE + 2 + age * (20 + i * 37 % 130));
      o.rotation.set(a, h * 12, a + h * 7); o.scale.set(size, size * .58, size * 1.3);
      o.updateMatrix(); this.chips.setMatrixAt(i, o.matrix);
    }
    this.chips.instanceMatrix.needsUpdate = true;
  }

  private fall(t: number, cam: T.PerspectiveCamera): void {
    const E = ENDING, s = t - E.sky, k = clamp01((t - E.fall) / (E.home - .5 - E.fall));
    this.ward.root.visible = this.chips.visible = false; this.beam.hide();
    this.hitAge.value = 9;
    this.world.setCastleCollapse(k);
    this.world.dawn = ramp(t, E.sky + .15, E.home - 1.1);
    const u = this.pillar.material.uniforms;
    this.pillar.visible = s < 2.5; u.uOn.value = rush(s, 0, .55); u.uFade.value = ramp(s, 1.2, 2.5);
    this.pillar.scale.set(46 * (1 + .25 * kick(s, .02, .25)), 1500, 1);
    // 하늘의 구름이 빛기둥에 밀려 둥글게 물러난다
    this.sky.lumps.mesh.visible = true;
    this.sky.each(i => {
      const a = i * 2.39996, ringK = rnd(i, 1), open = rush(s, .18, 3.6), r = mix(60, 250, ringK) + open * (170 + 330 * ringK);
      return [Math.sin(a) * r, 440 + 46 * rnd(i, 2) + 30 * ringK + 60 * open, -150 + Math.cos(a) * r * .8, (26 + 50 * rnd(i, 3)) * (1 - .3 * open), .62 + .17 * open + .05 * rnd(i, 4), .7 * (1 - open) * (1 - ringK)];
    });
    // 무너지는 성의 발치에서 먼지가 굴러 나온다
    const down = t - E.fall, away = ramp(t, E.home - 1.45, E.home - .4);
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
    const rumble = this.shake * (1.4 * kick(t, E.sky, .3) + 1.1 * Math.sin(Math.PI * k));
    fly(cam, FALL, t, [rumble * tremor(t, 11), rumble * tremor(t, 17)]);
  }

  /** 침실로 넘어가기 전에 빌린 것을 모두 돌려놓는다. */
  dispose(): void {
    this.beam.dispose(); this.ward.dispose();
    this.root.removeFromParent();
    this.chips.dispose(); this.chips.geometry.dispose(); this.chips.material.dispose();
    this.pillar.geometry.dispose(); this.pillar.material.dispose();
    this.dust.dispose(); this.sky.dispose();
    this.restore.forEach(f => f());
    this.world.dawn = 0;
  }
}

const E = ENDING;
const FALL: readonly Key[] = [
  [E.sky, 120, 16, 235, -8, 170, -90, 62], [E.sky + .9, 128, 26, 285, -6, 178, -90, 58], [E.fall + 1.3, 116, 70, 372, 0, 128, -80, 52], [E.home, 74, 142, 470, 0, 84, -80, 48],
];
