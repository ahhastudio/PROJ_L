// Animated expression layer in the 256px coordinates of each resting portrait.
// The sockets follow the tilt of the original head. Keep the goggles, moustache,
// bandage, nose, rollers and stubble clear of the moving features.
import type { ClassId } from '../sim/types';

type G = CanvasRenderingContext2D;
type Point = [number, number];
interface Features {
  eyes: [Point, Point]; radius: number; brow: string; mouth?: Point;
  browMask?: string;
}

const FACE: Record<ClassId, Features> = {
  sword: { eyes: [[95,140],[157,133]], radius: 17, brow: '#6d4025', mouth: [130,170],
    browMask: 'M72 116Q97 101 113 103L117 114 111 123 73 128Z M131 101Q152 96 181 102L186 118 131 117Z' },
  archer: { eyes: [[96,141],[157,134]], radius: 17.5, brow: '#954227', mouth: [130,170] },
  mage: { eyes: [[96,137],[155,131]], radius: 15, brow: '#dbd7e0',
    browMask: 'M74 109L114 97 119 110 116 122 74 123Z M129 97Q147 93 180 99L180 114 130 111Z' },
  priest: { eyes: [[89,149],[157,140]], radius: 16.5, brow: '#37222b', mouth: [129,178],
    browMask: 'M66 127Q92 110 108 114L112 127 67 136Z M128 107Q147 104 177 110L183 123 127 124Z' },
};
const INK = '#321d24';
const oval = (g: G, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient) => {
  g.beginPath(); g.ellipse(x,y,rx,ry,0,0,Math.PI*2); g.fillStyle = fill; g.fill();
};

// Match the round, half-lidded eyes on the 3D characters. The lids move inside
// the socket until the eyes squeeze shut at the peak of exertion.
function eye(g: G, id: ClassId, side: number, heat: number, push: number, pinch: number): void {
  const f = FACE[id], [x,y] = f.eyes[side < 0 ? 0 : 1], r = f.radius;
  g.save();
  g.translate(x,y); g.rotate(-.11); g.scale(side,1);
  g.lineCap = g.lineJoin = 'round';
  const close = Math.min(1, pinch + push * .34);
  const lid = (r - 2) * (.19 + .78 * close - .24 * push);
  const radius = r - 1;
  const span = Math.sqrt(Math.max(0, radius * radius - lid * lid));
  if (close < .78) {
    // The pupil disappears under the eyelid, never on top of it.
    g.save();
    g.beginPath(); g.arc(0,0,radius,0,Math.PI*2); g.clip();
    g.fillStyle = '#fffaf0'; g.fillRect(-r,lid,2*r,r);
    oval(g,-1,lid-1.5,7.8,8.5,INK);
    g.fillStyle = `rgb(${222 + 6*heat},${155-56*heat},${112-37*heat})`;
    g.fillRect(-r,-r,2*r,r+lid);
    g.restore();
    g.beginPath(); g.arc(0,0,radius,0,Math.PI*2);
    g.strokeStyle = INK; g.lineWidth = 2.6; g.stroke();
    g.beginPath(); g.moveTo(-span,lid); g.lineTo(span,lid);
  } else {
    // A compressed fold instead of another half-open eye.
    g.beginPath(); g.moveTo(r-1,-5); g.quadraticCurveTo(0,1,2-r,3);
    g.quadraticCurveTo(3,4,r,9);
  }
  if (id === 'archer') {
    const u = close < .78 ? span : r, v = close < .78 ? lid : -5;
    g.moveTo(u-2,v); g.lineTo(u+5,v-5);
    g.moveTo(u-3,v); g.lineTo(u+6,v);
  }
  g.strokeStyle = INK; g.lineWidth = close < .78 ? 3.6 : 4.8; g.stroke();
  g.beginPath(); g.moveTo(-9,17); g.quadraticCurveTo(1,22,11,16);
  g.lineWidth = 2; g.strokeStyle = '#963e37a8'; g.stroke();

  if (id !== 'archer') {
    const inner = -27 + push*13 - pinch*2;
    const outer = -20 - push*5 + pinch*7;
    g.beginPath(); g.moveTo(-17,inner); g.quadraticCurveTo(-3,-27+pinch*3,17,outer);
    g.strokeStyle = INK; g.lineWidth = 10; g.stroke();
    g.strokeStyle = f.brow; g.lineWidth = 6.5; g.stroke();
  }
  g.restore();
}

function lips(g: G, [x,y]: Point, strain: number, push: number, puff: number): void {
  g.save(); g.translate(x,y); g.rotate(-.1);
  const w = 11 + 4*push + strain*(2-4*puff);
  const gap = 5*push + strain*(5+11*puff);
  g.lineJoin = g.lineCap = 'round';
  g.beginPath(); g.moveTo(-w,1);
  g.bezierCurveTo(-w+1,-3-gap*.54,w-2,-4-gap*.54,w,0);
  g.bezierCurveTo(w+1,1+gap*.79,-w+1,1+gap*.81,-w,1);
  g.fillStyle = '#60202b'; g.fill();
  g.save(); g.clip();
  g.fillStyle = '#fff9e8'; g.fillRect(-w,-14,2*w,11+5*push-2*strain);
  g.restore();
  g.strokeStyle = INK; g.lineWidth = 3.4; g.stroke();
  g.restore();
}

function sweat(g: G, x: number, y: number, size: number): void {
  if (size < .07) return;
  g.save(); g.translate(x,y); g.scale(size,size);
  const drop = new Path2D('M0 -11C-3 -5 -7 -2 -6 3Q-5 9 0 9T6 3Q6 -2 0 -11Z');
  g.fillStyle = '#77ddff'; g.fill(drop);
  g.strokeStyle = '#44283a'; g.lineWidth = 2.8; g.stroke(drop);
  oval(g,-2,1,1.7,2.9,'#fff'); g.restore();
}

export function exertion(g: G, id: ClassId, flush: HTMLImageElement, heat: number,
                         push: number, strain: number, puff: number, phase: number): void {
  g.clearRect(0,0,256,256);
  const f = FACE[id];
  // The flush map follows skin only, including the ears but not the hair or clothes.
  const tint = heat * .66;
  g.save();
  const skin = g.createLinearGradient(118,105,134,182);
  skin.addColorStop(0,'#f7b986'); skin.addColorStop(.55,'#eaad82'); skin.addColorStop(1,'#d89a78');
  g.fillStyle = skin;
  if (f.browMask) g.fill(new Path2D(f.browMask));
  for (const [x,y] of f.eyes) {
    oval(g,x,y,f.radius+4.5,f.radius+3.8,skin);
    if (id === 'archer') oval(g,x+(x<125?-17:17),y+1,13,9,skin);
  }
  if (f.mouth) oval(g,...f.mouth,16,7,skin);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = `rgba(236,55,34,${tint*.91})`; g.fillRect(0,0,256,256);
  g.globalCompositeOperation = 'destination-over';
  g.globalAlpha = tint;
  if (flush.naturalWidth) {
    g.drawImage(flush,0,0,256,256);
    // Let the flush stop at the jaw, without tinting the arms below it.
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'destination-in';
    const jaw = g.createLinearGradient(0,175,0,209);
    jaw.addColorStop(0,'#000'); jaw.addColorStop(1,'transparent');
    g.fillStyle = jaw; g.fillRect(0,0,256,256);
  }
  g.restore();
  const pinch = Math.min(1, strain * (.27+.82*puff));
  for (const side of [-1,1]) {
    const [x,y] = f.eyes[side<0?0:1];
    g.save(); g.translate(x+side*13,y+18); g.scale(1.5,1);
    const cheek = g.createRadialGradient(0,0,2,0,0,21);
    cheek.addColorStop(0,'#e7281c'); cheek.addColorStop(1,'#ec382300');
    g.globalAlpha = Math.min(.52,heat*.58);
    oval(g,0,0,21,21,cheek);
    g.restore();
    eye(g,id,side,heat,push,pinch);
  }
  if (f.mouth) lips(g,f.mouth,strain,push,puff);
  const [[lx,ly],[rx,ry]] = f.eyes;
  sweat(g,rx+32,ry-5+9*puff,Math.min(1.2, (heat-.18)*2.2));
  sweat(g,lx-29,ly-6+6*puff,Math.min(.85,(heat-.55)*2.2));
  // A small pale breath leaves the mouth on the downbeat. The mage exhales
  // through the side of his whiskers, which cover his mouth.
  const t = (phase-.32)/.59;
  if (strain > .47 && t > 0 && t < 1) {
    g.save();
    g.translate((f.mouth ? 149 : 174)+59*t,(f.mouth?.[1] ?? 173)+6-20*t*t);
    g.scale(.37+.85*t,.37+.85*t);
    g.globalAlpha = Math.min(1,(strain-.47)*3)*Math.sin(Math.PI*t);
    const mist = new Path2D('M-18 1Q-12 0 -9 -4C-13 -15 -1 -20 5 -13C10 -23 26 -15 22 -5C33 2 24 15 14 10C10 18 -4 13 -3 7Z');
    g.fillStyle = '#fffdf3'; g.fill(mist);
    g.strokeStyle = '#6c4342'; g.lineWidth = 2.2; g.stroke(mist);
    g.restore();
  }
}
