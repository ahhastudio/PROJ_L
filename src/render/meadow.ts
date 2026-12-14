import * as THREE from 'three';
import { brushRandom } from './art-direction';

// 마당 주변의 작은 풀, 들꽃, 자갈. 한 메시로 합치고 위에서 멀리 볼 때는 그리지 않는다.
export function meadow(radius: number): THREE.LOD {
  const rand = brushRandom(337);
  const positions: number[] = [], colors: number[] = [];
  const paint = new THREE.Color();
  type Point = [number, number, number];
  function tri(a: Point, b: Point, c: Point, base: number, tip = base) {
    positions.push(...a, ...b, ...c);
    paint.setHex(base);
    colors.push(paint.r,paint.g,paint.b,paint.r,paint.g,paint.b);
    paint.setHex(tip);
    colors.push(paint.r,paint.g,paint.b);
  }
  function tuft(x: number, z: number, h: number, flower: number) {
    const dark = rand() < .5 ? 0x426337 : 0x4d7a28;
    const sun = rand() < .65 ? 0xd3e761 : 0x93ce39;
    const w = h * .72;
    tri([x-w,.009,z],[x+w,.009,z-w*.4],[x,.009,z+w*.32],0x568935,0x7fb237);
    for (let j = -2; j <= 2; j++) {
      const a = x+w*j*.18, b = z+(rand()-.5)*w;
      const top: Point = [a+w*(j*.35+.3*rand()), h*(.42+rand()*.65),b+(rand()-.5)*w];
      tri([a-w*.21,0,b],[a+w*.19,0,b],top,dark,j%2 ? 0x66ab33 : 0x386336);
      tri([a-w*.01,.015,b+.004],[a+w*.17,.015,b+.004],top,0x639833,sun);
    }
    if (!flower) return;
    const y = h*1.26, r = h*.32;
    tri([x-r*.16,0,z],[x+r*.12,0,z],[x,y,z],dark,0x528725);
    function petal(angle: number, length: number): Point {
      return [x+Math.cos(angle)*length*r,y+Math.sin(angle)*length*r*.83,z-Math.sin(angle)*length*r*.53];
    }
    for (let i = 0; i < 5; i++) {
      const a = i*2*Math.PI/5;
      const center: Point = [x,y,z];
      tri(petal(a-.45,.83),petal(a,1.13),center,flower);
      tri(petal(a,1.13),petal(a+.46,.85),center,flower);
      tri(petal(a,.4),petal(a+Math.PI*.4,.4),[x,y+.006,z+.006],0xfcad28);
    }
  }
  function cluster(x: number, z: number, size: number) {
    const flowers = [0xfff6d4,0xffc02d,0xb18bff,0xfff6d4,0,0,0];
    const color = flowers[Math.floor(rand()*flowers.length)];
    for (let k = 0; k < 6; k++) {
      const dx = (rand()-.5)*1.2, dz = (rand()-.5)*.7;
      tuft(x+dx,z+dz,(.08+.195*rand())*size,k < 3 ? color : 0);
    }
  }
  for (let i = 0; i < 76; i++) {
    const a = rand()*Math.PI*2, r = 4.5 + rand()*19;
    const x = Math.sin(a)*r, z = Math.cos(a)*r;
    if (z < 0 && Math.abs(x) < 2.5) continue;
    cluster(x,z,.62+rand()*.61);
  }
  // 주인공 양쪽에 낮은 풀을 두고 중앙 조준선은 비워 둔다.
  for (const sign of [-1,1]) {
    for (const [x,d,s] of [[3.35,4,1.21],[2.65,3.3,1.03],[1.8,4.6,.69],[4.32,2.3,1.3],[3.4,.55,.96],[2.3,-2.9,.97],[4.15,-5.4,1.2]]) {
      cluster(sign*x, d-radius+rand()*.53,s);
    }
  }
  // 집 문에서 울타리까지 이어지는 발길 옆의 납작한 돌.
  for (let i = 0; i < 49; i++) {
    const d = 5+rand()*(radius-5.4), x = .228*(d-radius)+(i%2 ? 1 : -1)*(.61+rand()*.28);
    const w = .023+rand()*.1, z = -d, squash = .4+rand()*.37;
    function corner(index: number, scale: number, y: number): Point {
      const a = (index + i)*Math.PI/3;
      return [x+Math.cos(a)*w*scale,y,z+Math.sin(a)*w*scale*squash];
    }
    const high = .035+w*.29;
    for (let j = 0; j < 6; j++) {
      const a = corner(j,1,.005), b = corner(j+1,1,.005);
      const c = corner(j,.68,high), e = corner(j+1,.68,high);
      const side = Math.cos((j+i)*Math.PI/3) > .15 ? 0xb38961 : 0x7b563f;
      tri(a,b,c,side); tri(c,b,e,side);
      tri(c,e,[x,high+w*.08,z],i%3 ? 0xe6bd8e : 0xbb916a);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const lod = new THREE.LOD();
  lod.addLevel(new THREE.Mesh(geo,mat),0);
  lod.addLevel(new THREE.Group(),65,.1);
  return lod;
}
