// 마당 숄더뷰의 구도(순수 계산, three 없음 — 단위 테스트 대상).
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
  /** 휴대폰 가로처럼 넓은 화면(가로/세로 ≥ minAspect): 아래 가운데 HUD 칸·차지 막대를 피해 용사를 조금 더 왼쪽 위에 둔다 */
  phone: { minAspect: number; anchorX: number; anchorY: number };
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
 * 숄더뷰의 눈(eye)과 시선이 닿는 점(look). look은 조준선 위의 점이라 화면 가운데가 기술이 가는 곳을 가리킨다.
 * 눈은 시선 방향 f, 오른쪽 r, 위 u(기울임 없음)에서 용사 가슴이 (anchorX, anchorY)에 비치도록 놓는다.
 */
export function yardFrame(inp: YardFrameInput, t: FrameTuning, eye: Vec3, look: Vec3): void {
  const dir = aimDirection(inp.bearing, inp.pitch, { x: 0, y: 0, z: 0 });
  look.x = inp.heroX + dir.x * inp.lookDist;
  look.y = inp.aimHeight + dir.y * inp.lookDist;
  look.z = inp.heroZ + dir.z * inp.lookDist;
  const px = inp.heroX, py = t.chestHeight, pz = inp.heroZ;
  const tan = Math.max(1e-4, inp.tan);
  const anchor = frameAnchor(inp.aspect, t, { x: 0, y: 0 });
  const sx = anchor.x * inp.aspect * tan, sy = (anchor.y - t.pitchSink * Math.max(0, inp.pitch)) * tan;
  const depth0 = t.depth * Math.pow(Math.max(1e-4, inp.tanYard) / tan, t.dolly);
  let fx = dir.x, fy = dir.y, fz = dir.z;
  for (let i = 0; i < ITERATIONS; i++) {
    // 오른쪽 r = f × 위(0,1,0), 위 u = r × f
    let rx = -fz, rz = fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl; rz /= rl;
    const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
    // 가슴 = 눈 + D·(f + sx·r + sy·u)
    const wx = fx + sx * rx + sy * ux, wy = fy + sy * uy, wz = fz + sx * rz + sy * uz;
    let d = depth0;
    if (wy > 0 && py - d * wy < t.minEyeHeight) d = Math.max(t.minDepth, (py - t.minEyeHeight) / wy);
    eye.x = px - d * wx;
    eye.y = Math.max(t.minEyeHeight, py - d * wy);
    eye.z = pz - d * wz;
    // 시선을 다시 조준선 위의 점으로
    const lx = look.x - eye.x, ly = look.y - eye.y, lz = look.z - eye.z;
    const ll = Math.hypot(lx, ly, lz) || 1;
    fx = lx / ll; fy = ly / ll; fz = lz / ll;
  }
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
