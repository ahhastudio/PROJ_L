// 큰 볼거리들이 함께 쓰는 조각: 돌산, 합친 몸, 쏟아지는 알갱이.
import * as THREE from 'three';
import { DETAILED } from './art-direction';
import { cone, merge, part, type Place } from './models';
import { addOutline, toonMaterial } from './toon';

export type Geo = THREE.BufferGeometry;

export const ball = (r: number, d = 2): Geo => new THREE.IcosahedronGeometry(r, d);
export const fract = (v: number): number => v - Math.floor(v);
export const rnd = (i: number, k: number): number => fract(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);

/** 튀어 오르거나 쏟아지는 알갱이들(부모 좌표). */
export class Burst {
  private readonly mesh: THREE.InstancedMesh;
  private readonly m4 = new THREE.Matrix4();

  constructor(parent: THREE.Object3D, private readonly count: number, private readonly seed: number, size: number, fog = true) {
    const paint = toonMaterial(seed);
    paint.fog = fog;
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(size, 0), paint, count);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    addOutline(this.mesh, 0.8);
    this.mesh.castShadow = false;
    parent.add(this.mesh);
  }

  /** k 0..1 동안 (x, y, z)에서 튄다. spread를 주면 그 반지름에 흩어져 그냥 떨어진다. */
  show(k: number, x: number, y: number, z: number, spread = 0): void {
    this.mesh.visible = k < 1;
    if (k >= 1) return;
    const t = k * 2.6;
    for (let i = 0; i < this.count; i++) {
      const a = rnd(i, this.seed % 97) * Math.PI * 2, u = rnd(i, this.seed % 89 + 1), v = rnd(i, this.seed % 83 + 2);
      const out = spread > 0 ? spread * Math.sqrt(u) : t * (25 + u * 70);
      const wait = spread > 0 ? Math.max(0, t - v * 0.9) : t;
      const h = Math.max(4, spread > 0 ? y - 110 * wait * wait : y + (90 + v * 110) * t - 95 * t * t);
      const s = 0.7 + v * 0.9;
      this.m4.makeRotationY(t * 5 + i).scale(new THREE.Vector3(s, s, s)).setPosition(x + Math.sin(a) * out, h, z + Math.cos(a) * out);
      this.mesh.setMatrixAt(i, this.m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

type Finish = 'wood' | 'leaves' | 'stone' | 'bone' | 'scale';

export function body(parts: Geo[], outline = 1.2, finish?: Finish, giant = false): THREE.Mesh {
  return wonderMesh(merge(parts.map(p => p.index ? p.toNonIndexed() : p)), outline, finish, giant);
}

/** 수관처럼 조각마다 그을 윤곽과 매끄러운 법선을 미리 정한 형상은 그대로 쓴다. */
export function wonderMesh(geometry: Geo, outline: number, finish?: Finish, giant = false): THREE.Mesh {
  const m = new THREE.Mesh(geometry, toonMaterial(0xffffff, { vertexColors: true }));
  if (DETAILED && finish) {
    const defs = m.material.defines!;
    if (finish === 'wood') defs.INK_GREAT_TREE = 1;
    if (finish === 'leaves') defs.INK_CROWN = 1;
    if (finish === 'stone') Object.assign(defs,{ INK_KEEP: 1, INK_WONDER: 1 });
    if (finish === 'bone') defs.INK_FOSSIL = 1;
    if (finish === 'scale') defs.INK_DRAGON = 1;
  }
  // 수백 미터 크기의 조형물은 일반 나무보다 멀리서 보인다. 원경에선 다시 지평선과 섞는다.
  m.material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
      #ifdef USE_FOG
        #ifdef INK_TREE_VILLAGE
          vFogDepth *= mix(0.048, .44, smoothstep(1750., 4400., vFogDepth));
        #else
          vFogDepth *= mix(0.28, 1.0, smoothstep(1300.0, 4200.0, vFogDepth));
        #endif
      #endif`);
  };
  addOutline(m, outline, undefined, giant);
  m.castShadow = false;           // 그림자 지도보다 훨씬 크다
  return m;
}

/** 눈 덮인 바위산: 여러 봉우리. [x, z, 반지름, 높이] */
export function mountain(peaks: readonly (readonly [number, number, number, number])[], rock: number, dark: number): Geo[] {
  return peaks.flatMap(([x, z, r, h], i) => {
    const ry = i * 1.3;
    const snow = (f: number): Place => ({ x, y: h - (h * f) / 2 + h * 0.012, z, ry });
    return [
      ...(DETAILED ? Array.from({length:6},(_,k)=>{
        const a = k*1.047+i, height = h*(.32+.4*rnd(k,i));
        return part(cone(r*.39,height,5),k%2 ? dark : rock,
          {x:x+Math.sin(a)*r*.61,y:height*.5,z:z+Math.cos(a)*r*.61,ry:a,rz:.22*Math.sin(a)});
      }) : []),
      part(cone(r, h, 9), i % 2 ? dark : rock, { x, y: h / 2, z, ry }),
      part(cone(r * 0.42, h * 0.4, 9), 0xf6faff, snow(0.4)),
      ...[0, 1, 2, 3].map((k) => {
        const a = k * 1.6 + i, d = r * 0.36;
        return part(cone(r * 0.12, h * 0.26, 4), 0xf6faff, { x: x + Math.sin(a) * d, y: h * 0.57, z: z + Math.cos(a) * d, rx: Math.PI });
      }),
    ];
  });
}
