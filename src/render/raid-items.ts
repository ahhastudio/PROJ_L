// 습격 물건(베개 대포·자명종·선풍기·소파·스프링클러)과 그 효과를 그린다. 물건마다 여러 개 놓일 수 있어 복사본 이름으로 모델을 둔다.
import * as THREE from 'three';
import { copyOf, instanceKey, itemOf } from '../sim/instances';
import type { ItemId, SimEvent } from '../sim/types';
import { CELL } from '../sim/flood';
import type { RaidSim } from '../sim/raid';
import * as gear from './raid-gear';
import type { Stage } from './scene';
import { RaidItemFx } from './raid-item-fx';
import { toonMaterial } from './toon';

// 모형과 장전탄, 비행탄은 같은 비율을 사용한다. 폭발·감속 범위는 판정에서 읽는다.
const SIZE = { pillow: .65, clock: .60, fan: .65, sprinkler: .60, sofa: 1 };
function modelScale(item: Exclude<ItemId, 'sofa'>): number {
  return (item === 'fan' ? 2.85 : 3.2) * SIZE[item];
}
const CANNON_SCALE = modelScale('pillow');
const SPRINKLER_SCALE = modelScale('sprinkler');
const FAN_HEIGHT = 1.46;
/** 위에서 내려다보는 카메라에 얼굴이 보이게 뒤로 젖힌다(라디안) */
const CLOCK_LEAN = 1.04, FAN_LEAN = 1.26;
const SPRAY_SPEED = 2.3, DROP_SECONDS = .53;
const TAU = 2 * Math.PI;
type GearState = Pick<RaidSim, 'raidersAt' | 'itemTimer'>;
/** 베개 곡사포가 그리는 포물선의 꼭대기 높이(m): 오래 날수록 높이, 이 높이까지 */
const ARC = 30;
/** 게틀링 탄 궤적이 보이는 시간(실제 초) */
const TRACER_SECONDS = .135;
const BLAST_SECONDS = .57;

interface Flight { x: number; y: number; tx: number; ty: number; facing: number; start: number; duration: number; }
interface Blast { x: number; y: number; alarm: boolean; copy: number; t: number; radius: number; }
interface Tracer { miss?: boolean; x: number; y: number; tx: number; ty: number; t: number; }
interface Model {
  item: ItemId;
  copy: number;
  root: THREE.Group;
  body: THREE.Object3D;
  barrel?: THREE.Mesh;
  head?: THREE.Mesh;
  hammer?: THREE.Mesh;
  aim?: number;
  sinceShot: number;
  load?: THREE.Mesh;
  blades?: THREE.Mesh;
  disc?: THREE.Mesh;
  radius?: number;
  half?: number;
  sofa?: { length: number; elapsed: number; dx: number; dy: number; facing: number };
}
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
  private readonly wetMat = new THREE.MeshBasicMaterial({ color: 0x5fc4ee, transparent: true, opacity: 0.1, depthWrite: false });
  private buildGear() {
    return {
      carriage: gear.carriage(), barrel: gear.barrel(), hammer: gear.hammer(), pillow: gear.pillow(), clock: gear.clock(), fanBody: gear.fanBody(),
      fanHead: gear.fanHead(), fanBlades: gear.fanBlades(), sprinkler: gear.sprinkler(), sprinklerBase: gear.sprinklerBase(),
    };
  }
  private geo?: ReturnType<RaidItemsView['buildGear']>;
  private readonly sofas = new Map<number, THREE.BufferGeometry>();
  private flights: Flight[] = [];
  private readonly airborne: THREE.Mesh[] = [];
  private blasts: Blast[] = [];
  private tracers: Tracer[] = [];
  private spin = 0;
  private sprayAt = 0;

  /** 마당에서는 작게 선다 */
  size = 1;
  constructor(private readonly stage: Pick<Stage, 'origin'> & Partial<Pick<Stage, 'camera'>>) {
    this.root.visible = false;
    stage.origin.add(this.root);
  }

  private make(key: string, length: number): Model | null {
    const item = itemOf(key);
    if (!item) return null;
    const root = new THREE.Group();
    const copy = copyOf(key);
    let m: Model;
    if (item === 'sofa') {
      const body = new THREE.Mesh(this.sofaGeo(length), this.material);
      root.add(body);
      m = { item, copy, root, sinceShot: Infinity, body, sofa: { length, elapsed: 1, dx: 0, dy: 0, facing: 0 } };
    } else {
      const geo = this.geo ??= this.buildGear();
      const body = new THREE.Mesh(item === 'pillow' ? geo.carriage : item === 'clock' ? geo.clock : item === 'fan' ? geo.fanBody : geo.sprinkler, this.material);
      const scaled = new THREE.Group();
      scaled.add(body);
      scaled.scale.setScalar(modelScale(item));
      root.add(scaled);
      m = { item, copy, root, sinceShot: Infinity, body };
      if (item === 'pillow') {
        m.barrel = new THREE.Mesh(geo.barrel, this.material);
        body.add(m.barrel);
        m.load = new THREE.Mesh(geo.pillow, this.material);
        m.load.position.set(0, gear.MUZZLE.height, -gear.MUZZLE.offset);
        m.barrel.add(m.load);
      }
      if (item === 'clock') {
        m.hammer = new THREE.Mesh(geo.hammer, this.material);
        m.hammer.position.y = 1.8;
        body.add(m.hammer);
      }
      if (item === 'fan') {
        const head = new THREE.Mesh(geo.fanHead, this.material);
        m.head = head;
        head.rotation.order = 'YXZ';
        head.position.y = FAN_HEIGHT;
        m.blades = new THREE.Mesh(geo.fanBlades, this.material);
        m.blades.position.z = -.09;
        head.add(m.blades);
        body.add(head);
      }
      if (item === 'sprinkler') {
        scaled.add(new THREE.Mesh(geo.sprinklerBase, this.material));
        m.disc = new THREE.Mesh(this.discGeo, this.wetMat);
        m.disc.position.y = 0.14;
        m.disc.renderOrder = 3;
        root.add(m.disc);
      }
    }
    root.traverse(part => {
      if (part instanceof THREE.Mesh && part !== m.disc) part.castShadow = part.receiveShadow = true;
    });
    this.fx ??= new RaidItemFx(this.root);
    this.models.set(key, m);
    this.root.add(root);
    return m;
  }

  private sofaGeo(length: number): THREE.BufferGeometry {
    let g = this.sofas.get(length);
    if (!g) this.sofas.set(length, g = gear.sofa(length));
    return g;
  }

  /** 물건 복사본을 놓는다(세계 좌표). 없는 것은 null로 치운다. */
  place(key: string, pose: ItemPose | null): void {
    const m = this.models.get(key) ?? (pose ? this.make(key, pose.span?.length ?? CELL * 3) : null);
    if (!m) return;
    m.root.visible = pose !== null;
    if (!pose) {
      m.aim = undefined;
      m.sinceShot = Infinity;
      return;
    }
    m.root.scale.setScalar(this.size);
    if (pose.span && m.sofa) {
      // 소파는 막는 칸 위에 가로눕고, 앉는 쪽이 바라보는 쪽을 향한다
      if (m.sofa.length !== pose.span.length) { (m.body as THREE.Mesh).geometry = this.sofaGeo(pose.span.length); m.sofa.length = pose.span.length; }
      m.root.position.set(pose.span.x, 0, -pose.span.y);
      const across = pose.span.along - Math.PI / 2;
      m.root.rotation.y = -(Math.cos(pose.facing - across) >= 0 ? across : across + Math.PI);
    } else {
      m.root.position.set(pose.x, 0, -pose.y);
      // 모델의 앞(-z)이 바라보는 쪽을 본다
      m.root.rotation.y = -pose.facing;
    }
    // 탑뷰와 달리 마당에서는 서 있는 높이에서 옆면도 본다.
    if (m.hammer) m.body.rotation.x = this.size < 1 ? -.24 : -CLOCK_LEAN;
    if (m.head) m.head.rotation.x = this.size < 1 ? .18 : FAN_LEAN;
    m.radius = pose.radius;
    m.half = pose.half;
    if (m.disc && pose.radius) m.disc.scale.setScalar(pose.radius / this.size);
    this.root.visible = true;
  }

  /** keep에 없는 물건을 모두 치운다. */
  keep(keys: readonly string[]): void {
    for (const [k, m] of this.models) if (m.root.visible && !keys.includes(k)) this.place(k, null);
  }

  onEvent(e: SimEvent, time: number): void {
    if (e.type !== 'item') return;
    if (e.act === 'shot' && e.tx !== undefined && e.ty !== undefined) {
      const facing = Math.atan2(e.tx - e.x, e.ty - e.y);
      const key = instanceKey(e.item, e.n ?? 0);
      // 처음 설치한 프레임에는 배치보다 발사 이벤트가 먼저 올 수도 있다.
      if (!this.models.get(key)?.root.visible) this.place(key, { x: e.x, y: e.y, facing });
      const m = this.models.get(key)!;
      m.aim = facing;
      m.sinceShot = 0;
      if (e.item === 'fan') {
        if (this.tracers.length < 48) this.tracers.push({ miss: e.miss, x: e.x, y: e.y, tx: e.tx, ty: e.ty, t: 0 });
        return;
      }
      const offset = Math.min(gear.MUZZLE.offset * CANNON_SCALE * this.size, Math.hypot(e.tx-e.x, e.ty-e.y) * .5);
      this.flights.push({
        x: e.x + Math.sin(facing)*offset, y: e.y + Math.cos(facing)*offset,
        tx: e.tx, ty: e.ty, facing, start: time, duration: e.t ?? 1,
      });
    }
    if (e.act === 'blast') {
      const alarm = e.item === 'clock';
      this.blasts.push({ x:e.x, y:e.y, alarm, copy:e.n ?? 0, t:0, radius:e.radius ?? 3 });
      if (!alarm) {
        // 같은 표적을 여러 대가 노려도 이번에 도착한 한 발만 치운다.
        const i = this.flights.findIndex(f => f.tx === e.x && f.ty === e.y);
        if (i >= 0) this.flights.splice(i, 1);
      }
    }
  }

  private get eye() { return this.size < 1 ? this.stage.camera?.quaternion : undefined; }

  /** 물방울은 출발한 순간의 노즐 방향을 유지한다. 착수 후에는 그 자리에서 물결만 커진다. */
  private spray(fx: RaidItemFx, m: Model, x: number, y: number, phase: number) {
    if (!m.radius) return;
    const scale = SPRINKLER_SCALE * this.size;
    const start = gear.NOZZLE_RADIUS * scale, height = gear.NOZZLE_HEIGHT * scale;
    for (let i = 0; i < gear.NOZZLES; i++) {
      const a = Math.PI/2 - gear.NOZZLE_ANGLE - i*TAU/gear.NOZZLES - m.root.rotation.y - m.body.rotation.y;
      const jet = start + .98*this.size;
      fx.put('jet', x+Math.sin(a)*jet, y+Math.cos(a)*jet, height+.4*this.size, 1.24*this.size, 2.4*this.size, a, 1, .8*this.size);
      for (let j = 0; j < 4; j++) {
        const k = ((phase / DROP_SECONDS + j*.325 + (i%2)*.16) % 1.3);
        const angle = a + SPRAY_SPEED*k*DROP_SECONDS;
        const r = start + (m.radius-start)*Math.min(1,k);
        const px = x+r*Math.sin(angle), py = y+r*Math.cos(angle);
        if (k < 1) {
          const w = this.size*(1.05-.36*k);
          fx.put('water', px, py, .08*k+height*(1-k)+6*k*(1-k), w, w*1.45, angle, .9, 0, this.eye);
        } else {
          const t = (k-1)/.3;
          fx.put('splash',px,py,.32,(2+2*t)*this.size,1.6*this.size,0,1-t,0,this.eye);
          fx.put('ripple',px,py,.08,1+2*t,1+2*t,angle,.74*(1-t));
        }
      }
    }
  }

  /** 자명종이 터지는 순간. 바닥의 파동만 판정 범위까지 보내고 불꽃은 발화점 가까이에 둔다. */
  private clockBlast(fx: RaidItemFx, b: Blast, k: number, reach: number): void {
    const { x, y, radius } = b;
    const wave = radius * 2.5 * reach;
    const fire = Math.min(1, radius / 5);
    const eye = this.eye;
    if (k > 0) {
      fx.put('shock', x, y, .11, wave, wave, k, .78*(1-k*k));
      fx.put('blastRing', x, y, .14, wave*.86, wave*.86, -.2*k, (1-k)**2);
    }
    // 압력에 밀린 불덩이가 먼저 벌어지고, 그을음은 속도가 줄며 위로 오른다.
    if (k > 0 && k < .91) {
      const rise = THREE.MathUtils.smoothstep(k, .18, .82);
      const smoke = THREE.MathUtils.smoothstep(k, .18, .43);
      const fade = 1 - THREE.MathUtils.smoothstep(k,.45,.91);
      for (let i = 0; i < 7; i++) {
        const a = i*TAU/7 + .32;
        const r = fire * reach * (1.18 + (i%3)*.51);
        const h = .55 + (i%2 ? .95 : .42)*reach + (1+i%3)*rise*.54;
        const span = fire * (.38+reach*1.76) * (.81+.23*Math.cos(4*a)) * (1-.48*rise);
        const px = x+Math.sin(a)*r, py = y+Math.cos(a)*r;
        const turn = .72*Math.sin(3*a)+k*Math.cos(a);
        if (smoke < 1) fx.put('firePuff',px,py,h,span,span,turn,1-smoke,0,eye);
        if (smoke > 0) fx.put('ashPuff',px,py,h,span,span,turn,.84*smoke*fade,0,eye);
      }
    }
    if (k < .31) {
      // 1m 앞쪽의 카메라 평면에 두어 옆에서 봐도 섬광 중심이 시계에 잘리지 않는다.
      const star = (2.35 + 2.65*reach)*fire;
      fx.put('alarm',x,y,1.25,star,star,-.3*k,1-(k/.31)**2,0,eye,1);
      fx.put('flash',x,y,1.32,star*1.55,star*1.55,0,(1-k/.31)**2,0,eye,1);
    }
    for (let i=0; i<9; i++) {
      const a = i*TAU/9 + .13;
      const r = (.65+Math.sqrt(k)*(2.2+i%3))*fire;
      const h = .88*(1-k) + (2.2+i%3)*4*k*(1-k);
      const w = (.22+.18*(i%3))*(1-k);
      fx.put('spark',x+Math.sin(a)*r,y+Math.cos(a)*r,h,w,w*1.6,a+k*2,1-k*k,0,eye);
    }
  }

  /** 양쪽과 끝 칸 중 무리가 가장 밀집한 부분에서만 솜이 튄다. */
  private cushions(fx: RaidItemFx, m: Model, sim: GearState, dt: number, x: number, y: number) {
    const seat = m.sofa!;
    seat.elapsed += dt;
    if (seat.elapsed >= .59) {
      const facing = -m.root.rotation.y, s = Math.sin(facing), c = Math.cos(facing);
      let best = 0;
      for (const sign of [-1,1]) {
        for (let along = (CELL-seat.length)/2; along <= seat.length/2; along += CELL) {
          const dx = along*c + CELL*sign*s, dy = -along*s + CELL*sign*c;
          const n = sim.raidersAt(x+dx,y+dy);
          if (n <= best) continue;
          best = n;
          seat.dx = dx; seat.dy = dy;
          seat.facing = facing + (sign < 0 ? Math.PI : 0);
        }
        const tip = (seat.length+CELL)*.5*sign;
        const n = sim.raidersAt(x+c*tip,y-s*tip);
        if (n > best) {
          best = n;
          seat.dx = c*tip; seat.dy = -s*tip;
          seat.facing = facing + sign*Math.PI/2;
        }
      }
      if (best) seat.elapsed = 0;
    }
    const k = Math.min(1,seat.elapsed/.36);
    const squash = Math.sin(k*TAU)*.17*(1-k);
    m.body.scale.set(1,1-squash,1-squash*.6);
    if (k >= 1) return;
    const px = x+seat.dx, py = y+seat.dy, a = seat.facing;
    fx.put('bump',px,py,3.5,5.5,4.9,a,1-k*k);
    for (const dir of [-1,1]) {
      const turn = a + dir*.9;
      fx.put('cotton',px+4*k*Math.sin(turn),py+4*k*Math.cos(turn),3+3*k,2.6,2.6,turn,Math.sin(k*Math.PI));
    }
  }

  update(dt: number, on: boolean, time: number, sim: GearState, spray?: (x: number, y: number) => void): void {
    const fx = this.fx;
    if (!this.root.visible || !fx) return;
    if (on) this.spin += dt;
    for (const m of this.models.values()) {
      if (!m.root.visible) continue;
      const x = m.root.position.x, y = -m.root.position.z;
      const n = m.copy, phase = this.spin+n*.21;
      // 바닥 접지와 물방울, 폭발은 같은 배치에 그린다.
      const size = SIZE[m.item] * this.size;
      const shadow = m.sofa ? m.sofa.length * 1.42 : 8.4 * size;
      fx.put('shadow', x, y, .06, shadow, m.sofa ? 5.8 : 6.4 * size, -m.root.rotation.y, .52);
      if (m.head || m.barrel) {
        // 설치 각도는 그대로 두고 발사 방향과의 최단 각만큼 돌린 후 제자리로 복귀한다.
        const head = m.head ?? m.body;
        const delta = (m.aim ?? -m.root.rotation.y) + m.root.rotation.y;
        const t = m.sinceShot;
        const home = THREE.MathUtils.smoothstep(t, m.head ? .18 : .44, m.head ? .49 : .94);
        head.rotation.y = on ? -Math.atan2(Math.sin(delta), Math.cos(delta)) * (1-home) : 0;
        if (!on || home === 1) m.aim = undefined;
        if (m.head) {
          m.head.position.z = .085 * Math.max(0, 1-t/.115) ** 2;
          if (this.size < 1) m.head.rotation.x = .18 * home;
        }
        if (m.barrel) {
          // 짧은 시간 포신만 뒤로 밀고, 천천히 복좌한다.
          const kick = t < .07 ? Math.sin(t/.07*Math.PI/2) : 1-THREE.MathUtils.smoothstep(t,.07,.34);
          m.barrel.position.set(0, -.135*kick, .26*kick);
        }
        m.sinceShot += dt;
      }
      if (m.blades) m.blades.rotation.z = this.spin * 31;
      if (m.disc) {
        m.body.rotation.y = phase * SPRAY_SPEED;
        if (on) {
          this.spray(fx, m, x, y, phase);
          const k = (phase*.96)%1, size = (m.radius ?? 0)*2.3;
          fx.put('wave', x,y,.09,size*k,size*k,phase*SPRAY_SPEED,.34*(1-k));
          if (this.spin >= this.sprayAt) {
            this.sprayAt = this.spin + 1.04;
            spray?.(x,y);
          }
        }
      }
      if (m.sofa && on) this.cushions(fx, m, sim, dt, x, y);
      if (m.load) {
        const timer = sim.itemTimer('pillow',n);
        const load = on ? Math.max(0, Math.min(1, 2.35-3*timer.left/timer.total)) : 1;
        m.load.visible = load > 0;
        m.load.scale.setScalar(load * (1 + .24*Math.sin(load*Math.PI)));
      }
      if (m.item === 'clock') {
        const timer = sim.itemTimer('clock',n);
        const ring = on && timer.ringing;
        const charge = ring ? THREE.MathUtils.clamp(1-timer.left/timer.total,0,1) : 0;
        m.hammer!.rotation.z = ring ? Math.sin(this.spin * 49) * .61 : 0;
        m.body.rotation.z = ring ? Math.sin(this.spin * 49) * (.036+.065*charge) : 0;
        m.body.position.y = ring ? Math.abs(Math.sin(this.spin * 23)) * .115 : 0;
        // 마지막 박자에 웅크리고, 실제 blast가 온 장치만 튀어 올랐다가 착지한다.
        const fired = this.size < 1 && this.blasts.find(b => b.alarm && b.copy === n);
        const jump = fired ? Math.min(1, fired.t/.35) : 0;
        const load = THREE.MathUtils.smoothstep(charge,.76,1);
        const landing = fired ? Math.sin(Math.PI*THREE.MathUtils.clamp((fired.t-.35)/.15,0,1)) : 0;
        const squeeze = .14*load + .13*landing - .09*Math.sin(jump*Math.PI);
        m.body.scale.set(1+squeeze*.6, 1-squeeze, 1+squeeze*.6);
        if (fired) {
          m.body.position.y = .62*4*jump*(1-jump);
          m.body.rotation.z = .21*Math.sin(jump*TAU)*(1-jump);
        }
        if (ring) {
          const pulse = .5 + .5*Math.sin(this.spin * 24), size = (6+1.2*pulse)*this.size;
          const diameter = (m.radius ?? 0)*2.5;
          fx.put('shock',x,y,.12,diameter,diameter,this.spin*.65,.28+.28*pulse);
          const wave = diameter*(1-.7*charge);
          fx.put('shock',x,y,.14,wave,wave,-this.spin,.55*charge);
          fx.put('sound',x,y,3.3*this.size,size,size,this.eye ? 0 : -m.root.rotation.y,.78,0,this.eye);
        }
      }
    }
    // 비행은 전투 시계에 맞추고 짧은 충격 효과는 배속에서도 보이게 실제 시간으로 그린다.
    const muzzle = gear.MUZZLE.height * CANNON_SCALE * this.size;
    let flying = 0;
    for (const f of this.flights) {
      const age = Math.max(0,time-f.start);
      const k = Math.min(1,age/Math.max(.001,f.duration));
      const x = f.x+(f.tx-f.x)*k, y = f.y+(f.ty-f.y)*k;
      const rise = Math.min(ARC, f.duration*12);
      const altitude = (u: number) => muzzle+(1.55*this.size-muzzle)*u + 4*u*(1-u)*rise;
      const h = altitude(k);
      if (age<.19) {
        const t = age/.19, size = (4 + t*3)*this.size;
        fx.put('flash',f.x,f.y,muzzle,size*1.2,size*1.2,f.facing,(1-t)**2,0,this.eye);
        fx.put('puff',f.x,f.y,muzzle,size*.8,size*.8,f.facing,1-t,0,this.eye);
      }
      const distance = Math.hypot(f.tx-f.x,f.ty-f.y);
      const length = Math.min(10*this.size,distance*k);
      const tail = altitude(k-length/Math.max(.001,distance));
      fx.put('trail',x-.5*length*Math.sin(f.facing),y-.5*length*Math.cos(f.facing),(h+tail)*.5,2.3*this.size,length,f.facing,.82,h-tail);
      const w = 6.2 * SIZE.pillow * this.size;
      fx.put('shadow',x,y,.09,w*.79,w*.58,f.facing,.45);
      if (this.size < 1) {
        // 장전된 베개와 같은 입체 모형을 돌려 쓰면 낮은 카메라에서도 탄이 보인다.
        let shot = this.airborne[flying++];
        if (!shot) {
          shot = new THREE.Mesh(this.geo!.pillow, this.material);
          this.airborne.push(shot);
          this.root.add(shot);
        }
        shot.visible = true;
        shot.position.set(x,h,-y);
        shot.scale.setScalar(CANNON_SCALE*this.size);
        shot.rotation.set(-age*5.3,-f.facing,age*2.1,'YXZ');
      } else {
        fx.put('flash',x,y,h,w*1.65,w*1.65,0,.45);
        fx.put('pillow',x,y,h+.05,w,5.4*SIZE.pillow,f.facing + age*5.3);
      }
      if(k>.72) {
        const w = 4+19*(1-k);
        fx.put('ripple',f.tx,f.ty,.39,w,w,f.facing,.67);
      }
    }
    for (let i=flying;i<this.airborne.length;i++) this.airborne[i].visible = false;
    const hub = FAN_HEIGHT * modelScale('fan') * this.size;
    for (let i=this.tracers.length-1; i>=0; i--) {
      const t = this.tracers[i], k = t.t / TRACER_SECONDS;
      const a = Math.atan2(t.tx-t.x, t.ty-t.y), length = Math.hypot(t.tx-t.x, t.ty-t.y);
      const from = Math.min(length, (this.size < 1 ? .44*modelScale('fan') : 2.4*SIZE.fan) * this.size), mid = length > .01 ? .5 + from / length / 2 : 0;
      if (length > from) {
        const run = length-from;
        fx.put('tracer',t.x+(t.tx-t.x)*mid,t.y+(t.ty-t.y)*mid,hub,1.45*this.size,run,a,.89*(1-k));
        const head = from + run*Math.min(.85,.16+1.9*k);
        fx.put('tracer',t.x+Math.sin(a)*head,t.y+Math.cos(a)*head,hub+.01,2.6*this.size,Math.min(3,run*.3),a,1-k);
      }
      if (k < .55) {
        const mx=t.x+Math.sin(a)*from, my=t.y+Math.cos(a)*from;
        fx.put('flash',mx,my,hub,3*this.size,3*this.size,a,1-k/.55,0,this.eye);
        fx.put('spark',mx,my,hub,1.6*this.size,2.1*this.size,a,1-k/.55,0,this.eye);
      }
      if (!t.miss) {
        fx.put('flash',t.tx,t.ty,hub,4*this.size,4*this.size,a,(1-k)**2,0,this.eye);
        fx.put('spark',t.tx,t.ty,hub,(2.5+k)*this.size,(2.8+k)*this.size,a+k,1-k,0,this.eye);
      }
      t.t += dt;
      if (t.t >= TRACER_SECONDS) this.tracers.splice(i,1);
    }
    for (let i=this.blasts.length-1; i>=0; i--) {
      const b = this.blasts[i], k = b.t / BLAST_SECONDS;
      const reach = 1-(1-Math.min(1,k*1.9))**3;
      const width = b.radius * 2.32 * reach;
      // 빛만 먼저 터지고 그 위로 솜과 음파가 퍼진다.
      if (this.size < 1 && b.alarm) {
        this.clockBlast(fx, b, k, reach);
      } else {
        if (k < .38) {
          const diameter = b.radius * (2.4+2*k);
          fx.put('flash', b.x,b.y,2*this.size,diameter,diameter,0,(1-k/.38)*this.size);
        }
        if (b.alarm) {
          fx.put('shock', b.x,b.y,1.8,width,width,k,1-k*k);
          fx.put('sound', b.x,b.y,3.3,width*1.17,width*1.17,-k*.3,1-k);
          fx.put('sound', b.x,b.y,3.3,width,width,Math.PI/2-k*.3,1-k);
          fx.put('shock', b.x,b.y,1.9,width*.79,width*.79,-k,.76*(1-k));
          const star = 16 * (1-.65*k);
          fx.put('alarm',b.x,b.y,6,star,star,-k,1-k*k);
          for (let j=0; j<7; j++) {
            const a = j*TAU/7, r = b.radius*(.28+.69*reach);
            fx.put('bolt', b.x+r*Math.sin(a),b.y+r*Math.cos(a),3,3.8,6,a,1-k*k);
          }
        } else {
          const flash = 9*(1-.54*k);
          fx.put('puff',b.x,b.y,2.6*this.size,flash*this.size,flash*this.size,-k,Math.max(0,1-2*k),0,this.eye);
          for (let j=0; j<8; j++) {
            const a = j*TAU/8 + b.x*.17;
            const feather = j%2 === 0;
            const r = b.radius * (feather ? .25+1.75*Math.sqrt(k) : 1.03*reach);
            const turn = a + (feather ? .43*Math.sin(k*6) : .1*k);
            const size = feather ? 3.9 : 2.8+1.45*k;
            fx.put(feather?'feather':'cotton', b.x+r*Math.sin(turn),b.y+r*Math.cos(turn),
              (2.6+10*k*(1-k))*this.size,size*this.size,size*this.size,a+k*3,Math.min(1,k*8)*(feather ? 1-k*k : 1-k),0,this.eye);
          }
        }
      }
      b.t += dt;
      if (b.t >= BLAST_SECONDS) this.blasts.splice(i,1);
    }
    fx.flush();
  }

  stop(): void {
    for (const shot of this.airborne) shot.visible = false;
    this.flights = [];
    this.blasts = [];
    this.tracers = [];
    this.spin = this.sprayAt = 0;
    this.fx?.flush();
    for (const m of this.models.values()) {
      m.root.visible = false;
      m.aim = undefined;
      m.sinceShot = Infinity;
      m.body.position.set(0,0,0);
      m.body.rotation.z = 0;
      m.body.scale.setScalar(1);
      if (m.sofa) m.sofa.elapsed = 1;
      if (m.load) { m.load.visible = true; m.load.scale.setScalar(1); }
      if (m.blades) m.blades.rotation.z = 0;
      if (m.disc) m.body.rotation.y = 0;
    }
    this.root.visible = false;
  }
}
