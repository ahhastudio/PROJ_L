// The file preview and the live WebGL preview paint the same transparent layer.
// All poses are keyed to the attack clock, including when paused or seeking.
(() => {
  const ink = '#160f26', paper = '#fffbe7', red = '#ff2756', blue = '#17edf8', yellow = '#ffda32';
  const palettes = {
    sword: [blue, '#4461ff'], archer: ['#bdfe28', '#00c685'],
    mage: ['#ffae09', '#ff2d63'], priest: [yellow, '#ff812b'],
  };
  // Hand-cut capitals. Side bearings are intentionally tight so adjacent outlines join.
  const shapes = {
    A: [78, 'M-6 100L25 0L67-5L79 100L48 103L47 83L28 85L23 100ZM34 61L46 59L44 23Z'],
    B: [76, 'M2 3Q68-16 72 16Q78 32 59 46Q81 50 74 74Q65 104 0 101L3 38L-1 42ZM32 18L31 40Q47 34 45 24Q44 17 32 18ZM30 59L29 80Q51 78 47 64Q46 57 30 59Z'],
    H: [82, 'M3 2L35-2L31 37L53 33L56-2L85-6L80 100L48 104L51 58L29 63L29 98L-4 103Z'],
    I: [32, 'M1 1L36-4L30 100L-3 102Z'],
    K: [79, 'M3 2L34-3L30 37L56-3L91-6L51 43L83 98L45 103L28 60L27 98L-4 105Z'],
    L: [66, 'M3 1L38-3L30 71L72 64L65 98L-3 104Z'],
    M: [107, 'M-4 104L6-3L40 2L53 49L75-4L108-1L105 100L74 103L78 43L53 95L43 95L29 47L26 99Z'],
    O: [81, 'M45-4C101-6 89 93 38 102C-16 111-10 5 45-4ZM43 21C27 25 20 85 38 78C53 72 60 17 43 21Z'],
    P: [72, 'M2 2C96-23 94 56 32 68L29 101L-4 106ZM33 20L31 46C53 37 52 16 33 20Z'],
    R: [78, 'M1 3C88-24 91 38 55 56L83 96L46 103L30 65L28 100L-4 106ZM32 19L30 44C52 36 51 14 32 19Z'],
    S: [76, 'M80 6L65 35Q53 14 36 24Q28 31 53 42C103 64 57 121-5 96L3 67Q25 86 41 72Q45 66 19 55C-15 40 11-21 80 6Z'],
    Z: [75, 'M-3 1L79-5L77 14L35 75L79 65L74 97L-6 104L-5 80L39 22L0 30Z'],
    '-': [48, 'M0 41L49 33L44 59L2 63Z'],
    '!': [40, 'M4-7L54-18L30 62L7 68ZM4 77L34 71L29 96L-3 101Z'],
  };
  const words = new Map();
  function lettering(word) {
    if (words.has(word)) return words.get(word);
    const path = new Path2D();
    let x = 0;
    for (let i = 0; i < word.length; ++i) {
      const [advance, d] = shapes[word[i]];
      const m = new DOMMatrix().translate(x, i%2 ? 3 : -2).skewX(-11).scale(1, i%2 ? .94 : 1.06);
      path.addPath(new Path2D(d), m);
      x += advance + 6;
    }
    const result = { path, width: x };
    words.set(word, result);
    return result;
  }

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
    // One drawing unit is a pixel of the 960x540 storyboard. Keep glyphs square on tall screens.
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
    word(label,width,hot,cold,split=1) {
      if (!this.letters) return;
      const c=this.ctx, {path,width:units}=lettering(label);
      c.save(); c.scale(width/units,width/units); c.translate(-units/2+6,-50);
      const face=c.createLinearGradient(0,0,0,103);
      face.addColorStop(0,paper); face.addColorStop(.46,paper);
      face.addColorStop(.47,hot); face.addColorStop(1,hot);
      const copy=(x,y,base,outline,w)=>{
        c.save(); c.translate(x,y); this.fill(path,base,outline,w); c.restore();
      };
      copy(7*split,12,ink,ink,21);
      copy(-6*split,-2,cold,cold,16);
      copy(3,6,cold,ink,14);
      this.fill(path,face,ink,12);
      c.clip(path,'evenodd'); c.fillStyle=this.shade;
      c.fillRect(-20,66,units+60,54); c.restore();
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
    // The small shock wave consists of two torn ellipses, behind the lettering.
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
    hit(x,y,t,angle,size,word,hot,cold) {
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
          const edge='M-122-32L-232-103L-107-68L-134-104L-51-68L-10-140L8-90L46-106L61-64L173-108L145-59L243-60L185-10L273 13L172 29L209 81L99 52L102 96L35 63L-28 132L-31 68L-160 108L-126 66L-227 54L-179 23L-289-18Z';
          if(this.letters) {
            this.fill(edge,cold,ink,15);
            this.fill(edge,this.shade);
            this.fill('M-185-39L-52-53L-16-106L24-38L142-88L105-46L205-44L148 5L208 40L72 27L-20 98L-49 41L-193 66L-153 19L-237-7Z',ink);
            this.word(word,word.length>6 ? 410 : 357,hot,cold);
          } else {
            this.shock(0,0,12,180+u*92,hot,cold);
            this.spark(0,0,21,100*(1-u),hot);
          }
        });
      });
      c.globalAlpha=1;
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
      const label={sword:'SLASH!',archer:'ZAP!',mage:'BOOM!'}[lead];
      const dir=lead==='archer'?-1:1;
      const scale=.58+.49*Math.min(1,u*6)-.14*k;
      this.pose(x+dir*w*(.14+.15*k),y-44-66*k,-13*dir,scale,()=>{
        this.word(label,lead==='archer'?238:312,hot,cold);
      });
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
    duo(d) {
      const x=this.w*.48,y=this.h*.62;
      // Two counter-rotating rings close on the palm and kick apart.
      if(d>=-.32&&d<.29&&!this.still) {
        const r=d<0 ? 70-d*570 : 74+d*1480;
        this.shock(x,y,-17+60*d,r,blue,'#2389fb');
        this.shock(x,y,24-115*d,r*.91,yellow,red);
      }
      if(d>=-.03&&d<.22)this.speed(x,y,250,blue,Math.round(d*24));
      this.hit(this.w*.66,this.h*.67,d,-14,.91,'BLAM!',blue,'#137dea');
    }
    sweep(lead,d,hot,cold) {
      if(d<0 || d>=.36 || !this.letters)return;
      const sword=lead==='sword', arrow=lead==='archer';
      const u=this.still ? .38 : d/.36;
      const slide=1-(1-u)**4;
      const tilt=sword ? 12-26*slide : arrow ? -24 : -8;
      const x=this.w*(sword ? .53-.23*slide : arrow ? .25+.2*slide : .39);
      const y=this.h*(.71-.09*slide);
      const c=this.ctx;
      c.globalAlpha=Math.min(1,(1-u)*4);
      this.pose(x,y,tilt,.6+.36*Math.min(1,u*7)-.14*u,()=>{
        const dir=sword ? -1 : 1;
        this.pose(0,0,0,1,()=>{
          c.scale(dir,1);
          const brush='M-444 62L-231 18L-385 16L-226-4L-272-12L-48-47L-111-67L75-49L186-92L132-40L240-31L151-3L207 24L30 33L63 49L-267 87L-178 49Z';
          this.fill(brush,cold,ink,9);
          this.fill(brush,this.shade);
          this.fill('M-413 30L-41-31L166-58L129-20L182-17L80 32L-209 62L-143 33Z',ink);
          this.fill('M-195 96L182 39L129 61ZM-365-17L-56-50L-231-21Z',paper,ink,4);
        });
        this.word(sword?'KRAK!':arrow?'ZIP!':'BOOM!',sword?332:306,hot,cold);
        this.spark(174*dir,-45,-16,31*(1-u),yellow);
      });
      c.globalAlpha=1;
    }
    trio(lead,d) {
      const w=this.w,h=this.h,[hot,cold]=palettes[lead];
      // A quick left-right call and response. The finisher follows the lead weapon.
      for(const [i,side] of [-1,1].entries()){
        const u=(d+2.28-.66*i)/.22;
        if(u<0||u>=1||this.still)continue;
        this.pose(w*.5+side*w*(.43-u*.27),h*.53,-side*15,1-u*.54,()=>{
          this.fill('M-220-14L-23-4L56-17L241 6L16 13L-120 26L-42 11Z',i?blue:yellow,ink,6);
          this.spark(0,0,23,62,paper);
        });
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
        } else {
          this.shock(w*.54,h*.5,16,68+u*456,hot,cold);
        }
      }
      this.sweep(lead,d+.02,lead==='sword' ? yellow : hot,lead==='sword' ? red : cold);
    }
    squad(d) {
      const w=this.w,h=this.h;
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
      this.hit(w*.5,h*.5,d+.035,-12,1.03,'KA-BOOM!',yellow,red);
    }
    rush(n,lead,t) {
      // Bursts of colour cut across the trailing edge as the camera swings behind the beasts.
      if (this.still || t<0 || t>=.44) return;
      const u=t/.44, w=this.w, h=this.h;
      const colors=n===4 ? [red,blue,yellow,'#ac62ff'] : [blue,yellow,palettes[lead][0]];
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
    fusion(lead,t) {
      if(this.still || t<0 || t>=.3)return;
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
    paint(n,lead,time,hit,letters=true,fusion=-Infinity) {
      this.clear();
      const rushAt=n===3 ? 1.03 : .94;
      const active=n===1 ? hit<=.48 || (fusion>=0 && fusion<.3) : hit<=rushAt+.44;
      if(time<0 || !active || !this.layout())return;
      this.letters=letters;
      this.still=this.motion.matches;
      if(n===1) {this.solo(lead,hit);this.fusion(lead,fusion);return;}
      if(time<2.2)this.gather(n,lead,time);
      if(n===2)this.duo(hit);
      if(n===3)this.trio(lead,hit);
      if(n===4)this.squad(hit);
      this.rush(n,lead,hit-rushAt);
    }
  }
  customElements.define('attack-ink',AttackInk);
})();
