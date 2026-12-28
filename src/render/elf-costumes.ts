// 세계수 주민. 궁수의 귀와 몸, 뼈 동작은 공유하고 머리와 옷 장식은 뼈에 붙인다.
import * as T from 'three';
import { FACES } from './face';
import { merge, part } from './models';
import { addOutline, toonMaterial } from './toon';

type Hair = 'braid' | 'bun' | 'crop' | 'long' | 'tuft';
type Smile = 'laugh' | 'wink' | 'grin' | 'cheer' | 'soft';
type Dress = 'scarf' | 'mantle' | 'vest';
type Look = readonly [Hair, Smile, Dress, hair: number, coat: number, trim: number, pants: number];
const gold = 0xffc34c, cream = 0xfff0c3, pine = 0x18504c;
export const ELF_LOOKS: readonly Look[] = [
  ['tuft', 'grin', 'scarf', 0x64283b, 0x37aa86, gold, pine],
  ['long', 'soft', 'mantle', 0xf5cb63, 0x4368a3, cream, 0x293065],
  ['bun', 'cheer', 'vest', 0xfc8951, 0xffdc8a, 0xad4232, pine],
  ['crop', 'wink', 'vest', 0x38223a, 0x3f9c79, cream, pine],
  ['braid', 'laugh', 'mantle', 0xd36b35, cream, pine, 0x344374],
  ['tuft', 'cheer', 'scarf', 0xe4eaf7, 0x7572ad, gold, 0x483466],
  ['long', 'cheer', 'vest', 0x593653, 0xea6952, gold, 0x704044],
  ['crop', 'grin', 'scarf', 0xf19e3c, cream, 0x267c8d, pine],
  ['bun', 'soft', 'mantle', 0x96d9c3, 0x30765b, gold, pine],
  ['braid', 'wink', 'vest', 0xfadc79, 0x466397, cream, 0x302956],
  // 장궁을 맞아 든 앞줄
  ['bun', 'wink', 'vest', 0xc75434, 0xffb33f, 0x894239, pine],
  ['long', 'soft', 'mantle', 0xfff1d6, 0x296d69, gold, 0x263c56],
  ['crop', 'cheer', 'scarf', 0x493354, 0x4584b3, 0xff7843, 0x362d54],
  ['braid', 'laugh', 'mantle', 0xf4bd4c, 0xd55148, cream, 0x72324b],
];

function expression(smile: Smile) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const c = canvas.getContext('2d')!, ink = '#321c2c';
  c.scale(.5, .5);
  c.lineCap = 'round';
  c.strokeStyle = ink;
  function oval(x: number, y: number, w: number, h: number, color: string) {
    c.beginPath();
    c.ellipse(x, y, w, h, 0, 0, 2*Math.PI);
    c.fillStyle = color;
    c.fill();
  }
  function arc(x: number, y: number, w: number, lift: number, thickness: number) {
    c.beginPath();
    c.moveTo(x-w, y);
    c.quadraticCurveTo(x, y+lift, x+w, y);
    c.lineWidth = thickness;
    c.stroke();
  }
  for (const s of [-1, 1]) {
    const x = 256 + 99*s;
    oval(x+s*43, 252, 42, 22, '#ff8365');
    arc(x, 100, 47, -23, 15);
    if (smile === 'laugh' || smile === 'soft' || (smile === 'wink' && s > 0)) {
      arc(x, 194, 53, smile === 'soft' ? -42 : -78, 22);
    } else {
      oval(x, 180, 46, 56, ink);
      oval(x-13, 154, 14, 14, '#fff9d7');
      oval(x+12, 206, 11, 6, '#ab6257');
    }
  }
  if (smile === 'soft' || smile === 'wink') arc(256, 267, 46, 43, 16);
  else {
    const h = smile === 'grin' ? 39 : 71;
    c.beginPath();
    c.moveTo(182, 255);
    c.quadraticCurveTo(256, 269, 330, 255);
    c.bezierCurveTo(313, 255+h*1.42, 199, 255+h*1.42, 182, 255);
    c.fillStyle = '#842e44';
    c.fill();
    c.lineWidth = 17;
    c.stroke();
    c.save();
    c.clip();
    oval(256, 255+h, 59, 27, '#ff9181');
    oval(256, 256, 90, smile === 'grin' ? 43 : 19, '#fffce7');
    c.restore();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = T.SRGBColorSpace;
  texture.repeat.set(FACES.length, 1);
  return texture;
}

function adorn(root: T.Object3D, look: Look) {
  const [style, , dress, hair, coat, trim] = look;
  const parts: T.BufferGeometry[] = [];
  function oval(color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rz = 0) {
    parts.push(part(new T.SphereGeometry(1, 12, 8), color, { x, y, z, sx, sy, sz, rz }));
  }
  function attach(bone: string, y: number) {
    const material = toonMaterial(0xffffff, { vertexColors: true });
    material.fog = false;
    const mesh = new T.Mesh(merge(parts.splice(0)), material);
    mesh.position.y = -y;
    addOutline(mesh, .019);
    root.getObjectByName(bone)!.add(mesh);
  }
  // 두상 뒤와 정수리, 가르마. 귀가 드러나도록 옆머리는 귀 바로 앞까지 내린다.
  oval(hair, 0, 1.73, -.15, .565, .51, .447);
  oval(hair, 0, 1.979, 0, .55, .28, .5);
  for (const s of [-1, 1]) {
    oval(hair, s*.46, 1.75, .19, .12, .32, .19, s*.19);
    oval(hair, s*.245, 1.947, .333, .305, .147, .153, -s*.52);
    if (style === 'bun') {
      oval(hair, s*.45, 2.146, -.1, .22, .22, .22);
      oval(gold, s*.37, 2.048, .059, .10, .056, .072, s*.52);
    }
    if (style === 'long') {
      oval(hair, s*.426, 1.45, -.213, .167, .65, .27);
      for (let j = 0; j < 3; j++) oval(gold, s*(.10+j*.125), 1.92+j*.04, .5-j*.038, .09, .042, .034, s*.51);
    }
    if (style === 'braid') {
      for (let j = 0; j < 5; j++) oval(hair, s*(.45+j*.018), 1.49-j*.126, .218, .124-j*.009, .146, .124, s*(j%2 ? -.57 : .57));
      oval(coat, s*.54, .976, .254, .112, .055, .11);
    }
  }
  if (style === 'tuft' || style === 'crop') {
    const side = style === 'crop' ? 1 : -1;
    oval(hair, side*.09, 1.986, .41, .378, .132, .13, side*.44);
    for (let j = 0; j < 3; j++) oval(hair, side*(j-.5)*.154, 2.18, .04, .118, j === 1 ? .28 : .2, .149, side*(.26+j*.26));
  }
  if (style === 'long') oval(0x1ac99e, 0, 1.926, .516, .063, .107, .05);
  if (style === 'braid') {
    for (let j = 0; j < 5; j++) oval(cream, .433+.1*Math.sin(j*1.257), 1.87+.1*Math.cos(j*1.257), .329, .068, .068, .053);
    oval(gold, .433, 1.87, .385, .055, .055, .037);
  }
  attach('Head', 1.2414);

  if (dress === 'scarf') {
    oval(trim, 0, 1.09, .043, .49, .143, .411);
    oval(trim, .246, .894, .435, .105, .281, .065, .35);
  } else {
    for (const s of [-1, 1]) {
      if (dress === 'mantle') oval(coat, s*.335, 1.052, .018, .201, .147, .314, -s*.48);
      oval(trim, s*.182, .981, .384, .236, .056, .072, s*.66);
    }
    if (dress === 'mantle') oval(trim, 0, .82, .469, .078, .091, .044);
    else for (let j = 0; j < 3; j++) oval(gold, 0, .806-j*.103, .47, .038, .038, .036);
  }
  attach('spine_03', .9726);
}

export function elfWardrobe() {
  const faces = new Map<Smile, T.Texture>();
  const dyes = new Map<T.Material, Map<number, T.Material>>();
  return (root: T.Object3D, index: number) => {
    // 모델을 못 불러왔을 때 쓰는 도형 배우에는 장식을 묶을 뼈가 없다.
    if (!root.getObjectByName('Head') || !root.getObjectByName('spine_03')) return;
    const look = ELF_LOOKS[index], [, smile, , , coat, trim, pants] = look;
    const colors: Record<string, number> = { Tank: coat, Binding: trim, Shorts: pants, Turnup: trim, Slipper: 0x914a32 };
    root.traverse(o => {
      if (!(o instanceof T.Mesh) || Array.isArray(o.material)) return;
      const m = o.material;
      if (['Hair', 'PropA', 'PropB'].includes(m.name)) { o.visible = false; return; }
      o.castShadow = false;
      if (m.name === 'Face') {
        if (!faces.has(smile)) faces.set(smile, expression(smile));
        const face = m.clone();
        face.map = faces.get(smile);
        face.fog = false;
        o.material = face;
        return;
      }
      if (o.name === 'outline') return;
      const tint = colors[m.name] ?? -1;
      if (!dyes.has(m)) dyes.set(m, new Map());
      const shades = dyes.get(m)!;
      if (!shades.has(tint)) {
        const own = m.clone();
        own.fog = false;
        if (tint !== -1) own.color.setHex(tint);
        shades.set(tint, own);
      }
      o.material = shades.get(tint)!;
    });
    adorn(root, look);
  };
}
