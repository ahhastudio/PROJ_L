import * as THREE from 'three';

// 지면에 평행한 만화 효과. 물건·탄·물방울을 한 장의 텍스처와 한 번의 그리기로 묶는다.
const tiles = ['pillow','trail','puff','alarm','shock','sound','wind','water','ripple'] as const;
type Tile = typeof tiles[number];
const CAPACITY = 256;

function artwork() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 576;
  const g = canvas.getContext('2d')!;
  const ink = '#2a2147', sky = '#6fe9ff', gold = '#ffbc29', white = '#ffffef';
  g.lineJoin = g.lineCap = 'round';
  function draw(path: Path2D, fill: string, outline = ink, width = 7) {
    g.strokeStyle = outline; g.lineWidth = width; g.stroke(path);
    g.fillStyle = fill; g.fill(path);
  }
  function line(path: Path2D, color: string, width: number, border = ink) {
    g.strokeStyle = border; g.lineWidth = width + 6; g.stroke(path);
    g.strokeStyle = color; g.lineWidth = width; g.stroke(path);
  }
  for (const [i,tile] of tiles.entries()) {
    g.save();
    g.translate(i%3*192+96,Math.floor(i/3)*192+96);
    switch (tile) {
      case 'pillow':
        draw(new Path2D('M-78 -56 Q-24 -42 57 -74 Q85 -83 69 -47 Q56 -2 80 42 Q91 63 62 57 Q5 46 -58 77 Q-87 85 -72 53 Q-58 5 -82 -35 Q-91 -53 -78 -56Z'), '#90baff', ink, 12);
        draw(new Path2D('M-72 -48 Q-8 -40 64 -68 Q48 -28 67 32 Q2 25 -62 59 Q-48 4 -72 -48Z'), white, white, 2);
        draw(new Path2D('M0 -35 L12 -13 36 -14 17 4 26 27 1 17 -19 33 -17 7 -39 -5 -14 -11Z'),gold,'#824838',4);
        break;
      case 'trail':
        draw(new Path2D('M-40 -80 Q-5 -94 40 -80 L0 84Z'),white,'#5285df',8);
        for (const x of [-64,64]) draw(new Path2D('M'+x+' -70 l9 1 -5 95Z'),sky,'#2468b3',3);
        break;
      case 'puff':
      case 'alarm': {
        const rays = new Path2D();
        for(let j=0;j<20;j++){
          const a=j*Math.PI/10, r=j%2 ? 42 : j%4 ? 85 : 72;
          rays.lineTo(Math.sin(a)*r, Math.cos(a)*r);
        }
        rays.closePath();
        draw(rays,tile==='alarm' ? '#ff5722' : sky,ink,9);
        g.scale(.69,.69); draw(rays,tile==='alarm' ? gold : white,white,4);
        break;
      }
      case 'sound':
        for(let j=0;j<2;j++){
          g.scale(-1,1);
          line(new Path2D('M48 -39 Q78 0 48 39 M64 -56 Q105 0 64 56'),gold,10);
        }
        break;
      case 'wind':
        line(new Path2D('M-15 82 Q-52 15 -29 -48 C-7 -100 55 -77 38 -36 Q27 -13 6 -34 M16 52 Q5 22 9 5'),white,10,'#177699');
        break;
      case 'water':
        draw(new Path2D('M0 84 Q-83 -64 0 -80 Q83 -64 0 84Z'),sky,'#16498b',12);
        line(new Path2D('M-18 -36 Q-19 -55 -4 -58'),white,10,white);
        break;
      case 'ripple':
      case 'shock':
        for(let j=0;j<4;j++){
          g.rotate(Math.PI/2);
          const arc=new Path2D();
          arc.arc(0,0,81,.04,1.46);
          line(arc,tile==='shock'? gold : white,9,tile==='shock' ? '#9a3729' : '#3686cd');
        }
        break;
    }
    g.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export class RaidItemFx {
  private readonly geometry = new THREE.BufferGeometry();
  private readonly positions = new THREE.BufferAttribute(new Float32Array(CAPACITY*12),3);
  private readonly uv = new THREE.BufferAttribute(new Float32Array(CAPACITY*8),2);
  private readonly tint = new THREE.BufferAttribute(new Float32Array(CAPACITY*16),4);
  private count = 0;
  private readonly mesh: THREE.Mesh;

  constructor(root: THREE.Group) {
    const index: number[] = [];
    for(let i=0;i<CAPACITY*4;i+=4) index.push(i,i+1,i+2,i,i+2,i+3);
    this.geometry.setIndex(index);
    this.geometry.setAttribute('position',this.positions.setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('uv',this.uv.setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('color',this.tint.setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(this.geometry,new THREE.MeshBasicMaterial({
      map:artwork(), transparent:true, vertexColors:true, depthWrite:false, fog:false,
    }));
    this.mesh.renderOrder=5;
    this.mesh.frustumCulled=false;
    this.mesh.visible=false;
    root.add(this.mesh);
  }

  put(tile: Tile, x: number, y: number, height: number, w: number, h: number, facing: number, alpha = 1) {
    if(alpha <= .01 || this.count >= CAPACITY)return;
    const id=tiles.indexOf(tile), c=Math.cos(facing), s=Math.sin(facing);
    for(let i=0;i<4;i++){
      const j=this.count*4+i, u=i===1||i===2 ? 1 : 0, v=i>=2 ? 1 : 0;
      const dx=(u-.5)*w, dy=(v-.5)*h;
      this.positions.setXYZ(j,x+dx*c+dy*s,height,-y+dx*s-dy*c);
      this.uv.setXY(j,(id%3+u)/3,(2-Math.floor(id/3)+v)/3);
      this.tint.setXYZW(j,1,1,1,alpha);
    }
    this.count++;
  }

  flush() {
    this.mesh.visible=this.count>0;
    this.geometry.setDrawRange(0,this.count*6);
    if(this.count) this.positions.needsUpdate=this.uv.needsUpdate=this.tint.needsUpdate=true;
    this.count=0;
  }
}
