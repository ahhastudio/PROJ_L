// 습격 전용 잔상과 착탄. 판정이 이미 지나간 구간만 기록한다.
import type { Object3D, Quaternion } from 'three';
import type { SoundOutput } from '../audio/mixer';
import { toWorld } from '../sim/field';
import { priestZone, type RaidSim } from '../sim/raid';
import type { GameData, Monster, PartyStats, Projectile } from '../sim/types';
import type { ShotGrowth } from '../shot-growth';
import { RaidItemFx } from './raid-item-fx';
import { RaidShots, type RaidShotClass } from './raid-shots';

type Trail = {
  id: number; type: RaidShotClass; x: number; y: number; tx: number; ty: number;
  prevX: number; prevY: number; bearing: number; width: number; age: number; life: number; active: boolean;
};
type Mark = { x: number; y: number; age: number; radius: number; angle: number; hot: boolean };
type Wound = { x: number; y: number; angle: number; age: number; size: number };
type Snap = { x: number; y: number; age: number; size: number; seed: number };
const MAX_TRAILS = 64, MAX_MARKS = 56, MAX_WOUNDS = 48, MAX_SNAPS = 32;
/** 번개가 부딪힌 자리의 불꽃이 남는 시간(초) */
const SNAP_SECONDS = .2;
const TAU = 2*Math.PI;

// 유물의 추가 탄과 합동기는 고유 연출을 유지한다.
export function raidShot(p: Projectile): p is Projectile & { cls: Trail['type'] } {
  return !p.extra && (p.cls === 'sword' || p.cls === 'mage' || p.cls === 'archer');
}

export class RaidCombat {
  private fx?: RaidItemFx;
  private shots?: RaidShots;
  private readonly trails: Trail[] = [];
  private readonly marks: Mark[] = [];
  private readonly snaps: Snap[] = [];
  private readonly wounds: Wound[] = [];
  private readonly bursts: { x: number; y: number; age: number; size: number }[] = [];
  private time = 0;
  private readonly lobs: { x: number; y: number; tx: number; ty: number; total: number; age: number }[] = [];
  private readonly holy: { x: number; y: number; radius: number; age: number }[] = [];
  private nextBreak = 0;
  private kills = 0;
  private loudest = 0;
  private centerX = 0;
  private centerY = 0;
  private sin = 0;
  private cos = 1;

  constructor(private readonly parent: Object3D, private readonly audio: SoundOutput) {}

  /** 습격 때 쓸 효과를 만든다(로딩 때 미리 부른다). */
  prepare(): void {
    this.fx ??= new RaidItemFx(this.parent, 6);
    this.shots ??= new RaidShots(this.parent);
  }

  /** growth: 노드로 자란 만큼 공격이 굵고 화려해진다 */
  start(bearing: number, growth: Partial<Record<RaidShotClass, ShotGrowth>> = {}) {
    this.prepare();
    this.shots!.grow(growth);
    this.sin = Math.sin(bearing);
    this.cos = Math.cos(bearing);
    this.time = this.nextBreak = this.kills = this.loudest = 0;
    this.clearGrenades();
    this.snaps.length = this.trails.length = this.marks.length = this.bursts.length = this.wounds.length = 0;
  }

  stop() { this.fx?.flush(); this.shots?.flush(); }

  clearGrenades() { this.lobs.length = this.holy.length = 0; }

  private snap(x: number, y: number, size: number, seed: number) {
    if (this.snaps.length === MAX_SNAPS) this.snaps.shift();
    this.snaps.push({ x, y, size, seed, age: 0 });
  }

  pan(x: number, y: number) {
    return Math.max(-.84, Math.min(.84, (x*this.cos - y*this.sin)/65));
  }

  /** 매 고정 박자에 기록하므로 한 화면 사이에 사라진 화살과 반사점도 남는다. */
  trace(p: Projectile, stats: PartyStats) {
    if (!raidShot(p)) return;
    const old = this.trails.find(t => t.id === p.id && t.active);
    let line = old;
    if (old && (old.x !== p.ox || old.y !== p.oy || old.bearing !== p.bearing)) {
      // 반사 후 새 원점이 직전 구간의 끝이다. 벽 너머로 두 끝을 잇지 않는다.
      old.tx = p.ox; old.ty = p.oy; old.active = false; old.age = 0;
      line = undefined;
    }
    if (!line) {
      if (this.trails.length >= MAX_TRAILS) this.trails.shift();
      line = { id:p.id, type:p.cls, x:p.ox, y:p.oy, tx:p.ox, ty:p.oy, prevX:p.ox, prevY:p.oy, bearing:p.bearing,
        width:1, age:0, life:p.cls === 'archer' ? .12 : p.cls === 'mage' ? .29 : .24, active:true };
      // 활에서 튀는 불꽃. 첫 박자에 곧장 벽에 닿아도 반사점에서 짧게 빛나게 한다.
      if (p.cls === 'archer') this.snap(p.ox, p.oy, p.bounces ? 4.2 : 1.8, p.id + (p.bounces ?? 0)*7);
      if (p.bounces) {
        this.audio.play('raidRay', .21, 1.47, this.pan(p.ox,p.oy));
      }
      this.trails.push(line);
    }
    const w = toWorld(p.d,p.x,p.ox,p.oy,p.bearing);
    line.prevX = line.tx; line.prevY = line.ty;
    line.tx = w.wx; line.ty = w.wy;
    line.width = (p.width ?? stats[p.cls].halfWidth) * (p.swing ?? 1) * (p.giant ?? 1);
    if (p.cls === 'archer' && line.active && !p.alive) this.snap(w.wx, w.wy, 3 + Math.min(2, .5*line.width), p.id);
    line.active = p.alive;
    line.age = 0;
  }

  blast(x: number, y: number, radius: number, hot: boolean) {
    // 겹치는 작은 폭발은 한 자국으로 남긴다.
    const r = Math.min(24, Math.max(2,radius));
    const last = this.marks[this.marks.length-1];
    if (last && last.hot === hot && last.age < .08 && (x-last.x)**2+(y-last.y)**2 < (.55*r)**2) {
      last.radius = Math.max(last.radius,r);
      return;
    }
    if (this.marks.length >= MAX_MARKS) this.marks.shift();
    this.marks.push({x,y,radius:r,hot,age:0,angle:(x*.74+y*.33)%TAU});
    if (hot) this.audio.play('blast', .28, 1.09, this.pan(x,y));
  }

  /** 한 번에 여러 무리가 쓰러져도 가장 크게 무너진 곳에만 강세를 준다. */
  fall(count: number, x: number, y: number) {
    if (!count) return;
    this.kills += count;
    if (count > this.loudest) { this.loudest = count; this.centerX = x; this.centerY = y; }
  }

  // 가까운 동시 피격은 한 자리에 모아 겹친 부분만 더 크게 튀게 한다.
  readonly wound = (m: Monster) => {
    let added = 0;
    for (let i = this.wounds.length - 1; i >= 0; i--) {
      const w = this.wounds[i];
      if (w.age >= .12) break;
      if (w.age === 0) added++;
      if ((m.wx - w.x)**2 + (m.wy - w.y)**2 > 9) continue;
      w.size = Math.min(7.6, w.size + .55);
      return;
    }
    if (added >= 4) return;
    if (this.wounds.length === MAX_WOUNDS) this.wounds.shift();
    this.wounds.push({ x: m.wx, y: m.wy, age: 0, angle: m.id * 2.4, size: m.alive ? 3.1 : 4.6 });
  };

  private drawWounds(fx: RaidItemFx, dt: number) {
    for (let i = this.wounds.length - 1; i >= 0; i--) {
      const w = this.wounds[i];
      const { x, y, age, size, angle } = w;
      const life = .28;
      if (age >= life) { this.wounds.splice(i, 1); continue; }
      w.age += dt;
      // 피는 그리지 않는다: 맞는 순간의 번쩍임만 남긴다
      if (age < .095) fx.put('flash', x, y, 1.9, size, size, angle, 1-age/.095);
    }
  }

  private drawTrail(shots: RaidShots, t: Trail, alpha: number, rayLength: number) {
    const k = t.active ? alpha : 1;
    const tx = t.prevX + (t.tx - t.prevX) * k, ty = t.prevY + (t.ty - t.prevY) * k;
    const dx=tx-t.x, dy=ty-t.y, d=Math.hypot(dx,dy);
    if (d < .08) return;
    const fade = 1 - t.age/t.life;
    if (t.type === 'archer') {
      // 재장전 중에도 이전 화살은 날아간다. 번개는 화살촉을 따라가고 착탄하면 앞쪽으로 걷힌다.
      const glow = t.active ? 1 : fade;
      shots.put('archer', t.x, t.y, tx, ty, Math.min(2.6, .35 + .5*t.width), glow, Math.min(d, rayLength)*glow, t.id);
    } else if (t.type === 'sword') {
      shots.put('sword', t.x, t.y, tx, ty, Math.min(15, Math.max(2.5, t.width*1.18)), fade, 0, t.id);
    } else {
      const size = Math.min(3.6, 1.3 + .5*t.width);
      shots.put('mage', t.x, t.y, tx, ty, size, fade, Math.min(d, 14 + 6*size), t.id);
    }
  }

  private drawMark(fx: RaidItemFx, m: Mark) {
    const {x,y,age,radius:r,angle:a,hot}=m;
    const life=hot ? 3.6 : 1.9;
    if (age>=life) return;
    const stain=Math.min(1,(life-age)*1.3);
    fx.put('crater',x,y,.17,2.46*r,2.13*r,a,stain*(hot ? .62 : .39));
    if (age>.68 || fx.remaining < 300) return;
    const k=age/.68, shock=Math.min(1,age/.34);
    const diameter=r*(.45+2.24*(1-(1-shock)**3));
    fx.put('blastRing',x,y,1.65,diameter,diameter,a,1-shock*shock);
    if(hot) {
      const flash=Math.max(0,1-age/.17);
      fx.put('spark',x,y,2.2,2.2*r,2.2*r,a,flash);
      for(let j=0;j<5;j++) {
        const u=a+TAU*j/5, offset=r*(.22+.82*k);
        const w=r*(.68+.35*Math.sin(j*7+k*9))*(1-k);
        fx.put('flame',x+Math.sin(u)*offset,y+Math.cos(u)*offset,1.5+4*k,w,w*1.5,u,1-k);
      }
    }
    for(let j=0;j<3;j++) {
      const u=a+j*TAU/3, rad=r*(.7+.5*k);
      fx.put('smoke',x+rad*Math.sin(u),y+rad*Math.cos(u),.6+4*k,r,r,u,Math.sin(k*Math.PI)*.68);
    }
  }

  /** 성직자의 유탄이 떠났거나 터졌다. */
  grenade(e: { act: 'shot' | 'blast'; x: number; y: number; tx?: number; ty?: number; t?: number; radius?: number }, yard = false,
          sound?: { volume: number; pan: number }): void {
    const { pan, volume } = sound ?? { pan: this.pan(e.x, e.y), volume: 1 };
    if (e.act === 'shot') {
      this.lobs.push({ x: e.x, y: e.y, tx: e.tx ?? e.x, ty: e.ty ?? e.y, total: Math.max(.01, e.t ?? 1), age: 0 });
      this.audio.play('raidMortar', volume * .24, 1.35, pan);
      return;
    }
    const i = this.lobs.findIndex((l) => l.tx === e.x && l.ty === e.y), radius = e.radius ?? 3;
    if (i >= 0) this.lobs.splice(i, 1);
    if (!yard) this.blast(e.x, e.y, radius, false);
    this.holy.push({ x: e.x, y: e.y, radius, age: 0 });
    this.audio.play('raidHalo', volume * .28, 1, pan);
    this.audio.play('blast', volume * .17, 1.3, pan);
  }

  /** 성직자의 감속 범위 */
  private support(fx: RaidItemFx, sim: RaidSim, radius: number): void {
    const at = sim.positionOf('priest'), diam = radius * 2.34;
    fx.put('sigil', at.x, at.y, .25, diam, diam, this.time * .09, .52);
  }

  /** 마당에서는 낮은 시점에서도 궤적이 보이게 빛만 카메라를 향하게 한다. */
  updateYardGrenades(dt: number, eye: Quaternion): void {
    if (!this.lobs.length && !this.holy.length) return;
    const fx = this.fx ??= new RaidItemFx(this.parent, 6);
    this.time += dt;
    this.grenades(fx, dt, eye);
    fx.flush();
  }

  /** 포물선으로 날아가는 빛나는 유탄과, 떨어질 자리의 문양, 터진 뒤 남는 성스러운 빛 */
  private grenades(fx: RaidItemFx, dt: number, eye?: Quaternion): void {
    const scale = eye ? .2 : 1;
    for (let i = this.lobs.length - 1; i >= 0; i--) {
      const l = this.lobs[i];
      l.age += dt;
      const k = Math.min(1, l.age / l.total), top = eye ? 1.4 + l.total * 3 : Math.min(26, 8 + l.total * 9);
      const at = (u: number): [number, number, number] => [l.x + (l.tx - l.x) * u, l.y + (l.ty - l.y) * u,
        (eye ? 1.8 - u * 1.45 : 2.4) + 4 * top * u * (1 - u)];
      fx.put('sigil', l.tx, l.ty, .3, 9 - 3 * k, 9 - 3 * k, this.time * 2, .25 + .6 * k);
      if (l.age < .16) fx.put('flash', l.x, l.y, eye ? 1.8 : 3, 8 * scale, 8 * scale, 0, 1 - l.age / .16, 0, eye);
      for (let j = 6; j >= 1; j--) if (k - j * .04 >= 0) {
        const w = (6.2 - .7 * j) * scale;
        fx.put('orb', ...at(k - j * .04), w, w, 0, .8 - .11 * j, 0, eye);
      }
      const [x, y, h] = at(k), size = (8.5 + h * .08) * scale;
      fx.put('shadow', x, y, .23, 3.4, 2.6, 0, .5);
      fx.put('flash', x, y, h, size * 1.5, size * 1.5, 0, .6, 0, eye);
      fx.put('orb', x, y, h + .05, size, size, this.time * 9, 1, 0, eye);
      if (l.age > l.total + .3) this.lobs.splice(i, 1);
    }
    for (let i = this.holy.length - 1; i >= 0; i--) {
      const m = this.holy[i], k = m.age / .9;
      if (k >= 1) { this.holy.splice(i, 1); continue; }
      const width = m.radius * 2.34 * (1 - (1 - Math.min(1, k * 3)) ** 3), spark = m.radius * (1.2 + 2 * k);
      fx.put('sigil', m.x, m.y, eye ? .18 : 1.5, width, width, k, 1 - k * k);
      const flash = m.radius * (eye ? 1.35 : 2.6), star = spark * (eye ? .58 : 1);
      if (k < .3) fx.put('flash', m.x, m.y, eye ? 1 : 2.4, flash, flash, 0, 1 - k / .3, 0, eye);
      if (k < .5) fx.put('spark', m.x, m.y, eye ? 1.2 : 2.5, star, star, k * 2, 1 - 2 * k, 0, eye);
      m.age += dt;
    }
  }

  update(dt: number, sim: RaidSim, stats: PartyStats, data: GameData, active: boolean, alpha = 1) {
    const { fx, shots } = this;
    if (!fx || !shots) return;
    this.time+=dt;
    if(this.time>=this.nextBreak && this.kills) {
      const k=Math.min(1,Math.sqrt(this.kills/90));
      this.audio.play(this.kills>=8?'raidBreak':'pop',.09+.35*k,1.23-.42*k,this.pan(this.centerX,this.centerY));
      if (this.loudest >= 8) {
        this.bursts.push({ x:this.centerX, y:this.centerY, age:0, size:Math.min(9,3+Math.sqrt(this.loudest)*.55) });
      }
      this.nextBreak=this.time+.145;
      this.kills=this.loudest=0;
    }
    for(let i=this.marks.length-1;i>=0;i--) {
      const m=this.marks[i];
      if (m.age >= (m.hot ? 3.6 : 1.9)) { this.marks.splice(i,1); continue; }
      this.drawMark(fx,m);
      m.age+=dt;
    }
    this.drawWounds(fx, dt);
    // 한 무리가 무너지는 자리에만 짧은 방사형 파편을 얹는다. 낱개 사망은 무리 셰이더에서 처리한다.
    for (let i=this.bursts.length-1; i>=0; i--) {
      const b=this.bursts[i], t=b.age/.36;
      if (t >= 1) { this.bursts.splice(i,1); continue; }
      for (let j=0; j<7; j++) {
        const a=b.x+j*TAU/7, r=b.size*(.16+1.12*t*(2-t))*(1+.17*Math.sin(j*9));
        fx.put('tracer',b.x+Math.sin(a)*r,b.y+Math.cos(a)*r,2+7*t*(1-t),1.45,3.2*(1-t),a,1-t);
      }
      b.age+=dt;
    }
    if (active && stats.active.includes('priest')) {
      this.support(fx, sim, priestZone(stats, data).radius);
    }
    this.grenades(fx, dt);
    const interval = data.balance.raid.companionInterval * stats.house.tower / (stats.haste?.archer ?? 1);
    const rayLength = Math.min(26, stats.flightSpeed * Math.min(.2, interval * .35));
    for(let i=this.trails.length-1;i>=0;i--) {
      const t=this.trails[i];
      if(t.age>=t.life) { this.trails.splice(i,1); continue; }
      this.drawTrail(shots,t,alpha,rayLength);
      t.age+=dt;
    }
    for (let i=this.snaps.length-1; i>=0; i--) {
      const s=this.snaps[i];
      if (s.age >= SNAP_SECONDS) { this.snaps.splice(i,1); continue; }
      shots.snap(s.x, s.y, s.size, s.age/SNAP_SECONDS, s.seed);
      s.age += dt;
    }
    fx.flush();
    shots.flush();
  }
}
