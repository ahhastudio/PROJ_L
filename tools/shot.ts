// 스크린샷 도구: `npm run shot -- <장면> [초]`
// Vite 서버를 직접 띄우고 창 없는(headless) chromium 1280×720으로 ?scene=<장면>을 연 뒤,
// [초]초 뒤 $SHOT_DIR/<장면>.png로 저장한다(SHOT_DIR 기본값: <프로젝트 루트>/shots).
// 콘솔 오류가 있거나 WebGL을 만들 수 없으면 종료 코드 1. 서버와 브라우저는 언제나 닫는다.
// 선택: --mobile(휴대폰 가로 844×390, 터치 에뮬레이션) / --portrait(휴대폰 세로 390×844, 터치) — 주소에 &touch=1을 붙이고
//   파일 이름에 -mobile / -portrait를 붙인다. --page=<파일.html>이면 index.html 대신 그 페이지를 연다.
// 게임 시나리오: 이름이 game-으로 시작하면 실제 게임(?debug=1&shot=1)을 열고 tools/shot-game.ts의 시나리오를 돌린다.
//   시나리오는 디버그 훅과 실제 키보드·마우스·터치 입력으로 게임을 움직이며 상태를 단언하고(실패하면 종료 코드 1),
//   PNG를 하나 이상 남긴다. 느린 소프트웨어 렌더링에 맞춰 시계 대신 게임 상태를 기다린다.
import { mkdirSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { join, resolve } from 'node:path';
import { chromium, type Browser } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { GAME_SCENARIOS, type ScenarioCtx } from './shot-game';

const READY_TIMEOUT_MS = 150_000;   // 처음 실행 때 Vite 의존성 최적화로 다시 불러오는 시간까지

function freePort(): Promise<number> {
  return new Promise((res, rej) => {
    const srv = createNetServer();
    srv.unref();
    srv.on('error', rej);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => res(port));
    });
  });
}

/** 휴대폰 뷰포트 선택지(터치 에뮬레이션). */
const DEVICES = {
  mobile: { width: 844, height: 390 },
  portrait: { width: 390, height: 844 },
} as const;

async function main(): Promise<number> {
  const flags = process.argv.slice(2).filter((a) => a.startsWith('--'));
  const [name, secondsArg] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const seconds = Number(secondsArg ?? '1');
  const device = flags.includes('--mobile') ? 'mobile' : flags.includes('--portrait') ? 'portrait' : null;
  const page0 = flags.find((f) => f.startsWith('--page='))?.slice('--page='.length) ?? '';
  if (!name || !/^[a-z0-9_-]+$/i.test(name) || !Number.isFinite(seconds) || seconds < 0
    || !/^([a-z0-9_-]+\.html)?$/i.test(page0)) {
    console.error('사용법: npm run shot -- <장면|game-시나리오> [초] [--mobile|--portrait] [--page=<파일.html>]');
    return 1;
  }
  const scenario = name.startsWith('game-') ? GAME_SCENARIOS[name] : null;
  if (name.startsWith('game-') && !scenario) {
    console.error(`알 수 없는 게임 시나리오: ${name} (있는 것: ${Object.keys(GAME_SCENARIOS).join(', ')})`);
    return 1;
  }
  const outDir = resolve(process.env.SHOT_DIR ?? join(import.meta.dirname, '..', 'shots'));
  mkdirSync(outDir, { recursive: true });
  const suffix = device ? `-${device}` : '';
  const outFile = join(outDir, `${name}${suffix}.png`);

  let server: ViteDevServer | null = null;
  let browser: Browser | null = null;
  const errors: string[] = [];
  try {
    const port = await freePort();
    server = await createServer({
      root: resolve(import.meta.dirname, '..'),
      logLevel: 'error',
      server: { host: '127.0.0.1', port, strictPort: true, open: false, hmr: false },
    });
    await server.listen();
    const query = scenario ? '?debug=1&shot=1' : `?scene=${encodeURIComponent(name)}&shot=1`;
    const url = `http://127.0.0.1:${port}/${page0}${query}${device ? '&touch=1' : ''}${process.env.SHOT_INK === '0' ? '&ink=0' : ''}${process.env.SHOT_Q ?? ''}`;

    browser = await chromium.launch({
      headless: true,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'],
    });
    const page = await browser.newPage(device
      ? { viewport: DEVICES[device], deviceScaleFactor: Number(process.env.SHOT_DPR ?? 1), hasTouch: true, isMobile: true }
      : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    page.on('console', (msg) => { if (process.env.SHOT_WARN && msg.type() === 'warning') console.log(msg.text().slice(0, 600)); if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

    await page.goto(url, { waitUntil: 'load' });
    const gl = await page.evaluate(() => {
      const c = document.createElement('canvas');
      const ctx = c.getContext('webgl2') ?? c.getContext('webgl');
      if (!ctx) return null;
      const info = ctx.getExtension('WEBGL_debug_renderer_info');
      return info ? String(ctx.getParameter(info.UNMASKED_RENDERER_WEBGL)) : String(ctx.getParameter(ctx.RENDERER));
    });
    if (!gl) {
      console.error('WebGL 컨텍스트를 만들 수 없습니다(headless chromium의 소프트웨어 GL 확인 필요).');
      return 1;
    }
    console.log(`WebGL: ${gl}`);

    // 장면이 준비되거나 오류가 날 때까지 기다린다(오류가 나면 바로 멈춘다)
    const deadline = Date.now() + READY_TIMEOUT_MS;
    while (errors.length === 0 && !(await page.evaluate(() => window.__sceneReady === true))) {
      if (Date.now() > deadline) { errors.push('장면이 준비되지 않았습니다(__sceneReady 시간 초과).'); break; }
      await page.waitForTimeout(100);
    }
    if (errors.length === 0 && scenario) {
      const ctx: ScenarioCtx = {
        page, errors, device,
        file: (shot) => join(outDir, `${shot}${suffix}.png`),
      };
      await scenario(ctx);
    } else if (errors.length === 0) {
      await page.waitForTimeout(seconds * 1000);
      // 무거운 장면에서는 렌더 루프가 화면 캡처를 굶길 수 있어, 찍기 전에 루프를 멈춘다(마지막 프레임이 남는다)
      await page.evaluate('window.__shotFreeze = true');
      await page.waitForTimeout(400);
      await page.screenshot({ path: outFile, timeout: 120_000 });
      console.log(outFile);
    }
  } catch (err) {
    errors.push(`shot: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    if (server) await server.close().catch(() => undefined);
  }
  if (errors.length > 0) {
    for (const e of errors) console.error(e);
    return 1;
  }
  return 0;
}

main().then((code) => process.exit(code), (err) => { console.error(err); process.exit(1); });
