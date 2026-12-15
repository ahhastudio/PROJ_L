// 습격 물건(베개 대포·자명종·선풍기)과 그 효과를 그린다. 위에서 내려다보는 습격 카메라에서도 보이게 크게 만든다.
import * as THREE from 'three';
import type { ItemId, SimEvent } from '../sim/types';
import { merge, part } from './models';
import type { Stage } from './scene';
import { toonMaterial } from './toon';

const SCALE = 3.2;
/** 위에서 내려다보는 카메라에 얼굴이 보이게 뒤로 젖힌다(라디안) */
const LEAN = 0.9;
/** 베개가 그리는 포물선의 꼭대기 높이(m) */
const ARC = 10;
const BLAST_SECONDS = 0.5;

function cannon(): THREE.BufferGeometry {
  return merge([
    part(new THREE.BoxGeometry(1.4, 0.35, 1.2), 0x8a5a36, { y: 0.18 }),
    part(new THREE.CylinderGeometry(0.16, 0.16, 0.5, 8), 0x5d3a22, { x: -0.55, y: 0.3, rz: Math.PI / 2 }),
    part(new THREE.CylinderGeometry(0.16, 0.16, 0.5, 8), 0x5d3a22, { x: 0.55, y: 0.3, rz: Math.PI / 2 }),
    part(new THREE.CylinderGeometry(0.34, 0.42, 1.5, 12), 0x5f7fb0, { y: 0.75, z: -0.3, rx: -0.9 }),
    part(new THREE.SphereGeometry(0.45, 10, 8), 0xf8f4ea, { y: 1.35, z: -0.85, sx: 1.25, sy: 0.6 }),
  ]);
}

function clock(): THREE.BufferGeometry {
  return merge([
    part(new THREE.CylinderGeometry(0.75, 0.75, 0.38, 16), 0xd8413a, { y: 0.9, rx: Math.PI / 2 }),
    part(new THREE.CylinderGeometry(0.6, 0.6, 0.06, 16), 0xfff7e0, { y: 0.9, z: 0.21, rx: Math.PI / 2 }),
    part(new THREE.BoxGeometry(0.06, 0.45, 0.04), 0x2a2a2a, { y: 1.05, z: 0.25 }),
    part(new THREE.BoxGeometry(0.32, 0.06, 0.04), 0x2a2a2a, { x: 0.13, y: 0.9, z: 0.25 }),
    part(new THREE.SphereGeometry(0.3, 10, 8), 0xf2c14e, { x: -0.45, y: 1.65, sy: 0.7 }),
    part(new THREE.SphereGeometry(0.3, 10, 8), 0xf2c14e, { x: 0.45, y: 1.65, sy: 0.7 }),
    part(new THREE.CylinderGeometry(0.06, 0.06, 0.4, 6), 0x3a3a3a, { x: -0.45, y: 0.2, rz: 0.3 }),
    part(new THREE.CylinderGeometry(0.06, 0.06, 0.4, 6), 0x3a3a3a, { x: 0.45, y: 0.2, rz: -0.3 }),
  ]);
}

function fanBody(): THREE.BufferGeometry {
  return merge([
    part(new THREE.CylinderGeometry(0.6, 0.7, 0.2, 14), 0xe9e4d8, { y: 0.1 }),
    part(new THREE.CylinderGeometry(0.08, 0.08, 1.3, 8), 0xd4cfc2, { y: 0.8 }),
  ]);
}

function fanHead(): THREE.BufferGeometry {
  return merge([
    part(new THREE.TorusGeometry(0.8, 0.06, 6, 20), 0x2f7f99),
    part(new THREE.CircleGeometry(0.8, 20), 0xdff3f8, { z: 0.08 }),
    part(new THREE.SphereGeometry(0.2, 8, 6), 0x2f7f99, { z: -0.05 }),
  ]);
}

function fanBlades(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    blades.push(part(new THREE.BoxGeometry(0.28, 0.7, 0.04), 0xbfe6f0, { x: Math.sin(a) * 0.38, y: Math.cos(a) * 0.38, rz: -a }));
  }
  return merge(blades);
}

interface Flight { mesh: THREE.Mesh; x: number; y: number; tx: number; ty: number; t: number; T: number; }
interface Blast { mesh: THREE.Mesh; t: number; radius: number; }

export class RaidItemsView {
  private readonly root = new THREE.Group();
  private readonly material = toonMaterial(0xffffff, { vertexColors: true });
  private readonly models = new Map<ItemId, THREE.Group>();
  private readonly blades: THREE.Mesh;
  private readonly pillow = new THREE.SphereGeometry(1.1, 10, 8).scale(1.3, 0.6, 1);
  private readonly pillowMat = toonMaterial(0xf8f4ea);
  private readonly ringGeo = new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2);
  private flights: Flight[] = [];
  private blasts: Blast[] = [];
  private ringing = 0;
  private spin = 0;

  constructor(stage: Stage) {
    const make = (id: ItemId, geo: THREE.BufferGeometry) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(geo, this.material));
      g.scale.setScalar(SCALE);
      g.visible = false;
      this.models.set(id, g);
      this.root.add(g);
      return g;
    };
    make('pillow', cannon());
    make('clock', clock()).children[0].rotation.x = -LEAN;
    const fan = make('fan', fanBody());
    const head = new THREE.Mesh(fanHead(), this.material);
    head.position.y = 1.6;
    head.rotation.x = LEAN;
    this.blades = new THREE.Mesh(fanBlades(), this.material);
    this.blades.position.z = -0.08;
    head.add(this.blades);
    fan.children[0].add(head);
    this.root.visible = false;
    stage.origin.add(this.root);
  }

  /** 물건을 놓을 자리(세계 좌표)와 바라볼 방향(집에서 바깥, 라디안). 없는 물건은 null. */
  place(id: ItemId, at: { x: number; y: number } | null): void {
    const g = this.models.get(id);
    if (!g) return;
    g.visible = at !== null;
    if (!at) return;
    g.position.set(at.x, 0, -at.y);
    // 모델의 앞(-z)이 집 반대쪽을 본다
    g.rotation.y = -Math.atan2(at.x, at.y);
    this.root.visible = true;
  }

  onEvent(e: SimEvent): void {
    if (e.type !== 'item') return;
    if (e.act === 'shot' && e.tx !== undefined && e.ty !== undefined) {
      const mesh = new THREE.Mesh(this.pillow, this.pillowMat);
      this.root.add(mesh);
      this.flights.push({ mesh, x: e.x, y: e.y, tx: e.tx, ty: e.ty, t: 0, T: e.t ?? 1 });
      this.models.get('pillow')!.children[0].position.z = 0.25;      // 반동
    }
    if (e.act === 'ring') this.ringing = 1;
    if (e.act === 'blast') {
      const color = e.item === 'clock' ? 0xffb347 : 0xffffff;
      const mesh = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
      mesh.position.set(e.x, 0.3, -e.y);
      this.root.add(mesh);
      this.blasts.push({ mesh, t: 0, radius: e.radius ?? 3 });
      if (e.item === 'clock') this.ringing = 0;
    }
  }

  update(dt: number, fanOn: boolean): void {
    if (!this.root.visible) return;
    if (fanOn) this.blades.rotation.z = (this.spin += dt * 18);
    const body = this.models.get('pillow')!.children[0];
    body.position.z = Math.max(0, body.position.z - dt * 1.2);
    const clockBody = this.models.get('clock')!.children[0];
    clockBody.rotation.z = this.ringing > 0 ? Math.sin(performance.now() * 0.06) * 0.18 : 0;
    clockBody.position.y = this.ringing > 0 ? Math.abs(Math.sin(performance.now() * 0.03)) * 0.15 : 0;
    this.flights = this.flights.filter((f) => {
      f.t += dt;
      const k = Math.min(1, f.t / f.T);
      f.mesh.position.set(f.x + (f.tx - f.x) * k, 1.5 + Math.sin(k * Math.PI) * ARC, -(f.y + (f.ty - f.y) * k));
      f.mesh.rotation.set(k * 6, k * 4, 0);
      if (k < 1) return true;
      this.root.remove(f.mesh);
      return false;
    });
    this.blasts = this.blasts.filter((b) => {
      b.t += dt;
      const k = b.t / BLAST_SECONDS;
      b.mesh.scale.setScalar(b.radius * (0.3 + 0.7 * Math.min(1, k * 1.5)));
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - k);
      if (k < 1) return true;
      this.root.remove(b.mesh);
      (b.mesh.material as THREE.Material).dispose();
      return false;
    });
  }

  /** 습격이 끝났다: 물건과 효과를 모두 치운다. */
  stop(): void {
    for (const f of this.flights) this.root.remove(f.mesh);
    for (const b of this.blasts) { this.root.remove(b.mesh); (b.mesh.material as THREE.Material).dispose(); }
    this.flights = [];
    this.blasts = [];
    this.ringing = 0;
    for (const g of this.models.values()) g.visible = false;
    this.root.visible = false;
  }
}
