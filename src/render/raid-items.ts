// 습격 물건(베개 대포·자명종·선풍기·소파·스프링클러)과 그 효과를 그린다. 물건마다 여러 개 놓일 수 있어 복사본 이름으로 모델을 둔다. 위에서 내려다보는 습격 카메라에서도 보이게 크게 만든다.
import * as THREE from 'three';
import { instanceKey, itemOf } from '../sim/instances';
import type { SimEvent } from '../sim/types';
import { merge, part } from './models';
import type { Stage } from './scene';
import { RaidItemFx } from './raid-item-fx';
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

interface Flight { x: number; y: number; tx: number; ty: number; facing: number; start: number; duration: number; }
interface Blast { x: number; y: number; alarm: boolean; t: number; radius: number; }
/** 놓인 물건 하나. body는 반동·흔들림을 주는 몸통, blades는 선풍기 날개, arm은 스프링클러의 도는 팔 */
interface Model { root: THREE.Group; body: THREE.Object3D; blades?: THREE.Mesh; arm?: THREE.Object3D; disc?: THREE.Mesh; length?: number; radius?: number; half?: number; }
/** 물건을 놓는 모양: 자리, 바라보는 방위, 소파면 가로놓인 모양, 스프링클러면 젖는 둘레(m) */
export interface ItemPose {
  x: number; y: number; facing: number;
  span?: { x: number; y: number; along: number; length: number };
  radius?: number; half?: number;
}

export class RaidItemsView {
  private readonly root = new THREE.Group();
  private readonly material = toonMaterial(0xffffff, { vertexColors: true });
  private readonly models = new Map<string, Model>();
  private fx?: RaidItemFx;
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
    this.fx ??= new RaidItemFx(this.root);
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
    m.radius = pose.radius;
    m.half = pose.half;
    if (m.disc && pose.radius) m.disc.scale.setScalar(pose.radius);
    this.root.visible = true;
  }

  /** keep에 없는 물건을 모두 치운다. */
  keep(keys: readonly string[]): void {
    for (const [k, m] of this.models) if (!keys.includes(k)) m.root.visible = false;
  }

  onEvent(e: SimEvent, time: number): void {
    if (e.type !== 'item') return;
    const key = instanceKey(e.item, e.n ?? 0);
    if (e.act === 'shot' && e.tx !== undefined && e.ty !== undefined) {
      const facing = Math.atan2(e.tx - e.x, e.ty - e.y);
      const m = this.models.get(key);
      if (m) {
        m.root.rotation.y = -facing;
        m.body.position.z = .36;
      }
      const offset = Math.min(2.7, Math.hypot(e.tx-e.x, e.ty-e.y) * .5);
      this.flights.push({
        x: e.x + Math.sin(facing)*offset, y: e.y + Math.cos(facing)*offset,
        tx: e.tx, ty: e.ty, facing, start: time, duration: e.t ?? 1,
      });
    }
    if (e.act === 'ring') this.ringing.add(key);
    if (e.act === 'blast') {
      const alarm = e.item === 'clock';
      this.blasts.push({ x:e.x, y:e.y, alarm, t:0, radius:e.radius ?? 3 });
      if (alarm) this.ringing.delete(key);
      else {
        // 같은 표적을 여러 대가 노려도 이번에 도착한 한 발만 치운다.
        const i = this.flights.findIndex(f => f.tx === e.x && f.ty === e.y);
        if (i >= 0) this.flights.splice(i, 1);
      }
    }
  }

  /** 바람은 실제 감속 부채꼴 안에서, 물방울은 회전하는 양쪽 노즐에서 뻗는다. */
  private streams(fx: RaidItemFx, m: Model, x: number, y: number) {
    if (!m.radius) return;
    if (m.blades && m.half) {
      for (let i=0; i<6; i++) {
        const k = (this.spin * .88 + i * .386) % 1;
        const a = -m.root.rotation.y + ((i%3)-1) * m.half * .69;
        const r = 3 + (m.radius-6)*k;
        fx.put('wind', x+r*Math.sin(a), y+r*Math.cos(a), 1.6, 4, 6, a, .85*Math.sin(k*Math.PI));
      }
    }
    if (m.arm) {
      for (let i=0; i<14; i++) {
        const k = (this.spin * 1.65 + (i%7)/7) % 1;
        const a = -m.root.rotation.y - (this.spin - k/1.65) * 5 + (i<7 ? .5 : -.5) * Math.PI;
        const r = 1.45 + (m.radius-1.45)*k;
        const px = x+r*Math.sin(a), py = y+r*Math.cos(a);
        fx.put('water', px, py, 1 + (1-k)*2.55 + 7*k*(1-k), 1.95, 2.85, a, .9);
        if (k>.83) fx.put('ripple', px, py, 1.1, 4, 4, a, (1-k)*4);
      }
    }
  }

  update(dt: number, on: boolean, time: number): void {
    const fx = this.fx;
    if (!this.root.visible || !fx) return;
    if (on) this.spin += dt;
    for (const [key, m] of this.models) {
      if (!m.root.visible) continue;
      const item = itemOf(key);
      const x = m.root.position.x, y = -m.root.position.z;
      if (m.blades) m.blades.rotation.z = this.spin * 18;
      if (m.arm) m.arm.rotation.y = this.spin * 5;
      if (on) this.streams(fx, m, x, y);
      if (item === 'pillow') m.body.position.z = Math.max(0, m.body.position.z - dt * 1.8);
      if (item === 'clock') {
        const ring = this.ringing.has(key);
        m.body.rotation.z = ring ? Math.sin(this.spin * 60) * .18 : 0;
        m.body.position.y = ring ? Math.abs(Math.sin(this.spin * 30)) * .15 : 0;
        if (ring) {
          const pulse = .5 + .5*Math.sin(this.spin * 24), size = 10+2*pulse;
          const diameter = (m.radius ?? 0)*2.32;
          fx.put('shock',x,y,1.45,diameter,diameter,this.spin,.4+.45*pulse);
          fx.put('sound',x,y,5,size,size,-m.root.rotation.y);
        }
      }
    }
    // 비행은 전투 시계에 맞추고 짧은 충격 효과는 배속에서도 보이게 실제 시간으로 그린다.
    for (const f of this.flights) {
      const age = Math.max(0,time-f.start);
      const k = Math.min(1,age/Math.max(.001,f.duration));
      const x = f.x+(f.tx-f.x)*k, y = f.y+(f.ty-f.y)*k;
      const h = 1.55 + (1-k)*3 + 4*k*(1-k)*Math.min(ARC, f.duration*9);
      if (age<.17) fx.put('puff',f.x,f.y,5,7,7,f.facing,1-age/.17);
      const length = Math.min(10, Math.hypot(x-f.x,y-f.y));
      fx.put('trail',x-.5*length*Math.sin(f.facing),y-.5*length*Math.cos(f.facing),h,3.8,length,f.facing,.85);
      fx.put('pillow',x,y,h+.05,4.6,4.6,f.facing + age*5);
    }
    for (let i=this.blasts.length-1; i>=0; i--) {
      const b = this.blasts[i], k = b.t / BLAST_SECONDS;
      const width = b.radius * 2.32 * (1-.8*(1-Math.min(1,k*1.8))**3);
      const star = (b.alarm ? 15 : 8.5) * (1-.6*k);
      fx.put(b.alarm?'shock':'ripple', b.x,b.y,1.8,width,width,k,1-k*k);
      fx.put(b.alarm?'alarm':'puff',b.x,b.y,b.alarm?5.5:2.1,star,star,-k,1-k*k);
      for (let j=0; j<7; j++) {
        const a = j*2*Math.PI/7, r = b.radius*(.28+.8*Math.sqrt(k));
        fx.put(b.alarm?'sound':'trail', b.x+r*Math.sin(a),b.y+r*Math.cos(a),2.6+8*k*(1-k),2.2,4,a,1-k);
      }
      b.t += dt;
      if (b.t >= BLAST_SECONDS) this.blasts.splice(i,1);
    }
    fx.flush();
  }

  stop(): void {
    this.flights = [];
    this.blasts = [];
    this.ringing.clear();
    this.spin = 0;
    this.fx?.flush();
    for (const m of this.models.values()) {
      m.root.visible = false;
      m.body.position.set(0,0,0);
      m.body.rotation.z = 0;
    }
    this.root.visible = false;
  }
}
