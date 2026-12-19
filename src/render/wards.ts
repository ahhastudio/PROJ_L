// 결계 고리(구간 경계마다 집을 둘러싼 반투명 벽, 마왕령 결계는 더 짙다)와 성역 원.
// 가까이서는 육각 무늬가 흐르는 벽, 멀리서는 지평선 위 얇은 빛띠로 보인다.
// 맞은 자리 연출: 방위 하나 둘레만 뚫리거나(setBroken) 번쩍인다(flash).
import * as THREE from 'three';
import type { GameData } from '../sim/types';
import { smoothstep } from './palettes';
import type { Stage } from './scene';

const MAX_GAPS = 8;
const GAP_HALF = 40;               // 뚫린 자리 반폭(m)
const FLASH_HALF = 70;             // 번쩍이는 자리 반폭(m)
const FLASH_SECONDS = 0.3;
const WARD_HEIGHT = 10;            // 구간 경계 고리 높이(m)
const BARRIER_HEIGHT = 64;         // 마왕령 결계 높이(m)

interface Ring {
  radius: number;
  gaps: THREE.Vector4[];           // x = 방위, y = 1이면 쓰임
  gapCount: number;
  flash: { value: THREE.Vector2 };  // x = 방위, y = 세기
  flashUntil: number;
  flashBearing: number;
  mat: THREE.MeshBasicMaterial;
  tex: THREE.Texture;
  baseOpacity: number;
}

function hexTexture(bg: string, line: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = line;
  ctx.lineWidth = 2;
  const R = 16, hW = Math.sqrt(3) * R;
  for (let row = -1; row < 6; row++) {
    for (let col = -1; col < 6; col++) {
      const cx = col * hW + (row % 2 ? hW / 2 : 0), cy = row * R * 1.5;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 6 + k * Math.PI / 3;
        const px = cx + Math.cos(a) * R, py = cy + Math.sin(a) * R;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** 결계가 없는 인간 왕국 쪽 구역: 가운데 방위와 반폭(라디안). 없으면 반폭 -1. */
function calmSector(data: GameData): THREE.Vector2 {
  const s = data.sectors.find(x => x.densityMult === 0);
  if (!s) return new THREE.Vector2(0, -1);
  return new THREE.Vector2((s.fromDeg + s.toDeg) / 2 * Math.PI / 180, (s.toDeg - s.fromDeg) / 2 * Math.PI / 180);
}

export class Wards {
  private readonly rings: Ring[] = [];
  private readonly sanctuary: THREE.Mesh;
  private readonly calm: THREE.Vector2;

  constructor(stage: Stage, data: GameData) {
    const z = data.zones;
    this.calm = calmSector(data);
    // 구간 경계 고리는 낮은 벽(10m)에 옅은 무늬: 마당에서 확대해도 마왕성 쪽 시야를 덮지 않는다.
    // 마왕령 결계는 더 높고 짙지만, 성(첨탑 약 260m)의 실루엣이 그 위로 드러나도록 성 높이의 1/4 정도로.
    const light = hexTexture('rgba(10,22,30,1)', 'rgba(40,85,115,1)');
    const dark = hexTexture('rgba(16,0,14,1)', 'rgba(200,90,190,1)');
    z.gatekeepers.forEach((R) => this.addRing(stage, R, WARD_HEIGHT, light, 0.22));
    this.addRing(stage, z.barrierAt, BARRIER_HEIGHT, dark, 0.31);
    this.sanctuary = this.buildSanctuary(stage);
  }

  update(t: number): void {
    for (const r of this.rings) {
      r.tex.offset.y = (t * 0.08) % 1;
      const f = Math.max(0, (r.flashUntil - t) / FLASH_SECONDS);
      r.flash.value.set(r.flashBearing, f);
      r.mat.opacity = r.baseOpacity + Math.sin(t * 2.2 + r.radius) * 0.06;
    }
    (this.sanctuary.material as THREE.MeshBasicMaterial).opacity = 0.75 + Math.sin(t * 4) * 0.12;
  }

  /** 이번 프레임에만 적용한다. 다음 update에서 원래 밝기로 돌아간다. */
  fadeRing(distance: number, fade: number): void {
    const ring = this.ring(distance);
    if (ring) ring.mat.opacity *= 1 - fade;
  }

  /** distance 고리의 bearing 둘레를 뚫는다. 같은 자리는 한 번만 센다. */
  setBroken(distance: number, bearing: number): void {
    const r = this.ring(distance);
    if (!r) return;
    for (let i = 0; i < r.gapCount; i++) if (Math.abs(angleDelta(r.gaps[i].x, bearing)) * r.radius < 1) return;
    const slot = r.gapCount < MAX_GAPS ? r.gapCount++ : MAX_GAPS - 1;
    r.gaps[slot].set(bearing, 1, 0, 0);
  }

  /** 모든 고리를 다시 온전하게. */
  clearBroken(): void {
    for (const r of this.rings) {
      r.gapCount = 0;
      for (const g of r.gaps) g.set(0, 0, 0, 0);
    }
  }

  flash(distance: number, bearing: number, now: number): void {
    const r = this.ring(distance);
    if (!r) return;
    r.flashBearing = bearing;
    r.flashUntil = now + FLASH_SECONDS;
  }

  /** 성역: 집 중심 반지름 radius의 원. 가장자리가 밝게 빛나고 안쪽은 은은하다. */
  setSanctuary(radius: number): void {
    this.sanctuary.visible = radius > 0.01;
    this.sanctuary.scale.set(Math.max(0.01, radius), 1, Math.max(0.01, radius));
  }

  private ring(distance: number): Ring | undefined {
    let best: Ring | undefined;
    for (const r of this.rings) if (!best || Math.abs(r.radius - distance) < Math.abs(best.radius - distance)) best = r;
    return best && Math.abs(best.radius - distance) < 50 ? best : undefined;
  }

  private addRing(stage: Stage, R: number, H: number, baseTex: THREE.CanvasTexture, opacity: number): void {
    const segs = Math.min(1440, Math.max(96, Math.round(R / 7)));
    const geo = new THREE.CylinderGeometry(R, R, H, segs, 6, true);
    // 덧셈 혼합이라 꼭짓점 색이 어두울수록 투명하다: 바닥은 진하고 위로 갈수록 사라진다
    const pos = geo.getAttribute('position');
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const k = 1 - smoothstep(-H / 2, H / 2, pos.getY(i));
      cols[i * 3] = cols[i * 3 + 1] = cols[i * 3 + 2] = k * k * (0.35 + 0.65 * k);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const tex = baseTex.clone();
    tex.needsUpdate = true;
    tex.repeat.set(Math.round((2 * Math.PI * R) / 12), Math.max(1, H / 12));
    const gaps = Array.from({ length: MAX_GAPS }, () => new THREE.Vector4());
    const flash = { value: new THREE.Vector2() };
    const mat = new THREE.MeshBasicMaterial({
      map: tex, vertexColors: true, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false,
      blending: THREE.AdditiveBlending, fog: false,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.wardGaps = { value: gaps };
      shader.uniforms.wardFlash = flash;
      shader.uniforms.wardRadius = { value: R };
      shader.uniforms.wardCalm = { value: this.calm };
      shader.vertexShader = 'varying vec2 vWardP;\nvarying float vWardDepth;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vWardP = position.xz;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vWardDepth = -mvPosition.z;');
      shader.fragmentShader = `varying vec2 vWardP;
varying float vWardDepth;
uniform vec4 wardGaps[${MAX_GAPS}];
uniform vec2 wardFlash;
uniform float wardRadius;
uniform vec2 wardCalm;
float wardDist( float a, float b ) { float d = mod( a - b + 3.14159265, 6.2831853 ) - 3.14159265; return abs( d ) * wardRadius; }
` + shader.fragmentShader.replace('#include <opaque_fragment>', `
  float wardAng = atan( vWardP.x, -vWardP.y );
  // 인간 왕국 쪽은 결계가 없다(경계 20m 안쪽에서 스러진다)
  float wardKeep = wardCalm.y < 0.0 ? 1.0 : smoothstep( wardCalm.y * wardRadius - 20.0, wardCalm.y * wardRadius, wardDist( wardAng, wardCalm.x ) );
  for ( int i = 0; i < ${MAX_GAPS}; i ++ ) {
    if ( wardGaps[ i ].y > 0.5 ) wardKeep *= smoothstep( ${(GAP_HALF * 0.6).toFixed(1)}, ${GAP_HALF.toFixed(1)}, wardDist( wardAng, wardGaps[ i ].x ) );
  }
  // 덧셈 혼합에 안개를 쓰면 지평선이 하얗게 겹쳐 타므로, 안개 대신 거리에 따라 직접 어둡게(=투명하게) 한다
  // 가까이(약 150m 안)에서는 벽답게 훨씬 진하게. 마당에서 확대해 보는 200m 고리(약 190m)는 옅은 그대로
  float wardNear = 1.0 + 3.5 * ( 1.0 - smoothstep( 90.0, 185.0, vWardDepth ) );
  outgoingLight *= wardKeep * wardNear / ( 1.0 + vWardDepth / 1800.0 );
  float wardF = wardFlash.y * ( 1.0 - smoothstep( 0.0, ${FLASH_HALF.toFixed(1)}, wardDist( wardAng, wardFlash.x ) ) );
  outgoingLight += ( outgoingLight * 3.0 + vec3( 0.25, 0.3, 0.4 ) * vColor.r ) * wardF;
#include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => 'ward';
    const mesh = new THREE.Mesh(geo, mat);
    stage.place(mesh, 0, 0, H / 2);
    mesh.renderOrder = 5;
    mesh.frustumCulled = false;
    stage.origin.add(mesh);
    this.rings.push({ radius: R, gaps, gapCount: 0, flash, flashUntil: 0, flashBearing: 0, mat, tex, baseOpacity: opacity });
  }

  private buildSanctuary(stage: Stage): THREE.Mesh {
    // 반지름 1 원판: 가운데는 은은하고 가장자리 띠가 밝다(덧셈 혼합은 화면 공간이라 작은 값도 밝다)
    const rings = [0, 0.86, 0.95, 0.985, 1.0];
    const glow = [0.035, 0.05, 0.22, 0.6, 0.05];
    const seg = 128;
    const positions: number[] = [], colors: number[] = [];
    const gold = new THREE.Color(0xffc93a);
    for (let r = 0; r < rings.length; r++) {
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * Math.PI * 2;
        positions.push(Math.sin(a) * rings[r], 0, -Math.cos(a) * rings[r]);
        colors.push(gold.r * glow[r], gold.g * glow[r], gold.b * glow[r]);
      }
    }
    const index: number[] = [];
    for (let r = 0; r < rings.length - 1; r++) {
      for (let s = 0; s < seg; s++) {
        const a = r * (seg + 1) + s, b = a + 1, e = a + seg + 1, f = e + 1;
        index.push(a, b, e, b, f, e);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(index);
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    stage.place(mesh, 0, 0, 0.07);
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;
    mesh.visible = false;
    stage.origin.add(mesh);
    return mesh;
  }
}

function angleDelta(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
