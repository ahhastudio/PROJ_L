// 게임 상태 → HudView(순수, 단위 테스트 대상). 습격·합동기 칸은 이후 태스크까지 숨겨 둔다.
import { aimState, type GameMode } from './game-flow';
import type { ClassId, GameData, PartyStats, Progress } from './sim/types';
import type { HudView } from './ui/hud';

const DEG = Math.PI / 180;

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
}

export function buildHudView(s: HudState, data: GameData): HudView {
  const p = s.progress;
  const flying = s.mode === 'run' || s.mode === 'result';
  const cleaning = p.cleanup.remaining > 0 ? [...p.cleanup.classes] : [];
  return {
    phase: s.mode === 'tree' ? 'hidden' : flying ? 'run' : 'yard',
    bearing: s.bearing,
    landmarks: data.landmarks
      .filter((l) => !p.landmarksDone.includes(l.id))
      .map((l) => ({ bearing: l.bearingDeg * DEG, kind: l.kind, reachable: l.r <= p.bestDistance })),
    raidBearing: null,
    bestDistance: p.bestDistance,
    sanctuaryRadius: s.stats.active.includes('priest') ? s.stats.priest.reach : 0,
    skillDistance: flying && s.run ? s.run.lead : null,
    gold: p.gold,
    run: flying && s.run ? { kills: s.run.kills, gold: s.run.gold } : null,
    unlocked: s.unlocked,
    cleaning,
    cleanupRemaining: Math.max(0, p.cleanup.remaining),
    charge: s.mode === 'yard' ? s.charge : 0,
    union: { unlocked: false, gauge: 0 },
    fastForward: s.mode === 'run' && s.run ? s.run.fastForward : 1,
    aim: aimState(s.pitch ?? 0, data.balance.camera),
  };
}
