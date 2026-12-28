// 원본 Face의 입·수염과 순간 표정은 유지하고, 평소와 행군용 눈매만 종마다 한 번 그린다.
import * as THREE from 'three';
import { FACES } from './face';
import { EYE_COUNT as EYES } from './monster-build';

const palette: Record<string, [number, number, string, string]> = {
  goblin: [ .20, .125, '#fff096', '#304a18' ],
  orc: [ .155, .091, '#fffae6', '#342c22' ],
  demon: [ .18, .11, '#ffe878', '#490e1b' ],
  skeleton: [ .20, .135, '#342634', '#786854' ],
  golem: [ .20, .11, '#8cf4ff', '#526e3e' ],
  knight: [ .17, .10, '#fffdf6', '#8c5c30' ],
};

const sheets = new Map<string, THREE.CanvasTexture>();
const W = 256, H = 192, COLS = FACES.length;
const ink = '#251827';

export function eyeCell(eyes: number, marching: boolean): number {
  return (marching ? EYES : 0) + eyes;
}

function draw(g: CanvasRenderingContext2D, type: string, variant: number, attack: boolean) {
  const [gap, radius, white, brow] = palette[type];
  g.lineJoin = g.lineCap = 'round';
  for (const side of [-1, 1]) {
    g.save();
    g.translate(W*(.5 + side*gap/.9), H*(1-.365/.675));
    g.scale(side*W*radius/.9, H*radius/.675);
    // 둥근 눈, 실눈, 치켜뜬 눈, 한쪽 눈썹을 든 눈, 반쯤 감긴 눈.
    const raised = variant === 4 && side === 1;
    const wide = variant === 1 || raised;
    const slit = variant === 2, glare = variant === 3;
    const angle = wide ? -.06 : slit ? .05 : glare ? .48 : variant === 4 ? .25 : -.12;
    const lid = (wide ? -1.04 : slit ? -.06 : glare ? -.21 : variant === 4 ? -.1 : .014) + (attack ? .06 : 0);
    const h = wide ? 1.04 : slit ? .38 : glare ? .77 : .87;
    g.rotate(-angle);
    g.beginPath();
    g.rect(-1.2,lid-.15,2.4,2.4);
    g.clip();
    g.beginPath();
    g.ellipse(0,0,1.04,h,0,0,Math.PI*2);
    g.fillStyle = ink;
    g.fill();
    g.beginPath();
    g.ellipse(0,0,.91,h-.124,0,0,Math.PI*2);
    g.clip();
    g.beginPath();
    g.rect(-1.15,lid,2.3,2.2);
    g.clip();
    g.fillStyle = white;
    g.fillRect(-1,lid,2,2.2);
    const pupil = (wide ? .305 : slit ? .17 : glare ? .29 : .32) * (type==='skeleton' ? 1.2 : 1);
    const cx = variant===4 ? -.28 : -.1, cy = wide ? 0 : slit ? .07 : glare ? .09 : .24;
    g.fillStyle = type==='skeleton' ? '#9fffe3' : ink;
    g.beginPath(); g.arc(cx,cy,pupil,0,Math.PI*2); g.fill();
    g.fillStyle = '#fffdf1';
    g.beginPath(); g.arc(cx-.10*side,cy-.075,.085,0,Math.PI*2); g.fill();
    g.restore();

    g.save();
    g.translate(W*(.5+side*gap/.9),H*(1-.365/.675));
    g.scale(side*W*radius/.9,H*radius/.675);
    const lift = (wide ? 1.41 : glare ? .76 : slit ? .72 : .95) - (attack ? .08 : 0);
    const slope = (wide ? -.12 : slit ? .04 : glare ? .47 : variant===4 ? .33 : -.19) + (attack ? .14 : 0);
    g.beginPath();
    g.moveTo(-.82,-lift+slope);
    g.quadraticCurveTo(.18,-lift-(wide ? .48 : .11),.98,-lift-slope);
    g.strokeStyle=ink; g.lineWidth=.46; g.stroke();
    g.strokeStyle=brow; g.lineWidth=.23; g.stroke();
    g.restore();
  }
}

/** 원본 UV 한 칸의 폭은 1/6이다. 윗줄은 평소, 아랫줄은 진격 중의 얼굴. */
export function eyeSheet(type: string, source: THREE.Texture): THREE.CanvasTexture | undefined {
  if (!palette[type] || !source.image || typeof document === 'undefined') return;
  const existing = sheets.get(type);
  if (existing) return existing;
  const canvas = document.createElement('canvas');
  canvas.width = W*EYES;
  canvas.height = H*2;
  const g = canvas.getContext('2d')!;
  const image = source.image as HTMLImageElement;
  const w = image.width / COLS;
  for (const attack of [false, true]) for (let i=0; i<EYES; i++) {
    g.save();
    g.translate(W*i,attack ? H : 0);
    const crop = i === 0 ? 0 : .681;
    g.drawImage(image, (attack ? FACES.indexOf('fierce') : 0)*w, image.height*crop, w, image.height*(1-crop),
      0, H*crop, W, H*(1-crop));
    if (i) draw(g,type,i,attack);
    g.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.flipY = source.flipY;
  map.colorSpace = source.colorSpace;
  map.repeat.set(COLS/EYES,.5);
  sheets.set(type,map);
  return map;
}

/** 각 무리가 자체 눈매 버퍼를 갖되 원본 정점, 관절 보간, 재질별 그리기는 그대로 공유한다. */
export function crowdEyes(mesh: THREE.InstancedMesh, type: string, old?: THREE.InstancedMesh): void {
  if (!Array.isArray(mesh.material)) return;
  const face = mesh.material.find(m => m.name === 'Face') as THREE.MeshToonMaterial | undefined;
  const map = face?.map && eyeSheet(type,face.map);
  if (!map || !face) return;
  const paint = face.clone();
  paint.map = map;
  paint.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float eyeCell;\n' + shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vMapUv += vec2(mod(eyeCell, ${EYES}.0) / ${EYES}.0, floor(eyeCell / ${EYES}.0) * .5);
    `);
  };
  mesh.material = mesh.material.map(m => m === face ? paint : m);
  const src = mesh.geometry, geo = new THREE.BufferGeometry();
  geo.setIndex(src.index);
  geo.attributes = { ...src.attributes };
  geo.groups = src.groups;
  geo.morphAttributes = src.morphAttributes;
  geo.morphTargetsRelative = src.morphTargetsRelative;
  const cells = new THREE.InstancedBufferAttribute(new Uint8Array(mesh.instanceMatrix.count), 1);
  if (old?.geometry.attributes.eyeCell) {
    cells.array.set(old.geometry.attributes.eyeCell.array);
    old.geometry.dispose();
    if (Array.isArray(old.material)) old.material.find(m => m.name === 'Face')?.dispose();
  }
  geo.setAttribute('eyeCell', cells.setUsage(THREE.DynamicDrawUsage));
  mesh.geometry = geo;
}
