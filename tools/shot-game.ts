// 게임 시나리오(tools/shot.ts가 game-* 이름으로 부른다). 실제 게임을 ?debug=1&shot=1로 열고
// window.__game 디버그 훅과 실제 입력(키보드·마우스·CDP 터치)으로 움직이며 상태를 단언하고 PNG를 남긴다.
// 느린 headless 렌더링(한 자릿수 fps)에 맞춰 시계 대신 게임 상태를 기다린다.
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
    return !!e && e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden';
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

const untilResult = (ctx: ScenarioCtx) => waitState(ctx, '결과 패널', (s) => s.mode === 'result' && s.resultOpen);

// ---------------------------------------------------------------------------

const gameYard: Scenario = async (ctx) => {
  const s = await frames(ctx, 3);
  check(ctx, s.mode === 'yard', '새 게임은 마당에서 시작');
  check(ctx, s.runs === 0 && s.gold === 0, '저장 없음 → 새 진행(판 0, 골드 0)');
  check(ctx, s.x === 0 && Math.abs(s.y - 11.5) < 1e-6 && s.aim === 0, '북쪽 문 앞 (0, 11.5)에서 정북을 본다');
  check(ctx, s.hint && await visible(ctx, '.hint'), '첫 조작 안내가 보인다');
  const hint = await hudText(ctx, '.hint');
  check(ctx, ctx.device ? hint.includes('발사 버튼') : hint.startsWith('WASD 이동'), `안내 문구가 기기에 맞다: "${hint}"`);
  check(ctx, await visible(ctx, '.hud-compass') && await visible(ctx, '.hud-charge'), 'HUD(방위 띠·차지 게이지)가 보인다');
  check(ctx, (await hudText(ctx, '.hud-bar-text')).includes('10,000m'), '거리 바 글자');
  await snap(ctx, 'game-yard');
};

const gamePitch: Scenario = async (ctx) => {
  const { page } = ctx;
  const label = () => hudText(ctx, '.hud-aim-label');
  const closeResult = async () => {
    await page.waitForTimeout(700);
    await page.keyboard.press('Space');
    await waitState(ctx, '마당으로 돌아옴', (s) => s.mode === 'yard' && !s.suspended);
  };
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
  await page.waitForTimeout(700);
  await page.keyboard.press('Space');
  await waitState(ctx, '마당으로 돌아옴', (s) => s.mode === 'yard' && !s.suspended);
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
  check(ctx, !turned.hint, '첫 입력에 안내가 사라짐');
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
  const east = await page.evaluate(() => {
    const l = [...document.querySelectorAll('.hud-letter')].find((e) => e.textContent === '동');
    return (l?.parentElement as HTMLElement | undefined)?.style.left ?? '';
  });
  check(ctx, Math.abs(parseFloat(east) - 50) < 1, `방위 띠 가운데에 '동' (left ${east})`);
  await frames(ctx, 4);
  await snap(ctx, 'game-walk');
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

const gameResult: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  // 새 게임에서 정북 만충
  await page.evaluate(() => window.__game!.debugFire(0, 1));
  const r = await untilResult(ctx);
  console.log(`  새 게임 정북 만충: 처치 ${r.kills}, 골드 ${r.runGold?.toFixed(2)}, 거리 ${r.lead?.toFixed(0)}m`);
  check(ctx, r.suspended, '결과 패널 동안 입력 멈춤');
  check(ctx, (await hudText(ctx, '.result-title')) === '이번 판 결과', '결과 패널 제목');
  check(ctx, (await hudText(ctx, '.result-rows')).includes('거리'), '결과 패널에 거리·처치·골드');
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { runs: number; bestDistance: number } | null, SAVE_KEY);
  check(ctx, saved?.runs === 1 && (saved?.bestDistance ?? 0) > 100, `판이 끝나면 저장 (runs ${saved?.runs}, best ${saved?.bestDistance?.toFixed(0)})`);
  await frames(ctx, 3);
  await snap(ctx, 'game-result');
  // Space로 닫기(패널 최소 표시 시간 뒤)
  await page.waitForTimeout(700);
  await page.keyboard.press('Space');
  const y = await waitState(ctx, '마당으로 돌아옴', (s) => s.mode === 'yard' && !s.suspended);
  check(ctx, y.mode === 'yard' && !y.resultOpen && !y.charging, '결과를 닫으면 마당, 입력 재개, 차지 없음(닫은 Space가 새지 않음)');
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

const gameTree: Scenario = async (ctx) => {
  const { page } = ctx;
  await frames(ctx, 2);
  await page.evaluate(() => window.__game!.debugGold(500));
  await page.keyboard.press('Tab');
  const t = await waitState(ctx, 'Tab으로 스킬트리 열기', (s) => s.mode === 'tree' && s.treeOpen);
  check(ctx, t.suspended, '트리 동안 게임 입력 멈춤');
  check(ctx, !(await visible(ctx, '.hud-top')), '트리 동안 HUD 숨김');
  await page.waitForTimeout(500);
  await snap(ctx, 'game-tree');
  const gold0 = t.gold;
  // 실제 마우스로 뿌리 노드를 고르고 구매
  const node = page.locator('.tree-node[data-id="sword_root"]');
  await node.click();
  await page.locator('.tree-buy').click();
  const bought = await waitState(ctx, '구매 반영', (s) => (s.levels.sword_root ?? 0) === 1);
  check(ctx, bought.gold < gold0, `구매로 골드가 줄었다 (${gold0} → ${bought.gold})`);
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { levels: Record<string, number> } | null, SAVE_KEY);
  check(ctx, saved?.levels.sword_root === 1, '구매 즉시 저장');
  const goldText = await hudText(ctx, '.tree-gold-num');
  check(ctx, goldText === String(Math.floor(bought.gold)) || goldText.length > 0, `트리 상단 골드 표시 "${goldText}"`);
  await page.waitForTimeout(300);
  await snap(ctx, 'game-tree-buy');
  // 궁수 해금을 살 수 있게 해서 파티에 나타나는지
  await page.evaluate(() => window.__game!.debugGold(100000));
  const unlocks = await page.evaluate(() => window.__game!.debugBuyAll());
  const u = await state(page);
  check(ctx, unlocks > 0 && u.unlocked.length > 1, `새 직업 해금이 파티에 반영 (${u.unlocked.join(',')})`);
  await page.keyboard.press('Escape');
  const y = await waitState(ctx, 'Esc로 닫고 마당', (s) => s.mode === 'yard' && !s.suspended && !s.treeOpen);
  check(ctx, y.mode === 'yard', '트리를 닫으면 마당, 입력 재개');
  await page.keyboard.press('Tab');
  await waitState(ctx, 'Tab으로 다시 열기', (s) => s.mode === 'tree');
  await page.keyboard.press('Tab');
  await waitState(ctx, 'Tab으로 닫기', (s) => s.mode === 'yard' && !s.suspended);
  check(ctx, true, 'Tab으로 열고 닫기');
  await frames(ctx, 4);
  await snap(ctx, 'game-tree-party');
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
  const back = await waitState(ctx, '터치로 결과 닫기', (s) => s.mode === 'yard' && !s.suspended);
  check(ctx, back.mode === 'yard' && !back.charging, '화면을 눌러 결과를 닫고 마당으로(차지 없음)');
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
  await waitState(ctx, '판 끝', (s) => s.mode === 'result');
  await page.waitForTimeout(700);
  await page.keyboard.press('Enter');
  await waitState(ctx, '마당', (s) => s.mode === 'yard' && !s.suspended);

  // (3) 판 도중 5초 멈춤과 탭 숨김: 한 프레임에 0.25초(× 배속)까지만, 멈추지 않고 결과까지
  await page.evaluate((b) => window.__game!.debugFire(b, 1), PACK_BEARING);
  const r0 = await waitState(ctx, '비행 중', (s) => s.mode === 'run' && (s.lead ?? 0) > 20 && !s.finished);
  await stall(ctx, 5000);
  const r1 = await frames(ctx, 1);
  const maxSteps = Math.ceil(0.25 * 60 * Math.max(1, r1.scale ?? 1)) + 1;
  check(ctx, r1.maxStepsInFrame <= maxSteps, `프레임당 단계 수 ≤ ${maxSteps} (최대 ${r1.maxStepsInFrame})`);
  const jump = (r1.simTime ?? 0) - (r0.simTime ?? 0);
  check(ctx, r1.mode !== 'run' || jump <= (r1.frames - r0.frames) * 0.25 * Math.max(1, r1.scale ?? 1) + 0.02,
    `멈춤 뒤 sim 시간이 튀지 않음 (+${jump.toFixed(2)}s / ${r1.frames - r0.frames}프레임)`);
  await setHidden(ctx, true);
  await stall(ctx, 3000);
  await setHidden(ctx, false);
  const r2 = await frames(ctx, 3);
  check(ctx, r2.mode !== 'run' || (r2.simTime ?? 0) > (r1.simTime ?? 0), '판이 계속 진행된다(멈추지 않음)');
  const end = await untilResult(ctx);
  check(ctx, end.mode === 'result' && end.maxFrameDt <= 0.25 + 1e-9, '판이 결과까지 도달');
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
  await page.evaluate(() => { window.__game!.debugSpectacleTier(2); window.__game!.debugHoldCutIn(0.5); });
  await page.evaluate((b) => window.__game!.debugFire(b, 1), PACK_BEARING);
  const c = await waitState(ctx, '컷인', (x) => x.cutIn && x.cutProgress >= 0.45);
  check(ctx, c.cutIn, '단계 2 만충 발사에 컷인');
  await frames(ctx, 2);
  await snap(ctx, 'game-fx-touch-cutin');
  const pt = [{ x: vp.width * 0.7, y: vp.height * 0.4, id: 9, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const sk = await waitState(ctx, '터치로 컷인 건너뛰기', (x) => !x.cutIn, 30_000);
  check(ctx, !sk.cutIn && sk.mode === 'run', '화면을 누르자 컷인이 끝나고 판이 이어진다');
};

// 단계 2, 혼자: 컷인 한 칸
const gameFxCutin1: Scenario = async (ctx) => {
  const { page } = ctx;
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

/** 시나리오를 돌리고, 단언 실패로 멈췄으면 조용히 끝낸다(오류는 ctx.errors에 있다). */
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

/** 차지를 0 / 50 / 100%에 붙잡아 차례로 찍고, 선두 용사가 화면 왼쪽 아래(조준선과 떨어진 곳)에 머무는지 본다. */
async function chargeStills(ctx: ScenarioCtx, prefix: string): Promise<void> {
  const { page } = ctx;
  await page.evaluate(() => { window.__game!.debugFrameDt(0.1); window.__game!.debugHoldCharge(0.02); });
  await page.keyboard.down('Space');
  await waitState(ctx, '차지 시작', (x) => x.charging);
  const ndc: [number, number][] = [];
  for (const [ratio, tag] of [[0.02, '0'], [0.5, '50'], [1, '100']] as const) {
    await page.evaluate((r) => window.__game!.debugHoldCharge(r), ratio);
    await waitState(ctx, `차지 ${tag}%`, (x) => x.charging && Math.abs(x.charge - ratio) < 0.01);
    const s = await frames(ctx, 12);          // 확대·자세가 자리 잡게
    ndc.push(s.heroNdc);
    check(ctx, s.heroNdc[0] < -0.25 && s.heroNdc[0] > -0.85 && s.heroNdc[1] < -0.1 && s.heroNdc[1] > -0.8,
      `차지 ${tag}%: 선두 가슴이 화면 왼쪽 아래 (${s.heroNdc.map((v) => v.toFixed(2)).join(', ')}), zoom ${s.zoom.toFixed(2)}`);
    await snap(ctx, `${prefix}-${tag}`);
  }
  const drift = Math.hypot(ndc[2][0] - ndc[0][0], ndc[2][1] - ndc[0][1]);
  check(ctx, drift < 0.05, `확대해도 용사의 화면 자리가 그대로 (0%→100% 이동 ${drift.toFixed(3)})`);
}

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
    await page.evaluate(() => window.__game!.debugHoldCutIn(-1));
  }
  const b = await snapAtBeat(ctx, beatShot);
  check(ctx, b.beat === 'beat' && !b.cutIn, `공격 박자는 컷인 뒤 (${b.beat}, 컷인 ${b.cutIn})`);
  check(ctx, (b.simTime ?? 0) > 0, `공격 박자 동안 sim은 이미 돈다 (simTime ${b.simTime?.toFixed(3)})`);
  check(ctx, b.heroNdc[0] > -1 && b.heroNdc[0] < 0 && b.heroNdc[1] > -1 && b.heroNdc[1] < 0.2,
    `공격 박자에도 마당 카메라가 용사를 잡고 있다 (${b.heroNdc.map((v) => v.toFixed(2)).join(', ')})`);
  await page.evaluate(() => window.__game!.debugFreezeAtBeat('follow'));
  const f = await snapAtBeat(ctx, followShot);
  check(ctx, f.beat === 'follow', `그다음 추적 (${f.beat})`);
  const len = f.beatElapsed;
  check(ctx, len > 0.1 && len < 0.4, `공격 박자 길이 ${len.toFixed(3)}초`);
  await page.evaluate(() => window.__game!.debugFrameDt(null));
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
  await launchBeat(ctx, 'game-beat-party', 'game-follow-party', 0.16, true);
};

function guard(fn: Scenario): Scenario {
  return async (ctx) => {
    try { await fn(ctx); } catch (e) { if (!(e instanceof ScenarioFailed)) throw e; }
  };
}

export const GAME_SCENARIOS: Record<string, Scenario> = {
  'game-yard': guard(gameYard),
  'game-walk': guard(gameWalk),
  'game-charge': guard(gameCharge),
  'game-run': guard(gameRun),
  'game-result': guard(gameResult),
  'game-tree': guard(gameTree),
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
};
