// 도입과 엔딩에서 쓰는 침실. 침구와 용사는 마당에서 쓰는 것을 잠깐 빌린다.
import * as THREE from 'three';
import { toonMaterial } from './toon';

export function bedroom(night = false) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xfff8da);
  const sun = new THREE.DirectionalLight(0xffedba, 2.15);
  sun.position.set(-3, 5, 3);
  scene.add(new THREE.HemisphereLight(0xfff5ed, 0xffb897, 1.65), sun);
  const cube = new THREE.BoxGeometry(), ball = new THREE.SphereGeometry(1, 16, 10);
  const paints = new Map<number, THREE.Material>();
  const wood = 0x744039, honey = 0xc97844, dark = 0x482732, trim = 0xf3b357;
  function part(color: number, x: number, y: number, z: number, w: number, h: number, d: number,
                parent: THREE.Object3D = scene, shape: THREE.BufferGeometry = cube) {
    if (!paints.has(color)) paints.set(color, color < 0 ? new THREE.MeshBasicMaterial({ color: -color }) : toonMaterial(color));
    const m = new THREE.Mesh(shape, paints.get(color)!);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  // 판자 마루, 벽의 들보와 걸레받이
  for (let i = -12; i < 32; i++) {
    part([0xbf7046, 0xda8951, 0xd3814b][(i + 12) % 3], i * .62 - 6, -.11, 1, .614, .22, 8);
  }
  part(0xffdb9c, 0, 2.4, -2.22, 28, 9, .2);
  for (const x of [-4.2, -.36, .93, 3.38, 4.8]) part(wood, x, 3.4, -2, .19, 7, .26);
  for (const y of [.16, 3.24]) part(wood, 0, y, -2.02, 28, .3, .26);
  for (let i = 0; i < 3; i++) part([0x873438, 0xffbe54, 0xb74036][i], 1.4, .01 + i * .01, .35, 3 - .18 * i, .012, 1.55 - .17 * i);
  // 아침 창과 양쪽으로 걷은 커튼
  part(wood, -2.25, 2.03, -1.99, 2.94, 1.95, .22);
  const sky = part(-0x94dcff, -2.25, 2.03, -1.86, 2.65, 1.71, .02);
  const sunDisc = part(-0xfff7b1, -1.68, 2.51, -1.83, .27, .27, .03, scene, ball);
  for (let i = 0; i < 6; i++) part(night ? -0x493869 : -0xafce50, -3.4 + .45 * i, 1.23, -1.81, .42, .27 + .1 * (i % 3), .04, scene, ball);
  part(wood, -2.25, 2, -1.73, .09, 1.88, .1);
  part(wood, -2.25, 2.05, -1.73, 2.74, .1, .1);
  part(honey, -2.25, 1.11, -1.72, 3.1, .14, .42);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) part(i === 1 ? 0x397d83 : 0x4dabaa, -2.25 + s * (1.12 + i * .14), 2.33, -1.53, .2, 1.53, .16).rotation.z = s * .19;
    part(trim, -2.25 + s * 1.38, 1.65, -1.49, .55, .13, .28);
    part(0x418d91, -2.25 + s * 1.35, 1.3, -1.51, .23, .4, .13, scene, ball);
  }
  // 목제 침대
  part(wood, -1.85, .21, 0, 2.12, .32, 2.63);
  part(0xffefcc, -1.85, .41, 0, 2.03, .18, 2.55);
  part(honey, -1.85, .56, -1.28, 2.12, .91, .15);
  for (const x of [-2.86, -.84]) for (const z of [-1.28, 1.28]) {
    const h = z < 0 ? 1.08 : .53;
    part(wood, x, h / 2, z, .2, h, .2);
    part(trim, x, h, z, .13, .13, .13, scene, ball);
  }
  // 금속 띠를 두른 문. 경첩을 축으로 열리면서 바깥 빛이 들어온다.
  part(dark, 2.15, 1.5, -1.86, 2.56, 3.01, .18);
  part(-0xfffbe4, 2.15, 1.4, -1.74, 2.24, 2.8, .04);
  const door = new THREE.Group();
  scene.add(door);
  door.position.set(3.27, 0, -1.65);
  for (let i = 0; i < 6; i++) part(i % 2 ? honey : 0xb55e39, -.187 - .374 * i, 1.41, 0, .372, 2.82, .12, door);
  for (const y of [.36, 2.48]) {
    part(dark, -1.12, y, .08, 2.24, .17, .08, door);
    for (const x of [-2.04, -.2]) part(trim, x, y, .14, .045, .045, .03, door, ball);
  }
  part(dark, -1.95, 1.13, .08, .22, .39, .1, door);
  part(trim, -1.95, 1.16, .22, .117, .117, .117, door, ball);
  const shadow = part(0x783b31, 0, 0, 0, .51, .008, .33, scene, ball);
  const motes = Array.from({ length: 29 }, (_, i) => part(-0xfff5ba, Math.sin(i * 3.7) * 2.9 - .6, 0, Math.cos(i * 7) * 1.5, .014, .014, .014, scene, ball));
  return {
    scene, door, shadow, sky, sunDisc, sun,
    futon(x: number, z: number, yaw: number, color: number) {
      const pad = new THREE.Group();
      pad.position.set(x, 0, z);
      pad.rotation.y = yaw;
      scene.add(pad);
      part(color, 0, .085, 0, 1.91, .095, 2.49, pad);
      part(0xffedcb, 0, .158, 0, 1.83, .065, 2.39, pad);
      for (const side of [-1, 1]) part(color, .87 * side, .195, 0, .05, .018, 2.39, pad);
    },
    drift(t: number) { motes.forEach((m, i) => { m.position.y = (i * .673 + t * .13) % 3; }); },
    dispose() {
      cube.dispose();
      ball.dispose();
      paints.forEach(m => m.dispose());
    },
  };
}
