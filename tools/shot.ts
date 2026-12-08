// 스크린샷 도구: `npm run shot -- <장면> [초]`
// Vite 서버를 직접 띄우고 창 없는(headless) chromium 1280×720으로 ?scene=<장면>을 연 뒤,
// [초]초 뒤 $SHOT_DIR/<장면>.png로 저장한다(SHOT_DIR 기본값: <프로젝트 루트>/shots).
// 콘솔 오류가 있거나 WebGL을 만들 수 없으면 종료 코드 1. 서버와 브라우저는 언제나 닫는다.
import { mkdirSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { join, resolve } from 'node:path';
import { chromium, type Browser } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';

const READY_TIMEOUT_MS = 60_000;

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

async function main(): Promise<number> {
  const name = process.argv[2];
  const seconds = Number(process.argv[3] ?? '1');
  if (!name || !/^[a-z0-9_-]+$/i.test(name) || !Number.isFinite(seconds) || seconds < 0) {
    console.error('사용법: npm run shot -- <장면> [초]');
    return 1;
  }
  const outDir = resolve(process.env.SHOT_DIR ?? join(import.meta.dirname, '..', 'shots'));
  mkdirSync(outDir, { recursive: true });
  const outFile = join(outDir, `${name}.png`);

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
    const url = `http://127.0.0.1:${port}/?scene=${encodeURIComponent(name)}`;

    browser = await chromium.launch({
      headless: true,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });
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
    if (errors.length === 0) {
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
