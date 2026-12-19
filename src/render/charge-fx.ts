// 차지 연출(마당): 용사 둘레의 기운(빛기둥·빛무리), 발밑의 빛 고리와 갈라짐, 빨려 들어오는 흙먼지,
// 만충 순간의 고리 파동, 꼭대기 단계 만충의 번개. 세기는 spectacle.ts chargeLayers가 정한 층별 값을 그대로 쓴다.
// 용사별 조각은 그 배우 아래에 붙고(함께 움직인다), 먼지·번개는 stage.origin 아래 선두 자리에 놓인다.
// 모두 처음에 만들어 두고 다시 쓴다(프레임마다 새 객체 없음). 무작위는 화면용 Math.random만.
import * as THREE from 'three';
import type { ClassId } from '../sim/types';
import type { ChargeLayers } from '../spectacle';
import type { PartyMember } from './actors';
import type { Stage } from './scene';
import { glowTexture } from './toon';

const MAX_DUST = 90;
const BOLTS = 3;
const BOLT_POINTS = 12;
const BOLT_SECONDS = 0.11;

interface HeroFx {
  root: THREE.Group;
  aura: THREE.Mesh; auraMat: THREE.MeshBasicMaterial;
  glow: THREE.Sprite;
  ring: THREE.Mesh; ringMat: THREE.MeshBasicMaterial;
  cracks: THREE.Mesh; cracksMat: THREE.MeshBasicMaterial;
  wave: THREE.Mesh; waveMat: THREE.MeshBasicMaterial;
  waveT: number;
  parent: THREE.Object3D | null;
}

interface Bolt { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; pos: THREE.BufferAttribute; life: number; }

let auraTex: THREE.CanvasTexture | null = null;
let crackTex: THREE.CanvasTexture | null = null;

/** 발밑에서 위쪽으로 휘어 나가는 붓획. 둘레를 따라 돌려도 이음새가 드러나지 않도록 양끝에 이어 그린다. */
function auraTexture(): THREE.CanvasTexture {
  if (auraTex) return auraTex;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d')!;
  for (let i = -2; i < 18; i++) {
    const j = (i + 16) % 16;
    const top = 12 + (j * 73) % 137;
    const w = 13 + (j * 7) % 12;
    g.save();
    g.translate(i * 32, 0);
    g.beginPath();
    g.moveTo(-w, 256);
    g.quadraticCurveTo(-w*.9, 176, 14, top);
    g.lineTo(8, top + 76);
    g.lineTo(19, top + 58);
    g.quadraticCurveTo(4, 190, w, 256);
    g.closePath();
    g.fillStyle = 'rgba(255,255,255,.72)';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = 'white';
    g.stroke();
    g.beginPath();
    g.moveTo(2, 256);
    g.lineTo(7, top + 61);
    g.lineTo(-7, 256);
    g.fillStyle = 'white';
    g.fill();
    g.restore();
  }
  auraTex = new THREE.CanvasTexture(c);
  auraTex.wrapS = THREE.RepeatWrapping;
  return auraTex;
}

/** 발밑 갈라짐: 가운데에서 뻗는 들쭉날쭉한 금(흰 선, 바탕 투명). */
function crackTexture(): THREE.CanvasTexture {
  if (crackTex) return crackTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#ffffff';
  g.lineCap = 'round';
  const branch = (x: number, y: number, a: number, len: number, w: number, depth: number): void => {
    let px = x, py = y;
    const steps = 6;
    for (let i = 0; i < steps; i++) {
      a += (Math.random() - 0.5) * 0.9;
      const nx = px + Math.cos(a) * len / steps, ny = py + Math.sin(a) * len / steps;
      g.lineWidth = w * (1 - i / steps * 0.7);
      g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
      if (depth > 0 && Math.random() < 0.3) branch(nx, ny, a + (Math.random() < 0.5 ? 0.8 : -0.8), len * 0.45, w * 0.6, depth - 1);
      px = nx; py = ny;
    }
  };
  for (let i = 0; i < 13; i++) branch(128, 128, (i / 13) * Math.PI * 2 + Math.random() * 0.3, 70 + Math.random() * 50, 4.5, 2);
  // 가운데 움푹 팬 자리
  const rg = g.createRadialGradient(128, 128, 0, 128, 128, 34);
  rg.addColorStop(0, 'rgba(255,255,255,0.9)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 256, 256);
  crackTex = new THREE.CanvasTexture(c);
  return crackTex;
}

function additive(color: number | THREE.Color, map?: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color, map: map ?? null, transparent: true, opacity: 0, depthWrite: false, fog: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

export class ChargeFx {
  /** 이번 프레임에 번개가 쳤다(화면 번쩍임용, 읽은 쪽이 지운다) */
  strike = 0;
  /** 느린 프레임: 먼지를 덜 뿌린다 */
  economy = false;
  private readonly fx = new Map<ClassId, HeroFx>();
  private readonly colors: Record<ClassId, THREE.Color>;
  // 먼지(stage.origin 기준 화면 좌표)
  private readonly dust: THREE.Sprite[] = [];
  private readonly dustMat: THREE.SpriteMaterial[] = [];
  private readonly dPos = new Float32Array(MAX_DUST * 3);
  private readonly dVel = new Float32Array(MAX_DUST * 3);
  private readonly dLife = new Float32Array(MAX_DUST);
  private readonly dMax = new Float32Array(MAX_DUST);
  private nextDust = 0;
  private dustAcc = 0;
  private readonly bolts: Bolt[] = [];
  private time = 0;
  private readonly leader = new THREE.Vector3();
  /** 카메라 자리(stage.origin 기준) */
  private readonly eye = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly camRight = new THREE.Vector3();
  private readonly camUp = new THREE.Vector3();
  private readonly tmp = new THREE.Color();

  constructor(private readonly stage: Stage, colors: Record<ClassId, THREE.Color>, private readonly readySeconds: number) {
    this.colors = colors;
    const ringGeo = new THREE.RingGeometry(0.92, 1.0, 48).rotateX(-Math.PI / 2);
    const auraGeo = new THREE.CylinderGeometry(1.07, 0.72, 2.6, 32, 1, true).translate(0, 1.3, 0);
    const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    for (const cls of Object.keys(colors) as ClassId[]) {
      const col = colors[cls];
      const root = new THREE.Group();
      root.visible = false;
      const auraMat = additive(col, auraTexture());
      const aura = new THREE.Mesh(auraGeo, auraMat);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: col, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false,
      }));
      glow.position.y = 1.0;
      const ringMat = additive(col);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.04;
      const cracksMat = additive(col, crackTexture());
      const cracks = new THREE.Mesh(plane, cracksMat);
      cracks.position.y = 0.03;
      const waveMat = additive(0xffffff);
      const wave = new THREE.Mesh(ringGeo, waveMat);
      wave.position.y = 0.06;
      wave.visible = false;
      for (const m of [aura, ring, cracks, wave]) m.frustumCulled = false;
      aura.renderOrder = 5;
      root.add(cracks, ring, wave, aura, glow);
      this.fx.set(cls, { root, aura, auraMat, glow, ring, ringMat, cracks, cracksMat, wave, waveMat, waveT: -1, parent: null });
    }
    for (let i = 0; i < MAX_DUST; i++) {
      const mat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xc8b088, transparent: true, depthWrite: false, fog: false, opacity: 0 });
      const s = new THREE.Sprite(mat);
      s.visible = false;
      stage.origin.add(s);
      this.dust.push(s);
      this.dustMat.push(mat);
    }
    for (let b = 0; b < BOLTS; b++) {
      // 점마다 꼭짓점 4개(가로·앞뒤로 엇갈린 두 띠)
      const pos = new THREE.BufferAttribute(new Float32Array(BOLT_POINTS * 4 * 3), 3);
      pos.setUsage(THREE.DynamicDrawUsage);
      const idx: number[] = [];
      for (let i = 0; i < BOLT_POINTS - 1; i++) {
        for (const o of [0, 2]) {
          const a = i * 4 + o, c = (i + 1) * 4 + o;
          idx.push(a, a + 1, c, a + 1, c + 1, c);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', pos);
      geo.setIndex(idx);
      const mat = additive(0xffffff);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      stage.origin.add(mesh);
      this.bolts.push({ mesh, mat, pos, life: 0 });
    }
  }

  /** 만충 순간: 차지 중인 용사 발밑에서 흰 고리가 퍼진다. */
  ready(): void {
    for (const f of this.fx.values()) if (f.root.visible) f.waveT = 0;
  }

  /** 전부 끈다(트리·판 끝). */
  hide(): void {
    for (const f of this.fx.values()) { f.root.visible = f.wave.visible = false; f.waveT = -1; }
    for (let i = 0; i < MAX_DUST; i++) { this.dLife[i] = 0; this.dust[i].visible = false; }
    for (const b of this.bolts) { b.life = 0; b.mesh.visible = false; }
  }

  /** members: 파티(직업 순서), main: 차지하는 주인공, charging: 차지(또는 컷인으로 붙잡힌 차지) 중, L: 층 세기. */
  update(dt: number, members: readonly PartyMember[], main: ClassId, charging: boolean, L: ChargeLayers, group: readonly ClassId[] = []): void {
    this.time += dt;
    const t = this.time;
    let leaderSet = false;
    this.eye.copy(this.stage.camera.position).sub(this.stage.origin.position);
    for (const m of members) {
      const f = this.fx.get(m.cls)!;
      const on = charging && (m.cls === main || group.includes(m.cls)) && m.visible && !m.cleaning;
      if (on && f.parent !== m.actor.object) { m.actor.object.add(f.root); f.parent = m.actor.object; }
      // 차지를 놓은 직후 다음 클릭에 앞선 만충 파동이 이어지지 않게 한다.
      if (!on || m.cls !== main) { f.waveT = -1; f.wave.visible = false; }
      f.root.visible = on && (L.aura > 0 || L.cracks > 0 || f.waveT >= 0);
      if (!on) continue;
      if (m.cls === main && !leaderSet) { this.leader.copy(m.actor.object.position); leaderSet = true; }
      const flick = 1 + Math.sin(t * 23 + m.cls.length) * 0.08 + Math.sin(t * 41) * 0.05;
      // 카메라가 그 용사 몸 가까이에 오면 기운 기둥 안에 들어가 화면을 덮으므로 흐리게
      const dx = this.eye.x - m.actor.object.position.x, dz = this.eye.z - m.actor.object.position.z;
      const near = Math.min(1, Math.max(0, (Math.hypot(dx, dz) - 1.4) / 2));
      // 기운이 몸을 하얗게 지우지 않게 조금 옅게
      const veil = group.length > 1 ? 0.4 : 0.62;
      // 기운: 차지가 오를수록 굵고 밝게
      f.aura.visible = L.aura > 0;
      // 백뷰에서 조준점에 겹치지 않게 머리 높이까지만
      f.aura.scale.set(0.6 + L.aura * 0.9 * flick, (0.45 + L.aura * 0.23) * flick, 0.6 + L.aura * 0.9 * flick);
      f.auraMat.opacity = L.aura * 0.75 * near * veil;
      f.glow.visible = L.aura > 0;
      f.glow.scale.setScalar((1.2 + L.aura * 1.6) * flick);
      f.glow.material.opacity = L.aura * 0.4 * near * veil;
      // 발밑 고리와 갈라짐
      f.ring.visible = L.cracks > 0;
      const rr = group.length > 1 ? 0.7 + L.cracks * 0.15 : 1.2 + L.cracks * 1.6 + Math.sin(t * 9) * 0.08;
      f.ring.scale.set(rr, 1, rr);
      f.ringMat.opacity = L.cracks * 0.9;
      f.cracks.visible = L.cracks > 0;
      const cs = 1.5 + L.cracks * (group.length > 1 ? 1.5 : 5.5);
      f.cracks.scale.set(cs, 1, cs);
      f.cracksMat.opacity = Math.min(1, L.cracks * 1.3);
      // 만충 파동
      if (f.waveT >= 0) {
        f.waveT += dt;
        const k = f.waveT / this.readySeconds;
        if (k >= 1) { f.waveT = -1; f.wave.visible = false; } else {
          f.wave.visible = true;
          const s = 0.8 + k * 9;
          f.wave.scale.set(s, 1, s);
          f.waveMat.opacity = (1 - k) * 0.95;
          f.waveMat.color.copy(this.colors[m.cls]).lerp(this.tmp.setRGB(1, 1, 1), 1 - k);
        }
      }
    }
    if (auraTex) auraTex.offset.x = t * .28;
    this.updateDust(dt, leaderSet ? L.dust : 0);
    this.updateBolts(dt, leaderSet ? L.lightning : 0);
  }

  private updateDust(dt: number, dust: number): void {
    // 선두 둘레 4~9m에서 생겨 발밑으로 빨려 든다(세기만큼 자주)
    this.dustAcc += dust * (this.economy ? 30 : 70) * dt;
    while (this.dustAcc >= 1) {
      this.dustAcc -= 1;
      const i = this.nextDust;
      this.nextDust = (this.nextDust + 1) % MAX_DUST;
      const a = Math.random() * Math.PI * 2, r = 4 + Math.random() * 5;
      const k = i * 3;
      this.dPos[k] = this.leader.x + Math.cos(a) * r;
      this.dPos[k + 1] = 0.15 + Math.random() * 0.5;
      this.dPos[k + 2] = this.leader.z + Math.sin(a) * r;
      const sp = 5 + Math.random() * 5;
      // 안쪽으로, 조금 소용돌이치며
      this.dVel[k] = -Math.cos(a) * sp - Math.sin(a) * sp * 0.35;
      this.dVel[k + 1] = 0.4 + Math.random();
      this.dVel[k + 2] = -Math.sin(a) * sp + Math.cos(a) * sp * 0.35;
      this.dLife[i] = this.dMax[i] = r / sp;
      this.dust[i].visible = true;
    }
    for (let i = 0; i < MAX_DUST; i++) {
      if (this.dLife[i] <= 0) continue;
      this.dLife[i] -= dt;
      const s = this.dust[i];
      if (this.dLife[i] <= 0) { s.visible = false; continue; }
      const k = i * 3;
      this.dPos[k] += this.dVel[k] * dt;
      this.dPos[k + 1] += this.dVel[k + 1] * dt;
      this.dPos[k + 2] += this.dVel[k + 2] * dt;
      s.position.set(this.dPos[k], this.dPos[k + 1], this.dPos[k + 2]);
      const u = this.dLife[i] / this.dMax[i];        // 1 → 0(가까워짐)
      s.scale.setScalar(0.25 + u * 0.7);
      this.dustMat[i].opacity = Math.min(1, (1 - u) * 3) * 0.75 * Math.min(1, u * 4);
    }
  }

  private updateBolts(dt: number, lightning: number): void {
    for (const b of this.bolts) {
      if (b.life > 0) {
        b.life -= dt;
        b.mat.opacity = b.life > 0 ? (0.6 + Math.random() * 0.4) : 0;
        if (b.life <= 0) b.mesh.visible = false;
        continue;
      }
      if (lightning <= 0 || Math.random() > lightning * dt * 5) continue;
      this.strikeBolt(b);
      this.strike = Math.max(this.strike, lightning);
    }
  }

  /**
   * 들쭉날쭉한 번개: 지금 카메라 앞 일정 거리에서 화면 위 바깥부터 아래 가장자리 쪽으로 내리친다.
   * 차지 확대로 화각이 아주 좁아도 화면에 들어오도록 화면 크기에 맞춘다(가운데 조준 자리는 피한다).
   */
  private strikeBolt(b: Bolt): void {
    const a = b.pos.array as Float32Array;
    const cam = this.stage.camera;
    cam.getWorldDirection(this.dir);
    this.camRight.crossVectors(this.dir, cam.up).normalize();
    this.camUp.crossVectors(this.camRight, this.dir).normalize();
    const D = 30;
    const halfH = D * Math.tan((cam.fov * Math.PI) / 360), halfW = halfH * cam.aspect;
    const side = Math.random() < 0.5 ? -1 : 1;
    const x0 = side * (0.3 + Math.random() * 0.6) * halfW, x1 = side * (0.35 + Math.random() * 0.6) * halfW;
    const y0 = halfH * 1.15, y1 = -halfH * (0.2 + Math.random() * 0.8);
    const cx = this.eye.x + this.dir.x * D, cy = this.eye.y + this.dir.y * D, cz = this.eye.z + this.dir.z * D;
    const jig = halfH * 0.25, wid = halfH * 0.014;
    for (let i = 0; i < BOLT_POINTS; i++) {
      const k = i / (BOLT_POINTS - 1);
      const j = (1 - k) * k * 4 * jig * (Math.random() - 0.5);
      const sx = x0 + (x1 - x0) * k + j, sy = y0 + (y1 - y0) * k;
      const x = cx + this.camRight.x * sx + this.camUp.x * sy;
      const y = cy + this.camRight.y * sx + this.camUp.y * sy;
      const z = cz + this.camRight.z * sx + this.camUp.z * sy;
      const w = wid * (1 - k * 0.6);
      const o = i * 12;
      a[o] = x - w; a[o + 1] = y; a[o + 2] = z;
      a[o + 3] = x + w; a[o + 4] = y; a[o + 5] = z;
      a[o + 6] = x; a[o + 7] = y; a[o + 8] = z - w;
      a[o + 9] = x; a[o + 10] = y; a[o + 11] = z + w;
    }
    b.pos.needsUpdate = true;
    b.life = BOLT_SECONDS;
    b.mesh.visible = true;
    b.mat.color.setRGB(0.9, 0.9, 1).lerp(this.colors.mage, 0.25);
  }
}
