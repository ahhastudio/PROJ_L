// 마당 백뷰의 구도(순수 계산, three 없음 — 단위 테스트 대상).
// 용사 가슴이 화면의 정해진 자리(anchor, NDC)에 머물고, 화면 가운데(조준선)는 늘 조준선 위 lookDist 앞의 점을 본다.
// 차지로 화각이 좁아지면 그만큼 카메라가 뒤로 물러나(달리 줌) 용사는 같은 자리에 비슷한 크기로 남고 먼 곳만 커진다.
// 좌표는 CameraRig와 같은 화면 좌표(초점 기준): x = 동, y = 위, z = 남(-북).

export interface Vec3 { x: number; y: number; z: number; }

/** balance.camera.frame */
export interface FrameTuning {
  /** 용사 가슴이 놓이는 화면 자리(NDC, -1..1; 왼쪽 아래가 음수) */
  anchorX: number;
  anchorY: number;
  /** 화면 자리에 맞추는 용사 몸의 높이(m, 가슴) */
  chestHeight: number;
  /** 기본 화각(fovYard)에서 카메라와 용사 가슴 사이 깊이(m) */
  depth: number;
  /** 0..1: 화각이 좁아질 때 물러나는 정도(1이면 용사 크기가 그대로) */
  dolly: number;
  /** 눈이 땅에 닿지 않게 깊이를 줄일 때의 하한(m) */
  minDepth: number;
  /** 눈 높이 하한(m) */
  minEyeHeight: number;
  /** 올려다볼 때(라디안당) 용사를 화면 아래로 내리는 양(NDC): 눈이 땅에 닿아 카메라가 용사에게 바짝 붙지 않게 */
  pitchSink: number;
  /** 휴대폰 가로처럼 넓은 화면(가로/세로 ≥ minAspect): 아래 가운데 HUD 칸·차지 막대를 피해 용사를 조금 더 위에 둔다 */
  phone: { minAspect: number; anchorX: number; anchorY: number };
  /**
   * 0..1: 차지 확대(zoom 1)에서 가로 자리를 화면 가운데 쪽으로 당기는 몫. 눈이 탄도선 옆으로 비켜난 거리
   * (≈ |anchorX|·aspect·tanYard·depth)가 그만큼 줄어 가까운 과녁의 조준선 어긋남(시차)이 작아진다.
   */
  zoomCenter: number;
  /**
   * 마당 안에 머물기: 눈(수평)이 집 기준 반지름 radius 밖으로 나가려 하면 물러나는 깊이를 줄인다
   * (기본 깊이의 minScale배, minDepth 아래로는 줄이지 않는다). 줄인 만큼 커 보이는 용사는 화면 자리를
   * spread·(1 - 줄인 비율)만큼 바깥(구석)으로 밀어 조준선을 가리지 않게 한다.
   */
  bound: { radius: number; minScale: number; spread: number };
}

/**
 * 하늘을 겨눌 때 차지 확대의 상한(0..1): 수평 보정 띠 위(levelUp 라디안)로 fade 라디안만큼 더 올라가면 0.
 * 하늘로 쏜 기술은 천장에서 끝나(수십~수백 m) 멀리 당겨 볼 것이 없고, 좁은 화각으로 올려다보면
 * 눈이 땅에 닿아 용사가 화면 아래로 빠지므로 확대를 풀어 용사와 아래 HUD 사이를 지킨다.
 */
export function pitchZoomCap(pitch: number, levelUp: number, fade: number): number {
  if (!Number.isFinite(pitch) || pitch <= levelUp) return 1;
  return Math.max(0, 1 - (pitch - levelUp) / Math.max(1e-6, fade));
}

/** 세로 화각(도)을 가로 화각이 maxAcross(도)를 넘지 않게 줄인다. 넓게 펼친 원근은 가장자리가 늘어나 찌그러져 보인다. */
export function capFov(fov: number, aspect: number, maxAcross: number): number {
  const rad = Math.PI / 180;
  return Math.min(fov, (2 * Math.atan(Math.tan((maxAcross * rad) / 2) / aspect)) / rad);
}

/** 이 화면비에서 용사 가슴이 놓이는 자리(NDC). */
export function frameAnchor(aspect: number, t: FrameTuning, out: { x: number; y: number }): { x: number; y: number } {
  const phone = aspect >= t.phone.minAspect;
  out.x = phone ? t.phone.anchorX : t.anchorX;
  out.y = phone ? t.phone.anchorY : t.anchorY;
  return out;
}

export interface YardFrameInput {
  /** 용사 발밑(화면 좌표, 초점 기준) */
  heroX: number;
  heroZ: number;
  /** 조준 방위(라디안, 0 = 북, 시계 방향)와 세로 조준(라디안, 위 +) */
  bearing: number;
  pitch: number;
  /** 지금 화각의 tan(세로 반각)과 기본 화각의 tan */
  tan: number;
  tanYard: number;
  /** 화면 가로/세로 */
  aspect: number;
  /** 기술이 나가는 높이(m): 조준선은 용사 자리 이 높이에서 pitch로 뻗는다 */
  aimHeight: number;
  /** 조준선 위 화면 가운데가 보는 거리(m) */
  lookDist: number;
  /** 차지 확대 0..1(zoomCenter에 쓴다). 없으면 0 */
  zoom?: number;
  /** 용사의 sim 자리(집 기준, 북 +). 있으면 bound로 눈을 마당 안에 붙잡는다 */
  worldX?: number;
  worldY?: number;
  /** 화면 자리에 맞추는 점이 용사에게서 오른쪽으로 벗어난 거리(m)와 물러나는 배율: 여럿이 모이면 대형 한가운데를 비춘다 */
  side?: number;
  wide?: number;
  /** 0..1: 어깨 바로 뒤까지 붙은 정도. 용사를 왼쪽으로 비켜 세워 앞을 튼다 */
  close?: number;
}

/** yardFrame이 실제로 쓴 용사 가슴의 화면 자리(NDC)와 깊이(m). */
export interface FrameResult { anchorX: number; anchorY: number; depth: number; }

/**
 * 원점 기준 반지름 R 안의 점 h에서 v 방향으로 갈 때 원을 나가는 거리(v 길이 단위). h가 이미 밖이면 0.
 */
export function exitDistance(hx: number, hy: number, vx: number, vy: number, R: number): number {
  const a = vx * vx + vy * vy;
  const c = hx * hx + hy * hy - R * R;
  if (c >= 0) return 0;
  if (a < 1e-12) return Infinity;
  const b = 2 * (hx * vx + hy * vy);
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}

const ITERATIONS = 4;

/** 조준 방향 단위 벡터(화면 좌표). */
export function aimDirection(bearing: number, pitch: number, out: Vec3): Vec3 {
  const c = Math.cos(pitch);
  out.x = Math.sin(bearing) * c;
  out.y = Math.sin(pitch);
  out.z = -Math.cos(bearing) * c;
  return out;
}

/**
 * 백뷰의 눈(eye)과 시선이 닿는 점(look). look은 조준선 위의 점이라 화면 가운데가 기술이 가는 곳을 가리킨다.
 * 눈은 시선 방향 f, 오른쪽 r, 위 u(기울임 없음)에서 용사 가슴이 (anchorX, anchorY)에 비치도록 놓는다.
 */
export function yardFrame(inp: YardFrameInput, t: FrameTuning, eye: Vec3, look: Vec3, res?: FrameResult): void {
  const dir = aimDirection(inp.bearing, inp.pitch, { x: 0, y: 0, z: 0 });
  look.x = inp.heroX + dir.x * inp.lookDist;
  look.y = inp.aimHeight + dir.y * inp.lookDist;
  look.z = inp.heroZ + dir.z * inp.lookDist;
  const side = inp.side ?? 0;
  const px = inp.heroX + Math.cos(inp.bearing) * side, py = t.chestHeight, pz = inp.heroZ + Math.sin(inp.bearing) * side;
  const tan = Math.max(1e-4, inp.tan);
  const anchor = frameAnchor(inp.aspect, t, { x: 0, y: 0 });
  const zoom = Math.min(1, Math.max(0, inp.zoom ?? 0));
  const ax0 = (anchor.x - .3 * (inp.close ?? 0)) * (1 - t.zoomCenter * zoom);
  const ay0 = anchor.y - t.pitchSink * Math.max(0, inp.pitch);
  const depth0 = t.depth * (inp.wide ?? 1) * Math.pow(Math.max(1e-4, inp.tanYard) / tan, t.dolly);
  const bounded = inp.worldX !== undefined && inp.worldY !== undefined;
  const floor = Math.max(t.minDepth, t.bound.minScale * depth0);
  let fx = dir.x, fy = dir.y, fz = dir.z;
  let k = 1, ax = ax0, ay = ay0, d = depth0;
  for (let i = 0; i < ITERATIONS; i++) {
    // 줄인 깊이만큼 화면 자리를 구석으로(용사가 커 보이는 만큼)
    const push = 1 + t.bound.spread * (1 - k);
    ax = Math.max(-0.85, Math.min(0.85, ax0 * push));
    ay = Math.max(-0.85, Math.min(0.85, ay0 * push));
    const sx = ax * inp.aspect * tan, sy = ay * tan;
    // 오른쪽 r = f × 위(0,1,0), 위 u = r × f
    let rx = -fz, rz = fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl; rz /= rl;
    const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
    // 가슴 = 눈 + D·(f + sx·r + sy·u)
    const wx = fx + sx * rx + sy * ux, wy = fy + sy * uy, wz = fz + sx * rz + sy * uz;
    d = depth0;
    if (bounded) {
      // 눈의 수평 sim 자리 = 용사 + d·(-wx, +wz): 마당 둘레를 나가기 전에 멈춘다(바닥 floor)
      const out = exitDistance(inp.worldX!, inp.worldY!, -wx, wz, t.bound.radius);
      if (out < d) d = Math.max(floor, out);
    }
    k = Math.min(1, d / depth0);
    if (wy > 0 && py - d * wy < t.minEyeHeight) d = Math.max(t.minDepth, (py - t.minEyeHeight) / wy);
    eye.x = px - d * wx;
    eye.y = Math.max(t.minEyeHeight, py - d * wy);
    eye.z = pz - d * wz;
    // 시선을 다시 조준선 위의 점으로
    const lx = look.x - eye.x, ly = look.y - eye.y, lz = look.z - eye.z;
    const ll = Math.hypot(lx, ly, lz) || 1;
    fx = lx / ll; fy = ly / ll; fz = lz / ll;
  }
  if (res) { res.anchorX = ax; res.anchorY = ay; res.depth = d; }
}

/** 확인용: eye에서 look을 보는 카메라(tan, aspect)에 점 p가 비치는 NDC. 뒤에 있으면 null. */
export function projectNdc(eye: Vec3, look: Vec3, tan: number, aspect: number, p: Vec3): { x: number; y: number; depth: number } | null {
  let fx = look.x - eye.x, fy = look.y - eye.y, fz = look.z - eye.z;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;
  let rx = -fz, rz = fx;
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl; rz /= rl;
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z;
  const depth = dx * fx + dy * fy + dz * fz;
  if (depth <= 1e-6) return null;
  return { x: (dx * rx + dz * rz) / (depth * tan * aspect), y: (dx * ux + dy * uy + dz * uz) / (depth * tan), depth };
}
