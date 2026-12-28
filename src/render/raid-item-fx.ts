import * as THREE from 'three';

// 지면에 평행한 만화 효과. 물건·탄·물방울을 한 장의 텍스처와 한 번의 그리기로 묶는다.
const tiles = [
  'pillow', 'trail', 'puff', 'alarm',
  'shock', 'sound', 'wind', 'water',
  'ripple', 'cotton', 'feather', 'leaf',
  'jet', 'splash', 'bolt', 'bump', 'shadow',
  'flame', 'spark', 'sigil', 'orb', 'crater', 'smoke', 'blastRing', 'tracer', 'wave',
  'flash', 'spray', 'stain', 'firePuff', 'ashPuff',
] as const;
const COLS = 4, ROWS = Math.ceil(tiles.length / COLS), TILE = 160;
type Tile = typeof tiles[number];
const CAPACITY = 512;
let atlas: THREE.CanvasTexture | undefined;

function artwork() {
  const canvas = document.createElement('canvas');
  canvas.width = COLS * TILE;
  canvas.height = ROWS * TILE;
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
    g.translate((i % COLS + .5) * TILE, (Math.floor(i / COLS) + .5) * TILE);
    g.scale(TILE / 204, TILE / 204);
    switch (tile) {
      case 'tracer': {
        const grad = g.createLinearGradient(-98,0,98,0);
        const edge = '#873512', core = '#ffc433';
        for (const sign of [-1,1]) {
          grad.addColorStop(.5 + sign*.5, core+'00');
          grad.addColorStop(.5 + sign*.26, edge+'76');
          grad.addColorStop(.5 + sign*.17, edge);
          grad.addColorStop(.5 + sign*.14, core);
          grad.addColorStop(.5 + sign*.07, white);
        }
        g.fillStyle = grad;
        g.fillRect(-99,-99,198,198);
        break;
      }
      case 'firePuff':
      case 'ashPuff': {
        // 외곽은 짙은 그을음, 안쪽은 뜨거운 두 면으로 나눠 폭발 뒤 연기까지 이어지게 한다.
        const hot = tile === 'firePuff';
        draw(new Path2D('M-77 13 Q-105 -30 -55 -51 Q-44 -86 -15 -71 Q22 -106 52 -59 Q90 -56 81 -13 Q105 15 68 44 Q55 88 15 68 Q-23 99 -51 59 Q-94 59 -77 13Z'),
          hot ? '#ed3c16' : '#514054', hot ? '#7e202b' : '#35273b', 7);
        g.fillStyle = hot ? '#ff9416' : '#9c6c60';
        g.fill(new Path2D('M-70 6 Q-87 -30 -47 -42 Q-41 -77 -9 -60 Q27 -92 42 -48 Q80 -46 66 -10 Q87 26 47 40 Q53 20 28 19 Q-1 55 -32 20 Q-51 49 -70 6Z'));
        g.fillStyle = hot ? '#ffe354' : '#e6b681';
        g.fill(new Path2D('M-57 4 Q-67 -35 -27 -32 Q-3 -62 14 -33 Q59 -50 55 -3 Q35 -17 17 -1 Q-4 24 -24 -4 Q-46 -15 -57 4Z'));
        if (hot) {
          g.fillStyle = '#fffbd2';
          g.fill(new Path2D('M-47 -1 Q-12 -25 6 -6 Q45 -24 59 15 Q43 4 39 28 Q13 65 -15 34 Q-46 47 -47 -1Z'));
        }
        break;
      }
      case 'flame': {
        // 분사 방향은 그림의 위. 투명한 틈을 남겨 아래 무리가 보이게 한다.
        draw(new Path2D('M-4 94 C-17 45 -74 34 -48 -18 L-32 9 Q-44 -40 -19 -76 L-10 -34 8 -94 Q15 -64 38 -40 L42 -68 C84 12 14 59 -4 94Z'), '#ff5315','#9e2222',7);
        draw(new Path2D('M0 83 C-10 46 -44 22 -27 -4 L-13 19 4 -63 Q16 -8 32 -26 C47 12 12 37 0 83Z'), '#ffca20','#ff9321',6);
        draw(new Path2D('M-2 74 L-12 12 1 22 7 -17 Q29 16 -2 74Z'),white,white,2);
        break;
      }
      case 'flash': {
        const glow = g.createRadialGradient(0,0,0,0,0,98);
        glow.addColorStop(0, '#ffffff');
        glow.addColorStop(.23, '#ffffedff');
        glow.addColorStop(.39, '#fff895ee');
        glow.addColorStop(.6, '#ffc12692');
        glow.addColorStop(1, '#ff790000');
        g.fillStyle = glow;
        g.fillRect(-99,-99,198,198);
        break;
      }
      case 'spray':
      case 'stain': {
        // 1장에 작은 핏방울을 모은다. 위쪽으로 긴 꼬리와 불규칙한 흩뿌림.
        const wet = tile === 'spray';
        if (!wet) {
          draw(new Path2D('M-44 18 Q-60 -8 -32 -14 L-52 -43 -10 -26 Q3 -35 13 -18 L46 -38 33 -8 Q58 18 15 28 L-7 49 -16 30Z'), '#8f1b32','#56162c',5);
        }
        for (let j=0; j<19; j++) {
          const a = j*2.4, r = 39 + 37*Math.abs(Math.sin(7.12*j));
          const drop = new Path2D();
          drop.ellipse(Math.sin(a)*r, -Math.cos(a)*r, 2+j%5, (wet ? 10 : 5)+j%7, a, 0, Math.PI*2);
          draw(drop, wet ? (j%3 ? '#ed3035' : '#ff7050') : '#a71932', '#591126', wet ? 4 : 3);
        }
        break;
      }
      case 'spark':
        draw(new Path2D('M0 -89 L16 -18 75 -29 29 4 42 48 5 24 -12 84 -19 27 -76 39 -36 -5 -68 -45 -17 -26Z'),white,'#ff8636',9);
        break;
      case 'sigil':
        for(let j=0;j<8;j++) {
          g.rotate(Math.PI/4);
          const arc = new Path2D(); arc.arc(0,0,87,.063,.72);
          line(arc,'#fff49b',3,'#723293');
          draw(new Path2D('M79 0 L87 -5 95 0 87 5Z'),white,'#e29a27',2);
        }
        break;
      case 'orb':
        draw(new Path2D('M0 -87 Q20 -24 73 0 Q18 21 0 87 Q-18 21 -73 0 Q-20 -24 0 -87Z'),'#ffd448','#663383',12);
        draw(new Path2D('M0 -44 L13 -12 42 0 13 12 0 44 -13 12 -42 0 -13 -12Z'),white,white,4);
        break;
      case 'crater': {
        const heat = g.createRadialGradient(0,0,8,0,0,93);
        heat.addColorStop(0,'#261627ce'); heat.addColorStop(.58,'#351b29de');
        heat.addColorStop(.73,'#653132c8'); heat.addColorStop(1,'#7b332000');
        g.fillStyle = heat;
        g.fillRect(-95,-95,190,190);
        for(let j=0;j<42;j++) {
          g.rotate(2.4);
          const d = 41 + 26*Math.sin(j*13);
          g.fillStyle = j%4 ? '#311c27a8' : '#a74624b3';
          g.beginPath(); g.ellipse(0,d,1+j%4,5+j%15,.22,0,Math.PI*2); g.fill();
        }
        break;
      }
      case 'smoke': {
        for(let j=0;j<7;j++) {
          const x = 38*Math.cos(j*2.4), y = 38*Math.sin(j*2.4);
          const puff = g.createRadialGradient(x,y,4,x,y,53);
          puff.addColorStop(0,'#f7ebcfaa'); puff.addColorStop(.68,'#6e53648c'); puff.addColorStop(1,'#3f374500');
          g.fillStyle = puff;
          g.fillRect(x-53,y-53,106,106);
        }
        break;
      }
      case 'blastRing':
        for(let j=0;j<13;j++){
          g.rotate(Math.PI*2/13);
          draw(new Path2D('M-16 -70 Q0 -81 17 -70 L3 -67 0 -55 -4 -68Z'),white,'#ff9922',3);
        }
        break;
      case 'wave':
        for (let j=0;j<3;j++) {
          const arc = new Path2D(); arc.arc(0,0,54+13*j,3.72,5.7);
          line(arc, j===2 ? white : '#74eeff',5,'#176cb8');
        }
        break;
      case 'shadow': {
        const shade = g.createRadialGradient(0, 0, 28, 0, 0, 92);
        shade.addColorStop(0, '#211631');
        shade.addColorStop(.72, '#211631ba');
        shade.addColorStop(1, '#21163100');
        g.fillStyle = shade;
        g.fillRect(-94, -94, 188, 188);
        break;
      }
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
      case 'cotton':
        draw(new Path2D('M-74 18 Q-96 -18 -58 -33 C-59 -70 -24 -79 -6 -60 Q27 -91 53 -50 Q94 -43 74 -7 C101 32 59 55 38 51 Q8 86 -22 62 Q-70 76 -74 18Z'), '#a6caf9', ink, 10);
        draw(new Path2D('M-69 9 Q-88 -18 -51 -24 Q-47 -68 -11 -49 Q22 -81 49 -39 Q79 -43 65 -9 Q79 22 39 28 Q17 52 -4 35 Q-45 53 -43 21Z'), white, white, 3);
        break;
      case 'feather':
        draw(new Path2D('M-44 56 Q-71 28 -51 -22 L-37 -9 L-42 -43 Q-9 -90 62 -79 Q69 -49 48 -9 L18 4 L39 4 Q17 50 -44 56Z'), white, ink, 12);
        line(new Path2D('M-69 78 Q-28 46 25 -38'), '#9bcceb', 7);
        break;
      case 'leaf':
        draw(new Path2D('M-46 68 Q-88 -34 56 -80 Q83 60 -46 68Z'), '#a8f87a', '#0a494a', 14);
        line(new Path2D('M-49 73 L28 -36'), '#247451', 4, '#247451');
        break;
      case 'bolt':
        draw(new Path2D('M-5 -82 56 -68 13 -8 46 -10 -46 83 -20 15 -54 18Z'), gold, ink, 14);
        draw(new Path2D('M0 -69 29 -61 -29 4Z'), white, white, 2);
        break;
      case 'bump':
        draw(new Path2D('M-78 49 -70 -18 -37 9 -30 -69 6 -8 54 -63 49 4 83 -3 47 60Z'), gold, ink, 11);
        draw(new Path2D('M-55 41 -27 21 -21 -19 6 17 34 -19 29 31 54 20 35 52Z'), white, white, 2);
        break;
      case 'wind':
        line(new Path2D('M-10 85 Q-51 11 -28 -44 C-8 -96 57 -77 39 -35 Q27 -15 10 -32'), '#81ffe2', 18, '#145664');
        line(new Path2D('M10 62 Q-8 25 -2 0 M48 39 L60 7'), white, 9, '#137467');
        break;
      case 'jet':
        draw(new Path2D('M-9 86 Q-39 56 -32 2 Q-32 -59 9 -84 Q-5 -26 25 34 Q43 85 -9 86Z'), '#37afff', '#165f9e', 8);
        draw(new Path2D('M-8 67 Q-34 11 -2 -53 Q-14 -9 12 60Z'), '#e0ffff', white, 3);
        break;
      case 'splash':
        line(new Path2D('M-78 27 Q-45 -14 -13 -8 M9 -9 Q55 -9 77 24 M-54 47 Q0 73 55 44'), sky, 9, '#185ea3');
        draw(new Path2D('M-44 16 Q-99 -59 -37 -19 L-29 -54 Q-24 -76 -11 -52 L1 -22 Q56 -90 32 -18 Q84 -43 43 10Z'), white, '#1583c9', 9);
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

  constructor(root: THREE.Object3D, order = 5) {
    const index: number[] = [];
    for(let i=0;i<CAPACITY*4;i+=4) index.push(i,i+1,i+2,i,i+2,i+3);
    this.geometry.setIndex(index);
    this.geometry.setAttribute('position',this.positions.setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('uv',this.uv.setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('color',this.tint.setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(this.geometry,new THREE.MeshBasicMaterial({
      map:atlas ??= artwork(), transparent:true, vertexColors:true, depthWrite:false, fog:false,
    }));
    this.mesh.renderOrder=order;
    this.mesh.frustumCulled=false;
    this.mesh.visible=false;
    root.add(this.mesh);
  }

  get remaining() { return CAPACITY - this.count; }

  private readonly corner = new THREE.Vector3();

  // 비행 꼬리는 앞뒤 높이차를 주고, 작은 불꽃과 물방울은 카메라를 향한다.
  put(tile: Tile, x: number, y: number, height: number, w: number, h: number, facing: number, alpha = 1, rise = 0, eye?: THREE.Quaternion, towardEye = 0) {
    if(alpha <= .01 || this.count >= CAPACITY)return;
    const id=tiles.indexOf(tile), c=Math.cos(facing), s=Math.sin(facing);
    for(let i=0;i<4;i++){
      const j=this.count*4+i, u=i===1||i===2 ? 1 : 0, v=i>=2 ? 1 : 0;
      const dx=(u-.5)*w, dy=(v-.5)*h;
      if (eye) {
        const p = this.corner.set(dx*c+dy*s,dy*c-dx*s,towardEye).applyQuaternion(eye);
        this.positions.setXYZ(j,x+p.x,height+p.y,-y+p.z);
      } else {
        this.positions.setXYZ(j,x+dx*c+dy*s,height+(v-.5)*rise,-y+dx*s-dy*c);
      }
      this.uv.setXY(j,(id%COLS+u)/COLS,(ROWS-1-Math.floor(id/COLS)+v)/ROWS);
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
