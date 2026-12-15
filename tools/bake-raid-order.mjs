// Run from the project root with node tools/bake-raid-order.mjs (Playwright Chromium).
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';

const bundle = await build({
  entryPoints: ['tools/raid-panels.js'], bundle: true, format: 'esm', write: false,
});
const browser = await chromium.launch({args: ['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try {
  const page = await browser.newPage();
  page.on('console', m => console.log(m.text()));
  page.on('pageerror', e => console.error(e));
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({contentType: 'text/html', body: '<body></body>'});
    if (/^\/assets\/[\w.-]+$/.test(path)) return route.fulfill({path: 'public' + path});
    return route.abort();
  });
  await page.goto('http://game.local/');
  await page.addScriptTag({type: 'module', content: bundle.outputFiles[0].text});
  const url = await page.evaluate(() => window.bake());
  if (!url.startsWith('data:image/webp;')) throw new Error('WebP encoder unavailable');
  await writeFile('src/ui/raid-order.webp', Buffer.from(url.split(',')[1], 'base64'));
} finally {
  await browser.close();
}
