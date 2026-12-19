# Archer Pierce / Multishot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 궁수를 Pierce(좁고 강한 관통 한 발)와 Multishot(부채꼴 여러 발) 두 타입으로 나누고, 공격력 노드를 합치고, 10레벨 노드에 5·10레벨 보너스를 붙인다.

**Architecture:** 노드 데이터(`nodes.json`)에 선택 필드 `milestones`를 더해 `computeStats`가 레벨 5·10 효과를 같이 적용한다. 궁수 타입은 `Progress.archerMode`에 저장하고 `PartyStats.archer.mode`로 계산한다. Multishot은 `RunSim`이 가운데 화살(주 화살) 하나와 `extra: 'volley'` 보조 화살들을 만들고, 보조 화살은 고정 좌우 기울기(`spread`)로 날아간다. 궁수 전용 규칙(보너스·Ricochet·Focus·Homing)은 새 파일 `src/sim/archer.ts`에 모으고 `projectiles.ts`·`run.ts`는 그 함수를 부른다.

**Tech Stack:** TypeScript, Vite, Vitest, three.js

**Spec:** `docs/superpowers/specs/2026-12-20-archer-pierce-multishot-design.md`

## Global Constraints

- 모든 게임 화면 글자는 영어. 노드 `name`/`desc`는 영어로 쓰고, 번역 파일(`src/data/{de,es,ja,pt-BR,tr,zh-CN}.json`, 키는 영어 원문)에 같은 키를 추가한다.
- 노드 `maxLevel` ≤ 10 (기존 테스트 규칙). 새로 `_ii` 노드를 만들지 않는다.
- 궁수 노드 전체를 다 찍는 총비용은 지금과 같게(±5%). 합친 노드는 첫 노드의 `costGrowth`를 쓰고 `baseCost`를 총비용이 같아지게 정한다.
- 합친 공격력의 최대치는 지금과 같다: New String +21/레벨(10), Straight Feathers ×1.183/레벨(10), Eagle Eye ×1.837/레벨(10).
- Zigzag Flight(`archer_wide`)는 +0.25m/레벨, 최대 10 → 기본 0.5m와 합쳐 3.0m. 번개 그림은 없앤다.
- 유물 효과·보호 대상 획득·카메라 추적은 가운데 화살만. 보조 화살은 `MAX_BACKGROUND_SHOTS`에 세지 않는다.
- 타입은 주 공격과 마당 자동 발사에만. 동료 금화(`companionGold`), 습격(`raid.ts`), 합동 공격은 바꾸지 않는다.
- 예전 id `archer_fan`, `archer_seek`, `archer_bounce`, `archer_burst`는 새 노드에 다시 쓰지 않는다.
- 화면 확인은 마지막에 사용자가 한다. 각 작업은 `npx tsc --noEmit`과 관련 테스트만 돌린다.

## Review Focus

1. Pierce만 쓰는 새 세이브: Spread Quiver 전에도 진행이 막히지 않아야 한다 — Spread Quiver가 Hire Archer 바로 다음 칸이고 비용이 낮은지(Task 1 테스트).
2. 예전 세이브의 궁수 레벨이 합칠 때 사라지거나 두 배가 되지 않아야 한다 — 골드 환산 + `_ii` 이동 규칙 순서(Task 2 테스트).
3. Multishot 보조 화살이 포털·성·유물 지점을 부수지 않아야 하고 유물이 화살 수만큼 터지지 않아야 한다(Task 3 테스트).
4. Multishot 상태에서 Spread Quiver가 없는 세이브(`archerMode: 'multi'`인데 노드 0)는 Pierce로 쏜다(Task 1 테스트).
5. Over Yonder 5레벨 + Spread Quiver 없음 → 합쳐지지 않고 Pierce만(Task 1 테스트).

---

### Task 1: 노드 데이터, 보너스 적용, 궁수 타입 능력치

**Files:**
- Modify: `src/data/nodes.json` (궁수 노드), `src/sim/types.ts` (`NodeDef`, `PartyStats.archer`, `Progress`), `src/sim/stats.ts`, `src/sim/progress.ts` (`newProgress`, 새 `setArcherMode`)
- Modify tests: `tests/sim/data.test.ts`, `tests/ui/tree.test.ts` (궁수 갈래 개수 14 → 17, 전체 노드 수)
- Create test: `tests/sim/archer-stats.test.ts`

**Interfaces:**
- Produces:
  - `NodeDef.milestones?: { level: 5 | 10; effects: Effect[]; desc: string }[]` — `desc`는 영어 한 줄(툴팁에 씀).
  - `Progress.archerMode?: 'pierce' | 'multi'` (없으면 `'pierce'`)
  - `PartyStats.archer` 추가 필드: `mode: 'pierce' | 'multi'`, `merged: boolean`, `arrows: number`, `fanDeg: number`, `volley: number`, `focus: number`, `homing: number`, `ricochet: number`, `speed: number`, `sway: number`, `firstCrit: boolean`, `smallKeep: number`, `killRefund: number`, `afterimage: number`, `critBurst: number`, `critStreak: number`, `structureBreak: number`, `bossPin: number`, `heavyCenter: boolean`, `look: { thick: boolean; tail: boolean; bigCharge: boolean; zigzag: number }`
  - `setArcherMode(p: Progress, mode: 'pierce' | 'multi', data: GameData): boolean` — Multishot 해금 전 `'multi'`는 false.
  - 새 `STAT_KEYS`: `archer.multi`, `archer.arrows`, `archer.fan`, `archer.volley`, `archer.focus`, `archer.homing`, `archer.ricochet`, `archer.speed`, `archer.sway`, `archer.firstCrit`, `archer.smallKeep`, `archer.killRefund`, `archer.afterimage`, `archer.critBurst`, `archer.critStreak`, `archer.structureBreak`, `archer.bossPin`, `archer.heavyCenter`, `archer.chargeTime`, `archer.thick`, `archer.tail`, `archer.bigCharge`, `archer.zigzag`

노드 표 (id · name · maxLevel · effects · milestones). 값은 스펙의 대략값이다.

| id | name | max | effect | Lv5 | Lv10 |
|---|---|---|---|---|---|
| `archer_unlock` | Hire Archer | 1 | 그대로 | | |
| `archer_multi` (새) | Spread Quiver | 1 | `archer.multi` add 1 | | |
| `archer_power` | New String | 10 | `archer.power` add 21 | `archer.speed` mul 1.2 | `archer.thick` add 1, `archer.halfWidth` add 0.3 |
| `archer_fletch` | Straight Feathers | 10 | `archer.power` mul 1.183 | `archer.sway` mul 0.8 | `archer.firstCrit` add 1 |
| `archer_eagle` | Eagle Eye | 10 | `archer.power` mul 1.837 | `archer.crit` add 0.05 | `archer.crit` add 0.05, `archer.tail` add 1 |
| `archer_final` | Over Yonder | 5 | 그대로 | | |
| `archer_keep` | Pointy Tip | 10 | `archer.pierceKeep` add 0.042 | `archer.smallKeep` add 0.5 | `archer.killRefund` add 0.03 |
| `archer_wide` | Zigzag Flight | 10 | `archer.halfWidth` add 0.25 | `archer.zigzag` add 1, `archer.halfWidth` add 0.3 | `archer.afterimage` add 0.3 |
| `archer_crit` | Deadeye | 10 | 그대로 | `archer.critBurst` add 2 (반지름 m) | `archer.critStreak` add 3 |
| `archer_overcharge` | Overcharge | 10 | 그대로 | `archer.chargeTime` mul 0.9 | `archer.bigCharge` add 1 |
| `archer_breaker` | Siege Arrow | 10 | 그대로 | `archer.structureBreak` add 0.15 | `archer.bossPin` add 2 (초) |
| `archer_ricochet` (새) | Ricochet | 3 | `archer.ricochet` add 1 | | |
| `archer_arrows` (새) | More Arrows | 4 | `archer.arrows` add 1 | | |
| `archer_fan` 금지 → `archer_spread` (새) | Wide Fan | 5 | `archer.fan` add 3 (도) | | |
| `archer_volley` 금지(예전 id) → `archer_sharp` (새) | Sharp Volley | 10 | `archer.volley` mul 1.12 | `archer.arrows` add 1 | `archer.heavyCenter` add 1 |
| `archer_focus` (새) | Focus Fire | 5 | `archer.focus` add 0.08 | | |
| `archer_homing` (새) | Homing Feathers | 5 | `archer.homing` add 0.04 | | |

없앨 노드: `archer_heavy`, `archer_fletch_ii`, `archer_eagle_ii`, `archer_through`. `archer_breaker` desc에서 lightning 언급 삭제, `archer_wide` desc를 지그재그 움직임 설명으로 교체.

Eagle Eye 보너스는 스펙의 "최대 거리 +10%/+20%" 대신 치명타로 바꿨다: 화살 최대 거리는 길 끝(`maxShotDistance`)에서 이미 막혀 늘릴 수 없다. 사용자에게 알린다.

기본값: `arrows` 3, `fanDeg` 12, `volley` 0.45(보조 화살 한 발 위력 = `archer.power × volley`), 나머지 0/1/false.

- [ ] **Step 1: Write the failing tests** (`tests/sim/archer-stats.test.ts`)

```ts
it('5·10레벨 보너스는 그 레벨부터 붙는다', () => {
  const at = (lv: number) => computeStats(withLevels({ archer_unlock: 1, archer_power: lv }), GAME_DATA).archer.speed;
  expect(at(4)).toBe(1); expect(at(5)).toBeCloseTo(1.2); expect(at(10)).toBeCloseTo(1.2);
});
it('Spread Quiver 없이 archerMode multi면 pierce', () => {
  expect(computeStats({ ...withLevels({ archer_unlock: 1 }), archerMode: 'multi' }, GAME_DATA).archer.mode).toBe('pierce');
});
it('Over Yonder 5 + Spread Quiver일 때만 합쳐진다', () => {
  expect(stats({ archer_unlock: 1, archer_final: 5 }).archer.merged).toBe(false);
  expect(stats({ archer_unlock: 1, archer_final: 5, archer_multi: 1 }).archer.merged).toBe(true);
});
it('합친 공격력 최대치는 예전과 같다', () => {
  const full = stats({ archer_unlock: 1, archer_power: 10, archer_fletch: 10, archer_eagle: 10 }).archer.power;
  expect(full / ((21 + 210) * 1.15 ** 12 * 1.5 ** 15)).toBeCloseTo(1, 2);
});
it('Zigzag Flight 10레벨: 반폭 0.5 + 2.5 + 5레벨 보너스 0.3 = 3.3m', () => {
  expect(stats({ archer_unlock: 1, archer_wide: 10 }).archer.halfWidth).toBeCloseTo(3.3);
});
it('setArcherMode: 해금 전 multi는 거부', () => {
  const p = withLevels({ archer_unlock: 1 });
  expect(setArcherMode(p, 'multi', GAME_DATA)).toBe(false);
  p.levels.archer_multi = 1;
  expect(setArcherMode(p, 'multi', GAME_DATA)).toBe(true);
  expect(p.archerMode).toBe('multi');
});
it('Spread Quiver는 Hire Archer를 바로 요구하고 궁수 노드 중 가장 싸다(고용 제외)', () => { /* requires === ['archer_unlock'], baseCost 최소 */ });
it('궁수 노드 총비용이 예전과 ±5% 안', () => { /* 예전 총비용 상수는 이 커밋 전 nodes.json에서 계산해 숫자로 박는다 */ });
```

`data.test.ts`: 궁수 갈래 개수 규칙을 `11 + split` → 궁수만 16(고용 제외), `_ii` 0개로 바꾸고, `archer.halfWidth ≥ 14` 대신 "Multishot 최대 부채꼴이 120m에서 반폭 14m 이상(`tan(fanDeg) × 120 ≥ 14`)"을 검사한다.

- [ ] **Step 2: Run** `npx vitest run tests/sim/archer-stats.test.ts tests/sim/data.test.ts` — Expected: FAIL
- [ ] **Step 3: Implement** — `computeStats`의 `sources`에 노드별 `milestones` 중 `level ≥ m.level`인 것을 레벨 1로 더한다(같은 OP 순서). `archer.chargeTime`·`archer.sway`는 `main === 'archer'`일 때 `chargeTime`·`sway`에 곱한다. `mode`는 `archerMode === 'multi' && archer.multi > 0`이면 `'multi'`. `merged = archer_final 레벨 ≥ 5 && archer.multi > 0`. 트리 칸(`pos`)은 기존 규칙(정수 격자, 궁수는 x > |y|, 칸 중복 없음, 들어오는 선 하나)을 지키며 Spread Quiver를 `archer_unlock` 옆에 두고, Pierce 갈래와 Multishot 갈래가 따로 뻗게 배치한다.
- [ ] **Step 4: Run** `npx vitest run tests/sim tests/ui/tree.test.ts && npx tsc --noEmit` — Expected: PASS
- [ ] **Step 5: Commit** `feat: archer node rework data, level 5/10 milestones and archer mode stats`

---

### Task 2: 예전 세이브 변환

**Files:** Modify `src/save/save.ts`, `src/sim/retired-nodes.ts`; Test `tests/save/save.test.ts`

**Interfaces:**
- Consumes: Task 1의 노드 id.
- Produces: `migrateArcher(levels: Record<string, unknown>, data: GameData): { levels: Record<string, number>; refund: number }` in `src/save/archer-migrate.ts`

변환 묶음: `archer_power`←{`archer_power`, `archer_heavy`}, `archer_fletch`←{`archer_fletch`, `archer_fletch_ii`}, `archer_eagle`←{`archer_eagle`, `archer_eagle_ii`}, `archer_keep`←{`archer_keep`, `archer_through`}. 묶음마다 예전 비용표(이 커밋 전 값을 `retired-nodes.ts`처럼 상수로 보관)로 쓴 골드를 더하고, 새 노드를 1레벨부터 그 골드로 살 수 있는 만큼 레벨을 주고 나머지를 환불한다. 묶음에 예전 id가 하나도 없으면(새 세이브) 손대지 않는다. 이 변환은 `_ii` 이동 규칙보다 먼저, 그리고 저장 파일에 `archer_heavy` 등 없어진 id가 있을 때만 돈다(두 번 돌지 않게). `archer_wide`는 레벨 그대로.

- [ ] **Step 1: Failing tests**

```ts
it('합친 노드는 쓴 골드만큼 레벨로 바꾸고 남는 골드를 돌려준다', () => {
  const p = load(save({ gold: 0, levels: { archer_unlock: 1, archer_power: 10, archer_heavy: 10 } }));
  expect(p.levels.archer_power).toBe(10);
  expect(p.levels.archer_heavy).toBeUndefined();
  expect(p.gold).toBeGreaterThanOrEqual(0);
});
it('fletch 6 + fletch_ii 4는 골드 환산으로 archer_fletch 레벨이 되고 _ii 이동 규칙에 다시 걸리지 않는다', () => { /* archer_fletch_ii 없음 */ });
it('새 세이브(예전 id 없음)는 그대로', () => { /* archer_power: 3 → 3, 환불 0 */ });
```
기존 `save.test.ts`의 `archer_fletch: 10 → archer_fletch: 6, archer_fletch_ii: 4`, `archer_eagle_ii` 기대값은 새 규칙에 맞게 고친다.

- [ ] **Step 2: Run** `npx vitest run tests/save` — FAIL
- [ ] **Step 3: Implement** `migrateArcher` and call it at the start of `parse()` in `save.ts`.
- [ ] **Step 4: Run** `npx vitest run tests/save && npx tsc --noEmit` — PASS
- [ ] **Step 5: Commit** `feat: migrate merged archer node levels by gold spent`

---

### Task 3: Multishot 발사 (부채꼴, Focus Fire, Homing)

**Files:** Create `src/sim/archer.ts`; Modify `src/sim/run.ts`, `src/sim/projectiles.ts`, `src/sim/types.ts` (`Projectile.extra`에 `'volley' | 'ricochet'`, `Projectile.spread?: number`, `Projectile.volleyHits?` 대신 RunSim 공유 맵); Test `tests/sim/multishot.test.ts`

**Interfaces:**
- Consumes: `PartyStats.archer.{mode, merged, arrows, fanDeg, volley, focus, homing, heavyCenter}`
- Produces:
  - `volleyLanes(arrows: number, fanDeg: number): number[]` — 각 화살의 좌우 기울기(tan), 가운데 0 포함(홀수) 또는 0 대칭(짝수일 땐 가운데 화살을 0에 두고 나머지를 한쪽에 하나 더). 정렬된 배열.
  - `spawnVolley(main: Projectile, stats: PartyStats, nextId: () => number): Projectile[]` — 보조 화살들(`extra: 'volley'`, `visualId` 없음, 힘 = `main.full × volley / draw 등 동일 배율`, `heavyCenter`면 가운데만 주 화살 그대로).
  - `focusMult(hitsOnMonster: number, stats): number` = `1 + focus × hitsOnMonster`
  - `homingTurn(p: Projectile, monsters: Monster[], stats): number` — 앞 6m 안 가장 가까운 살아 있는 몬스터 쪽으로 `homing`만큼 `spread`를 바꾼 값.

규칙: `mode === 'multi'`(또는 `merged`)이고 `cls === 'archer'`이고 합동기가 아닐 때, RunSim이 주 화살을 만든 직후 `spawnVolley`로 보조 화살을 같은 `projectiles`에 넣는다. 가운데 화살이 주 화살이고 `relics.launch`는 주 화살에만. 보조 화살은 `extra: 'volley'`이므로 기존 `p.extra` 검사(유물 끌어당김·메아리 등)에서 자동으로 빠진다 — 이 동작을 테스트로 고정한다. 보호 대상은 `this.ordered`로 이미 거르므로, 보조 화살은 `protectedTarget`에 해당하는 몬스터를 건너뛰게 `stepProjectile`에서 `p.extra === 'volley'`일 때 그 몬스터를 무시한다. `laneOf`는 `p.spread`를 플레이어 조향(`p.steer`)에 더하고, 보조 화살은 조향 한계(`b.steer.limit`) 대신 `limit + |spread| × maxShotDistance`로 자른다. 보조 화살의 관통 비용은 2배(`classFactor × 2`), 합쳐진 뒤(`merged`)에는 1배이고 Pierce 보너스(치명타·Overcharge·Siege)도 적용한다. Focus Fire: 이번 판에서 몬스터별로 맞은 궁수 화살 수를 RunSim이 세고(`Map<monsterId, number>`), 피해에 `focusMult`를 곱한다. Homing: 보조 화살만, 매 간격 `spread += homingTurn(...)`(한 간격당 최대 `homing`).

`shotCorridorHalf`는 Multishot일 때 `tan(fanDeg) × maxShotDistance + 반폭`을 반영한다.

- [ ] **Step 1: Failing tests** (`tests/sim/multishot.test.ts`)

```ts
it('volleyLanes(3, 12)은 [-tan12°, 0, tan12°]', ...);
it('multi 모드 발사는 화살 3발, 주 화살 하나만 launch 이벤트와 유물 launch를 받는다', ...);
it('보조 화살은 포털을 맞히지 않는다(풀차지 수동 발사여도)', ...);
it('hydra_bow 유물이 있어도 분열은 가운데 화살에서만 일어난다', ...);
it('보조 화살 한 발 힘 = 주 화살 × 0.45(Sharp Volley 0)', ...);
it('Focus Fire 5: 같은 몬스터를 세 번째로 맞힌 화살은 피해 ×1.8', ...);   // 1 + 0.4 × 2
it('Homing 5: 앞 6m 안 몬스터 쪽으로 spread가 줄어든다', ...);
it('pierce 모드에서는 화살 1발', ...);
```

- [ ] **Step 2: Run** `npx vitest run tests/sim/multishot.test.ts` — FAIL
- [ ] **Step 3: Implement** as above.
- [ ] **Step 4: Run** `npx vitest run tests/sim && npx tsc --noEmit` — PASS
- [ ] **Step 5: Commit** `feat: multishot volley with focus fire and homing feathers`

---

### Task 4: Pierce 행동과 보너스 전투 효과 (Ricochet 등)

**Files:** Modify `src/sim/archer.ts`, `src/sim/projectiles.ts`, `src/sim/run.ts`, `src/sim/techniques.ts` (`shotSpeed`에 `archer.speed`), `src/sim/types.ts` (`SimEvent`에 `{ type: 'ricochet'; projId: number; fromD: number; fromX: number; toD: number; toX: number }`, `{ type: 'pin'; monsterId: number; time: number }`); Test `tests/sim/pierce.test.ts`

**Interfaces:**
- Consumes: Task 1 stats, Task 3 `archer.ts`
- Produces: `ricochetFrom(p: Projectile, monsters: Monster[], stats, nextId): Projectile | null` — 힘이 0이 된 궁수 주 화살(합쳐진 뒤엔 보조 화살도)이 반경 `15 + 5 × ricochet` m 안 가장 가까운 살아 있는 몬스터 쪽으로, 힘 `full × (0.2 + 0.1 × ricochet)`, `extra: 'ricochet'`, 최대 20m 날아가는 화살.

효과 (모두 궁수 화살에만, Pierce 갈래 효과는 `mode === 'pierce' || merged`일 때):
- `speed`: `shotSpeed`에 곱함.
- `firstCrit`: 화살마다 첫 피해는 치명타.
- `smallKeep`: 보스·구조물·문지기가 아닌 몬스터에 쓰는 힘 × (1 − smallKeep).
- `killRefund`: 처치마다 `p.power += full × killRefund`(최대 `full`).
- `afterimage`: 맞힌 몬스터에 0.15초 뒤 같은 화살 피해 × afterimage 한 번 더(살아 있으면). RunSim이 대기열로 처리.
- `critBurst`: 치명타 때 그 자리에서 반지름 `critBurst` m, 피해 × 0.25 폭발(`explodeAt`, 불태움 없이 — `explodeAt`에 `burn = true` 기본 인자 추가).
- `critStreak`: 화살별 연속 치명타 수가 3이 되면 다음 피해 확정 치명타(판 단위 카운터).
- `structureBreak`: 구조물(`isSpecial`이고 보스·마왕·결계 아님) 맞힐 때 그 확률로 즉시 체력 0.
- `bossPin`: 보스(`miniboss` 포함, 마왕 제외)를 맞히면 `bossPin`초 동안 초당 (그 피해 × 0.25) 지속 피해, `pin` 이벤트.
- Ricochet: `stepProjectile`가 궁수 화살이 힘 0으로 끝날 때 `ricochetFrom` 결과를 RunSim에 돌려줘 `projectiles`에 넣고 `ricochet` 이벤트를 낸다. 튕긴 화살은 다시 튕기지 않는다.

- [ ] **Step 1: Failing tests** — 각 효과마다 하나: `speed 1.2면 같은 시간에 1.2배 멀리`, `firstCrit: 첫 hit critical`, `smallKeep 0.5면 고블린에 쓰는 힘 절반`, `killRefund`, `afterimage 0.3 두 번째 hit 피해 = 첫 피해 × 0.3`, `critBurst 반경 2m 이웃이 피해`, `critStreak`, `structureBreak 1이면 구조물 한 방`, `bossPin 2초 지속 피해 총량 = 피해 × 0.5`, `ricochet: 힘 0 → 가장 가까운 무리로 ricochet 이벤트와 새 화살`, `ricochet 화살은 다시 튕기지 않음`, `multi 모드(합쳐지기 전) 보조 화살엔 Pierce 효과 없음`.
- [ ] **Step 2: Run** `npx vitest run tests/sim/pierce.test.ts` — FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** `npx vitest run tests/sim && npx tsc --noEmit` — PASS
- [ ] **Step 5: Commit** `feat: pierce behaviours; ricochet, crit bursts and streaks, kill refund, afterimage, siege pins`

---

### Task 5: 마당 조작, 트리 툴팁, 영웅 정보

**Files:** Modify `src/game.ts` (`slotFrame`), `src/ui/hud.ts` (+`hud.css`), `src/ui/tree.ts` (`describeEffects`), `src/ui/hero-sheet.ts`; Tests `tests/ui/tree.test.ts`, `tests/ui/hero-sheet.test.ts`, `tests/game/*`(기존 조작 테스트가 있으면)

**Interfaces:** Consumes `setArcherMode`, `PartyStats.archer.mode/merged`, `NodeDef.milestones`.

- 궁수가 이미 주인공일 때 궁수 칸을 빠르게 두 번 누르면 Pierce ↔ Multishot 전환(`setArcherMode`, 저장). 해금 전이면 기존처럼 'denied' 소리. 합쳐진 뒤에는 전환 없음.
- HUD 궁수 초상화에 작은 표시: `PIERCE` / `MULTI` / 합쳐진 뒤 `BOTH`.
- 트리 툴팁: `milestones`가 있으면 효과 줄 아래에 `Lv 5: <desc>` / `Lv 10: <desc>`, 달성한 건 체크, 다음 보너스까지 남은 레벨을 `2 more levels: <desc>`로.
- 영웅 정보(hero-sheet) 궁수 카드에 Type 줄, Multishot 해금 시 Arrows / Fan 줄.

- [ ] **Step 1: Failing tests** — `describeEffects(node('archer_power'), 3)`에 `'2 more levels: Arrows fly 20% faster'` 포함; 레벨 10이면 두 줄 모두 체크 표시; hero-sheet 궁수 카드 `rows` 라벨에 `'Type'`.
- [ ] **Step 2: Run** `npx vitest run tests/ui` — FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** `npx vitest run tests/ui && npx tsc --noEmit` — PASS
- [ ] **Step 5: Commit** `feat: switch archer type by double tap, type badge, milestone tooltips`

---

### Task 6: 화살 그림

**Files:** Modify `src/render/skill-visuals.ts` (`makeArrow`, `arrowStroke`), `src/render/effects.ts` (보조 화살 표시, ricochet·pin 효과); Test `tests/render/skill-visuals.test.ts`

**Interfaces:** Consumes `Projectile.extra === 'volley' | 'ricochet'`, `PartyStats.archer.look`, `ricochet`/`pin` 이벤트.

- 번개 꼬리(`makeBoltTrail`)와 방전(`makeDischarge`)을 화살에서 뺀다. 지그재그 움직임(`arrowStroke`)은 유지하고, 좌우 폭(`span`)은 실제 반폭을 따른다(`look.zigzag`면 한 단계 크게). 꼬리는 짧은 깃털 잔상으로 바꾼다.
- `effects.ts`에서 `v.current.visible = !p.extra` 때문에 보조 화살이 안 보인다: `extra === 'volley' || 'ricochet'`은 보이게 한다. 보조 화살은 지그재그 없이 곧게, 크기 0.7배.
- `look.thick`: 화살 굵기 1.4배. `look.tail`: 매 깃털 꼬리. `look.bigCharge`: 풀차지 화살 1.3배 + 지나간 길에 바람 자국(기존 트레일 함수 재사용).
- `ricochet` 이벤트: 튕기는 지점에 작은 불꽃. `pin` 이벤트: 보스에 박힌 화살 메시를 `time`초 동안.

- [ ] **Step 1: Failing tests** — `makeArrow()`의 그룹에 번개 꼬리·방전 메시가 없다; `arrowStroke` 좌우 폭이 `span` 인자를 따른다(기존 테스트 유지).
- [ ] **Step 2: Run** `npx vitest run tests/render` — FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** `npx vitest run tests/render && npx tsc --noEmit` — PASS
- [ ] **Step 5: Commit** `feat: arrow visuals without lightning, visible volley arrows, ricochet and pin effects`

---

### Task 7: 번역과 마무리

**Files:** Modify `src/data/{de,es,ja,pt-BR,tr,zh-CN}.json`; 전체 테스트·빌드

- 새·바뀐 노드의 `name`, `desc`, 각 `milestones[].desc`, HUD 표시(`PIERCE`, `MULTI`, `BOTH`), 툴팁 틀(`Lv 5: {0}`, `{0} more levels: {1}`)을 6개 언어에 추가. 없어진 노드의 키는 지운다. 번역 키 누락을 검사하는 테스트가 있으면 그것으로 확인한다.
- [ ] **Step 1: Run** `npm test` and `npm run build` — Expected: 모두 PASS
- [ ] **Step 2: Commit** `feat: translate archer type nodes and milestones`

## 실행 순서

Task 1 → 병행 {Task 2, Task 6} 과 순서대로 {Task 3 → Task 4 → Task 5} → Task 7. Task 2·6은 Task 3~5와 파일이 겹치지 않는다(Task 6은 `effects.ts`·`skill-visuals.ts`만, 이벤트 이름은 Task 4 인터페이스를 따른다).
