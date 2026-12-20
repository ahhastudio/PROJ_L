// 습격 전용 잔상과 착탄. 판정이 이미 지나간 구간만 기록한다.
import type { Object3D } from 'three';
import type { SoundOutput } from '../audio/mixer';
import { toWorld } from '../sim/field';
import { priestZone, type RaidSim } from '../sim/raid';
import type { GameData, Monster, PartyStats, Projectile } from '../sim/types';
import { RaidItemFx } from './raid-item-fx';

type Trail = {
  id: number; type: 'sword' | 'archer' | 'mage'; x: number; y: number; tx: number; ty: number;
  reflection?: number; prevX: number; prevY: number; bearing: number; width: number; age: number; life: number; active: boolean;
};
type Mark = { x: number; y: number; age: number; radius: number; angle: number; hot: boolean };
type Wound = { x: number; y: number; angle: number; age: number; size: number; fatal: boolean };
const MAX_TRAILS = 64, MAX_MARKS = 56, MAX_WOUNDS = 48;
const TAU = 2*Math.PI;

// 유물의 추가 탄과 합동기는 고유 연출을 유지한다.
export function raidShot(p: Projectile): p is Projectile & { cls: Trail['type'] } {
  return !p.extra && (p.cls === 'sword' || p.cls === 'mage' || p.cls === 'archer');
}

export class RaidCombat {
  private fx?: RaidItemFx;
  private readonly trails: Trail[] = [];
  private readonly marks: Mark[] = [];
  private readonly wounds: Wound[] = [];
  private readonly bursts: { x: number; y: number; age: number; size: number }[] = [];
  private time = 0;
  private nextHalo = 0;
  private halo?: { x: number; y: number; age: number };
  private nextBreak = 0;
  private kills = 0;
  private loudest = 0;
  private centerX = 0;
  private centerY = 0;
  private sin = 0;
  private cos = 1;

  constructor(private readonly parent: Object3D, private readonly audio: SoundOutput) {}

  start(bearing: number) {
    this.fx ??= new RaidItemFx(this.parent, 6);
    this.sin = Math.sin(bearing);
    this.cos = Math.cos(bearing);
    this.time = this.nextHalo = this.nextBreak = this.kills = this.loudest = 0;
    this.halo = undefined;
    this.trails.length = this.marks.length = this.bursts.length = this.wounds.length = 0;
  }

  stop() { this.fx?.flush(); }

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
      // 첫 박자에 곧장 벽에 닿아도 반사점에서 짧게 빛나게 한다.
      if (p.bounces) {
        line.reflection = 0;
        this.audio.play('raidRay', .21, 1.47, this.pan(p.ox,p.oy));
      }
      this.trails.push(line);
    }
    const w = toWorld(p.d,p.x,p.ox,p.oy,p.bearing);
    line.prevX = line.tx; line.prevY = line.ty;
    line.tx = w.wx; line.ty = w.wy;
    line.width = (p.width ?? stats[p.cls].halfWidth) * (p.swing ?? 1) * (p.giant ?? 1);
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
      w.fatal ||= !m.alive;
      return;
    }
    if (added >= 4) return;
    if (this.wounds.length === MAX_WOUNDS) this.wounds.shift();
    this.wounds.push({ x: m.wx, y: m.wy, age: 0, angle: m.id * 2.4, size: m.alive ? 3.1 : 4.6, fatal: !m.alive });
  };

  private drawWounds(fx: RaidItemFx, dt: number) {
    for (let i = this.wounds.length - 1; i >= 0; i--) {
      const w = this.wounds[i];
      const { x, y, age, size, angle } = w;
      const life = w.fatal ? 1.85 : .28;
      if (age >= life) { this.wounds.splice(i, 1); continue; }
      w.age += dt;
      if (w.fatal) {
        fx.put('stain', x, y, .2, size*1.27, size, angle, .78*Math.min(1, age*8, (life-age)*1.7));
      }
      if (age >= .28) continue;
      const t = age/.28, spread = size*(.43 + 1.1*t*(2-t));
      fx.put('spray', x, y, 1.4+5*t*(1-t), spread, spread, angle, 1-t*t);
      if (age < .095) fx.put('flash', x, y, 1.9, size, size, angle, 1-age/.095);
    }
  }

  private drawTrail(fx: RaidItemFx, t: Trail, alpha: number, rayLength: number) {
    const k = t.active ? alpha : 1;
    const tx = t.prevX + (t.tx - t.prevX) * k, ty = t.prevY + (t.ty - t.prevY) * k;
    const dx=tx-t.x, dy=ty-t.y, d=Math.hypot(dx,dy);
    if (d < .08) return;
    const a=Math.atan2(dx,dy), fade=1-t.age/t.life;
    const sin=dx/d, cos=dy/d;
    if (t.type === 'archer') {
      // 재장전 중에도 이전 화살은 날아간다. 발광 구간은 화살촉을 따라가고 착탄하면 앞쪽으로 걷힌다.
      const glow = t.active ? 1 : fade;
      const length = Math.min(d, rayLength) * glow;
      const w = Math.min(5, 2.4 + t.width);
      fx.put('ray', tx - sin*length/2, ty - cos*length/2, 1.85, w*glow+.65, length, a, glow);
      fx.put('spark', tx, ty, 2.1, 4*glow, 6*glow, a+this.time*6, glow);
      if (d < rayLength) fx.put('orb', t.x, t.y, 2.1, 3, 4, a, glow*(1-d/rayLength));
    } else if (t.type === 'sword') {
      const w=Math.min(30,Math.max(5,t.width*2.35)), length=Math.min(d,26);
      // 양쪽으로 벌어지는 검기와 뒤늦게 따라오는 두 줄의 충격파
      for (const side of [-1,1]) {
        const sideX=side*cos*w*.29, sideY=-side*sin*w*.29;
        fx.put('wake',tx-.5*sin*length+sideX,ty-.5*cos*length+sideY,1.56,2.1,length,a,fade*.68);
      }
      fx.put('blade',tx,ty,2,w,w*.85,a,fade);
      if (d>3) fx.put('blade',tx-3*sin,ty-3*cos,1.75,w*.91,w*.68,a,.58*fade);
    } else {
      // 실제 진행 구간을 따라 화염의 폭과 길이를 키운다.
      const length=Math.min(d,36), size=Math.min(12,4+t.width*1.8);
      const jets=Math.min(9,Math.ceil(length/3.5));
      for(let i=0;i<jets;i++) {
        const k=(i+.5)/jets, r=length*(1-k);
        const wave=Math.sin(this.time*21 + i*2.37 + t.id);
        const side=wave*k*size*.19;
        fx.put('flame',tx-r*sin+side*cos,ty-r*cos-side*sin,1.7+k*.55,
          size*(.48+.91*k),Math.min(length*1.45,9+4*k),a+.21*wave,.95*fade);
      }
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

  // 성직자의 실제 감속 범위만 표시한다. 성광은 이미 영역 안에 든 적에게 떨어지는 시각 효과다.
  private support(fx: RaidItemFx, sim: RaidSim, radius: number, dt: number) {
    const at=sim.positionOf('priest');
    const diam=radius*2.34;
    fx.put('sigil',at.x,at.y,.25,diam,diam,this.time*.09,.52);
    if (this.time >= this.nextHalo && !this.halo) {
      this.nextHalo=this.time+.23;
      let best=0;
      for (const m of sim.monsters) {
        if (!m.alive || m.queued || (m.wx-at.x)**2+(m.wy-at.y)**2>radius*radius) continue;
        const n=sim.raidersAt(m.wx,m.wy);
        if (n>best) { best=n; this.halo={x:m.wx,y:m.wy,age:0}; }
        if (n>=8) break;
      }
      if (this.halo) {
        this.nextHalo=this.time+1.45;
        this.audio.play('raidHalo',.19,1,this.pan(at.x,at.y));
      }
    }
    const h=this.halo;
    if(!h) return;
    h.age+=dt;
    const k=Math.min(1,h.age/.46), land=Math.max(0,(h.age-.46)/.58);
    for(let j=4;j>=0;j--) {
      const u=Math.max(0,k-j*.056), w=5-.86*j;
      fx.put('orb',at.x+(h.x-at.x)*u,at.y+(h.y-at.y)*u,2+40*u*(1-u),w,1.28*w,this.time*3,1-land);
    }
    if (land>0) {
      const width=Math.min(16,radius)*(.36+land);
      fx.put('sigil',h.x,h.y,1.5,width,width,-land,1-land);
      fx.put('spark',h.x,h.y,1.9,7,7,land,1-2*land);
    }
    if(land>=1) this.halo=undefined;
  }

  update(dt: number, sim: RaidSim, stats: PartyStats, data: GameData, active: boolean, alpha = 1) {
    const fx=this.fx;
    if (!fx) return;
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
    if (active && stats.main!=='priest' && stats.active.includes('priest')) {
      this.support(fx,sim,priestZone(stats,data).radius,dt);
    } else this.halo=undefined;
    const interval = stats.main === 'archer' ? stats.chargeTime
      : data.balance.raid.companionInterval * stats.house.tower / (stats.haste?.archer ?? 1);
    const rayLength = Math.min(26, stats.flightSpeed * Math.min(.2, interval * .35));
    for(let i=this.trails.length-1;i>=0;i--) {
      const t=this.trails[i];
      if(t.age>=t.life) { this.trails.splice(i,1); continue; }
      if (t.reflection !== undefined && t.reflection < .18) {
        const fade = 1 - t.reflection / .18;
        fx.put('flash', t.x, t.y, 2.6, 9, 9, 0, fade);
        fx.put('spark', t.x, t.y, 2.7, 5, 7, t.bearing, fade);
        t.reflection += dt;
      }
      this.drawTrail(fx,t,alpha,rayLength);
      t.age+=dt;
    }
    fx.flush();
  }
}
