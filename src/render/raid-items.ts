// 습격 물건(베개 대포·자명종·선풍기·소파·스프링클러)과 그 효과를 그린다. 물건마다 여러 개 놓일 수 있어 복사본 이름으로 모델을 둔다. 위에서 내려다보는 습격 카메라에서도 보이게 크게 만든다.
import * as THREE from 'three';
import { instanceKey, itemOf } from '../sim/instances';
import type { SimEvent } from '../sim/types';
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

/** 소파: 길이 length(m)로 가로누운 모양. 앞(-z)이 바라보는 쪽, 등받이는 뒤(+z). 미터 단위로 만든다. */
function sofa(length: number): THREE.BufferGeometry {
  const arm = 0.7, seat = Math.max(0.6, length - arm * 2);
  return merge([
    part(new THREE.BoxGeometry(seat, 0.9, 1.5), 0xf0a57e, { y: 0.45, z: -0.05 }),
    part(new THREE.BoxGeometry(length, 1.9, 0.55), 0xc96f4a, { y: 0.95, z: 0.72 }),
    part(new THREE.BoxGeometry(arm, 1.35, 1.7), 0xde8a62, { x: -(length - arm) / 2, y: 0.68 }),
    part(new THREE.BoxGeometry(arm, 1.35, 1.7), 0xde8a62, { x: (length - arm) / 2, y: 0.68 }),
    part(new THREE.BoxGeometry(seat * 0.46, 0.22, 1.2), 0xf8c9a8, { x: -seat * 0.25, y: 1.0, z: -0.1 }),
    part(new THREE.BoxGeometry(seat * 0.46, 0.22, 1.2), 0xf8c9a8, { x: seat * 0.25, y: 1.0, z: -0.1 }),
  ]);
}

function sprinkler(): THREE.BufferGeometry {
  return merge([
    part(new THREE.CylinderGeometry(0.55, 0.65, 0.16, 12), 0x6b5a45, { y: 0.08 }),
    part(new THREE.CylinderGeometry(0.09, 0.09, 0.9, 8), 0x8a8578, { y: 0.55 }),
    part(new THREE.SphereGeometry(0.26, 10, 8), 0x3f9fd0, { y: 1.05 }),
    part(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), 0x3f9fd0, { y: 1.12, rz: Math.PI / 2 }),
    part(new THREE.SphereGeometry(0.1, 6, 5), 0xdff3f8, { x: -0.48, y: 1.12 }),
    part(new THREE.SphereGeometry(0.1, 6, 5), 0xdff3f8, { x: 0.48, y: 1.12 }),
  ]);
}

interface Flight { mesh: THREE.Mesh; x: number; y: number; tx: number; ty: number; t: number; T: number; }
interface Blast { mesh: THREE.Mesh; t: number; radius: number; }
/** 놓인 물건 하나. body는 반동·흔들림을 주는 몸통, blades는 선풍기 날개, arm은 스프링클러의 도는 팔 */
interface Model { root: THREE.Group; body: THREE.Object3D; blades?: THREE.Mesh; arm?: THREE.Object3D; disc?: THREE.Mesh; length?: number; }
/** 물건을 놓는 모양: 자리, 바라보는 방위, 소파면 가로놓인 모양, 스프링클러면 젖는 둘레(m) */
export interface ItemPose {
  x: number; y: number; facing: number;
  span?: { x: number; y: number; along: number; length: number };
  radius?: number;
}

export class RaidItemsView {
  private readonly root = new THREE.Group();
  private readonly material = toonMaterial(0xffffff, { vertexColors: true });
  private readonly models = new Map<string, Model>();
  private readonly pillow = new THREE.SphereGeometry(1.1, 10, 8).scale(1.3, 0.6, 1);
  private readonly pillowMat = toonMaterial(0xf8f4ea);
  private readonly ringGeo = new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2);
  private readonly discGeo = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
  private readonly wetMat = new THREE.MeshBasicMaterial({ color: 0x5fc4ee, transparent: true, opacity: 0.16, depthWrite: false });
  private readonly geo = { cannon: cannon(), clock: clock(), fanBody: fanBody(), fanHead: fanHead(), fanBlades: fanBlades(), sprinkler: sprinkler() };
  private readonly sofas = new Map<number, THREE.BufferGeometry>();
  private flights: Flight[] = [];
  private blasts: Blast[] = [];
  private readonly ringing = new Set<string>();
  private spin = 0;

  constructor(stage: Stage) {
    this.root.visible = false;
    stage.origin.add(this.root);
  }

  private make(key: string): Model | null {
    const item = itemOf(key);
    if (!item) return null;
    const root = new THREE.Group();
    let m: Model;
    if (item === 'sofa') {
      const body = new THREE.Mesh(this.sofaGeo(2), this.material);
      root.add(body);
      m = { root, body, length: 2 };
    } else {
      const body = new THREE.Mesh(item === 'pillow' ? this.geo.cannon : item === 'clock' ? this.geo.clock : item === 'fan' ? this.geo.fanBody : this.geo.sprinkler, this.material);
      const scaled = new THREE.Group();
      scaled.add(body);
      scaled.scale.setScalar(SCALE);
      root.add(scaled);
      m = { root, body };
      if (item === 'clock') body.rotation.x = -LEAN;
      if (item === 'fan') {
        const head = new THREE.Mesh(this.geo.fanHead, this.material);
        head.position.y = 1.6;
        head.rotation.x = LEAN;
        m.blades = new THREE.Mesh(this.geo.fanBlades, this.material);
        m.blades.position.z = -0.08;
        head.add(m.blades);
        body.add(head);
      }
      if (item === 'sprinkler') {
        m.arm = body;
        m.disc = new THREE.Mesh(this.discGeo, this.wetMat);
        m.disc.position.y = 0.14;
        m.disc.renderOrder = 3;
        root.add(m.disc);
      }
    }
    this.models.set(key, m);
    this.root.add(root);
    return m;
  }

  private sofaGeo(length: number): THREE.BufferGeometry {
    let g = this.sofas.get(length);
    if (!g) this.sofas.set(length, g = sofa(length));
    return g;
  }

  /** 물건 복사본을 놓는다(세계 좌표). 없는 것은 null로 치운다. */
  place(key: string, pose: ItemPose | null): void {
    const m = this.models.get(key) ?? (pose ? this.make(key) : null);
    if (!m) return;
    m.root.visible = pose !== null;
    if (!pose) return;
    if (pose.span && m.length !== undefined) {
      // 소파는 막는 칸 위에 가로눕고, 앉는 쪽이 바라보는 쪽을 향한다
      if (m.length !== pose.span.length) { (m.body as THREE.Mesh).geometry = this.sofaGeo(pose.span.length); m.length = pose.span.length; }
      m.root.position.set(pose.span.x, 0, -pose.span.y);
      const across = pose.span.along - Math.PI / 2;
      m.root.rotation.y = -(Math.cos(pose.facing - across) >= 0 ? across : across + Math.PI);
    } else {
      m.root.position.set(pose.x, 0, -pose.y);
      // 모델의 앞(-z)이 바라보는 쪽을 본다
      m.root.rotation.y = -pose.facing;
    }
    if (m.disc && pose.radius) m.disc.scale.setScalar(pose.radius);
    this.root.visible = true;
  }

  /** keep에 없는 물건을 모두 치운다. */
  keep(keys: readonly string[]): void {
    for (const [k, m] of this.models) if (!keys.includes(k)) m.root.visible = false;
  }

  onEvent(e: SimEvent): void {
    if (e.type !== 'item') return;
    const key = instanceKey(e.item, e.n ?? 0);
    if (e.act === 'shot' && e.tx !== undefined && e.ty !== undefined) {
      const mesh = new THREE.Mesh(this.pillow, this.pillowMat);
      this.root.add(mesh);
      this.flights.push({ mesh, x: e.x, y: e.y, tx: e.tx, ty: e.ty, t: 0, T: e.t ?? 1 });
      const m = this.models.get(key);
      if (m) m.body.position.z = 0.25;      // 반동
    }
    if (e.act === 'ring') this.ringing.add(key);
    if (e.act === 'blast') {
      const color = e.item === 'clock' ? 0xffb347 : 0xffffff;
      const mesh = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
      mesh.position.set(e.x, 0.3, -e.y);
      this.root.add(mesh);
      this.blasts.push({ mesh, t: 0, radius: e.radius ?? 3 });
      if (e.item === 'clock') this.ringing.delete(key);
    }
  }

  /** on: 싸우는 중(선풍기와 스프링클러가 돈다) */
  update(dt: number, on: boolean): void {
    if (!this.root.visible) return;
    if (on) this.spin += dt;
    const now = performance.now();
    for (const [key, m] of this.models) {
      if (!m.root.visible) continue;
      const item = itemOf(key);
      if (m.blades) m.blades.rotation.z = this.spin * 18;
      if (m.arm) m.arm.rotation.y = this.spin * 5;
      if (item === 'pillow') m.body.position.z = Math.max(0, m.body.position.z - dt * 1.2);
      if (item === 'clock') {
        const ring = this.ringing.has(key);
        m.body.rotation.z = ring ? Math.sin(now * 0.06) * 0.18 : 0;
        m.body.position.y = ring ? Math.abs(Math.sin(now * 0.03)) * 0.15 : 0;
      }
    }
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
    this.ringing.clear();
    for (const m of this.models.values()) m.root.visible = false;
    this.root.visible = false;
  }
}
