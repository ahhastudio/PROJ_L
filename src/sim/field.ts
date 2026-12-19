// 360도 들판: 집이 원점, wx = 동쪽, wy = 북쪽(m). 방위는 라디안, 0 = 정북, 시계 방향.
import { playerLevel, regionAt, regionGoldFactor, regionsOf } from './regions';
import type { Population } from './population';
import { Rng } from './rng';
import { monsterGold, monsterHp } from './spawn';
import type { Balance, GameData, LandmarkDef, Monster, Progress, SectorDef, ZoneDef } from './types';

/** 볼거리 몬스터의 key 앞머리 */
export const WONDER_PREFIX = 'wonder:';
const TAU = 2 * Math.PI;

/** 기술이 발사선을 따라 날아갈 수 있는 최대 거리. 마당 어디서 쏘든 정북 끝의 마왕에 닿도록 마당 반지름만큼 더한다. */
export function maxShotDistance(b: Balance): number {
  return b.roadLength + b.yardRadius;
}

/** 방위를 [0, 2π)로. */
export function normBearing(b: number): number {
  const v = ((b % TAU) + TAU) % TAU;
  return v >= TAU ? 0 : v;
}

/** 세계 좌표 → 발사 기준 좌표(발사 지점 원점, d = 발사 방향, x = 오른쪽 +). */
export function toLocal(wx: number, wy: number, ox: number, oy: number, bearing: number): { d: number; x: number } {
  const dx = wx - ox, dy = wy - oy;
  const s = Math.sin(bearing), c = Math.cos(bearing);
  return { d: dx * s + dy * c, x: dx * c - dy * s };
}

/** 발사 기준 좌표 → 세계 좌표. */
export function toWorld(d: number, x: number, ox: number, oy: number, bearing: number): { wx: number; wy: number } {
  const s = Math.sin(bearing), c = Math.cos(bearing);
  return { wx: ox + d * s + x * c, wy: oy + d * c - x * s };
}

/** 마당 울타리 안, 집 밖으로 옮긴다. 집 한가운데면 정북으로 밀어낸다. */
export function clampToYard(wx: number, wy: number, b: Balance): { wx: number; wy: number } {
  const r = Math.hypot(wx, wy);
  if (r > b.yardRadius) return { wx: (wx / r) * b.yardRadius, wy: (wy / r) * b.yardRadius };
  if (r === 0) return { wx: 0, wy: b.houseRadius };
  if (r < b.houseRadius) return { wx: (wx / r) * b.houseRadius, wy: (wy / r) * b.houseRadius };
  return { wx, wy };
}

/** 집에서 거리 r의 구간. roadLength 이상이면 마지막 구간. */
export function zoneAt(r: number, data: GameData): ZoneDef {
  const zones = data.zones.zones;
  for (const z of zones) if (r < z.to) return z;
  return zones[zones.length - 1];
}

const mod360 = (v: number): number => ((v % 360) + 360) % 360;

/** 방위의 구역. 구역 경계는 시계 방향으로 다음 구역 몫. */
export function sectorAt(bearing: number, data: GameData): SectorDef {
  // 도 단위 변환의 부동소수 오차로 경계가 뒤집히지 않도록 반올림한다
  const deg = Math.round(normBearing(bearing) * (180 / Math.PI) * 1e6) / 1e6;
  for (const s of data.sectors) {
    if (mod360(deg - s.fromDeg) < s.toDeg - s.fromDeg) return s;
  }
  return data.sectors[0];
}

/** 방향마다 다른 배율은 집 근처에서는 거의 1이고, regions.rampTo(m)까지 가며 다 걸린다(처음에는 어느 쪽으로 쏴도 벌린다). */
/** 거리 r(m)의 일반 몬스터 골드 배율: field.gold에 근거리 감액 곡선(field.goldNear, 실험용)을 곱한다. */
export function fieldGold(r: number, b: Balance): number {
  const near = b.field.goldNear;
  if (!near) return b.field.gold;
  const k = Math.min(1, Math.max(0, r / near.to));
  const s = k * k * (3 - 2 * k);
  return b.field.gold * (near.mult + (1 - near.mult) * s);
}

export function sectorScale(mult: number, r: number, b: Balance): number {
  return mult ** Math.min(1, Math.max(0, r) / b.regions.rampTo);
}

/** 몬스터가 살지 않는 구역(왕국)의 방위인가. */
export function peacefulAt(bearing: number, data: GameData): boolean {
  return sectorAt(bearing, data).densityMult === 0;
}

/** 세계 좌표의 방위. */
function bearingOf(wx: number, wy: number): number {
  return normBearing(Math.atan2(wx, wy));
}

/** (seed, cx, cy)를 섞은 칸 난수 씨앗. 음수 칸에서도 이웃끼리 겹치지 않게 한 값씩 섞는다. */
function cellSeed(seed: number, cx: number, cy: number): number {
  const mix = (h: number): number => {
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
    return h ^ (h >>> 16);
  };
  let h = mix(Math.imul(seed | 0, 0x9e3779b1));
  h = mix(h ^ Math.imul(cx | 0, 0x85ebca77));
  h = mix(h ^ Math.imul(cy | 0, 0xc2b2ae3d));
  return h >>> 0;
}

function makeMonster(key: string, type: string, wx: number, wy: number, hp: number, gold: number, data: GameData): Monster {
  const def = data.monsters[type];
  return {
    id: 0, key, type, d: 0, x: 0, wx, wy, hp, maxHp: hp, gold,
    radius: def.radius, height: def.height, demonic: def.demonic, blocksRoad: def.blocksRoad, alive: true, burned: false,
  };
}

// 실제 세계에서는 시드 재추첨 대신 같은 번호의 현재 자리를 투영한다.
export function populationCell(pop: Population, cx: number, cy: number, data: GameData,
  emit: (m: Monster) => void, inside?: (x: number, y: number, id: number) => boolean): void {
  const b = data.balance;
  pop.cellMembers(cx, cy, (id, wx, wy) => {
    if (inside && !inside(wx, wy, id)) return;
    const r = Math.hypot(wx, wy);
    const sector = sectorAt(Math.atan2(wx, wy), data);
    const type = pop.species(id);
    const m = makeMonster('world:' + id, type, wx, wy,
      // 동·서쪽은 멀어질수록 세진다(cellMonsters와 같은 배율)
      monsterHp(type, r, data) * sectorScale(sector.hpMult, r, b) * b.field.hp,
      monsterGold(type, r, data) * sectorScale(sector.goldMult, r, b) * fieldGold(r, b), data);
    m.worldId = id;
    m.population = pop;
    emit(m);
  });
}

/** 칸 (cx, cy)의 무리. 같은 인자면 언제나 같은 결과. 무리 구성원은 칸 밖 packSpread까지 나갈 수 있다. */
export function cellMonsters(seed: number, cx: number, cy: number, data: GameData): Monster[] {
  const b = data.balance;
  const cs = b.cellSize;
  const rng = new Rng(cellSeed(seed, cx, cy));
  const centreX = (cx + 0.5) * cs, centreY = (cy + 0.5) * cs;
  const expected = zoneAt(Math.hypot(centreX, centreY), data).density
    * sectorAt(bearingOf(centreX, centreY), data).densityMult;
  const packs = Math.floor(expected) + (rng.next() < expected - Math.floor(expected) ? 1 : 0);

  const out: Monster[] = [];
  for (let i = 0; i < packs; i++) {
    const px = (cx + rng.next()) * cs, py = (cy + rng.next()) * cs;
    const zone = zoneAt(Math.hypot(px, py), data);
    const sector = sectorAt(bearingOf(px, py), data);
    const size = rng.int(b.packMin, b.packMax);
    for (let j = 0; j < size; j++) {
      const angle = rng.next() * TAU;
      const dist = b.packSpread * Math.sqrt(rng.next());
      const type = zone.types[rng.int(0, zone.types.length - 1)];
      const wx = px + dist * Math.sin(angle), wy = py + dist * Math.cos(angle);
      const r = Math.hypot(wx, wy);
      if (r < b.safeRadius || r > b.roadLength) continue;
      if (peacefulAt(bearingOf(wx, wy), data)) continue;      // 이웃 구역의 무리가 왕국으로 넘어오지 않는다
      out.push(makeMonster(
        `${cx}:${cy}:${i}:${j}`, type, wx, wy,
        monsterHp(type, r, data) * sectorScale(sector.hpMult, r, b) * b.field.hp, monsterGold(type, r, data) * sectorScale(sector.goldMult, r, b) * fieldGold(r, b), data,
      ));
    }
  }
  return out;
}

/** (wx, wy)에서 radius 안의 들판 몬스터. 칸 경계를 넘는 무리도 빠뜨리지 않는다. */
export function monstersNear(seed: number, wx: number, wy: number, radius: number, data: GameData): Monster[] {
  const b = data.balance;
  const cs = b.cellSize;
  const reach = radius + b.packSpread;
  const out: Monster[] = [];
  for (let cx = Math.floor((wx - reach) / cs); cx <= Math.floor((wx + reach) / cs); cx++) {
    for (let cy = Math.floor((wy - reach) / cs); cy <= Math.floor((wy + reach) / cs); cy++) {
      for (const m of cellMonsters(seed, cx, cy, data)) {
        if (Math.hypot(m.wx - wx, m.wy - wy) <= radius) out.push(m);
      }
    }
  }
  return out;
}

/** 이벤트 대상 하나를 몬스터로. 체력·골드는 LandmarkDef의 배율을 쓴다. */
export function landmarkMonster(def: LandmarkDef, data: GameData): Monster {
  const b = data.balance;
  const bearing = (def.bearingDeg * Math.PI) / 180;
  const hp = b.baseHp * def.hpMult * Math.exp(b.hpGrowthPerMeter * def.r);
  const gold = b.baseGold * def.goldMult * Math.exp(b.hpGrowthPerMeter * b.goldExponent * def.r);
  return makeMonster(`landmark:${def.id}`, def.kind, def.r * Math.sin(bearing), def.r * Math.cos(bearing), hp, gold, data);
}

/**
 * 발사선 몬스터: (ox, oy)에서 bearing으로 maxShotDistance까지 뻗는 선의 좌우 corridorHalf 안 들판 몬스터, 결계 고리,
 * 그리고 선에 걸리는 마왕·이벤트 대상. d·x를 채우고 d 오름차순, id는 배열 순번.
 */
export function corridorMonsters(
  seed: number, ox: number, oy: number, bearing: number, data: GameData, progress: Progress,
  visitors: Monster[] = [], population?: Population, from = 0, until = Infinity, corridorHalf = data.balance.corridorHalf,
): Monster[] {
  const b = data.balance;
  const L = maxShotDistance(b);
  const cs = b.cellSize;
  const out: Monster[] = [];
  const place = (m: Monster): { d: number; x: number } => {
    const l = toLocal(m.wx, m.wy, ox, oy, bearing);
    m.d = l.d;
    m.x = l.x;
    return l;
  };

  if (from === 0 && (population || !peacefulAt(bearing, data))) {
    for (const m of visitors) {
      const l = place(m);
      if (m.alive && l.d > 0 && l.d <= L && Math.abs(l.x) <= corridorHalf) out.push(m);
    }
  }

  // 들판: 무리 중심이 발사선에서 corridorHalf + packSpread 안에 있을 수 있는 칸을 모두 훑는다
  const start = toWorld(from, 0, ox, oy, bearing);
  const end = toWorld(Math.min(L, until), 0, ox, oy, bearing);
  const pad = corridorHalf + (population ? 0 : b.packSpread);
  const cellPad = pad + (cs * Math.SQRT2) / 2;
  for (let cx = Math.floor((Math.min(start.wx, end.wx) - pad) / cs); cx <= Math.floor((Math.max(start.wx, end.wx) + pad) / cs); cx++) {
    for (let cy = Math.floor((Math.min(start.wy, end.wy) - pad) / cs); cy <= Math.floor((Math.max(start.wy, end.wy) + pad) / cs); cy++) {
      const c = toLocal((cx + 0.5) * cs, (cy + 0.5) * cs, ox, oy, bearing);
      const gap = c.d < 0 ? Math.hypot(c.d, c.x) : c.d > L ? Math.hypot(c.d - L, c.x) : Math.abs(c.x);
      if (gap > cellPad) continue;
      if (population) {
        populationCell(population, cx, cy, data, m => { place(m); out.push(m); }, (wx, wy) => {
          const l = toLocal(wx, wy, ox, oy, bearing);
          return l.d > from && l.d <= until && l.d <= L && Math.abs(l.x) <= corridorHalf;
        });
        continue;
      }
      for (const m of cellMonsters(seed, cx, cy, data)) {
        const l = place(m);
        if (l.d > 0 && l.d <= L && Math.abs(l.x) <= corridorHalf) out.push(m);
      }
    }
  }

  // 내 레벨이 넉넉히 높은(초록) 구역의 적은 골드가 줄어든다(마당 손님은 판마다 같은 개체라 한 번만 줄이지 않도록 뺀다)
  const regions = regionsOf(data);
  const level = playerLevel(progress);
  for (const m of out) {
    if (m.visitor) continue;
    const g = regionAt(m.wx, m.wy, regions, data);
    if (g) m.gold *= regionGoldFactor(g, progress, data, level);
  }
  if (from > 0) return out.sort((a, b) => a.d - b.d);

  // 결계 고리: 발사선이 집 중심 반지름 R 원과 앞쪽에서 만나는 점
  const ux = Math.sin(bearing), uy = Math.cos(bearing);
  const pu = ox * ux + oy * uy;
  const wards: [string, number][] = [
    ...data.zones.gatekeepers.map((R): [string, number] => ['gatekeeper', R]),
    ['barrier', data.zones.barrierAt],
  ];
  for (const [type, R] of wards) {
    const disc = pu * pu - (ox * ox + oy * oy) + R * R;
    if (disc < 0) continue;
    const t = -pu + Math.sqrt(disc);
    if (!(t > 0 && t <= L)) continue;
    // 인간 왕국 쪽에는 결계가 없다
    if (peacefulAt(Math.atan2(ox + t * ux, oy + t * uy), data)) continue;
    const m = makeMonster(`ward:${R}`, type, ox + t * ux, oy + t * uy,
      monsterHp(type, R, data), monsterGold(type, R, data), data);
    m.d = t;
    m.x = 0;
    out.push(m);
  }

  // 마왕과 이벤트 대상: 몸 반지름까지 발사선에 걸리면
  const lordAt = data.zones.demonLordAt;
  const lord = makeMonster('lord', 'demonLord', 0, lordAt,
    monsterHp('demonLord', lordAt, data), monsterGold('demonLord', lordAt, data), data);
  const keep = data.zones.humanCastleAt;
  // 인간 성은 가까이 있어도 마왕만큼 단단하다
  const castle = makeMonster('castle', 'humanCastle', 0, -keep,
    monsterHp('humanCastle', lordAt, data), monsterGold('humanCastle', lordAt, data), data);
  const wonders = data.wonders.filter((w) => !progress.wondersDone.includes(w.id)).map((w) => {
    const r = Math.hypot(w.x, w.y);
    return makeMonster(`${WONDER_PREFIX}${w.id}`, w.type, w.x, w.y, monsterHp(w.type, r, data), monsterGold(w.type, r, data), data);
  });
  const specials = [...(progress.demonLordDefeated ? [] : [lord]), ...(progress.castleFallen ? [] : [castle]), ...wonders, ...data.landmarks.filter((l) => !progress.landmarksDone.includes(l.id)).map((l) => landmarkMonster(l, data))];
  for (const m of specials) {
    const l = place(m);
    if (l.d > 0 && l.d <= L && Math.abs(l.x) <= corridorHalf + m.radius) out.push(m);
  }

  out.sort((a, c) => a.d - c.d);
  out.forEach((m, i) => { m.id = i; });
  return out;
}

const SPECIAL_TYPES = new Set(['demonLord', 'gatekeeper', 'barrier', 'humanCastle']);
/** 보스·결계·랜드마크 등 일반 무리와 구분하는 대상. */
export function isSpecial(m: Monster | undefined): boolean {
  return !!m && (!!m.boss || m.blocksRoad || SPECIAL_TYPES.has(m.type) || /^(landmark|ward|wonder|lord|castle)/.test(m.key));
}
