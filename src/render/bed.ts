// 잠자리: 베개와 조각보 이불. 누운 용사의 배우 좌표(+z가 발치, -z가 머리)에 맞춘다.
import * as THREE from 'three';
import { addOutline, toonMaterial } from './toon';

const PATCHES = ['#5b7fd6', '#f2c14e', '#7cbf6b', '#e8776a', '#8f6fc9', '#5fb8c4', '#f2a65a', '#e58fb0'];
/** 이불의 반폭·길이·높이(m)와 윗깃·발치의 자리. */
const HALF = 0.85;
const TOP_Z = 0.1;
const FOOT_Z = 1.1;
const HEIGHT = 0.68;
/** 이불을 끌어올리기 시작하는 때와 걸리는 시간(초). */
const PULL_AT = 0.5;
const PULL_SECONDS = 0.55;

export class Bed {
  readonly group = new THREE.Group();
  private readonly quilt = new THREE.Group();
  private readonly pillow: THREE.Mesh;

  constructor(shared?: Bed) {
    if (shared) {
      // 침실의 손님 이불은 검사와 형상·재질만 공유하고 각자 다른 박자로 움직인다.
      this.quilt.copy(shared.quilt);
      this.pillow = shared.pillow.clone();
      this.group.add(this.pillow, this.quilt);
      this.update(0);
      return;
    }
    const pillow = this.pillow = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12).scale(0.72, 0.15, 0.42), toonMaterial(0xfff6e6));
    pillow.position.set(0, 0.12, -0.62);
    addOutline(pillow, 0.03);
    const cloth = new THREE.Mesh(quiltGeometry(), toonMaterial(0xffffff));
    (cloth.material as THREE.MeshToonMaterial).map = quiltTexture();
    (cloth.material as THREE.MeshToonMaterial).side = THREE.DoubleSide;
    addOutline(cloth, 0.03);
    this.quilt.add(cloth);
    this.group.add(pillow, this.quilt);
    this.group.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    this.group.visible = false;
  }

  /** 축하 소리가 커지면 발치에 걸친 이불을 머리 위까지 당긴다. */
  coverHead(k: number): void {
    this.update(1.5);
    this.quilt.scale.z += 1.17 * k;
    this.quilt.scale.y += .41 * k;
    this.quilt.position.z = FOOT_Z * (1 - this.quilt.scale.z);
  }

  /** 눕고 seconds초: 이불을 발치에서 끌어올리고, 숨 쉬는 대로 오르내린다. */
  update(seconds: number): void {
    const u = Math.min(1, Math.max(0, (seconds - PULL_AT) / PULL_SECONDS));
    const k = 1 - (1 - u) ** 3;
    const z = 0.12 + 0.88 * k;
    this.quilt.position.z = FOOT_Z * (1 - z);
    this.quilt.scale.set(1, (0.35 + 0.65 * k) * (1 + 0.05 * Math.sin(seconds * 3.4) * k), z);
  }
}

/** 몸 위에 봉긋하게 덮여 가장자리가 땅에 닿는 천. */
function quiltGeometry(): THREE.BufferGeometry {
  const nx = 24, nz = 24, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const u = (i / nx) * 2 - 1, v = j / nz;
      const side = Math.max(0, 1 - Math.abs(u) ** 2.6), foot = Math.max(0, 1 - Math.max(0, v - 0.7) ** 2 / 0.09);
      const fold = v < 0.1 ? Math.sin((v / 0.1) * Math.PI) * 0.05 : 0;
      const y = 0.02 + HEIGHT * side * Math.sqrt(foot) * (1 - 0.18 * v) + (fold + Math.sin(u * 14 + v * 5) * 0.012) * side;
      pos.push(u * HALF * (1 + 0.05 * Math.sin(v * 11)), y, TOP_Z + (FOOT_Z - TOP_Z) * v + (v < 0.05 ? Math.sin(u * 5) * 0.03 : 0));
      uv.push((u + 1) / 2, 1 - v);
      if (i < nx && j < nz) {
        const a = j * (nx + 1) + i, b = a + nx + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function quiltTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const n = 6, s = 512 / n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      g.fillStyle = PATCHES[(i * 3 + j * 5) % PATCHES.length];
      g.fillRect(i * s, j * s, s + 1, s + 1);
      g.strokeStyle = 'rgba(255,255,255,0.65)';
      g.lineWidth = 3;
      g.setLineDash([10, 7]);
      g.strokeRect(i * s + 7, j * s + 7, s - 14, s - 14);
    }
  }
  // 흰 이불깃
  g.fillStyle = '#fff6e6';
  g.fillRect(0, 0, 512, 74);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
