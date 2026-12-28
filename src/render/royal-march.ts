// 남쪽 성을 등지고 마당 쪽으로 달리는 선봉대. 성문을 나서면 마당의 YardVisitors가 이어받는다.
import * as T from 'three';
import type { SoundOutput } from '../audio/mixer';
import { Assault } from '../motion/assault';
import { EYE_COUNT } from './monster-build';
import { monsterModel } from './monster-model';
import { ROYAL_COMPANY, royalRank } from '../sim/yard-visitors';
import { tr } from '../i18n';
import { createActor } from './assets';
import { fly, type Key } from './ending/path';
import { makeSmoke } from './ending/blaze';
import type { Stage } from './scene';
import type { World } from './world';

const { smoothstep, lerp } = T.MathUtils;
export const MARCH_SECONDS = 4.1, VANGUARD = ROYAL_COMPANY;
const GATE = 4.05 * 1.8; // 성문의 경첩 위치 × 성의 배율
const EYE: readonly Key[] = [
  [0, -7, 7, 63, 0, 19, 4, 52],
  [.8, -4, 3.8, 45, 0, 9, 7, 47],
  [1.56, 2, 2.7, 41, 0, 3.1, 22, 50],
  [2.35, 6, 2.6, 59, 1, 2.8, 40, 54],
  [3.15, 13, 13, 92, 1, 1, 50, 55],
  [MARCH_SECONDS, 11, 33, 129, 0, 0, 52, 55],
];

/** 선봉 세 명 뒤로 열 명씩 따른다. 문을 완전히 지난 다음 좌우로 벌어진다. */
export function marchPose(index: number, t: number, ruins: boolean) {
  const { row, lane, fan } = royalRank(index, ruins);
  const delay = .52 + row * .104 + (row ? .095 : 0) + Math.abs(fan) * .052 + Math.sin(index * 13.7) * .01;
  const elapsed = t - delay, distance = elapsed * (22 + Math.sin(index * 7) * .14);
  const spread = smoothstep(distance, 7, 46);
  const spacing = row ? (ruins ? 2.75 : 2.22 + 1.45 * spread) : 4.1 + (ruins ? 2.2 : 4.2) * spread;
  const x = lane * spacing + .45 * Math.sin(row * 2.3) * spread;
  const side = Math.sign(lane);
  const flank = ruins ? side * 19 * (1 - smoothstep(distance, 0, 37)) : 0;
  return { x: x + flank, z: GATE + distance, elapsed,
    yaw: (ruins ? -side * .42 : lane * .064) * Math.sin(Math.PI * spread) };
}

export class RoyalMarch {
  readonly scene: T.Scene;
  readonly won = false;
  readonly hushed = false;
  readonly atHome = false;
  skip = false;
  time = 0;
  get done(): boolean { return this.time >= MARCH_SECONDS; }

  private readonly root = new T.Group();
  private readonly layer = document.createElement('div');
  private readonly fieldVisible: boolean;
  private readonly overVisible: boolean;
  private readonly veil: boolean;
  private readonly count: number;
  private readonly dust: ReturnType<typeof makeSmoke>;
  private readonly marker = new T.Object3D();
  private readonly doors: T.Object3D[];
  private readonly troop = Array.from({ length: 13 }, () => createActor('knight'));
  private readonly ranks: T.InstancedMesh;
  private readonly runner = new Assault(0);
  private readonly pose: T.Mesh;
  private readonly shade = new T.InstancedMesh(new T.CircleGeometry(1, 12).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({ color: 0x2f1e35, transparent: true, opacity: .32, depthWrite: false }), 2 * VANGUARD);

  constructor(private readonly stage: Stage, private readonly world: World, private readonly at: number,
              private readonly audio: SoundOutput, private readonly ui: HTMLElement, private readonly ruins: boolean, touch: boolean) {
    this.count = ruins ? VANGUARD * 2 : VANGUARD;
    this.dust = makeSmoke(this.count, [0xf1d5a5, 0xe4c48d, 0xffe8bb]);
    this.scene = stage.scene;
    this.veil = world.veilDown;
    world.veilDown = true;
    this.fieldVisible = world.field.origin.visible;
    this.overVisible = !!stage.overlay?.visible;
    world.field.origin.visible = false;
    if (stage.overlay) stage.overlay.visible = false;
    world.showLandmarks(false);
    stage.mood.clear();
    this.layer.className = 'finale';
    const hint = document.createElement('span');
    hint.textContent = tr(touch ? 'Tap to skip' : 'Skip  [Esc]');
    this.layer.append(hint);
    ui.classList.add('in-finale');
    ui.append(this.layer);
    this.doors = [-1, 1].map(s => world.humanCastle.getObjectByName('royal-door-' + s)!);
    this.root.rotation.y = Math.PI;
    this.shade.frustumCulled = this.dust.frustumCulled = false;
    // 후속 대열은 마당의 보행 포즈를 공유한다.
    const army = monsterModel('knight', true);
    this.ranks = new T.InstancedMesh(army.geometry, army.materials, this.count - this.troop.length);
    this.ranks.frustumCulled = false;
    this.runner.walking = true;
    this.pose = new T.Mesh(army.geometry, army.materials);
    this.ranks.setMorphAt(0, this.pose);
    this.root.add(this.dust, this.shade, this.ranks);
    this.troop.forEach((actor, i) => {
      this.root.add(actor.object);
      actor.object.scale.multiplyScalar(i === 1 ? 1.65 : 1.42 + .09 * Math.sin(13*i));
      actor.setVisitorPose?.('walk', 0, true);
      actor.setEyes?.((i + 1) % EYE_COUNT);
      actor.play('walk', true);
      actor.setWalkSpeed?.(2.5);
      actor.update(.11 * (i % 5));
    });
    stage.scene.add(this.root);
    this.update(0);
  }

  update(dt: number): void {
    if (this.skip) { this.time = MARCH_SECONDS; this.audio.cut?.(); return; }
    const old = this.time, t = this.time += dt;
    const crossed = (s: number) => old < s && t >= s;
    if (crossed(.05)) this.audio.play('raidHorn', .48, .94);
    if (crossed(.34)) this.audio.play(this.ruins ? 'stone' : 'wood', .45, .63);
    if (crossed(.81)) this.audio.play('lock', .32, .76);
    for (let i = 0; i < 15; i++) if (crossed(.82 + i * .18)) {
      this.audio.play('step', .21 + .2 * smoothstep(t, 1, 2), .74 + .09 * (i%3), i%2 ? -.3 : .3);
      if (i%4 === 0) this.audio.play('lock', .14, 1.28);
    }
    if (!this.ruins) this.doors.forEach((door, i) => {
      door.rotation.y = (i ? 1 : -1) * smoothstep(t, .16 + .045*i, .87 + .045*i) * 1.46;
    });
    const m = this.marker;
    let shadows = 0, clouds = 0, ranks = 0;
    for (let i = 0; i < this.count; i++) {
      const { x, z, elapsed, yaw } = marchPose(i, t, this.ruins);
      const actor = this.troop[i], visible = z > (this.ruins ? -5 : -23);
      if (actor) actor.object.visible = visible;
      if (!visible) continue;
      const o = actor?.object ?? m;
      const beat = (t * 2.45 + i * .382) % 1;
      const floor = this.ruins ? 0 : .14 * (1 - smoothstep(z, 6, 8));
      o.position.set(x, floor + .09 * Math.abs(Math.sin(Math.PI * beat * 2)), z);
      o.rotation.set(.1, yaw, -.08 * yaw, 'YXZ');
      if (actor) actor.update(dt * 1.4);
      else {
        m.scale.setScalar(1.42 + .09 * Math.sin(13*i));
        m.updateMatrix();
        this.ranks.setMatrixAt(ranks, m.matrix);
        this.runner.cycle = beat;
        this.runner.weights(this.pose.morphTargetInfluences!);
        this.ranks.setMorphAt(ranks++, this.pose);
      }
      m.position.set(x, .12 + floor, z);
      m.rotation.set(0,0,0);
      m.scale.set(1.42, 1, 1.07);
      m.updateMatrix();
      this.shade.setMatrixAt(shadows++, m.matrix);
      if (elapsed <= 0 || (i >= this.troop.length && i % 3)) continue;
      const u = (elapsed * 2.3 + i * .23) % 1, past = marchPose(i, t - u * .44, this.ruins);
      if (past.elapsed < 0) continue;
      m.position.set(past.x + .5 * (i % 2 ? -1 : 1), .13 + .75*u, past.z);
      m.rotation.set(i, 2*u, 0);
      m.scale.setScalar(.56 * Math.sin(Math.PI*u));
      m.updateMatrix();
      this.dust.setMatrixAt(clouds++, m.matrix);
    }
    this.ranks.count = ranks;
    this.ranks.instanceMatrix.needsUpdate = true;
    this.ranks.morphTexture!.needsUpdate = true;
    this.dust.count = clouds;
    this.shade.count = shadows;
    this.dust.instanceMatrix.needsUpdate = this.shade.instanceMatrix.needsUpdate = true;
    const cam = this.stage.camera;
    fly(cam, EYE, t);
    if (this.ruins) {
      cam.position.z += lerp(23, 0, smoothstep(t, 0, 2.55));
      const rise = smoothstep(t, 2.4, MARCH_SECONDS);
      cam.lookAt(0, 3.5 * (1 - rise), lerp(7 + Math.max(0, t - .65) * 9.5, 52, rise));
    }
    cam.position.applyQuaternion(this.root.quaternion);
    cam.quaternion.premultiply(this.root.quaternion);
    cam.updateMatrixWorld();
    this.world.update(0, this.at);
  }

  dispose(): void {
    this.doors.forEach(d => d.rotation.y = 0);
    this.world.veilDown = this.veil;
    this.world.showLandmarks(true);
    this.world.field.origin.visible = this.fieldVisible;
    if (this.stage.overlay) this.stage.overlay.visible = this.overVisible;
    this.root.removeFromParent();
    this.ranks.dispose();
    for (const outline of this.dust.children) if (outline instanceof T.InstancedMesh) {
      outline.dispose();
      outline.geometry.dispose();
    }
    for (const m of [this.dust, this.shade]) {
      m.dispose(); m.geometry.dispose(); (m.material as T.Material).dispose();
    }
    const rigs = new Set<T.Skeleton>();
    // 몸과 무기는 공용이고, 표정용 재질과 텍스처만 배우별 복제본이다.
    this.root.traverse(o => {
      if (o instanceof T.SkinnedMesh) rigs.add(o.skeleton);
      if (o instanceof T.Mesh && o.material.name === 'Face' && o.material.map) {
        o.material.map.dispose();
        o.material.dispose();
      }
    });
    rigs.forEach(r => r.dispose());
    this.layer.remove();
    this.ui.classList.remove('in-finale');
  }
}
