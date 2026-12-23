// 게임 상태 → HudView(순수, 단위 테스트 대상).
import { aimState, type GameMode } from './game-flow';
import { canJoin, cooldownLeft, findUnion } from './sim/unions';
import { normBearing } from './sim/field';
import type { ClassId, GameData, Monster, PartyStats, Progress } from './sim/types';
import type { HudView } from './ui/hud';
import type { Fog } from './sim/fog';

const DEG = Math.PI / 180;

/** 집에서 이 거리(m) 안에 들어온 습격 몬스터를 몰려온 무리로 센다(음악). */
const CROWD_RANGE = 70;

/** 습격 중 HUD와 음악이 쓰는 값: 남은 몬스터 수, 집 가까이 온 수, 용사에게서 가장 가까운 몬스터까지 거리(m)와 그 방위(라디안). */
export interface RaidInfo { left: number; near: number; distance: number; bearing: number; }

/** 살아 있는 습격 몬스터 중 용사(hx, hy)에게 가장 가까운 놈. 다 쓰러졌으면 null. */
export function nearestRaider(monsters: readonly Monster[], hx: number, hy: number): RaidInfo | null {
  let left = 0, near = 0;
  let best: Monster | null = null;
  let bestD = Infinity;
  for (const m of monsters) {
    if (!m.alive) continue;
    left++;
    if (!m.queued && m.d < CROWD_RANGE) near++;
    const d = (m.wx - hx)**2 + (m.wy - hy)**2;
    if (d < bestD) { bestD = d; best = m; }
  }
  if (!best) return null;
  return { left, near, distance: Math.sqrt(bestD), bearing: normBearing(Math.atan2(best.wx - hx, best.wy - hy)) };
}

export interface HudState {
  mode: GameMode;
  /** 화면이 보는 방위(차지 흔들림 포함) */
  bearing: number;
  progress: Progress;
  /** 지도 안개 */
  fog?: Fog;
  stats: PartyStats;
  /** 해금된 직업(정리 중 포함) */
  unlocked: ClassId[];
  /** 차지 비율 0..1(마당에서만 쓴다) */
  charge: number;
  /** 세로 조준(라디안, 위 +; 조준점 상태용). 없으면 0 */
  pitch?: number;
  /** 판 기록: 처치·골드·맨 앞 기술 거리·배속·남은 힘(0..1). 판·결과 밖이면 null */
  run: { kills: number; gold: number; lead: number; /** 하늘로 쏜 공격의 높이(m) */ high?: number | null; fastForward: number; life?: number } | null;
  /** 습격 중이면 nearestRaider 결과(없으면 null) */
  raid?: RaidInfo | null;
  /** 습격 중 집의 상태(1 멀쩡 .. 0 엉망) */
  house?: number;
  /** 습격 중 울타리의 상태(없으면 null) */
  fence?: number | null;
  /** 습격 전 동료 배치 중 */
  placing?: boolean;
  /** 다음 발사에 합류하기로 고른 동료 */
  joined?: readonly ClassId[];
  /** 새로 고용해 아직 눌러 보지 않은 직업 */
  fresh?: readonly ClassId[];
}

/** 트리에서 새로 고용한 직업(초상화 테두리로 알린다). */
export function newlyHired(before: readonly ClassId[], after: readonly ClassId[]): ClassId[] {
  return after.filter((c) => !before.includes(c));
}

/** 쿨타임이 도는 사람(주인공 포함)의 남은 비율(0..1)과 초. */
function cooldownsOf(s: HudState, data: GameData): HudView['cooldowns'] {
  const out: HudView['cooldowns'] = {};
  for (const c of s.stats.active) {
    const seconds = s.progress.cooldowns[c];
    if (seconds > 0) out[c] = { left: cooldownLeft(s.progress, c, s.stats, data), seconds };
  }
  return out;
}

export function buildHudView(s: HudState, data: GameData): HudView {
  const p = s.progress;
  const leader = s.mode === 'raid' ? null : s.stats.main;
  const flying = s.mode === 'run' || s.mode === 'result';
  const cleaning = p.cleanup.remaining > 0 ? [...p.cleanup.classes] : [];
  const raid = s.mode === 'raid' && s.raid ? s.raid : null;
  return {
    phase: s.placing || s.mode === 'tree' || s.mode === 'ending' ? 'hidden' : flying ? 'run' : 'yard',
    bearing: s.bearing,
    fog: s.fog,
    landmarks: data.landmarks
      .filter((l) => !l.hidden && !p.landmarksDone.includes(l.id))
      .map((l) => ({ bearing: l.bearingDeg * DEG, r: l.r, kind: l.kind, reachable: l.r <= p.bestDistance })),
    raidBearing: raid ? raid.bearing : null,
    raid: raid ? { left: raid.left, distance: raid.distance, house: s.house ?? 1, fence: s.fence ?? null } : null,
    bestDistance: p.bestDistance,
    humanCastle: p.castleFallen ? null : data.zones.humanCastleAt,
    sanctuaryRadius: 0,
    skillDistance: flying && s.run ? s.run.lead : null,
    skillHeight: flying && s.run ? s.run.high ?? null : null,
    power: s.mode === 'run' && s.run ? s.run.life ?? null : null,
    gold: p.gold,
    run: flying && s.run ? { kills: s.run.kills, gold: s.run.gold } : null,
    unlocked: s.unlocked,
    main: leader,
    fresh: leader ? s.fresh ?? [] : [],
    cleaning,
    cleanupRemaining: Math.max(0, p.cleanup.remaining),
    cleanupDuration: p.cleanup.duration ?? data.balance.cleanupSeconds,
    charge: s.mode === 'yard' ? s.charge : 0,
    cooldowns: cooldownsOf(s, data),
    ready: s.stats.active.filter((c) => canJoin(p, s.stats, c, leader)),
    joined: s.joined ?? [],
    teamName: s.joined?.length ? findUnion(leader ? [leader, ...s.joined] : s.joined, data)?.name : undefined,
    fastForward: s.mode === 'run' && s.run ? s.run.fastForward : 1,
    aim: aimState(s.pitch ?? 0, data.balance.camera),
  };
}

/** 새 게임에서 첫 두 발 사이에만 보이는 조작 안내. */
export function firstPlayHint(p: Progress, charge: number, canBuy: boolean, touch: boolean): string | undefined {
  if (p.runs === 0) {
    if (charge >= 1) return 'Release to fire!';
    if (charge > 0) return 'Keep holding to charge…';
    return touch ? 'Hold Fire to charge' : 'Hold Space or left click to charge';
  }
  if (p.runs !== 1 || charge > 0) return;
  if (canBuy && !Object.values(p.levels).some(n => n > 0)) return touch ? 'Tap Skills to upgrade' : 'Press T to upgrade';
  return 'Fire in a new direction to reveal the map';
}

/** 저장된 최고 기록을 처음 넘어선 지역만 표시한다. 한 발로 여러 경계를 넘을 수 있다. */
export function newRegions(previous: number, best: number, data: GameData): string[] {
  return data.zones.zones.filter(z => previous < z.from && z.from <= best).map(z => z.name);
}
