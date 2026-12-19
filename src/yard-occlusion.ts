// 마당 가림 판정(순수 계산, three 없음 — 단위 테스트 대상).
// 차지 백뷰 카메라가 물러나면 집·나무·소품·울타리 칸이 카메라와 파티 사이에 들 수 있다.
// 가리는 것은 흐려지고(또는 숨고), 이력(hysteresis)이 있어 가장자리에서 깜빡이지 않는다.
// 좌표는 sim(집 기준, 동 +x, 북 +y, 높이 h).

/** 세로 원기둥으로 어림한 가림체. */
export interface Occluder { x: number; y: number; radius: number; height: number; }

export interface Point3 { x: number; y: number; h: number; }

/**
 * 카메라 cam에서 target을 볼 때 o가 가리는가. margin(m)만큼 원기둥을 부풀려 본다.
 * 카메라가 원기둥 안에 있으면 늘 가린다. 아니면 수평으로 가장 가까운 선분 위 점이 원기둥 안이고 그 높이가 원기둥보다 낮으면 가린다.
 * 과녁 너머(선분 밖)는 보지 않는다.
 */
export function occludes(o: Occluder, cam: Point3, target: Point3, margin = 0): boolean {
  const r = o.radius + margin;
  const cx = cam.x - o.x, cy = cam.y - o.y;
  if (cx * cx + cy * cy < r * r && cam.h < o.height + margin) return true;
  const dx = target.x - cam.x, dy = target.y - cam.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 1e-12 ? Math.min(1, Math.max(0, -(cx * dx + cy * dy) / l2)) : 0;
  const px = cx + dx * t, py = cy + dy * t;
  if (px * px + py * py >= r * r) return false;
  const h = cam.h + (target.h - cam.h) * t;
  return h < o.height + margin;
}

/** 카메라가 원기둥 안(몸통 속)에 있는가. 그러면 반투명이 아니라 아예 숨긴다. */
export function cameraInside(o: Occluder, cam: Point3, margin = 0): boolean {
  const cx = cam.x - o.x, cy = cam.y - o.y;
  const r = o.radius + margin;
  return cx * cx + cy * cy < r * r && cam.h < o.height + margin;
}

/** 가림 상태 하나: 들어갈 때는 margin 0, 풀릴 때는 hysteresis만큼 더 벗어나야 한다. */
export class OcclusionTrack {
  /** 지금 가린다고 보는가 */
  hidden = false;
  /** 카메라가 몸통 안에 있다고 보는가(같은 이력) */
  inside = false;

  constructor(readonly o: Occluder, private readonly hysteresis: number) {}

  /** targets 중 하나라도 가리면 가림. 바뀐 결과를 돌려준다. */
  update(cam: Point3, targets: readonly Point3[]): boolean {
    const m = this.hidden ? this.hysteresis : 0;
    let hit = false;
    for (const t of targets) if (occludes(this.o, cam, t, m)) { hit = true; break; }
    this.hidden = hit;
    this.inside = cameraInside(this.o, cam, this.inside ? this.hysteresis : 0);
    return hit;
  }
}

/** 흐림 정도를 목표로 가져간다(1/초 rate). 아주 가까우면 딱 맞춘다. */
export function approachAlpha(alpha: number, target: number, rate: number, dt: number): number {
  const d = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const a = alpha + (target - alpha) * (1 - Math.exp(-rate * d));
  return Math.abs(a - target) < 0.005 ? target : a;
}

/** 마당 안 발사점에서 조준선이 둥근 울타리를 지나는 방위. 이미 밖으로 나간 공격은 제외한다. */
export function fenceCrossing(radius: number, x: number, y: number, bearing: number, travelled = 0): number | null {
  const dx = Math.sin(bearing), dy = Math.cos(bearing);
  const along = x * dx + y * dy;
  const disc = radius * radius - x * x - y * y + along * along;
  if (disc < 0) return null;
  const distance = Math.sqrt(disc) - along;
  if (distance < travelled) return null;
  return Math.atan2(x + dx * distance, y + dy * distance);
}
