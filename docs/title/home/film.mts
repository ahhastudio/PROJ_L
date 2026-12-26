// 오프라인 시안용 무음 프레임. 프로젝트 루트에서 tsx docs/title/home/film.mts 폴더 포트 시작 끝 [저장소.json]
// 저장소는 localStorage와 같은 키-문자열 사전이다. 지정하지 않으면 첫 플레이로 찍는다.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const [out, port, start, end, snapshot] = process.argv.slice(2);
const state = snapshot ? JSON.parse(readFileSync(snapshot, 'utf8')) : {};
const fps = 30;
mkdirSync(out!, { recursive: true });
const server = await createServer({ root: process.cwd(), logLevel: 'error', cacheDir: '/tmp/astra-film-' + port,
  server: { host: '127.0.0.1', port: Number(port), strictPort: true, hmr: false, watch: null } });
await server.listen();
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', error => console.error(error.message));
  await page.addInitScript((save: Record<string, string>) => {
    let seed = 12345;
    Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    window.__shotFreeze = true;
    for (const [key, value] of Object.entries(save)) localStorage.setItem(key, value);
  }, state);
  await page.goto(server.resolvedUrls!.local[0] + '?shot=1&title=1&trip=1&debug=1');
  await page.waitForFunction(() => window.__game && document.querySelector('.title-ui'), undefined, { timeout: 180000 });
  await page.evaluate(({ start, fps }) => {
    const win = window as any, game = win.__game, trip = game.title.trip;
    let frame = 0;
    performance.now = () => 20000 + 1000 * frame / fps;
    win.drawFrame = (i: number) => {
      frame++;
      trip.time = (i - 1) / fps;
      game.tick(1 / fps);
    };
    for (let i = 0; i < fps; i++) win.drawFrame(0);
    for (let i = 0; i < start; i++) win.drawFrame(i);
  }, { start: Number(start), fps });
  for (let i = Number(start); i < Number(end); i++) {
    const frame = await page.evaluate(i => {
      const win = window as any;
      win.drawFrame(i);
      win.__game.stage.render();
      return win.__game.stage.renderer.domElement.toDataURL('image/jpeg', .96).split(',')[1];
    }, i);
    writeFileSync(out + '/' + String(i).padStart(4, '0') + '.jpg', Buffer.from(frame, 'base64'));
    if (i % fps === 0) console.log('frame', i);
  }
} finally {
  await browser.close();
  await server.close();
}
