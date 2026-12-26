// The file preview and the live WebGL preview paint the same transparent layer.
// All poses are keyed to the attack clock, including when paused or seeking.
(() => {
  const ink = '#160f26', paper = '#fffbe7', red = '#ff2756', blue = '#17edf8', yellow = '#ffda32';
  const aura = { sword:red, archer:'#91ff30', mage:'#bb6cff', priest:yellow };
  const palettes = {
    sword: [blue, '#4461ff'], archer: ['#bdfe28', '#00c685'],
    mage: ['#ffae09', '#ff2d63'], priest: [yellow, '#04c5ac'],
  };
  function dots(ctx, size, color) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = size;
    const g = tile.getContext('2d');
    g.fillStyle = color;
    for (const f of [.25,.75]) {
      g.beginPath();
      g.arc(size*f, size*f, size*.17, 0, Math.PI*2);
      g.fill();
    }
    return ctx.createPattern(tile, 'repeat');
  }

  class AttackInk extends HTMLElement {
    constructor() {
      super();
      this.layer = document.createElement('canvas');
      this.ctx = this.layer.getContext('2d');
      this.shade = dots(this.ctx, 9, '#28073855');
      this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    }
    connectedCallback() {
      this.setAttribute('aria-hidden','true');
      this.append(this.layer);
    }
    clear() {
      if (!this.dirty) return;
      this.ctx.resetTransform();
      this.ctx.clearRect(0,0,this.layer.width,this.layer.height);
      this.dirty = false;
    }
    // One drawing unit is a pixel of the 960x540 storyboard. Keep the aspect ratio on tall screens.
    layout() {
      const width = this.clientWidth, height = this.clientHeight;
      if (!width || !height) return false;
      const ratio = Math.min(2, devicePixelRatio, 1920 / Math.max(width, height));
      const w = Math.round(width*ratio), h = Math.round(height*ratio);
      if (this.layer.width!==w || this.layer.height!==h) {
        this.layer.width=w; this.layer.height=h;
      }
      const scale = Math.min(w/960,h/540);
      this.w=w/scale; this.h=h/scale;
      this.ctx.setTransform(scale,0,0,scale,0,0);
      this.ctx.lineJoin='round';
      this.dirty=true;
      return true;
    }
    pose(x,y,angle,scale,paint) {
      const c=this.ctx;
      c.save();
      c.translate(x,y); c.rotate(angle*Math.PI/180); c.scale(scale,scale);
      paint();
      c.restore();
    }
    fill(shape,color,edge,weight=1) {
      const p = typeof shape==='string' ? new Path2D(shape) : shape;
      const c=this.ctx;
      if (edge) { c.lineWidth=weight; c.strokeStyle=edge; c.stroke(p); }
      c.fillStyle=color;
      c.fill(p,'evenodd');
    }
    // Long dry-brush lines, cut out at the centre so the silhouettes stay legible.
    speed(x,y,reach,tint,frame) {
      if (this.still) return;
      const r=Math.hypot(this.w,this.h);
      for(let k=0;k<26;k++){
        const start=reach+(k*97+frame*37)%169;
        const d=2+(k%6)*1.6;
        this.pose(x,y,k*137.51,1,()=>{
          this.fill(`M${start} 0L${r} ${-d}L${r} ${d*2}Z`,[ink,paper,tint,paper][k%4]);
        });
      }
    }
    spark(x,y,a,r,color) {
      this.pose(x,y,a,r,()=>{
        this.fill('M-1-.13L-.16-.19L-.07-1L.12-.19L1-.06L.15.08L-.04 1L-.13.15Z',color,ink,.1);
        this.fill('M-.67-.1L-.1-.12L-.06-.66L.05-.12L.68-.07L.07.02L-.02.58L-.08.09Z',paper);
      });
    }
    // The small shock wave consists of two torn ellipses.
    shock(x,y,angle,radius,hot,cold) {
      this.pose(x,y,angle,radius/200,()=>{
        for(const side of [1,-1]) {
          this.pose(0,0,side===1?0:180,1,()=>{
            this.fill('M-190 22Q-260-83 104-54L77-60L213-27L103-39L118-33Q-210-68-190 22Z',cold,ink,6);
            this.fill('M-182-16Q-136-72 179-36Q-133-55-182-16Z',paper);
            this.fill('M-110-64L-5-70L-67-74ZM118-56L181-50L137-50Z',hot,ink,2);
          });
        }
      });
    }
    slash(x,y,angle,size,hot,cold) {
      this.pose(x,y,angle,size,()=>{
        this.fill('M-373 35Q-134-43 144-33L118-44L347-18L168-11L182-5Q-95-33-373 35Z',cold,ink,7);
        this.fill('M-348 29Q-47-36 302-17Q-36-57-348 29Z',paper);
        this.fill('M-225 8Q-92-21 135-10L64-3L-1-8L-49 1Z',hot);
        this.fill('M-206-19L-46-44L-134-37ZM152 8L280-3L190 11Z',ink);
      });
    }
    // The first stroke hits on the sound. The dots and sparks break away on the next beat.
    hit(x,y,t,angle,size,hot,cold) {
      if(t<0 || t>=.34)return;
      const c=this.ctx;
      const u=this.still ? .36 : t/.34;
      const pop=u<.16 ? .57+3.55*u : 1+.13*Math.exp(-9*(u-.16));
      c.globalAlpha=Math.min(1,(1-u)*5);
      this.pose(x,y,angle,size,()=>{
        const outer=85+126*Math.sqrt(u);
        for(let i=0;i<14;i++){
          const a=i*360/14+(i%3)*4;
          this.pose(0,0,a,1,()=>{
            const d=outer*(i%2 ? .84 : 1.17);
            const r=1-u;
            this.pose(d,0,0,r,()=>{
              this.fill('M-14 2L26-9L20 6L48 12Z',i%2 ? hot : paper,ink,5);
            });
          });
        }
        this.pose(0,0,0,pop,()=>{
          this.shock(0,0,12,180+u*92,hot,cold);
          this.spark(0,0,21,100*(1-u),hot);
        });
      });
      c.globalAlpha=1;
    }
    // The sun on the staff contracts, then the three wings open on the chime.
    blessing(d,arrival) {
      const [gold,jade]=palettes.priest, w=this.w,h=this.h;
      if(!this.still && d>=-.32 && d<.16) {
        const k=(d+.32)/.48, r=Math.abs(d)*375+54;
        this.pose(w*.605,h*(.32-.15*Math.max(0,1-Math.abs(d)/.09)),k*48,1,()=>{
          for(let i=0;i<8;i++)this.pose(0,0,i*45,1,()=>{
            this.pose(r,0,0,Math.sin(k*Math.PI),()=>{
              this.fill('M-13 0L19-13L65 0L16 8Z',gold,ink,5);
              this.fill('M-7 0L19-9L38 0Z',paper);
            });
          });
        });
      }
      if(arrival<0 || arrival>=.61)return;
      const u=this.still ? .38 : arrival/.61, kick=1-(1-u)**5;
      this.ctx.globalAlpha=Math.min(1,(1-u)*4);
      if(!this.still) {
        // Positions follow the pulled-back formation. Leave faces and the guardian clear.
        for(const slot of [-1.5,-.5,1.5]) {
          const x=w*.5+slot*Math.min(w*.22,h*.302);
          const y=h*.5+Math.min(w*.52,h*.7)*.4-56*kick;
          for(const side of [-1,1])this.spark(x+side*(20+46*kick),y-55-30*kick,8*side,36*(1-u),side<0?gold:jade);
        }
      }
      this.ctx.globalAlpha=1;
    }
    // Rear view. The hero is centred and the projectile leaves the middle of the frame clear.
    solo(lead,d) {
      const [hot,cold]=palettes[lead];
      const w=this.w,h=this.h;
      const x=w*.5,y=h*.52;
      if(d<0) {
        if(d<-.24||this.still)return;
        const r=1+d/.24;
        this.shock(x,h*.71,-5,155-105*r,hot,cold);
        for(let i=0;i<5;i++)this.pose(x,h*.65,i*72,1,()=>this.spark(158-101*r,0,i*30,8+8*r,hot));
        return;
      }
      if(d>.48)return;
      const u=this.still ? .32 : d/.48;
      const c=this.ctx;
      if(u<.48)this.speed(x,y,237+u*80,hot,Math.floor(u*10));
      c.globalAlpha=Math.min(1,(1-u)*3);
      const k=1-(1-u)**3;
      if(lead==='sword'){
        this.slash(x,y+78-66*k,-9+8*k,.48+1.2*k,hot,cold);
        for(const side of [-1,1])this.spark(x+side*(99+276*k),y+45-56*k,12,35-23*u,hot);
      } else if(lead==='archer'){
        for(const side of [-1,1])this.pose(x,y,0,1,()=>{
          c.scale(side,1);
          c.translate(k*153,0);
          const bolt='M-70 43L88-34L59 7L345-128L124-6L146-40Z';
          this.fill(bolt,hot,ink,9);
          this.fill('M-51 35L80-25L60 7L119-18L28 28L47 1Z',paper);
          this.spark(95,0,18,43*(1-u),hot);
        });
      } else {
        this.shock(x,y,9,120+k*300,hot,cold);
        for(let j=0;j<9;j++)this.pose(x,y,j*40+25*k,1,()=>{
          this.pose(115+202*k,0,0,1-u,()=>{
            this.fill('M-115 8Q-8-18-25-48Q53-29 29 7L65 1Q38 46-115 8Z',cold,ink,6);
            this.fill('M-66 6Q-16-2 1-18L10 1L24-4Q20 23-66 6Z',hot);
          });
        });
      }
      c.globalAlpha=1;
    }
    gather(n,lead,t) {
      if(this.still)return;
      const [hot,cold]=palettes[lead], w=this.w,h=this.h;
      // A three-stroke landing, then a short, empty pause before the close-up.
      const slots=[[],[],[.37],[.68,.23],[.72,.38,.12]][n];
      for(let i=0;i<slots.length;i++){
        const u=(t-.26-.12*i)/.18;
        if(u<0||u>=1)continue;
        this.pose(w*slots[i],h*((n===3 ? .69 : .79)+.03*i),-8,1-.28*u,()=>{
          for(const sign of [-1,1]){
            this.ctx.save();
            this.ctx.scale(sign,1); this.ctx.translate(39+u*63,0);
            this.fill('M-9 2L22-9L4-35L58-13L116-26L72-8L143-5L46 5Z',yellow,ink,4);
            this.fill('M8 0L32-6L93-5L36 0Z',paper);
            this.ctx.restore();
          }
        });
      }
      if(t>=1.01&&t<1.2)this.shock(w/2,h*.79,-2,120+2900*(t-1.01),hot,cold);
      const z=(t-1.7)/.36;
      if(z>=0 && z<1)this.speed(w*.57,h*.5,240,hot,Math.floor(z*9));
      if(t>=2 && t<2.18) {
        const u=(t-2)/.18;
        const eye=n===2 ? .41 : .51;
        this.pose(w*(eye-.09*u),h*(n===2 ? .51 : .58),-9,Math.sin(Math.PI*u),()=>{
          this.fill('M-195 3L-7-6L0-41L7-5L92-1L6 4L-1 44L-9 6Z',paper,red,5);
        });
      }
    }
    // A rotating pair of tapered brush marks. They stop short of the orb itself.
    coil(x,y,turn,radius,a,b) {
      this.pose(x,y,turn,radius/100,()=>{
        for(const [i,color] of [a,b].entries())this.pose(0,0,i*180,1,()=>{
          const stroke='M-94 37Q-123-48-40-92L-52-106L29-103L8-94Q64-86 82-47Q30-91-36-62L-23-60Q-90-27-94 37Z';
          this.fill(stroke,color,ink,7);
          this.fill(stroke,this.shade);
          this.fill('M-96-18Q-78-76-14-82L-31-93L6-95Q-67-69-96-18Z',paper);
          this.spark(83,-38,8,18,color);
        });
      });
    }
    duo(cast,d) {
      const x=this.w*.48,y=this.h*.62;
      const first=aura[cast[0]], second=aura[cast[1]];
      if(!this.still && d>=-1.38 && d<-.41) {
        // Echo when the partner moves behind the lead, then clamp on the glowing palm.
        const echo=d<-.76, u=echo ? (d+1.38)/.32 : (d+.76)/.35;
        if(u<1) {
          const k=1-(1-u)**3;
          this.ctx.globalAlpha=Math.min(1,5*(1-u));
          this.coil(this.w*.54,this.h*(echo ? .78 : .83),echo?105*k:170-130*k,
            echo ? 28+65*k : 145-79*k,first,second);
          this.ctx.globalAlpha=1;
        }
      }
      // Two counter-rotating rings close on the palm and kick apart.
      if(d>=-.32&&d<.29&&!this.still) {
        const r=d<0 ? 70-d*570 : 74+d*1480;
        this.shock(x,y,-17+60*d,r,blue,second);
        this.shock(x,y,24-115*d,r*.91,yellow,first);
      }
      if(d>=-.03&&d<.22)this.speed(x,y,250,blue,Math.round(d*24));
      this.hit(this.w*.66,this.h*.67,d,-14,.91,blue,'#137dea');
    }
    trio(cast,d) {
      const [lead,right,left]=cast;
      const w=this.w,h=this.h,[hot,cold]=palettes[lead];
      // A quick left-right call and response. The finisher follows the lead weapon.
      for(const [i,side] of [-1,1].entries()){
        const u=(d+2.28-.66*i)/.22;
        if(u<0||u>=1||this.still)continue;
        this.pose(w*.5+side*w*(.43-u*.27),h*.53,-side*15,1-u*.54,()=>{
          this.fill('M-220-14L-23-4L56-17L241 6L16 13L-120 26L-42 11Z',aura[i?right:left],ink,6);
          this.spark(0,0,23,62,paper);
        });
      }
      if(!this.still && d>=-.91 && d<-.44) {
        const u=(d+.91)/.47, squeeze=Math.min(1,u*1.7);
        this.ctx.globalAlpha=Math.min(1,(1-u)*4);
        // The staff heads are on opposite sides. Keep the centre open for the lead's face.
        const [dx,dy]={
          sword:[-10,153], archer:[185,202], mage:[-184,-213], priest:[91+24*u,-168-53*u],
        }[lead];
        const x=w*.5+dx, y=h*.5+dy;
        this.coil(x,y,-145+160*u,56+77*(1-squeeze)**2+74*Math.max(0,u-.6),aura[left],aura[right]);
        if(u>.55)this.spark(x,y,5,85*Math.sin(Math.PI*(u-.55)/.45),hot);
        this.ctx.globalAlpha=1;
      }
      if(d<-.13||d>.42)return;
      const u=this.still ? .4 : Math.min(1,(d+.13)/.55);
      if(d<.24)this.speed(w*.51,h*.51,257,hot,Math.round(d*24));
      if(d<.31) {
        if(lead==='sword') {
          this.slash(w*.49,h*(.78-.48*u),14-27*u,.84+u,hot,red);
        } else if(lead==='archer') {
          this.slash(w*.49,h*.55,-27,1.12+u,hot,cold);
          this.spark(w*(.26+.65*u),h*(.77-.38*u),16,57,hot);
        } else if(lead==='priest') {
          this.coil(w*.56,h*.65,145*u,36+415*u*u,hot,cold);
          this.spark(w*.56,h*.65,10,108*(1-u),hot);
        } else {
          this.shock(w*.54,h*.5,16,68+u*456,hot,cold);
        }
      }
    }
    squad(d) {
      const w=this.w,h=this.h;
      // Each panel catches a stripe along its outer corner on the four solo beats.
      if(!this.still && d>=-1.28 && d<-.75) {
        for(const [i,color] of [red,yellow,aura.mage,aura.archer].entries()) {
          const u=(d+1.28-i*.1)/.23;
          if(u<0||u>=1)continue;
          const sx=i===0||i===3 ? 1 : -1, sy=i<2 ? 1 : -1;
          this.pose(sx>0?w:0,sy>0?h:0,0,1,()=>{
            this.ctx.scale(-sx*w/960,-sy*h/540);
            this.ctx.globalAlpha=Math.min(1,(1-u)*3);
            const cut='M0 0H437L197 20L245 32L94 39L43 91L32 71L0 254Z';
            this.fill(cut,color,ink,10);
            this.fill(cut,this.shade);
            this.fill('M0 0H257L69 21L25 62L18 47L0 149Z',paper);
            this.spark(41+254*u,34,-12,43*(1-u),color);
          });
        }
      }
      if(!this.still&&d>=-.82&&d<-.54) {
        const k=(d+.82)/.28;
        this.spark(w*.52,h*.51,10+36*k,44*Math.sin(k*Math.PI),yellow);
      }
      if(d<-.09||d>.38)return;
      const u=this.still ? .3 : Math.max(0,d/.38);
      if(!this.still) {
        for(let j=0;j<4;j++) {
          const color=[red,blue,yellow,'#bf47ff'][j];
          this.pose(w/2,h/2,90*j-4,1,()=>{
            this.ctx.translate(24+u*284,0);
            this.fill('M0-6L105-9L86-34L420-2L140-9L157 9L32 22Z',color,ink,6);
            this.fill('M0-3L112-6L99-22L350-6L121-14L132 3Z',paper);
          });
        }
      }
      this.hit(w*.5,h*.5,d+.035,-12,1.03,yellow,red);
    }
    rush(cast,t) {
      // Bursts of colour cut across the trailing edge as the camera swings behind the beasts.
      if (this.still || t<0 || t>=.44) return;
      const u=t/.44, w=this.w, h=this.h, n=cast.length;
      const colors=cast.map(cls=>aura[cls]);
      this.ctx.globalAlpha=Math.min(1,(1-u)*3);
      for(const side of [-1,1]){
        this.pose(w*.5,h*.5,side*(u*13-7),1,()=>{
          this.ctx.scale(side,side);
          for(let i=0;i<n;i++) {
            const s=(u-.045*i);
            if (s<0)continue;
            const x=w*(s*1.16-.58), y=h*(.28+i*.056);
            this.pose(x,y,-9,1,()=>{
              this.ctx.scale(.86,1-u*.76);
              this.fill('M-348 28Q-74-6 19-10L-21-18L213-6L77-2L98 8L38 3Z',colors[i],ink,4);
              this.fill('M-207 14L66-6L-2-6Z',paper);
            });
          }
        });
      }
      if(u<.7)this.speed(w*.54,h*.48,302,colors[0],Math.floor(t*24));
      this.ctx.globalAlpha=1;
    }
    // A pair of trailing strokes peeling off the merged weapon toward the lens.
    wake(lead,t) {
      const [hot,cold]=palettes[lead], c=this.ctx;
      for(const side of [-1,1]) {
        const u=(t-(side<0 ? .23 : .31))/.32;
        if(u<0||u>=1)continue;
        const fly=u*u, y=lead==='archer' ? .55+.31*fly : .56+.08*u;
        this.pose(this.w*(.5+side*(.13+.32*fly)),this.h*y,side*(lead==='archer'?29:-8),.52+u,()=>{
          c.scale(side,1);
          c.globalAlpha=Math.min(1,u*6,(1-u)*4);
          const shape=lead==='sword' ? 'M-87 8L15-20L6-11L190-44L76-5L84 4Z'
            : lead==='archer' ? 'M-70-4L88-53L53-14L180-42L-8 35L21-3Z'
            : 'M-68 0Q-12-74 74-35L40-35Q126-4 166 68Q133 35 72 25L99 48Q44 20-68 0Z';
          this.fill(shape,cold,ink,7);
          this.fill(shape,this.shade);
          this.fill('M-48 0L42-17L28-6L63-4L-6 9L12 0Z',hot,ink,3);
          this.spark(18,-8,-12,39*(1-u),hot);
        });
      }
    }
    fusion(lead,t) {
      if(this.still || t<0 || t>=.63)return;
      this.wake(lead,t);
      if(t>=.3)return;
      const [hot,cold]=palettes[lead], k=t/.3, x=this.w/2, y=this.h*.48;
      const radius=74+236*(1-(1-k)**2);
      this.ctx.globalAlpha=1-k*k;
      for(let i=0;i<8;i++) {
        const angle=45*i+(lead==='mage'?k*68:15);
        this.pose(x,y,angle,1,()=>{
          this.ctx.scale(1,lead==='sword' ? .45 : 1);
          this.pose(radius,0,0,1-.57*k,()=>{
            if (lead==='sword') {
              this.fill('M-49 3L26-13L86-4L20 12Z',hot,ink,5);
              this.fill('M-35 3L23-10L14 1Z',paper);
            } else if(lead==='archer') {
              this.fill('M-72 0L20-22L10-5L92-21L-19 24L-9 6Z',hot,ink,5);
            } else {
              this.fill('M-50-40Q27-53 59 44Q26 8 20 30Q18-5-50-40Z',cold,ink,6);
              this.fill('M-23-28Q18-23 29 8Z',hot);
            }
          });
        });
      }
      this.ctx.globalAlpha=1;
    }
    paint(cast,time,hit,fusion=-Infinity) {
      this.clear();
      const n=cast.length, lead=cast[0];
      const rushAt=n===3 ? 1.03 : .94;
      const blessing=n===1 && lead==='priest';
      const active=blessing ? hit<=0.16 || (fusion>=0 && fusion<.61)
        : n===1 ? hit<=.48 || (fusion>=0 && fusion<.63) : hit<=rushAt+.44;
      if(time<0 || !active || !this.layout())return;
      this.still=this.motion.matches;
      if(blessing) {this.blessing(hit,fusion);return;}
      if(n===1) {this.solo(lead,hit);this.fusion(lead,fusion);return;}
      if(time<2.2)this.gather(n,lead,time);
      if(n===2)this.duo(cast,hit);
      if(n===3)this.trio(cast,hit);
      if(n===4)this.squad(hit);
      this.rush(cast,hit-rushAt);
    }
  }
  customElements.define('attack-ink',AttackInk);
})();
