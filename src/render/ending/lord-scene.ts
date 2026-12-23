// 왕좌의 방에서 벌어지는 모든 장면: 비웃음, 달려드는 광선, 두 손으로 버티기, 빛에 꿰뚫려 비명 속에 부서지기, 떨어지는 왕관.
// at(t)는 시각만으로 그림을 정한다. 결계가 막아 내는 장면(blocked)도 같은 방에서 찍는다.
import * as T from 'three';
import { BLOCKED_HIT, CHASE, CLINKS, ENDING, beamSize, chaseOffset, clamp01, crownFall, dustFront, endingShot, hallTip, kick, mix, ramp, rush, slide, surge, tremor } from '../../ending-cinema';
import type { ClassId } from '../../sim/types';
import { cracks, drawSeals } from '../../ui/seals';
import type { ProjVisual } from '../skill-visuals';
import { addOutline, glowTexture } from '../toon';
import { BorrowedBeam } from './beam';
import { FRAG_TAIL, VERT_TAIL } from '../toon-fx';
import { fx, makeNeedles, makeSplash, makeTorrent, rnd, SHATTER } from './fx';
import { HALL_FOG, SEAT, ThroneHall } from './hall';
import { LightWorld, FLOW } from './light-world';
import { LordBody, LORD_SCALE, mixLimb, type Limb, type LordPose } from './lord-body';
import { LordDust } from './lord-dust';
import { blendMood, MOODS, newMood, type Mood } from './lord-face';
import { fly, setLens, type Key } from './path';

/** 광선 끝에서 마왕의 발까지의 거리(팔을 뻗은 만큼, m)와 받아 내는 높이 */
const ARMS = 6.3, CATCH_Y = 7.4;

const brace: { right: Limb; left: Limb; legR: Limb; legL: Limb } = {
  right: { upper: [-.5, -.22, .84], lower: [.22, .1, 1], tip: [-.12, .95, .3] },
  left: { upper: [.5, -.22, .84], lower: [-.22, .1, 1], tip: [.12, .95, .3] },
  legR: { upper: [-.42, -.72, .5], lower: [-.12, -1, -.2] },
  legL: { upper: [.4, -.86, -.32], lower: [.16, -.8, -.6] },
};
const buckle: { right: Limb; left: Limb; legR: Limb; legL: Limb } = {
  right: { upper: [-.86, -.1, .36], lower: [.1, .3, 1], tip: [-.3, .9, -.1] },
  left: { upper: [.86, -.1, .36], lower: [-.1, .3, 1], tip: [.3, .9, -.1] },
  legR: { upper: [-.5, -.5, .74], lower: [-.14, -1, -.35] },
  legL: { upper: [.42, -.74, -.36], lower: [.16, -.7, -.8] },
};
const flung: { right: Limb; left: Limb; legR: Limb; legL: Limb } = {
  right: { upper: [-1, .34, -.42], lower: [-.9, .62, -.3], tip: [-.8, .7, .1] },
  left: { upper: [1, .3, -.42], lower: [.92, .55, -.36], tip: [.8, .7, .1] },
  legR: { upper: [-.36, -.8, .46], lower: [-.16, -1, -.32] },
  legL: { upper: [.42, -.9, .2], lower: [.24, -.9, -.5] },
};
/** 빛이 가슴을 꿰뚫는다: 등이 꺾이고 팔다리가 뒤로 날린다 */
const pierced: { right: Limb; left: Limb; legR: Limb; legL: Limb } = {
  right: { upper: [-1, .1, -.62], lower: [-.86, -.24, -.7], tip: [-.7, -.6, -.2] },
  left: { upper: [1, .22, -.6], lower: [.8, .5, -.72], tip: [.7, .5, -.4] },
  legR: { upper: [-.42, -.78, .52], lower: [-.2, -.92, -.6] },
  legL: { upper: [.46, -.86, .3], lower: [.3, -.8, -.8] },
};
/** 부서지는 두 손을 얼굴 옆으로 쥐어뜯듯 들어 올린다 */
const clutch: { right: Limb; left: Limb; legR: Limb; legL: Limb } = {
  right: { upper: [-1, -.12, .5], lower: [-.34, .72, .8], tip: [.35, .9, .4] },
  left: { upper: [1, -.02, .5], lower: [.3, .8, .7], tip: [-.35, .9, .4] },
  legR: { upper: [-.34, -.8, .56], lower: [-.12, -1, -.4] },
  legL: { upper: [.4, -.86, .3], lower: [.2, -.9, -.6] },
};
/** 이를 악문 얼굴로 파고든 정도 0..1. 옆모습에서 끊지 않고 휙 다가갔다가 다시 휙 빠진다. */
const closeUp = (t: number): number => ramp(t, ENDING.grit - .1, ENDING.grit + .16) * (1 - ramp(t, ENDING.wide - .1, ENDING.wide + .18));
type Stance = typeof brace;
const between = (a: Stance, b: Stance, k: number): Stance => ({ right: mixLimb(a.right, b.right, k), left: mixLimb(a.left, b.left, k), legR: mixLimb(a.legR, b.legR, k), legL: mixLimb(a.legL, b.legL, k) });

/** 바닥이 갈라지며 새는 빛. */
function floorCracks() {
  return fx(new T.CircleGeometry(1, 48).rotateX(-Math.PI / 2), { uGrow: { value: 0 }, uHeat: { value: 1 }, uWide: { value: .016 } }, `void main() { vec3 q = position; ${VERT_TAIL}`, /* glsl */ `
uniform float uGrow, uHeat, uWide;
${SHATTER}
void main() {
  float gap = shatterLine(vP.xz,13.,uGrow,.09,uWide);
  bool hot = gap < 0., rim = gap < .75*uWide;
  if (!hot && !rim) discard;
  gl_FragColor = vec4(hot && uHeat > .01 ? mix(uDeep,uHot,uHeat) : uInk,1.);
  ${FRAG_TAIL}`);
}

/** 뚫린 벽으로 든 볕 속에 떠다니는 먼지. */
function sunDust(count: number) {
  const g = new T.InstancedBufferGeometry(), seed = new Float32Array(count * 4);
  g.setAttribute('position', new T.Float32BufferAttribute([-1, -.6, 0, .9, -.7, 0, 1, .5, 0, -.5, .9, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (let i = 0; i < count; i++) seed.set([rnd(i, 1), rnd(i, 2), rnd(i, 3), rnd(i, 4)], i * 4);
  g.setAttribute('seed', new T.InstancedBufferAttribute(seed, 4)); g.instanceCount = count;
  return fx(g, { uShow: { value: 0 }, uAge: { value: 0 } }, /* glsl */ `
attribute vec4 seed; uniform float uShow, uAge, uTime; varying float vTone;
void main() {
  // 빛 속에서 흩어진 먼지가 이리로 이어져 가라앉는다
  vec3 at = vec3((seed.x-.5)*44.,24.*fract(seed.y-uAge*(.02+.03*seed.w))+.3,-22.+52.*seed.z);
  at += vec3(sin(uAge*.7+seed.w*9.),sin(uAge*.5+seed.x*8.),cos(uAge*.6+seed.y*7.))*1.2;
  vec4 mv = modelViewMatrix*vec4(at,1.);
  float turn = uAge*(1.+2.*seed.w)+seed.x*6., glint = abs(sin(turn));
  mv.xy += mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*position.xy*vec2(1.,.25+.75*glint)*(.045+.13*pow(seed.w,3.))*uShow*smoothstep(3.,8.,-mv.z);
  vTone = glint*.6+seed.w*.5; vP = position; vUv = uv; vN = vec3(0.,0.,1.); vV = vN;
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`, /* glsl */ `
varying float vTone;
void main() { gl_FragColor = vec4(vTone > .7 ? vec3(1.,.97,.8) : vTone > .4 ? vec3(1.,.75,.34) : vec3(.72,.42,.5),1.);
  ${FRAG_TAIL}`, { transparent: true, depthWrite: false });
}

/** 결계(막힌 장면): 네 신수의 봉인이 새겨진 붉은 원판 */
function shield(awake: readonly ClassId[]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const g = canvas.getContext('2d')!;
  g.translate(512, 512);
  const gradient = g.createRadialGradient(0, 0, 0, 0, 0, 496);
  gradient.addColorStop(0, '#49053011'); gradient.addColorStop(.76, '#af0a333c'); gradient.addColorStop(1, '#ff285eaa');
  g.fillStyle = gradient; g.strokeStyle = '#ff5276'; g.lineWidth = 9;
  g.beginPath(); g.arc(0, 0, 492, 0, 2 * Math.PI); g.fill(); g.stroke();
  g.strokeStyle = '#ffbb87'; g.lineWidth = 3;
  g.beginPath(); g.arc(0, 0, 443, 0, 2 * Math.PI); g.stroke();
  for (let i = 0; i < 32; i++) { g.rotate(Math.PI / 16); g.stroke(new Path2D('M0 450L10 467L0 484L-10 467Z')); }
  cracks(g, 0, 0, 494, awake);
  drawSeals(g, 0, 205, 91, awake);
  const map = new T.CanvasTexture(canvas); map.colorSpace = T.SRGBColorSpace;
  return new T.Mesh(new T.PlaneGeometry(29, 29), new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false, side: T.DoubleSide }));
}

export class LordScene {
  readonly scene = new T.Scene();
  private readonly hall = new ThroneHall();
  private readonly light: LightWorld;
  private readonly body = new LordBody();
  private readonly dust: LordDust | undefined;
  private readonly crown: { root: T.Group; body: T.Object3D; dust: LordDust } | undefined;
  private readonly beam: BorrowedBeam | undefined;
  private readonly splash = makeSplash();
  private readonly needles = makeNeedles(110);
  private readonly torrent = makeTorrent();
  /** 광선이 마왕의 앞을 비추는 빛 */
  private readonly blaze = new T.DirectionalLight(0xffdc94, 0);
  private readonly cracks = floorCracks();
  private readonly motes = sunDust(420);
  private readonly ward: ReturnType<typeof shield> | undefined;
  private readonly glow = new T.Sprite(new T.SpriteMaterial({ map: glowTexture(), blending: T.AdditiveBlending, color: 0xffd055, depthWrite: false, fog: false }));
  private readonly rubble = new T.InstancedMesh(new T.DodecahedronGeometry(1), new T.MeshBasicMaterial({ color: 0x4a2d5c, fog: false }), 90);
  private readonly fog = new T.Fog(HALL_FOG.color, HALL_FOG.haze, HALL_FOG.scale);
  private readonly dark = new T.Color(0x1a0a26);
  private readonly mood: Mood = newMood();
  private readonly o = new T.Object3D();
  private readonly v = new T.Vector3();

  constructor(awake: readonly ClassId[], shot: ProjVisual | undefined, won: boolean, private readonly shake = 1) {
    const s = this.scene;
    s.background = this.dark; s.fog = this.fog;
    this.light = new LightWorld();
    s.add(this.hall.root, this.light.root, this.body.object, this.splash, this.needles, this.torrent, this.blaze, this.cracks, this.motes, this.glow, this.rubble);
    this.blaze.position.set(9, 12, 34);
    this.needles.material.uniforms.uReach.value = 34; this.needles.material.uniforms.uSize.value = .34;
    this.rubble.frustumCulled = false;
    if (shot) this.beam = new BorrowedBeam(shot);
    if (won) {
      this.crown = this.makeCrown();
      this.dust = new LordDust(this.body.object, this.body.face.texture, ENDING.dusted - ENDING.dust, { burst: 4 });
      this.dust.wind.value.copy(FLOW).multiplyScalar(17);
    } else {
      this.ward = shield(awake); this.ward.position.set(0, 13, 9); s.add(this.ward);
    }
  }

  /** 머리 위의 왕관을 본떠 바닥에 구를 하나를 만든다. */
  private makeCrown(): { root: T.Group; body: T.Object3D; dust: LordDust } {
    const root = new T.Group(), body = new T.Group();
    this.body.object.updateMatrixWorld(true);
    const found: T.Mesh[] = [];
    this.body.object.traverse(o => { if (o instanceof T.Mesh && o.name !== 'outline' && /^(Crown|Gem)$/.test(o.material.name)) found.push(o); });
    const box = new T.Box3();
    for (const o of found) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox!); }
    const mid = box.getCenter(new T.Vector3());
    for (const o of found) {
      const g = o.geometry.clone().translate(-mid.x, -box.min.y, -mid.z);
      for (const name of ['skinIndex', 'skinWeight']) g.deleteAttribute(name);
      const m = new T.Mesh(g, (o.material as T.Material).clone());
      // 뼈대 재질의 셰이더 손질(윤곽·결)은 원본에서 그대로 물려받는다
      m.material.onBeforeCompile = (o.material as T.Material).onBeforeCompile;
      const key = (o.material as T.Material).customProgramCacheKey();
      m.material.customProgramCacheKey = () => 'crown-' + key;
      addOutline(m, .016);
      const line = m.children[0] as T.Mesh, old = line.material as T.Material;
      line.material = old.clone(); (line.material as T.Material).onBeforeCompile = old.onBeforeCompile; (line.material as T.Material).customProgramCacheKey = old.customProgramCacheKey;
      body.add(m);
    }
    body.scale.setScalar(LORD_SCALE * 1.55);
    root.add(body);
    this.scene.add(root);
    const low = box.min.y, tall = box.max.y - low;
    const dust = new LordDust(body, this.body.face.texture, .62, { count: 9000, keeps: /^$/, order: (x, y) => .9 * clamp01(y / tall) * .7 + .3 * (.5 + x * .6), size: .62 });
    dust.wind.value.set(7, 4.5, 2);
    return { root, body, dust };
  }

  /** 방과 빛 속은 조명이 다르므로 두 번 준비한다. */
  prepare(compile: (scene: T.Scene) => void): void {
    const { hall, light, scene } = this;
    light.root.visible = false; compile(scene);
    if (this.dust) { hall.root.visible = false; light.root.visible = true; scene.fog = null; compile(scene); scene.fog = this.fog; hall.root.visible = true; }
  }

  // ── 자세와 표정 ───────────────────────────────────────────────

  private act(t: number): void {
    const E = ENDING, b = this.body.object, shiver = (seed: number) => tremor(t, seed);
    let pose: LordPose, a: Mood, z: Mood = MOODS.smug, k = 0;
    b.rotation.set(0, 0, 0); b.visible = true;
    if (t < E.hall) {
      // 왕좌에 기대앉아 비웃다가, 결계가 우는 소리에 고개를 든다
      const wake = ramp(t, E.doubt, E.doubt + .26);
      b.position.set(0, SEAT.y - 3.3 + 3.3, SEAT.z + .4);
      pose = { stand: 0, reach: 0, stride: 0, bend: .16 * wake, nod: mix(.1 + .035 * Math.sin(t * 9), -.12, wake), turn: mix(.16, 0, wake), cant: mix(.16, -.04, wake) + .012 * shiver(1) * wake };
      a = MOODS.smug; z = t < E.doubt + .3 ? MOODS.doubt : MOODS.shock; k = t < E.doubt + .3 ? wake : ramp(t, E.doubt + .3, E.doubt + .42);
      if (t >= E.doubt + .3) a = MOODS.doubt;
    } else if (t < E.void) {
      // 단 앞에 버티고 서서 두 손으로 받는다
      const press = ramp(t, E.clash, E.clash + .16), give = ramp(t, E.give - .14, E.give + .12), fail = ramp(t, E.give, E.void);
      const work = .02 + .05 * press * (1 + give), push = surge(t), s = between(between(brace, buckle, Math.min(1, .2 * press + .45 * push + .8 * give)), flung, fail);
      const foot = hallTip(Math.max(t, E.clash)) - ARMS;
      b.position.set(.12 * shiver(3) * press, -.55 - .6 * give + 1.6 * fail, foot - 2.4 * fail);
      b.rotation.x = -.09 * press - .36 * fail;
      pose = {
        stand: 1, reach: 1, stride: 1, ...s, bend: mix(mix(.12, .16, press) + .1 * give, -.16, fail) + .07 * push + .02 * shiver(2) * press,
        nod: mix(-.2, -.03, press) - .5 * fail + work * shiver(4), turn: .05 * shiver(6) * press, cant: .06 * Math.sin(t * 7) * press + work * shiver(5),
      };
      a = t < E.clash + .1 ? MOODS.shock : MOODS.grit; z = t < E.clash + .1 ? MOODS.grit : MOODS.scream;
      k = t < E.clash + .1 ? ramp(t, E.clash - .02, E.clash + .1) : ramp(t, E.give, E.give + .1);
    } else {
      // 빛 속: 가슴이 꿰뚫려 몸이 꺾인다 → 이럴 수가 → 몸부림치며 끝까지 비명을 지르다 부서진다
      const E2 = E.void, near = ramp(t, E2 + .62, E2 + .92), back = ramp(t, E.dust + .55, E.dust + .95), jerk = near * (1 - back), limp = ramp(t, E.dusted - .7, E.hush);
      // 몸부림: 큰 뒤틀림 위에 잔 경련이 얹힌다
      const throe = (.55 + .45 * back) * (1 - .8 * limp), heave = Math.sin(t * 9.5) * throe, fit = shiver(12) * throe;
      b.position.set(.22 * shiver(3) * throe, 1.2 + .3 * heave - 1.2 * limp, .2 * fit);
      b.rotation.set(mix(-.34, -.06, jerk) + .2 * back + .06 * heave, mix(.26, -.05, jerk) - .3 * back * Math.sin(t * 4.3) * throe, .1 * Math.sin(t * 6.1) * throe + .04 * fit);
      const s = between(between(flung, pierced, ramp(t, E2, E2 + .3)), clutch, jerk), whip = .16 * throe;
      for (const limb of [s.right, s.left] as const) { const side = limb === s.right ? 1 : -1; (limb.lower as unknown as number[])[1] += whip * Math.sin(t * 21 + side); (limb.lower as unknown as number[])[2] += whip * Math.cos(t * 17 * side); }
      pose = { stand: 1, reach: 1, stride: 1, ...s, bend: mix(-.34, .1, jerk) + .09 * heave, nod: mix(.02, .06, jerk) - .1 * back + .05 * fit + .1 * heave, turn: mix(.12, -.1, jerk) + .2 * back * Math.sin(t * 7.3) * throe, cant: mix(.1, -.14, jerk) + .16 * back * Math.sin(t * 5.7) * throe + .03 * fit };
      const beats: readonly (readonly [number, Mood])[] = [[E2, MOODS.scream], [E2 + .85, MOODS.disbelief], [E.dust, MOODS.hurt], [E.dust + 1.5, MOODS.wail]];
      let i = 0; while (i < beats.length - 1 && t >= beats[i + 1][0] - .12) i++;
      z = beats[i][1]; a = beats[Math.max(0, i - 1)][1]; k = i ? ramp(t, beats[i][0] - .12, beats[i][0] + .04) : 1;
    }
    this.body.pose(pose);
    this.body.face.draw(blendMood(a, z, k, this.mood), t);
  }

  // ── 승리 ──────────────────────────────────────────────────────

  at(t: number, cam: T.PerspectiveCamera): void {
    const E = ENDING, shot = endingShot(t), inVoid = shot === 'void', hush = shot === 'hush';
    this.hall.root.visible = !inVoid; this.light.root.visible = inVoid;
    this.scene.fog = inVoid ? null : this.fog;
    this.fog.color.setHex(hush ? 0x6b3a58 : HALL_FOG.color); this.fog.near = hush ? .5 : HALL_FOG.haze; this.fog.far = HALL_FOG.scale;
    this.act(t);
    this.dust!.at(dustFront(t)); this.dust!.pain.value = inVoid ? ramp(t, E.void, E.dust + 1.2) : 0;
    const tip = hallTip(t), held = t >= E.clash && t < E.void, hit = kick(t, E.clash, .14), give = ramp(t, E.give - .1, E.void - .04), push = surge(t), close = closeUp(t);
    const y = t < E.clash ? mix(15, CATCH_Y, ramp(t, E.hall, E.clash - .06)) : CATCH_Y + .1 * tremor(t, 8) + .9 * give;
    if (this.beam) {
      if (t >= E.hall && t < E.void) {
        const size = beamSize(t) * (1 + .1 * hit + .12 * push + .9 * give * give);
        // 신수들은 복도에서는 광선 끝을 감고, 막히면 한 걸음 뒤에서 함께 민다
        const near = ramp(t, E.clash - .08, E.clash + .3);
        this.beam.place(this.scene, 0, y, tip, size, t, 0, held, { floor: y, radius: mix(1, .74, near), back: mix(0, 9, near) });
        if (close > .5 && this.beam.shot.rays) this.beam.shot.rays.mesh.visible = false;
      } else this.beam.hide();
    }
    this.torrent.visible = held;
    if (held) {
      const u = this.torrent.material.uniforms, wide = mix(3.5, 2.7, close) * (1 + .3 * hit + .22 * push + 1.5 * give * give);
      this.torrent.position.set(0, y, tip); this.torrent.scale.set(wide, wide, 1);
      u.uPress.value = .55 + .8 * hit + .6 * push + .9 * give; u.uLong.value = 150;
    }
    this.blaze.intensity = t >= E.hall && t < E.void ? 2.6 * ramp(t, E.hall + .5, E.clash) + 1.6 * hit + 1.1 * push + 2 * give : hush ? 1.5 : 0;
    if (hush) this.blaze.position.set(-12, 12, 26); else this.blaze.position.set(9, 12, 34);
    const far = t < E.hall ? .16 + .2 * kick(t, E.doubt, .3, .08) : 1;
    this.hall.at(t < E.hall
      ? { y: 24, tip: 60, power: far * (.75 + .25 * Math.sin(t * 37)) * ramp(t, E.smug, E.smug + .3), gust: .25 * ramp(t, E.doubt, E.back) }
      : hush ? { y: 0, tip: 0, power: 0, hole: 13.5, dawn: 1 }
        : { y, tip, power: 1 + .7 * hit + .5 * push + 1.6 * give, flicker: held ? .22 * Math.sin(t * 53) + .4 * hit : .1 * Math.sin(t * 40), gust: ramp(t, E.clash - .4, E.clash) + give });
    // 두 손에 막힌 광선이 사방으로 튄다
    const force = held ? clamp01(rush(t, E.clash, E.clash + .1)) * (.72 + .1 * Math.sin(t * 43) + .5 * hit + .4 * push + .5 * give) : 0;
    for (const m of [this.splash, this.needles]) { m.visible = force > .01; m.position.set(0, y, tip + .3); m.material.uniforms.uForce.value = Math.min(1.25, force); }
    this.splash.scale.setScalar(mix(13, 6, close) + 5 * give + 3 * push); this.splash.rotation.z = t * 2.3;
    this.glow.visible = held; this.glow.position.set(0, y, tip + .8); this.glow.scale.setScalar(16 + 18 * hit + 7 * push + 40 * give * give); this.glow.material.opacity = Math.min(1, .5 + .4 * hit + .5 * give);
    this.cracks.visible = held || hush;
    this.cracks.position.set(0, .3, held ? tip - ARMS + 1 : 8); this.cracks.scale.setScalar(26);
    this.cracks.material.uniforms.uGrow.value = hush ? 1 : .2 + .5 * rush(t, E.clash, E.clash + .3) + .5 * give; this.cracks.material.uniforms.uHeat.value = hush ? 0 : 1; this.cracks.material.uniforms.uWide.value = hush ? .0022 : .011;
    this.debris(t, held, tip);
    if (inVoid) {
      const s = t - E.void, rage = 1 - ramp(t, E.dusted - .9, E.dusted + .1), burst = (1 - ramp(t, E.dust + 1.3, E.dust + 1.9)) * (.6 + .07 * Math.sin(t * 31)), blast = .95 * (1 - ramp(t, E.void + .5, E.void + 1)) + .7 * kick(t, E.dust + .6, .28, .05);
      // 마왕이 비명을 지르는 동안은 몰아치고, 다 흩어지면 문득 고요해진다(지나온 거리는 이어진다)
      this.light.at(3.2 * Math.min(s, 3.2) + .9 * Math.max(0, s - 3.2), .12 + .88 * rage);
      // 등 뒤로 터져 나가는 빛과, 꿰뚫린 가슴에서 사방으로 뻗는 빛살
      this.splash.visible = blast > .04; this.needles.visible = burst > .02 && (t < E.void + .75 || t > E.dust + .6);
      this.splash.position.set(0, 9.4, -7); this.splash.scale.setScalar(27); this.splash.rotation.z = t * 1.7; this.splash.material.uniforms.uForce.value = blast;
      this.needles.position.set(0, 9.6, 1.5); this.needles.material.uniforms.uForce.value = Math.min(1.2, burst * 1.25);
    }
    this.body.object.visible &&= !hush;
    if (this.crown) {
      const f = crownFall(t - E.crown), gone = t - E.scatter;
      this.crown.root.visible = hush;
      this.crown.root.position.set(.4, .28 + f.up + 1.5 * Math.abs(Math.sin(f.tilt)), 8);
      this.crown.root.rotation.set(f.tilt * .55, 0, f.tilt); this.crown.body.rotation.y = f.spin;
      this.crown.dust.at(gone < 0 ? -.2 : -.08 + 1.2 * clamp01(gone / .62));
    }
    this.motes.visible = hush; this.motes.material.uniforms.uShow.value = 1; this.motes.material.uniforms.uAge.value = t - E.hush + 4;
    this.film(t, cam);
  }

  /** 부딪힌 자리에서 튀는 돌조각. */
  private debris(t: number, held: boolean, tip: number): void {
    this.rubble.visible = held;
    if (!held) return;
    const o = this.o;
    for (let i = 0; i < this.rubble.count; i++) {
      const from = i < 50 ? ENDING.clash : ENDING.give - .08, age = t - from - .06 * rnd(i, 1), a = i * 2.39996, k = rnd(i, 2);
      const far = 2 + age * (12 + 30 * k), size = age > 0 ? (.16 + .62 * rnd(i, 3) ** 2) * clamp01(age / .05) * clamp01(1.4 - age) : 0;
      o.position.set(Math.cos(a) * far, Math.max(.2, 1 + age * (16 + 22 * rnd(i, 4)) - 34 * age * age), tip - ARMS + Math.sin(a) * far * .8);
      o.rotation.set(a + age * 8, a * 2, age * 11); o.scale.set(size, size * .7, size * 1.2); o.updateMatrix(); this.rubble.setMatrixAt(i, o.matrix);
    }
    this.rubble.instanceMatrix.needsUpdate = true;
  }

  private film(t: number, cam: T.PerspectiveCamera): void {
    const E = ENDING, shot = endingShot(t), quake = this.shake;
    const jolt = (amount: number): [number, number] => [amount * quake * tremor(t, 11), amount * quake * tremor(t, 17)];
    if (shot === 'smug') { fly(cam, SMUG, t, jolt(.05 + .26 * kick(t, E.doubt, .3, .06))); return; }
    if (shot === 'nave') {
      const [x, y, z] = chaseOffset(t), tip = hallTip(t), k = ramp(t, E.hall, E.clash), size = beamSize(t);
      // 성문을 뚫고 온 그 각도 그대로 달린다
      cam.position.set(x, Math.max(1.6, mix(15, CATCH_Y, k) + y), tip + z); cam.up.set(0, 1, 0);
      cam.lookAt(this.v.set(0, mix(15, CATCH_Y, k) + CHASE.look[0] * size, tip + CHASE.look[1] * size));
      const j = jolt(.22 + .2 * k); cam.translateX(j[0]); cam.translateY(j[1]);
      // 마왕에게 다가설수록 화각이 벌어져 기둥이 휙휙 스쳐 간다
      setLens(cam, CHASE.fov + 6 * k);
      return;
    }
    if (shot === 'clash' || shot === 'grit') {
      // 달려온 카메라가 그대로 옆으로 돌아 나와 맞서는 옆모습을 잡고, 끊지 않고 이를 악문 얼굴로 파고들었다가 다시 휙 빠진다
      const [x, y, z] = chaseOffset(E.clash), from = hallTip(E.clash), swing = rush(t, E.clash, E.clash + .42), late = ramp(t, E.wide, E.void), s = slide(t);
      const close = closeUp(t), foot = hallTip(t) - ARMS, k = ramp(t, E.grit, E.wide), push = surge(t);
      cam.position.set(mix(mix(x, 28, swing), 32, late), mix(mix(Math.max(1.6, CATCH_Y + y), 8.6, swing), 5.2, late), mix(mix(from + z, from + 13, swing), from + 9, late) - s * .72);
      this.v.set(0, mix(mix(CATCH_Y + 1, 9.6, swing), 10, late), mix(from - 19, from - 1, swing) - s * .8);
      cam.position.lerp(this.o.position.set(mix(12.4, 10.6, k), mix(15.4, 15.2, k), foot + mix(18.6, 16.2, k)), close);
      this.v.lerp(this.o.position.set(.5, 12.4, foot + 3.4), close);
      // 밀어붙일 때마다 화면도 한 뼘씩 파고든다
      cam.position.lerp(this.v, .05 * push);
      cam.up.set(.05 * close + .05 * push, 1, 0).normalize();
      cam.lookAt(this.v);
      const j = jolt(.16 + .9 * kick(t, E.clash, .12) + .42 * push + .5 * ramp(t, E.give - .1, E.give + .1));
      cam.translateX(j[0]); cam.translateY(j[1]);
      setLens(cam, mix(mix(mix(CHASE.fov + 6, 47, swing), 50, late), 42, close) + 11 * Math.sin(Math.PI * close) + 3.5 * push);
      return;
    }
    if (shot === 'void') { fly(cam, VOID, t, jolt((.1 + .5 * kick(t, E.void, .35) + .3 * kick(t, E.void + .8, .16) + .3 * kick(t, E.dust + .6, .3)) * (1 - ramp(t, E.dusted - .9, E.dusted)))); return; }
    fly(cam, HUSH, t, jolt(CLINKS.reduce((sum, at, i) => sum + .05 / (i + 1) * kick(t, E.crown + at, .08), 0)));
  }

  // ── 막힌 결계 ─────────────────────────────────────────────────

  blocked(t: number, cam: T.PerspectiveCamera): void {
    const h = t - BLOCKED_HIT, b = this.body.object, laugh = ramp(t, BLOCKED_HIT + .3, BLOCKED_HIT + .6), jolt = kick(t, BLOCKED_HIT, .22);
    b.position.set(0, SEAT.y, SEAT.z + .4); b.rotation.set(0, 0, 0);
    this.body.pose({ stand: 0, reach: 0, stride: 0, bend: .05 * laugh * Math.sin(t * 17), nod: .08 - .16 * laugh + .05 * laugh * Math.sin(t * 17), turn: .1 * Math.cos(t), cant: .13 + .03 * laugh * Math.sin(t * 8.5) });
    this.body.face.draw(blendMood(MOODS.smug, { ...MOODS.smug, open: .85, lid: .3, under: .55 }, laugh, this.mood), t);
    this.torrent.visible = this.light.root.visible = this.cracks.visible = this.motes.visible = this.rubble.visible = false;
    const tip = 78 - 68 * ramp(t, .5, BLOCKED_HIT), flying = t >= .5 && h < .02;
    this.hall.at({ y: 13, tip, power: flying ? .9 : 1.4 * jolt });
    if (this.beam) {
      if (flying) {
        const g = this.beam.shot, s = 2;
        this.beam.place(this.scene, 0, 13, tip, s, t);
        if (g.cls !== 'union') g.group.scale.setScalar(2);
        if (g.cls === 'sword' || g.cls === 'priest') g.group.scale.set(10, 4, 4);
      } else this.beam.hide();
    }
    const ward = this.ward!;
    ward.scale.setScalar((1 + .02 * Math.sin(15 * t)) * (1 + .1 * jolt)); ward.visible = t > .55;
    ward.material.opacity = ramp(t, .55, .8) * (.84 + .14 * Math.sin(t * 8));
    const force = h > 0 ? 1.1 * Math.exp(-h * 3.4) : 0;
    for (const m of [this.splash, this.needles]) { m.visible = force > .02; m.position.set(0, 13, 10); m.material.uniforms.uForce.value = force; }
    this.splash.scale.setScalar(15);
    this.glow.visible = jolt > .02; this.glow.position.set(0, 13, 11); this.glow.scale.setScalar(34 * jolt); this.glow.material.opacity = Math.min(1, jolt * 1.3);
    fly(cam, t < .5 ? BLOCK_FACE : BLOCK_WIDE, t, [.5 * this.shake * jolt * tremor(t, 11), .5 * this.shake * jolt * tremor(t, 17)]);
  }

  dispose(): void {
    this.beam?.dispose(); this.dust?.dispose(); this.crown?.dust.dispose();
    this.hall.dispose(); this.light.dispose(); this.body.dispose();
    for (const m of [this.splash, this.needles, this.torrent, this.cracks, this.motes, this.rubble, ...(this.ward ? [this.ward] : [])]) { m.geometry.dispose(); m.material.dispose(); }
    this.ward?.material.map?.dispose(); this.rubble.dispose(); this.glow.material.dispose();
    this.crown?.root.traverse(o => { if (o instanceof T.Mesh) { o.material.dispose(); if (o.name !== 'outline') o.geometry.dispose(); } });
  }
}

const E = ENDING;
const SMUG: readonly Key[] = [
  [E.smug, 6.5, 12.5, 15, .4, 15.4, -10, 44], [E.doubt, 4.2, 13.6, 9.5, .3, 16.2, -10, 40], [E.back, 2, 14.6, 5.4, .1, 16.6, -10, 38],
];
const VOID: readonly Key[] = [
  [E.void, 9, 8, 34, 0, 9.8, 0, 50], [E.void + .55, 5, 9.6, 27, 0, 10.8, 0, 46], [E.void + .85, -3.6, 14.2, 20, -.2, 14, 2, 42], [E.dust + .45, -2.6, 14.4, 18.6, 0, 14.2, 2, 41],
  [E.dust + 1, -1, 13.4, 25, 0, 12.2, 0, 42], [E.dust + 2, 3, 14.4, 21, 0, 14, 0, 40], [E.dusted - .1, 5, 15, 25, 0, 16, 0, 40], [E.hush, 5.4, 15, 27, 0, 14.6, 0, 42],
];
const HUSH: readonly Key[] = [
  [E.hush, -4.4, 2.2, 26, .2, 9.5, 0, 46], [E.crown, -3.4, 2, 22, .3, 3.8, 6, 42], [E.crown + .9, -2.6, 2.4, 19.4, .4, 2.9, 7, 40], [E.sky, -1.6, 3, 18.4, 1, 3.8, 6, 41],
];
const BLOCK_FACE: readonly Key[] = [[0, 3.4, 12.5, 13, .2, 15.6, -10, 46], [.5, 2.4, 13, 10.5, .2, 15.8, -10, 46]];
const BLOCK_WIDE: readonly Key[] = [[.5, 26, 12, 40, 0, 13, 4, 50], [BLOCKED_HIT, 17, 12, 37, 0, 13, 0, 50], [BLOCKED_HIT + .6, 5, 11.5, 40, 0, 12.6, 0, 50], [4.6, 0, 11.5, 35, 0, 12.6, 0, 50]];
