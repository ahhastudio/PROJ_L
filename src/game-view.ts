// 게임 상태 → HudView(순수, 단위 테스트 대상).
import { aimState, type GameMode } from './game-flow';
import { normBearing } from './sim/field';
import type { ClassId, GameData, Monster, PartyStats, Progress } from './sim/types';
import { CLASS_LABEL } from './ui/class-label';
import { CLASS_ORDER } from './sim/types';
import type { HudView } from './ui/hud';

const DEG = Math.PI / 180;

/** 습격 중 HUD가 쓰는 값: 남은 몬스터 수, 용사에게서 가장 가까운 몬스터까지 거리(m)와 그 방위(라디안). */
export interface RaidInfo { left: number; distance: number; bearing: number; }

/** 살아 있는 습격 몬스터 중 용사(hx, hy)에게 가장 가까운 놈. 다 쓰러졌으면 null. */
export function nearestRaider(monsters: readonly Monster[], hx: number, hy: number): RaidInfo | null {
  let left = 0;
  let best: Monster | null = null;
  let bestD = Infinity;
  for (const m of monsters) {
    if (!m.alive) continue;
    left++;
    const d = Math.hypot(m.wx - hx, m.wy - hy);
    if (d < bestD) { bestD = d; best = m; }
  }
  if (!best) return null;
  return { left, distance: bestD, bearing: normBearing(Math.atan2(best.wx - hx, best.wy - hy)) };
}

export interface HudState {
  mode: GameMode;
  /** 화면이 보는 방위(차지 흔들림 포함) */
  bearing: number;
  progress: Progress;
  stats: PartyStats;
  /** 해금된 직업(정리 중 포함) */
  unlocked: ClassId[];
  /** 차지 비율 0..1(마당에서만 쓴다) */
  charge: number;
  /** 세로 조준(라디안, 위 +; 조준점 상태용). 없으면 0 */
  pitch?: number;
  /** 판 기록: 처치·골드·맨 앞 기술 거리·배속. 판·결과 밖이면 null */
  run: { kills: number; gold: number; lead: number; fastForward: number } | null;
  /** 습격 중이면 nearestRaider 결과(없으면 null) */
  raid?: RaidInfo | null;
  /** 다음 발사가 합동기로 예약됐나 */
  unionArmed?: boolean;
}

/** 트리에서 새로 고용한 동료가 있으면 알림 글(주인공으로 바꾸는 법), 없으면 null. */
export function hireNotice(before: readonly ClassId[], after: readonly ClassId[], touch: boolean): string | null {
  const hired = CLASS_ORDER.filter((c) => after.includes(c) && !before.includes(c));
  if (hired.length === 0) return null;
  const slot = CLASS_ORDER.indexOf(hired[hired.length - 1]);
  // 조사: 2(이)를, 3(삼)을, 4(사)를
  const how = touch ? '초상화를' : `숫자키 ${slot + 1}${slot + 1 === 3 ? '을' : '를'}`;
  return `${hired.map((c) => CLASS_LABEL[c]).join('·')} 합류! ${how} 두 번 누르면 주인공이 된다`;
}

export function buildHudView(s: HudState, data: GameData): HudView {
  const p = s.progress;
  const flying = s.mode === 'run' || s.mode === 'result';
  const cleaning = p.cleanup.remaining > 0 ? [...p.cleanup.classes] : [];
  const raid = s.mode === 'raid' && s.raid ? s.raid : null;
  return {
    phase: s.mode === 'tree' || s.mode === 'ending' ? 'hidden' : flying ? 'run' : 'yard',
    bearing: s.bearing,
    landmarks: data.landmarks
      .filter((l) => !p.landmarksDone.includes(l.id))
      .map((l) => ({ bearing: l.bearingDeg * DEG, kind: l.kind, reachable: l.r <= p.bestDistance })),
    raidBearing: raid ? raid.bearing : null,
    raid: raid ? { left: raid.left, distance: raid.distance } : null,
    bestDistance: p.bestDistance,
    sanctuaryRadius: s.stats.active.includes('priest') ? s.stats.priest.reach : 0,
    skillDistance: flying && s.run ? s.run.lead : null,
    gold: p.gold,
    run: flying && s.run ? { kills: s.run.kills, gold: s.run.gold } : null,
    unlocked: s.unlocked,
    main: s.stats.main,
    cleaning,
    cleanupRemaining: Math.max(0, p.cleanup.remaining),
    charge: s.mode === 'yard' || s.mode === 'raid' ? s.charge : 0,
    union: { unlocked: s.stats.union.unlocked, gauge: p.unionGauge, armed: s.unionArmed === true },
    fastForward: s.mode === 'run' && s.run ? s.run.fastForward : 1,
    aim: aimState(s.pitch ?? 0, data.balance.camera),
  };
}
