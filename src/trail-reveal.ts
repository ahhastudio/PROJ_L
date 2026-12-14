// 날아간 기술이 지난 길을 지도에서 밝힌다. 추적 중인 공격·연속공격·마당 동료 기술이 함께 쓴다.
import { SHOT_REVEAL, UNION_REVEAL, type Fog } from './sim/fog';
import { toWorld } from './sim/field';
import type { Projectile } from './sim/types';

export class TrailReveal {
  /** 기술마다 지난번에 밝힌 자리. 끝난 기술은 null(다시 다루지 않는다) */
  private readonly last = new WeakMap<Projectile, { x: number; y: number } | null>();

  /** 바뀐 칸이 있으면 true. 처음 보는 기술은 발사 지점부터 밝힌다(느린 프레임에 한 번에 날아가 끝났어도). */
  update(fog: Fog, ps: readonly Projectile[]): boolean {
    let changed = false;
    for (const p of ps) {
      const from = this.last.get(p);
      if (from === null) continue;
      const w = toWorld(p.d, p.x, p.ox, p.oy, p.bearing);
      const start = from ?? { x: p.ox, y: p.oy };
      changed = fog.revealSegment(start.x, start.y, w.wx, w.wy, p.union ? UNION_REVEAL : SHOT_REVEAL) || changed;
      this.last.set(p, p.alive ? { x: w.wx, y: w.wy } : null);
    }
    return changed;
  }
}
