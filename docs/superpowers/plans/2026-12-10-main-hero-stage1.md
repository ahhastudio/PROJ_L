# 주인공 선택 (단계 ①) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 플레이어가 고른 주인공 한 명의 기술만 판에 나가고, 성직자도 빛의 물결로 공격하는 주인공이 될 수 있게 한다.

**Architecture:** 주인공은 `Progress.main`에 저장하고 `computeStats`가 쓸 수 있는 주인공으로 정리해 `PartyStats.main`으로 내놓는다. `RunSim`은 그 값만 보고 기술 하나를 쏜다. 입력(숫자키·초상화 두 번 누르기)은 순수 판별기를 거쳐 `Game.setMain`으로 간다.

**Tech Stack:** TypeScript(strict), Three.js, Vite, Vitest, Playwright(스크린샷)

**Spec:** `docs/superpowers/specs/2026-12-10-main-hero-companions-design.md` (4.1~4.3). 단계 ②(동료 자동 공격·수익·습격 발사)와 ③(쿨타임·골라 쓰는 합동기)은 별도 계획이다.

## Global Constraints

- `src/sim/**`, `src/data/**`는 three·DOM·`window`·`Date`·`performance`·`Math.random`을 쓰지 않고 `render`·`ui`·`save`를 import하지 않는다. 명시된 class·interface만 쓴다(Godot 이식 대상).
- 규칙 숫자는 `src/data/*.json`에 둔다. 화면 글자는 한국어.
- 화면 확인은 `npx tsx tools/shot.ts <시나리오>`의 PNG로만 한다(창·dev 서버 띄우지 않기). `SHOT_DIR`은 세션 임시 폴더.
- 커밋 메시지 끝: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- 단계 ①의 임시 상태: 합동기(게이지·R)는 지금 그대로 동작한다. 습격은 지금처럼 파티가 함께 쏜다(동료 자동 발사가 생기는 ②에서 바꾼다).
- 조합 노드 6개는 건드리지 않는다. 성역은 지금 그대로 판마다 펼쳐진다.

## Review Focus

1. 저장된 주인공이 잘못된 값이거나 해금되지 않은 직업일 때 → 검사로 시작한다. (Task 1)
2. 예전 저장에서 검사(주인공)가 집 정리 중일 때 → 정리가 끝날 때까지 활동 중인 첫 직업이 쏘고, 판이 반드시 시작·종료된다. (Task 1)
3. 차지 중·판 중에 숫자키를 두 번 눌렀을 때 → 주인공이 바뀌지 않고 차지도 끊기지 않는다. (Task 4)
4. 키를 누르고 있어 반복 입력(`repeat`)이 올 때 → 두 번 누르기로 세지 않는다. (Task 4)
5. 습격에 졌을 때 → 주인공은 정리에 불려가지 않는다. (Task 1)

## File Structure

| 파일 | 맡는 일 |
|---|---|
| `src/sim/{types,stats,progress,run,raid,projectiles}.ts` | 주인공 결정, 한 명 발사, 빛의 물결 규칙 |
| `src/data/{classes,nodes}.json` | 성직자 공격 기본값, 물결 노드 5개 |
| `src/save/save.ts` | `main` 읽기·정리 |
| `src/game-flow.ts` | `DoubleTap` 판별기, 바꿀 수 있는 때 판정 |
| `src/input.ts`, `src/ui/hud.ts` | 숫자키·초상화 누르기 |
| `src/render/{actors,skill-visuals,effects,spectacle-view}.ts` | 선두 자리, 주인공만 자세·컷인, 물결 모양 |
| `src/game.ts`, `src/game-view.ts` | 잇기 |

---

### Task 1: 주인공 규칙과 저장

**Files:** Modify `src/sim/types.ts`, `src/sim/stats.ts`, `src/sim/progress.ts`, `src/save/save.ts`, `src/main.ts`(확인용 stats) · Test `tests/sim/main-hero.test.ts`(새로), 기존 테스트의 `mkStats`·`newProgress` 기댓값

**Interfaces:**
- Produces: `Progress.main: ClassId`(새 게임 `'sword'`), `PartyStats.main: ClassId`, `canBeMain(p: Progress, cls: ClassId, data: GameData): boolean`과 `setMain(p, cls, data): boolean`(`src/sim/progress.ts`; `computeStats`를 쓰면 순환 import가 되지 않는지 확인)

- [ ] **Step 1:** 실패하는 테스트 `main-hero.test.ts`. `P(levels, over)`는 `newProgress()`에 덮어쓴 진행 상태, `ALL = { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 }`.

```ts
expect(computeStats(P({}), D).main).toBe('sword');
expect(computeStats(P(ALL, { main: 'priest' }), D).main).toBe('priest');
expect(computeStats(P({}, { main: 'mage' }), D).main).toBe('sword');            // 해금 전
// 예전 저장: 주인공이 정리 중이면 활동 중인 첫 직업
expect(computeStats(P(ALL, { main: 'sword', cleanup: { classes: ['sword'], remaining: 30 } }), D).main).toBe('archer');
// setMain: 성공 true와 반영, 실패 false와 그대로
expect(setMain(p, 'mage', D)).toBe(true);   // p = P(ALL)
expect(setMain(P({}), 'mage', D)).toBe(false);
expect(setMain(P(ALL, { cleanup: { classes: ['mage'], remaining: 30 } }), 'mage', D)).toBe(false);
// 습격 실패: 주인공은 뽑히지 않는다(씨앗 1..50, 넷 해금이면 늘 2명)
for (let s = 1; s <= 50; s++) {
  const q = P(ALL, { main: 'mage' });
  const picked = applyRaidResult(q, false, 0, CLASS_ORDER, D, new Rng(s));
  expect(picked).toHaveLength(2);
  expect(picked).not.toContain('mage');
}
// 저장: 왕복, 이상한 값·없음은 검사
for (const bad of ['wizard', 3, null, undefined]) expect(load({ main: bad }).main).toBe('sword');
expect(load({ main: 'archer', levels: { archer_unlock: 1 } }).main).toBe('archer');
```

- [ ] **Step 2:** `npx vitest run tests/sim/main-hero.test.ts` → FAIL.
- [ ] **Step 3:** 구현. `computeStats`의 main: `progress.main`이 `active`에 있으면 그것, 해금되지 않았으면 `'sword'`, 그것도 `active`에 없으면 `active[0]`. `active`가 비는 저장(넷 다 정리 중)이면 `'sword'`. `applyRaidResult`의 뽑는 무리에서 `p.main`을 뺀다(인원 수 규칙은 그대로).
- [ ] **Step 4:** `npx tsc --noEmit && npx vitest run` → 모두 PASS.
- [ ] **Step 5:** 커밋 `feat: main hero rules and save`.

### Task 2: 주인공만 쏘는 판과 빛의 물결 규칙

**Files:** Modify `src/sim/{types,stats,projectiles,run,raid}.ts`, `src/data/classes.json`, `src/data/nodes.json`, `src/ui/tree.ts`(능력치 이름표) · Test `tests/sim/priest-wave.test.ts`(새로), `tests/sim/run.test.ts`, `tests/sim/raid.test.ts`, `tests/sim/union.test.ts`

**Interfaces:**
- Consumes: `PartyStats.main`
- Produces: `ShotClass`에 `'priest'` 추가. `ClassesData.priest`·`PartyStats.priest`에 `power, halfWidth, undeadMult, keep` 추가. 능력치 경로 `priest.power`, `priest.halfWidth`, `priest.undeadMult`, `priest.keep`(상한 `SAVE_CAP`).

- [ ] **Step 1:** 데이터. `classes.json`의 `priest`에 `"power": 120, "halfWidth": 3.5, "undeadMult": 1.5, "keep": 0` 추가. 노드 5개 추가(branch `priest`, maxLevel 5, 물결 힘만 10):

| id | 이름 | 효과 | pos | requires | baseCost / growth |
|---|---|---|---|---|---|
| `priest_wave` | 아침 햇살 | `priest.power` add 60 | [-2,1] | `priest_unlock` | 25000 / 1.45 |
| `priest_wide` | 커튼 활짝 | `priest.halfWidth` add 0.4 | [-2,-1] | `priest_unlock` | 40000 / 1.8 |
| `priest_smite` | 눈부신 설교 | `priest.undeadMult` add 0.3 | [-4,-1] | `priest_dps` | 60000 / 1.8 |
| `priest_calm` | 느긋한 기도 | `priest.keep` add 0.06 | [-4,1] | `priest_save` | 80000 / 1.8 |
| `priest_wave2` | 한낮의 햇살 | `priest.power` mul 1.25 | [-6,0] | `priest_reach2` | 300000 / 1.5 |

- [ ] **Step 2:** 실패하는 테스트. `run.test.ts`의 "차례로 발사" 두 개는 아래로 바꾼다:

```ts
for (const main of CLASS_ORDER) {
  const { events, launchTimes, sim } = play(withActive([...CLASS_ORDER], { main }), [mk(5000, 1)]);
  expect(launchTimes.map((l) => l.cls)).toEqual([main]);
  expect(sim.finished).toBe(true);
  expect(count(events, 'sanctuary')).toBe(1);     // 성역은 주인공과 상관없이 펼쳐진다
}
```

`union.test.ts`의 보통 판은 `[stats.main]` 하나로 기댓값을 고친다. `raid.test.ts`에 추가: 넷 활동·주인공 검사면 발사 `['sword','archer','mage']`, 주인공 성직자면 `['sword','archer','mage','priest']`.

`priest-wave.test.ts`(힘 100, 반폭 3, undeadMult 2, keep 0.5, 성역 reach 0):

```ts
// 산 것: 체력 40 → 힘 100 - 40×0.5 = 80
expect(after(mk(50, 40)).power).toBeCloseTo(80);
// 언데드: 피해 2배, 체력 40은 힘 20어치 → 100 - 20×0.5 = 90
expect(after(mk(50, 40, { undead: true })).power).toBeCloseTo(90);
// 폭: |x| ≤ 반폭 + 몬스터 반지름(0.5)
expect(after(mk(50, 40, { x: 3.4 })).hits).toBe(1);
expect(after(mk(50, 40, { x: 3.6 })).hits).toBe(0);
// 처치 귀속
expect(kill.by).toBe('priest');
```

- [ ] **Step 3:** `npx vitest run tests/sim` → 새 단언 FAIL.
- [ ] **Step 4:** 구현. `RunSim.flying = union ? ['union'] : [stats.main]`. 습격은 `active`에서 성직자는 주인공일 때만 넣는다. `stepShot`의 `classFactor`는 성직자면 `1 - keep`, 피해 배율 `mult`에 성직자이고 언데드면 `undeadMult`를 곱한다(불탄 배율과 곱).
- [ ] **Step 5:** `npx tsc --noEmit && npx vitest run tests/sim` → PASS(화면 쪽 `Record<ShotClass, …>` 타입 오류는 Task 3에서 풀리므로, 이 커밋에서는 `MAKERS.priest`·`spare.priest`에 검기 모양을 임시로 넣어 통과시킨다).
- [ ] **Step 6:** 커밋 `feat: runs fire the main hero only, priest light wave`.

### Task 3: 선두 자리와 빛의 물결 모양

**Files:** Modify `src/render/{actors,skill-visuals,effects,spectacle-view}.ts`, `src/game.ts`, `src/main.ts`, `tools/shot-game.ts`

**Interfaces:**
- Consumes: `PartyStats.main`
- Produces: `Party.setMain(cls: ClassId): void`, `Party.main: ClassId`(읽기), `Effects.setPriestHalfWidth(m: number): void`, `Game.debugMain(cls: ClassId): boolean`, `DebugState.main: ClassId`

- [ ] **Step 1:** `Party`: 주인공은 선두 자리(`this.x, this.y`), 나머지는 `CLASS_ORDER` 순서로 지금의 `FORMATION` 세 자리를 차례로 채운다(주인공이 검사면 지금과 같은 배치). `setCharge`는 주인공만 차지 자세·빛을 잡고, 합동기 포즈에서는 전원이 잡는다(`setCharge(ratio: number, all = false)`). `volley`도 주인공만. 선두를 검사로 가정한 곳(`leaderColor`, `updateGuide`의 색)을 `party.main`으로 바꾼다.
- [ ] **Step 2:** 컷인 조각은 주인공 한 명만(`SpectacleView.launch`).
- [ ] **Step 3:** 물결 모양 `makeLight`: 검기 초승달을 바탕으로 금색(심 `0xfff6c8`, 바깥 빛 `0xffc531`), 앞뒤로 겹친 고리 두 장. 폭은 `priest.halfWidth`를 따른다. 꼬리 알갱이는 금색, 소품을 부수는 폭도 같은 값.
- [ ] **Step 4:** `refreshParty`가 `party.setMain(stats.main)`을 부르게 하고 `debugMain`을 더한다.
- [ ] **Step 5:** 시나리오 `game-main`: 전부 해금(골드·노드·습격 완료 상태로), 네 직업 각각 `debugMain` → 마당 한 장(`game-main-<cls>-yard`) → 발사 → 추적 한 장(`game-main-<cls>-run`). 단언: `state.main === cls`, 판이 결과까지 간다.
- [ ] **Step 6:** `npx tsc --noEmit && npx vitest run && npx tsx tools/shot.ts game-main` → 통과, PNG 8장을 열어 선두가 주인공이고 물결이 금색으로 보이는지 확인.
- [ ] **Step 7:** 커밋 `feat: main hero leads the party, light wave visual`.

### Task 4: 두 번 눌러 주인공 바꾸기

**Files:** Modify `src/game-flow.ts`, `src/input.ts`, `src/ui/hud.ts`, `src/ui/hud.css`, `src/game-view.ts`, `src/game.ts`, `tools/shot-game.ts` · Test `tests/game/double-tap.test.ts`(새로), `tests/ui/input.test.ts`, `tests/game/game-view.test.ts`

**Interfaces:**
- Consumes: `setMain`(Task 1), `Party.setMain`(Task 3)
- Produces: `class DoubleTap { constructor(windowSeconds: number); press(slot: number, now: number): 'single' | 'double' }`, `mainSwitchAllowed(mode: GameMode, charging: boolean, raidFighting: boolean): boolean`, `InputState.slots: number[]`(이번 프레임에 눌린 칸 0..3, 순서대로), `Input.tapSlot(slot: number): void`(초상화용), `HudView.main: ClassId`, `new Hud(root, opts)`의 `opts.onSlot?: (slot: number) => void`, `balance.input.doubleTapSeconds = 0.35`

- [ ] **Step 1:** 실패하는 테스트:

```ts
const t = new DoubleTap(0.35);
expect(t.press(1, 0)).toBe('single');
expect(t.press(1, 0.3)).toBe('double');
expect(t.press(1, 0.4)).toBe('single');     // 두 번으로 센 뒤에는 처음부터
expect(t.press(2, 0.5)).toBe('single');     // 다른 칸
expect(t.press(2, 0.9)).toBe('single');     // 늦음
expect(mainSwitchAllowed('yard', false, false)).toBe(true);
expect(mainSwitchAllowed('yard', true, false)).toBe(false);
expect(mainSwitchAllowed('raid', false, true)).toBe(true);
expect(mainSwitchAllowed('raid', false, false)).toBe(false);
for (const m of ['run', 'result', 'tree', 'ending'] as const) expect(mainSwitchAllowed(m, false, false)).toBe(false);
```

`input.test.ts`: `Digit1`·`Digit4` → `poll().slots`가 `[0, 3]`, 다음 `poll()`은 `[]`; `repeat: true`는 세지 않는다; 멈춤(suspend) 중에는 `[]`; 차지 중에 눌러도 차지가 이어진다. `game-view.test.ts`: `HudView.main`이 `stats.main`.

- [ ] **Step 2:** `npx vitest run tests/game tests/ui` → FAIL.
- [ ] **Step 3:** 구현. `Game`은 마당·습격 프레임에서 `s.slots`를 `DoubleTap`에 넣고 `'double'`이면 `mainSwitchAllowed`와 `setMain`을 확인한 뒤 저장·`refreshParty`·토스트 `주인공: <직업 이름>`. 해금 안 됨은 `아직 고용하지 않았다`, 정리 중은 `집을 정리하는 중이다`. `'single'`은 이 단계에서 아무 일도 하지 않는다. 그 밖의 모드에서 눌린 칸은 버린다.
- [ ] **Step 4:** HUD 직업 칸: 왼쪽 위에 숫자 1~4, 주인공 칸은 굵은 금색 테두리와 `★`. 칸은 `pointer-events: auto`로 누르기를 받아 `onSlot`을 부르고(발사로 새지 않게 이벤트를 멈춘다), `Game`이 `input.tapSlot`으로 넘긴다.
- [ ] **Step 5:** `game-main` 시나리오 끝에 추가: 키보드 `3` 두 번 → `main === 'mage'`; 새로 고친 뒤에도 `mage`; `--mobile`에서는 초상화 두 번 탭 → `priest`.
- [ ] **Step 6:** `npx tsc --noEmit && npx vitest run && npm run build`, `npx tsx tools/shot.ts game-main`, 같은 것 `--mobile`, 회귀 `game-union`·`game-raid-win`·`game-frame-party`·`game-run` → 모두 통과. `game-frame-party`처럼 전원 발사를 전제한 단언은 주인공 한 명 기준으로 고친다.
- [ ] **Step 7:** 커밋 `feat: switch main hero with double press`.
