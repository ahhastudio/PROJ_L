// 게임 시나리오(tools/shot.ts가 game-* 이름으로 부른다). 실제 게임을 ?debug=1&shot=1로 열고
// window.__game 디버그 훅과 실제 입력(키보드·마우스·CDP 터치)으로 움직이며 상태를 단언하고 PNG를 남긴다.
// 느린 headless 렌더링(한 자릿수 fps)에 맞춰 시계 대신 게임 상태를 기다린다.
import { GAME_DATA } from '../src/sim/data';
import type { Page } from 'playwright';
import type { DebugState } from '../src/game';

export interface ScenarioCtx {
  page: Page;
  errors: string[];
  device: 'mobile' | 'portrait' | null;
  /** 저장할 PNG 경로(이름 → 파일) */
  file: (shot: string) => string;
}
type Scenario = (ctx: ScenarioCtx) => Promise<void>;

const DEG = Math.PI / 180;
const WAIT_MS = 180_000;
// 상태를 너무 자주 물으면 느린 소프트웨어 렌더링에서 프레임이 굶는다
const POLL_MS = 2500;
/** 새 게임(seed 1) 시작 자리 (0, 11.5)에서 고블린 무리(128~190m)가 걸리는 방위. */
const PACK_BEARING = 324 * DEG;
/** 영웅이 서는 북문 앞에서 본 볼거리의 방위 */
const wonderBearing = (id: string): number => { const { x, y } = GAME_DATA.wonders.find(w => w.id === id)!; return Math.atan2(x, y - 11.5); };
const SAVE_KEY = 'lazyhero.save.v1';

class ScenarioFailed extends Error {}

const state = (page: Page): Promise<DebugState> => page.evaluate(() => window.__game!.debugState());

/** 0..2π 방위 차이의 절댓값(라디안). */
function angleGap(a: number, b: number): number {
  const d = Math.abs(((a - b) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
  return d;
}

function check(ctx: ScenarioCtx, cond: boolean, what: string): void {
  if (cond) console.log(`  ok  ${what}`);
  else { console.log(`  FAIL ${what}`); ctx.errors.push(`단언 실패: ${what}`); }
}

async function waitState(ctx: ScenarioCtx, what: string, pred: (s: DebugState) => boolean, timeout = WAIT_MS): Promise<DebugState> {
  const t0 = Date.now();
  const end = t0 + timeout;
  for (;;) {
    const s = await state(ctx.page);
    if (pred(s)) return s;
    if (ctx.errors.length > 0) throw new ScenarioFailed(`${what}: ${ctx.errors.join('; ')}`);
    if (Date.now() > end) {
      ctx.errors.push(`시간 초과(${((Date.now() - t0) / 1000).toFixed(0)}초): ${what} (마지막 상태 ${JSON.stringify(s)})`);
      throw new ScenarioFailed(what);
    }
    await ctx.page.waitForTimeout(POLL_MS);
  }
}

/** 프레임이 n개 더 돌 때까지. */
async function frames(ctx: ScenarioCtx, n: number): Promise<DebugState> {
  const f0 = (await state(ctx.page)).frames;
  return waitState(ctx, `프레임 ${n}개`, (s) => s.frames >= f0 + n);
}

/** 루프를 멈춘 채 찍고 다시 푼다(멈춘 동안 게임 시간은 흐르지 않는다). */
async function snap(ctx: ScenarioCtx, shot: string): Promise<void> {
  const path = ctx.file(shot);
  await ctx.page.evaluate('window.__shotFreeze = true');
  await ctx.page.waitForTimeout(400);
  await ctx.page.screenshot({ path, timeout: 120_000 });
  await ctx.page.evaluate('window.__shotFreeze = false');
  console.log(path);
}

/** 메인 스레드를 ms 동안 막는다(탭을 숨겼다 돌아온 것 같은 긴 프레임 간격). */
async function stall(ctx: ScenarioCtx, ms: number): Promise<void> {
  await ctx.page.evaluate((t) => { const s = performance.now(); while (performance.now() - s < t) { /* 막기 */ } }, ms);
}

async function setHidden(ctx: ScenarioCtx, hidden: boolean): Promise<void> {
  // 문자열로 넘긴다(tsx가 객체 속성 함수에 붙이는 __name 도우미가 페이지 안에는 없다)
  const v = hidden ? "'hidden'" : "'visible'";
  await ctx.page.evaluate(`(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get() { return ${v}; } });
    Object.defineProperty(document, 'hidden', { configurable: true, get() { return ${hidden}; } });
    document.dispatchEvent(new Event('visibilitychange'));
  })()`);
}

const hudText = (ctx: ScenarioCtx, sel: string): Promise<string> =>
  ctx.page.evaluate((q) => document.querySelector(q)?.textContent ?? '', sel);
const visible = (ctx: ScenarioCtx, sel: string): Promise<boolean> =>
  ctx.page.evaluate((q) => {
    const e = document.querySelector(q) as HTMLElement | null;
    // 화면에 고정된 모달은 보여도 offsetParent가 없다.
    return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  }, sel);

/** 판이 끝나 결과 패널이 뜰 때까지. */
/**
 * 포인터 잠금을 거절하게 한다: headless chromium은 잠금 중 합성 마우스 이동의 buttons를 0으로 보내 누르고 있는 버튼을
 * 뗀 것처럼 만든다. 실제 브라우저도 잠금을 거절할 수 있고, 게임은 잠금 없이도 조작되어야 하므로 그 경로로 확인한다.
 */
async function refusePointerLock(ctx: ScenarioCtx): Promise<void> {
  await ctx.page.evaluate(() => {
    Element.prototype.requestPointerLock = () => Promise.reject(new Error('잠금 거절(시나리오)'));
  });
}

/** 판이 끝날 때까지. 판 기록(처치·골드·거리)은 끝나기 직전 값을 채워 돌려준다. */
async function untilResult(ctx: ScenarioCtx): Promise<DebugState> {
  let last = await state(ctx.page);
  const t0 = Date.now();
  for (;;) {
    const s = await state(ctx.page);
    if (s.mode !== 'run') return { ...s, kills: last.kills, runGold: last.runGold, lead: last.lead, brokenProps: last.brokenProps };
    if (Date.now() - t0 > WAIT_MS) throw new Error(`시간 초과: 판이 끝나지 않는다 ${JSON.stringify(s).slice(0, 900)}`);
    last = s;
    await ctx.page.waitForTimeout(60);
  }
}

/** 판·습격이 끝나면 패널도 스킬트리도 없이 곧바로 마당이다. */
async function closeResultToYard(ctx: ScenarioCtx, _key = ''): Promise<DebugState> {
  // 새 기록 창이 떠 있으면 눌러서 닫는다(창은 열리고 0.6초 뒤부터 닫힌다)
  const s0 = await waitState(ctx, '판 끝', (s) => s.mode !== 'run');
  if (s0.resultOpen) { await ctx.page.waitForTimeout(700); await ctx.page.keyboard.press('Space'); }
  return waitState(ctx, '마당', (s) => s.mode === 'yard' && !s.suspended && !s.treeOpen && !s.resultOpen);
}

// ---------------------------------------------------------------------------

const gameYard: Scenario = async (ctx) => {
  const s = await frames(ctx, 3);
  check(ctx, s.mode === 'yard', '새 게임은 마당에서 시작');
  check(ctx, s.runs === 0 && s.gold === 0, '저장 없음 → 새 진행(판 0, 골드 0)');
  check(ctx, s.x === 0 && Math.abs(s.y - 11.5) < 1e-6 && s.aim === 0, '북쪽 문 앞 (0, 11.5)에서 정북을 본다');
  check(ctx, !(await visible(ctx, '.hint')) && await visible(ctx, '.hud-tree:not(.hud-codexbtn)') === !ctx.device, '조작 설명은 없고 스킬 아이콘이 있다');
  check(ctx, await visible(ctx, '.hud-map') && !(await visible(ctx, '.hud-charge')) && !(await visible(ctx, '.hud-top')), '미니맵이 보이고 차지 게이지·거리 바는 없다');
  await snap(ctx, 'game-yard');
};

/** 새 게임의 정면(집 앞은 비고 바깥쪽에 드문드문)과 왼쪽. */
const gameYardHorde: Scenario = async (ctx) => {
  const s = await frames(ctx, 3);
  check(ctx, s.yardGuests > 60, `시작부터 마당 바깥쪽에 손님이 있다(${s.yardGuests}마리)`);
  await snap(ctx, 'game-yard-horde');
  await ctx.page.evaluate(() => window.__game!.debugAutoFire(false));
  await ctx.page.keyboard.down('ArrowLeft');
  await ctx.page.waitForTimeout(500);
  await ctx.page.keyboard.up('ArrowLeft');
  await frames(ctx, 3);
  await snap(ctx, 'game-yard-horde-left');
};

const gameMap: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  const fogOf = () => page.evaluate((k) => (JSON.parse(localStorage.getItem(k) ?? '{}') as { fog?: string }).fog ?? '', SAVE_KEY);
  // 북동쪽과 서쪽으로 한 번씩 쏴서 길을 밝힌다
  // 처음 200m는 이미 밝혀져 있으니 그보다 멀리 가도록 끝까지 모아 쏜다
  for (const b of [0.6, -1.4]) {
    await page.evaluate((x) => window.__game!.debugFire(x, 1), b);
    await untilResult(ctx);
    await closeResultToYard(ctx);
    await frames(ctx, 2);
  }
  const fog = await fogOf();
  check(ctx, fog.length > 0, `쏜 길이 지도에 저장된다 (${fog.length}자)`);
  await snap(ctx, 'game-map-mini');
  // 키 한 번, 오른쪽 종 한 번: 가까이 확대해 밝힌 길이 크게 보인다(전체 지도는 열리지 않는다)
  await page.keyboard.press('Equal');
  await page.click('.hud-chime.plus');
  await frames(ctx, 3);
  check(ctx, !(await visible(ctx, '.world-map')), '확대 단추는 전체 지도를 열지 않는다');
  await snap(ctx, 'game-map-mini-zoom');
  await page.keyboard.press('KeyM');
  await frames(ctx, 3);
  check(ctx, await visible(ctx, '.world-map'), 'M을 누르면 전체 지도가 뜬다');
  await snap(ctx, 'game-map');
  await page.keyboard.press('Escape');
  await frames(ctx, 2);
  check(ctx, !(await visible(ctx, '.world-map')), 'Esc로 닫힌다');
  // 5,000m 안쪽을 모두 밝힌 지도: 땅마다의 그림과 표식
  await page.evaluate((k) => { localStorage.setItem(k, JSON.stringify({ version: 1, levels: { sword_root: 10, sword_edge: 10, common_gold: 10 }, runs: 3, bestDistance: 5000, regionsCleared: ['north-meadow', 'north-forest'], fog: '/'.repeat(3000) + 'A'.repeat(3000) })); }, SAVE_KEY);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await frames(ctx, 2);
  await snap(ctx, 'game-map-mini-open');
  await page.keyboard.press('KeyM');
  await frames(ctx, 3);
  await snap(ctx, 'game-map-open');
};

// 습격 알람: 첫 습격 전에는 없고, 그 뒤에는 끄고 켜고 검기로 1분씩 당겨 부른다.
const gameAlarm: Scenario = async ctx => {
  const { page } = ctx;
  const off = () => page.locator('.hud-clock').evaluate(e => e.classList.contains('off'));
  const elapsed = async () => (await state(page)).raidElapsed;
  const near = (got: number, want: number) => got >= want && got < want + 50;
  await page.evaluate(() => window.__game!.debugProgress({ bestDistance: 1000, runs: 20, raidSeen: false }));
  await frames(ctx, 2);
  await page.keyboard.press('KeyZ');
  await frames(ctx, 2);
  check(ctx, !(await visible(ctx, '.hud-alarm')) && await visible(ctx, '.hud-raid') && !(await off()), '첫 습격 전에는 알람을 만질 수 없다');
  await snap(ctx, 'game-alarm-first');
  await page.evaluate(() => window.__game!.debugProgress({ raidSeen: true, raidRest: 100, raidElapsed: 120 }));
  await frames(ctx, 2);
  check(ctx, /^1:\d\d$/.test(await page.locator('.hud-call .hud-key').innerText()), '쉬는 동안 남은 시간이 보인다');
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(500);
  await frames(ctx, 4);
  check(ctx, near(await elapsed(), 120), '쉬는 동안에는 당겨지지 않는다');
  await snap(ctx, 'game-alarm-rest');
  await page.evaluate(() => window.__game!.debugProgress({ raidRest: 0, raidElapsed: 120 }));
  await frames(ctx, 2);
  await snap(ctx, 'game-alarm-on');
  await page.keyboard.down('KeyR');
  await page.waitForTimeout(700);
  await frames(ctx, 6);
  check(ctx, near(await elapsed(), 180), `꾹 눌러도 한 번에 1분이다 (${await elapsed()})`);
  await snap(ctx, 'game-alarm-pull');
  await page.keyboard.up('KeyR');
  await page.keyboard.press('KeyZ');
  await frames(ctx, 2);
  check(ctx, await off(), 'Z로 끈다');
  await snap(ctx, 'game-alarm-off');
  await page.locator('.hud-alarm').click({ position: { x: 12, y: 12 } });
  await frames(ctx, 2);
  check(ctx, !(await off()), '종을 눌러 켠다');
  await page.keyboard.press('KeyZ');
  for (let i = 0; i < 14; i++) { await page.keyboard.press('KeyR'); await frames(ctx, 1); }
  await snap(ctx, 'game-alarm-ring');
};

// 멈춘 동안에도 RAF는 흐른다. HUD만 멈추고 전투가 흘러 버리는 회귀를 잡는다.
const gameMapPause: Scenario = async ctx => {
  const { page } = ctx;
  await page.evaluate(() => {
    const game = window.__game!;
    game.debugProgress({ bestDistance: 1000, runs: 20, raidPending: true, cooldowns: { sword: 40 } });
    game.debugFire(0, 1, -.26);
  });
  await deployRaid(ctx);
  await page.locator('.place-go').click();
  await waitState(ctx, '습격 전투', s => s.raid?.phase === 'fight');
  await page.keyboard.press('KeyM');
  const paused = await state(page);
  check(ctx, paused.suspended && await visible(ctx, '.world-map'), '지도에서 습격 일시정지');
  await page.mouse.move(75, 90);
  await page.keyboard.press('Digit2');
  await page.keyboard.press('ArrowRight');
  const later = await frames(ctx, 10);
  check(ctx, later.playTime === paused.playTime && later.steps === paused.steps && later.charge === paused.charge
    && later.gold === paused.gold && later.aim === paused.aim && JSON.stringify(later.raid) === JSON.stringify(paused.raid)
    && JSON.stringify(later.union) === JSON.stringify(paused.union), '시간, 전투, 조준과 합동기 상태가 유지된다');
  await snap(ctx, 'game-map-pause');
  await page.keyboard.press('Escape');
  const resumed = await waitState(ctx, '지도 닫고 전투 재개', s => s.steps > later.steps);
  check(ctx, !resumed.suspended && resumed.aim === paused.aim && resumed.raid!.time > later.raid!.time, '같은 방향으로 습격 재개');
};

const gamePitch: Scenario = async (ctx) => {
  const { page } = ctx;
  const label = () => ctx.page.evaluate(() => { const c = document.querySelector('.hud-crosshair')!.classList; return c.contains('aim-ground') ? '▼ 땅' : c.contains('aim-sky') ? '▲ 하늘' : '수평'; });
  const closeResult = () => closeResultToYard(ctx);
  await frames(ctx, 3);
  await page.evaluate(() => window.__game!.debugPitch(Math.PI / 2));
  const up = await frames(ctx, 6);
  check(ctx, Math.abs(up.pitch - 30 * DEG) < 1e-6, `세로 조준 위 한계 30° (${(up.pitch / DEG).toFixed(1)}°)`);
  check(ctx, (await label()) === '▲ 하늘', `띠 밖 위: 조준점 '하늘' (${await label()})`);
  await snap(ctx, 'game-pitch-up');
  await page.evaluate(() => window.__game!.debugPitch(-Math.PI / 2));
  const down = await frames(ctx, 6);
  check(ctx, Math.abs(down.pitch + 15 * DEG) < 1e-6, `세로 조준 아래 한계 -15° (${(down.pitch / DEG).toFixed(1)}°)`);
  check(ctx, (await label()) === '▼ 땅', `띠 밖 아래: 조준점 '땅' (${await label()})`);
  await snap(ctx, 'game-pitch-down');
  await page.evaluate((p) => window.__game!.debugPitch(p), 6 * DEG);
  await frames(ctx, 4);
  check(ctx, (await label()) === '수평', `띠 안(6°): 조준점 '수평' (${await label()})`);
  await snap(ctx, 'game-pitch-level');

  // 띠 밖 위(14°): 실제 높낮이로 날아가 천장(40m)에서 끝난다. 날아가는 모습(기울기)을 찍는다
  await page.evaluate((p) => window.__game!.debugFire(0, 1, p), 14 * DEG);
  await waitState(ctx, '위로 쏜 기술이 오른다', (s) => s.mode !== 'run' || (s.lead ?? 0) > 40);
  await snap(ctx, 'game-pitch-sky-shot');
  const sky = await untilResult(ctx);
  const skyD = (40 - 1.2) / Math.tan(14 * DEG);
  check(ctx, Math.abs((sky.lead ?? 0) - skyD) < 0.5, `14° 위: 하늘로 날아가 끝 (${sky.lead?.toFixed(1)}m, 예상 ${skyD.toFixed(1)}m)`);
  await closeResult();

  // 띠 밖 아래(-12°): 땅에 박혀 끝난다
  await page.evaluate((p) => window.__game!.debugFire(0, 1, p), -12 * DEG);
  const gr = await untilResult(ctx);
  const grD = 1.2 / Math.tan(12 * DEG);
  check(ctx, Math.abs((gr.lead ?? 0) - grD) < 0.3, `-12° 아래: 땅에 닿아 끝 (${gr.lead?.toFixed(2)}m, 예상 ${grD.toFixed(2)}m)`);
  check(ctx, Math.abs(gr.pitch + 12 * DEG) < 1e-6, '판이 끝나도 세로 조준이 남는다');
  await closeResult();

  // 띠 안 아래(-5°): 수평으로 나가 첫 결계(문지기)까지 간다
  await page.evaluate((p) => window.__game!.debugFire(0, 1, p), -5 * DEG);
  const lv = await untilResult(ctx);
  check(ctx, (lv.lead ?? 0) > 100, `-5°는 수평 보정: 땅에 박히지 않고 ${lv.lead?.toFixed(1)}m까지`);
};

const gameBreak: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  const fired = await page.evaluate((b) => window.__game!.debugFire(b, 1), PACK_BEARING);
  check(ctx, fired, `debugFire(${(PACK_BEARING / DEG).toFixed(0)}°, 1)`);
  const a = await waitState(ctx, '소품이 부서지고 무리를 처치', (s) => s.mode === 'run' && (s.kills ?? 0) >= 1 && s.brokenProps >= 1 && !s.finished);
  check(ctx, a.brokenProps >= 1, `기술이 지나간 소품이 부서짐 (${a.brokenProps}개)`);
  await snap(ctx, 'game-break');
  const r = await untilResult(ctx);
  check(ctx, r.brokenProps >= a.brokenProps, `결과 화면까지 부서진 채 (${r.brokenProps}개)`);
  await closeResultToYard(ctx);
  const y = await frames(ctx, 3);
  check(ctx, y.brokenProps === 0, '새 들판(마당)에서는 소품이 모두 되돌아온다');
};

const gameWalk: Scenario = async (ctx) => {
  const { page } = ctx;
  const s0 = await frames(ctx, 2);
  // 실제 키보드: E를 눌러 동쪽으로 돈다
  await page.keyboard.down('KeyE');
  const turned = await waitState(ctx, 'E로 오른쪽(동쪽)으로 돌기', (s) => s.aim > 1.0 && s.aim < Math.PI);
  await page.keyboard.up('KeyE');
  check(ctx, turned.aim > s0.aim + 0.9, `E 키로 방위가 시계 방향으로 바뀜 (${(turned.aim / DEG).toFixed(1)}°)`);
  await page.evaluate((b) => window.__game!.debugBearing(b), 90 * DEG);
  const before = await frames(ctx, 2);
  // W: 카메라 기준 앞 = 동쪽
  await page.keyboard.down('KeyW');
  const walked = await waitState(ctx, 'W로 앞(동쪽)으로 걷기', (s) => s.x > before.x + 1.5);
  await page.keyboard.up('KeyW');
  check(ctx, walked.x - before.x > 1.5 && Math.abs(walked.y - before.y) < 0.5,
    `동쪽을 보고 W → x가 늘고 y는 그대로 (${before.x.toFixed(2)},${before.y.toFixed(2)}) → (${walked.x.toFixed(2)},${walked.y.toFixed(2)})`);
  // 울타리 밖으로 못 나간다: 계속 걷기
  await page.keyboard.down('KeyW');
  await frames(ctx, 12);
  await page.keyboard.up('KeyW');
  const fence = await state(page);
  check(ctx, Math.hypot(fence.x, fence.y) <= 14 - 0.7 + 1e-6, `울타리 안에 머문다 (r=${Math.hypot(fence.x, fence.y).toFixed(2)})`);
  await frames(ctx, 4);
  await snap(ctx, 'game-walk');
};

/** 집 현관: 다가서면 표시만 뜨고 E를 눌러야 집 스타일 창이 열린다. */
const gameHouseDoor: Scenario = async (ctx) => {
  const { page } = ctx;
  const prompt = page.locator('.hud-interact:not(.hud-off)'), dialog = page.locator('dialog.house-styles[open]');
  await frames(ctx, 2);
  check(ctx, await prompt.count() === 0, '떨어져 있으면 표시가 없다');
  await page.keyboard.down('KeyS');
  await waitState(ctx, 'S로 현관까지 물러나기', (s) => s.y < 6.6);
  await page.keyboard.up('KeyS');
  await frames(ctx, 4);
  check(ctx, await prompt.count() === 1 && await dialog.count() === 0, '현관 앞에서는 표시만 뜬다');
  await snap(ctx, 'game-house-door');
  await page.keyboard.press('KeyE');
  await dialog.waitFor({ timeout: WAIT_MS });
  check(ctx, true, 'E로 집 스타일 창이 열린다');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached', timeout: WAIT_MS }).catch(() => undefined);
  await frames(ctx, 4);
  check(ctx, await dialog.count() === 0, '닫은 자리에서 다시 열리지 않는다');
  await prompt.click();
  await dialog.waitFor({ timeout: WAIT_MS });
  check(ctx, true, '표시를 눌러도 열린다');
};

const gameCharge: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await refusePointerLock(ctx);
  const vp = page.viewportSize()!;
  await page.mouse.move(vp.width / 2, vp.height / 2);
  await page.mouse.down();
  const s = await waitState(ctx, '차지 절반 이상', (x) => x.charging && x.charge >= 0.5);
  check(ctx, s.mode === 'yard' && s.zoom > 0.6, `차지 중 확대 (charge ${s.charge.toFixed(2)}, zoom ${s.zoom.toFixed(2)})`);
  const fill = await page.evaluate(() => parseFloat((document.querySelector('.hud-charge-fill') as HTMLElement).style.width));
  check(ctx, fill >= 40, `차지 게이지가 찼다 (${fill}%)`);
  await frames(ctx, 3);
  await snap(ctx, 'game-charge');
  // 걷기 금지: 차지 중 W
  const p0 = await state(page);
  await page.keyboard.down('KeyW');
  await frames(ctx, 4);
  await page.keyboard.up('KeyW');
  const p1 = await state(page);
  check(ctx, Math.hypot(p1.x - p0.x, p1.y - p0.y) < 1e-6, '차지 중에는 걷지 못한다');
  await page.mouse.up();
  const run = await waitState(ctx, '떼면 발사', (x) => x.mode === 'run');
  check(ctx, run.mode === 'run' && !run.charging, '버튼을 떼자 판이 시작됨');
};

const gameRun: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  const fired = await page.evaluate((b) => window.__game!.debugFire(b, 1), PACK_BEARING);
  check(ctx, fired, `debugFire(${(PACK_BEARING / DEG).toFixed(0)}°, 1)`);
  const a = await waitState(ctx, '기술이 무리에 닿아 처치', (s) => s.mode === 'run' && (s.kills ?? 0) >= 1 && !s.finished);
  const m1 = await page.evaluate(() => parseFloat((document.querySelector('.hud-skill') as HTMLElement).style.left));
  await frames(ctx, 2);
  await snap(ctx, 'game-run');
  const b = await waitState(ctx, '기술이 더 날아감', (s) => s.mode !== 'run' || (s.lead ?? 0) > (a.lead ?? 0) + 8);
  const m2 = await page.evaluate(() => parseFloat((document.querySelector('.hud-skill') as HTMLElement).style.left));
  check(ctx, (a.kills ?? 0) >= 1, `판 중 처치 ${a.kills}, 골드 +${a.runGold?.toFixed(1)}`);
  check(ctx, b.mode !== 'run' || m2 > m1, `거리 바 기술 표식이 움직인다 (${m1}% → ${m2}%)`);
  check(ctx, (await hudText(ctx, '.hud-run')).includes('처치'), 'HUD 판 기록(처치·골드) 표시');
  check(ctx, !(await visible(ctx, '.hud-charge')), '판 중에는 차지 게이지 숨김');
  const r = await untilResult(ctx);
  check(ctx, r.runs === 1 && r.gold > 0, `결과 반영: 판 ${r.runs}, 골드 ${r.gold.toFixed(1)}, 최고 ${r.best.toFixed(0)}m`);
};

/** 금화 연출: 처치 순간 골드가 오르고 금화가 골드 표시로 날아간다. */
const gameCoins: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate((b) => { window.__game!.debugFrameDt(1 / 90); window.__game!.debugFire(b, 1); }, PACK_BEARING);
  const a = await waitState(ctx, '처치', (s) => s.mode !== 'run' || (s.kills ?? 0) >= 1);
  check(ctx, a.mode === 'run' && a.gold > 0, `판 중에 골드가 바로 오른다 (${a.gold.toFixed(1)})`);
  await frames(ctx, 4);
  await snap(ctx, 'game-coins');
  await page.evaluate(() => window.__game!.debugFrameDt(null));
  const r = await untilResult(ctx);
  check(ctx, r.mode === 'yard' && r.gold >= (r.runGold ?? 0), `끝나도 두 번 받지 않는다 (판 ${r.runGold?.toFixed(1)}, 합계 ${r.gold.toFixed(1)})`);
};

const gameGait: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ version: 1, levels: { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 } })), SAVE_KEY);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await page.evaluate(() => { window.__game!.debugAutoFire(false); window.__game!.debugFrameDt(1 / 30); });
  await frames(ctx, 10);
  await snap(ctx, 'game-gait-stand');
  for (const [key, name] of [['KeyA', 'left'], ['KeyS', 'back']]) {
    await page.keyboard.down(key);
    await frames(ctx, 12);
    await snap(ctx, `game-gait-${name}`);
    await page.keyboard.up(key);
    await frames(ctx, 20);
  }
  await page.evaluate(() => window.__game!.debugBearing(1));
  await frames(ctx, 6);
  await snap(ctx, 'game-gait-turn');
  await frames(ctx, 40);
  await snap(ctx, 'game-gait-turned');
};

const gameResult: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  // 새 게임에서 정북 만충
  await page.evaluate(() => window.__game!.debugFire(0, 1));
  const r = await untilResult(ctx);
  console.log(`  새 게임 정북 만충: 처치 ${r.kills}, 골드 ${r.runGold?.toFixed(2)}, 거리 ${r.lead?.toFixed(0)}m`);
  const best = await waitState(ctx, '새 기록 창', (s) => s.resultOpen);
  check(ctx, best.mode === 'result', `새 기록이면 창이 먼저 뜨고, 잠드는 화면은 아직 아니다 (${best.mode})`);
  await frames(ctx, 3);
  check(ctx, await page.locator('.record-total').isVisible(), '기록 창에 이번 발사의 총 골드가 보인다');
  await snap(ctx, 'game-result-best');
  const back = await closeResultToYard(ctx);
  check(ctx, back.mode === 'yard' && !back.treeOpen && !back.resultOpen, `창을 닫으면 마당으로 (${back.mode})`);
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { runs: number; bestDistance: number } | null, SAVE_KEY);
  check(ctx, saved?.runs === 1 && (saved?.bestDistance ?? 0) > 100, `판이 끝나면 저장 (runs ${saved?.runs}, best ${saved?.bestDistance?.toFixed(0)})`);
  await frames(ctx, 3);
  await snap(ctx, 'game-result');
  await frames(ctx, 6);
  const after = await state(page);
  check(ctx, after.mode === 'yard', '닫은 뒤 저절로 발사되지 않는다');
  // 저장이 다시 불러와진다
  await page.reload({ waitUntil: 'load', timeout: 180_000 });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: 180_000 });
  const reloaded = await state(page);
  check(ctx, reloaded.runs === 1 && reloaded.best === saved?.bestDistance, '새로 고침 뒤 저장을 불러옴');
  // 망가진 저장으로도 시작된다
  await page.evaluate((k) => localStorage.setItem(k, '{"version":1,"gold":"많이"'), SAVE_KEY);
  await page.reload({ waitUntil: 'load', timeout: 180_000 });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: 180_000 });
  const broken = await state(page);
  check(ctx, broken.mode === 'yard' && broken.runs === 0, '망가진 저장 → 새 게임으로 시작');
};

// 집 가지 아래쪽(습격 물건 노드)을 끌어다 본다.
const gameTreeHouse: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => { window.__game!.debugGold(1e15); window.__game!.debugBuyAll(); });
  await frames(ctx, 2);
  await page.locator('.hud-tree:not(.hud-codexbtn)').dispatchEvent('pointerdown');
  await waitState(ctx, '스킬트리 열기', (s) => s.mode === 'tree' && s.treeOpen);
  await page.waitForTimeout(300);
  for (let i = 0; i < 4; i++) { await page.locator('[aria-label="Zoom out"]').click(); await page.waitForTimeout(150); }
  await page.waitForTimeout(500);
  await snap(ctx, 'game-tree-house');
};

const gameTree: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => window.__game!.debugGold(1e6));
  await frames(ctx, 4);
  check(ctx, await page.evaluate(() => document.querySelector('.hud-tree:not(.hud-codexbtn)')!.classList.contains('glow')), '살 수 있는 스킬이 있으면 스킬 아이콘이 반짝인다');
  await snap(ctx, 'game-tree-icon');
  await page.locator('.hud-tree:not(.hud-codexbtn)').dispatchEvent('pointerdown');
  const t = await waitState(ctx, '아이콘으로 스킬트리 열기', (s) => s.mode === 'tree' && s.treeOpen);
  check(ctx, t.suspended, '트리 동안 게임 입력 멈춤');
  check(ctx, !(await visible(ctx, '.hud-top')), '트리 동안 HUD 숨김');
  check(ctx, await visible(ctx, '.tree-to-yard') && !(await visible(ctx, '.tree-reset')), '집 버튼이 보이고 저장 초기화는 숨어 있다');
  await page.waitForTimeout(500);
  await snap(ctx, 'game-tree');
  const gold0 = t.gold;
  // 실제 마우스로 뿌리 노드를 고르고 구매
  const node = page.locator('.tree-node[data-id="sword_root"]');
  await node.click();
  await page.locator('.tree-buy').click();
  const bought = await waitState(ctx, '구매 반영', (s) => (s.levels.sword_root ?? 0) === 1);
  check(ctx, bought.gold < gold0, `구매로 레벨 1, 골드가 줄었다 (${gold0} → ${bought.gold})`);
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { levels: Record<string, number> } | null, SAVE_KEY);
  check(ctx, saved?.levels.sword_root === 1, '구매 즉시 저장');
  const goldText = await hudText(ctx, '.tree-gold-num');
  check(ctx, goldText.length > 0, `트리 상단 골드 표시 "${goldText}"`);
  await page.waitForTimeout(300);
  await snap(ctx, 'game-tree-buy');
  // 다 사면 직업 해금이 곧바로 파티에 반영된다
  await page.evaluate(() => { window.__game!.debugAutoFire(false); window.__game!.debugGold(1e14); window.__game!.debugBuyAll(); });
  const u = await state(page);
  check(ctx, u.unlocked.length === 4, `새 직업 해금이 파티에 반영 (${u.unlocked.join(',')})`);
  await page.waitForTimeout(300);
  await snap(ctx, 'game-tree-max');
  await page.locator('.tree-face[aria-label="Overview"]').click();
  await page.waitForTimeout(900);
  await snap(ctx, 'game-tree-overview');
  await page.locator('.tree-face.b-sword').click();
  await page.waitForTimeout(900);
  // 최대 레벨 노드를 눌러도 사지지 않는다(골드 그대로)
  const maxed = await page.evaluate(() => document.querySelector<SVGGElement>('.tree-node.k-maxed')?.dataset['id'] ?? '');
  check(ctx, maxed !== '', `최대 레벨 노드가 있다 (${maxed})`);
  const g1 = (await state(page)).gold;
  await page.locator(`.tree-node[data-id="${maxed}"]`).click();
  await page.locator('.tree-buy').click({ force: true, timeout: 5000 }).catch(() => undefined);
  await frames(ctx, 1).catch(() => undefined);
  const g2 = (await state(page)).gold;
  check(ctx, g2 === g1 && (await hudText(ctx, '.tree-buy')) === 'MAX', `최대 레벨 노드는 구매되지 않는다 (골드 ${g1} → ${g2})`);
  await page.evaluate(() => window.__game!.debugGold(1e15));
  await page.waitForTimeout(200);
  const big = await hudText(ctx, '.tree-gold-num');
  check(ctx, /^\d\.\de15$/.test(big), `큰 골드는 1.0e15 꼴 ("${big}")`);
  // Esc·Tab·Space·[마당으로]로 닫힌다
  await page.keyboard.press('Escape');
  const y = await waitState(ctx, 'Esc로 닫고 마당', (s) => s.mode === 'yard' && !s.suspended && !s.treeOpen);
  check(ctx, y.mode === 'yard', '트리를 닫으면 마당, 입력 재개');
  await page.keyboard.press('Tab');
  await waitState(ctx, 'Tab으로 다시 열기', (s) => s.mode === 'tree');
  await page.keyboard.press('Tab');
  await waitState(ctx, 'Tab으로 닫기', (s) => s.mode === 'yard' && !s.suspended);
  check(ctx, true, 'Tab으로 열고 닫기');
  await page.keyboard.press('KeyT');
  await waitState(ctx, 'T로 다시 열기', (s) => s.mode === 'tree');
  await page.waitForTimeout(500);
  await page.keyboard.press('Space');
  await waitState(ctx, 'Space로 닫기', (s) => s.mode === 'yard' && !s.suspended);
  check(ctx, true, 'T로 열고 Space로 닫기');
  await frames(ctx, 4);
  await snap(ctx, 'game-tree-party');
  // 저장 초기화: 확인 창을 거친다(취소하면 그대로)
  await page.keyboard.press('KeyT');
  await waitState(ctx, '트리 열기', (s) => s.mode === 'tree' && s.treeOpen);
  await page.locator('.tree-gear').click();
  await page.locator('.tree-reset').click();
  check(ctx, await visible(ctx, '.tree-confirm'), '초기화 버튼은 확인 창을 띄운다');
  await page.waitForTimeout(300);
  await snap(ctx, 'game-tree-reset');
  await page.locator('.tree-confirm-no').click();
  const kept = await state(page);
  check(ctx, !(await visible(ctx, '.tree-confirm')) && kept.gold > 1e14 && kept.unlocked.length === 4, '취소하면 아무것도 지우지 않는다');
  await page.locator('.tree-gear').click();
  await page.locator('.tree-reset').click();
  await page.locator('.tree-confirm-yes').click();
  const wiped = await waitState(ctx, '초기화 반영', (s) => s.gold === 0);
  const raw = await page.evaluate((k) => localStorage.getItem(k), SAVE_KEY);
  check(ctx, wiped.gold === 0 && wiped.runs === 0 && Object.keys(wiped.levels).length === 0 && wiped.unlocked.join() === 'sword' && raw === null,
    `지우기: 골드 0, 레벨 없음, 파티는 검사 혼자, 저장 삭제 (${wiped.unlocked.join(',')}, 저장 ${raw === null ? '없음' : '있음'})`);
  check(ctx, (await hudText(ctx, '.tree-gold-num')) === '0', '트리 골드도 0');
  await page.locator('.tree-to-yard').click();
  await waitState(ctx, '[마당으로]로 닫기', (s) => s.mode === 'yard' && !s.suspended);
  check(ctx, true, '[마당으로] 버튼으로 마당');
};

const gameTouch: Scenario = async (ctx) => {
  const { page } = ctx;
  if (!ctx.device) { ctx.errors.push('game-touch는 --mobile 또는 --portrait로 실행한다'); return; }
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number; id: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p) => ({ x: p.x, y: p.y, id: p.id, radiusX: 4, radiusY: 4, force: 1 })) });
  const vp = page.viewportSize()!;
  const s0 = await frames(ctx, 2);

  // 왼쪽 절반: 가상 스틱을 위로 끌면 앞(북쪽)으로 걷는다
  const sx = vp.width * 0.18, sy = vp.height * 0.68;
  await touch('touchStart', [{ x: sx, y: sy, id: 1 }]);
  await frames(ctx, 1);
  await touch('touchMove', [{ x: sx, y: sy - 70, id: 1 }]);
  const walked = await waitState(ctx, '스틱으로 걷기', (s) => Math.hypot(s.x - s0.x, s.y - s0.y) > 0.5);
  check(ctx, await visible(ctx, '.touch-ui.on .touch-fire'), '첫 터치에 터치 UI(발사 버튼)가 나타남');
  await touch('touchEnd', []);
  check(ctx, walked.y > s0.y + 0.4, `스틱 위로 → 북쪽으로 이동 (${s0.y.toFixed(2)} → ${walked.y.toFixed(2)})`);

  // 오른쪽 절반: 끌면 돈다
  const a0 = (await frames(ctx, 2)).aim;
  const tx = vp.width * 0.62, ty = vp.height * 0.35;
  await touch('touchStart', [{ x: tx, y: ty, id: 2 }]);
  for (let i = 1; i <= 5; i++) {
    await touch('touchMove', [{ x: tx + i * 24, y: ty, id: 2 }]);
    await frames(ctx, 1);
  }
  await touch('touchEnd', []);
  const turned = await frames(ctx, 2);
  check(ctx, angleGap(turned.aim, a0) > 0.3, `오른쪽 드래그로 방위가 바뀜 (${(a0 / DEG).toFixed(1)}° → ${(turned.aim / DEG).toFixed(1)}°)`);

  // 발사 버튼: 누르고 있으면 차지, 떼면 발사
  const box = await page.locator('.touch-fire').boundingBox();
  if (!box) { ctx.errors.push('발사 버튼이 없다'); return; }
  const fx = box.x + box.width / 2, fy = box.y + box.height / 2;
  await touch('touchStart', [{ x: fx, y: fy, id: 3 }]);
  const charging = await waitState(ctx, '발사 버튼 차지', (s) => s.charging && s.charge > 0.4);
  check(ctx, charging.mode === 'yard' && charging.zoom > 0.5, `발사 버튼을 누르고 있으면 차지·확대 (${charging.charge.toFixed(2)})`);
  await frames(ctx, 2);
  await snap(ctx, 'game-touch');
  await touch('touchEnd', []);
  const run = await waitState(ctx, '떼면 발사', (s) => s.mode === 'run');
  check(ctx, run.mode === 'run', '발사 버튼을 떼자 판이 시작됨');
  check(ctx, !(await visible(ctx, '.touch-fire')), '판 중에는 발사 버튼 숨김');
  await waitState(ctx, '기술 비행', (s) => s.mode !== 'run' || (s.lead ?? 0) > 25);
  await snap(ctx, 'game-touch-run');
  await untilResult(ctx);
  await page.waitForTimeout(700);
  await touch('touchStart', [{ x: vp.width / 2, y: vp.height / 2, id: 4 }]);
  await touch('touchEnd', []);
  await waitState(ctx, '터치로 결과 닫기 → 스킬트리', (s) => s.mode === 'tree' && s.treeOpen);
  const yardBtn = await page.locator('.tree-to-yard').boundingBox();
  if (!yardBtn) { ctx.errors.push('[마당으로] 버튼이 없다'); return; }
  await touch('touchStart', [{ x: yardBtn.x + yardBtn.width / 2, y: yardBtn.y + yardBtn.height / 2, id: 5 }]);
  await touch('touchEnd', []);
  const back = await waitState(ctx, '[마당으로]를 눌러 마당', (s) => s.mode === 'yard' && !s.suspended);
  check(ctx, back.mode === 'yard' && !back.charging, '화면을 눌러 결과를 닫고 트리의 [마당으로]로 마당(차지 없음)');
  check(ctx, await visible(ctx, '.touch-fire'), '마당에서는 발사 버튼이 다시 보인다');
};

const gameStall: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await refusePointerLock(ctx);
  const vp = page.viewportSize()!;
  // (1) 차지 도중 5초 멈춤: 튀지 않고 차지는 계속 유지
  await page.mouse.move(vp.width / 2, vp.height / 2);
  await page.mouse.down();
  const c0 = await waitState(ctx, '차지 시작', (s) => s.charging && s.charge > 0.1);
  await stall(ctx, 5000);
  const c1 = await frames(ctx, 2);
  check(ctx, c1.maxFrameDt <= 0.25 + 1e-9, `프레임 dt 상한 0.25초 (최대 ${c1.maxFrameDt.toFixed(3)})`);
  check(ctx, c1.mode === 'yard' && c1.charging && c1.charge <= 1, `멈춤 뒤에도 차지 유지 (${c0.charge.toFixed(2)} → ${c1.charge.toFixed(2)})`);
  // (2) 차지 도중 탭 숨김: 발사 없이 취소, 갇히지 않음
  await setHidden(ctx, true);
  const h = await frames(ctx, 2);
  check(ctx, h.mode === 'yard' && !h.charging && h.charge === 0, '탭을 숨기면 차지가 발사 없이 취소');
  await setHidden(ctx, false);
  await page.mouse.up();
  const h2 = await frames(ctx, 3);
  check(ctx, h2.mode === 'yard' && !h2.charging, '숨김 뒤 버튼을 떼도 발사되지 않고 마당에 남음');
  // 다시 정상 차지·발사가 된다
  await page.mouse.down();
  await waitState(ctx, '다시 차지', (s) => s.charging);
  await page.mouse.up();
  await waitState(ctx, '다시 발사', (s) => s.mode === 'run');
  check(ctx, true, '취소 뒤에도 차지·발사 정상');
  await untilResult(ctx);
  await closeResultToYard(ctx, 'Enter');

  // (3) 판 도중 5초 멈춤과 탭 숨김: 한 프레임에 0.25초(× 배속)까지만, 멈추지 않고 결과까지
  await page.evaluate((b) => window.__game!.debugFire(b, 1), PACK_BEARING);
  const r0 = await waitState(ctx, '비행 중', (s) => s.mode === 'run' && (s.lead ?? 0) > 20 && !s.finished);
  await stall(ctx, 5000);
  const r1 = await frames(ctx, 1);
  // 한 프레임은 0.25초(dt 상한) × 배속까지. 배속은 빨리 감기 최소 3배 이상일 수 있으므로 지금까지 쓴 가장 큰 배속으로 잰다
  // (r1.scale은 멈춘 뒤 표본이라 판이 끝나 1일 수 있다)
  const maxSteps = Math.ceil(0.25 * 60 * Math.max(1, r1.maxRunScale)) + 1;
  check(ctx, r1.maxStepsInFrame <= maxSteps, `프레임당 단계 수 ≤ ${maxSteps} (최대 ${r1.maxStepsInFrame}, 최대 배속 ${r1.maxRunScale.toFixed(2)})`);
  const jump = (r1.simTime ?? 0) - (r0.simTime ?? 0);
  check(ctx, r1.mode !== 'run' || jump <= (r1.frames - r0.frames) * 0.25 * Math.max(1, r1.scale ?? 1) + 0.02,
    `멈춤 뒤 sim 시간이 튀지 않음 (+${jump.toFixed(2)}s / ${r1.frames - r0.frames}프레임)`);
  await setHidden(ctx, true);
  await stall(ctx, 3000);
  await setHidden(ctx, false);
  const r2 = await frames(ctx, 3);
  check(ctx, r2.mode !== 'run' || (r2.simTime ?? 0) > (r1.simTime ?? 0), '판이 계속 진행된다(멈추지 않음)');
  const end = await untilResult(ctx);
  check(ctx, end.mode !== 'run' && end.maxFrameDt <= 0.25 + 1e-9, '판이 결과까지 도달');
  await page.waitForTimeout(1000);     // 패널이 나타나는 애니메이션이 끝나게
  await snap(ctx, 'game-stall');
};


/** 루프가 스스로 멈출 때까지(debugFreezeOnKill) 기다렸다가 찍고 다시 푼다. */
async function snapWhenFrozen(ctx: ScenarioCtx, shot: string): Promise<void> {
  await ctx.page.waitForFunction(() => window.__shotFreeze === true, undefined, { timeout: WAIT_MS, polling: 200 });
  await ctx.page.waitForTimeout(400);
  const path = ctx.file(shot);
  await ctx.page.screenshot({ path, timeout: 120_000 });
  await ctx.page.evaluate('window.__shotFreeze = false');
  console.log(path);
}

/** 실제 마우스로 차지한다(떼지 않는다). 화면 차지가 upTo(기본 만충)에 이를 때까지. */
async function chargeFull(ctx: ScenarioCtx, upTo = 1): Promise<DebugState> {
  await refusePointerLock(ctx);
  const vp = ctx.page.viewportSize()!;
  await ctx.page.mouse.move(vp.width / 2, vp.height / 2);
  await ctx.page.mouse.down();
  const s = await waitState(ctx, `차지 ${upTo}`, (x) => x.charging && x.charge >= upTo - 1e-9);
  await frames(ctx, 3);
  return s;
}

// 연출 단계 0: 새 게임 만충 — 게이지와 무기 끝 빛뿐, 놓으면 컷인 없이 바로 날아간다
const gameFxCharge0: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  const s0 = await state(page);
  check(ctx, s0.tier === 0, `새 게임은 연출 단계 0 (${s0.tier})`);
  await chargeFull(ctx);
  await snap(ctx, 'game-fx-charge-t0');
  await page.mouse.up();
  const r = await waitState(ctx, '발사', (x) => x.mode === 'run');
  check(ctx, !r.cutIn, '단계 0에서는 컷인이 없다');
};

// 꼭대기 단계: 모든 노드를 사서 파티 4명 — 만충의 기운·먼지·갈라짐·집중선·하늘 어둡게, 놓으면 컷인, 그다음 비행 속도선
const gameFxTop: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => { window.__game!.debugGold(1e12); window.__game!.debugBuyAll(); });
  for (const k of ['Digit2', 'Digit3', 'Digit4']) await page.keyboard.press(k);
  const s0 = await frames(ctx, 2);
  check(ctx, s0.tier === 4 && s0.unlocked.length === 4, `노드를 다 사면 연출 단계 4, 파티 4명 (${s0.tier}, ${s0.unlocked.join(',')})`);
  await chargeFull(ctx);
  await snap(ctx, 'game-fx-charge-t4');
  await page.evaluate(() => window.__game!.debugHoldCutIn(0.55));
  await page.mouse.up();
  const c = await waitState(ctx, '컷인 한가운데', (x) => x.mode === 'run' && x.cutIn && x.cutProgress >= 0.5);
  check(ctx, (c.simTime ?? 1) === 0, `컷인 동안 sim이 멈춰 있다 (simTime ${c.simTime})`);
  await frames(ctx, 2);
  await snap(ctx, 'game-fx-cutin');
  // 발사 입력으로 건너뛰기: 컷인을 붙잡아 둔 채 누른다(붙잡힌 컷인은 저절로 끝나지 않으므로 끝나면 건너뛰기 덕이다)
  const held = await frames(ctx, 2);
  check(ctx, held.cutIn, '붙잡힌 컷인은 저절로 끝나지 않는다');
  await page.mouse.down();
  await page.mouse.up();
  const sk = await waitState(ctx, '건너뛰기로 컷인 끝', (x) => !x.cutIn, 30_000);
  check(ctx, !sk.cutIn, '발사 입력으로 컷인을 건너뛴다');
  const f = await waitState(ctx, '비행', (x) => (x.lead ?? 0) > 40);
  check(ctx, !f.cutIn && (f.simTime ?? 0) > 0, '컷인이 끝나면 sim이 이어진다');
  await snap(ctx, 'game-fx-flight');
};

// 단계 1 만충: 확대된 차지 화면에서도 단계 0과 달리 직업 색 가장자리 빛이 차오른다
const gameFxCharge1: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => window.__game!.debugSpectacleTier(1));
  const s0 = await state(page);
  check(ctx, s0.tier === 1, `연출 단계 1 (${s0.tier})`);
  await chargeFull(ctx);
  await snap(ctx, 'game-fx-charge-t1');
  await page.mouse.up();
  const r = await waitState(ctx, '발사', (x) => x.mode === 'run');
  check(ctx, !r.cutIn, '단계 1에서는 컷인이 없다');
};

// 터치: 컷인 중 화면 아무 데나 누르면 건너뛴다(--mobile)
const gameFxTouch: Scenario = async (ctx) => {
  const { page } = ctx;
  if (!ctx.device) { ctx.errors.push('game-fx-touch는 --mobile 또는 --portrait로 실행한다'); return; }
  const cdp = await page.context().newCDPSession(page);
  const vp = page.viewportSize()!;
  await frames(ctx, 2);
  await page.evaluate(() => { window.__game!.debugGold(1e12); window.__game!.debugBuyAll(); window.__game!.debugAutoFire(false); });
  await frames(ctx, 2);
  await page.keyboard.press('Digit3');
  await frames(ctx, 2);
  await page.evaluate(() => { window.__game!.debugSpectacleTier(2); window.__game!.debugHoldCutIn(0.5); });
  await page.evaluate((b) => window.__game!.debugFire(b, 1), PACK_BEARING);
  const c = await waitState(ctx, '컷인', (x) => x.cutIn && x.cutProgress >= 0.45);
  check(ctx, c.cutIn, '합동기에 컷인');
  await frames(ctx, 2);
  await snap(ctx, 'game-fx-touch-cutin');
  const pt = [{ x: vp.width * 0.7, y: vp.height * 0.4, id: 9, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const sk = await waitState(ctx, '터치로 컷인 건너뛰기', (x) => !x.cutIn, 30_000);
  check(ctx, !sk.cutIn && sk.mode === 'run', '화면을 누르자 컷인이 끝나고 판이 이어진다');
};

// 합동기 둘: 컷인 두 칸
const gameFxCutin1: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => { window.__game!.debugGold(1e12); window.__game!.debugBuyAll(); window.__game!.debugAutoFire(false); });
  await frames(ctx, 2);
  await page.keyboard.press('Digit3');
  await frames(ctx, 2);
  await page.evaluate(() => { window.__game!.debugSpectacleTier(2); window.__game!.debugHoldCutIn(0.6); });
  await page.evaluate((b) => window.__game!.debugFire(b, 1), PACK_BEARING);
  const c = await waitState(ctx, '컷인', (x) => x.cutIn && x.cutProgress >= 0.55);
  check(ctx, c.tier === 2, '단계 2');
  await frames(ctx, 2);
  await snap(ctx, 'game-fx-cutin1');
  await page.evaluate(() => window.__game!.debugHoldCutIn(-1));
  await waitState(ctx, '컷인 끝', (x) => !x.cutIn);
};

// 단계 2 파괴: 처치 순간 2프레임 뒤에 멈춰 찍는다(정지 화면에서 부서짐이 읽혀야 한다)
/** 빠르게 날 때 부서지는 것이 화면에 보이는가: 느린 초반과 빨라진 뒤를 찍는다. */
const gameChase: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => { const g = window.__game!; g.debugAutoFire(false); g.debugGold(1e12); g.debugBuyAll(); g.debugSpectacleTier(2); g.debugFrameDt(1 / 60); });
  await frames(ctx, 2);
  await page.evaluate((b) => { window.__game!.debugFreezeOnKill(0, 5, 1); window.__game!.debugFire(b, 0); }, PACK_BEARING);
  await snapWhenFrozen(ctx, 'game-chase-near');
  for (const [n, name] of [[25, 'mid'], [400, 'far']] as const) {
    await page.evaluate((k) => window.__game!.debugFreezeOnKill(0, 5, k), n);
    await snapWhenFrozen(ctx, `game-chase-${name}`);
    const s = await state(page);
    console.log(`lead ${s.lead?.toFixed(0)}m, kills ${s.kills}`);
  }
};
/** 조금 자란 검기: 남은 힘 막대와, 힘이 빠져 줄어드는 검기. */
const gamePower: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => { const g = window.__game!; g.debugAutoFire(false); g.debugFrameDt(0.1); g.debugGold(900); g.debugBuyAll(); g.debugBearing(0.6); });
  await page.evaluate(() => window.__game!.debugFire(0.6, 1));
  for (const at of [85, 30]) {
    await page.waitForFunction((k) => {
      const w = parseFloat((document.querySelector('.hud-power') as HTMLElement).style.getPropertyValue('--left'));
      if (w <= k) window.__shotFreeze = true;
      return w <= k;
    }, at, { timeout: WAIT_MS, polling: 'raf' });
    await snapWhenFrozen(ctx, `game-power-${at}`);
  }
};
/** 범위를 끝까지 올린 기술이 화면을 얼마나 덮는지: 검사와 궁수. */
const gameWide: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  for (const main of ['sword', 'archer'] as const) {
    await page.evaluate((c) => { const g = window.__game!; g.debugAutoFire(false); g.debugFrameDt(1 / 60); g.debugGold(1e15); g.debugBuyAll(); g.debugSpectacleTier(2); g.debugMain(c); g.debugBearing(0.6); }, main);
    await frames(ctx, 3);
    await page.evaluate(() => { window.__game!.debugFreezeOnKill(0, 1, 1500); window.__game!.debugFire(0.6, 1); });
    await snapWhenFrozen(ctx, `game-wide-${main}`);
    await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
    await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  }
};
/** 눈밭에서 궁수의 화살과, 기술이 다한 자리·닫히고 열리는 화면. */
const gameSnow: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => { const g = window.__game!; g.debugAutoFire(false); g.debugGold(1e12); g.debugBuyAll(); g.debugSpectacleTier(2); g.debugFrameDt(1 / 60); g.debugMain('archer'); });
  await frames(ctx, 2);
  await page.evaluate((b) => { window.__game!.debugFreezeOnKill(0, 1, 6); window.__game!.debugFire(b, 0); }, 270 * DEG);
  await snapWhenFrozen(ctx, 'game-snow-arrow');
  await page.evaluate(() => window.__game!.debugFreezeOnKill(0, 1, 60));
  await snapWhenFrozen(ctx, 'game-snow-fast');
  for (const [at, name] of [[0.15, 'hit'], [0.45, 'glide'], [0.85, 'iris']] as const) {
    await page.waitForFunction((t) => { const l = window.__game!.debugState().linger ?? -1; if (l >= t) window.__shotFreeze = true; return l >= t; }, at, { timeout: WAIT_MS, polling: 'raf' });
    await snapWhenFrozen(ctx, `game-snow-end-${name}`);
  }
  await waitState(ctx, '마당', (s) => s.mode === 'yard');
  await snap(ctx, 'game-snow-yard');
};
/** 눈밭에서 갓 고용한 궁수의 가는 화살. */
const gameSnowArrow: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ version: 1, raidsCleared: 4, main: 'archer', levels: { archer_unlock: 1 } })), SAVE_KEY);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await page.evaluate((b) => { const g = window.__game!; g.debugFrameDt(1 / 60); g.debugFreezeOnKill(0, 1, 1); g.debugFire(b, 1); }, 270 * DEG);
  await snapWhenFrozen(ctx, 'game-snow-thin');
};
const gameFxDestroy: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => { window.__game!.debugSpectacleTier(2); window.__game!.debugFreezeOnKill(0, 0, 3); });
  await page.evaluate((b) => window.__game!.debugFire(b, 1), PACK_BEARING);
  await snapWhenFrozen(ctx, 'game-fx-destroy');
  const s = await state(page);
  check(ctx, (s.kills ?? 0) >= 1, `처치 (${s.kills})`);
  await untilResult(ctx);
};

// ── 차지 구도와 공격 박자 ────────────────────────────────────────
// 느린 headless에서도 같은 장면이 나오게: 프레임 dt를 고정하고(debugFrameDt) 차지 비율을 붙잡고(debugHoldCharge),
// 박자의 원하는 순간에 루프가 스스로 멈추게(debugFreezeAtBeat) 한 뒤 찍는다. 누르기·떼기는 실제 키 입력(스페이스).

/** 루프가 스스로 멈출 때까지 기다렸다가(debugFreezeAtBeat) 찍고 다시 푼다. */
async function snapAtBeat(ctx: ScenarioCtx, shot: string): Promise<DebugState> {
  const t0 = Date.now();
  while (!(await ctx.page.evaluate(() => window.__shotFreeze === true))) {
    if (ctx.errors.length > 0) throw new ScenarioFailed(shot);
    if (Date.now() - t0 > WAIT_MS) { ctx.errors.push(`시간 초과: ${shot} 순간에 멈추지 않았다`); throw new ScenarioFailed(shot); }
    await ctx.page.waitForTimeout(500);
  }
  const s = await state(ctx.page);
  const path = ctx.file(shot);
  await ctx.page.screenshot({ path, timeout: 120_000 });
  await ctx.page.evaluate('window.__shotFreeze = false');
  console.log(path);
  return s;
}

/**
 * 차지를 0 / 50 / 100%에 붙잡아 차례로 찍고, 선두 용사 가슴이 카메라가 정한 화면 자리(heroAnchor)에 있는지 본다.
 * 그 자리는 차지가 오를수록 화면 가운데 쪽으로 당겨지되(조준선 시차를 줄이려고) 왼쪽 아래에 남는다.
 * release면 끝에 차지 붙잡기를 푼다(누르기는 그대로).
 */
async function chargeStills(ctx: ScenarioCtx, prefix: string, ratios: readonly (readonly [number, string])[] = STILLS, release = false): Promise<DebugState> {
  const { page } = ctx;
  await page.evaluate((r) => { window.__game!.debugFrameDt(0.1); window.__game!.debugHoldCharge(r); }, ratios[0][0]);
  await page.keyboard.down('Space');
  await waitState(ctx, '차지 시작', (x) => x.charging);
  let s: DebugState | null = null;
  for (const [ratio, tag] of ratios) {
    await page.evaluate((r) => window.__game!.debugHoldCharge(r), ratio);
    await waitState(ctx, `차지 ${tag}%`, (x) => x.charging && Math.abs(x.charge - ratio) < 0.01);
    s = await frames(ctx, 12);          // 확대·자세가 자리 잡게
    const [nx, ny] = s.heroNdc, [ax, ay] = s.heroAnchor;
    // 차지 흔들림(rumble, 높은 단계에서 최대 0.12m)이 카메라를 떨게 하므로 구도 자리와의 차이는 0.1까지 본다
    check(ctx, Math.hypot(nx - ax, ny - ay) < 0.1 && Math.abs(nx) < 0.1 && ny < -0.1 && ny > -0.85,
      `차지 ${tag}%: 선두 가슴이 화면 가운데 아래 구도 자리 (${nx.toFixed(2)}, ${ny.toFixed(2)}; 자리 ${ax.toFixed(2)}, ${ay.toFixed(2)}), zoom ${s.zoom.toFixed(2)}`);
    await snap(ctx, `${prefix}-${tag}`);
  }
  if (release) await page.evaluate(() => window.__game!.debugHoldCharge(null));
  return s!;
}

const STILLS = [[0.02, '0'], [0.5, '50'], [1, '100']] as const;

/** 떼고 나서: (컷인 →) 공격 박자의 한 순간과 추적 카메라 첫 프레임을 찍고 순서를 확인한다. */
async function launchBeat(ctx: ScenarioCtx, beatShot: string, followShot: string, at: number, expectCut: boolean): Promise<void> {
  const { page } = ctx;
  // 컷인은 한가운데에 붙잡아 두고 확인한 뒤 놓는다(빠른 기기에서 폴링 사이에 끝나 버리지 않게)
  await page.evaluate((t) => {
    window.__game!.debugFrameDt(1 / 30); window.__game!.debugFreezeAtBeat('beat', t); window.__game!.debugHoldCutIn(0.5);
  }, at);
  await page.keyboard.up('Space');
  const r = await waitState(ctx, '발사', (x) => x.mode === 'run' && (!expectCut || x.cutProgress >= 0.45));
  check(ctx, r.beat === (expectCut ? 'cut' : 'beat'), `떼자 ${expectCut ? '컷인' : '공격 박자'}부터 (${r.beat})`);
  if (expectCut) {
    check(ctx, r.cutIn && (r.simTime ?? 1) === 0, `컷인 동안 sim이 멈춰 있다 (simTime ${r.simTime})`);
    await frames(ctx, 2);
    await snap(ctx, beatShot.replace('beat', 'cutin'));     // 컷인 칸의 얼굴 구도
    await page.evaluate(() => window.__game!.debugHoldCutIn(-1));
  }
  const b = await snapAtBeat(ctx, beatShot);
  check(ctx, b.beat === 'beat' && !b.cutIn, `공격 박자는 컷인 뒤 (${b.beat}, 컷인 ${b.cutIn})`);
  check(ctx, (b.simTime ?? 0) > 0, `공격 박자 동안 sim은 이미 돈다 (simTime ${b.simTime?.toFixed(3)})`);
  check(ctx, Math.abs(b.heroNdc[0]) < 0.5 && b.heroNdc[1] > -1 && b.heroNdc[1] < 0.2,
    `공격 박자에도 마당 카메라가 용사를 잡고 있다 (${b.heroNdc.map((v) => v.toFixed(2)).join(', ')})`);
  await page.evaluate(() => window.__game!.debugFreezeAtBeat('follow'));
  const f = await snapAtBeat(ctx, followShot);
  check(ctx, f.beat === 'follow', `그다음 추적 (${f.beat})`);
  const len = f.beatElapsed;
  check(ctx, len > 0.1 && len < 0.4, `공격 박자 길이 ${len.toFixed(3)}초`);
  await page.evaluate(() => { window.__game!.debugFrameDt(null); window.__game!.debugHoldCharge(null); });
}

// 검사 하나(새 게임, 연출 단계 0): 차지 0/50/100%, 발도 순간, 추적 첫 프레임
const gameFrameSword: Scenario = async (ctx) => {
  await frames(ctx, 2);
  await ctx.page.evaluate(() => window.__game!.debugBearing(0));
  await chargeStills(ctx, 'game-frame-sword');
  await launchBeat(ctx, 'game-beat-sword', 'game-follow-sword', 0.1, false);
};

// 파티 넷(노드를 다 산 연출 단계 4): 차지 0/50/100%, 컷인 → 공격 박자(궁수가 쏘는 순간) → 추적 첫 프레임
const gameFrameParty: Scenario = async (ctx) => {
  await frames(ctx, 2);
  await ctx.page.evaluate(() => { window.__game!.debugGold(1e12); window.__game!.debugBuyAll(); });
  const s0 = await frames(ctx, 2);
  check(ctx, s0.tier === 4 && s0.unlocked.length === 4, `연출 단계 4, 파티 4명 (${s0.tier}, ${s0.unlocked.join(',')})`);
  await ctx.page.evaluate(() => window.__game!.debugBearing(0));
  await chargeStills(ctx, 'game-frame-party');
  await launchBeat(ctx, 'game-beat-party', 'game-follow-party', 0.16, false);
};

// 울타리 곁(방위 50°, r 13)에서 바깥을 겨눈 만충: 뒤의 둥근 나무가 흐려지고 카메라는 마당 안. 이어서 안쪽을 겨눈 만충(카메라는 울타리 밖, 울타리 칸이 흐려진다).
const gameFrameFence: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => { window.__game!.debugGold(1e12); window.__game!.debugBuyAll(); });
  const b = 50 * DEG;
  await page.evaluate((bb) => { window.__game!.debugPos(13 * Math.sin(bb), 13 * Math.cos(bb)); window.__game!.debugBearing(bb); }, b);
  await chargeStills(ctx, 'game-fence-out', [[0.02, '0'], [1, '100']], true);
  await page.keyboard.up('Space');
  await waitState(ctx, '발사', (x) => x.mode === 'run');
  await untilResult(ctx);
  await closeResultToYard(ctx, 'Enter');
  await page.evaluate((bb) => { window.__game!.debugPos(13.3 * Math.sin(bb), 13.3 * Math.cos(bb)); window.__game!.debugBearing(bb + Math.PI); }, 130 * DEG);
  await chargeStills(ctx, 'game-fence-in', [[1, '100']], true);
  await page.keyboard.up('Space');
  await waitState(ctx, '발사', (x) => x.mode === 'run');
};

// 위로 30° 올려다보며 차지 0 / 100%: 선두가 아래 HUD·차지 막대 위에 남는지(데스크톱 1280×720, 휴대폰 가로 844×390)
const gameLookUp: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => { window.__game!.debugGold(1e12); window.__game!.debugBuyAll(); window.__game!.debugBearing(0); window.__game!.debugPitch(Math.PI / 6); });
  const s = await chargeStills(ctx, 'game-lookup', [[0.02, '0'], [1, '100']], true);
  // 아래 HUD(차지 막대·직업 칸, 터치 발사 단추): 선두 가슴과 가로로 겹치는 것의 윗변보다 위에 있어야 한다
  const hudTop = await page.evaluate((hx) => {
    let top = -1;
    for (const sel of ['.hud-bottom', '.touch-fire', '.touch-tree']) {
      const el = document.querySelector(sel) as HTMLElement | null;
      if (!el || el.offsetParent === null) continue;
      const r = el.getBoundingClientRect();
      const x0 = (r.left / window.innerWidth) * 2 - 1, x1 = (r.right / window.innerWidth) * 2 - 1;
      if (hx >= x0 - 0.05 && hx <= x1 + 0.05) top = Math.max(top, 1 - 2 * (r.top / window.innerHeight));
    }
    return top;
  }, s.heroNdc[0]);
  check(ctx, s.heroNdc[1] > Math.max(-0.95, hudTop), `올려다봐도 선두 가슴이 아래 HUD 위에 (가슴 ${s.heroNdc.map((v) => v.toFixed(2)).join(', ')}, 겹치는 HUD 윗변 ${hudTop.toFixed(2)})`);
  await page.keyboard.up('Space');
  await waitState(ctx, '발사', (x) => x.mode === 'run');
};

// 파티 넷: 네 직업 모두 무기 끝 소켓이 있고, 공격 박자 첫 프레임에 기술이 무기 끝에서 나온다(연출 단계 1로 낮춰 화면이 덜 덮이게)
const gameLaunchTip: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => {
    window.__game!.debugGold(1e12); window.__game!.debugBuyAll(); window.__game!.debugBearing(0); window.__game!.debugSpectacleTier(1);
  });
  const s0 = await frames(ctx, 2);
  check(ctx, s0.weaponTips.length === 4, `무기 끝 소켓: ${s0.weaponTips.join(', ')}`);
  await page.evaluate(() => { window.__game!.debugFrameDt(1 / 60); window.__game!.debugHoldCharge(0.5); });
  await page.keyboard.down('Space');
  await waitState(ctx, '차지', (x) => x.charging && Math.abs(x.charge - 0.5) < 0.01);
  await page.evaluate(() => { window.__game!.debugFreezeAtBeat('beat', 0.015); window.__game!.debugHoldCharge(null); });
  await page.keyboard.up('Space');
  const b = await snapAtBeat(ctx, 'game-launch-tip');
  check(ctx, b.beat === 'beat', `공격 박자 처음 (${b.beat}, ${b.beatElapsed.toFixed(3)}초)`);
  await page.evaluate(() => { window.__game!.debugFrameDt(null); window.__game!.debugSpectacleTier(null); });
};

// ── 습격·집 정리·엔딩 ───────────────────────────────────────────
// 습격은 실제 흐름으로 부른다: 최고 거리 250m·습격 대기를 만들고, 땅에 바로 박히는 한 발(-15°)로 짧은 판을 끝낸 뒤
// 결과를 닫으면(습격 준비가 됐으므로) 트리 대신 습격이 온다. 느린 headless에서 몬스터가 다가오는 시간을 줄이려고 습격 sim만 배속한다.

/** 루프가 이미 멈춰 있을 때 찍고 다시 푼다. */
async function snapFrozen(ctx: ScenarioCtx, shot: string): Promise<void> {
  await ctx.page.waitForTimeout(400);
  const path = ctx.file(shot);
  await ctx.page.screenshot({ path, timeout: 120_000 });
  await ctx.page.evaluate('window.__shotFreeze = false');
  console.log(path);
}

/** 배치 화면: 동료 하나를 끌어 빈 땅에 놓은 뒤 [시작]. 놓을 수 있는 곳을 몇 군데 시도한다. */
async function deployRaid(ctx: ScenarioCtx): Promise<DebugState> {
  const overview = await waitState(ctx, '전장 확인', s => s.raid?.phase === 'overview');
  check(ctx, overview.raid?.time === 0 && overview.suspended, '전장 확인 중에는 적이 움직이지 않는다');
  await ctx.page.locator('.place-go').click();
  return waitState(ctx, '배치', s => s.raid?.phase === 'place');
}

async function placeParty(ctx: ScenarioCtx): Promise<void> {
  const { page } = ctx;
  await frames(ctx, 2);
  const pads = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.place-spot')].filter((e) => !e.hidden)
    .map((e) => { const r = e.getBoundingClientRect(); return { label: e.getAttribute('aria-label') ?? '', x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
  const before = await pads();
  check(ctx, before.length >= 3, `동료와 물건이 미리 놓여 있다 (${before.map((p) => p.label).join(',')})`);
  await snap(ctx, 'game-raid-place');
  const p = before[0];
  let moved = false;
  for (const [dx, dy] of [[0, -70], [70, -40], [-70, -40], [40, -110], [-40, -110], [0, -150], [110, 0], [-110, 0]]) {
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + dx / 2, p.y + dy / 2, { steps: 4 });
    await page.mouse.move(p.x + dx, p.y + dy, { steps: 4 });
    await frames(ctx, 2);
    if (!moved && dx === 0) await snap(ctx, 'game-raid-place-drag');
    await page.mouse.up();
    await frames(ctx, 2);
    const after = (await pads()).find((q) => q.label === p.label)!;
    if (Math.hypot(after.x - p.x, after.y - p.y) > 20) { moved = true; break; }
  }
  check(ctx, moved, `끌어서 빈 땅에 놓는다 (${p.label})`);
  await page.evaluate(() => (document.querySelector('.place-go') as HTMLElement).click());
}

/** 습격 준비 상태에서 짧은 판을 끝내고 결과를 닫아 습격으로 들어간다. 경고가 끝나 싸움이 시작될 때까지. */
async function enterRaid(ctx: ScenarioCtx, speed: number): Promise<DebugState> {
  const { page } = ctx;
  await page.evaluate((sp) => {
    window.__game!.debugProgress({ bestDistance: 1000, runs: 20, raidPending: true });
    window.__game!.debugRaidSpeed(sp);
    // 소프트웨어 렌더링에서는 수만 마리가 너무 느리다. 화면 확인은 작은 습격으로 한다.
    window.__game!.debugRaidCount(4000);
    window.__game!.debugFire(0, 1, -15 * Math.PI / 180);
  }, speed);
  await untilResult(ctx);
  // 경고(게임 시간 2초)를 폴링 사이에 놓치지 않게 프레임 dt를 잠깐 작게 고정한다
  await page.evaluate(() => window.__game!.debugFrameDt(0.04));
  await deployRaid(ctx);
  await placeParty(ctx);
  const w = await waitState(ctx, '습격 경고', (s) => s.raid?.phase === 'warn');
  check(ctx, w.raid?.phase === 'warn' && !w.treeOpen && !w.suspended, `습격 준비가 됐으면 결과 뒤에 트리 대신 습격 경고 (${w.raid?.phase})`);
  check(ctx, (await hudText(ctx, '.hud-alert')).length > 0 && await visible(ctx, '.hud-alert.on'), "'습격!' 경고가 보인다");
  await page.evaluate(() => window.__game!.debugFrameDt(null));
  const f = await waitState(ctx, '싸움 시작', (s) => s.raid?.phase !== 'warn');
  check(ctx, !(await visible(ctx, '.hud-alert.on')), '싸움이 시작되면 경고가 걷힌다');
  return f;
}

/** 습격 HUD: 남은 수·가장 가까운 거리 글자. */
async function checkRaidHud(ctx: ScenarioCtx, s: DebugState): Promise<void> {
  const text = await hudText(ctx, '.hud-bar-text');
  check(ctx, /^[\d,.K]+ left · [\d,.]+ ?k?m · (House|Fence) \d+%$/.test(text), `거리 바 자리에 남은 수·가장 가까운 거리 "${text}"`);
  check(ctx, !(await visible(ctx, '.hud-raid-arrow')) && !(await visible(ctx, '.hud-crosshair')), '위에서 보는 습격에는 화살표·조준점이 없다');
}

/** 습격 구도: 주인공이 화면 안, 하단 HUD 윗변보다 위. */
async function checkRaidFraming(ctx: ScenarioCtx, s: DebugState): Promise<void> {
  const [nx, ny] = s.heroNdc;
  check(ctx, Math.abs(nx) < 0.3 && ny > -0.95 && ny < 0, `습격 구도: 주인공이 화면 아래쪽 안에 (${nx.toFixed(2)}, ${ny.toFixed(2)})`);
}

// (a) 새 게임(검사 혼자): 아무것도 안 쏘면 실패, 정리에 불려 갈 직업이 없다
const gameRaidFail: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => window.__game!.debugAutoFire(false));
  const f = await enterRaid(ctx, 4);
  check(ctx, f.raid !== null && f.raid.left > 0 && f.raid.left <= 4000, `작은 시험 습격 (${f.raid?.left})`);
  await frames(ctx, 2);
  await checkRaidHud(ctx, await state(page));
  await snap(ctx, 'game-raid-approach');
  // 커서가 가리키는 쪽으로 방향이 정해지고, 알아서 쏜다
  await page.mouse.move(1000, 300);
  await frames(ctx, 2);
  const right = (await state(page)).aim;
  await page.mouse.move(280, 300);
  await frames(ctx, 2);
  const aimed = await state(page);
  check(ctx, Math.sin(right - aimed.aim) > 0.5 && aimed.guide, `커서를 따라 공격 방향이 바뀐다 (${right.toFixed(2)} → ${aimed.aim.toFixed(2)}, guide ${aimed.guide})`);
  await checkRaidFraming(ctx, aimed);
  await snap(ctx, 'game-raid-aim');
  // 몬스터 쪽으로 돌아서 다가오는 모습
  const s1 = await state(page);
  await page.evaluate((b) => window.__game!.debugBearing(b), s1.raid?.nearestBearing ?? 0);
  await waitState(ctx, '몬스터가 다가온다', (s) => s.raid !== null && (s.raid.nearest ?? 999) < 60);
  await frames(ctx, 3);
  await checkRaidFraming(ctx, await state(page));
  await snap(ctx, 'game-raid-near');
  const r = await waitState(ctx, '습격 끝', (s) => s.mode !== 'raid');
  check(ctx, r.mode === 'yard' && (await hudText(ctx, '.hud-toast')).includes('The house is a mess'), `쏘지 않으면 실패하고 바로 마당 (${r.mode})`);
  check(ctx, r.cleanup.classes.length === 0 && !r.raidPending && r.raidsCleared === 0, `검사 혼자면 정리에 불려 가는 직업 없음, 다음 습격까지 쉰다 (${JSON.stringify(r.cleanup)})`);
  await page.waitForTimeout(500);
  await snap(ctx, 'game-raid-fail');
  const y = await closeResultToYard(ctx);
  check(ctx, y.mode === 'yard' && y.raid === null, '습격이 끝나면 마당');
};

// (b) 파티 넷: 0.5초마다 가장 가까운 몬스터 쪽으로 쏘면 막아낸다
const gameRaidWin: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => { window.__game!.debugGold(1e15); window.__game!.debugBuyAll(); });
  await enterRaid(ctx, 1);
  let s = await state(page);
  let shots = 0;
  let snapped = false;
  const t0 = Date.now();
  while (s.mode === 'raid' && s.raid?.phase === 'fight' && Date.now() - t0 < WAIT_MS) {
    if (s.raid.nearestBearing !== null) await page.evaluate((b) => window.__game!.debugBearing(b), s.raid.nearestBearing);
    shots++;
    if (!snapped && s.raid.left < 300) { snapped = true; await snap(ctx, 'game-raid-fight'); }
    await page.waitForTimeout(500);
    s = await state(page);
  }
  console.log(`  ${shots}번 방향 바꿈, 습격 sim ${s.raid?.time.toFixed(1)}초`);
  const r = await waitState(ctx, '습격 끝', (x) => x.mode !== 'raid');
  check(ctx, r.mode === 'yard', `막아내면 바로 마당 (${r.mode})`);
  check(ctx, r.raidsCleared === 1 && !r.raidPending, `raidsCleared === 1 (${r.raidsCleared}), 대기 풀림`);
  check(ctx, (await hudText(ctx, '.hud-toast.win')).includes('Defended!'), '막아냈다! 보상 연출');
  await page.waitForTimeout(500);
  await snap(ctx, 'game-raid-win');
  await closeResultToYard(ctx);
};

// (b3) 집 업그레이드: 울타리가 떼를 막아 세우다 무너진다
const gameRaidFence: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate((k) => {
    localStorage.setItem(k, JSON.stringify({ version: 1, levels: { house_wall: 10, house_wall2: 5, house_fence: 5, house_spikes: 3 }, raidsCleared: 1, bestDistance: 250, gold: 50000 }));
  }, SAVE_KEY);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await frames(ctx, 3);
  await snap(ctx, 'game-fence-yard');
  await page.evaluate(() => window.__game!.debugAutoFire(false));
  await enterRaid(ctx, 1);
  await frames(ctx, 20);
  await snap(ctx, 'game-raid-fence-up');
  await waitState(ctx, '떼가 울타리에 매달린다', (x) => (x.raid?.fence ?? 1) < 0.7 || x.mode !== 'raid');
  let s = await state(page);
  check(ctx, s.mode === 'raid' && s.raid!.house === 1, `울타리가 버티는 동안 집은 멀쩡 (${JSON.stringify(s.raid)})`);
  await snap(ctx, 'game-raid-fence');
  await waitState(ctx, '울타리가 무너진다', (x) => x.raid?.fence === 0 || x.mode !== 'raid');
  await frames(ctx, 1);
  await snap(ctx, 'game-raid-fence-broken');
  s = await state(page);
  check(ctx, s.raid?.fence === 0, `울타리가 무너졌다 (${JSON.stringify(s.raid)})`);
  await waitState(ctx, '끝', (x) => x.mode !== 'raid');
};

// (b2) 다 키운 파티와 끝없는 습격(체력이 아주 세다): 넷의 합동기에서 신수가 떼 속으로 달린다
// 물건: 베개 대포·자명종·선풍기가 놓인 습격. 떼가 다가오면 찍는다.
const gameRaidItems: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => window.__game!.debugProgress({ raidsCleared: 1, levels: { archer_unlock: 1, mage_unlock: 1, house_wall: 1, house_fence: 1, item_pillow: 3, item_clock: 3, item_fan: 3 } }));
  await enterRaid(ctx, 3);
  await page.evaluate(() => window.__game!.debugAutoFire(false));
  await waitState(ctx, '떼가 물건 앞까지 온다', (x) => (x.raid?.nearest ?? 999) < 45 || x.mode !== 'raid');
  await snap(ctx, 'game-raid-items');
  await page.waitForTimeout(1500);
  await snap(ctx, 'game-raid-items-later');
};

const gameRaidUnion: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => { window.__game!.debugGold(1e15); window.__game!.debugBuyAll(); window.__game!.debugProgress({ raidsCleared: 14, unionSeen: true }); });
  await enterRaid(ctx, 4);
  // 먼저 넷의 합동기: 신수가 떼 속으로 달려 나간다
  await waitState(ctx, '떼가 길목을 지난다', (x) => (x.raid?.nearest ?? 999) < 70 || x.mode !== 'raid');
  await page.evaluate(() => { window.__game!.debugFreezeUnion({ beast: 0.75 }); window.__game!.debugFrameDt(1 / 60); });
  for (const k of ['Digit2', 'Digit3', 'Digit4']) await page.keyboard.press(k);
  await page.waitForFunction(() => window.__shotFreeze === true, undefined, { timeout: WAIT_MS, polling: 100 });
  await snap(ctx, 'game-raid-union');
  await page.evaluate(() => { window.__game!.debugFrameDt(null); window.__shotFreeze = false; });
  await frames(ctx, 10);
  await snap(ctx, 'game-raid-union-after');
};

// (c) 파티 넷이 실패: 둘이 집 정리(빗자루질), HUD 슬롯에 남은 초. 정리가 끝나면 '정리 끝!'과 함께 파티로.
// 다 산 파티는 자동 발사가 있어 마당에서 지켜보는 동안 저절로 판을 시작하므로 끈다.
const gameRaidSweep: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  // 고용만 한 파티와 세 번째 습격(2500마리): 동료만으로는 못 막는다
  await page.evaluate((k) => {
    localStorage.setItem(k, JSON.stringify({ version: 1, levels: { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 }, raidsCleared: 2, bestDistance: 250 }));
  }, SAVE_KEY);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await page.evaluate(() => window.__game!.debugAutoFire(false));
  await enterRaid(ctx, 4);
  const r = await waitState(ctx, '습격 끝', (x) => x.mode !== 'raid');
  check(ctx, r.cleanup.classes.length === 2 && r.cleanup.remaining > 55, `넷이면 둘이 집 정리 (${r.cleanup.classes.join(',')}, ${r.cleanup.remaining.toFixed(1)}초)`);
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { cleanup: { classes: string[] } } | null, SAVE_KEY);
  check(ctx, saved?.cleanup.classes.length === 2, '정리 상태가 저장된다');
  await snap(ctx, 'game-raid-sweep-result');
  await closeResultToYard(ctx);
  // 현관을 바라본다(정리하는 둘은 집 현관 양옆)
  await page.evaluate(() => window.__game!.debugBearing(Math.PI));
  const y = await frames(ctx, 6);
  const slots = await page.evaluate(() => [...document.querySelectorAll('.hud-slot')].map((e) => `${(e as HTMLElement).dataset['state']}:${e.querySelector('.hud-slot-sub')?.textContent ?? ''}`));
  const cleaning = slots.filter((x) => x.startsWith('cleaning:'));
  check(ctx, cleaning.length === 2 && cleaning.every((x) => /\d+초$/.test(x)), `HUD 슬롯 둘에 남은 초 (${slots.join(' ')})`);
  check(ctx, y.cleanup.remaining < r.cleanup.remaining, `정리 시간이 실제 시간으로 줄어든다 (${r.cleanup.remaining.toFixed(1)} → ${y.cleanup.remaining.toFixed(1)})`);
  await snap(ctx, 'game-raid-sweep');
  // 정리 끝: 남은 시간을 줄여 끝을 본다
  await page.evaluate(() => window.__game!.debugProgress({ cleanupRemaining: 0.5 }));
  const done = await waitState(ctx, '정리 끝', (x) => x.cleanup.remaining === 0);
  check(ctx, done.mode === 'yard', `정리가 끝날 때 마당 (${done.mode})`);
  check(ctx, done.cleanup.classes.length === 0, '정리가 끝나면 정리 목록이 빈다');
  const after = await page.evaluate(() => [...document.querySelectorAll('.hud-slot')].map((e) => (e as HTMLElement).dataset['state']));
  check(ctx, after.every((x) => x === 'active'), `넷 모두 파티로 복귀 (${after.join(',')})`);
  const saved2 = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { cleanup: { remaining: number } } | null, SAVE_KEY);
  check(ctx, saved2?.cleanup.remaining === 0, '정리 끝도 저장된다');
};

// 엔딩: 노드를 다 산 파티로 정북 만충 → 마왕 처치 → 무너지는 마왕성과 엔딩 패널 → [계속하기]로 마당
const gameEnding: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => { window.__game!.debugGold(1e15); window.__game!.debugBuyAll(); });
  await page.evaluate(() => window.__game!.debugAutoFire(false));
  for (const k of ['Digit2', 'Digit3', 'Digit4']) await page.keyboard.press(k);
  await waitState(ctx, '사방신 합류', s => s.union.joined.length === 3);
  // 결계 파괴와 마왕 소멸 뒤 성이 무너지는 중, 그리고 침실의 결과 패널.
  await page.evaluate(() => window.__game!.debugFreezeAtEnding(6.4));
  const p0 = (await state(page)).playTime;
  const t0 = Date.now();
  await page.evaluate(() => window.__game!.debugFire(0, 1));
  await page.waitForFunction(() => window.__shotFreeze === true, undefined, { timeout: 900_000, polling: 1000 });
  const secs = (Date.now() - t0) / 1000;
  const e = await state(page);
  console.log(`  발사부터 엔딩(+6.4초)까지 실제 ${secs.toFixed(1)}초 (판 sim ${e.simTime?.toFixed(1)}초, 플레이 시간 ${e.playTime.toFixed(1)}초)`);
  check(ctx, e.mode === 'ending' && e.demonLordDefeated, `마왕 처치 → 결과 패널 대신 엔딩 (${secs.toFixed(0)}초)`);
  if (secs > 30) console.log('  참고: 실제 30초를 넘었다(소프트웨어 렌더링의 낮은 프레임 수 때문, 게임 안의 시간은 위 플레이 시간)');
  // 실제 시간 대신 게임 시간으로 잰다: 발사부터 엔딩 시작까지의 플레이 시간(프레임 dt 합)과 판 sim 시간
  const toEnding = e.playTime - p0;
  check(ctx, toEnding <= 30 && (e.simTime ?? 99) <= 30, `발사부터 엔딩까지 게임 시간 30초 이내 (플레이 시간 ${toEnding.toFixed(1)}초, sim ${e.simTime?.toFixed(1)}초)`);
  check(ctx, !e.resultOpen, '무너지는 동안은 패널 없이 마왕성을 비춘다');
  await snapFrozen(ctx, 'game-ending-collapse');
  const p = await waitState(ctx, '침실 엔딩 패널', s => s.resultOpen && s.panel === 'ending');
  const card = await hudText(ctx, '.result-card');
  check(ctx, p.resultOpen && p.panel === 'ending' && card.includes('Runs') && card.includes('Play time') && card.includes('Demon Lord Defeated!'),
    `엔딩 패널: 총 판 수·플레이 시간·[계속하기] (${p.runs}판, ${p.playTime.toFixed(0)}초)`);
  await snap(ctx, 'game-ending');
  await page.waitForTimeout(700);
  await page.keyboard.press('Space');
  const y = await waitState(ctx, '[계속하기]로 마당', (s) => s.mode === 'yard' && !s.suspended);
  check(ctx, y.mode === 'yard' && !y.resultOpen && y.endingTime === null, '계속하기 → 마당, 입력 재개');
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { demonLordDefeated: boolean } | null, SAVE_KEY);
  check(ctx, saved?.demonLordDefeated === true, '마왕 처치가 저장된다(다음부터 엔딩 없음)');
  check(ctx, y.castleCollapse === 1, `계속한 뒤에도 마왕성은 무너진 채 (${y.castleCollapse})`);
  await page.reload({ waitUntil: 'load', timeout: 180_000 });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: 180_000 });
  const re = await state(page);
  check(ctx, re.demonLordDefeated && re.castleCollapse === 1, `새로 고침 뒤에도 무너진 채 (${re.castleCollapse})`);
};

// 인간 성: 새 게임에서 성을 건드린 뒤의 왕국 기사단(막을 수 없다)
const gameKnights: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => { window.__game!.debugBearing(Math.PI); });
  await frames(ctx, 3);
  await snap(ctx, 'game-kingdom-yard');
  await page.evaluate(() => { window.__game!.debugProgress({ foePending: 'knights' }); window.__game!.debugRaidCount(4000); window.__game!.debugFire(Math.PI, 1, -0.26); });
  await untilResult(ctx);
  await page.evaluate(() => window.__game!.debugFrameDt(0.1));
  await deployRaid(ctx);
  await ctx.page.locator('.place-go').click();
  const w = await waitState(ctx, '기사단 경고', (s) => s.raid?.phase === 'warn');
  check(ctx, w.foe === 'knights' && w.raid?.left === 4000, `시험용 기사 4000명 (${w.raid?.left})`);
  await snap(ctx, 'game-knights-warn');
  await waitState(ctx, '기사가 다가온다', (s) => s.raid !== null && (s.raid.nearest ?? 999) < 70);
  await snap(ctx, 'game-knights');
  await waitState(ctx, '습격 끝', (s) => s.mode !== 'raid');
  check(ctx, (await hudText(ctx, '.hud-toast')).includes('The house is a mess'), '초반에는 진다');
};

/** 시간을 손으로 흘리는 장면 도구. 저장을 넣고 다시 연 뒤에 쓴다. */
function stepped(ctx: ScenarioCtx, tag: string) {
  const { page } = ctx;
  /** 그리지 않고 시간만 흘린다. 느린 소프트웨어 렌더링에서는 찍을 한 장만 그린다 */
  const pass = async (seconds: number, step = .05): Promise<void> => {
    await page.evaluate(`new Promise(done => {
      const g = window.__game; let n = ${Math.round(seconds / step)};
      g.debugFrameDt(${step});
      requestAnimationFrame(function tick() { if (n-- > 0) requestAnimationFrame(tick); else { g.debugFrameDt(0); requestAnimationFrame(() => done()); } });
    })`);
  };
  const shoot = async (name: string): Promise<void> => {
    await page.evaluate(`new Promise(done => { const s = window.__game.stage; s.render = function (scene) { s.render = () => {}; Object.getPrototypeOf(s).render.call(s, scene); window.__shotFreeze = true; setTimeout(done, 50); }; })`);
    const path = ctx.file(`${tag}-${name}`);
    await page.screenshot({ path, timeout: 120_000 });
    await page.evaluate('window.__shotFreeze = false');
    console.log(path);
  };
  /** progress를 저장에 넣고 다시 열어, 그리지 않고 시간이 멈춘 마당에서 시작한다 */
  const open = async (progress: Record<string, unknown>): Promise<void> => {
    await page.evaluate(([k, p]) => { localStorage.setItem(k as string, JSON.stringify({ version: 1, runs: 60, sealSeen: true, unionSeen: true, raidSeen: true, ...(p as object) })); }, [SAVE_KEY, progress]);
    await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
    await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 200 });
    await page.evaluate('window.__game.stage.render = () => {}');
    await refusePointerLock(ctx);
    await page.evaluate(() => { const g = window.__game!; g.debugAutoFire(false); g.debugFrameDt(0); });
    await pass(1.5, .1);
  };
  /** 화면 한가운데를 at(sim 좌표를 돌려주는 식)에 맞춘다. off: 위로 벗어나는 각(도) */
  const aim = async (at: string, off = 0, side = 0): Promise<void> => {
    for (let i = 0; i < 4; i++) {
      await page.evaluate(`(() => {
        const g = window.__game, t = ${at}, cam = g.stage.camera, o = g.stage.origin.position, e = cam.matrixWorld.elements;
        const dx = t.wx + o.x - cam.position.x, dy = t.h + o.y - cam.position.y, dz = -t.wy + o.z - cam.position.z;
        const yaw = Math.atan2(dx, -dz) - Math.atan2(-e[8], e[10]), up = Math.atan2(dy, Math.hypot(dx, dz)) - Math.asin(-e[9]);
        g.debugBearing(g.viewBearing + Math.atan2(Math.sin(yaw), Math.cos(yaw)) + ${i === 3 ? side * DEG : 0});
        g.debugPitch(g.pitch + up + ${i === 3 ? off * DEG : 0});
      })()`);
      await pass(.4, .1);
    }
  };
  /** 스페이스를 눌러 ratio만큼 모으고, 때(ready)가 되면 뗀다 */
  const fire = async (ratio: number, ready?: string, before?: () => Promise<void>): Promise<void> => {
    await page.evaluate(r => window.__game!.debugHoldCharge(r), ratio);
    await page.keyboard.down('Space');
    await pass(.3);
    for (let i = 0; ready && i < 400 && !await page.evaluate(ready); i++) await pass(.05);
    await before?.();
    await page.keyboard.up('Space');
    await page.evaluate('window.__game.debugFrameDt(.02)');
    await page.waitForFunction(() => !window.__game!.debugState().charging, undefined, { timeout: WAIT_MS, polling: 10 });
    await page.evaluate(() => { const g = window.__game!; g.debugHoldCharge(null); g.debugFrameDt(0); });
  };
  return { pass, shoot, open, aim, fire };
}

// 숫자키 5로 고양이를 골라 W로 걷는다. 떠날 때, 어슬렁, 총총, 도는 중, 멈춰 서서 앉기까지를 찍는다. SKIN으로 털색을 고른다
const gameCatWalk: Scenario = async (ctx) => {
  const { page } = ctx, { pass, shoot, open } = stepped(ctx, `cat-walk-${process.env.SKIN ?? 'ginger'}`);
  await open({ levels: { sword_root: 5, archer_unlock: 1, mage_unlock: 1 }, bestDistance: 8000, wondersDone: ['bones'], cat: { since: 20, skin: process.env.SKIN ?? 'ginger' } });
  await shoot('0hero');
  await page.keyboard.press('Digit5');
  await pass(5, .05);
  const now = (): Promise<{ pose: string; wx: number; wy: number }> => page.evaluate('(() => { const y = window.__game.yardCat; return { pose: y.body.current, ...y.spot }; })()');
  check(ctx, (await now()).pose === 'sit', '고르고 가만히 두면 앉아 있다');
  const was = await now();
  await page.keyboard.down('KeyW');
  for (const [seconds, name] of [[.35, '1go'], [.12, '1go2'], [.12, '1go3'], [1.6, '2trot'], [.1, '2trot2']] as const) { await pass(seconds, 1 / 60); await shoot(name); }
  const far = await now();
  check(ctx, far.pose === 'walk' && Math.hypot(far.wx - was.wx, far.wy - was.wy) > 15, `W로 ${Math.hypot(far.wx - was.wx, far.wy - was.wy).toFixed(1)}m 걸었다`);
  await page.keyboard.down('KeyD');
  await pass(.5, 1 / 60); await shoot('3turn');
  await page.keyboard.up('KeyD'); await page.keyboard.up('KeyW');
  await pass(.25, 1 / 60); await shoot('4stop');
  await pass(.9, 1 / 60); await shoot('5stand');
  check(ctx, (await now()).pose === 'walk', '멈춘 뒤 잠깐 서 있는다');
  await pass(3, 1 / 60); await shoot('6sit');
  check(ctx, (await now()).pose === 'sit', '그러고는 앉는다');
  await page.keyboard.down('KeyS');
  for (const [seconds, name] of [[.25, '7back'], [.2, '7back2'], [.7, '8face'], [.12, '8face2'], [.12, '8face3']] as const) { await pass(seconds, 1 / 60); await shoot(name); }
  await page.keyboard.up('KeyS');
  await pass(4, .05); await shoot('9sit');
};

/** 세상의 끝: 고양이로 바닷가까지 걸어가면 물가에서 멈추고, 두 지도의 섬 둘레는 바다다. B: 방위(도) */
const gameShore: Scenario = async (ctx) => {
  const { page } = ctx, { pass, shoot, open } = stepped(ctx, 'shore'), b = Number(process.env.B ?? 160) * Math.PI / 180;
  await open({ levels: { sword_root: 5, archer_unlock: 1, mage_unlock: 1 }, bestDistance: 10000, wondersDone: ['bones'], cat: { since: 20, skin: 'ginger' } });
  await page.evaluate(b => window.__game!.debugBearing(b), b);
  await page.keyboard.press('Digit5');
  await pass(1, .05);
  await page.evaluate(`window.__game.yardCat.settle(${Math.sin(b) * 10085}, ${Math.cos(b) * 10085})`);
  await pass(.5, .05); await shoot('0beach');
  await page.keyboard.down('KeyW');
  await pass(9, .05);
  await page.keyboard.up('KeyW');
  await shoot('1water');
  const at = await page.evaluate('(() => { const { wx, wy } = window.__game.yardCat.spot; return Math.hypot(wx, wy); })()') as number;
  check(ctx, at > 10060 && at < 10250, `물가에서 멈춘다 (${at.toFixed(0)}m)`);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Minus');
  await pass(.2, .05); await shoot('2minimap');
  // 지도를 열면 게임이 멈추므로 시간을 흘리지 않고 바로 찍는다
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(800);
  await page.screenshot({ path: ctx.file('shore-3map'), timeout: 120_000 });
};

/** 고양이로 들판에 서면 둘레의 몬스터가 놀고, 놀라고, 달아난다. AT: 세울 거리(m) */
const gameCatField: Scenario = async (ctx) => {
  const { page } = ctx, { pass, shoot } = stepped(ctx, 'cat-field');
  await page.evaluate(k => localStorage.setItem(k, JSON.stringify({ version: 1, levels: { sword_root: 5, archer_unlock: 1, mage_unlock: 1 }, runs: 60, bestDistance: 8000, wondersDone: ['bones'], sealSeen: true, unionSeen: true, raidSeen: true, cat: { since: 20, skin: 'ginger' } })), SAVE_KEY);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 200 });
  await page.evaluate('window.__game.stage.render = () => {}');
  await refusePointerLock(ctx);
  await page.evaluate(() => { const g = window.__game!; g.debugAutoFire(false); g.debugFrameDt(0); g.debugBearing(0); });
  await pass(1, .1);
  await page.keyboard.press('Digit5');
  await pass(1, .1);
  const moods = (): Promise<string> => page.evaluate(`(() => { const n = {}; for (const c of window.__game.life.values()) { const k = c.mood === 'calm' ? c.pose : c.mood; n[k] = (n[k] ?? 0) + 1; } return JSON.stringify(n); })()`);
  for (const at of (process.env.AT ?? '900,2500,5200').split(',').map(Number)) {
    await page.evaluate(`window.__game.yardCat.settle(60, ${at})`);
    await pass(.3); await shoot(`${at}-0`);
    await pass(.4); await shoot(`${at}-1`);
    await pass(3); await shoot(`${at}-2rest`);
    console.log(`  ${at}m`, await moods());
    await page.keyboard.down('KeyW');
    await pass(2.6); await shoot(`${at}-3walk`);
    await page.keyboard.up('KeyW');
  }
  await page.evaluate(() => window.__game!.debugHoldCharge(1));
  await page.keyboard.down('Space');
  await pass(.6); await shoot('charge');
  await page.keyboard.up('Space');
};

// 번 돈이 보이는 모습: 풀차지로 쏘고 날아가는 동안과 끝난 뒤, 마당에서 짧게 쏠 때
const gameGold: Scenario = async (ctx) => {
  const { page } = ctx, { pass, shoot, open, fire } = stepped(ctx, 'gold');
  await open({ levels: { sword_root: 5, archer_unlock: 1, mage_unlock: 1 }, bestDistance: 8000, gold: 3000, cat: { since: 20, skin: 'ginger' } });
  const read = (): Promise<string> => page.evaluate(`(() => { const g = window.__game, e = document.querySelector('.hud-gain'); return g.debugState().mode + ' 보유 ' + document.querySelector('.hud-gold-text').textContent + ' (실제 ' + Math.round(g.progress.gold) + ') 번 돈 ' + (e.classList.contains('hud-off') ? '없음' : e.textContent + ' 열기 ' + e.dataset.heat) + ' 금화 ' + g.coins.flow.coins.length; })()`);
  await fire(.3);
  let t = 0;
  for (const at of [.4, .8, 1.4]) { await pass(at - t, .025); t = at; console.log(' 짧게', at, await read()); await shoot(`tap${at}`); }
  await pass(5, .05);
  await fire(1);
  t = 0;
  for (const at of [.8, 1.4, 2.2, 3.2, 4.5, 6, 8, 10]) { await pass(at - t, .025); t = at; console.log(' 가득', at, await read()); await shoot(`full${at}`); }
};

// 거인의 고양이가 대검을 물고 네 번 뛴 뒤 걸어와 내려놓는다
const gameCatGift: Scenario = async (ctx) => {
  const { page } = ctx, { pass, shoot, open } = stepped(ctx, 'cat-gift');
  await open({ levels: { sword_root: 5, archer_unlock: 1, mage_unlock: 1 }, bestDistance: 8000, wondersDone: ['bones'], cat: { since: 20, skin: 'ginger' } });
  await page.evaluate('window.__game.catGift = true');
  let t = 0;
  for (const at of [.25, .75, 1.25, 1.75, 2.3, 3.2, 4.4, 5.6]) {
    await pass(at - t, .025); t = at;
    console.log(`  ${at}s`, await page.evaluate('(() => { const c = window.__game.giantCat; return `${c.state} 집에서 ${Math.hypot(c.at.x, c.at.z).toFixed(0)}m 높이 ${c.at.y.toFixed(0)} 빠르기 ${c.speed.toFixed(1)}`; })()'));
    await shoot(at.toFixed(2));
  }
};

// 함께 사는 고양이를 숫자키 5로 골라 스페이스로 모아 달린다. HOPS=1이면 짧게 눌러 폴짝, BEARING(도)으로 쏠 쪽, AT(초,초..)으로 찍을 때를 고른다
const gameCatRun: Scenario = async (ctx) => {
  const { page } = ctx, hop = process.env.HOPS === '1', tag = process.env.TAG ?? (hop ? 'hop' : 'run');
  const { pass, shoot } = stepped(ctx, `cat-${tag}`);
  await page.evaluate(([k, skin]) => {
    localStorage.setItem(k, JSON.stringify({ version: 1, levels: { sword_root: 5, archer_unlock: 1, mage_unlock: 1 }, runs: 60, bestDistance: 8000, wondersDone: ['bones'], sealSeen: true, unionSeen: true, raidSeen: true, cat: { since: 20, skin } }));
  }, [SAVE_KEY, process.env.SKIN ?? 'ginger']);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 200 });
  await page.evaluate('window.__game.stage.render = () => {}');
  await refusePointerLock(ctx);
  await page.evaluate(b => { const g = window.__game!; g.debugAutoFire(false); g.debugFrameDt(0); if (b !== null) g.debugBearing(b); }, process.env.BEARING ? Number(process.env.BEARING) * DEG : null);
  await pass(2, .1);
  check(ctx, await visible(ctx, '.hud-slot-cat'), '고양이 칸이 보인다');
  // 고르면 카메라가 고양이 뒤로 가고, 영웅처럼 걷고 돌아선다
  await shoot('0a-hero');
  await page.keyboard.press('Digit5');
  await pass(.3); await shoot('0b-pick');
  await pass(1.5, .1);
  const facing = await page.evaluate('window.__game.aim') as number;
  const spot = (): Promise<{ wx: number; wy: number; x: number; y: number }> => page.evaluate('(() => { const g = window.__game; return { ...g.yardCat.spot, x: g.x, y: g.y }; })()');
  for (const [key, name] of [['KeyW', 'front'], ['KeyD', 'right'], ['KeyS', 'back']] as const) {
    const was = await spot();
    await page.keyboard.down(key);
    await pass(1, .05); await shoot(`0c-${name}`);
    await page.keyboard.up(key);
    const now = await spot();
    check(ctx, Math.hypot(now.wx - was.wx, now.wy - was.wy) > 5 && now.x === was.x && now.y === was.y, `${key}: 고양이가 ${Math.hypot(now.wx - was.wx, now.wy - was.wy).toFixed(1)}m 걷고 영웅은 그대로다`);
    await pass(.5, .05);
  }
  await page.evaluate(b => window.__game!.debugBearing(b), facing + Math.PI);
  await pass(1.2, .05); await shoot('0d-around');
  if (!process.env.HOUSE) await page.evaluate(b => window.__game!.debugBearing(b), facing);
  await pass(2, .05);
  check(ctx, await page.evaluate(() => document.querySelector('.hud-slot-cat')?.classList.contains('main') === true), '숫자키 5로 고른다');
  const before = await state(page);
  await page.evaluate(h => window.__game!.debugHoldCharge(h), hop ? .5 : 1);
  await page.keyboard.down('Space');
  await pass(.5);
  await shoot('1wiggle');
  await pass(.15);
  await shoot('1wiggle2');
  await page.keyboard.up('Space');
  await page.waitForFunction(() => window.__game!.debugState().mode === 'run', undefined, { timeout: WAIT_MS, polling: 20 });
  await page.evaluate(() => window.__game!.debugHoldCharge(null));
  let t = 0;
  for (const at of (process.env.AT ?? (hop ? '.25,.45,.7,1.1' : '.3,.6,1,1.6,3,4.6,5.5,6,6.6,7.2')).split(',').map(Number)) {
    await pass(at - t);
    t = at;
    const s = await state(page);
    const cat = await page.evaluate('(() => { const g = window.__game, c = g.run && g.run.sim.cat; return c ? `x ${c.x.toFixed(1)} 꺾기 ${g.steer.toFixed(3)} 몸 ${g.yardCat.body?.group.visible}` : ""; })()');
    const solid = await page.evaluate(`(() => { const g = window.__game, n = { 입체: 0, 평면: 0, 나무입체: 0, 나무평면: 0 };
      g.stage.origin.traverse(o => { if (!o.isInstancedMesh || !o.visible) return; const f = o.name.endsWith('-far') || o.name.endsWith('-lite'); if (o.name.startsWith('field-')) n[f ? '평면' : '입체'] += o.count; else if (o.name.startsWith('prop-')) n[f ? '나무평면' : '나무입체'] += o.count; });
      return JSON.stringify(n); })()`);
    console.log('   ', solid);
    console.log(`  ${at}s ${cat} ${s.mode} 거리 ${Math.round(s.lead ?? 0)} 처치 ${s.kills} 골드 ${Math.round(s.runGold ?? 0)}`);
    await shoot(`2t${at.toFixed(2)}`);
  }
  for (let i = 0; i < 40 && (await state(page)).mode !== 'yard'; i++) await pass(.5);
  const y = await state(page);
  check(ctx, y.mode === 'yard', '마당으로 돌아온다');
  check(ctx, y.gold > before.gold, `골드를 벌었다 (${Math.round(before.gold)} → ${Math.round(y.gold)})`);
  check(ctx, y.best === before.best, '최고 기록은 그대로다');
  await pass(1.5);
  await shoot('3home');
  // 멈춘 자리에 남아 거기서 걷고, 영웅을 고르면 그 영웅으로 바뀌며 집으로 돌아온다
  const far = async (): Promise<number> => { const c = await spot(); return Math.hypot(c.wx, c.wy); };
  const there = await far();
  check(ctx, hop || there > 1000, `달려간 자리에 남는다 (집에서 ${there.toFixed(0)}m)`);
  await page.keyboard.down('KeyD');
  await pass(1.2, .05); await shoot('3walk');
  await page.keyboard.up('KeyD');
  await page.evaluate(b => window.__game!.debugBearing(b), facing + 2);
  await pass(1, .05); await shoot('3turn');
  await page.keyboard.press('Digit2');
  await pass(.4, .05);
  await pass(.8, .05);
  await shoot('4hero');
  await pass(4, .05);
  await shoot('4later');
  check(ctx, await far() < 80 && await page.evaluate('window.__game.party.main') === 'archer', `궁수를 누르면 궁수로 바뀌고 고양이는 집에 온다 (${(await far()).toFixed(0)}m)`);
  // 멀리 나가 있을 때 습격이 와도 집으로 돌아온다
  await page.keyboard.press('Digit5');
  await pass(.5);
  await page.evaluate('window.__game.yardCat.settle(1500, 2500)');
  await pass(.5);
  // 습격이 오면 고양이 칸이 사라지고, 5를 눌러도 아무 일이 없다
  await page.evaluate(() => window.__game!.debugProgress({ raidPending: true }));
  for (let i = 0; i < 30 && (await state(page)).mode !== 'raid'; i++) await pass(.5);
  check(ctx, (await state(page)).mode === 'raid', '습격이 온다');
  check(ctx, await far() < 80 && !await page.evaluate('window.__game.onCat'), '습격이 오면 멀리 있던 고양이도 집에 온다');
  await page.keyboard.press('Digit5');
  await pass(.5);
  check(ctx, !(await visible(ctx, '.hud-slot-cat')), '습격 때는 고양이 칸이 없다');
  await shoot('4raid');
};

// 영웅 하나의 가득 모은 공격이 마왕성 결계에 막히는 장면. HERO=sword|archer|mage, SEEN=1이면 두 번째 이후, AT=닿은 뒤 찍을 초들(음수는 닿기 전 판)
const gameCastleSolo: Scenario = async (ctx) => {
  const { page } = ctx, hero = process.env.HERO ?? 'sword', seen = process.env.SEEN === '1', mate = process.env.MATE, weak = process.env.WEAK === '1', tag = `castle-${hero}${mate ? '-' + mate : ''}${weak ? '-weak' : ''}${seen ? '-again' : ''}`;
  const pass = async (seconds: number, step = .05): Promise<void> => {
    await page.evaluate(`new Promise(done => {
      const g = window.__game; let n = ${Math.max(1, Math.round(seconds / step))};
      g.debugFrameDt(${step});
      requestAnimationFrame(function tick() { if (n-- > 0) requestAnimationFrame(tick); else { g.debugFrameDt(0); requestAnimationFrame(() => done()); } });
    })`);
  };
  const shoot = async (name: string): Promise<void> => {
    await page.evaluate(`new Promise(done => { const s = window.__game.stage; s.render = function (scene) { s.render = () => {}; Object.getPrototypeOf(s).render.call(s, scene); window.__shotFreeze = true; setTimeout(done, 50); }; })`);
    const path = ctx.file(`${tag}-${name}`);
    await page.screenshot({ path, timeout: 120_000 });
    await page.evaluate('window.__shotFreeze = false');
    console.log(path);
  };
  await frames(ctx, 2);
  await page.evaluate('window.__game.stage.render = () => {}');
  await page.evaluate(([cls, again, mate]) => {
    const g = window.__game! as unknown as { pick: { press(...a: unknown[]): unknown }; stats: unknown; unionLeader: unknown; progress: { sealSeen: boolean; bestDistance: number }; debugGold(n: number): void; debugBuyAll(): number; debugAutoFire(on: boolean): void; debugMain(c: string): boolean; debugFire(b: number, r: number): boolean };
    g.debugGold(1e15); g.debugBuyAll(); g.debugAutoFire(false); g.debugMain(cls as string);
    g.progress.sealSeen = again as boolean; g.progress.bestDistance = 9000;
    if (mate) g.pick.press(mate, g.progress, g.stats, g.unionLeader);
    g.debugFire(0, 1);
  }, [hero, seen, mate] as const);
  const met = (): Promise<boolean> => page.evaluate('(() => { const g = window.__game; return !!g.finale || !!g.run?.sim.finished || g.flow.mode === "yard"; })()');
  const far = (): Promise<number> => page.evaluate('window.__game.run?.sim.projectiles[0]?.d ?? 0');
  const fly = process.env.FLY === '1' ? [8300, 9000, 9500] : [];
  for (let i = 0; i < 1200 && !(await met()); i++) {
    if (weak) await page.evaluate('for (const m of window.__game.run?.sim.monsters ?? []) if (m.type === "barrier") m.hp = m.maxHp = 1e200');
    const near = fly.length > 0 && await far() > 7000;
    await pass(near ? .01 : .05, near ? .01 : .025);
    if (near && await far() >= fly[0]) { fly.shift(); await shoot('fly' + fly.length); }
  }
  check(ctx, await page.evaluate('!!window.__game.finale'), '마왕성 결계에 막히는 장면이 시작된다');
  let t = 0;
  for (const at of (process.env.AT ?? (seen ? '.05,.2,.4,.6,.72,.95,1.4,2' : '.05,.2,.4,.6,.72,.95,1.4,2,3')).split(',').map(Number)) {
    await pass(at - t, .025);
    t = at;
    console.log('  ', await page.evaluate('JSON.stringify([window.__game.flow.mode, window.__game.finale?.time ?? null, document.querySelector(".hud-toast")?.textContent])'));
    await shoot(at.toFixed(2));
  }
};

// 다 키운 파티로 정남 → 인간 성이 무너지고, 무너진 채로 남는다
const gameCastleFall: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => { const g = window.__game!; g.debugGold(1e15); g.debugBuyAll(); g.debugAutoFire(false); g.debugFreezeAtEnding(0.1); g.debugFire(Math.PI, 1); });
  await page.waitForFunction(() => window.__shotFreeze === true, undefined, { timeout: 500_000, polling: 1000 });
  await snapFrozen(ctx, 'game-castle-fall0');
  await page.evaluate(() => window.__game!.debugFreezeAtEnding(2.6));
  await page.waitForFunction(() => window.__shotFreeze === true, undefined, { timeout: WAIT_MS, polling: 1000 });
  await snapFrozen(ctx, 'game-castle-fall1');
  const pl = await deployRaid(ctx);
  check(ctx, pl.foe === 'allKnights', '모든 기사단');
  await placeParty(ctx);
  await page.evaluate(() => window.__game!.debugFrameDt(0.1));
  await waitState(ctx, '기사가 다가온다', (s) => s.mode !== 'raid' || (s.raid?.nearest ?? 999) < 85);
  await snap(ctx, 'game-knights-all');
  await page.evaluate(() => { window.__game!.debugFrameDt(null); window.__game!.debugRaidSpeed(8); });
  const y = await waitState(ctx, '마당으로', (s) => s.mode === 'yard');
  check(ctx, y.humanCollapse === 1, `무너진 채 (${y.humanCollapse})`);
};

// 볼거리 이벤트(WONDER=세계수·굴·용·뼈 가운데 하나): HURT=1이면 건드리기만
const gameWonder: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  const id = process.env.WONDER ?? 'tree', at = Number(process.env.AT ?? 1.1);
  const { x, y } = GAME_DATA.wonders.find(w => w.id === id)!;
  await page.evaluate(([lv]) => {
    const g = window.__game!;
    g.debugGold(1e15);
    if (lv === 0) g.debugBuyAll();
    g.debugAutoFire(false);
  }, [0]);
  await page.evaluate(([b, t, r]) => { const g = window.__game!; g.debugFreezeAtEnding(t); g.debugFire(b, r); }, [Math.atan2(x, y - 11.5), at, 1]);
  await page.waitForFunction(() => window.__shotFreeze === true, undefined, { timeout: 500_000, polling: 500 });
  await snapFrozen(ctx, `game-wonder-${id}`);
  const s = await waitState(ctx, '마당으로', (k) => k.mode === 'yard');
  check(ctx, id === 'tree' || s.wondersDone.includes(id), `${id} 끝남 (${s.wondersDone.join(',')})`);
};
// 세계수의 왕벌: 겨눈 채 스페이스를 떼면 맞고, 빗나가거나 다른 영웅이면 안 맞는다. ONLY=hit,queen.. 로 일부만
const gameBees: Scenario = async (ctx) => {
  const { page } = ctx, { pass, shoot, open, aim, fire } = stepped(ctx, 'bees'), only = process.env.ONLY?.split(',');
  const base = { levels: { sword_root: 5, archer_unlock: 1, mage_unlock: 1 }, bestDistance: 4000 }, want = (k: string): boolean => !only || only.includes(k);
  const saved = (): Promise<{ bees?: number; wondersDone: string[]; gold: number }> => page.evaluate('(() => { const p = window.__game.progress; return { bees: p.bees, wondersDone: [...p.wondersDone], gold: p.gold }; })()');
  const spot = (id: number): string => `g.swarm.spots.find(b => b.id === ${id})`, rests = (id: number): string => `(() => { const g = window.__game, b = ${spot(id)}; return b.resting; })()`;
  /** 숫자키를 두 번 눌러 주인공으로 세운다 */
  const lead = async (key: string): Promise<void> => { for (let i = 0; i < 4 && ((await state(page)).main !== (key === 'Digit2' ? 'archer' : 'mage') || (await state(page)).union.joined.length); i++) { await page.keyboard.press(key); await page.keyboard.press(key); await pass(1.5, .1); } check(ctx, (await state(page)).union.joined.length === 0 && (await state(page)).main === (key === 'Digit2' ? 'archer' : 'mage'), '주인공을 바꿨다'); };
  /** 멈춘 벌을 겨눈다: 벌은 시간이 흐르는 만큼만 움직이므로, 겨누는 동안 묶어 둔다 */
  const track = async (id: number, off = 0, side = 0): Promise<void> => {
    await page.evaluate(`{ const g = window.__game; g.swarm.step = () => {}; }`);
    await aim(spot(id), off, side);
  };
  const free = (): Promise<unknown> => page.evaluate('delete window.__game.swarm.step');
  const home = async (): Promise<void> => { for (let i = 0; i < 60 && (await state(page)).mode !== 'yard'; i++) await pass(.5); await pass(.5); };
  if (want('hit')) {
    await open(base);
    await lead('Digit2');
    await aim(spot(1));
    await shoot('0yard');
    const before = await saved();
    await fire(1, rests(1), async () => { await track(1); await shoot('1aim'); });
    check(ctx, await page.evaluate(() => !!document.querySelector('.hud-crosshair.on-box')), '벌에 닿으면 조준점이 바뀐다');
    await free();
    for (const [name, sec] of [['2launch', .35], ['3fly', .8], ['3fly2', .5]] as const) { await pass(sec); await shoot(name); }
    for (let i = 0; i < 200 && (await saved()).bees === undefined; i++) await pass(.05);
    check(ctx, (await saved()).bees === 2, '겨눈 벌이 떨어진다');
    for (const [name, sec] of [['4hit', .05], ['4hit2', .3], ['4hit3', .6], ['4hit4', .9], ['4hit5', .6]] as const) { await pass(sec); await shoot(name); }
    await home();
    const after = await saved();
    check(ctx, after.gold - before.gold >= 1224, `골드 (${Math.round(after.gold - before.gold)})`);
    await shoot('5home');
  }
  // 줄기를 곧장 겨눈 땅 공격은 막히지 않고 지나간다
  if (want('through')) {
    const nodes = await page.evaluate('Object.fromEntries(window.__game.data.nodes.map(n => [n.id, n.maxLevel]))') as Record<string, number>;
    await open({ ...base, levels: nodes, autoFireOff: true });
    await page.evaluate(b => { const g = window.__game!; g.debugMain('archer'); g.debugBearing(b); g.debugPitch(0); }, wonderBearing('tree'));
    await pass(1, .1);
    await fire(1);
    for (const at of [2100, 2700, 3080, 3500]) {
      for (let i = 0; i < 400 && ((await state(page)).lead ?? 9e9) < at; i++) await pass(.05);
      await shoot(`Athrough${at}`);
    }
    check(ctx, ((await state(page)).lead ?? 0) > 3400, '나무를 지나간다');
  }
  if (want('miss')) {
    await open(base);
    await lead('Digit2');
    await fire(1, rests(0), async () => { await track(0, 5); });
    await free();
    await pass(.9);
    await shoot('6miss');
    await home();
    check(ctx, (await saved()).bees === undefined, '빗나가면 그대로다');
  }
  if (want('mage')) {
    await open(base);
    await lead('Digit3');
    await fire(1, rests(0), async () => { await track(0); });
    await free();
    await pass(.3);
    await shoot('7mage');
    await home();
    check(ctx, (await saved()).bees === undefined, '마법으로는 안 떨어진다');
  }
  if (want('short')) {
    await open(base);
    await lead('Digit2');
    await fire(.6, rests(0), async () => { await track(0); });
    await free();
    await pass(3);
    check(ctx, (await saved()).bees === undefined, '덜 모은 화살로는 안 떨어진다');
  }
  if (want('far')) {
    await open({ ...base, bestDistance: 2000 });
    await lead('Digit2');
    await fire(1, rests(0), async () => { await track(0); });
    await free();
    await pass(.3);
    await home();
    check(ctx, (await saved()).bees === undefined, '못 미친다');
  }
  if (want('queen')) {
    await open({ ...base, bees: 7 });
    await lead('Digit2');
    await fire(1, rests(3), async () => { await track(3); await shoot('8queen'); });
    await free();
    for (let i = 0; i < 200 && !(await saved()).wondersDone.includes('tree'); i++) await pass(.05);
    await pass(.5);
    await shoot('8queen2');
    await pass(2.6);
    for (const [name, sec] of [['9cheer', .2], ['9cheer2', .9], ['9cheer3', 1]] as const) { await pass(sec); await shoot(name); }
    check(ctx, (await saved()).wondersDone.includes('tree'), '여왕벌까지 떨어지면 끝난다');
    await home();
    await shoot('9home');
    check(ctx, await page.evaluate('window.__game.swarm.spots.length === 0') as boolean, '벌이 더 나오지 않는다');
  }
};

// 거인의 뼈는 검사의 풀차지에만 고양이가 깬다. 다른 영웅이면 귀만 쫑긋한다
const gameBonesDoze: Scenario = async (ctx) => {
  const { page } = ctx, { pass, shoot, open, fire } = stepped(ctx, 'bones');
  const nodes = await page.evaluate('Object.fromEntries(window.__game.data.nodes.map(n => [n.id, n.maxLevel]))') as Record<string, number>;
  for (const main of ['archer', 'sword'] as const) {
    await open({ levels: nodes, bestDistance: 9000, autoFireOff: true });
    await page.evaluate(([m, b]) => { window.__game!.debugMain(m); window.__game!.debugBearing(b); window.__game!.debugPitch(0); }, [main, wonderBearing('bones')] as const);
    await pass(1, .1);
    await fire(1);
    const hit = (): Promise<boolean> => page.evaluate('(() => { const r = window.__game.run; return !r || !!r.dozing && r.sim.finished || r.catT !== undefined; })()');
    for (let i = 0; i < 400 && !await hit(); i++) await pass(.1);
    for (const at of ['1', '2', '3']) { await pass(.45); await shoot(`${main}${at}`); }
    for (let i = 0; i < 40 && (await state(page)).mode === 'run'; i++) await pass(.5);
    const woke = await page.evaluate('window.__game.progress.wondersDone.includes("bones")');
    check(ctx, woke === (main === 'sword'), `${main}: 고양이가 ${woke ? '깼다' : '잔다'}`);
    for (const at of ['4come', '5bite', '6give', '7give', '8poof', '9small', '9small2']) { await pass(.8); await shoot(`${main}${at}`); }
  }
};

// 마당 조정: 영웅이 서 있는 곳에서 이어 조종하기, 굵은 화살
const gameTweaks: Scenario = async (ctx) => {
  const { page } = ctx, { pass, shoot, open, fire } = stepped(ctx, 'tweak');
  const nodes = await page.evaluate('Object.fromEntries(window.__game.data.nodes.map(n => [n.id, n.maxLevel]))') as Record<string, number>;
  await open({ levels: nodes, bestDistance: 9000, autoFireOff: true });
  await pass(3, .1);
  const spots = (): Promise<any> => page.evaluate('(() => { const g = window.__game; return { x: g.x, y: g.y, main: g.party.main, at: Object.fromEntries(g.party.heroSpots([]).map(h => [h.cls, [h.wx, h.wy]])) }; })()');
  await shoot('1before');
  const was = await spots();
  for (let i = 0; i < 6 && (await spots()).main !== 'archer'; i++) { await page.keyboard.press('Digit2'); await page.keyboard.press('Digit2'); await pass(.02, .02); }
  const now = await spots(), far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  check(ctx, now.main === 'archer' && far([now.x, now.y], was.at.archer) < .6 && far(now.at[was.main], [was.x, was.y]) < .6, `궁수 자리로 갔다 (${far([now.x, now.y], [was.x, was.y]).toFixed(1)}m 옮김, 옛 주인공은 ${far(now.at[was.main], [was.x, was.y]).toFixed(2)}m)`);
  await shoot('2swap');
  await pass(1);
  await shoot('3after');
  await page.evaluate(() => window.__game!.debugPitch(0));
  await fire(.3);
  for (let i = 0; i < 60 && !await page.evaluate('window.__game.companionShots.some(p => p.cls === "archer" && p.d > 12)'); i++) await pass(.02, .02);
  await shoot('4tap');
  await pass(2, .1);
};

// 아주 빠르게 연타한다(진짜 마우스 누르기·떼기). 누른 만큼 공격이 나가야 한다. MAIN, LEVELS(json), GAP(초), CLICKS
const gameTapRapid: Scenario = async (ctx) => {
  const { page } = ctx, { pass, shoot, open } = stepped(ctx, 'tap-rapid');
  const gaps = (process.env.GAP ?? '.08,.15,0').split(',').map(Number), clicks = Number(process.env.CLICKS ?? 12);
  await open({ levels: JSON.parse(process.env.LEVELS ?? '{"sword_root":1}'), bestDistance: 900, main: process.env.MAIN ?? 'sword' });
  await page.mouse.move(640, 300);
  for (const gap of gaps) {
    await pass(8, .05);
    const count = (): Promise<{ shots: number; flying: number }> => page.evaluate('(() => { const g = window.__game; return { shots: g.shotNo, flying: g.stowed.length }; })()');
    const from = (await count()).shots, log: number[] = [];
    for (let i = 0; i < clicks; i++) {
      await page.mouse.down(); if (gap) await pass(gap * .4, 1 / 60);
      await page.mouse.up(); if (gap) await pass(gap * .6, 1 / 60);
      const now = await count(); log.push(now.shots - from);
      if (i === 7 && gap === gaps[0]) await shoot('mid');
    }
    if (!gap) await pass(.4, 1 / 60);      // 한 프레임 사이에 몰아서 누른 경우
    let empty = 0;
    while ((await count()).flying && empty < 12) { await pass(.25, .05); empty += .25; }
    const fired = (await count()).shots - from, mode = (await state(page)).mode;
    check(ctx, fired === clicks && mode === 'yard', `${gap}초마다 ${clicks}번 → ${fired}발 (${log.join(' ')}), 다 떨어지기까지 ${empty}초, ${mode}`);
  }
};

// 짧게 쏜 공격은 실제로 날고 있는 자리에 그려지고, 끝나면 함께 사라진다. 땅으로 셋, 하늘로 하나, 용에게 하나
const gameTap: Scenario = async (ctx) => {
  const { page } = ctx, { pass, shoot, open, aim, fire } = stepped(ctx, 'tap');
  for (const [name, main] of [['sword', 'sword'], ['archer', 'archer'], ['mage', 'mage'], ['sky', 'archer'], ['dragon', 'archer']] as const) {
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) continue;
    const ground = name !== 'sky' && name !== 'dragon', dragon = name === 'dragon' ? { t: 14, hp: 1 } : undefined;
    await open({ levels: { sword_root: 1, archer_unlock: 1, mage_unlock: 1 }, bestDistance: dragon ? 4000 : 60, autoFireOff: true, dragon });
    await page.evaluate(([m, weak, d]) => {
      const g = window.__game as any, full = g.partyStats.bind(g);
      g.debugMain(m); g.debugPitch(0);
      if (d) g.debugProgress({ dragon: d });
      // 몇 마리 못 가서 힘이 다하는 약한 공격
      if (weak) g.partyStats = (p: any) => { const t = full(p); return { ...t, [m as string]: { ...t[m as string], power: t[m as string].power * (m === 'mage' ? .01 : .05) } }; };
    }, [main, ground, dragon] as const);
    await pass(.5);
    if (name === 'sky') { await page.evaluate(() => window.__game!.debugPitch(.5)); await pass(.4, .1); }
    if (dragon) await aim('(() => { const { at } = g.world.wonders.dragon; return { wx: at.x, wy: -at.z, h: at.y }; })()');
    await fire(.3);
    let gap = 0, seen = 0, drawn = 0, ghost = 0;
    for (let i = 0; i < 1500; i++) {
      const s = await page.evaluate(() => {
        const g = window.__game as any, x = g.stowed.find((y: any) => y.run.fromYard);
        if (!x) return null;
        const p = x.run.sim.projectiles[0], c = p && g.companionShots.find((q: any) => q.id === g.companionIds.get(x.run.sim)?.get(p.id));
        return { live: !!p?.alive, over: x.run.sim.finished, d: p?.d ?? 0, at: c ? c.d as number : null };
      });
      if (!s || s.over) { if (s?.at != null) ghost++; if (s) seen = s.d; break; }
      if (s.at !== null) { if (!s.live) ghost++; gap = Math.max(gap, Math.abs(s.at - s.d)); if (s.at > 25 && drawn <= 25) await shoot(`${name}1fly`); if (s.at > 100 && drawn <= 100) await shoot(`${name}2far`); drawn = s.at; }
      await pass(.02, .02);
    }
    await pass(.04, .02);
    await shoot(`${name}3gone`);
    check(ctx, drawn > 0 && gap < 1.5 && !ghost, `${name}: 공격은 ${seen.toFixed(0)}m에서 끝, 이펙트는 ${drawn.toFixed(0)}m까지, 어긋남 ${gap.toFixed(2)}m`);
    if (dragon) { await pass(1.5); check(ctx, await page.evaluate('window.__game.progress.dragon.hp < 1') as boolean, '짧은 화살이 용에게 닿았다'); }
  }
};

// 날아오는 용은 겨누고 쏘아야 맞는다
const gameDragonAim: Scenario = async (ctx) => {
  const { page } = ctx, { pass, shoot, open, aim, fire } = stepped(ctx, 'dragon');
  const at = '(() => { const { at, span } = g.world.wonders.dragon; return { wx: at.x, wy: -at.z, h: at.y, span }; })()';
  const hp = (): Promise<number> => page.evaluate('window.__game.progress.dragon ? window.__game.progress.dragon.hp : 0');
  const home = async (): Promise<void> => { for (let i = 0; i < 60 && (await state(page)).mode !== 'yard'; i++) await pass(.25); await pass(.3); };
  for (const [name, t, off, side, hit] of [['on', 14, 0, 0, true], ['low', 14, -14, 0, false], ['side', 14, 0, 20, false], ['early', 2, 0, 0, true]] as const) {
    await open({ levels: { sword_root: 5, archer_unlock: 1 }, bestDistance: 4000, dragon: { t, hp: 1 } });
    await page.evaluate(d => window.__game!.debugProgress({ dragon: d }), { t, hp: 1 });
    await pass(.5);
    // 겨누는 동안 용을 세워 둔다
    await aim(at, off, side);
    const aimed = await page.evaluate('window.__game.aimsAtDragon()');
    check(ctx, aimed === hit, `${name}: 조준점이 용에 ${hit ? '닿았다' : '안 닿았다'}`);
    await shoot(`${name}1`);
    await fire(1);
    await pass(1.4);
    await shoot(`${name}2`);
    await home();
    check(ctx, (await hp() < 1) === hit, `${name}: 용의 체력 ${(await hp()).toFixed(3)}`);
  }
};
// 깨어난 용이 집으로 날아와 불을 뿜고, 집이 그을린 채 청소로 이어진다
const gameDragonRaid: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => { const g = window.__game!; g.debugAutoFire(false); g.debugProgress({ dragon: { t: 48, hp: .6 } }); });
  await frames(ctx, 8);
  await snap(ctx, 'game-dragon-flight');
  const down = await waitState(ctx, '집이 탄다', (s) => s.cleanup.classes.length > 0);
  check(ctx, !down.wondersDone.includes('dragon'), '놓친 용은 둥지로 돌아간다');
  await waitState(ctx, '마당으로', (s) => s.mode === 'yard');
  await snap(ctx, 'game-dragon-burnt');
};

/** 드워프 야영지에 실제 키로 쏜다. DONE: 이미 이사 갔다, HERO: 쏘는 영웅 번호(1..4), UNION: 함께 부를 숫자키들, AT: 불이 닿은 뒤 찍을 때, YARD: 마당에서 찍을 때 */
const gameCamp: Scenario = async (ctx) => {
  const { page } = ctx, moved = !!process.env.DONE, hero = process.env.HERO ?? '3', union = process.env.UNION ?? '', tag = process.env.TAG ?? `camp-${hero}${union}`, fire = !moved && (hero === '3' || union.includes('3'));
  const pass = async (seconds: number, step = .05): Promise<void> => {
    await page.evaluate(`new Promise(done => {
      const g = window.__game; let n = ${Math.max(1, Math.round(seconds / step))};
      g.debugFrameDt(${step});
      requestAnimationFrame(function tick() { if (n-- > 0) requestAnimationFrame(tick); else { g.debugFrameDt(0); requestAnimationFrame(() => done()); } });
    })`);
  };
  const shoot = async (name: string): Promise<void> => {
    await page.evaluate(`new Promise(done => { const s = window.__game.stage; s.render = function (scene) { s.render = () => {}; Object.getPrototypeOf(s).render.call(s, scene); window.__shotFreeze = true; setTimeout(done, 50); }; })`);
    await page.screenshot({ path: ctx.file(`cat-${tag}-${name}`), timeout: 120_000 });
    await page.evaluate('window.__shotFreeze = false');
  };
  const camp = async (): Promise<{ done: boolean; miner: boolean; t: number | null; gold: number }> => page.evaluate(`(() => { const g = window.__game, p = g.progress, r = g.run; return { done: p.wondersDone.includes('dwarf'), miner: !!p.miner, t: r && r.campT !== undefined ? r.campT : null, gold: p.gold }; })()`);
  await page.evaluate(([k, gone, main]) => {
    localStorage.setItem(k, JSON.stringify({ version: 1, levels: { sword_root: 5, archer_unlock: 1, mage_unlock: 1 }, runs: 60, bestDistance: 6500, wondersDone: ['bones', 'dragon', ...(gone ? ['dwarf'] : [])], bestGoldRate: 50000, main, sealSeen: true, unionSeen: true, raidSeen: true, cat: { since: 20, skin: 'ginger' } }));
  }, [SAVE_KEY, moved, ['sword', 'archer', 'mage', 'priest'][Number(hero) - 1]] as const);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 200 });
  await page.evaluate('window.__game.stage.render = () => {}');
  await refusePointerLock(ctx);
  await page.evaluate(b => { const g = window.__game!; g.debugGold(1e15); g.debugBuyAll(); g.debugAutoFire(false); g.debugFrameDt(0); g.debugBearing(b); }, process.env.BEARING ? Number(process.env.BEARING) * DEG : wonderBearing('dwarf'));
  await pass(1, .1);
  if (process.env.YARD) {
    const from = (await camp()).gold;
    for (const at of process.env.YARD.split(',').map(Number)) { await pass(at); await shoot(`yard${at}`); }
    const now = await camp();
    check(ctx, now.miner, '광부가 자리를 잡았다');
    console.log(`  골드 ${from} → ${now.gold}`);
    check(ctx, await visible(ctx, '.hud-slot-miner'), '광부 칸이 보인다');
    // 남쪽 울타리 앞에서 드워프네를 본다
    await page.evaluate('void Object.assign(window.__game, { x: -5, y: -10 })');
    await page.evaluate(b => window.__game!.debugBearing(b), 215 * DEG);
    await pass(4, .1); await shoot('camp');
    await page.evaluate(() => window.__game!.debugProgress({ raidPending: true }));
    for (let i = 0; i < 30 && (await state(page)).mode !== 'raid'; i++) await pass(.5);
    await pass(.5);
    check(ctx, !(await visible(ctx, '.hud-slot-miner')), '습격 때는 광부 칸이 없다');
    await shoot('raid');
    return;
  }
  for (const k of union) { await page.keyboard.press(`Digit${k}`); await pass(.3, .1); }
  await shoot('0yard');
  await page.evaluate(() => window.__game!.debugHoldCharge(1));
  await page.keyboard.down('Space');
  await pass(.5);
  await page.keyboard.up('Space');
  await page.waitForFunction(() => window.__game!.debugState().mode === 'run', undefined, { timeout: WAIT_MS, polling: 20 });
  await page.evaluate(() => window.__game!.debugHoldCharge(null));
  let f = await camp();
  if (process.env.COUNT) await page.evaluate(`(() => {
    const v = window.__game.view, L = window.__fl = {}; const add = (k) => { const b = Math.floor((window.__game.run?.sim.projectiles?.[0]?.d ?? 0) / 500) * 500; const o = L[b] ??= {}; o[k] = (o[k] ?? 0) + 1; };
    const im = v.onImpact.bind(v); v.onImpact = (e, m, c) => { if (e.type === 'kill') { const r = v.records.get(m.key), eye = v.stage.camera.position; add('kill:' + m.type + '/' + (r ? r.type : 'none')); const d = Math.hypot(m.wx - v.focusX - eye.x, m.wy - v.focusY + eye.z); add('dist' + Math.min(200, Math.floor(d / 25) * 25)); add(v.fastFlight ? 'fast' : 'slow'); add(v.riding ? 'riding' : 'still'); } return im(e, m, c); };
    const fl = v.fling.bind(v); v.fling = (...a) => { const see = v.frustum.visible(a[3], a[4], a[1].height * v.big, a[1].radius * v.big), eye = v.flung.eye, gone = Math.hypot(a[3] - eye.x, -a[4] - eye.z), ok = fl(...a); add(ok ? 'flung' : 'no:' + (!see ? 'offscreen' : v.flung.room < 1 ? 'full' : gone >= 240 ? 'far' : gone >= 85 ? 'reserved' : 'other')); return ok; };
    const up = v.update.bind(v); v.update = (x, y, dt, ...r) => { const p = dt > 0 ? Math.hypot(x - v.focusX, y - v.focusY) / dt : 0; up(x, y, dt, ...r); const b = Math.floor((window.__game.run?.sim.projectiles?.[0]?.d ?? 0) / 500) * 500, o = L[b] ??= {}; o.maxPace = Math.max(o.maxPace ?? 0, Math.round(p)); o.frames = (o.frames ?? 0) + 1; if (!v.riding) o.notRiding = (o.notRiding ?? 0) + 1; if (!v.fastFlight) o.notFast = (o.notFast ?? 0) + 1; o.bodies = Math.round(((o.bodies ?? 0) * (o.frames - 1) + v.flung.count) / o.frames); };
  })()`);
  if (!fire) {
    // 불이 아닌 공격은 야영지를 그대로 지나간다
    const from = Number(process.env.FROM ?? 2150), to = Number(process.env.TO ?? 3300);
    // FPS: 느린 컴퓨터를 흉내 낸다. RUN: 한 번에 이어서 돌리는 프레임 수
    const FPS = Number(process.env.FPS ?? 60);
    let n = 0, lead = 0;
    for (let i = 0; i < 2000 && lead < to && (await state(page)).mode === 'run'; i++) {
      await pass(lead < from - 300 ? .1 : 1 / FPS * Number(process.env.RUN ?? 1), lead < from - 300 ? .05 : 1 / FPS);
      lead = (await state(page)).lead ?? 0;
      if (lead > from && n < 10 && i % Number(process.env.EVERY ?? 3) === 0) { console.log(`  ${n} 거리 ${Math.round(lead)}`); if (process.env.COUNT) console.log(await page.evaluate(`(() => { const v = window.__game.view, cam = v.stage.camera, e = v.flung.eye, m = cam.matrixWorldInverse.elements, out = []; let on = 0; const F = 1 / Math.tan(cam.fov * Math.PI / 360); for (const f of v.flung.flying) { const x = f.x - (v.focusX), y = f.h, z = -f.y + v.focusY; const cx = m[0]*x+m[4]*y+m[8]*z+m[12], cy = m[1]*x+m[5]*y+m[9]*z+m[13], cz = m[2]*x+m[6]*y+m[10]*z+m[14]; const sx = cx / -cz * F / cam.aspect, sy = cy / -cz * F, ok = cz < 0 && Math.abs(sx) < 1 && Math.abs(sy) < 1 && !f.pass; if (ok) { on++; out.push([Math.round(-cz), sx.toFixed(2), sy.toFixed(2), 'px' + Math.round(f.height * f.big * f.swell / -cz * F * 360), 'age' + (f.t / f.life).toFixed(2)].join(' ')); } } return on + '/' + v.flung.flying.length + ' | ' + out.filter((_, i) => i % Math.ceil(out.length / 14) === 0).join(' | '); })()`)); await shoot(`p${n++}`); }
    }
    f = await camp();
    if (process.env.COUNT) console.log(JSON.stringify(await page.evaluate('window.__fl'), null, 1));
    check(ctx, lead >= to && f.t === null, `야영지를 지나 ${Math.round(lead)}m까지 갔다`);
    for (let i = 0; i < 60 && (await state(page)).mode !== 'yard'; i++) await pass(.5);
    f = await camp();
    check(ctx, f.done === moved, '야영지는 그대로다');
    return;
  }
  for (let i = 0; i < 400 && f.t === null && (await state(page)).mode === 'run'; i++) { await pass(.1); f = await camp(); }
  const s0 = await state(page);
  console.log(`  닿음: t=${f.t} 거리 ${Math.round(s0.lead ?? 0)}`);
  check(ctx, f.t !== null, '맞는 장면이 시작된다');
  for (const at of (process.env.AT ?? '.4,1,1.9,3.2,4.7').split(',').map(Number)) {
    await pass(Math.max(.05, at - ((await camp()).t ?? 0)));
    await shoot(`t${at}`);
  }
  for (let i = 0; i < 40 && (await state(page)).mode !== 'yard'; i++) await pass(.5);
  const end = await camp();
  console.log(`  ${JSON.stringify(end)}`);
  check(ctx, end.done, '드워프들이 이사를 떠났다');
  await pass(1.5);
  await shoot('9home');
};

/** 시나리오를 돌리고, 단언 실패로 멈췄으면 조용히 끝낸다(오류는 ctx.errors에 있다). */
function guard(fn: Scenario): Scenario {
  return async (ctx) => {
    try { await fn(ctx); } catch (e) { if (!(e instanceof ScenarioFailed)) throw e; }
  };
}


// 합동기: 동료 초상화가 빛나고, 숫자키로 고르면 합류 표시. 2인 → 3인 → 4인을 차례로 쏜다.
// 처음 한 번만 긴 포즈, 쏜 동료만 쿨타임이 돈다.
/** 집 지키기 화면: 지친 얼굴, 테두리를 도는 고블린, 집의 남은 힘, 금 간 울타리 세 단계 */
const gameGuard: Scenario = async (ctx) => {
  const { page } = ctx;
  await page.setViewportSize({ width: 960, height: 540 });
  await frames(ctx, 2);
  // 길을 하나 열고, 울타리 칸마다 다친 정도를 정해 두고, 집도 다치게 한다
  await page.evaluate(() => {
    const game = window.__game!, g = game as unknown as { siege: { house: number; bitten: number; wait: number; provoke(at: object, reach: number): void; rails: { life(i: number): number } } };
    game.debugProgress({ bestDistance: 1000, runs: 20, raidSeen: true, raidElapsed: 200 });
    game.debugAutoFire(false);
    game.debugFrameDt(1 / 30);
    g.siege.provoke({ ox: 0, oy: 0, bearing: 0 }, 300);
    const at = [1, .6, .5, .33, .2, .1];
    g.siege.rails.life = (i) => at[(i + 1) % 6];
    g.siege.bitten = 700;
    g.siege.wait = 99;
  });
  await frames(ctx, 2);
  for (let i = 0; i < 4; i++) { await page.mouse.down(); await frames(ctx, 1); await page.mouse.up(); await frames(ctx, 1); }
  await page.waitForFunction(() => document.querySelector('.hud-crosshair')!.classList.contains('spent'), undefined, { timeout: 20_000 }).catch(() => undefined);
  check(ctx, await page.locator('.hud-crosshair').evaluate((e) => e.classList.contains('spent')), '다 쓰면 조준점이 흐려진다');
  await frames(ctx, 3);
  await snap(ctx, 'game-guard-spent');
  await page.evaluate(() => { const rig = (window.__game as unknown as { rig: { setView(to: number, now?: boolean): void } }).rig; rig.setView(1, true); });
  await frames(ctx, 3);
  await snap(ctx, 'game-guard-top');
};

/** 넷이 함께 쏘는 컷인: 모으고, 함께 치고, 숨죽이고, 네 칸이 한꺼번에 깨져 신수가 나올 때까지 차례로 찍는다. */
const gameFourStrike: Scenario = async (ctx) => {
  const { page } = ctx;
  await page.setViewportSize({ width: 854, height: 480 });
  await frames(ctx, 2);
  await page.evaluate(() => { const g = window.__game!; g.debugGold(1e13); g.debugBuyAll(); g.debugAutoFire(false); });
  await frames(ctx, 3);
  for (const k of ['Digit2', 'Digit3', 'Digit4']) { await page.keyboard.press(k); await frames(ctx, 2); }
  await page.evaluate((b) => { window.__game!.debugFrameDt(1 / 30); window.__game!.debugFire(b, 1); }, PACK_BEARING);
  for (const at of [-.2, .3, .43, .62, .9, 1.1, 1.16, 1.24, 1.4]) {
    await page.waitForFunction((k) => {
      const g = window.__game as unknown as { spectacle: { cutIn: { elapsed: number; active: boolean } } }, on = g.spectacle.cutIn.elapsed >= k || (k > -.1 && !g.spectacle.cutIn.active);
      if (on) window.__shotFreeze = true;
      return on;
    }, at, { timeout: WAIT_MS, polling: 5 });
    await snapWhenFrozen(ctx, `game-four-strike-${Math.round(at * 100 + 100)}`);
  }
};

const gameUnion: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  // 고용만 한 저장: 판이 짧다. 습격은 끼어들지 않게 다 막은 것으로, 최고 거리 0이라 빨리 감기도 없다
  await page.evaluate((k) => {
    localStorage.setItem(k, JSON.stringify({ version: 1, levels: { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 }, raidsCleared: 4, bestDistance: 800 }));
  }, SAVE_KEY);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await page.evaluate((b) => { window.__game!.debugBearing(b); }, PACK_BEARING);
  const s0 = await frames(ctx, 3);
  check(ctx, s0.union.ready.join() === 'archer,mage,priest', `처음부터 셋을 부를 수 있다 (${s0.union.ready.join()})`);
  await page.keyboard.press('Digit2');
  await waitState(ctx, '2: 궁수 합류', (x) => x.union.joined.join() === 'archer');
  await page.waitForTimeout(800);
  await page.keyboard.press('Digit2');
  await waitState(ctx, '다시 누르면 빠진다', (x) => x.union.joined.length === 0 && x.main === 'sword');
  await page.keyboard.press('KeyR');
  const rk = await frames(ctx, 2);
  check(ctx, rk.union.joined.length === 0, 'R은 아무 일도 하지 않는다');

  const shoot = async (keys: string[], joined: string[], id: string, tag: string, pose: (p: number) => boolean) => {
    await page.evaluate(() => window.__game!.debugProgress({ cooldowns: { sword: 0, archer: 0, mage: 0, priest: 0 } }));
    await page.waitForTimeout(600);      // 앞선 누르기와 두 번 누르기로 묶이지 않게
    for (const k of keys) await page.keyboard.press(k);
    await waitState(ctx, `${tag}: 합류 ${joined.join()}`, (x) => [...x.union.joined].sort().join() === [...joined].sort().join());
    await snap(ctx, `game-union-${tag}-pick`);
    await page.evaluate(() => { window.__game!.debugFrameDt(1 / 30); window.__game!.debugFreezeUnion({ pose: 0.55 }); });
    await page.evaluate((b) => window.__game!.debugFire(b, 1), PACK_BEARING);
    const r = await waitState(ctx, `${tag}: 판 시작`, (x) => x.mode === 'run');
    check(ctx, r.union.run === id, `${tag}: 합동기 ${r.union.run}`);
    check(ctx, pose(r.union.pose ?? 0), `${tag}: 포즈 ${r.union.pose?.toFixed(2)}초`);
    const cooling = Object.entries(r.union.cooldowns).filter(([, v]) => v > 50).map(([c]) => c);
    check(ctx, cooling.sort().join() === ['sword', ...joined].sort().join(), `${tag}: 쏜 사람만 쿨타임 (${cooling.join()})`);
    check(ctx, r.union.joined.length === 0, `${tag}: 합류가 풀렸다`);
    await snapWhenFrozen(ctx, `game-union-${tag}-pose`);
    check(ctx, (await state(page)).simTime === 0, `${tag}: 포즈 동안 sim은 멈춰 있다`);
    await page.evaluate(() => { window.__game!.debugFreezeAtBeat('follow'); window.__shotFreeze = false; });
    await page.waitForFunction(() => window.__shotFreeze === true, undefined, { timeout: WAIT_MS, polling: 200 });
    await page.evaluate('window.__shotFreeze = false');
    await frames(ctx, 8);
    await page.evaluate('window.__shotFreeze = true');
    await page.waitForTimeout(400);
    await page.screenshot({ path: ctx.file(`game-union-${tag}-flight`), timeout: 120_000 });
    console.log(ctx.file(`game-union-${tag}-flight`));
    // 남은 판은 실제 시간으로 빨리 끝낸다(느린 그래픽에서 1/30초씩이면 한참 걸린다)
    await page.evaluate(() => { window.__game!.debugFrameDt(null); window.__shotFreeze = false; });
    const end = await untilResult(ctx);
    check(ctx, (end.kills ?? 0) > 0, `${tag}: 처치 ${end.kills}`);
    await closeResultToYard(ctx, 'Enter');
    // 합동기가 끝난 뒤 마당에 남는 것이 없어야 한다
    await page.evaluate(() => window.__game!.debugAutoFire(false));
    await frames(ctx, 30);
    await snap(ctx, `game-union-${tag}-after`);
    await page.evaluate(() => window.__game!.debugAutoFire(true));
    await page.evaluate(() => window.__game!.debugFrameDt(null));
  };
  await shoot(['Digit3'], ['mage'], 'sword_mage', '2', (p) => p > 0.5);
  const c = await frames(ctx, 2);
  check(ctx, c.union.cooldowns.mage > 0 && c.union.cooldowns.mage < 60, `쿨타임이 흐른다 (${c.union.cooldowns.mage.toFixed(1)})`);
  await page.keyboard.press('Digit3');
  const no = await frames(ctx, 2);
  check(ctx, no.union.joined.length === 0, '쿨타임 중인 동료는 합류하지 않는다');
  await snap(ctx, 'game-union-cooling');
  await shoot(['Digit2', 'Digit4'], ['archer', 'priest'], 'sword_archer_priest', '3', (p) => p > 0 && p <= 1);
  await shoot(['Digit2', 'Digit3', 'Digit4'], ['archer', 'mage', 'priest'], 'sword_archer_mage_priest', '4', (p) => p > 0 && p <= 1);
};

// 유물 도감: 상자 몇 개와 거인의 유골을 해낸 저장 → 단추에 새 유물 표시 → C로 연다 → 전설 칸을 고른다 → Esc로 닫힌다
const gameCodex: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate((k) => {
    localStorage.setItem(k, JSON.stringify({ version: 1, levels: { sword_root: 3 }, runs: 12, bestDistance: 3000, landmarksDone: ['relic_toolbox', 'relic_sled_box', 'lost_lunchbox', 'boar_chief', 'relic_hollow_log'], wondersDone: ['bones'] }));
  }, SAVE_KEY);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await frames(ctx, 2);
  check(ctx, await page.evaluate(() => document.querySelector('.hud-codexbtn')?.classList.contains('glow') === true), '새 유물이 있으면 도감 단추가 빛난다');
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(600);
  check(ctx, await page.evaluate(() => (document.querySelector('.shelf-page') as HTMLDialogElement | null)?.open === true), 'C로 도감이 열린다');
  const owned = await page.evaluate(() => document.querySelectorAll('.thing.owned').length);
  check(ctx, owned === 6, `가진 유물 6개 (${owned})`);
  await page.waitForTimeout(800);
  await snap(ctx, 'game-codex');
  // 실제 클릭이 닿는 곳이 그 칸인지 본 뒤 누른다
  const hitSlot = await page.evaluate(() => {
    const slot = document.querySelector('.shelf-legendary .thing.owned') as HTMLElement;
    const r = slot.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return top === slot || slot.contains(top) ? 'slot' : `${top?.tagName}.${(top as HTMLElement | null)?.className}`;
  });
  check(ctx, hitSlot === 'slot', `전설 칸이 가려지지 않는다 (${hitSlot})`);
  await page.click('.shelf-legendary .thing.owned', { timeout: 8000 });
  await page.waitForTimeout(400);
  await snap(ctx, 'game-codex-legend');
  // 소프트웨어 렌더링에서는 마우스 클릭이 제한 시간을 넘겨, 가림은 위에서 확인했으니 바로 누른다
  const tap = (sel: string) => page.evaluate((q) => document.querySelector<HTMLElement>(q)!.click(), sel);
  const remaining = await page.locator('.thing.unread').count();
  check(ctx, remaining > 0 && remaining < owned, '확인한 칸만 읽음 처리한다');
  for (let i = 0; i < remaining; i++) await tap('.shelf-next');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  check(ctx, await page.evaluate(() => (document.querySelector('.shelf-page') as HTMLDialogElement | null)?.open === false), 'Esc로 닫힌다');
  check(ctx, await page.evaluate(() => document.querySelector('.hud-codexbtn')?.classList.contains('glow') === false), '본 뒤에는 빛나지 않는다');
  // 유물을 다 모으면 오른쪽 패널에 효과가 모두 합쳐지고, 패널은 스킬창 스탯 패널과 같은 크기다
  const kept = await page.evaluate(() => {
    const g = window.__game as unknown as { progress: { landmarksDone: string[]; wondersDone: string[]; castleFallen: boolean; codexRead?: string[] }; data: { relics: { id: string; source: { kind: string; id: string } }[] } }, p = g.progress;
    const was = JSON.stringify({ landmarksDone: p.landmarksDone, wondersDone: p.wondersDone, castleFallen: p.castleFallen });
    p.landmarksDone = g.data.relics.filter(r => r.source.kind === 'landmark').map(r => r.source.id);
    p.wondersDone = g.data.relics.filter(r => r.source.kind === 'wonder').map(r => r.source.id);
    p.castleFallen = true;
    p.codexRead = g.data.relics.map(r => r.id);
    return was;
  });
  const panel = (sel: string) => page.evaluate((q) => { const r = document.querySelector(q)!.getBoundingClientRect(); return [r.x, r.width, r.bottom].map(Math.round).join(); }, sel);
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(600);
  check(ctx, !(await visible(ctx, '.shelf-pop')), '새 유물이 없으면 설명 없이 선반만 열린다');
  check(ctx, await page.locator('.shelf-totals dd').count() === 39, `합계가 모두 나온다 (${await page.locator('.shelf-totals dd').count()})`);
  await page.waitForTimeout(1500);      // 열리는 애니메이션이 끝난 뒤에 잰다
  await snap(ctx, 'game-codex-full');
  const shelfPanel = await panel('.shelf-side');
  await tap('.thing[data-id="gold_ring"]');
  await page.waitForTimeout(400);
  await snap(ctx, 'game-codex-full-pop');
  await page.keyboard.press('Escape');
  await page.keyboard.press('KeyT');
  await page.waitForTimeout(1500);
  const treePanel = await panel('.tree-panel');
  check(ctx, shelfPanel === treePanel, `스킬창 패널과 같은 자리·크기 (${shelfPanel} / ${treePanel})`);
  await snap(ctx, 'game-codex-tree');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  await page.evaluate((was) => { Object.assign((window.__game as unknown as { progress: object }).progress, JSON.parse(was)); }, kept);
  // 지도에서 보기: 안개를 다 걷고, 못 얻은 유물 가운데 지도에 나온 것을 골라 누른다
  await page.evaluate(() => { const g = window.__game as unknown as { fog: { seen: () => boolean } }; g.fog.seen = () => true; });
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(400);
  for (const thing of await page.locator('.shelf-common .thing:not(.owned)').all()) { await thing.evaluate((b) => (b as HTMLElement).click()); if (await visible(ctx, '.shelf-show')) break; }
  await tap('.shelf-show');
  await page.waitForTimeout(600);
  check(ctx, await page.locator('.map-targets .marked').count() === 1, '지도에 그 자리가 빨간 고리로 하나 표시된다');
  await snap(ctx, 'game-codex-map');
};

// 빨랫줄 메뉴: 처음에는 스킬과 골드 수건뿐이고, 유물을 얻으면 떨어져 걸린다. 신수를 얻어도 메뉴는 늘지 않는다.
const gameLine: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 3);
  const pegs = () => page.evaluate(() => [...document.querySelectorAll('.hud-tree:not(.hud-off)')].map(e => e.querySelector('b')!.textContent + (e.classList.contains('hang') ? '*' : '')).join());
  check(ctx, await pegs() === 'Skills', `처음에는 스킬만 널려 있다 (${await pegs()})`);
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(300);
  check(ctx, await page.evaluate(() => !(document.querySelector('.shelf-page') as HTMLDialogElement).open), '유물이 없으면 C를 눌러도 열리지 않는다');
  await snap(ctx, 'game-line-start');
  await page.evaluate(() => { (window.__game as unknown as { progress: { landmarksDone: string[] } }).progress.landmarksDone.push('relic_toolbox'); });
  await frames(ctx, 2);
  check(ctx, await pegs() === 'Skills,Relics*', `첫 유물을 얻으면 유물이 떨어져 걸린다 (${await pegs()})`);
  await page.waitForTimeout(2800);
  await snap(ctx, 'game-line-relics');
  check(ctx, await hudText(ctx, '.hud-codexbtn .q-count') === '1', '안 본 유물 수가 붙는다');
  await page.evaluate(() => { window.__game!.debugGold(1e15); window.__game!.debugBuyAll(); });
  await frames(ctx, 3);
  check(ctx, await pegs() === 'Skills,Relics*', `신수를 얻어도 메뉴는 늘지 않는다 (${await pegs()})`);
  await page.waitForTimeout(2800);
  await snap(ctx, 'game-line-full');
  await page.keyboard.press('KeyT');
  await waitState(ctx, '트리 열기', (s) => s.mode === 'tree');
  await page.waitForTimeout(500);
  await page.keyboard.press('KeyT');
  await page.keyboard.press('Escape');
  await waitState(ctx, '트리 닫기', (s) => s.mode === 'yard');
  await frames(ctx, 2);
  check(ctx, await pegs() === 'Skills,Relics*', '스킬창을 다녀와도 메뉴는 그대로다');
};

// 습격에 진 뒤: 망가진 집과 잔해 → 덧댄 집 → 원래 집. 혼자면 주인공이 마당을 쓴다.
const gameRepairs: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  for (const [left, tag] of [[110, 'wreck'], [45, 'patch'], [0, 'done']] as const) {
    await page.evaluate(([k, r]) => {
      localStorage.setItem(k, JSON.stringify({ version: 1, levels: { sword_root: 2 }, runs: 6, raidPending: true, cleanup: { classes: [], remaining: r, duration: 120 } }));
    }, [SAVE_KEY, left] as const);
    await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
    await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
    // 집(마당 가운데)을 보도록 남쪽을 본다
    await page.evaluate(() => { const g = window.__game!; g.debugAutoFire(false); g.debugBearing(Math.PI); });
    await frames(ctx, 20);
    await snap(ctx, `game-repairs-${tag}`);
  }
};

// 주인공 네 명: 바꾸면 선두에 서고(그림), 발사하면 그 사람의 기술만 나간다(그림). 판은 결과까지 간다.
const gameMain: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  // 넷을 고용만 한 저장으로 시작한다(노드를 다 사면 판이 10km를 날아 느리다). 습격은 끼어들지 않게 다 막은 것으로
  await page.evaluate((k) => {
    localStorage.setItem(k, JSON.stringify({ version: 1, levels: { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 }, raidsCleared: 4 }));
  }, SAVE_KEY);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await page.evaluate(() => window.__game!.debugSpectacleTier(1));
  for (const cls of ['sword', 'archer', 'mage', 'priest'] as const) {
    await page.evaluate(([c, b]) => { window.__game!.debugMain(c as 'sword'); window.__game!.debugBearing(b as number); }, [cls, PACK_BEARING]);
    const s = await frames(ctx, 10);
    check(ctx, s.main === cls, `주인공 ${cls} (${s.main})`);
    await snap(ctx, `game-main-${cls}-yard`);
    await page.evaluate((b) => {
      const g = window.__game!;
      g.debugProgress({ bestDistance: 0 });       // 최고 거리 앞은 빨리 감기라 기술이 화면 밖으로 나간다
      g.debugFrameDt(1 / 30); g.debugFreezeAtBeat('follow'); g.debugFire(b, 1);
    }, PACK_BEARING);
    await page.waitForFunction(() => window.__shotFreeze === true, undefined, { timeout: WAIT_MS, polling: 200 });
    await page.evaluate('window.__shotFreeze = false');
    await frames(ctx, 2);
    await snap(ctx, `game-main-${cls}-run`);
    const r = await state(page);
    check(ctx, r.mode === 'run', `${cls}의 판이 날아가는 중 (${r.lead?.toFixed(0)}m)`);
    // 그림은 찍었다: 남은 거리는 빨리 감아 느린 그래픽에서도 결과까지 간다
    await page.evaluate(() => { window.__game!.debugProgress({ bestDistance: 20000 }); window.__game!.debugFrameDt(null); });
    await untilResult(ctx);
    await closeResultToYard(ctx, 'Enter');
  }

  // 두 번 빠르게 눌러 바꾸기. 루프를 멈춘 채 두 번 눌러 느린 프레임에서도 한 프레임에 들어오게 한다
  const twice = async (press: () => Promise<void>) => {
    await page.evaluate('window.__shotFreeze = true');
    await press();
    await press();
    await page.evaluate('window.__shotFreeze = false');
    return frames(ctx, 2);
  };
  await page.evaluate(() => window.__game!.debugMain('sword'));
  await frames(ctx, 2);
  if (ctx.device) {
    const box = (await page.locator('.hud-slot-priest').boundingBox())!;
    const s = await twice(() => page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2));
    check(ctx, s.main === 'priest' && !s.charging && s.mode === 'yard', `초상화 두 번 탭 → 성직자 (${s.main}, ${s.mode})`);
    await snap(ctx, 'game-main-hud');
    return;
  }
  const one = await (async () => { await page.keyboard.press('Digit3'); return frames(ctx, 3); })();
  check(ctx, one.main === 'sword', `숫자키 한 번은 바꾸지 않는다 (${one.main})`);
  const s3 = await twice(() => page.keyboard.press('Digit3'));
  check(ctx, s3.main === 'mage', `3 두 번 → 마법사 (${s3.main})`);
  check(ctx, await visible(ctx, '.hud-slot-mage.main .hud-slot-star'), 'HUD: 마법사 칸에 별');
  await snap(ctx, 'game-main-hud');
  await page.keyboard.down('Space');
  await waitState(ctx, '차지', (x) => x.charging);
  const held = await twice(() => page.keyboard.press('Digit1'));
  check(ctx, held.main === 'mage' && held.charging, `차지 중에는 바뀌지 않고 차지도 이어진다 (${held.main}, ${held.charging})`);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  const again = await frames(ctx, 2);
  check(ctx, again.main === 'mage', `새로 고쳐도 마법사 (${again.main})`);
};

// 동료: 마당에서 저절로 쏘아 골드가 는다(그림). 판·트리에서는 벌지 않는다. 새로 고용하면 초상화 테두리(그림).
const gameCompanions: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  const open = async (levels: Record<string, number>) => {
    await page.evaluate(([k, lv]) => {
      localStorage.setItem(k as string, JSON.stringify({ version: 1, levels: lv, raidsCleared: 4, bestDistance: 800, runs: 3 }));
    }, [SAVE_KEY, levels] as const);
    await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
    await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  };
  await open({ archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 });
  await page.evaluate((b) => { window.__game!.debugBearing(b); window.__game!.debugFrameDt(1 / 30); }, PACK_BEARING);
  for (let i = 1; i <= 3; i++) {
    const g0 = (await state(page)).gold;
    await page.waitForFunction((g) => {
      const s = window.__game!.debugState();
      if (s.gold <= g || s.companionShots === 0) return false;
      return true;
    }, g0, { timeout: WAIT_MS, polling: 30 });
    await frames(ctx, 2);
    await snap(ctx, `game-companions-${i}`);
  }
  const g1 = (await state(page)).gold;
  check(ctx, g1 > 0, `마당에서 골드가 는다 (${g1.toFixed(1)})`);
  await page.keyboard.press('KeyT');
  const t0 = await waitState(ctx, '트리', (s) => s.treeOpen);
  await page.waitForTimeout(6000);
  const t1 = await state(page);
  check(ctx, t1.gold === t0.gold && t1.companionShots === 0, `트리에서는 벌지 않는다 (${t0.gold.toFixed(1)} → ${t1.gold.toFixed(1)})`);
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).gold as number, SAVE_KEY);
  check(ctx, Math.abs(saved - t1.gold) < 1e-6, `번 골드가 저장됐다 (${saved.toFixed(1)})`);
  await page.keyboard.press('Space');
  await waitState(ctx, '마당', (s) => s.mode === 'yard' && !s.treeOpen);
  await page.evaluate((b) => window.__game!.debugFire(b, 1), PACK_BEARING);
  const r0 = await waitState(ctx, '판', (s) => s.mode === 'run' || s.mode === 'result');
  check(ctx, r0.companionShots === 0, '판에서는 동료 기술이 없다');
  // 새 고용: 검사 혼자 → 다 사면 새 직업들의 초상화에 테두리
  await open({});
  const s0 = await frames(ctx, 2);
  check(ctx, s0.fresh.length === 0, '불러온 저장에는 강조가 없다');
  await page.evaluate(() => { window.__game!.debugAutoFire(false); window.__game!.debugGold(1e12); window.__game!.debugBuyAll(); });
  const s1 = await frames(ctx, 6);
  check(ctx, s1.fresh.join() === 'archer,mage,priest', `새로 고용하면 강조 (${s1.fresh.join()})`);
  await snap(ctx, 'game-companions-fresh');
  await page.keyboard.press('Digit2');
  const s2 = await frames(ctx, 2);
  check(ctx, s2.fresh.join() === 'mage,priest', `눌러 보면 꺼진다 (${s2.fresh.join()})`);
};

// 신수: 최종 업그레이드를 마친 영웅만 합동기에서 신수가 나온다(궁수·검사만 열고 셋이 쏜다). 다 나선이 된 뒤에야 빨리 감는다.
const gameBeasts: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate((k) => {
    localStorage.setItem(k, JSON.stringify({
      version: 1, raidsCleared: 4, bestDistance: 2000, unionSeen: true,
      levels: { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1, sword_final: 5, archer_final: 5, mage_final: 4, priest_noon: 5 },
    }));
  }, SAVE_KEY);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await page.evaluate((b) => { window.__game!.debugBearing(b); window.__game!.debugFrameDt(1 / 30); }, PACK_BEARING);
  await frames(ctx, 2);
  for (const k of ['Digit2', 'Digit3', 'Digit4']) await page.keyboard.press(k);
  await waitState(ctx, '셋 합류', (s) => s.union.joined.length === 3);
  // 신수는 파티 곁에서 튀어나온다(최고 기록이 멀어도 첫 프레임에 앞질러 가지 않는다)
  await page.evaluate((b) => { window.__game!.debugFreezeUnion({ beast: 0 }); window.__game!.debugFire(b, 1); }, PACK_BEARING);
  await page.waitForFunction(() => window.__shotFreeze === true, undefined, { timeout: WAIT_MS, polling: 100 });
  const s0 = await state(page);
  check(ctx, (s0.lead ?? Infinity) < 10, `신수는 파티 곁에서 나온다 (${s0.lead?.toFixed(0)}m)`);
  await page.evaluate(() => { window.__game!.debugFreezeUnion({ beast: 0.6 }); window.__shotFreeze = false; });
  for (const [i, next] of [1.3, 1.8, null].entries()) {
    await page.waitForFunction(() => window.__shotFreeze === true, undefined, { timeout: WAIT_MS, polling: 100 });
    const s = await state(page);
    check(ctx, s.mode === 'run' && s.scale === 1, `신수가 나는 동안은 제 속도 (${s.scale}배, ${s.lead?.toFixed(0)}m)`);
    await snap(ctx, `game-beasts-${i}`);
    await page.evaluate((n) => { window.__game!.debugFreezeUnion(n === null ? null : { beast: n }); window.__shotFreeze = false; }, next);
  }
  await page.evaluate(() => window.__game!.debugFrameDt(null));
  const f = await waitState(ctx, '끝나면 다시 빨리 감는다', (s) => s.mode !== 'run' || (s.scale ?? 1) > 1);
  check(ctx, f.mode === 'run', '판이 이어진다');
  await untilResult(ctx);
};

// 놀기: 손을 놓고 있으면 용사들이 놀고 벌이가 멈춘다. 조작하면 곧바로 일한다.
const gameRest: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate((k) => {
    localStorage.setItem(k, JSON.stringify({ version: 1, levels: { archer_unlock: 1, mage_unlock: 1, priest_unlock: 1 }, raidsCleared: 4, bestDistance: 800, runs: 3 }));
  }, SAVE_KEY);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await page.evaluate(() => window.__game!.debugFrameDt(0.25));
  check(ctx, !(await visible(ctx, '.hud-slot-archer .hud-slot-sleep')), '휴식 전에는 해먹 앞에서도 깨어 있다');
  const r = await waitState(ctx, '가만히 있으면 논다', (s) => s.resting);
  check(ctx, r.gold > 0, `놀기 전까지는 벌었다 (${r.gold.toFixed(1)})`);
  const a = await frames(ctx, 10);
  check(ctx, await page.locator('.hud-slot.resting').count() === 4 && await visible(ctx, '.hud-slot-archer .hud-slot-sleep'), '쉬는 네 명의 초상화에 Zzz가 나타난다');
  await snap(ctx, 'game-rest');
  const b = await frames(ctx, 40);
  check(ctx, b.resting && b.gold === a.gold, `노는 동안은 벌지 않는다 (${a.gold.toFixed(1)} → ${b.gold.toFixed(1)})`);
  await page.keyboard.press('Digit2');
  const w = await frames(ctx, 2);
  check(ctx, !w.resting && await page.locator('.hud-slot.resting').count() === 0, '조작하면 다시 일하고 Zzz가 사라진다');
  await frames(ctx, 4);
  await snap(ctx, 'game-rest-wake');
  await waitState(ctx, '다시 번다', (s) => s.gold > b.gold);
};

// 판이 끝나면 까맣게 닫혔다가 마당으로 다시 열린다(자는 장면 없이).
const gameNapEnd: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate((k) => { localStorage.setItem(k, JSON.stringify({ version: 1, levels: {}, raidsCleared: 4, bestDistance: 800 })); }, SAVE_KEY);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await page.evaluate(`(() => {
    const log = window.__nap = [];
    const w = () => {
      const e = document.querySelector('.blackout');
      const s = !e || e.style.display === 'none' ? 'open' : Number(e.style.opacity) >= 0.999 ? 'black' : 'fade';
      if (log[log.length - 1] !== s) log.push(s);
      requestAnimationFrame(w);
    };
    w();
  })()`);
  await page.evaluate((b) => { window.__game!.debugFrameDt(1 / 20); window.__game!.debugFire(b, 1); }, PACK_BEARING);
  await page.waitForFunction(() => { const l = (window as unknown as { __nap: string[] }).__nap; return l.includes('black') && l[l.length - 1] === 'open'; }, undefined, { timeout: WAIT_MS * 2, polling: 200 });
  const log = await page.evaluate(() => (window as unknown as { __nap: string[] }).__nap.join('>'));
  check(ctx, log.endsWith('fade>black>fade>open'), `까맣게 닫혔다 → 열린다 (${log})`);
  await snap(ctx, 'game-nap-end');
};

// 연속공격의 끝: 공격이 끝나면 결과가 반영된다.
const gameBarrageEnd: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate((k) => {
    localStorage.setItem(k, JSON.stringify({ version: 1, levels: { lazy_barrage: 1 }, raidsCleared: 4, bestDistance: 20 }));
  }, SAVE_KEY);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await page.evaluate(() => { window.__game!.debugFrameDt(1 / 12); window.__game!.debugAutoFire(false); window.__game!.debugFire(0.6, 1); });
  await waitState(ctx, '날아간다', (x) => (x.lead ?? 0) > 10);
  await page.keyboard.down('KeyD');
  await waitState(ctx, '비행 중인 공격', (x) => x.stowed.length === 1);
  await page.keyboard.up('KeyD');
  const z = await waitState(ctx, '공격이 끝난다', (x) => x.stowed.length === 0);
  check(ctx, z.mode === 'yard' && z.runs === 1 && z.gold > 0 && z.best > 20, `결과가 반영됐다 (판 ${z.runs}, 골드 ${z.gold.toFixed(0)}, 최고 ${z.best.toFixed(0)}m)`);
  await frames(ctx, 6);
  await snap(ctx, 'game-barrage-done');
};

// 연속공격: 날아가던 공격이 계속 날고, 마당에서 또 쏜다.
const gameBarrage: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate((k) => {
    localStorage.setItem(k, JSON.stringify({ version: 1, levels: { lazy_barrage: 2, sword_root: 10, sword_edge: 10, sword_heavy: 8, archer_unlock: 1, mage_unlock: 1 }, raidsCleared: 4, bestDistance: 9000 }));
  }, SAVE_KEY);
  await page.reload({ waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await page.evaluate(() => { window.__game!.debugFrameDt(1 / 20); window.__game!.debugAutoFire(false); window.__game!.debugFire(0.6, 1); });
  await waitState(ctx, '날아간다', (x) => (x.lead ?? 0) > 40);
  await snap(ctx, 'game-barrage-fly');
  await page.keyboard.down('KeyD');
  await waitState(ctx, '비행 중인 공격', (x) => x.stowed.length === 1);
  await page.keyboard.up('KeyD');
  await snap(ctx, 'game-barrage-shrink');
  await frames(ctx, 14);
  await snap(ctx, 'game-barrage-yard');
  const a = (await state(page)).stowed[0];
  await page.evaluate(() => { window.__game!.debugFire(-0.5, 1); });
  await waitState(ctx, '두 번째', (x) => (x.lead ?? 0) > 40);
  const s2 = await state(page);
  check(ctx, s2.stowed.length === 0 || s2.stowed[0] > a, `이전 공격도 계속 난다 (${a?.toFixed(0)} → ${s2.stowed[0]?.toFixed(0)}m)`);
  await snap(ctx, 'game-barrage-second');
  await page.keyboard.down('Space');
  await waitState(ctx, '다시 마당', (x) => x.mode === 'yard');
  await waitState(ctx, '차지', (x) => x.charging || x.stowed.length === 0);
  check(ctx, (await state(page)).charging, '누른 채로 바로 차지한다');
  await snap(ctx, 'game-barrage-charge');
  await page.keyboard.up('Space');
};

// 메인 화면: 새 저장이면 Continue가 없고, 키로 옵션에 들어갔다 나오고, 새 게임을 고르면 마당이다.
const gameTitle: Scenario = async (ctx) => {
  const { page } = ctx;
  const labels = (): Promise<string[]> => page.evaluate(() => [...document.querySelectorAll('.title-sign > *')].map((x) => x.textContent ?? ''));
  const open = async (): Promise<void> => {
    await page.goto(`${page.url().replace('&title=1', '')}&title=1`, { waitUntil: 'load', timeout: WAIT_MS });
    await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  };
  await page.evaluate(() => localStorage.setItem('lazyhero.title-trip.v2', '1'));
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ version: 1, gold: 4321, levels: { sword_root: 3 }, runs: 5, bestDistance: 250 })), SAVE_KEY);
  await open();
  check(ctx, (await labels()).join() === 'Continue,New Game,Options,Quit', `저장이 있을 때의 메뉴 (${await labels()})`);
  const reachable = await page.evaluate(() => {
    const portrait = matchMedia('(max-aspect-ratio: 1/1)').matches;
    return [...document.querySelectorAll<HTMLButtonElement>('.title-sign button')].every(b => {
      const r = b.getBoundingClientRect();
      return (!portrait || r.height >= 32) && r.left >= 0 && r.right <= innerWidth &&
        r.top >= 0 && r.bottom <= innerHeight && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b;
    });
  });
  check(ctx, reachable, '메뉴가 화면에 들어온다');
  await snap(ctx, 'game-title');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  check(ctx, (await labels()).includes('Back'), `옵션 (${await labels()})`);
  await snap(ctx, 'game-title-options');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await waitState(ctx, '이어하기', () => true);
  await page.waitForFunction(() => !document.querySelector('.in-title') && !document.querySelector('.title-ui'), undefined, { timeout: WAIT_MS, polling: 300 });
  let s = await state(page);
  check(ctx, s.gold === 4321 && s.mode === 'yard' && !s.suspended, `이어하기는 저장 그대로 (${s.gold}, ${s.mode})`);
  await frames(ctx, 2);
  await snap(ctx, 'game-title-entered');
  await open();
  for (const k of ['ArrowDown', 'Enter', 'ArrowDown', 'Enter']) await page.keyboard.press(k);
  await page.waitForFunction(() => !document.querySelector('.in-title'), undefined, { timeout: WAIT_MS, polling: 300 });
  s = await state(page);
  check(ctx, s.gold === 0 && s.runs === 0, `새 게임은 처음부터 (${s.gold}, ${s.runs})`);
  check(ctx, s.suspended && s.playTime === 0 && await page.locator('.opening').isVisible(), '새 게임 도입 중 입력과 시간 정지');
  await page.waitForSelector('.opening[data-panel="0"]');
  await page.keyboard.press('Escape');
  await waitState(ctx, '도입 건너뛰기', s => !s.suspended);
  s = await state(page);
  check(ctx, s.mode === 'yard' && s.charge === 0, '건너뛴 키가 발사로 이어지지 않는다');
};

// 4인 합동공격 구경 페이지: 저절로 넷이 모여 쏘고, 끝나면 또 쏜다. 하던 저장은 그대로다.
const gameShowUnion: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  const before = await page.evaluate((k) => { localStorage.setItem(k, JSON.stringify({ version: 1, gold: 77, levels: {}, raidsCleared: 0, bestDistance: 5 })); return localStorage.getItem(k); }, SAVE_KEY);
  await page.goto(`${page.url()}&show=union`, { waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await page.evaluate(() => { window.__game!.debugFrameDt(1 / 12); });
  await page.waitForFunction(() => { const on = window.__game!.debugState().charge > 0.85; if (on) window.__shotFreeze = true; return on; }, undefined, { timeout: WAIT_MS, polling: 30 });
  await snapWhenFrozen(ctx, 'game-show-charge');
  await page.evaluate(() => window.__game!.debugHoldCutIn(0.55));
  const r = await waitState(ctx, '컷인', (x) => x.mode === 'run' && x.cutIn && x.cutProgress >= 0.5);
  check(ctx, r.union.run === 'sword_archer_mage_priest', `4인 합동기 (${r.union.run})`);
  await snap(ctx, 'game-show-cutin');
  await page.evaluate(() => { window.__game!.debugFreezeUnion({ beast: 0.3 }); window.__game!.debugHoldCutIn(-1); });
  await snapWhenFrozen(ctx, 'game-show-solo');
  await page.evaluate(() => window.__game!.debugFreezeUnion({ beast: 2.7 }));
  await snapWhenFrozen(ctx, 'game-show-beasts');
  await waitState(ctx, '난다', (x) => (x.lead ?? 0) > 480);
  await snap(ctx, 'game-show-flight');
  check(ctx, before === await page.evaluate((k) => localStorage.getItem(k), SAVE_KEY), '하던 저장은 그대로다');
};

// 구경 페이지는 끝나면 또 쏜다.
const gameShowLoop: Scenario = async (ctx) => {
  const { page } = ctx;
  await page.setViewportSize({ width: 256, height: 144 });      // 느린 환경에서도 한 판이 끝나게
  await frames(ctx, 2);
  await page.goto(`${page.url()}&show=union`, { waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await page.evaluate(() => { window.__game!.debugFrameDt(1 / 5); });
  const a = await waitState(ctx, '첫 판 끝', (x) => x.runs === 1);
  const z = await waitState(ctx, '두 번째', (x) => x.mode === 'run');
  check(ctx, z.union.run === 'sword_archer_mage_priest', `다시 쏜다 (${z.union.run}, 첫 판 ${a.best.toFixed(0)}m)`);
};

// 합동기 동안 한 프레임에 쓰는 시간을 잰다(그림 그리는 시간은 소프트웨어 렌더라 뜻이 없어 그리기 명령 수로 본다).
const gameShowPerf: Scenario = async (ctx) => {
  const { page } = ctx;
  await page.setViewportSize({ width: 256, height: 144 });
  await frames(ctx, 2);
  await page.goto(`${page.url()}&show=union`, { waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await page.evaluate(`(() => {
    const g = window.__game, r = g.stage.renderer; window.__perf = [];
    r.info.autoReset = false; g.debugFrameDt(1 / 6);
    const tick = g.tick.bind(g), before = g.spectacle.beforeRender.bind(g.spectacle), render = g.stage.render.bind(g.stage);
    let t0 = 0, t1 = 0, t2 = 0;
    g.tick = (dt) => { r.info.reset(); t0 = performance.now(); tick(dt); t1 = performance.now(); };
    const run0 = g.startRun.bind(g); g.startRun = (l) => { const a = performance.now(); run0(l); window.__run = performance.now() - a; };
    g.spectacle.beforeRender = (dt) => { before(dt); t2 = performance.now(); };
    g.stage.render = () => { const p0 = r.info.programs.length; render(); const fresh = r.info.programs.slice(p0).map((p) => p.name + ':' + p.cacheKey.length); const s = g.debugState(), b = g.effects.beastAge();
      window.__perf.push({ ph: s.mode + (s.cutIn ? '/cut' : b ? '/beast' : s.mode === 'run' ? '/fly' : s.charging ? '/charge' : ''), tick: t1 - t0, cut: t2 - t1, draw: performance.now() - t2, calls: r.info.render.calls, tris: r.info.render.triangles, prog: r.info.programs.length, fresh: fresh.join(), n: g.effects.particles.filter((p) => p.life > 0).length, kills: g.run ? g.run.kills : 0 }); };
  })()`);
  const cdp = await page.context().newCDPSession(page);
  await waitState(ctx, '판', (x) => x.mode === 'run');
  await page.evaluate(() => window.__game!.debugFrameDt(1 / 20));
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.start');
  await page.waitForFunction('window.__game.debugState().runs >= 1 || window.__perf.filter((p) => p.ph === "run/fly").length > 60', undefined, { timeout: WAIT_MS, polling: 500 });
  const { profile } = await cdp.send('Profiler.stop');
  const self = new Map<string, number>();
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  profile.samples!.forEach((id, i) => { const n = byId.get(id)!, k = `${n.callFrame.functionName}:${n.callFrame.url.split('/').pop()?.split('?')[0]}:${n.callFrame.lineNumber}`; self.set(k, (self.get(k) ?? 0) + profile.timeDeltas![i] / 1000); });
  // 함수별 합(부른 것까지), 우리 코드만
  const parent = new Map<number, number>();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const incl = new Map<string, number>();
  profile.samples!.forEach((id, i) => {
    const seen = new Set<string>();
    for (let at: number | undefined = id; at !== undefined; at = parent.get(at)) {
      const n = byId.get(at)!;
      if (!n.callFrame.url.includes('/src/')) continue;
      seen.add(`${n.callFrame.functionName}:${n.callFrame.url.split('/').pop()?.split('?')[0]}`);
    }
    for (const k of seen) incl.set(k, (incl.get(k) ?? 0) + profile.timeDeltas![i] / 1000);
  });
  console.log([...incl].sort((a, b) => b[1] - a[1]).slice(0, 45).map(([k, v]) => `${v.toFixed(0)}ms ${k}`).join('\n'));
  console.log('새 셰이더\n' + await page.evaluate('window.__perf.filter((p) => p.fresh).map((p) => p.ph + " " + p.fresh).join("\\n")'));
  console.log(await page.evaluate(`(() => { const g = window.__game, r = g.stage.renderer, by = {}; const old = r.renderBufferDirect.bind(r);
    r.renderBufferDirect = (cam, sc, geo, mat, o, grp) => { let top = o, path = []; while (top && top !== g.stage.origin && top.parent) { path.push(top.name || top.type); top = top.parent; } const k = path.slice(-2).reverse().join('>') + '|' + o.type + '|' + mat.type; const e = by[k] ??= { n: 0, t: 0 }; e.n++; e.t += ((geo.index ? geo.index.count : geo.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1); old(cam, sc, geo, mat, o, grp); };
    g.stage.render(); r.renderBufferDirect = old;
    return Object.entries(by).sort((a, b) => b[1].n - a[1].n).slice(0, 25).map(([k, e]) => e.n + '번 ' + Math.round(e.t) + '면 ' + k).join('\\n'); })()`));
  console.log([...self].sort((a, b) => b[1] - a[1]).slice(0, 28).map(([k, v]) => `${v.toFixed(0)}ms ${k}`).join('\n'));
  console.log(await page.evaluate(`(() => { const by = {}; for (const p of window.__perf) (by[p.ph] ??= []).push(p);
    const f = (a, k) => { const s = a.map((x) => x[k]).sort((x, y) => x - y); return k + ' ' + s[s.length >> 1].toFixed(1) + '/' + s[s.length - 1].toFixed(1); };
    return '발사 ' + window.__run + '\\n' + Object.entries(by).map(([k, a]) => k + ' x' + a.length + '  ' + ['tick', 'cut', 'draw', 'calls', 'tris', 'prog', 'n'].map((m) => f(a, m)).join('  ')).join('\\n')
      + '\\n가장 긴 프레임\\n' + [...window.__perf].sort((x, y) => y.tick + y.cut + y.draw - x.tick - x.cut - x.draw).slice(0, 12).map((p) => JSON.stringify(p)).join('\\n'); })()`));
};

const gameShowCalls: Scenario = async (ctx) => {
  const { page } = ctx;
  await page.setViewportSize({ width: 256, height: 144 });
  await page.goto(`${page.url()}&show=union`, { waitUntil: 'load', timeout: WAIT_MS });
  await page.waitForFunction(() => window.__sceneReady === true, undefined, { timeout: WAIT_MS, polling: 500 });
  await page.waitForTimeout(8000);
  console.log(await page.evaluate(`(() => { const g = window.__game, r = g.stage.renderer, by = {}, own = new Map(); const old = r.renderBufferDirect.bind(r);
    for (const rec of g.view.withActor) own.set(rec.actor.object, '들판 ' + rec.type); for (const m of g.party.members) own.set(m.actor.object, '파티');
    r.renderBufferDirect = (cam, sc, geo, mat, o, grp) => { let top = o, who = '', p = 0; while (top) { if (own.has(top)) { who = own.get(top); break; } top = top.parent; p++; } if (!who) who = '그밖 ' + geo.type + (o.isInstancedMesh ? ' 인스턴스' + o.count : '') + ' 면' + (((geo.index ? geo.index.count : geo.attributes.position.count) / 3) | 0); const k = who + '|' + mat.type; const e = by[k] ??= { n: 0, t: 0 }; e.n++; e.t += ((geo.index ? geo.index.count : geo.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1); old(cam, sc, geo, mat, o, grp); };
    g.stage.render(); r.renderBufferDirect = old; const list = Object.entries(by);
    return [...g.view.withActor].length + '배우\\n' + list.sort((a, b) => b[1].n - a[1].n).slice(0, 20).concat(list.sort((a, b) => b[1].t - a[1].t).slice(0, 20)).map(([k, e]) => e.n + '번 ' + Math.round(e.t) + '면 ' + k).join('\\n'); })()`));
};

/** 새 게임에는 길이 없고, 첫 풀차지가 닿은 쪽에 첫 길이 열린다. */
async function gameFirstRoad(ctx: ScenarioCtx): Promise<void> {
  const { page } = ctx;
  const start = await page.evaluate(() => { const g = window.__game as any; g.debugAutoFire(false); return g.siege.roads.length as number; });
  check(ctx, start === 0, `새 게임에는 열린 길이 없다 (${start})`);
  await page.evaluate(() => { window.__game!.debugFrameDt(1 / 12); window.__game!.debugFire(.5, 1); });
  await page.waitForFunction(() => (window.__game as any).siege.roads.length > 0, undefined, { timeout: 90_000 }).catch(() => undefined);
  const road = await page.evaluate(() => (window.__game as any).siege.roads.map((r: any) => ({ ...r })));
  check(ctx, road.length === 1 && Math.abs(road[0].bearing - .5) < .3 && road[0].age !== undefined, `풀차지가 첫 길을 연다 ${JSON.stringify(road)}`);
}

/** 짧은 오른쪽 클릭은 왼쪽 클릭과 간격이 같고, 채우는 동안에도 클릭은 나간다. 화면을 멈추고 입력을 한 프레임씩 넣는다. */
async function gameClick(ctx: ScenarioCtx): Promise<void> {
  const { page } = ctx;
  await page.evaluate(() => window.__game!.debugAutoFire(false));
  await page.evaluate('globalThis.__name = (f) => f');      // tsx가 이름 붙은 함수에 끼워 넣는 도우미
  await page.evaluate('window.__shotFreeze = true');
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => {
    const g = window.__game as any, dt = 1 / 60;
    g.stats = { ...g.stats, holdFire: true };
    let shots = 0;
    const fire = g.launchFromYard;
    g.launchFromYard = (l: any) => { shots++; return fire.call(g, l); };
    const idle = { moveX: 0, moveY: 0, turn: 0, pitch: 0, charging: false, firePressed: false, fireReleased: false, fireCancelled: false,
      openTree: false, slots: [], usingTouch: false, shooting: false, shootPressed: false, run: false, wheel: 0 };
    const step = (s: object, n = 1) => { for (let i = 0; i < n; i++) g.yardFrame({ ...idle, ...s }, dt, false); };
    const rounds = () => g.magazines.view(g.stats.main, g.stats) as { size: number; left: number; filling: number | null };
    const wait = () => { for (let i = 0; i < 900 && (rounds().left < rounds().size || g.rapidWait > 0); i++) step({}); };
    const count = (run: () => void) => { const was = shots; run(); return shots - was; };
    wait();
    const gap = g.magazines.gap(g.stats.main, g.stats) as number;
    const right = count(() => { for (let i = 0; i < 45; i++) { step({ charging: true, firePressed: true }, 2); step({ fireReleased: true }); step({}); } });
    wait();
    const left = count(() => { for (let i = 0; i < 45; i++) { step({ shooting: true, shootPressed: true }, 1); step({ shooting: true }); step({}, 2); } });
    wait();
    step({ shooting: true, shootPressed: true });
    for (let i = 0; i < 900 && rounds().left > 0; i++) step({ shooting: true });
    step({ shooting: true }, 90);
    const held = count(() => step({ shooting: true }, 60)), before = rounds().filling;
    const click = count(() => { step({}); step({ shooting: true, shootPressed: true }); step({}, 20); }), after = rounds();
    step({}, 60);
    const half = count(() => { step({ charging: true, firePressed: true }); step({ charging: true }, 50); step({ fireReleased: true }); step({}, 5); });
    return { gap, right, left, held, click, half, before, after };
  });
  const cap = Math.floor(3 / r.gap) + 2;
  check(ctx, r.right >= 2 && r.right <= cap && r.right === r.left, `오른쪽 연타 ${r.right}발 = 왼쪽 연타 ${r.left}발 (3초, 최대 ${cap})`);
  check(ctx, r.held === 0, `채우는 동안 누르고만 있으면 쉰다 (${r.held})`);
  check(ctx, r.click === 1 && r.after.left === 0 && (r.after.filling ?? 0) > (r.before ?? 1), `채우는 중에 클릭하면 한 발, 채우기는 이어진다 (${r.click}발 ${r.before?.toFixed(2)}→${r.after.filling?.toFixed(2)})`);
  check(ctx, r.half === 1, `덜 모은 공격도 나간다 (${r.half})`);
}

/** 탑뷰로 올라서면 멈추고, 쏘거나 걸으면 흐르고, 포탑을 들고 있으면 멈춘다. */
async function gameHalt(ctx: ScenarioCtx): Promise<void> {
  const { page } = ctx;
  await page.evaluate(() => window.__game!.debugAutoFire(false));
  await page.evaluate('globalThis.__name = (f) => f');
  await page.evaluate('window.__shotFreeze = true');
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => {
    const g = window.__game as any, dt = 1 / 30;
    const idle = { moveX: 0, moveY: 0, turn: 0, pitch: 0, charging: false, firePressed: false, fireReleased: false, fireCancelled: false,
      openTree: false, slots: [], usingTouch: false, shooting: false, shootPressed: false, run: false, wheel: 0 };
    let now: object = idle;
    g.input.poll = () => now;
    const step = (s: object, n = 1) => { for (let i = 0; i < n; i++) { now = { ...idle, ...s }; g.updateGame(dt); } };
    const spots = () => g.visitors.guests.filter((v: any) => v.monster.alive).reduce((a: number, v: any) => a + Math.abs(v.monster.wx) + Math.abs(v.monster.wy), 0);
    const moved = (n: number) => { const was = spots(); step({}, n); return Math.abs(spots() - was); };
    step({}, 60);
    const back = moved(20);
    for (let i = 0; i < 30 && !g.rig.free; i++) step({ wheel: 1 });
    step({}, 2);
    const y = g.stage.camera.position.y, still = moved(20), top = g.halted, rose = g.stage.camera.position.y - y;
    const text = document.querySelector('.yard-pause.on')?.textContent ?? '';
    step({ moveX: 1 }, 5);
    const walked = !g.halted, flows = moved(20);
    g.place.drag = 'pillow:0'; step({ shooting: true }); step({ shooting: true });
    const held = g.halted;
    g.place.drop(); step({}, 2);
    const freed = !g.halted;
    for (let i = 0; i < 30 && g.rig.free; i++) step({ wheel: -1 });
    step({}, 2);
    const down = !g.halted;
    for (let i = 0; i < 30 && !g.rig.free; i++) step({ wheel: 1 });
    step({}, 2);
    return { back, still, top, rose, text, walked, flows, held, freed, down, again: g.halted };
  });
  check(ctx, r.back > 1, `뒤에서 볼 때는 흐른다 (${r.back.toFixed(2)})`);
  check(ctx, r.top && r.still < .001, `탑뷰에서는 마물이 서 있다 (${r.still.toFixed(4)})`);
  check(ctx, r.rose > 1, `멈춘 채로도 카메라는 올라간다 (${r.rose.toFixed(1)})`);
  check(ctx, r.text.length > 0, `안내가 보인다 (${r.text})`);
  check(ctx, r.walked && r.flows > .5, `걸으면 다시 흐른다 (${r.flows.toFixed(2)})`);
  check(ctx, r.held && r.freed, '들고 있는 동안만 다시 멈춘다');
  check(ctx, r.down && r.again, '내려오면 흐르고, 다시 올라서면 멈춘다');
}

export const GAME_SCENARIOS: Record<string, Scenario> = {
  'game-halt': guard(gameHalt),
  'game-click': guard(gameClick),
  'game-first-road': guard(gameFirstRoad),
  'game-rest': guard(gameRest),
  'game-beasts': guard(gameBeasts),
  'game-show-loop': guard(gameShowLoop),
  'game-show-calls': guard(gameShowCalls),
  'game-show-perf': guard(gameShowPerf),
  'game-show-union': guard(gameShowUnion),
  'game-nap-end': guard(gameNapEnd),
  'game-barrage': guard(gameBarrage),
  'game-barrage-end': guard(gameBarrageEnd),
  'game-union': guard(gameUnion),
  'game-guard': guard(gameGuard),
  'game-four-strike': guard(gameFourStrike),
  'game-main': guard(gameMain),
  'game-tap': guard(gameTap),
  'game-repairs': guard(gameRepairs),
  'game-codex': guard(gameCodex),
  'game-line': guard(gameLine),
  'game-companions': guard(gameCompanions),
  'game-yard': guard(gameYard),
  'game-yard-horde': guard(gameYardHorde),
  'game-map': guard(gameMap),
  'game-map-pause': guard(gameMapPause),
  'game-alarm': guard(gameAlarm),
  'game-walk': guard(gameWalk),
  'game-house-door': guard(gameHouseDoor),
  'game-charge': guard(gameCharge),
  'game-run': guard(gameRun),
  'game-result': guard(gameResult),
  'game-gait': guard(gameGait),
  'game-chase': guard(gameChase),
  'game-snow': guard(gameSnow),
  'game-power': guard(gamePower),
  'game-wide': guard(gameWide),
  'game-snow-arrow': guard(gameSnowArrow),
  'game-coins': guard(gameCoins),
  'game-tree': guard(gameTree),
  'game-tree-house': guard(gameTreeHouse),
  'game-touch': guard(gameTouch),
  'game-stall': guard(gameStall),
  'game-pitch': guard(gamePitch),
  'game-break': guard(gameBreak),
  'game-fx-charge0': guard(gameFxCharge0),
  'game-fx-top': guard(gameFxTop),
  'game-fx-cutin1': guard(gameFxCutin1),
  'game-fx-charge1': guard(gameFxCharge1),
  'game-fx-touch': guard(gameFxTouch),
  'game-fx-destroy': guard(gameFxDestroy),
  'game-frame-sword': guard(gameFrameSword),
  'game-frame-party': guard(gameFrameParty),
  'game-frame-fence': guard(gameFrameFence),
  'game-lookup': guard(gameLookUp),
  'game-launch-tip': guard(gameLaunchTip),
  'game-raid-fail': guard(gameRaidFail),
  'game-raid-win': guard(gameRaidWin),
  'game-raid-union': guard(gameRaidUnion),
  'game-raid-items': guard(gameRaidItems),
  'game-raid-fence': guard(gameRaidFence),
  'game-title': guard(gameTitle),
  'game-raid-sweep': guard(gameRaidSweep),
  'game-ending': guard(gameEnding),
  'game-wonder': guard(gameWonder),
  'game-dragon-raid': guard(gameDragonRaid),
  'game-knights': guard(gameKnights),
  'game-castle-fall': guard(gameCastleFall),
  'game-cat-walk': guard(gameCatWalk),
  'game-cat-run': guard(gameCatRun),
  'game-castle-solo': guard(gameCastleSolo),
  'game-cat-gift': guard(gameCatGift),
  'game-gold': guard(gameGold),
  'game-cat-field': guard(gameCatField),
  'game-shore': guard(gameShore),
  'game-bees': guard(gameBees),
  'game-tap-rapid': guard(gameTapRapid),
  'game-tweaks': guard(gameTweaks),
  'game-dragon-aim': guard(gameDragonAim),
  'game-bones-doze': guard(gameBonesDoze),
  'game-camp': guard(gameCamp),
};
