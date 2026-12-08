# 게으른 용사 웹 프로토타입 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 집 앞마당에서 조준·차지해 쏜 기술이 마왕성까지 날아가는 인크레멘탈 게임을, 처음부터 마왕 처치까지 30~60분에 깰 수 있는 웹 프로토타입으로 만든다.

**Architecture:** 게임 규칙(`src/sim`)은 Three.js·브라우저와 무관한 순수 TypeScript로 두고 고정 간격으로 진행하며, 일어난 일을 이벤트 목록으로 내놓는다. 화면(`src/render`, `src/ui`)은 그 이벤트와 상태를 읽어 그리기만 한다. 수치는 전부 `src/data/*.json`에 둔다. 이식 때 `data`와 `sim`은 Godot으로 옮기고 `render`·`ui`는 버린다.

**Tech Stack:** Node 22, Vite, TypeScript(strict), Three.js, Vitest, Playwright(스크린샷 확인용, `~/.cache/ms-playwright`에 chromium 있음)

**Spec:** `docs/superpowers/specs/2026-12-08-lazy-hero-prototype-design.md` — 실행자는 이 문서를 먼저 읽는다.

## Global Constraints

- 프로젝트 루트는 `/mnt/d/PROJ_L`. Task 1에서 `git init` 하고 이후 태스크마다 커밋한다.
- `src/sim/**`과 `src/data/**`는 `three`, DOM, `window`, `document`, `Date`, `performance`, `Math.random`, `localStorage`를 쓰지 않는다. 난수는 `Rng`만 쓴다.
- `src/sim`은 `src/render`, `src/ui`, `src/save`를 import하지 않는다.
- `src/sim`에서는 타입이 명시된 class와 interface만 쓴다. 동적 속성 추가, 프로토타입 조작, 제너레이터, Proxy, 데코레이터 금지.
- 규칙에 쓰이는 숫자는 코드에 박지 않고 `src/data/*.json`에서 읽는다.
- 좌표는 `d`(집에서의 거리, m)와 `x`(좌우, m, 길 중앙이 0) 두 값. 길이 10,000m, 길 반폭 6m.
- 구간 경계: 200 / 1,500 / 4,000 / 7,500m. 결계 9,900m, 마왕 10,000m.
- 직업 식별자: `'sword' | 'archer' | 'mage' | 'priest'`. 발사 순서와 해금 순서도 이 순서.
- 조작은 마우스 좌우 조준, 왼쪽 버튼 누르고 있기(차지), 떼기(발사)뿐이다. 스페이스는 왼쪽 버튼과 같다.
- 한 판(발사~결과)은 후반에도 실제 시간 30초를 넘기지 않는다.
- 기존 작품의 기술 이름·연출을 쓰지 않는다. 화면에 표시되는 기술 이름: 발도 검기, 차지샷, 파이어볼, 생츄어리.
- 화면 글자는 한국어.
- 사운드, 스팀 연동, 설정 메뉴, 번역, 모바일 대응은 만들지 않는다.
- 화면 확인은 스크린샷 파일로만 한다. `tools/shot.ts`가 창 없는(headless) chromium으로 PNG를 프로젝트의 `shots/` 폴더에 저장하고, 실행자는 그 PNG를 Read 도구로 읽어 확인한다. 창이 뜨는 브라우저(headed), 시스템 브라우저 열기, `vite --open`, 그 밖의 GUI 프로그램 실행은 금지. `npm run dev`를 띄워 둔 채로 두지 않는다. `shot.ts`는 자신이 띄운 Vite 서버와 chromium을 끝날 때 반드시 종료한다.
- 스크린샷 저장 위치는 환경변수 `SHOT_DIR`, 기본값은 프로젝트 폴더의 `shots/`(gitignore 대상). 사용자가 직접 열어 볼 수 있어야 한다.
- 스펙의 **[제안]** 항목은 확정이다. 규칙을 갈아 끼우기 위한 추상화를 넣지 않는다.

## Review Focus

1. 브라우저 저장소의 저장 데이터가 깨졌거나 형식이 다를 때 → 오류 없이 새 게임으로 시작한다. (Task 8)
2. 차지 거의 없이 클릭만 했을 때, 차지 중 창 밖에서 버튼을 떼거나 창이 포커스를 잃었을 때 → 최소 위력으로 정상 발사되거나 차지가 취소되고, 차지 상태에 갇히지 않는다. (Task 4, Task 12)
3. 탭을 숨겼다 돌아와 프레임 간격이 매우 길 때 → 한 프레임에 누적 0.25초까지만 진행하고 게임이 멈추거나 튀지 않는다. (Task 12)
4. 후반의 큰 수(골드·체력)와 최대 레벨 노드 → 값이 유한하고, 화면에 1.2K·3.4M 식으로 줄여 표시되며, 최대 레벨 노드는 구매가 거절된다. (Task 2, Task 13)
5. 앞에 맞힐 몬스터가 없을 때(성역 지속 피해로 다 죽은 경우 등) → 기술이 10,000m에서 끝나 판이 반드시 종료된다. (Task 6)

---

## File Structure

```
package.json  tsconfig.json  vite.config.ts  index.html
src/
  data/      balance.json zones.json monsters.json classes.json nodes.json
  sim/
    types.ts        공용 타입 전부
    rng.ts          씨앗값 난수
    data.ts         JSON을 GameData 하나로 묶어 내보냄
    stats.ts        노드 레벨 → PartyStats
    progress.ts     진행 상태, 노드 구매, 판·습격 결과 반영
    spawn.ts        몬스터 배치
    aim.ts          차지 배율, 조준 흔들림, 진로
    projectiles.ts  기술 전진과 명중 판정(판·습격 공용)
    run.ts          한 판
    raid.ts         습격
  save/save.ts
  render/
    scene.ts toon.ts world.ts camera.ts actors.ts effects.ts assets.ts asset-manifest.json
  ui/
    hud.ts result.ts tree.ts format.ts ui.css
  game.ts           상태 기계(마당·판·결과·트리·습격·엔딩)
  main.ts
tools/
  balance-bot.ts    자동 플레이로 소요 시간 출력
  shot.ts           브라우저를 띄워 스크린샷 저장
tests/sim/*.test.ts  tests/save/save.test.ts  tests/ui/format.test.ts
public/assets/       glb 모델
```

---

### Task 1: 프로젝트 뼈대, 타입, 난수

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `src/main.ts`, `src/sim/types.ts`, `src/sim/rng.ts`
- Test: `tests/sim/rng.test.ts`, `tests/sim/purity.test.ts`

**Interfaces — Produces** (`src/sim/types.ts`, 이후 모든 태스크가 이 이름을 쓴다):

```ts
export type ClassId = 'sword' | 'archer' | 'mage' | 'priest';
export const CLASS_ORDER: ClassId[] = ['sword', 'archer', 'mage', 'priest'];

export interface Balance {
  roadLength: number; roadHalf: number; laneConverge: number;
  minChargeMult: number; launchGap: number; simHz: number; maxRunSimSeconds: number;
  baseHp: number; baseGold: number; hpGrowthPerMeter: number; goldExponent: number;
  bestBonusPerMeter: number; cleanupSeconds: number;
  fastForward: { normalWindow: number; targetSeconds: number };
  raid: { startMin: number; startMax: number; walkSpeed: number; failLine: number;
          rewardMult: number; countBase: number; countPerRaid: number; hpFactor: number };
}
export interface ZoneDef { id: string; name: string; from: number; to: number; density: number; types: string[]; }
export interface ZonesData { zones: ZoneDef[]; gatekeepers: number[]; barrierAt: number; demonLordAt: number; }
export interface MonsterDef { name: string; hpMult: number; goldMult: number; radius: number; undead: boolean; blocksRoad: boolean; }
export interface ClassesData {
  common: { chargeTime: number; sway: number; flightSpeed: number; goldMult: number };
  sword: { power: number; halfWidth: number };
  archer: { power: number; halfWidth: number; pierceKeep: number };
  mage: { power: number; halfWidth: number; radius: number; pierce: number };
  priest: { reach: number; powerSave: number; undeadDps: number };
}
export interface Effect { stat: string; op: 'add' | 'mul' | 'set'; value: number; }
export type Branch = ClassId | 'combo' | 'common' | 'lazy';
export interface NodeDef {
  id: string; name: string; desc: string; branch: Branch; pos: [number, number];
  requires: string[];          // 이 중 하나라도 레벨 1 이상이면 구매 가능. 빈 배열이면 처음부터 가능
  maxLevel: number; baseCost: number; costGrowth: number; effects: Effect[];
}
export interface GameData { balance: Balance; zones: ZonesData; monsters: Record<string, MonsterDef>; classes: ClassesData; nodes: NodeDef[]; }

export interface PartyStats {
  active: ClassId[];           // CLASS_ORDER 순서, 정리 중인 직업 제외
  chargeTime: number; sway: number; flightSpeed: number; goldMult: number; autoFire: boolean;
  sword: { power: number; halfWidth: number };
  archer: { power: number; halfWidth: number; pierceKeep: number };
  mage: { power: number; halfWidth: number; radius: number; pierce: number };
  priest: { reach: number; powerSave: number; undeadDps: number };
  combo: { holyBlade: number; fireArrow: number; shatter: number };
}
export interface Monster {
  id: number; type: string; d: number; x: number; hp: number; maxHp: number; gold: number;
  radius: number; undead: boolean; blocksRoad: boolean; alive: boolean; burned: boolean;
}
export interface Projectile {
  id: number; cls: 'sword' | 'archer' | 'mage'; d: number; x: number; laneX: number;
  power: number; pierceLeft: number; skipUntilD: number; alive: boolean;
}
export type SimEvent =
  | { type: 'launch'; cls: ClassId; projId: number }
  | { type: 'sanctuary'; reach: number }
  | { type: 'hit'; projId: number; monsterId: number; damage: number }
  | { type: 'explode'; projId: number; d: number; x: number; radius: number }
  | { type: 'kill'; monsterId: number; gold: number; by: ClassId }
  | { type: 'projEnd'; projId: number; d: number; x: number }
  | { type: 'raidBreach' }
  | { type: 'finished' };
export interface Launch { aimX: number; chargeRatio: number; }   // aimX: -1..1 (흔들림 반영 후), chargeRatio: 0..1
export interface RunResult { distance: number; kills: number; gold: number; demonLordKilled: boolean; }
export interface Progress {
  version: 1; gold: number; levels: Record<string, number>; bestDistance: number; runs: number;
  raidsCleared: number; raidPending: boolean;
  cleanup: { classes: ClassId[]; remaining: number };
  demonLordDefeated: boolean;
}
```

`src/sim/rng.ts`: `export class Rng { constructor(seed: number); next(): number /* [0,1) */; range(min: number, max: number): number; int(min: number, maxInclusive: number): number; }` — mulberry32.

- [ ] **Step 1:** `git init`. Vite + TypeScript(strict, `resolveJsonModule`) + three + vitest + playwright + tsx를 설치하고 `npm run dev`, `npm run build`, `npm test`, `npm run bot`(`tsx tools/balance-bot.ts`), `npm run shot`(`tsx tools/shot.ts`) 스크립트를 만든다. `index.html`은 전체 화면 `<canvas id="game">`과 `<div id="ui">`. `.gitignore`에 `node_modules`, `dist`.
- [ ] **Step 2:** 실패하는 테스트 작성.
  - `rng.test.ts`: 같은 씨앗 두 개가 `next()` 100회 동일; 다른 씨앗은 다름; `next()` 1만 회가 전부 `[0,1)`; `int(2,5)` 1천 회가 전부 2~5 정수.
  - `purity.test.ts`: `src/sim/**/*.ts`를 읽어 정규식 `/from ['"]three|document\.|window\.|localStorage|Math\.random|Date\.|performance\.|\.\.\/(render|ui|save)/`에 걸리는 파일이 없음을 확인.
- [ ] **Step 3:** `npm test` → rng 테스트 FAIL 확인.
- [ ] **Step 4:** `types.ts`, `rng.ts` 구현.
- [ ] **Step 5:** `npm test` PASS, `npm run build` 성공 확인.
- [ ] **Step 6:** 커밋 `chore: scaffold project, sim types, rng`.

### Task 2: 데이터, 능력치 계산, 노드 구매

**Files:**
- Create: `src/data/balance.json`, `zones.json`, `monsters.json`, `classes.json`, `nodes.json`, `src/sim/data.ts`, `src/sim/stats.ts`, `src/sim/progress.ts`
- Test: `tests/sim/stats.test.ts`, `tests/sim/progress.test.ts`, `tests/sim/data.test.ts`

**Interfaces — Produces:**
- `data.ts`: `export const GAME_DATA: GameData`
- `stats.ts`: `export function computeStats(progress: Progress, data: GameData): PartyStats`
- `progress.ts`: `newProgress(): Progress`, `nodeCost(def: NodeDef, level: number): number`, `canBuy(p: Progress, nodeId: string, data: GameData): boolean`, `buyNode(p: Progress, nodeId: string, data: GameData): boolean`

**시작 수치** (Task 9에서 봇으로 조정한다):

- `balance.json`: roadLength 10000, roadHalf 6, laneConverge 40, minChargeMult 0.25, launchGap 0.4, simHz 60, maxRunSimSeconds 600, baseHp 10, baseGold 2, hpGrowthPerMeter 0.00138, goldExponent 0.75, bestBonusPerMeter 0.5, cleanupSeconds 60, fastForward {normalWindow 120, targetSeconds 4}, raid {startMin 120, startMax 200, walkSpeed 4, failLine 5, rewardMult 5, countBase 12, countPerRaid 8, hpFactor 0.6}
- `classes.json`: common {chargeTime 1.5, sway 0.35, flightSpeed 40, goldMult 1}; sword {power 30, halfWidth 2.5}; archer {power 60, halfWidth 0.3, pierceKeep 0.5}; mage {power 40, halfWidth 0.5, radius 4, pierce 0}; priest {reach 150, powerSave 0.25, undeadDps 5}
- `zones.json`: yard 0–200 density 3 [goblin] / meadow 200–1500 density 6 [goblin, wolf] / forest 1500–4000 density 8 [orc, spider] / waste 4000–7500 density 8 [skeleton, golem] / castle 7500–10000 density 10 [demon]. density는 100m당 마리 수. gatekeepers [200,1500,4000,7500], barrierAt 9900, demonLordAt 10000. 구간 이름은 스펙 4.3의 한국어 이름.
- `monsters.json` (hpMult, goldMult, radius, undead, blocksRoad): goblin 1/1/0.5; wolf 0.7/0.8/0.5; orc 2/2/0.7; spider 1.2/1.2/0.6; skeleton 1.5/1.5/0.5/undead; golem 6/5/1.0; demon 3/3/0.8; gatekeeper 40/30/1.5/blocksRoad; barrier 150/0/6/blocksRoad; demonLord 400/0/2/blocksRoad.

**능력치 규칙:** `computeStats`는 `classes.json` 값에서 출발해 레벨 1 이상인 노드의 효과를 적용한다. 순서는 모든 `add`(value × level) → 모든 `mul`(value ^ level) → `set`(value). `stat`은 PartyStats의 점 경로(`sword.power`, `mage.pierce`, `combo.fireArrow`, `chargeTime` 등)와 `unlock.archer`·`unlock.mage`·`unlock.priest`·`autoFire`(set 1). `active`는 sword + 해금된 직업에서 `progress.cleanup.classes`(remaining > 0일 때)를 뺀 것. `archer.pierceKeep`과 `priest.powerSave`는 0.95로 상한.

**`nodes.json`:** 40~60개. 가지별 필수 구성:

| branch | 필수 stat |
|---|---|
| sword | sword.power(add·mul 여러 개), sword.halfWidth |
| archer | unlock.archer, archer.power, archer.pierceKeep |
| mage | unlock.mage, mage.power, mage.radius, mage.pierce(add 1, maxLevel 3 이상) |
| priest | unlock.priest, priest.reach(mul, 최대 레벨에서 reach ≥ 10000), priest.powerSave, priest.undeadDps |
| combo | combo.holyBlade, combo.fireArrow, combo.shatter (각각 관련 두 직업 가지에서 이어짐) |
| common | chargeTime(mul < 1), sway(mul < 1), flightSpeed, goldMult |
| lazy | autoFire (트리 가장 바깥) |

뿌리 노드는 `sword.power` 하나(`requires: []`). `pos`는 뿌리를 (0,0)으로 한 격자 좌표이며 겹치지 않는다. 이름과 설명은 한국어, 게으른 용사 컨셉에 맞게.

- [ ] **Step 1:** 실패하는 테스트 작성.
  - `data.test.ts`: 노드 수 40~60; id 중복 없음; 모든 `requires`가 실제 id; 뿌리에서 `requires`를 따라 모든 노드에 도달 가능; `pos` 중복 없음; 위 표의 stat이 전부 등장; 모든 effect의 `stat`이 허용 목록에 있음; `zones`가 0~10000을 빈틈·겹침 없이 덮음; zone의 모든 type이 `monsters`에 있음.
  - `stats.test.ts`: 새 진행 상태 → `active`가 `['sword']`, `sword.power === 30`; add 5짜리 노드 레벨 3 + mul 1.5짜리 레벨 2 → `(30+15)*2.25`; `unlock.archer` 구매 → `active`가 `['sword','archer']`; cleanup에 archer가 있고 remaining 10 → active에서 빠짐, remaining 0 → 다시 포함; 모든 노드 최대 레벨 → 모든 숫자 필드가 `Number.isFinite`, `priest.reach >= 10000`, `pierceKeep <= 0.95`.
  - `progress.test.ts`: `nodeCost(def, n) === Math.floor(def.baseCost * def.costGrowth ** n)`; 골드 부족 → `buyNode` false, 상태 불변; 선행 노드 미구매 → false; 정상 구매 → 골드 차감·레벨 +1; 최대 레벨에서 → false; 없는 id → false.
- [ ] **Step 2:** `npm test` FAIL 확인.
- [ ] **Step 3:** JSON 5개와 `data.ts`, `stats.ts`, `progress.ts`(위 네 함수) 구현.
- [ ] **Step 4:** `npm test` PASS.
- [ ] **Step 5:** 커밋 `feat: game data, stat computation, node purchase`.

### Task 3: 몬스터 배치

**Files:** Create `src/sim/spawn.ts` · Test `tests/sim/spawn.test.ts`

**Interfaces:**
- Consumes: `Rng`, `GameData`, `Monster`
- Produces: `monsterHp(type: string, d: number, data: GameData): number` = `baseHp * hpMult * exp(hpGrowthPerMeter * d)`; `monsterGold(type, d, data): number` = `baseGold * goldMult * exp(hpGrowthPerMeter * d * goldExponent)`; `generateMonsters(seed: number, data: GameData): Monster[]` — `d` 오름차순, id는 배열 순번.

**배치 규칙:** 구간마다 `density × 길이/100` 마리. 3~7마리씩 무리를 짓는다. 무리 중심은 `d` 균등, `x`는 `[-roadHalf+1, roadHalf-1]` 균등, 구성원은 중심에서 d ±4m, x ±1.5m 안(길 밖으로 나가면 잘라 맞춤). 처음 15m에는 몬스터 없음. 문지기는 각 경계 `d`에, 결계는 9,900m에, 마왕은 10,000m에 `x = 0`으로 하나씩.

- [ ] **Step 1:** 실패하는 테스트: 같은 씨앗 → 동일 배열, 다른 씨앗 → 다름; `d` 오름차순; 모든 `|x| <= roadHalf`; `d < 15`인 몬스터 없음; 구간별 일반 몬스터 수가 `density × 길이/100` ± 10%; gatekeeper 정확히 4마리가 200/1500/4000/7500에, barrier 1개 9900, demonLord 1개 10000, 전부 `blocksRoad`; `monsterHp('goblin', 0)` === 10; `monsterHp('goblin', 10000)`이 유한하고 1e6보다 큼; skeleton만 `undead`.
- [ ] **Step 2:** FAIL 확인 → **Step 3:** 구현 → **Step 4:** PASS 확인.
- [ ] **Step 5:** 커밋 `feat: monster spawning`.

### Task 4: 조준·차지와 검기·화살

**Files:** Create `src/sim/aim.ts`, `src/sim/projectiles.ts` · Test `tests/sim/aim.test.ts`, `tests/sim/projectiles.test.ts`

**Interfaces — Produces:**
- `aim.ts`:
  - `chargeRatio(elapsed: number, chargeTime: number): number` — `clamp(elapsed / chargeTime, 0, 1)`, `chargeTime <= 0`이면 1
  - `chargeMult(ratio: number, b: Balance): number` — `minChargeMult + (1 - minChargeMult) * ratio`
  - `swayOffset(elapsed: number, ratio: number, sway: number): number` — `sway * ratio * (0.6 * sin(5.1 * elapsed) + 0.4 * sin(8.3 * elapsed + 1.7))`
  - `resolveAim(mouseAim: number, elapsed: number, ratio: number, sway: number): number` — `clamp(mouseAim + swayOffset(...), -1, 1)`
  - `laneXAt(d: number, laneX: number, b: Balance): number` — `laneX * min(1, d / laneConverge)`
- `projectiles.ts`:
  - `createProjectile(id: number, cls: 'sword'|'archer'|'mage', launch: Launch, stats: PartyStats, b: Balance, startD: number): Projectile` — `laneX = launch.aimX * roadHalf`, `power = 직업 power * chargeMult`, `pierceLeft = mage.pierce`(mage만)
  - `stepProjectile(p: Projectile, monsters: Monster[], stats: PartyStats, b: Balance, dt: number, slack: number, out: SimEvent[]): void` — `slack`은 이번 간격에 몬스터가 다가온 거리(판에서는 0, 습격에서는 `walkSpeed * dt`)

**명중 규칙 (검기·화살):**
- 한 간격에 `d0 → d1 = d0 + flightSpeed * dt`로 전진하고 `x = laneXAt(d, laneX)`.
- 대상은 살아 있고 `d0 - slack < m.d <= d1`이며 (`m.blocksRoad` 또는 `|m.x - x| <= halfWidth + m.radius`)인 몬스터. `d` 오름차순으로 하나씩 처리.
- 피해 `dmg = min(p.power, m.hp) × (m.burned ? 1 + combo.shatter : 1)`를 `m.hp`를 넘지 않게 적용. 힘 소모 `min(p.power, 적용 전 m.hp) × costFactor`.
- `costFactor` = 직업 계수 × 성역 계수. 직업 계수는 검기 1, 화살 `1 - pierceKeep`. 성역 계수는 priest가 `active`에 있고 `m.d <= priest.reach`일 때 `1 - powerSave`(검기는 `1 - min(0.95, powerSave + combo.holyBlade)`), 아니면 1.
- 몬스터가 죽으면 `alive = false`, `kill` 이벤트(gold는 `m.gold * goldMult`). 살아남았으면 기술은 그 자리에서 소멸.
- `p.power <= 0`이거나 `d1 >= roadLength`면 소멸. 소멸 시 `projEnd`.
- 화살이 몬스터를 죽였고 `combo.fireArrow > 0`이면 그 자리에 반지름 2m, 피해 `combo.fireArrow × p.power`의 폭발(`explode` 이벤트, Task 5의 폭발 함수 사용. 이 태스크에서는 폭발 없이 구현하고 Task 5에서 연결).

- [ ] **Step 1:** 실패하는 테스트.
  - `aim.test.ts`: `chargeRatio(0, 1.5) === 0`, `(0.75, 1.5) === 0.5`, `(9, 1.5) === 1`, `(1, 0) === 1`; `chargeMult(0) === 0.25`, `chargeMult(1) === 1`; `swayOffset(t, 0, 0.35) === 0`; 임의 t 200개에서 `|swayOffset(t, 1, 0.35)| <= 0.35`; `resolveAim(0.9, t, 1, 0.35)`가 항상 `[-1, 1]`; `laneXAt(20, 6) === 3`, `laneXAt(400, 6) === 6`; 인자에 0·음수 elapsed를 넣어도 결과가 `Number.isFinite`. *(Review Focus 2)*
  - `projectiles.test.ts` (손으로 만든 몬스터 배열 사용): 힘 30 검기가 hp 10짜리 3마리(같은 줄, d 20/30/40) → 셋 다 죽고 `power === 0`, 소멸; hp 10·10·15 → 둘 죽고 셋째 hp 5 남고 소멸; 검기 반폭 2.5, `laneX 0`일 때 `x = 4`인 반지름 0.5 몬스터는 안 맞고 `x = 3`은 맞음; `x = 5`여도 `blocksRoad`면 맞음; 힘 60·pierceKeep 0.5 화살이 hp 40 둘을 죽이면 `power === 20`; 성역(reach 150, powerSave 0.25) 안에서 검기가 hp 20을 죽이면 15 소모, 150m 밖에서는 20 소모; priest가 `active`에 없으면 성역 계수 없음; 몬스터가 하나도 없으면 `d >= 10000`에서 `projEnd`; `chargeRatio 0`으로 만든 기술의 power가 `직업 power × 0.25`이고 유한 *(Review Focus 2)*; `slack 1`일 때 `d0 - 0.5`에 있는 몬스터가 맞음.
- [ ] **Step 2:** FAIL 확인 → **Step 3:** 구현 → **Step 4:** PASS 확인.
- [ ] **Step 5:** 커밋 `feat: aim, charge, sword wave and arrow`.

### Task 5: 파이어볼, 성역 지속 피해, 조합

**Files:** Modify `src/sim/projectiles.ts` · Test `tests/sim/fireball.test.ts`, `tests/sim/combo.test.ts`

**Interfaces — Produces:**
- `explodeAt(d: number, x: number, radius: number, damage: number, by: ClassId, projId: number, monsters: Monster[], stats: PartyStats, out: SimEvent[]): void` — 중심에서 2차원 거리 `<= radius + m.radius`인 살아 있는 몬스터 전부(`blocksRoad`는 d 거리만 봄)에 `damage`를 각각 주고 `burned = true`로 표시. `explode` 이벤트 1개와 죽은 몬스터마다 `kill`.
- `burnUndead(monsters: Monster[], stats: PartyStats, dt: number, out: SimEvent[]): void` — priest가 `active`에 있을 때 `d <= reach`인 살아 있는 언데드에 `undeadDps * dt`. 죽으면 `kill`(`by: 'priest'`).

**파이어볼 규칙:**
- 진로는 검기·화살과 같다. 접촉 판정 반폭은 `mage.halfWidth`.
- `m.d > p.skipUntilD`인 살아 있는 첫 몬스터에 닿으면 그 몬스터 위치에서 `explodeAt(…, mage.radius, 피해, 'mage', …)`.
- 피해 = `p.power`, 폭발 지점이 성역 안이면 `× (1 + powerSave)`. 파이어볼의 힘은 폭발로 깎이지 않는다.
- 폭발 후 `pierceLeft > 0`이면 1 줄이고 `skipUntilD = 폭발 d + radius`로 두고 계속 전진. `pierceLeft === 0`이었으면 소멸.
- 이미 `burned`인 몬스터는 이후 모든 피해에 `1 + combo.shatter` 배.

- [ ] **Step 1:** 실패하는 테스트.
  - `fireball.test.ts`: pierce 0, 힘 40, 반경 4 → d 50의 몬스터에서 폭발, 반경 안 hp 30 세 마리 전부 죽고 반경 밖(d 60)은 그대로, 파이어볼 소멸; pierce 2 → 폭발 3번 뒤 소멸, 폭발 d가 각각 이전 폭발 d + 4보다 큼; 첫 몬스터가 폭발에서 살아남아도 pierce가 남았으면 통과; 성역 안 폭발 피해 50(=40×1.25); `blocksRoad` 몬스터는 `x`와 무관하게 접촉.
  - `combo.test.ts`: `combo.shatter 0.5`일 때 폭발 맞은 hp 100 몬스터(남은 60)에 힘 100 검기 → 죽고, 소모는 60; `combo.fireArrow 0.5`이고 화살이 몬스터를 죽이면 `explode` 이벤트(radius 2)가 나오고 옆 1.5m 몬스터가 피해를 입음; `combo.holyBlade 0.25` + powerSave 0.25 → 성역 안 검기 소모가 절반; `burnUndead`가 reach 안 skeleton의 hp를 `undeadDps*dt`만큼 깎고 reach 밖과 goblin은 그대로; priest 미해금이면 `burnUndead`가 아무것도 안 함.
- [ ] **Step 2:** FAIL 확인 → **Step 3:** 구현(Task 4의 화살 처치 지점에 fireArrow 연결 포함) → **Step 4:** 전체 `npm test` PASS.
- [ ] **Step 5:** 커밋 `feat: fireball, sanctuary burn, combos`.

### Task 6: 한 판

**Files:** Create `src/sim/run.ts` · Test `tests/sim/run.test.ts`

**Interfaces:**
- Consumes: Task 3~5 전부
- Produces:

```ts
export class RunSim {
  constructor(data: GameData, stats: PartyStats, monsters: Monster[], launch: Launch);
  readonly monsters: Monster[];
  readonly projectiles: Projectile[];
  time: number;                 // 진행된 규칙 시간(초)
  finished: boolean;
  step(dt: number): SimEvent[]; // dt는 항상 1 / simHz
  leadDistance(): number;       // 살아 있는 기술 중 가장 큰 d, 없으면 지금까지의 최대 d
  result(): RunResult;
}
```

**규칙:**
- `time 0`에 priest가 active면 `sanctuary` 이벤트. `active` 중 sword·archer·mage는 `CLASS_ORDER` 순서로 `launchGap` 간격을 두고 `d = 0`에서 발사(`launch` 이벤트). 빠진 직업의 자리는 비우지 않고 당긴다.
- 매 간격: `burnUndead` → 살아 있는 기술마다 `stepProjectile(…, slack 0)`.
- 발사할 기술이 모두 나갔고 살아 있는 기술이 없으면 `finished = true`, `finished` 이벤트. `time >= maxRunSimSeconds`여도 강제 종료.
- `result()`: `distance`는 기술이 도달한 최대 d(10,000 상한), `kills`·`gold`는 `kill` 이벤트 합계, `demonLordKilled`는 demonLord가 죽었는지.

- [ ] **Step 1:** 실패하는 테스트: 새 게임 능력치 + `generateMonsters(1)` + 만충 중앙 조준 → 유한 간격 안에 `finished`, `distance`가 15~200 사이, `kills >= 1`, `gold > 0`; 같은 입력 두 번 → 결과와 이벤트 수 동일; active가 3직업이면 `launch` 이벤트 3개가 `launchGap` 간격의 `time`에 발생, 순서 sword·archer·mage; active가 `['sword','mage']`면 mage가 `launchGap`에 발사; priest만 추가되면 `sanctuary` 이벤트 1개; 몬스터 배열이 비었으면 `distance === 10000`으로 종료 *(Review Focus 5)*; 언데드만 있고 `burnUndead`로 전부 죽는 설정에서도 종료 *(Review Focus 5)*; 힘을 1e12로 올리면 `demonLordKilled === true`이고 `gold`가 유한 *(Review Focus 4)*; 결계 hp보다 조금 모자란 힘이면 `distance`가 9,900 근처에서 끝나고 `demonLordKilled === false`.
- [ ] **Step 2:** FAIL 확인 → **Step 3:** 구현 → **Step 4:** PASS 확인.
- [ ] **Step 5:** 커밋 `feat: run simulation`.

### Task 7: 진행 반영과 습격

**Files:** Modify `src/sim/progress.ts` · Create `src/sim/raid.ts` · Test `tests/sim/progress-flow.test.ts`, `tests/sim/raid.test.ts`

**Interfaces — Produces:**
- `progress.ts`:
  - `applyRunResult(p: Progress, r: RunResult, data: GameData): { bestBonus: number; newBest: boolean }` — `runs += 1`; 골드 += `r.gold`; 최고 거리 갱신 시 `bestBonus = floor((r.distance - 이전 최고) × bestBonusPerMeter × exp(hpGrowthPerMeter × goldExponent × r.distance))`를 더함; `r.demonLordKilled`면 `demonLordDefeated = true`; `raidsCleared < 4`이고 `bestDistance >= gatekeepers[raidsCleared]`이면 `raidPending = true`.
  - `raidReady(p: Progress): boolean` — `raidPending && p.cleanup.remaining <= 0`
  - `applyRaidResult(p: Progress, success: boolean, gold: number, unlocked: ClassId[], data: GameData, rng: Rng): ClassId[]` — 골드 += gold. 성공: `raidsCleared += 1`, `raidPending = false`. 실패: `raidPending` 유지, 해금 직업이 4명이면 2명, 2~3명이면 1명을 무작위로 골라 `cleanup = {classes, remaining: cleanupSeconds}`, 1명이면 빈 배열. 고른 직업을 반환.
  - `tickCleanup(p: Progress, dt: number): void` — remaining을 0까지 줄이고 0이 되면 classes를 비움.
- `raid.ts`:

```ts
export class RaidSim {
  constructor(data: GameData, raidIndex: number, seed: number);   // raidIndex 0..3
  readonly monsters: Monster[];
  readonly projectiles: Projectile[];
  outcome: 'ongoing' | 'success' | 'fail';
  fire(stats: PartyStats, launch: Launch): void;   // 지금 시각부터 launchGap 간격으로 발사 예약
  step(stats: PartyStats, dt: number): SimEvent[];
  result(): { kills: number; gold: number };       // 성공이면 gold에 rewardMult 배가 이미 반영
}
```

**습격 규칙:** 몬스터 수 `countBase + countPerRaid × raidIndex`, 종류는 경계 바로 다음 구간의 types, 체력·골드는 `monsterHp(type, gatekeepers[raidIndex]) × hpFactor`. 시작 위치는 d `[startMin, startMax]`, x는 길 폭 안 균등. 매 간격 각 몬스터의 `d -= walkSpeed × dt`, 이어서 `burnUndead`, 기술마다 `stepProjectile(…, slack = walkSpeed × dt)`. 어느 몬스터든 `d <= failLine`이면 `outcome = 'fail'`과 `raidBreach` 이벤트. 전부 죽으면 `'success'`. 끝나면 `finished` 이벤트. 기술이 `startMax + 50`을 넘으면 소멸시킨다.

- [ ] **Step 1:** 실패하는 테스트.
  - `progress-flow.test.ts`: 거리 150 → `raidPending` false; 거리 250 → true; `raidsCleared 1`에서 거리 1000 → false, 1600 → true; `raidsCleared 4`면 항상 false; 최고 거리 미갱신이면 `bestBonus === 0`; 4명 해금 실패 → 반환 2명, 서로 다름, `remaining === 60`; 3명 → 1명; 1명 → 빈 배열, `remaining === 0`; 실패 후 `raidReady` false, `tickCleanup` 60초 뒤 true, classes 비워짐; 성공 → `raidsCleared` +1, `raidPending` false.
  - `raid.test.ts`: `raidIndex 0` 몬스터 12마리, `raidIndex 3` 36마리; 아무것도 안 쏘면 `(startMin - failLine) / walkSpeed`초 부근에 `'fail'`과 `raidBreach`; 힘 1e9·검기 반폭 6으로 한 번 쏘면 `'success'`; 성공 `gold`가 처치 골드 합 × `rewardMult`; `fire`를 0.5초 간격으로 두 번 호출하면 기술 개수가 active 수 × 2; 같은 씨앗 → 같은 배치.
- [ ] **Step 2:** FAIL 확인 → **Step 3:** 구현 → **Step 4:** PASS 확인.
- [ ] **Step 5:** 커밋 `feat: progress flow and raid simulation`.

### Task 8: 저장

**Files:** Create `src/save/save.ts` · Test `tests/save/save.test.ts`

**Interfaces — Produces:**
- `export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; }`
- `export const SAVE_KEY = 'lazyhero.save.v1'`
- `saveProgress(kv: KV, p: Progress): void`
- `loadProgress(kv: KV, data: GameData): Progress` — 저장 없음·JSON 오류·`version !== 1`·필드 형식 불일치·`setItem`/`getItem`이 예외를 던지는 경우 모두 `newProgress()`를 반환. 없는 노드 id는 버리고, 레벨은 `[0, maxLevel]` 정수로, `gold`·`bestDistance`는 유한한 0 이상으로, `bestDistance`는 10,000 이하로, `raidsCleared`는 0~4로 맞춘다.
- `resetProgress(kv: KV): void`

- [ ] **Step 1:** 실패하는 테스트 *(Review Focus 1)*: 저장 후 불러오면 동일; 빈 저장소 → `newProgress()`와 동일; 값이 `"{깨진"`, `"null"`, `"[]"`, `'{"version":2}'`, `'{"version":1,"gold":"많음"}'`일 때 각각 예외 없이 새 진행 상태; `levels`에 `{"없는노드":3, 뿌리id: 9999, 다른id: -2, 또다른id: 1.7}` → 없는 노드 제거, 최대 레벨로 잘림, 0, 1; `gold`가 `NaN`·`Infinity`·음수인 저장 → 0; `getItem`이 예외를 던지는 KV → 새 진행 상태; `setItem`이 예외를 던지는 KV에 `saveProgress` → 예외 없음; `resetProgress` 뒤 불러오면 새 진행 상태.
- [ ] **Step 2:** FAIL 확인 → **Step 3:** 구현 → **Step 4:** PASS 확인.
- [ ] **Step 5:** 커밋 `feat: save and load`.

### Task 9: 밸런스 봇과 수치 조정

**Files:** Create `tools/balance-bot.ts` · Modify `src/data/*.json` · Test `tests/sim/balance.test.ts`

**Interfaces:** Consumes Task 2~7 전부. Produces `export function simulatePlaythrough(data: GameData, seed: number): { minutes: number; runs: number; defeated: boolean; unlockMinutes: Record<ClassId, number>; raidResults: boolean[]; timeline: { minute: number; best: number }[] }`

**봇 규칙:**
- 판마다: 만충, 조준 `aimX = rng.range(-0.25, 0.25)`. 판 소요 시간 = `chargeTime` + `min(30, 규칙 시간을 fastForward 규칙으로 환산한 값)` + 결과·트리 3초. autoFire 보유 시 트리 시간 1초.
- 판이 끝나면 살 수 있는 노드 중 가장 싼 것을 살 수 없을 때까지 반복 구매.
- `raidReady`면 습격: `chargeTime × 0.6`마다 그 시점 차지 비율로, 살아 있는 몬스터들의 x 평균을 조준해 발사. 습격 시간도 합산.
- cleanup은 합산된 시간만큼 `tickCleanup`.
- 마왕 처치 또는 3,000판에서 중단.
- `npm run bot`은 씨앗 5개의 결과를 표로 출력한다: 총 분, 판 수, 직업별 해금 시각, 습격 성패, 5분마다의 최고 거리.

**조정 목표** (수치는 `src/data/*.json`만 고친다):
- 5개 씨앗 모두 마왕 처치, 소요 30~60분.
- 궁수 해금 3~8분, 마법사 10~20분, 성직자 18~32분.
- 첫 판 `distance`가 15~200m, 처음 다섯 판 안에 노드를 하나 이상 구매.
- 첫 습격은 봇이 성공, 4번 습격 중 실패가 0~2회.
- 어떤 5분 구간에서도 최고 거리가 제자리가 아님(벽에 5분 넘게 막히지 않음).

- [ ] **Step 1:** 실패하는 테스트 `balance.test.ts`: 씨앗 1·2·3에 대해 위 조정 목표 다섯 항목을 각각 단언(테스트 타임아웃 120초).
- [ ] **Step 2:** 봇 구현, `npm run bot`으로 현재 수치의 결과 확인(FAIL 예상).
- [ ] **Step 3:** `hpGrowthPerMeter`, `goldExponent`, 몬스터 배율, 노드 `baseCost`·`costGrowth`·`value`, 문지기·결계·마왕 배율을 고쳐가며 `npm run bot`을 반복해 목표에 맞춘다. 노드 구성(Task 2의 필수 stat 표와 `data.test.ts`)은 깨지 않는다.
- [ ] **Step 4:** `npm test` 전체 PASS.
- [ ] **Step 5:** 커밋 `feat: balance bot, tuned to 30-60 minute playthrough`. 커밋 메시지 본문에 `npm run bot` 출력 표를 붙인다.

### Task 10: 화면 기초 — 장면, 툰셰이딩, 배경, 스크린샷 도구

**Files:** Create `src/render/scene.ts`, `toon.ts`, `world.ts`, `camera.ts`, `tools/shot.ts` · Modify `src/main.ts`

**Interfaces — Produces:**
- `toon.ts`: `toonMaterial(color: number, opts?: { emissive?: number; transparent?: boolean; opacity?: number }): THREE.Material` — 3단 그라디언트 `MeshToonMaterial`; `addOutline(mesh: THREE.Mesh, thickness?: number): void` — 뒤집힌 외곽 메시
- `scene.ts`: `export class Stage { constructor(canvas: HTMLCanvasElement); scene: THREE.Scene; camera: THREE.PerspectiveCamera; render(): void; resize(): void; }` — `window` resize에 반응, 픽셀 비율 최대 2
- `world.ts`: `export class World { constructor(stage: Stage, data: GameData); update(focusD: number): void; setSanctuary(reach: number, progress01: number): void; }` — 좌표 대응: sim `d` → 화면 `-z`, sim `x` → 화면 `x`
- `camera.ts`: `export class CameraRig { constructor(stage: Stage); setYard(aimX: number): void; follow(d: number, x: number, dt: number): void; setRaid(aimX: number): void; shake(amount: number): void; update(dt: number): void; }`
- `tools/shot.ts`: `npm run shot -- <이름> [초]` → Vite 서버를 띄우고 headless chromium(1280×720)으로 열어, URL 쿼리 `?scene=<이름>`으로 지정한 장면을 `[초]`초 뒤 `$SHOT_DIR/<이름>.png`로 저장. `SHOT_DIR` 기본값은 프로젝트의 `shots/`. chromium은 `headless: true`로만 띄우고, 정상·오류 종료 모두에서 서버와 브라우저 프로세스를 닫는다. 저장한 PNG의 절대 경로를 출력한다. 콘솔 오류가 있으면 출력하고 종료 코드 1.

**배경 요구(전부 코드로 만든 저폴리 모델, 툰 재질):**
- 마당: 지붕 있는 집, 문, 울타리, 텃밭, 길의 시작. 숄더뷰에서 집 모서리와 마당, 길, 지평선이 보인다.
- 길: 반폭 6m 흙길이 `-z`로 뻗는다. 길 양옆에 구간별 소품을 `focusD` 앞뒤 일정 범위만 만들고 지나가면 재사용한다: 초원(풀·꽃·작은 집), 숲(나무·안개 색), 황무지(바위·묘비·죽은 나무), 마왕성 구간(검은 첨탑·용암빛).
- 구간마다 하늘·안개·바닥 색이 다르고 경계에서 부드럽게 섞인다.
- 마왕성: 10,000m 지점의 큰 성. 마당에서도 지평선 위에 실루엣으로 보이도록, 먼 거리에서는 크기를 보정한 별도 실루엣을 지평선에 그린다. 결계는 9,900m의 반투명 벽.
- 성역: 길 위에 `d = 0`부터 `reach × progress01`까지 깔리는 빛나는 바닥 띠.
- 문지기 위치에는 관문 구조물.
- `CameraRig.setYard`: 용사 오른쪽 어깨 뒤 위, `aimX`에 따라 좌우로 약간 회전. `follow`: 기술 뒤 10m·위 4m에서 부드럽게 따라감.

`main.ts`는 `?scene=` 값에 따라 정지 장면을 보여준다: `yard`, `meadow`(d 600), `forest`(d 2500), `waste`(d 5500), `castle`(d 9600), `sanctuary`(yard + 성역 150m).

- [ ] **Step 1:** `toon.ts`, `scene.ts`, `camera.ts`, `tools/shot.ts` 구현. `npm run shot -- yard` 실행 → PNG 생성, 콘솔 오류 0.
- [ ] **Step 2:** `world.ts` 구현.
- [ ] **Step 3:** 여섯 장면을 각각 `npm run shot`으로 찍고 PNG를 직접 열어 확인한다. 확인 항목: yard에서 집·울타리·길·지평선의 마왕성 실루엣이 한 화면에 보임; 다섯 구간의 색과 소품이 서로 구별됨; castle에서 결계 벽과 성이 보임; sanctuary에서 빛 띠가 보임; 툰 음영 단계와 외곽선이 보임. 안 보이는 항목은 고치고 다시 찍는다.
- [ ] **Step 4:** `npm run build` 성공, `npm test` PASS(purity 포함).
- [ ] **Step 5:** 커밋 `feat: stage, toon shading, procedural world`.

### Task 11: 캐릭터, 몬스터, 기술 이펙트

**Files:** Create `src/render/assets.ts`, `asset-manifest.json`, `actors.ts`, `effects.ts` · Modify `src/main.ts`

**Interfaces — Produces:**
- `assets.ts`:
  - `export type Anim = 'idle' | 'charge' | 'attack' | 'hit' | 'death' | 'walk' | 'sweep';`
  - `export interface Actor { object: THREE.Object3D; play(anim: Anim, loop?: boolean): void; update(dt: number): void; }`
  - `export async function preloadAssets(): Promise<void>`
  - `export function createActor(kind: string): Actor` — `kind`는 `ClassId` 또는 `monsters.json`의 키. `asset-manifest.json`에 해당 kind가 있으면 glb 복제본, 없으면 도형 캐릭터.
- `asset-manifest.json`: `{ "<kind>": { "url": "/assets/x.glb", "scale": 1, "clips": { "idle": "클립이름", ... } } }` — 이 태스크에서는 `{}`.
- `actors.ts`:
  - `export class Party { constructor(stage: Stage); sync(unlocked: ClassId[], cleaning: ClassId[]): void; setCharge(ratio: number): void; fire(cls: ClassId): void; update(dt: number): void; }` — 정리 중인 직업은 `sweep` 동작으로 집 옆에 선다.
  - `export class MonsterView { constructor(stage: Stage); setMonsters(monsters: Monster[]): void; onEvent(e: SimEvent): void; update(focusD: number, dt: number): void; }` — `focusD - 20 ~ focusD + 250` 범위의 몬스터만 배우를 붙이고 나머지는 풀로 돌려보낸다. 살아 있는 몬스터의 위치는 매 프레임 `Monster.d/x`에서 읽는다(습격 때 움직임).
- `effects.ts`: `export class Effects { constructor(stage: Stage, camera: CameraRig); onEvent(e: SimEvent, projectiles: Projectile[]): void; sync(projectiles: Projectile[]): void; update(dt: number): void; }`

**도형 캐릭터 요구:** 몸통·머리·팔다리가 구분되는 단순 도형 조합에 툰 재질과 외곽선. 직업은 색과 소품으로 구분(검사: 검, 궁수: 활, 마법사: 모자와 지팡이, 성직자: 로브와 홀). 몬스터 10종은 색·크기·실루엣으로 구분(문지기는 크고 방패, 마왕은 가장 크고 뿔과 망토, 결계는 배우 없음 — world의 벽 사용). `Anim` 7종을 코드로 움직인다(`death`는 쓰러지며 사라짐, `hit`은 짧게 움찔).

**이펙트 요구:**
- 검기: 초승달 모양 발광 메시, 폭이 `sword.halfWidth`에 비례. 화살: 가늘고 긴 발광체와 꼬리. 파이어볼: 불덩이와 불꼬리.
- `hit`: 번쩍임과 피해 숫자. `kill`: 조각 파편과 골드 숫자, 몬스터 `death`. `explode`: 반경에 맞는 구형 폭발과 화면 흔들림. `projEnd`: 흩어지는 소멸. `sanctuary`: `World.setSanctuary`를 0→1로 0.8초간 펼침. `raidBreach`: 화면 붉은 번쩍임.
- 배속 중에는 피해 숫자를 생략한다.

`?scene=actors`: 마당에 네 직업과 몬스터 10종을 한 줄로 세운 장면. `?scene=fx`: 검기·화살·파이어볼이 고블린 20마리 사이를 지나가는 반복 장면(실제 `RunSim` 사용).

- [ ] **Step 1:** `assets.ts`(도형 캐릭터), `actors.ts` 구현 → `npm run shot -- actors` 찍어 확인: 네 직업과 10종이 서로 구별됨.
- [ ] **Step 2:** `effects.ts` 구현 → `npm run shot -- fx 1`, `fx 2`, `fx 3`을 찍어 확인: 세 기술의 모양이 구별됨, 몬스터가 쓰러짐, 폭발이 보임.
- [ ] **Step 3:** `npm run build`, `npm test` PASS.
- [ ] **Step 4:** 커밋 `feat: primitive actors and skill effects`.

### Task 17: 실제 축척 원경과 차지 줌  *(Task 11 다음, Task 12 전에 실행)*

기획자 결정(구현 도중 추가): 맵은 집과 마왕성을 양 끝에 둔 하나의 실제 넓은 공간이어야 하고, 마당에서 마왕성은 실제 크기대로 아주 작게 보인다. 차지하면 조준이 확대되면서 성의 실루엣이 보인다. 크기를 보정한 가짜 실루엣은 쓰지 않는다.

**Files:** Modify `src/render/world.ts`, `src/render/models.ts`, `src/render/camera.ts`, `src/render/scene.ts`, `src/main.ts`, `tools/shot.ts`

**Interfaces — Produces:**
- `CameraRig.setYard(aimX: number, zoom01?: number): void`, `CameraRig.setRaid(aimX: number, zoom01?: number): void` — `zoom01` 0이면 기본 시야, 1이면 최대 확대. 시야각은 `balance.json`에 추가하는 `camera: { fovYard: number; fovZoomed: number; zoomEase: number }`에서 읽는다(시작값 fovYard 55, fovZoomed 5, 확대는 `zoom01`에 대해 부드럽게 보간).
- `Balance.camera` 타입 추가.

**요구:**
- 크기 보정 실루엣과 교차 페이드를 제거한다. 마왕성은 10,000m 지점의 실제 모델 하나뿐이며 마당에서도 그 모델이 그려진다(먼 거리에서는 단순화한 저폴리 버전으로 바꿔도 되지만 위치와 크기는 실제 그대로).
- 원경: 카메라 주변의 상세 소품 범위 밖도 실제 위치에 단순화된 형태로 그린다. 구간마다 멀리서 읽히는 큰 덩어리(초원의 완만한 언덕과 마을, 숲의 짙은 수관 띠, 황무지의 바위 능선과 메사, 마왕성 구간의 검은 첨탑과 용암빛, 성)를 실제 d 위치에 배치하고, 가까워지면 기존 상세 소품으로 자연스럽게 이어진다. 길에서 좌우로 수백 m 이상 펼쳐져 "띠"가 아니라 넓은 땅으로 보여야 한다.
- 거리감은 대기 원근(멀수록 하늘색으로 옅어짐)으로 내되, 10km 밖 성의 실루엣이 확대했을 때 식별될 만큼은 남긴다. far plane과 안개를 이에 맞게 조정한다.
- 마당 기본 시야에서는 성이 지평선 위의 작은 점·몇 픽셀로 보이고, `zoom01 = 1`에서는 첨탑이 구분되는 실루엣으로 화면 높이의 1/6 이상을 차지한다. 확대 중에는 그 사이의 초원·숲·황무지·성 구간이 겹겹이 압축되어 보인다.
- 확대해도 가까운 물체가 깨지거나(near plane) 외곽선이 과하게 두꺼워지지 않는다.
- 판 진행 중 추적 카메라에서도 앞쪽 구간이 원경으로 먼저 보인다.
- `?scene=zoom0`, `zoom50`, `zoom100`(마당에서 zoom01 0 / 0.5 / 1), `vista`(d 1200에서 앞을 본 추적 시점) 장면 추가.

- [ ] **Step 1:** 실루엣 제거, 원경 구현, 카메라 줌 구현.
- [ ] **Step 2:** `npm run shot`으로 `zoom0`·`zoom50`·`zoom100`·`vista`와 기존 장면 전부를 찍어 PNG를 직접 확인: zoom0에서 성이 아주 작게 실제 위치에 보임; zoom100에서 성 실루엣이 뚜렷하고 그 앞으로 구간들이 겹쳐 보임; vista에서 숲이 멀리서부터 보임; 기존 장면이 깨지지 않음.
- [ ] **Step 3:** `npm test`·`npm run build` PASS.
- [ ] **Step 4:** 커밋 `feat: true-scale far vista and charge zoom`.

### Task 12: 게임 흐름과 HUD

**Files:** Create `src/game.ts`, `src/ui/hud.ts`, `result.ts`, `format.ts`, `ui.css` · Modify `src/main.ts` · Test `tests/ui/format.test.ts`

**Interfaces — Produces:**
- `format.ts`: `formatNumber(n: number): string` — 1000 미만은 정수, 이상은 `1.2K`·`3.4M`·`5.6B`·`7.8T`, 그 이상은 `1.2e15` 꼴; `NaN`·음수·무한은 `'0'`. `formatDistance(m: number): string` — `'312m'`, 1000 이상은 `'1,234m'`.
- `hud.ts`: `export class Hud { constructor(root: HTMLElement, data: GameData); setMode(mode: GameMode): void; setDistance(d: number, best: number, sanctuaryReach: number): void; setCharge(ratio: number): void; setCrosshair(aimX: number): void; setParty(unlocked: ClassId[], cleaning: ClassId[], cleanupRemaining: number): void; setCounters(kills: number, gold: number): void; setGold(total: number): void; toast(text: string): void; }`
- `result.ts`: `export class ResultPanel { show(r: RunResult, bonus: { bestBonus: number; newBest: boolean }, onDone: () => void): void; hide(): void; }`
- `game.ts`: `export type GameMode = 'yard' | 'run' | 'result' | 'tree' | 'raid' | 'ending';` `export class Game { constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, kv: KV); start(): void; }` — `window.__game = game`으로 노출(스크린샷·디버그용). 디버그 메서드: `debugGold(n: number)`, `debugBuyAll()`, `debugFire(aimX: number, ratio: number)`, `debugMode(): GameMode`.

**흐름:**
- `yard`: 차지 비율을 `CameraRig.setYard(aimX, zoom01)`의 `zoom01`로 넘겨 차지할수록 조준이 확대된다(Task 17). 발사·취소 시 빠르게 원래 시야로 돌아온다. 확대 중 조준 흔들림은 화면의 흔들림으로 보인다.
- `yard`: 마우스 x → `mouseAim`(-1..1). 왼쪽 버튼/스페이스를 누르면 차지 시작, 매 프레임 `chargeRatio`·`swayOffset`으로 게이지와 조준점 갱신, 떼면 `resolveAim`으로 `Launch`를 만들어 `run`으로. 차지 중 창 `blur` 또는 포인터 캡처 상실 시 차지 취소. 버튼을 뗀 위치가 창 밖이어도 발사되도록 `window`에서 `pointerup`을 받는다. *(Review Focus 2)*
- `run`: `generateMonsters(progress.runs + 1)`로 `RunSim` 생성. 프레임마다 실제 경과 시간 × 배속을 누적해 `1/simHz`씩 `step`. 프레임당 누적은 실제 0.25초로 상한. *(Review Focus 3)* 배속: `leadDistance() < bestDistance - normalWindow`인 동안 `max(1, (bestDistance - normalWindow) / (flightSpeed × targetSeconds))`, 아니면 1. 판의 실제 경과가 25초를 넘으면 배속 ×4. 카메라는 살아 있는 기술 중 맨 앞을 `follow`. 이벤트는 `MonsterView`·`Effects`·`Hud`로 전달. 끝나면 `applyRunResult`, 저장, `result`.
- `result`: 거리·처치·골드·최고 기록 갱신 표시. 클릭/스페이스로 닫음. 마왕 처치면 `ending`, 아니면 `raidReady`면 `raid`(Task 14 전에는 건너뜀), 아니면 `tree`(Task 13 전에는 `yard`).
- 매 프레임 `tickCleanup(실제 dt)`. `yard`에서 `autoFire`가 켜져 있으면 2초 대기 후 `aimX 0`·만충으로 자동 발사, 마우스를 누르면 수동 우선.

**HUD 요구:** 스펙 4.2의 배치. 상단 중앙 거리 바(집·성 아이콘, 구간 경계 눈금, 역대 최고 표시, 성역 범위 색칠, 현재 기술 위치 마커, `312m / 10,000m`). 우측 상단 처치·획득 골드(판 중)와 보유 골드(항상). 하단 차지 게이지와 직업 슬롯 4칸(미해금은 자물쇠, 정리 중은 빗자루와 남은 초). 화면 중앙의 조준점은 `aimX`에 따라 좌우로 움직인다. `run` 중에는 게이지·슬롯·조준점 숨김. 숫자는 `formatNumber`. 창 크기에 맞춰 줄어든다.

- [ ] **Step 1:** 실패하는 테스트 `format.test.ts` *(Review Focus 4)*: `formatNumber(0) === '0'`, `999 → '999'`, `1234 → '1.2K'`, `3_400_000 → '3.4M'`, `5.6e9 → '5.6B'`, `7.8e12 → '7.8T'`, `1.23e15 → '1.2e15'`, `NaN → '0'`, `-5 → '0'`, `Infinity → '0'`, `12.7 → '12'`; `formatDistance(312) === '312m'`, `1234.6 → '1,234m'`.
- [ ] **Step 2:** FAIL 확인 → `format.ts` 구현 → PASS.
- [ ] **Step 3:** `hud.ts`, `result.ts`, `ui.css`, `game.ts` 구현, `main.ts`가 `?scene`이 없으면 `Game`을 시작.
- [ ] **Step 4:** `tools/shot.ts`에 `play` 시나리오 추가: 게임을 열고 → 마우스를 중앙에서 누르고 1.6초 뒤 떼고 → 0.5초 간격으로 `play-1.png`~`play-6.png` 저장 → `result` 모드가 될 때까지 대기 후 `play-result.png`. 찍어서 확인: 마당 HUD, 차지 게이지, 기술 뒤를 따라가는 카메라, 거리 바 마커 이동, 결과 패널.
- [ ] **Step 5:** `shot.ts`에 `edge` 시나리오 추가 *(Review Focus 2·3)*: (a) 누르자마자 떼기 → `run`으로 가고 끝나면 `result`; (b) 누른 채 `window.dispatchEvent(new Event('blur'))` → `debugMode() === 'yard'`이고 게이지 0; (c) 판 도중 `page.evaluate`로 5초간 메인 스레드를 막은 뒤 → 오류 없이 진행되어 `result` 도달; (d) 창 크기를 800×500으로 줄여 스크린샷 → HUD가 잘리지 않음. 각 항목을 단언하고 실패 시 종료 코드 1.
- [ ] **Step 6:** `npm run shot -- play`, `npm run shot -- edge` 통과, `npm test`·`npm run build` PASS.
- [ ] **Step 7:** 커밋 `feat: game loop, HUD, result panel`.

### Task 13: 스킬트리 화면

**Files:** Create `src/ui/tree.ts` · Modify `src/game.ts`, `src/ui/ui.css`, `tools/shot.ts`

**Interfaces:**
- Consumes: `canBuy`, `buyNode`, `nodeCost`, `computeStats`, `formatNumber`
- Produces: `export class TreePanel { constructor(root: HTMLElement, data: GameData); show(progress: Progress, onBuy: (nodeId: string) => void, onClose: () => void): void; refresh(progress: Progress): void; hide(): void; }`

**요구:**
- 전체 화면 패널. 노드를 `pos` 격자에 그리고 `requires` 관계를 선으로 잇는다. 끌어서 이동, 휠로 확대·축소. 열 때 뿌리가 중앙.
- 노드 상태 4가지를 색으로 구분: 구매 불가(선행 미충족, 어둡게 — 이름을 `???`로 가림), 골드 부족, 구매 가능(강조·맥동), 최대 레벨.
- 가지(`branch`)별 테두리 색. 직업 해금 노드는 크게.
- 노드에 마우스를 올리면 이름·설명·현재 레벨/최대·다음 가격·효과 수치(지금 → 다음).
- 클릭으로 구매. 최대 레벨·골드 부족·선행 미충족이면 구매되지 않고 노드가 짧게 흔들린다. *(Review Focus 4)*
- 상단에 보유 골드, 하단에 `[마당으로]` 버튼(스페이스도 동작). 저장 초기화 버튼은 확인 창을 거친다.
- 구매 즉시 저장하고, 직업 해금 시 마당의 `Party`에 반영.
- `result` → `tree` → `yard` 흐름 연결. `yard`에서 `T` 키나 화면 버튼으로도 연다.

- [ ] **Step 1:** `tree.ts` 구현과 `game.ts` 연결.
- [ ] **Step 2:** `shot.ts`에 `tree` 시나리오 추가: `debugGold(1e6)` → 트리 열기 → `tree-1.png` → 뿌리 노드 클릭 → 레벨 1·골드 감소 단언 → `debugBuyAll()` → `tree-max.png` → 최대 레벨 노드 클릭 후 골드가 변하지 않음을 단언 *(Review Focus 4)* → `debugGold(1e15)` 후 골드 표시가 `1.0e15` 꼴인지 단언.
- [ ] **Step 3:** `npm run shot -- tree` 통과, PNG에서 확인: 선이 이어져 보임, 네 상태가 구별됨, 글자가 겹치지 않음, 40~60개가 한눈에 탐색 가능.
- [ ] **Step 4:** `npm test`·`npm run build` PASS.
- [ ] **Step 5:** 커밋 `feat: skill tree screen`.

### Task 14: 습격, 집 정리, 엔딩

**Files:** Modify `src/game.ts`, `src/ui/hud.ts`, `src/ui/ui.css`, `tools/shot.ts`

**Interfaces:** Consumes `RaidSim`, `raidReady`, `applyRaidResult`, `Party.sync`, `CameraRig.setRaid`, `MonsterView`.

**요구:**
- `result`를 닫을 때 `raidReady`면 `raid`: 2초간 `습격!` 경고 → `RaidSim(data, raidsCleared, runs)` 시작. 카메라는 `setRaid`(마당 숄더뷰, 길 쪽을 조금 더 내려다봄)로 고정. 조준·차지·발사는 `yard`와 같되 떼는 즉시 `raid.fire`를 부르고 바로 다시 차지할 수 있다. 몬스터는 `walk` 동작으로 다가온다.
- 거리 바 자리에 남은 몬스터 수와, 가장 가까운 몬스터까지의 거리를 표시.
- 성공: `막아냈다!`와 보상 골드. 실패: 몬스터가 마당에 들이닥치는 번쩍임 → `집이 엉망이 됐다…` → `applyRaidResult`로 뽑힌 직업이 빗자루질(`sweep`), HUD 슬롯에 남은 초 표시. 둘 다 결과를 닫으면 `tree`.
- 정리 시간이 끝나면 `toast('정리 끝!')`, 파티에 복귀. 그다음 판이 끝나면 습격이 다시 온다.
- `ending`: 마왕 처치 시 카메라가 무너지는 마왕성을 비추고, 총 판 수와 플레이 시간, `[계속하기]`(마당으로, 이후로는 엔딩 없이 계속 플레이) 표시. 플레이 시간은 `Game`이 실제 시간으로 누적하되 저장에는 넣지 않는다.

- [ ] **Step 1:** 구현.
- [ ] **Step 2:** `shot.ts`에 `raid` 시나리오 추가: `window.__game`으로 `bestDistance 250`·`raidPending true` 상태를 만들고 → (a) 아무것도 안 쏨 → 실패 단언, `raid-fail.png`, 새 게임(검사 혼자)이므로 `cleanup.classes` 빈 배열 단언; (b) `debugBuyAll()` 후 다시 → 0.5초마다 발사 → 성공 단언, `raidsCleared === 1`, `raid-win.png`; (c) 4명 해금 상태에서 실패 → `cleanup.classes.length === 2`, `raid-sweep.png`에서 빗자루질하는 둘과 HUD 남은 초 확인.
- [ ] **Step 3:** `shot.ts`에 `ending` 시나리오 추가: `debugBuyAll()` + `debugFire(0, 1)` → `ending` 모드 도달 단언(실제 시간 30초 이내), `ending.png`.
- [ ] **Step 4:** `npm run shot -- raid`, `-- ending` 통과. `npm test`·`npm run build` PASS.
- [ ] **Step 5:** 커밋 `feat: raids, cleanup penalty, ending`.

### Task 15: Quaternius 에셋 적용

**Files:** Create `public/assets/*.glb`, `public/assets/LICENSE.md` · Modify `src/render/asset-manifest.json`, `src/render/assets.ts`

**요구:**
- Quaternius(quaternius.com, CC0)의 Universal Animation Library와 그 뼈대에 맞는 사람형 캐릭터, 몬스터 팩을 받는다. 사람형(네 직업, goblin·orc·skeleton·demon·gatekeeper·demonLord 중 뼈대가 맞는 것)은 Universal Animation Library의 클립을 쓰고, 뼈대가 다른 모델(wolf·spider·golem 등)은 그 모델에 들어 있는 자체 클립을 쓴다. 맞는 모델이 없는 종류는 도형 캐릭터로 남긴다.
- glb 재질은 불러올 때 `toonMaterial`로 바꾸고(원래 색·텍스처 유지) 외곽선을 붙인다.
- `Anim` 7종을 클립에 대응시킨다. 없는 동작은 가장 가까운 클립으로 대신한다(`sweep` → 걷기나 대기 등).
- `public/assets/LICENSE.md`에 팩 이름·출처 URL·라이선스를 적는다.
- **내려받기가 30분 안에 안 되면 중단한다.** 이 태스크의 코드 변경 없이, 필요한 팩 이름과 놓을 경로(`public/assets/`)를 적어 보고한다. 게임은 도형 캐릭터로 완성된 상태다.

- [ ] **Step 1:** 내려받기 시도. 받은 압축 파일은 빈 새 폴더에 풀고, 필요한 glb만 `public/assets/`로 복사.
- [ ] **Step 2:** `asset-manifest.json` 작성, `assets.ts`의 glb 경로 구현(`SkeletonUtils.clone`, 인스턴스별 `AnimationMixer`).
- [ ] **Step 3:** `npm run shot -- actors`, `-- fx 2`, `-- play`로 확인: 모델이 바닥에 서 있고 크기가 맞음, 대기·공격·사망 동작이 재생됨, 툰 음영과 외곽선이 배경과 어울림, 콘솔 오류 0.
- [ ] **Step 4:** `npm test`·`npm run build` PASS.
- [ ] **Step 5:** 커밋 `feat: Quaternius models and animations`.

### Task 16: 통합 확인

**Files:** Modify `tools/shot.ts` · 발견된 문제의 해당 파일

- [ ] **Step 1:** `shot.ts`에 `full` 시나리오 추가: 새 저장으로 시작해 실제 입력(누르기·떼기·트리 클릭)만으로 봇 규칙(가장 싼 노드 구매)을 따라 5분간 플레이. 단언: 콘솔 오류 0, 판 수 10 이상, 노드 구매 1회 이상, 최고 거리 증가, 새로고침 후 골드·레벨·최고 거리가 유지됨. 1분마다 스크린샷.
- [ ] **Step 2:** `npm run shot -- full` 통과시키고 스크린샷을 훑어 화면이 깨진 곳이 없는지 본다.
- [ ] **Step 3:** `full` 실행 중 `page.evaluate`로 프레임 시간을 수집해 판 도중 평균 프레임 시간을 출력한다. 33ms를 넘으면 `MonsterView` 표시 범위와 이펙트 수를 줄여 맞춘다.
- [ ] **Step 4:** 한 판의 실제 시간을 `debugBuyAll()` 상태와 봇 타임라인의 10·20·30분 시점 진행 상태에서 각각 재서 전부 30초 이하임을 확인한다. 넘으면 `balance.json`의 `fastForward`·`flightSpeed` 관련 수치를 고치고 `npm run bot`으로 Task 9 목표를 다시 확인한다.
- [ ] **Step 5:** `npm test`, `npm run build`, `npm run bot`, 모든 `shot` 시나리오 통과.
- [ ] **Step 6:** `README.md` 작성: 실행 방법(`npm install`, `npm run dev`), 조작, 폴더 구조와 "이식 때 옮기는 것/버리는 것", 봇·스크린샷 도구 사용법.
- [ ] **Step 7:** 커밋 `chore: integration checks and README`.

---

# 개정 2: 360도 맵 (스펙 8절)

Task 1~11은 일직선 길 기준으로 완료됐다. 이 개정은 그 위에 얹는다. **실행 순서: 11 → 18 → 19A → 20 → 21 → 12 → 13 → 14 → 15 → 16 → 19B.** 기획자 결정: 밸런스 조정은 맨 뒤로 미루고 시스템 구현을 먼저 한다. Task 19는 둘로 나눈다 — **19A**: 습격 360도화(Step 1·2)만, `balance.test.ts`는 skip 유지, 봇은 컴파일만 되게 둔다. **19B**(맨 마지막): 봇 재작성과 수치 조정(Step 3·4), 커밋 메시지는 각각 `feat: directional raids` / `feat: bot rewrite, 360 retune`. 그 사이 태스크는 조정 전 수치로 동작만 확인하며, 진행 시간·난이도에 관한 단언은 19B로 미룬다. Task 17은 Task 20·21로 대체되어 실행하지 않는다.

## 개정 Global Constraints (앞의 것과 충돌하면 이쪽이 우선)

- 세계 좌표: 집이 원점. `wx` = 동쪽(m), `wy` = 북쪽(m). 방위 `bearing`은 라디안, 0 = 정북(마왕성 방향), 시계 방향으로 증가, 범위 `[0, 2π)`.
- 발사 기준 좌표: `d` = 발사 방향으로의 거리, `x` = 진행 방향 기준 오른쪽이 +. `d = wx·sin b + wy·cos b`, `x = wx·cos b − wy·sin b`.
- 화면 좌표 대응: 북 → 화면 `-z`, 동 → 화면 `+x`.
- 구간은 집에서의 거리 `r`로 정해지는 동심원(경계 200 / 1,500 / 4,000 / 7,500m). 경계마다 결계 고리, 9,900m에 마왕령 결계 고리, 마왕은 정북 10,000m.
- 길 위의 줄(lane) 조준은 없다. `Launch`는 `{ ox, oy, bearing, chargeRatio }` — `ox`·`oy`는 발사 지점(용사가 선 곳)의 세계 좌표.
- 발사 기준 좌표는 발사 지점이 원점이다: `d = (wx−ox)·sin b + (wy−oy)·cos b`, `x = (wx−ox)·cos b − (wy−oy)·sin b`.
- 마당은 집을 중심으로 한 원이고 둥근 울타리가 두른다(`balance.yardRadius`, 시작값 14m). 용사는 마당 안을 걸어 다니며 원하는 방향을 조준한다. 집(`balance.houseRadius`, 시작값 5m)은 지나갈 수 없다. 몬스터는 `r < safeRadius`(시작값 22m)에 생기지 않는다.
- `roadHalf`는 북쪽 길을 그릴 때만 쓴다.

### Task 18: 360도 규칙 — 들판, 방위 조준, 이벤트 대상

**Files:**
- Create: `src/data/sectors.json`, `src/data/landmarks.json`, `src/sim/field.ts`
- Modify: `src/sim/types.ts`, `src/sim/data.ts`, `src/data/balance.json`, `zones.json`, `monsters.json`, `src/sim/aim.ts`, `projectiles.ts`, `run.ts`, `spawn.ts`, `progress.ts`, `stats.ts`(필요 시), `src/save/save.ts`
- Test: `tests/sim/field.test.ts`, 기존 테스트 수정

**Interfaces — Produces:**

```ts
// types.ts 변경
export interface Launch { ox: number; oy: number; bearing: number; chargeRatio: number; }
export interface Monster { /* 기존 필드 + */ key: string; wx: number; wy: number; }
export interface Projectile { /* 기존 필드 + */ ox: number; oy: number; bearing: number; }   // laneX는 항상 0
export interface SectorDef { id: string; name: string; fromDeg: number; toDeg: number; theme: string;
                             densityMult: number; hpMult: number; goldMult: number; }
export interface LandmarkDef { id: string; kind: 'miniboss' | 'chest'; name: string;
                               bearingDeg: number; r: number; hpMult: number; goldMult: number; }
export interface GameData { /* 기존 + */ sectors: SectorDef[]; landmarks: LandmarkDef[]; }
export interface Balance { /* 기존 + */ cellSize: number; corridorHalf: number; swayAngleScale: number;
                           packMin: number; packMax: number; packSpread: number; safeRadius: number;
                           yardRadius: number; houseRadius: number; }
export interface RunResult { /* 기존 + */ landmarksKilled: string[]; }
export interface Progress { /* 기존 + */ landmarksDone: string[]; }

// field.ts
export function toLocal(wx: number, wy: number, ox: number, oy: number, bearing: number): { d: number; x: number };
export function toWorld(d: number, x: number, ox: number, oy: number, bearing: number): { wx: number; wy: number };
export function clampToYard(wx: number, wy: number, b: Balance): { wx: number; wy: number };  // 울타리 안, 집 밖으로 밀어냄
export function normBearing(b: number): number;                       // [0, 2π)
export function zoneAt(r: number, data: GameData): ZoneDef;           // r ≥ roadLength면 마지막 구간
export function sectorAt(bearing: number, data: GameData): SectorDef;
export function cellMonsters(seed: number, cx: number, cy: number, data: GameData): Monster[];
export function monstersNear(seed: number, wx: number, wy: number, radius: number, data: GameData): Monster[];
export function landmarkMonster(def: LandmarkDef, data: GameData): Monster;
export function corridorMonsters(seed: number, ox: number, oy: number, bearing: number, data: GameData, progress: Progress): Monster[];

// aim.ts
export function resolveBearing(mouseBearing: number, elapsed: number, ratio: number, sway: number, b: Balance): number;
```

**규칙:**
- 들판은 한 변 `cellSize`(시작값 100m)의 정사각 칸으로 나뉜다. `cellMonsters(seed, cx, cy)`는 그 칸의 무리를 결정적으로 만든다(같은 인자 → 같은 결과, 난수는 `seed`·`cx`·`cy`를 섞은 값으로 만든 `Rng`). 칸의 무리 수 기댓값 = 칸 중심의 구간 `density` × 구역 `densityMult`(소수 부분은 확률로 처리). 무리는 `packMin`~`packMax`마리가 중심에서 `packSpread` 안에 모인다. 종류는 칸 중심 구간의 `types`에서 고른다. 체력·골드는 몬스터 자신의 `r`로 `monsterHp`·`monsterGold`를 계산하고 구역 `hpMult`·`goldMult`를 곱한다. `r < safeRadius`(시작값 22)와 `r > roadLength`에는 만들지 않는다. `key`는 `"cx:cy:무리번호:순번"`, `d`·`x`는 0.
- `zones.json`의 `density`는 "칸 하나의 평균 무리 수"로 뜻이 바뀐다(시작값: yard 0.5, meadow 0.8, forest 1.0, waste 1.0, castle 1.2 — Task 19에서 조정).
- `sectors.json`: 북(−45°~45°, theme `default`, 배율 1/1/1), 동(45°~135°, theme `autumn`, 밀도 0.8, 체력 1.1, 골드 1.2), 남(135°~225°, theme `swamp`, 밀도 1.4, 체력 0.8, 골드 0.8), 서(225°~315°, theme `snow`, 밀도 0.6, 체력 1.3, 골드 1.5).
- `corridorMonsters(seed, ox, oy, bearing, data, progress)`: 발사 지점 `(ox, oy)`에서 방위 `bearing`으로 뻗는 발사선에서 좌우 `corridorHalf`(시작값 20m) 안, `0 < d <= roadLength`인 들판 몬스터를 모아 `d`·`x`를 채우고 `d` 오름차순으로 돌려준다. 여기에 더한다: (a) `zones.gatekeepers`의 각 거리와 `barrierAt`에 결계(`type` 각각 `'gatekeeper'`·`'barrier'`, `blocksRoad: true`, `x = 0`, 위치는 발사선이 집 중심의 그 반지름 원과 만나는 점(`d`는 그 교점까지의 거리), `key`는 `"ward:<거리>"`); (b) 마왕(`type 'demonLord'`, 정북 `demonLordAt`, `blocksRoad: false`)과 `progress.landmarksDone`에 없는 이벤트 대상 중 `|x| <= corridorHalf + radius`이고 `d > 0`인 것(`key`는 `"lord"`, `"landmark:<id>"`). `id`는 배열 순번.
- `monsters.json`: `demonLord`의 `blocksRoad`를 false로, `radius`를 60으로. `miniboss`(radius 3, hpMult·goldMult는 `LandmarkDef`가 덮어씀), `chest`(radius 2) 추가.
- `landmarks.json`: 12개. 고리마다 3개씩(초원·숲·황무지·마왕령), 네 구역에 고루, 정북 ±10° 안에는 두지 않는다. 중간보스 7, 보물상자 5. 이름은 한국어. 체력 = `baseHp × hpMult × exp(hpGrowthPerMeter × r)`, 골드 = `baseGold × goldMult × exp(hpGrowthPerMeter × goldExponent × r)`. 시작값: 중간보스 hpMult 25·goldMult 60, 상자 hpMult 8·goldMult 40.
- `resolveBearing` = `normBearing(mouseBearing + swayOffset(elapsed, ratio, sway) × swayAngleScale)`. `swayAngleScale` 시작값 0.12(라디안). 기존 `resolveAim`·`laneXAt`·`laneConverge`·`Launch.aimX`와 그 테스트는 삭제한다. `createProjectile`은 `laneX = 0`, `ox`·`oy`·`bearing`을 `launch`에서 복사한다.
- `spawn.ts`: `generateMonsters`와 그 테스트를 삭제하고 `monsterHp`·`monsterGold`만 남긴다.
- `RunSim`: 생성자 시그니처는 그대로(받은 몬스터는 이미 `d`·`x`가 채워진 발사선 몬스터). 매 간격 전체 몬스터를 훑지 않도록, `d` 정렬을 이용해 기술 주변 범위만 처리한다(폭발 반경·몬스터 반지름·성역 지속 피해를 빠뜨리지 않는다). `result().landmarksKilled`는 죽은 몬스터 중 `key`가 `"landmark:"`로 시작하는 것의 id.
- 성역: `m.d <= reach` 판정을 유지한다(발사선 폭이 좁아 `d ≈ r`).
- `progress.ts`: `newProgress().landmarksDone = []`; `applyRunResult`가 `landmarksKilled`를 `landmarksDone`에 중복 없이 더한다. 습격 발생 조건은 그대로(`bestDistance`와 `gatekeepers`).
- `save.ts`: `landmarksDone`은 유효한 id만, 중복 없이. 없으면 `[]`.

- [ ] **Step 1:** 실패하는 테스트 `field.test.ts`: `toWorld(toLocal(...))` 왕복이 1e-9 안에서 일치(임의 발사 지점·방위 30쌍); 원점 발사 방위 0에서 `toLocal(0, 100, 0, 0, 0)` → `{d: 100, x: 0}`, 방위 π/2에서 `toLocal(100, 0, 0, 0, π/2)` → `{d: 100, x: 0}`, `toLocal(5, 100, 0, 0, 0).x === 5`, 발사 지점 `(3, -4)`에서 `toLocal(3, 96, 3, -4, 0)` → `{d: 100, x: 0}`; `clampToYard`가 울타리 밖 점을 `yardRadius` 원 위로, 집 안 점을 `houseRadius` 원 위로, 원점은 임의의 한 방향으로 `houseRadius`만큼 옮기고 그 사이 점은 그대로 둠; 발사 지점 `(10, 0)`·방위 0의 결계 `d`가 `sqrt(R² − 10²)`; `normBearing(-0.1)`이 `2π - 0.1`, `normBearing(7)`이 `7 - 2π`; `zoneAt` 경계값(199.9 / 200 / 9,999 / 20,000); `sectorAt` 네 방향과 경계(−45°는 북, 45°는 동), 359°는 북; `cellMonsters` 같은 인자 → 동일, 다른 seed·다른 칸 → 다름; 모든 몬스터가 자기 칸 주변 `packSpread` 안이고 `safeRadius` 밖; `key` 중복 없음; 서쪽 칸 몬스터의 hp가 같은 `r`의 북쪽 기준 × 구역 `hpMult`; `monstersNear`가 반경 안의 것만, 칸 경계를 넘어 빠짐없이 돌려줌(작은 반경 + 전수 비교); `corridorMonsters`가 `d` 오름차순, 모든 들판 몬스터 `|x| <= corridorHalf`, 결계 5개(네 경계 + 마왕령)가 `blocksRoad`로 포함, 정북에서는 마왕 포함·정남에서는 미포함, 이벤트 대상의 방위로 쏘면 그 대상 포함·`landmarksDone`에 있으면 미포함, `corridorMonsters`의 들판 몬스터가 `monstersNear`로 같은 위치를 조회한 결과와 `key`·`wx`·`wy`가 일치; `resolveBearing`이 `[0, 2π)`이고 `ratio 0`이면 `normBearing(mouseBearing)`.
- [ ] **Step 2:** 기존 테스트 수정: `aim.test.ts`(lane 관련 삭제, `resolveBearing` 추가), `projectiles.test.ts`·`fireball.test.ts`·`combo.test.ts`(`Launch`·lane 변경 반영, lane 수렴 테스트 삭제), `spawn.test.ts`(`generateMonsters` 테스트 삭제), `run.test.ts`(`corridorMonsters` 사용; "정북으로 힘 충분 → 마왕 처치", "정남으로 쏘면 마왕 미처치이고 10,000m에서 종료", "이벤트 대상 방위로 쏴 죽이면 `landmarksKilled`에 id"), `progress-flow.test.ts`(`landmarksDone` 누적, 중복 없음), `save.test.ts`(`landmarksDone` 정리), `data.test.ts`에 추가(구역이 360°를 빈틈·겹침 없이 덮음, 이벤트 대상 12개·id 중복 없음·정북 ±10° 밖·`r`이 15~10,000). `balance.test.ts`와 `tools/balance-bot.ts`는 이 태스크에서 컴파일만 되게 최소 수정하고 `balance.test.ts`는 `describe.skip`으로 둔다(Task 19에서 되살림).
- [ ] **Step 3:** FAIL 확인 → 구현 → `npm test`·`npm run build` PASS.
- [ ] **Step 4:** 커밋 `feat: 360-degree field, bearing aim, landmarks`.

### Task 19: 습격 360도화, 봇 재작성, 밸런스 재조정

**Files:** Modify `src/sim/raid.ts`, `src/data/balance.json`(및 조정되는 data 전부), `tools/balance-bot.ts`, `tests/sim/raid.test.ts`, `tests/sim/balance.test.ts`

**Interfaces — Produces:**
- `RaidSim`: `readonly bearing: number`(몰려오는 중심 방위) 추가. 생성자·`fire`·`step`·`result` 시그니처는 그대로(`Launch`가 방위를 담는다).
- `Balance.raid.spread: number`(라디안, 시작값 0.35) 추가.

**규칙:**
- 습격 몬스터는 중심 방위 ± `spread` 안, `r`은 `[startMin, startMax]`에서 시작해 집 쪽으로 `walkSpeed`로 걸어온다(울타리에 닿으면 돌파: `raid.failLine`은 쓰지 않고 `r <= yardRadius`로 판정, `failLine` 필드는 삭제)(`wx`·`wy` 갱신). 중심 방위는 `seed`로 정한다. 종류는 해당 고리의 `types`, 구역 배율은 적용하지 않는다.
- 기술마다 자신의 `bearing`이 있다. 매 간격 각 기술을 진행하기 전에 살아 있는 몬스터의 `d`·`x`를 그 기술의 방위 기준으로 다시 계산한 뒤 `stepProjectile`을 부른다. 몬스터의 `d`·`x`는 그 기술의 발사 지점과 방위 기준이다. `burnUndead` 전에는 `d = r`로 둔다.
- 봇: 판마다 방위를 고른다 — 잡을 수 있는 거리(`bestDistance` 이내)의 남은 이벤트 대상이 있으면 3판에 1번은 그 방위, 나머지는 정북. 조준 오차는 `rng.range(-0.01, 0.01)` 라디안에 `resolveBearing`의 흔들림을 더한다. 습격에서는 집에 가장 가까운 몬스터의 방위를 겨냥한다. 그 밖의 봇 규칙·시간 계산은 기존과 같다.
- 조정 목표는 Task 9와 같다(30~60분, 봇 기준 40~55분, 해금 시각 범위, 첫 판 15~200m, 5분 넘게 막히지 않음, 한 판 실제 30초 이하, 첫 습격 성공, 습격 5~30초). 추가: 봇이 마왕을 잡을 때까지 이벤트 대상을 6개 이상 잡는다; 마왕 처치 시점의 조준 흔들림(최대 각)으로 정북을 겨눴을 때 마왕(`radius 60`)을 맞힐 확률이 봇 기준 50% 이상이 되도록 `swayAngleScale`과 흔들림 노드를 조정한다.
- 수치는 `src/data/*.json`만 고친다. 고정: 노드 id·requires·pos·branch·영향 stat 집합, 구간 경계, 결계·마왕 위치, 구역 각도, 이벤트 대상 id·위치.

- [ ] **Step 1:** `raid.test.ts` 수정·추가(실패 확인): 모든 몬스터의 시작 방위가 `bearing ± spread` 안; 아무것도 안 쏘면 `(startMin − yardRadius) / walkSpeed` 부근에 돌파; 중심 방위로 충분한 힘을 반복 발사 → 성공; 반대 방위로만 쏘면 실패; 같은 seed → 같은 배치와 방위.
- [ ] **Step 2:** `RaidSim` 구현 → PASS.
- [ ] **Step 3:** 봇 재작성, `balance.test.ts` 되살리고 추가 목표 단언. `npm run bot` 표에 이벤트 대상 처치 수와 마왕 명중률 추가.
- [ ] **Step 4:** 수치 조정 → `npm test`·`npm run build`·`npm run bot` 통과.
- [ ] **Step 5:** 커밋 `feat: directional raids, bot rewrite, 360 retune` (본문에 봇 표).

### Task 20: 360도 세계 화면 — 넓은 땅, 실제 축척 원경, 차지 줌

**Files:** Modify `src/render/world.ts`, `models.ts`, `camera.ts`, `scene.ts`, `src/main.ts`, `tools/shot.ts`, `src/data/balance.json`, `src/sim/types.ts`(Balance.camera) · 필요 시 `src/render/` 아래 파일 추가

**Interfaces — Produces:**
- `World.update(focusX: number, focusY: number): void` — 초점의 세계 좌표(동, 북). 2차원 떠 있는 원점.
- `World.setSanctuary(reach: number, progress01: number): void` — 집 중심의 원.
- `World.setWardBroken(distance: number, bearing: number): void` / `World.flashWard(distance: number, bearing: number): void` — 결계 고리의 맞은 자리 연출.
- `World.setLandmarks(done: string[]): void` — 남은 이벤트 대상 표시.
- `CameraRig.setYard(wx: number, wy: number, bearing: number, zoom01?: number): void`, `setRaid(wx: number, wy: number, bearing: number, zoom01?: number): void` — 용사 위치의 어깨 뒤. 집이 카메라와 용사 사이를 가리면 집을 반투명하게 한다. `follow(wx: number, wy: number, bearing: number, dt: number): void`. `CameraRig.focusX`, `focusY`.
- `Balance.camera: { fovYard: number; fovZoomed: number }` (시작값 55, 5).

**요구:**
- 집이 세계의 중심이고 사방이 땅이다. 구간은 동심원이며 경계에서 색과 소품이 섞인다. 구역(북 `default`, 동 `autumn`, 남 `swamp`, 서 `snow`)마다 색조와 소품 구성이 달라 방향을 돌리면 풍경이 바뀌고, 구역 경계도 부드럽게 섞인다.
- 소품은 2차원 칸 단위로 결정적으로 배치하고 초점 주변만 만들어 재사용한다.
- 집이 한가운데 있고 그 둘레가 마당이며, 반지름 `yardRadius`의 둥근 울타리가 마당을 두른다. 정북에 울타리 문이 있고 거기서 흙길이 마왕성까지 이어진다. 텃밭·빨랫줄·장작 같은 소품이 마당 곳곳에 있어 어느 쪽에 서도 어색하지 않다.
- 크기 보정 실루엣은 제거한다. 마왕성은 정북 10,000m의 실제 모델뿐이고(먼 거리용 단순 모델 허용, 위치·크기는 실제), 마당 기본 시야에서 지평선 위의 아주 작은 형체로 보인다. `zoom01 = 1`에서 첨탑이 구분되는 실루엣으로 화면 높이의 1/6 이상.
- 원경: 초점 주변 상세 범위 밖도 실제 위치에 단순화된 큰 덩어리로 그린다(언덕과 마을, 숲의 수관, 바위 능선과 메사, 첨탑과 용암빛 — 구역 테마 반영). 확대하면 구간들이 겹겹이 압축되어 보이고, 가까워지면 상세 소품으로 이어진다.
- 대기 원근으로 거리감을 내되 확대 시 10km 밖 성이 식별된다. 확대해도 가까운 물체와 외곽선이 깨지지 않는다.
- 결계: 각 경계 거리에 집을 둘러싼 반투명 고리 벽(가까이서 벽으로, 멀리서 얇은 빛띠로 보임). 마왕령 결계는 더 짙다.
- 이벤트 대상: 중간보스 소굴과 보물상자는 실제 위치에 눈에 띄는 표식(깃발·빛기둥)과 함께 선다. 대상 자체의 배우는 `MonsterView`가 맡는다.
- 장면: `yard`(북), `yard-e`, `yard-s`, `yard-w`, `zoom0`·`zoom50`·`zoom100`(북), `vista`(북 1,200m 추적 시점), `meadow`·`forest`·`waste`·`castle`(북쪽 각 구간), `east-forest`·`south-waste`·`west-meadow`, `sanctuary`, `ward`(북 1,400m에서 1,500m 결계를 봄).

- [ ] **Step 1:** 구현.
- [ ] **Step 2:** 모든 장면을 `npm run shot`으로 찍어 PNG를 직접 확인하고 고친다: 네 방향의 마당이 서로 다른 테마로 보임; zoom0에서 성이 아주 작게, zoom100에서 뚜렷하게 보이고 그 앞에 구간이 겹쳐 보임; 땅이 길가 띠가 아니라 넓게 펼쳐짐; 결계 고리와 성역 원이 보임; 구간·구역 경계가 부드러움.
- [ ] **Step 3:** `npm test`·`npm run build` PASS, 모든 장면 콘솔 오류 0.
- [ ] **Step 4:** 커밋 `feat: 360-degree world, true-scale vista, charge zoom`.

### Task 21: 배우·이펙트를 360도 세계에 연결

**Files:** Modify `src/render/actors.ts`, `effects.ts`, `assets.ts`(및 Task 11이 나눈 파일), `src/main.ts`, `tools/shot.ts`

**Interfaces — Produces:**
- `Party.setPose(wx: number, wy: number, bearing: number, moving: boolean): void` — 선두(검사)가 그 위치에서 그 방향을 보고, 나머지는 뒤따르는 대형으로 선다. `moving`이면 걷는 동작. 정리 중인 직업은 집 옆에서 빗자루질.
- `MonsterView.setField(seed: number, done: string[]): void` — 초점 주변 들판 몬스터(`monstersNear`)와 남은 이벤트 대상을 배우로 보여준다. `MonsterView.setRun(monsters: Monster[]): void` — 판 중에는 발사선 몬스터의 상태(체력·생사)를 `key`로 덮어쓴다. `MonsterView.update(focusX, focusY, dt)`.
- `Effects.sync(projectiles: Projectile[])` — 기술의 세계 위치는 `toWorld(p.d, p.x, p.ox, p.oy, p.bearing)`.
- 이벤트의 `d`·`x`(explode, projEnd)는 해당 기술의 `bearing`으로 세계 좌표로 바꾼다.

**요구:**
- 마당에서 어느 방향을 봐도 그 방향의 들판 몬스터 무리가 보이고, 쏘면 바로 그 몬스터들이 맞는다(판의 seed와 `MonsterView`의 seed가 같아야 한다).
- 표시 한도: 상세 배우는 초점에서 가까운 순으로 최대 150, 그 밖 400m까지는 값싼 단순 표식(인스턴스 메시). 프레임 시간이 유한하게 유지된다.
- 중간보스는 크고 위협적으로, 보물상자는 상자로 보인다(`miniboss`, `chest` 도형 배우 추가).
- 장면: `actors`(기존 + miniboss·chest), `fx`(북), `fx-e`(동쪽으로 발사), `field`(마당에서 zoom 0.4로 무리가 보이는 장면).

- [ ] **Step 1:** 구현.
- [ ] **Step 2:** 장면을 찍어 PNG 확인: 발사 방향이 달라도 기술·몬스터·폭발 위치가 일치; 들판에 무리가 보임; 중간보스·상자 구별됨.
- [ ] **Step 3:** `npm test`·`npm run build` PASS.
- [ ] **Step 4:** 커밋 `feat: actors and effects in the 360 world`.

### Task 12·13·14·16 수정 사항 (각 태스크 본문에 우선)

- **Task 12 이동:** `W`/`A`/`S`/`D`(카메라 기준)로 마당 안을 걷는다. 속도는 `balance.json`의 `camera.walkSpeed`(시작값 5m/s). 위치는 매 프레임 `clampToYard`로 제한한다. 차지 중에는 걷지 못한다. 위치는 저장하지 않고 시작 위치는 북쪽 문 앞이다. `Launch.ox`·`oy`는 용사 위치. 자동 발사는 현재 위치·현재 방위로 쏜다. 디버그: `debugPos(wx, wy)`.
- **Task 12 조준:** 마우스 좌우 이동으로 방위를 돌린다. 캔버스를 처음 클릭하면 포인터 잠금을 걸어 끝없이 돌 수 있게 하고(Esc로 해제, 해제 중에는 화면 좌우 가장자리 쪽에 마우스를 두면 그쪽으로 돈다), 좌우 방향키(또는 `Q`/`E`)로도 돈다. 감도는 `balance.json`의 `camera.turnSpeed`. 차지 중에는 차지 비율이 `zoom01`로 들어가 확대되고, 확대 중에는 회전 감도가 시야각에 비례해 줄어든다. `Launch.bearing = resolveBearing(...)`. 디버그: `debugBearing(b)`, `debugFire(bearing, ratio)`.
- **Task 12 판 시작:** `corridorMonsters(progress.runs + 1, ox, oy, bearing, data, progress)`로 `RunSim`을 만든다. `MonsterView.setField(progress.runs + 1, landmarksDone)`도 같은 seed. 판이 끝나면 seed가 바뀌어 들판이 새로 배치된다. 카메라 `follow(wx, wy, bearing, dt)`.
- **Task 12 HUD:** 상단에 방위 띠(현재 방위 중심 ±60° 표시, 북·동·남·서 글자, 마왕성 아이콘, 남은 이벤트 대상 아이콘 — 닿을 수 있는 거리면 밝게, 습격 방향 표시). 그 아래 거리 바는 "지금 방향"의 0~10,000m: 구간 경계(결계) 눈금, 역대 최고, 성역 반경, 기술 위치 마커; 정북 ±1° 안이면 끝에 마왕성 아이콘, 아니면 `세상의 끝`. 이벤트 대상을 처음 잡으면 `toast`와 큰 골드 연출.
- **Task 13:** 변경 없음.
- **Task 14 습격:** 경고와 함께 방위 띠에 오는 방향을 표시하고 화면 가장자리에 방향 화살표를 띄운다. 플레이어가 직접 돌아서 막는다. `shot` 시나리오는 `debugBearing(raid.bearing)`을 쓴다.
- **Task 14 엔딩:** 변경 없음(정북의 성).
- **Task 16:** `full` 시나리오의 발사 방위는 정북, 5판에 1번은 닿는 이벤트 대상 방위.

### Task 22: 합동기 (Task 14 다음, Task 15 전)

기획자 결정: 네 직업을 모두 해금한 뒤 쓰는 합동기. 전대물 합동 필살기의 연출을 패러디한다 — 전원이 포즈를 잡고, 색 연기가 터지고, 각 영웅의 기술이 색깔별로 합쳐져 날아간다. 대포 조립은 없다. 연출 문법만 따르고 특정 작품의 이름·구호·음악·디자인은 가져오지 않는다.

**Files:** Modify `src/data/nodes.json`, `balance.json`, `src/sim/types.ts`, `stats.ts`, `projectiles.ts`, `run.ts`, `progress.ts`, `src/save/save.ts`, `src/render/*`(연출), `src/game.ts`, `src/ui/hud.ts`, `tools/shot.ts` · Test `tests/sim/union.test.ts`

**규칙:**
- 스킬노드 `union_unlock`(branch `combo`, 트리 바깥쪽, `requires`는 세 해금 노드와 이어진 노드 — 실제 사용 조건은 네 직업이 모두 `active`일 것) 1개와 강화 노드 2개(위력, 게이지 충전 속도)를 추가한다. stat: `union.unlocked`(set 1), `union.power`(mul), `union.chargeRate`(mul).
- 합동 게이지: 처치 골드가 아니라 처치 수로 찬다. `Progress.unionGauge`(0~1), 처치 1마리당 `balance.union.gaugePerKill × union.chargeRate`. 저장한다.
- 게이지가 가득 차고 네 직업이 모두 `active`일 때 마당에서 `R`(또는 마우스 오른쪽 버튼)을 누르면 다음 발사가 합동기가 된다. 차지·조준은 평소와 같다.
- 합동기 판: 개별 기술 대신 합쳐진 기술 하나(`cls: 'union'`)가 나간다. 힘 = (검기·화살·파이어볼 힘의 합) × `balance.union.powerMult` × `union.power`, 반폭 `balance.union.halfWidth`, 힘 소모 계수 `balance.union.cost`(1 미만), 소멸 지점에서 반경 `balance.union.blastRadius`의 폭발. 성역 효과는 그대로 받는다. 사용하면 게이지 0.
- 습격 중에도 쓸 수 있다.
- 연출: 넷이 나란히 서서 각자 포즈 → 뒤에서 직업 색 연기가 터짐(검사 빨강, 궁수 초록, 마법사 보라, 성직자 금색 — 기존 캐릭터 색을 따른다) → 네 기술이 각자의 색 빛줄기로 나가 앞에서 하나로 꼬이며 합쳐져 날아간다. 날아가는 동안에도 네 색이 나선으로 감긴 모습이 유지되고, 소멸 지점에서 네 색이 섞인 큰 폭발. 포즈 연출은 처음 한 번만 길게(약 2.5초), 이후는 짧게(1초 이내). 카메라는 합쳐진 기술을 따라간다.
- HUD: 직업 슬롯 옆에 합동 게이지. 가득 차면 맥동하며 `R` 안내.

- [ ] **Step 1:** 실패하는 테스트 `union.test.ts`: 게이지가 처치 수에 비례해 차고 1에서 멈춤; 세 직업만 `active`면 발동 불가; 발동 시 발사체가 `union` 하나뿐이고 힘이 식과 일치; 사용 후 게이지 0; 폭발 이벤트 1회; 저장·불러오기에서 게이지가 0~1로 정리됨.
- [ ] **Step 2:** 규칙 구현 → PASS.
- [ ] **Step 3:** 연출·HUD 구현, `shot` 시나리오 `union`(포즈와 색 연기, 네 색이 합쳐지는 순간, 날아가는 모습 3장)으로 확인.
- [ ] **Step 4:** `npm test`·`npm run build` PASS, 커밋 `feat: union finisher`.


### Task 12 추가: 터치 조작 (기획자 결정, 작업 12에 포함)

- 입력은 `src/input.ts` 한 곳으로 모은다. 게임 루프는 `InputState { moveX, moveY, turn, charging, fire, union, openTree }`만 읽고, 키보드·마우스와 터치가 같은 상태를 채운다.
- 터치: 화면 왼쪽 절반을 누르면 그 자리에 가상 스틱이 생겨 마당 이동, 오른쪽 절반 드래그로 조준 방향 회전, 오른쪽 아래 발사 버튼을 누르고 있으면 차지·떼면 발사(차지 중에도 다른 손가락으로 조준 가능). 스킬트리 버튼은 화면 버튼으로도 둔다.
- 터치 기기에서는 포인터 잠금을 쓰지 않는다. 터치 입력이 처음 들어오면 터치 UI를 보이고, 마우스·키보드 입력이 들어오면 숨긴다.
- 페이지 스크롤·확대·길게 눌러 선택·당겨서 새로고침이 일어나지 않게 한다(`touch-action: none`, viewport meta, `user-select: none`).
- HUD는 좁은 세로 화면에서도 겹치지 않게 하고, 누르는 대상은 44px 이상으로 한다. 가로 화면 권장 안내를 세로 화면에서 한 줄 보여 준다.
- 확인: `shot` 도구에 모바일 뷰포트(예: 844×390, 터치 에뮬레이션) 옵션을 추가해 터치 UI가 보이는 스크린샷을 찍고, 터치 이벤트를 흉내 내 이동·조준·차지·발사가 되는지 자동 시나리오로 확인한다.
